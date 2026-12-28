import { resolveGrabs, resolveHits } from './combat.js';
import { COMBAT, MECHANICS, PROJECTILES, cpuParams } from './config.js';
import { CpuController } from './cpu.js';
import { Fighter } from './fighter.js';
import { hasGadgets, stepGadgets } from './gadgets.js';
import { createHazards, stepHazards } from './hazards.js';
import { ItemManager } from './items.js';
import { mutateCharacter, mutateCombat, mutateMechanics } from './mutators.js';
import { NO_INPUT } from './input.js';
import { Projectile } from './projectile.js';
import { restoreGame, snapshotGame } from './snapshot.js';
import { stepSpacetime } from './spacetime.js';
import { createStage, spawnsFor } from './stage.js';
import { hasSuper, stepSupers } from './supers.js';

/**
 * The whole simulation: stage + fighters, advanced one fixed step at a time.
 * fighters[0] is player 1. With `players: 2`, fighters[1] is player 2, a second fighter driven by
 * its own input. With `players: 0`, both are CPUs ('cpu1', 'cpu2', seeds cpuSeed and
 * cpuSeed + 7919) that fight each other. With one player, fighters[1] is the opponent, picked by `opponent`:
 *   'dummy' (the default) a training dummy: an ordinary Fighter that never gets input, so it
 *           stands still and takes hits.
 *   'cpu'   a CPU fighter: an ordinary Fighter whose InputFrames come from a CpuController.
 *   null    no opponent (same as `dummy: false`).
 *
 * Match rules (all off by default, which is endless training; the page passes config.MATCH):
 *   stocks            lives per fighter. Leaving the blast zone costs one; with none left the
 *                     fighter is `out` (no longer stepped, can't be hit). When one fighter (or
 *                     none) is left, `phase` becomes 'over' and `winner` is its id (null: a draw).
 *   invincibleFrames  respawn invincibility (fighter.invincible).
 *   countdownFrames   `phase` is 'countdown' for this many steps first, and every fighter gets
 *                     NO_INPUT (CPUs included), so nobody moves before "GO!".
 *
 * Projectiles: a move's `spawn` makes its fighter request one (fighter.spawns); Game creates it in
 * `projectiles`, steps it after the fighters, lets combat.resolveHits hit with it, and removes it
 * once it is `dead` (hit, blocked, clanked, fizzled or out of the blast zone).
 *
 * Free-for-all: `lineup` (1–4 entries, overrides players/opponent) lists every slot: { kind:
 * 'player' | 'cpu' | 'dummy', character?, level? (CPU difficulty, a key of CPU_LEVELS) }.
 * Players are 'p1'…'p4' and CPUs 'cpu1'…'cpu4' by slot number; they start at spawnsFor(n).
 * An entry's `team` (any string) makes allies: they don't hit, grab or target each other, and the
 * match ends when only one team is left (the Gauntlet's 2-v-1).
 * `players` is then the number of human slots. Each CPU fights the closest other fighter.
 *
 * `characters` picks each slot's character (a key of CHARACTERS or a character object, see
 * config.js); a slot left out uses `fighterParams`, or the default character. `moves` overrides
 * every fighter's moves (handy in tests).
 * `stage` is a stage key ('arena', 'construction'; see stage.js) or a stage object.
 * Pure (no DOM, no timers), so it runs the same in the browser and in Node tests.
 */
export class Game {
  constructor({
    stage = 'arena',
    characters: characterList = [],
    fighterParams,
    moves,
    combat = COMBAT,
    players = 1,
    dummy = players === 1,
    opponent = dummy ? 'dummy' : null,
    cpuLevel = 'normal',
    cpu = cpuParams(cpuLevel),
    cpuLevels = null,
    cpuSeed = 1,
    stocks = null,
    invincibleFrames = 0,
    countdownFrames = 0,
    squeezeStart = null,
    squeezeFrames = 0,
    squeezeMin = null,
    squeezeLaunch = 1,
    lineup = null,
    items = null,
    itemSeed = cpuSeed,
    mutator = null,
    seats = 4,
  } = {}) {
    if (lineup) {
      if (!Array.isArray(lineup) || lineup.length < 1 || lineup.length > seats) throw new RangeError(`lineup must list 1 to ${seats} slots`);
      players = lineup.filter((e) => e.kind === 'player').length;
      opponent = null;
    } else {
      if (players !== 0 && players !== 1 && players !== 2) throw new RangeError(`players must be 0, 1 or 2, got ${players}`);
      if (players !== 1 && opponent) throw new RangeError(`a ${players}-player game has no training dummy or opponent`);
    }
    if (characterList.length > 4) throw new RangeError(`at most 4 characters, got ${characterList.length}`);
    const characters = [...characterList];
    if (typeof stage === 'string') stage = createStage(stage);
    // A mutator (MUTATORS in config.js) changes every character's stats and the combat rules.
    this.mutator = mutator;
    if (mutator) combat = mutateCombat(combat, mutator);
    const mechanics = mutator ? mutateMechanics(MECHANICS, mutator) : MECHANICS;
    this.stage = stage;
    this.combat = combat;
    this.players = players;
    this.stocks = stocks; // null: endless
    this.invincibleFrames = invincibleFrames;
    this.countdownFrames = countdownFrames;
    // Overtime squeeze (stock matches only): after `squeezeStart` frames of play the blast zone
    // closes in linearly to `squeezeMin` over `squeezeFrames`, and knockback growth rises with it
    // to × `squeezeLaunch`. `blastZone` is the current one; `stage.blastZone` stays the original.
    this.squeeze = stocks !== null && squeezeStart !== null && squeezeMin
      ? { start: squeezeStart, frames: squeezeFrames, min: squeezeMin, launch: squeezeLaunch }
      : null;
    this.blastZone = { ...stage.blastZone };
    // Stage hazards (hazards.js): the wrecking ball and seesaw, or null on a stage without any.
    this.hazards = createHazards(stage);
    this.clock = 0; // frames of play since GO (stops when the match is over): the match timer
    this.phase = countdownFrames > 0 ? 'countdown' : 'play'; // 'countdown' → 'play' → 'over'
    this.winner = null; // id of the fighter that won, once phase is 'over' (null there = a draw)
    this.overFrame = null; // frame the match ended on
    this.frame = 0; // simulation steps taken
    this.events = []; // effects-worthy events from the latest step, for the renderer
    this.fighters = [];
    this.projectiles = []; // live Projectiles (projectile.js), oldest first
    this.projectileCount = 0; // ids are 'proj0', 'proj1', ... in spawn order
    this.cpus = new Map(); // CPU fighter → its CpuController
    // Items (items.js): `items` is { rate: 'some' | 'lots', kinds? } or null for none.
    this.items = items ? new ItemManager({ ...items, seed: itemSeed }) : null;
    const add = (id, kind, spawn, team = null) => {
      const slot = this.fighters.length;
      let character = characters[slot] ?? fighterParams;
      if (mutator && kind !== 'dummy') character = mutateCharacter(character, mutator);
      const f = new Fighter({ id, kind, slot, team, ...(character && { character }), ...(moves && { moves }), combat, mechanics });
      f.placeOnGround(spawn.x, stage.byId[spawn.groundId]);
      if (spawn.facing) f.facing = spawn.facing;
      f.stocks = stocks;
      this.fighters.push(f);
    };
    if (lineup) {
      const spawns = spawnsFor(stage, lineup.length);
      lineup.forEach((e, i) => {
        if (e.character) characters[i] = e.character;
        const kind = e.kind === 'cpu' || e.kind === 'dummy' ? e.kind : 'player';
        const id = kind === 'dummy' ? 'dummy' : kind === 'cpu' ? `cpu${i + 1}` : `p${i + 1}`;
        add(id, kind, spawns[i], e.team ?? null);
        if (kind === 'cpu') {
          const params = e.level ? cpuParams(e.level) : cpu;
          this.cpus.set(this.fighters[i], new CpuController({ params, seed: cpuSeed + i * 7919 }));
        }
      });
    } else if (players === 2) {
      add('p1', 'player', stage.duelSpawns[0]);
      add('p2', 'player', stage.duelSpawns[1]);
    } else if (players === 0) {
      // CPU vs CPU (tools/matchlength.js, demos): two CPUs at the duel spawns, each with its own seed.
      add('cpu1', 'cpu', stage.duelSpawns[0]);
      add('cpu2', 'cpu', stage.duelSpawns[1]);
      this.fighters.forEach((f, i) =>
        this.cpus.set(f, new CpuController({ params: cpuLevels ? cpuParams(cpuLevels[i]) : cpu, seed: cpuSeed + i * 7919 })),
      );
    } else {
      add('player', 'player', stage.spawn);
      if (opponent) add(opponent, opponent, stage.dummySpawn);
      const cpuFighter = this.cpu;
      if (cpuFighter) this.cpus.set(cpuFighter, new CpuController({ params: cpu, seed: cpuSeed }));
    }
    // What fighters leave on the stage: Napoleon's hat and cannon (gadgets.js), as plain objects.
    // Only in a match with someone who has any.
    if (this.fighters.some(hasGadgets)) {
      this.gadgets = [];
      this.gadgetCount = 0;
    }
    // Luck, for the supers that depend on it (supers.js): a seeded number that is thrown on.
    if (this.fighters.some(hasSuper)) this.luck = (Math.imul(cpuSeed, 0x9e3779b1) ^ 0x5bd1e995) >>> 0;
    // A stage that changes during the match (demolition/site.js) keeps its state here, so that a
    // snapshot holds it. No other stage adds the field.
    if (stage.createState) {
      this.site = stage.createState();
      stage.sync(this.site);
    }
  }

  /** Overtime has started: the blast zone is closing in (or has closed). */
  get squeezing() {
    return !!this.squeeze && this.clock >= this.squeeze.start;
  }

  /** 0 before overtime, rising linearly to 1 when the blast zone reaches its minimum. */
  get squeezeT() {
    const sq = this.squeeze;
    if (!sq || this.clock < sq.start) return 0;
    return sq.frames > 0 ? Math.min(1, (this.clock - sq.start) / sq.frames) : 1;
  }

  /** The blast zone at squeeze progress t: the stage's, moved linearly toward squeezeMin. */
  static squeezedZone(original, min, t) {
    const lerp = (a, b) => a + (b - a) * t;
    return {
      left: lerp(original.left, min.left),
      right: lerp(original.right, min.right),
      top: lerp(original.top, min.top),
      bottom: lerp(original.bottom, min.bottom),
    };
  }

  /** Overtime's knockback-growth multiplier now: 1, rising linearly to squeezeLaunch. */
  get launchBoost() {
    const t = this.squeezeT;
    return t === 0 ? 1 : 1 + (this.squeeze.launch - 1) * t;
  }

  /** The combat rules for this step's hits: in overtime, knockback growth × launchBoost. */
  hitCombat() {
    const mul = this.launchBoost;
    if (mul === 1) return this.combat;
    return { ...this.combat, growthScale: (this.combat.growthScale ?? 1) * mul };
  }

  /** Advance the match clock and, in overtime, shrink the blast zone. */
  updateClock() {
    if (this.phase !== 'play') return;
    this.clock++;
    if (!this.squeeze) return;
    if (this.clock === this.squeeze.start) this.events.push({ type: 'squeeze', frames: this.squeeze.frames });
    if (this.clock >= this.squeeze.start) {
      this.blastZone = Game.squeezedZone(this.stage.blastZone, this.squeeze.min, this.squeezeT);
    }
  }

  /** A fighter that just wriggled free shoves the others within escapePushRadius away from it. */
  wriggleShove(f, live) {
    const m = f.mech;
    const fc = f.hurtboxRect();
    const cx = (fc.left + fc.right) / 2;
    const cy = (fc.top + fc.bottom) / 2;
    for (const o of live) {
      if (o === f || o.intangible || o.invincible > 0 || o.state === 'grabbed') continue;
      const r = o.hurtboxRect();
      const dx = (r.left + r.right) / 2 - cx;
      const dy = (r.top + r.bottom) / 2 - cy;
      if (dx * dx + dy * dy > m.escapePushRadius * m.escapePushRadius) continue;
      const dir = dx === 0 ? -f.facing : Math.sign(dx);
      o.applyHit({ vx: dir * m.escapePush, vy: -m.escapePush * 0.45, hitstun: m.escapePushStun, facing: -dir });
      o.events.push({ type: 'shoved', id: o.id, by: f.id, x: o.x, y: o.y, facing: -dir });
    }
  }

  /** Everything that changes during the match, as plain data (snapshot.js). Restore it with restore(). */
  snapshot() {
    return snapshotGame(this);
  }

  /**
   * Rewind (or fast-forward) to `snap`, from snapshot() on this game or on one built with the same
   * options. Stepping on from there with the same inputs gives exactly the same states again.
   */
  restore(snap) {
    return restoreGame(this, snap);
  }

  get fighter() {
    return this.fighters[0];
  }

  get dummy() {
    return this.fighters.find((f) => f.kind === 'dummy') ?? null;
  }

  get cpu() {
    return this.fighters.find((f) => f.kind === 'cpu') ?? null;
  }

  /**
   * Advance one step. `inputs` is an array with one InputFrame per fighter, in slot order (two
   * players: `[p1Frame, p2Frame]`), or just player 1's InputFrame. A CPU fighter without one asks
   * its CpuController, which targets player 1. Any other fighter without one gets NO_INPUT, which
   * is how the training dummy stands still.
   */
  step(inputs) {
    this.frame++;
    this.events.length = 0;
    if (this.phase === 'countdown' && this.frame > this.countdownFrames) {
      this.phase = 'play';
      this.events.push({ type: 'go' });
    }
    this.updateClock();
    const list = this.phase === 'countdown' ? [] : Array.isArray(inputs) ? inputs : [inputs];
    // Every CPU decides from the same pre-step state, before anyone moves. `hunted` counts the
    // CPUs already after each fighter (their targets from the last step).
    const hunted = new Map();
    for (const brain of this.cpus.values()) if (brain.targetId) hunted.set(brain.targetId, (hunted.get(brain.targetId) ?? 0) + 1);
    let frames = this.fighters.map((f, i) => {
      const brain = this.cpus.get(f);
      if (list[i] || !brain || this.phase === 'countdown') return list[i] ?? NO_INPUT;
      // Its target: the closest other fighter still in (player 1 in a one-player game).
      if (brain.targetId) hunted.set(brain.targetId, hunted.get(brain.targetId) - 1); // not counting itself
      const target = brain.pickTarget(f, this.fighters, hunted);
      if (brain.targetId) hunted.set(brain.targetId, (hunted.get(brain.targetId) ?? 0) + 1);
      return brain.think(f, target, this.stage, this);
    });
    // A stage with things to pick up takes the presses meant for them (demolition/props.js).
    if (this.stage.inputs) frames = this.stage.inputs(this, frames);
    const live = this.fighters.filter((f) => !f.out);
    // One fighter per ledge: a ledge someone hangs on can't be grabbed; on the same step the
    // lower slot grabs first.
    const ledgesTaken = new Set(live.filter((f) => f.state === 'ledge').map((f) => f.ledgeId));
    for (const f of live) f.step(frames[f.slot], this.stage, ledgesTaken);
    // Wriggle free: whoever broke out shoves everyone close by away.
    for (const f of live) if (f.events.some((e) => e.type === 'wriggle')) this.wriggleShove(f, live);

    // Projectiles: the ones already out move, then this step's throws appear where they were fired.
    const bz = this.blastZone;
    // Late in overtime the top edge comes down to where people come back, and past it on the breakable stages:
    // they come back lower, far enough in that a double jump (177 at most) doesn't cost them the next life too.
    const respawn = { x: this.stage.respawn.x, y: Math.max(this.stage.respawn.y, bz.top + 190) };
    for (const pr of this.projectiles) {
      pr.step(this.stage, this.events, this.fighters);
      if (!pr.dead && (pr.x < bz.left || pr.x > bz.right || pr.y < bz.top || pr.y > bz.bottom)) pr.dead = true;
    }
    for (const f of live) {
      for (const s of f.spawns) {
        // A kind with a `limit` (a boomerang) can't be thrown again while that many are out.
        const limit = PROJECTILES[s.kind]?.limit;
        if (limit && this.projectiles.filter((p) => !p.dead && p.owner === f.id && p.kind === s.kind).length >= limit) continue;
        const pr = new Projectile({ id: `proj${this.projectileCount++}`, owner: f.id, ...s });
        this.projectiles.push(pr);
        this.events.push({ type: 'projectile', id: pr.id, kind: pr.kind, owner: f.id, x: pr.x, y: pr.y });
      }
    }

    // The cannon and the hat: they land, get knocked about, go off and are picked up.
    if (this.gadgets) {
      stepGadgets(this, live, this.events);
      stepSpacetime(this, live, this.events); // the Professor's pull, slow time and wormholes
    }

    if (this.luck !== undefined) stepSupers(this, live, this.events);

    // Items drop, move, and do their thing to whoever touches (or whacks) them.
    if (this.items) this.items.step(this, this.events);

    // Grabs: escapes, pummels, held fighters placed in front of their holders, throws released.
    resolveGrabs(live, this.events, this.combat);

    // Stage hazards: the seesaw reacts to this step's landings, the wrecking ball swings and hits.
    stepHazards(this, this.events);

    for (const f of live) {
      // (Juice Boy on his way over: up there is where he means to be.)
      if (f.x < bz.left || f.x > bz.right || (f.y < bz.top && !f.aloft) || f.y > bz.bottom) {
        if (this.phase === 'over') {
          f.respawn(respawn.x, respawn.y, this.invincibleFrames); // it is decided: nobody loses a life now
          continue;
        }
        if (f.stocks !== null) f.stocks--;
        // A KO from a juiced fighter's hit: KO*, pending review (cosmetic, and counted for them).
        const by = f.lastHitJuiced ? this.fighters.find((o) => o.id === f.lastHitBy && o !== f) : null;
        if (by) by.asteriskKOs++;
        // Where it left the arena, for the KO flare.
        this.events.push({ type: 'ko', id: f.id, x: f.x, y: f.y, vx: f.vx, vy: f.vy, stocks: f.stocks, ...(by && { by: by.id, asterisk: true }) });
        if (f.stocks === 0) {
          f.out = true;
          f.vx = f.vy = 0;
          f.hitpause = 0;
          f.holding = f.grabbedBy = f.lugs = f.bodyHit = null; // resolveHits' syncGrabs lets the other go
        } else {
          f.respawn(respawn.x, respawn.y, this.invincibleFrames);
        }
      }
    }
    if (this.phase === 'play' && this.stocks !== null && this.fighters.length > 1) {
      const left = this.fighters.filter((f) => !f.out);
      // Over when one fighter is left, or only teammates (lineup `team`): the first one left wins.
      if (left.length <= 1 || left.every((f) => f.team != null && f.team === left[0].team)) {
        this.phase = 'over';
        this.overFrame = this.frame;
        this.winner = left[0]?.id ?? null;
        this.events.push({ type: 'gameover', winner: this.winner });
      }
    }

    // After everyone has moved, so hits use this step's positions (the ones that get drawn).
    resolveHits(
      this.fighters.filter((f) => !f.out),
      this.events,
      this.hitCombat(),
      this.projectiles,
    );
    for (const pr of this.projectiles) pr.checkCatch(this.fighters, this.events);
    this.projectiles = this.projectiles.filter((pr) => !pr.dead);
    for (const f of live) for (const e of f.events) this.events.push(e);
    // Last: a breakable stage reads this step's events (hits, landings, smashes) and changes.
    this.stage.step?.(this, this.events);
  }
}
