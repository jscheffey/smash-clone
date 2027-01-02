// Rule-based CPU opponent. It drives a fighter through the same InputFrame that the keyboard
// and touch controls produce, so the fighter can't tell a CPU from a person:
//   { dirX, dirY, up, down, jump, attack, special, shield, upPressed, downPressed, jumpPressed, ... }
// Pure: no DOM, timers or Math.random. Its few coin flips come from a seeded generator, so the
// same game state and seed always give the same frames.
import { CPU, MECHANICS } from './config.js';
import { staleMultiplier } from './combat.js';
import { attackSlot, specialSlot, warpVector } from './fighter.js';
import { ballAhead } from './hazards.js';
import { chooseSuper, dodgeSupers, steerSuper } from './supercpu.js';

/**
 * One CPU brain per fighter. Call `think(self, target, stage)` once per simulation step, before
 * `self.step()`, and pass the returned frame to it. `target` may be null (nothing to fight).
 */
export class CpuController {
  constructor({ params = CPU, seed = 1, mechanics = MECHANICS } = {}) {
    this.p = params;
    this.mech = mechanics;
    this.seed = seed;
    this.reset();
  }

  /** Forget everything (e.g. when the match restarts). */
  reset() {
    this.held = { jump: false, down: false, up: false, attack: false, special: false, shield: false }; // buttons held on the previous step
    this.pummels = 0; // pummels done in the current grab
    this.cooldown = 0; // steps until the next attack press is allowed
    this.seen = []; // recent target snapshots, oldest first, for the reaction delay
    this.rngState = this.seed >>> 0 || 1;
    this.grabRngState = (Math.imul(this.seed, 0x9e3779b1) ^ 0x85ebca6b) >>> 0 || 1; // grab/mash flips
    this.specialRngState = (Math.imul(this.seed, 0x85ebca6b) ^ 0xc2b2ae35) >>> 0 || 1; // special flips
    this.specialCooldown = 0; // steps until the next special may be chosen
    this.tick = 0;
    this.hesitate = 0; // steps left of holding back
    this.hopIn = false; // committed to a short hop toward the target
    this.ledgeWait = -1; // steps left before acting while hanging on a ledge (-1: not chosen yet)
    this.ledgeOption = null; // what it will do from the ledge: 'climb', 'jump' or 'attack'
    this.flailing = false; // in hitstun: flailing toward the stage centre (decided by coin flips)
    // Defence and spacing decisions use a stream of their own, so adding them didn't shift the
    // older decisions for a seed.
    this.defRngState = (Math.imul(this.seed, 0xc2b2ae35) ^ 0x27d4eb2f) >>> 0 || 1;
    this.shieldFor = null; // the attack (or projectile) it last decided about shielding
    this.blocking = false; // ... and whether it decided to shield it
    this.shieldHold = 0; // steps the shield has been up
    this.spacing = 0; // steps left of hanging back at spaceDistance
    this.punish = 0; // steps left of running in on a whiff
    this.targetId = null; // who it is fighting (pickTarget)
    // Follow-ups and edge-guards: decided once per launch / per trip off the stage, from a stream
    // of their own (so older decisions for a seed are unchanged).
    this.pressRngState = (Math.imul(this.seed, 0x27d4eb2f) ^ 0x165667b1) >>> 0 || 1;
    this.lastSeenState = null; // the target's state as last perceived
    this.following = false; // chasing the current launch
    this.wasOff = false; // the target was off the stage as last perceived
    this.guarding = false; // edge-guarding the current trip off the stage
    this.guardHop = false; // hopped off the edge to meet it with an aerial
    this.ballSwing = 0; // the wrecking-ball swing it last decided about (dodgeBall)
    this.ballDodging = false; // ... and whether it dodges that one
    this.overBall = false; // in the air over it: jump stays held, to come down behind it
    // Supers (supercpu.js), its own and everybody else's, from a stream of their own.
    this.superRngState = (Math.imul(this.seed, 0x165667b1) ^ 0x9e3779b1) >>> 0 || 1;
    this.superNote = null; // what it makes of the one under way
    this.superSeen = null; // the last one it decided whether to heed, and whether it does
    this.superHeeds = false;
    this.superLife = -1; // which life it is on (its stocks), and since when it has carried this life's
    this.superSince = 0;
    this.superWay = 0; // the way it has turned back under Juice Boy's shadow, until it is out from under it
    this.urgent = false; // this step's buttons are about a super: nothing else comes first
  }

  /**
   * `world` (optional) is { projectiles }: what else is flying about, for shielding. Game passes it.
   */
  think(self, target, stage, world = null) {
    this.tick++;
    this.stage = stage;
    this.world = world;
    this.urgent = false;
    const seen = this.perceive(target);
    const want = this.decide(self, seen, stage);
    stage.adjustCpu?.(this, self, seen, want); // a floor with holes in it (demolition/site.js)
    // Just off the ground in a full hop: letting go of jump now would still make it a short one.
    // And over the wrecking ball it is held all the way: that falls slower.
    if (self.grounded && self.state !== 'jumpsquat' && !want.jump) this.overBall = false;
    if ((self.tapFrames > 0 && !this.hopIn) || (this.overBall && self.state === 'air')) want.jump = want.holdJump = true;
    // It aims and throws down, and drops through things, but doesn't duck.
    if (DUCK_FROM.includes(self.state) && want.dirY > 0 && !want.attack && !want.special) want.dirY = 0;
    return this.press(want);
  }

  /**
   * Who to fight among `fighters` (free-for-all): the closest other fighter still in, counting a
   * respawn-invincible or held one as further away. It sticks with its current target unless
   * another is clearly closer (under 70% of the distance), so it doesn't dither between two.
   * `hunted` (optional) maps a fighter id to how many other CPUs are after it: each counts as
   * gangPenalty further away, so a free-for-all's CPUs spread out instead of all mobbing one.
   */
  pickTarget(self, fighters, hunted = null) {
    let current = null;
    let best = null;
    let bestD = Infinity;
    const gang = (o) => (hunted?.get(o.id) ?? 0) * (this.p.gangPenalty ?? 0);
    const dist = (o) => vecLen(o.x - self.x, o.y - self.y) + (o.invincible > 0 ? 300 : 0) + (o.state === 'grabbed' ? 200 : 0) + gang(o);
    for (const o of fighters) {
      if (o === self || o.out || (o.team != null && o.team === self.team)) continue;
      const d = dist(o);
      if (o.id === this.targetId) current = { o, d };
      if (d < bestD) {
        best = o;
        bestD = d;
      }
    }
    const pick = !current || (best && bestD < current.d * 0.7) ? best : current.o;
    if ((pick?.id ?? null) !== this.targetId) this.seen.length = 0; // a new target: fresh eyes
    this.targetId = pick?.id ?? null;
    return pick;
  }

  /** Deterministic coin flip in [0, 1) (mulberry32). */
  random(stream = 'rngState') {
    let t = (this[stream] = (this[stream] + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** What the CPU believes about the target: its state `reactionFrames` steps ago. */
  perceive(target) {
    if (!target) {
      this.seen.length = 0;
      return null;
    }
    this.seen.push({
      x: target.x,
      y: target.y,
      grounded: target.grounded,
      groundId: target.groundId,
      hurtbox: target.hurtboxRect(),
      state: target.state,
      percent: target.percent,
      stocks: target.stocks,
      vx: target.vx,
      vy: target.vy,
      rally: target.rally,
      // Its attack, for shielding and whiff punishing: the move, how far into it, and where.
      attack:
        target.state === 'attack'
          ? { move: target.move, frame: target.stateFrame, facing: target.facing, x: target.x, y: target.y, key: `${target.id}:${target.attackSeq}` }
          : null,
    });
    if (this.seen.length > this.p.reactionFrames + 1) this.seen.shift();
    // A launched target is tracked closely (it knows where it sent it): comboReactionFrames late.
    const last = this.seen.length - 1;
    const now = this.seen[last];
    const i = now.state === 'hitstun' && this.p.comboReactionFrames != null ? Math.max(0, last - this.p.comboReactionFrames) : 0;
    // Like a person, it guesses where the target has got to since: its old position carried on
    // along its old velocity for `predict` of the delay.
    const old = this.seen[i];
    const k = (last - i) * (this.p.predict ?? 0);
    if (!k || (!old.vx && !old.vy)) return old;
    const ox = old.vx * k;
    const oy = old.grounded ? 0 : old.vy * k;
    const hb = old.hurtbox;
    return { ...old, x: old.x + ox, y: old.y + oy, hurtbox: { left: hb.left + ox, right: hb.right + ox, top: hb.top + oy, bottom: hb.bottom + oy } };
  }

  /** Pick which buttons to hold this step. Returns { dirX, dirY, jump, holdJump, down, attack }. */
  decide(self, target, stage) {
    const p = this.p;
    const main = stage.groundFor?.(self, this) ?? mainGround(stage);
    const want = { dirX: 0, dirY: 0, jump: false, holdJump: false, down: false, attack: false, special: false };
    if (this.cooldown > 0) this.cooldown--;
    if (this.hesitate > 0) this.hesitate--;
    if (this.specialCooldown > 0) this.specialCooldown--;

    // Grabs: mash out when held; pummel, then throw, when holding.
    if (!self.holding) this.pummels = 0;
    if (self.state === 'grabbed') return this.mash(want);
    if (self.state === 'grabbing') return this.chooseThrow(self, target, want);

    // Launched or attacking: no control anyway. Hold no buttons so the next press is a fresh one.
    // Launched, it may flail toward the stage centre (and up, when below the stage top).
    if (self.state === 'hitstun') {
      this.hopIn = false;
      // Mid-combo: maybe wriggle free, more likely the longer the combo or the nearer the edge.
      if (self.canEscape && this.tick % p.thinkEvery === 0 && p.escapeChance > 0) {
        const bz = stage.blastZone;
        const nearEdge = bz && Math.min(self.x - bz.left, bz.right - self.x, self.y - bz.top) < p.escapeEdge;
        if ((self.rally >= 3 || nearEdge) && this.random('defRngState') < p.escapeChance) {
          want.shield = true;
          return want;
        }
      }
      if (this.tick % p.thinkEvery === 0) this.flailing = this.random() < (p.flailChance ?? this.mech.cpuFlailChance);
      if (this.flailing && !self.grounded) {
        want.dirX = Math.sign(-self.x);
        if (self.y > main.top) want.dirY = -1;
      }
      return want;
    }
    if (self.state === 'attack' || self.state === 'landing') {
      this.cooldown = p.attackCooldown;
      // An aerial or the up special off the stage: keep drifting back toward the ledge.
      if (!self.grounded && isOffstage(self, main)) want.dirX = this.recover(self, main, stage, { ...want }).dirX;
      if (self.state === 'attack') this.steerMove(self, target, main, want);
      return want;
    }
    if (self.state === 'jumpsquat') {
      // Keep jump held for a full hop; let go for a short hop in.
      want.jump = want.holdJump = !this.hopIn;
      if (target) want.dirX = Math.sign(target.x - self.x);
      return want;
    }
    if (self.grounded) this.hopIn = false;
    if (self.state !== 'ledge') this.ledgeWait = -1;
    if (self.state === 'ledgeclimb') return want;
    if (self.state === 'ledge') return this.fromLedge(self, target, stage, want);

    // Off the stage: get back before anything else (unless it hopped off to meet a recovering
    // target with an aerial and still has its jump to get back).
    if (!self.grounded && isOffstage(self, main)) {
      if (this.guardHop && target && self.airJumpsLeft > 0 && self.vy < 4 && this.cooldown === 0) {
        const pick = this.chooseAttack(self, target, Math.sign(target.x - self.x), null, true);
        if (pick) {
          want.attack = true;
          want.dirX = pick.dirX;
          want.dirY = pick.dirY;
          return want;
        }
      }
      this.guardHop = false;
      return this.recover(self, main, stage, want);
    }

    // Stage hazards: don't stand under the wrecking ball when it comes through.
    const dodge = this.dodgeBall(self, stage, want);
    if (dodge) return dodge;
    // Nor near a Critical Mass about to go off (the Professor's own included).
    const clear = this.clearOfMass(self, main, want) ?? dodgeSupers(this, self, main, want);
    if (clear) return clear;

    if (!target) {
      this.shieldHold = 0;
      return want;
    }
    const dx = target.x - self.x;
    const dy = target.y - self.y; // negative: the target is higher up
    const dir = Math.sign(dx);

    // Shield: keep it up while the attack it saw coming is still out, then let go (grabbing out
    // of shield if the target whiffed in reach).
    if (self.state === 'shield') {
      this.shieldHold++;
      const threat = this.threat(self, target) || this.projectileThreat(self);
      const low = self.shieldHp < self.p.shieldMax * p.shieldLowHp;
      if (this.grabReach(self, target, dir) && this.whiffed(target)) {
        want.shield = want.attack = true;
        this.shieldHold = 0;
        return want;
      }
      if ((threat || this.shieldHold < p.shieldMin) && this.shieldHold < p.shieldMax && !low) {
        want.shield = true;
        return want;
      }
      this.shieldHold = 0;
      return want;
    }
    if (self.grounded && (self.state === 'idle' || self.state === 'run') && p.shieldChance > 0) {
      const key = this.threat(self, target) || this.projectileThreat(self);
      if (key && key !== this.shieldFor) {
        this.shieldFor = key;
        this.blocking = this.random('defRngState') < p.shieldChance;
      }
      if (key && this.blocking) {
        const pose = self.moves[self.moveIdFor('dspecial')];
        if (pose?.counter && !(self.cooldowns[self.moveIdFor('dspecial')] > 0) && this.random('specialRngState') < p.counterChance) {
          want.special = true;
          want.dirY = 1;
          return want;
        }
        want.shield = true;
        this.shieldHold = 0;
        return want;
      }
    }

    // Helpless after a recovery move: just drift back.
    if (self.state === 'helpless') {
      want.dirX = Math.sign(-self.x);
      return want;
    }

    if (chooseSuper(this, self, main, want)) return want;

    // Pressing an advantage: chase a launched target for a follow-up, guard the edge against one
    // trying to get back.
    const pressed = this.pressAdvantage(self, target, main, want);
    if (pressed) return pressed;

    // A shielding target in grab reach gets grabbed; a standing one sometimes.
    if (this.wantsGrab(self, target, dir)) {
      want.shield = true;
      want.attack = true;
      return want;
    }

    // In reach: attack toward the target with a move that reaches it. Not in the air past the
    // edge with no double jump left: an aerial there carries it down to its doom.
    const risky = !self.grounded && self.airJumpsLeft === 0 && (self.x < main.left || self.x > main.right);
    // Juice Boy's full jug: the Gusher as soon as it reaches, or anyway just before it overflows.
    if (this.cooldown === 0 && !risky && this.gushNow(self, target, dir)) {
      want.special = true;
      return want;
    }
    // The Professor's hair is charged: Critical Mass on someone near enough to be drawn in.
    if (this.cooldown === 0 && !risky && this.massNow(self, target, dir)) {
      want.special = true;
      return want;
    }
    // A cannon beside it that doesn't point at its target: knock it round.
    const turn = this.turnCannon(self, target);
    if (turn) {
      want.attack = true;
      want.dirX = turn;
      return want;
    }
    const pick = this.cooldown === 0 && !risky ? this.chooseAttack(self, target, dir, main) : null;
    if (pick) {
      want.attack = true;
      want.dirX = pick.dirX;
      want.dirY = pick.dirY;
      return want;
    }

    // A mistake: swinging at a target that is close but not in reach.
    if (
      this.cooldown === 0 &&
      self.grounded &&
      p.whiffChance > 0 &&
      this.tick % p.thinkEvery === 0 &&
      Math.abs(dx) < p.whiffRange &&
      this.random('defRngState') < p.whiffChance
    ) {
      want.attack = true;
      return want;
    }

    // Specials: projectiles from range, a dash to close in, an armored burst, a rare slam.
    const sp = this.cooldown === 0 && !risky ? this.chooseSpecial(self, target, dir, main) : null;
    if (sp) {
      want.special = true;
      want.dirX = sp.dirX;
      want.dirY = sp.dirY;
      return want;
    }

    // Every few steps, maybe change plans: hold back for a moment, or hop in with an aerial.
    const sameLevel = Math.abs(dy) <= p.climbHeight;
    if (this.tick % p.thinkEvery === 0 && self.grounded && this.hesitate === 0) {
      const roll = this.random();
      if (roll < p.hesitateChance) this.hesitate = p.hesitateFrames;
      else if (sameLevel && Math.abs(dx) < p.hopInRange && roll < p.hesitateChance + p.hopInChance) {
        this.hopIn = true;
      }
    }

    // Spacing: sometimes hang back just out of reach and wait for a whiff, then run in on it.
    // Spacing that drew no whiff ends in a walk in, so a patient target still gets pressured.
    if (this.spacing > 0 && --this.spacing === 0) this.punish = 30;
    if (target.state === 'shield') this.spacing = 0; // a turtling target gets walked up to and grabbed
    if (this.punish > 0) this.punish--;
    if (this.whiffed(target) && Math.abs(dx) < p.punishRange && sameLevel) {
      this.spacing = 0;
      this.punish = 20;
    }
    if (
      p.spacingChance > 0 &&
      this.tick % p.thinkEvery === 0 &&
      this.spacing === 0 &&
      this.punish === 0 &&
      self.grounded &&
      target.grounded &&
      target.state !== 'shield' &&
      sameLevel &&
      Math.abs(dx) < p.spaceDistance * 2.5 &&
      this.random('defRngState') < p.spacingChance
    ) {
      this.spacing = p.spaceFrames;
    }

    const hat = this.hatAhead(self, target);
    if (hat) {
      want.dirX = hat;
      return want;
    }
    if (self.grounded) {
      // (Somebody already out may last have stood on a floor that has since gone: the Airport's.)
      const ground = stage.byId[self.groundId] ?? main;
      if (this.punish > 0 && sameLevel) {
        want.dirX = ground.id === main.id ? keepOnGround(self.x, dir, main, p.edgeMargin) : dir;
        return want;
      }
      if (this.spacing > 0 && sameLevel && target.grounded && !this.hopIn) {
        const d = Math.abs(dx);
        if (d < p.spaceDistance - p.spaceBand) want.dirX = -dir;
        else if (d > p.spaceDistance + p.spaceBand) want.dirX = dir;
        if (ground.id === main.id) want.dirX = keepOnGround(self.x, want.dirX, main, p.edgeMargin);
        return want;
      }
      if (this.hopIn) {
        want.jump = true;
        want.dirX = dir;
        return want;
      }
      if (this.hesitate > 0) return want;
      // The target stands on a higher platform: get under it, then full hop.
      // (Its ground as last seen may have since collapsed, on the Demolition Site.)
      const plat = target.grounded ? stage.byId[target.groundId] : null;
      if (dy < -p.climbHeight && plat) {
        const under = self.x > plat.left && self.x < plat.right;
        if (under) want.jump = true;
        else want.dirX = Math.sign(clamp(self.x, plat.left + 20, plat.right - 20) - self.x);
        return want;
      }
      // The target is below us: drop through a pass-through platform.
      if (dy > p.dropHeight && ground.oneWay) {
        want.down = true;
        return want;
      }
      // Walk toward the target, but never off the main platform.
      if (Math.abs(dx) > p.closeEnough) want.dirX = dir;
      if (ground.id === main.id) want.dirX = keepOnGround(self.x, want.dirX, main, p.edgeMargin);
      return want;
    }

    // Airborne over the stage: drift toward the target, and double jump if it's well above us
    // and we're already coming down.
    if (Math.abs(dx) > p.closeEnough / 2) want.dirX = dir;
    if (dy < -p.climbHeight && self.vy > 0 && self.airJumpsLeft > 0) want.jump = true;
    return want;
  }

  /**
   * Follow-ups and edge-guards. Returns the buttons to hold, or null to carry on as usual.
   * - Follow-up: when it sees the target launched (a new hitstun), with `followChance` it chases:
   *   no attack cooldown beyond `followCooldown`, aims at where the target will be in
   *   `followLead` steps, jumps after one flying above it (short hop if it's close), and swings
   *   whatever reaches (chooseAttack: up strong, uair, nair...).
   * - Edge-guard: when the target goes off the stage, with `edgeGuardChance` it waits at the
   *   ledge facing out (`edgeGuardSpot` in from the edge) and swings a strong at it as it comes
   *   back; with `edgeHopChance`, a target coming back high and close gets met off the stage by an
   *   aerial (only with the double jump left to return).
   */
  pressAdvantage(self, target, main, want) {
    const p = this.p;
    const launched = target.state === 'hitstun';
    if (launched && this.lastSeenState !== 'hitstun') this.following = this.random('pressRngState') < (p.followChance ?? 0);
    this.lastSeenState = target.state;
    if (!launched) this.following = false;
    const off = !target.grounded && target.state !== 'ledgeclimb' && (target.x < main.left || target.x > main.right || target.y > main.top + 10);
    if (off && !this.wasOff) {
      this.guarding = this.random('pressRngState') < (p.edgeGuardChance ?? 0);
      this.guardHop = false;
    }
    this.wasOff = off;
    if (!off) this.guarding = false;

    if (off && this.guarding && !isOffstage(self, main)) return this.edgeGuard(self, target, main, want);
    if (!this.following || off) return null;

    // Chase the launch.
    this.cooldown = Math.min(this.cooldown, p.followCooldown ?? 0);
    const lead = p.followLead ?? 0;
    const px = clamp(target.x + target.vx * lead, main.left + p.edgeMargin, main.right - p.edgeMargin);
    const py = target.y + target.vy * lead;
    const dir = Math.sign(target.x - self.x);
    if (this.cooldown === 0) {
      const pick = this.chooseAttack(self, target, dir, main, true);
      if (pick) {
        want.attack = true;
        want.dirX = pick.dirX;
        want.dirY = pick.dirY;
        return want;
      }
    }
    const dx = px - self.x;
    const above = self.y - py; // how far above us it will be
    if (self.grounded) {
      if (self.state !== 'idle' && self.state !== 'run') return null;
      if (above > p.followJumpAbove && Math.abs(dx) < p.followJumpRange) {
        this.hopIn = above < p.followFullHopAbove; // short hop for a low target
        want.jump = true;
        want.dirX = Math.sign(dx);
        return want;
      }
      if (Math.abs(dx) > p.closeEnough / 2) want.dirX = keepOnGround(self.x, Math.sign(dx), main, p.edgeMargin);
      return want;
    }
    if (Math.abs(dx) > 8) want.dirX = Math.sign(dx);
    if (above > p.climbHeight && self.vy > 0 && self.airJumpsLeft > 0 && Math.abs(dx) < p.followJumpRange) want.jump = true;
    return want;
  }

  /** Waiting at the edge for a recovering target: face out, swing what reaches, maybe hop out. */
  edgeGuard(self, target, main, want) {
    const p = this.p;
    const side = target.x < (main.left + main.right) / 2 ? -1 : 1;
    const edge = side < 0 ? main.left : main.right;
    const spot = edge - side * p.edgeGuardSpot;
    if (!self.grounded) {
      if (Math.abs(spot - self.x) > 8) want.dirX = Math.sign(spot - self.x);
      return want;
    }
    if (self.state !== 'idle' && self.state !== 'run') return null;
    if (this.cooldown === 0) {
      const pick = this.chooseAttack(self, target, side, main, true);
      if (pick) {
        want.attack = true;
        want.dirX = pick.dirX;
        want.dirY = pick.dirY;
        return want;
      }
    }
    const d = spot - self.x;
    if (Math.abs(d) > 10) {
      want.dirX = Math.sign(d);
      return want;
    }
    if (self.facing !== side) {
      want.dirX = side; // turn to face out (one step of walking)
      return want;
    }
    // A target coming back high and close: hop out and meet it with an aerial.
    const high = target.y < main.top - 20;
    const close = Math.abs(target.x - edge) < p.edgeHopRange;
    if (high && close && self.airJumpsLeft > 0 && this.tick % p.thinkEvery === 0 && this.random('pressRngState') < (p.edgeHopChance ?? 0)) {
      this.guardHop = true;
      this.hopIn = true;
      want.jump = true;
      want.dirX = side;
    }
    return want;
  }

  /**
   * An attack (direction to hold with the attack press) whose move would reach the target if
   * pressed now, or null. On the ground: jab (if already facing it), side, up or down strong; in
   * the air: the aerial for each direction. Several in reach: the first, or with chance
   * `moveMixChance` another one.
   */
  chooseAttack(self, target, dir, main = null, eager = false) {
    // The down aerial fast-falls (the press is a fresh ▼): only well over the stage, at a target
    // that isn't below the stage's top (one hanging on a ledge would drag it off).
    const m = this.p.edgeMargin * 2;
    const overStage = !main || (self.x > main.left + m && self.x < main.right - m && target.y <= main.top);
    const options = self.grounded
      ? [
          ...(dir === 0 || dir === self.facing ? [{ dirX: 0, dirY: 0 }] : []),
          { dirX: dir || self.facing, dirY: 0 },
          { dirX: 0, dirY: -1 },
          { dirX: 0, dirY: 1 },
        ]
      : [
          { dirX: 0, dirY: 0 },
          { dirX: dir, dirY: 0 },
          { dirX: 0, dirY: -1 },
          ...(overStage ? [{ dirX: 0, dirY: 1 }] : []),
        ];
    const moveOf = (o) => self.moves[self.moveIdFor(attackSlot(self.grounded, self.facing, o.dirX, o.dirY))];
    // In the air, only an aerial whose hitbox comes out before it lands (landing cancels it).
    const fall = self.grounded ? Infinity : this.fallRoom(self);
    const reach = options.filter((o) => {
      const move = moveOf(o);
      if (move && !self.grounded) {
        const t = move.startup ?? 0;
        const vy = o.dirY > 0 && self.vy >= 0 ? (self.p.fastFallSpeed ?? self.vy) : self.vy; // ▼ fast-falls
        if (Math.max(0, vy) * t + 0.5 * self.p.gravity * t * t >= fall) return false;
      }
      const facing = self.grounded && o.dirX !== 0 && o.dirY === 0 ? o.dirX : self.facing;
      return move && this.inReach(self, move, facing, target) && (target.state !== 'duck' || lowEnough(self, move, target));
    });
    if (!reach.length) return null;
    // A heavy with armored strongs swings them as soon as they reach (they plough through the
    // target's light hits), on a coin flip of its own stream so other choices stay as they were.
    const armored = self.grounded ? reach.filter((o) => moveOf(o).armor) : [];
    if (armored.length && this.random('specialRngState') < this.p.armorChance) {
      return armored[Math.floor(this.random('specialRngState') * armored.length)];
    }
    // Stale moves hit softer (COMBAT.stale*), so like a player it mixes its finishers and
    // follow-ups: of the options that reach, only the freshest are picked from.
    const freshest = (pool) => {
      const fresh = pool.map((o) => staleMultiplier(self.staleMoves, self.moveIdFor(attackSlot(self.grounded, self.facing, o.dirX, o.dirY)), self.combat));
      const best = Math.max(...fresh);
      return pool.filter((o, i) => fresh[i] === best);
    };
    // A damaged target: finish with a strong that reaches.
    if (self.grounded && (target.percent ?? 0) >= this.p.finisherPercent) {
      const strongs = freshest(reach.filter((o) => o.dirX !== 0 || o.dirY !== 0));
      if (strongs.length) return strongs[Math.floor(this.random('defRngState') * strongs.length)];
    }
    // Pressing an advantage (a follow-up or an edge-guard): whatever reaches, a strong first.
    if (eager) {
      const strongs = self.grounded ? reach.filter((o) => o.dirX !== 0 || o.dirY !== 0) : [];
      const pool = freshest(strongs.length ? strongs : reach);
      return pool[Math.floor(this.random('pressRngState') * pool.length)];
    }
    // On the ground, wait until the quick first option (the jab, or the side move that turns
    // around) reaches, so it doesn't swing slow strongs from their longer range. (Over the head of
    // somebody ducking it never will: the first that is low enough, then.)
    const first = target.state === 'duck' ? options.find((o) => lowEnough(self, moveOf(o), target)) : options[0];
    if (self.grounded && reach[0] !== first) return null;
    // Usually the first (the jab, or the side move that turns to face the target); sometimes
    // another move that reaches.
    if (reach.length > 1 && this.random() < this.p.moveMixChance) return reach[1 + Math.floor(this.random() * (reach.length - 1))];
    // The first option has gone stale and a fresher one reaches: use that instead.
    const fresh = freshest(reach);
    if (!fresh.includes(reach[0])) return fresh[0];
    return reach[0];
  }

  /**
   * Juice Boy's jug is full: pour the Gusher when it reaches a level target he faces, or whatever
   * the reach once it is within `gushLate` steps of overflowing.
   */
  gushNow(self, target, dir) {
    if (!self.jugFullNow || !self.moves.nspecialFull) return false;
    if (self.jugFull >= self.p.jug.overflowFrames - this.p.gushLate) return true;
    const level = Math.abs(target.y - self.y) <= this.p.projectileHeight;
    return self.facing === dir && level && this.inReach(self, self.moves.nspecialFull, dir, target);
  }

  /**
   * A special to use now (the direction to hold with the special press), or null. Decided only on
   * think steps, from the special stream (seeded), after no attack reached:
   * - a projectile special (nspecial or sspecial with `spawn`) at a target roughly level and
   *   between projectileMin and projectileMax away, facing it (`projectileChance`), then not again
   *   for projectileCooldown steps;
   * - an armored special whose hitboxes reach (Juice Boy's splash; `armorChance`);
   * - a dashing side special to close in from dashMin..dashMax on the ground, with room before the
   *   edge (`dashChance`);
   * - the down special, rarely, at a close target over the middle of the stage (`slamChance`).
   */
  chooseSpecial(self, target, dir, main) {
    const p = this.p;
    if (this.specialCooldown > 0 || this.tick % p.thinkEvery !== 0 || !dir) return null;
    if (!self.grounded && main && isOffstage(self, main)) return null;
    const dx = Math.abs(target.x - self.x);
    const level = Math.abs(target.y - self.y) <= p.projectileHeight;
    const r = () => this.random('specialRngState');
    const moveFor = (slot) => {
      const id = self.moveIdFor(specialSlot(self.grounded, slot === 'sspecial' ? dir : 0, slot === 'dspecial' ? 1 : 0));
      // A special still cooling down (its `cooldown`) would only eat the press.
      return id && !(self.cooldowns[id] > 0) ? self.moves[id] : null;
    };
    const ns = moveFor('nspecial');
    const ss = moveFor('sspecial');
    const ds = moveFor('dspecial');
    // The Juice: once the target is worth finishing (or it is behind on stocks), from a safe
    // distance on the ground. No coin flip: it waits for the moment.
    if (ds?.juice !== undefined && self.canJuice && self.grounded && dx >= p.juiceRange) {
      const behind = self.stocks !== null && target.stocks != null && self.stocks < target.stocks;
      if (target.percent >= p.juicePercent || behind) {
        this.specialCooldown = p.projectileCooldown;
        return { dirX: 0, dirY: 1 };
      }
    }
    // Projectiles from range.
    if (level && dx >= p.projectileMin && dx <= p.projectileMax) {
      const shots = [];
      if ((ns?.spawn || ns?.deploy) && self.facing === dir && !self.hairFull) shots.push({ dirX: 0, dirY: 0 });
      if (ss?.spawn) shots.push({ dirX: dir, dirY: 0 });
      if (shots.length && r() < p.projectileChance) {
        this.specialCooldown = p.projectileCooldown;
        return shots[Math.floor(r() * shots.length)];
      }
    }
    if (!self.grounded) return null;
    // Slow Time: a target about to be in the bubble (it goes up in front of him).
    if (ds?.deploy?.kind === 'bubble' && self.facing === dir && dx <= p.bubbleRange && level && r() < p.bubbleChance) {
      this.specialCooldown = p.projectileCooldown;
      return { dirX: 0, dirY: 1 };
    }
    // Ring Light (the Looksmaxxer's stun flash): a close target in the cone that isn't shielding.
    if (ns?.ringLight && self.facing === dir && !target.shielding && target.state !== 'hitstun' && this.inReach(self, ns, dir, target) && r() < p.ringChance) {
      this.specialCooldown = p.projectileCooldown;
      return { dirX: 0, dirY: 0 };
    }
    // Selfie Stick: a long poke from about its tip range.
    if (ss?.stick && level && this.inReach(self, ss, dir, target) && r() < p.pokeChance) {
      this.specialCooldown = p.projectileCooldown;
      return { dirX: dir, dirY: 0 };
    }
    // Mog: the shove-and-glow-up when the target is in its burst.
    if (ds?.glowup !== undefined && self.glowFrames === 0) {
      if (this.inReach(self, ds, dir, target) && r() < p.mogChance) {
        this.specialCooldown = p.projectileCooldown;
        return { dirX: 0, dirY: 1 };
      }
    }
    // An armored burst that reaches (it would otherwise only come out by chance).
    if (ns?.armor && !ns.spawn && self.facing === dir && this.inReach(self, ns, dir, target) && r() < p.armorChance) {
      this.specialCooldown = p.projectileCooldown;
      return { dirX: 0, dirY: 0 };
    }
    // A dash to close the distance, if it won't carry it off the stage.
    if (ss && !ss.spawn && (ss.motion || ss.ride) && level && target.grounded && dx >= p.dashMin && dx <= p.dashMax) {
      const room = main ? (dir > 0 ? main.right - self.x : self.x - main.left) : Infinity;
      if (room > p.dashMax + p.edgeMargin * 2 && r() < (ss.ride ? p.rideChance : p.dashChance)) {
        this.specialCooldown = p.projectileCooldown;
        return { dirX: dir, dirY: 0 };
      }
    }
    // A rare slam on a close target, well inside the stage (not the Juice: that waits, above).
    const inside = !main || (self.x > main.left + p.edgeMargin * 4 && self.x < main.right - p.edgeMargin * 4);
    if (ds && !ds.counter && !ds.deploy && ds.juice === undefined && ds.glowup === undefined && inside && level && dx <= p.slamRange && r() < p.slamChance) {
      this.specialCooldown = p.projectileCooldown;
      return { dirX: 0, dirY: 1 };
    }
    return null;
  }

  // ---- Napoleon (and his things on the stage, which anyone can hit) ----------------------------

  /** Mid-move choices: tapping a slap again, steering a ride, the way to fly out of a cannon. */
  steerMove(self, target, main, want) {
    const p = this.p;
    const move = self.move;
    if (move.super) return steerSuper(this, self, want);
    if (move.repeat && self.hitIds.length && self.charge < move.repeat.max - 1 && self.stateFrame === move.repeat.at - 2) {
      if (this.random('specialRngState') < p.slapChance) want.attack = true;
    }
    if (move.aim) {
      const side = self.x < (main.left + main.right) / 2 ? -1 : 1;
      const out = side < 0 ? main.left - self.x : self.x - main.right;
      want.dirX = out > 40 ? -side : 0;
      want.dirY = out > 220 && self.y < main.top + 60 ? 0 : -1; // far out and not far down: low across
    }
    if (move.warp && self.stateFrame <= move.warp.frame) {
      const way = this.wayOut(self, move.warp, main);
      want.dirX = way.dirX;
      want.dirY = way.dirY;
    }
    if (move.ride && self.stateFrame >= move.ride.frames[0]) {
      const dir = self.facing;
      const room = dir > 0 ? main.right - self.x : self.x - main.left;
      if (room < p.dismount) want.special = true;
      else if (target && self.grounded && (target.x - self.x) * dir < -90) want.dirX = -dir; // ridden past: turn round
    }
  }

  /** The way to hold for a wormhole home: the one that comes out nearest to just above the ledge. */
  wayOut(self, warp, main) {
    const side = self.x < (main.left + main.right) / 2 ? -1 : 1;
    const toX = side < 0 ? main.left + 20 : main.right - 20;
    const toY = main.top - 40;
    let best = null;
    for (const [dirX, dirY] of [[0, -1], [-side, -1], [-side, 0], [-side, 1]]) {
      const [ux, uy] = warpVector(dirX, dirY);
      const x = self.x + ux * warp.distance;
      const y = self.y + uy * warp.distance;
      // Under the floor again is no good: count that as much further.
      const d = vecLen(x - toX, y - toY) + (y > main.top ? 200 : 0);
      if (!best || d < best.d) best = { d, dirX, dirY };
    }
    return best;
  }

  /** The Professor, hair charged, facing a level target close enough to be caught by Critical Mass. */
  massNow(self, target, dir) {
    const p = this.p;
    if (!self.hairFull || !self.moves.nspecialFull || self.facing !== dir || this.tick % p.thinkEvery !== 0) return false;
    const dx = Math.abs(target.x - self.x);
    if (dx < p.massMin || dx > p.massMax || Math.abs(target.y - self.y) > 120) return false;
    return this.random('specialRngState') < p.massChance;
  }

  /** A Critical Mass nearby (anyone's: it spares nobody): walk away from it. Null when there is none. */
  clearOfMass(self, main, want) {
    const pr = this.world?.projectiles?.find((o) => o.kind === 'mass' && !o.dead && Math.abs(o.x - self.x) < 170 && Math.abs(o.y - self.y) < 200);
    if (!pr || !self.grounded || (self.state !== 'idle' && self.state !== 'run')) return null;
    const away = Math.sign(self.x - pr.x) || 1;
    want.dirX = keepOnGround(self.x, away, main, this.p.edgeMargin);
    if (want.dirX === 0) want.shield = true; // nowhere to go
    return want;
  }

  /** The way to walk to pick its own hat up, or 0: hurt enough to want it, and nobody in the way. */
  hatAhead(self, target) {
    if (!self.tantrum || !self.grounded || self.percent < this.p.hatPercent) return 0;
    const hat = this.world?.gadgets?.find((g) => g.kind === 'hat' && g.owner === self.id);
    if (!hat?.groundId || Math.abs(hat.y - self.y) > 40) return 0;
    const dx = hat.x - self.x;
    if (Math.abs(dx) > this.p.hatRange) return 0;
    const between = (target.x - self.x) * Math.sign(dx);
    return between > 0 && between < Math.abs(dx) ? 0 : Math.sign(dx);
  }

  /** The way to swing at a loaded cannon in reach that doesn't point at the target, or 0. */
  turnCannon(self, target) {
    const list = this.world?.gadgets;
    if (!list?.length || this.cooldown > 0 || !self.grounded || this.tick % this.p.thinkEvery !== 0) return 0;
    const dir = Math.sign(target.x - self.x) || self.facing;
    const move = self.moves[self.moveIdFor('side')];
    for (const g of list) {
      if (g.kind !== 'cannon' || g.fired || g.facing === dir || g.fuse < 16) continue;
      const hurtbox = { left: g.x - g.w / 2, right: g.x + g.w / 2, top: g.y - g.h / 2, bottom: g.y + g.h / 2 };
      if (this.inReach(self, move, dir, { hurtbox }) && this.random('specialRngState') < this.p.cannonChance) return dir;
    }
    return 0;
  }

  /**
   * The target's attack it can see that will still hit it: a hitbox not yet over that, placed
   * where the target was, reaches its hurtbox grown by shieldSlack. Returns the attack's key, or
   * null. It sees the attack `reactionFrames` late, so it counts that many frames as gone.
   */
  threat(self, target) {
    const a = target?.attack;
    if (!a || !a.move || a.move.super) return null; // (no use shielding a super: dodgeSupers)
    const now = a.frame + this.seen.length - 1;
    const me = self.hurtboxRect();
    const s = this.p.shieldSlack;
    const hits = a.move.hitboxes.some((hb) => {
      if (hb.frames[1] <= now) return false;
      const cx = a.x + a.facing * hb.x;
      const cy = a.y + hb.y;
      return cx - hb.w / 2 < me.right + s && cx + hb.w / 2 > me.left - s && cy - hb.h / 2 < me.bottom + s && cy + hb.h / 2 > me.top - s;
    });
    return hits ? a.key : null;
  }

  /** The target is (as far as it can see) in the recovery of an attack whose hitboxes are over. */
  whiffed(target) {
    const a = target?.attack;
    if (!a || !a.move?.hitboxes.length) return false;
    const now = a.frame + this.seen.length - 1;
    return a.move.hitboxes.every((hb) => hb.frames[1] <= now) && now < (a.move.frames ?? 0);
  }

  /** Another fighter's projectile flying at it, close and level: its id, or null. */
  projectileThreat(self) {
    const list = this.world?.projectiles;
    if (!list) return null;
    const me = self.hurtboxRect();
    const cx = (me.left + me.right) / 2;
    for (const pr of list) {
      if (pr.dead || pr.owner === self.id || pr.super) continue;
      const dx = cx - pr.x;
      if (Math.abs(dx) > this.p.projectileShieldRange || Math.sign(pr.vx) !== Math.sign(dx)) continue;
      if (pr.y + pr.h / 2 < me.top - 20 || pr.y - pr.h / 2 > me.bottom + 20) continue;
      return pr.id;
    }
    return null;
  }

  /** Facing a grounded target its grab box would reach now. */
  grabReach(self, target, dir) {
    if (dir !== self.facing || !target.grounded) return false;
    const id = self.moveIdFor('grab');
    const gb = id && self.moves[id].grabbox;
    return !!gb && this.inReach(self, { hitboxes: [gb] }, self.facing, target);
  }

  /** Would any of `move`'s hitboxes, placed where it is now, reach the target's hurtbox? */
  inReach(self, move, facing, target) {
    const t = target.hurtbox;
    const s = this.p.attackSlack;
    return move.hitboxes.some((hb) => {
      const cx = self.x + facing * hb.x;
      const cy = self.y + hb.y;
      return (
        cx - hb.w / 2 < t.right + s &&
        cx + hb.w / 2 > t.left - s &&
        cy - hb.h / 2 < t.bottom + s &&
        cy + hb.h / 2 > t.top - s
      );
    });
  }

  /**
   * Off the stage: head for the nearer ledge of the main platform (stage.ledges) and let the
   * auto grab catch it. Drift out from under the stage first, double jump once falling below the
   * ledge, and with the double jump spent and still falling well below the ledge, the up special
   * (helpless after it; a helpless fighter grabs facing either way).
   */
  recover(self, main, stage, want) {
    const p = this.p;
    const side = self.x < (main.left + main.right) / 2 ? -1 : 1;
    const ledge = (main.ledges ?? stage.ledges)?.find((l) => l.side === side) ?? { x: side < 0 ? main.left : main.right, y: main.top, side };
    const hw = self.p.ecbWidth / 2;
    const out = (self.x - ledge.x) * side; // how far out past the ledge the feet are
    const below = self.y - ledge.y; // how far below the ledge the feet are
    if (below > 0 && out < hw + 4) {
      // Under the stage: get out from under it before rising, or the head hits the underside.
      want.dirX = side;
    } else if (below < -p.recoverHigh) {
      // Well above the ledge: drift onto the stage.
      want.dirX = -side;
    } else {
      // Aim the hands at the ledge: the feet a little outside it.
      want.dirX = out > hw + p.ledgeAim ? -side : 0;
    }
    if (self.state === 'helpless' || self.state === 'airdodge') return want;
    if (self.vy <= 0) return want;
    if (self.state === 'attack') return want;
    const far = out > p.recoverFar; // far out: use everything as soon as it starts falling
    if (self.airJumpsLeft > 0 && (far || below > -p.recoverJumpAbove)) {
      want.jump = true;
    } else if (self.airJumpsLeft === 0 && (far || below > p.recoverUpSpecialBelow) && self.moveIdFor('uspecialAir')) {
      want.special = true;
      want.dirY = -1;
    }
    return want;
  }

  /**
   * Hanging on a ledge: wait a moment (seeded), then climb, ledge jump or getup attack, chosen
   * by seeded coin flips. Holds nothing while waiting, so the press is fresh.
   */
  fromLedge(self, target, stage, want) {
    const p = this.p;
    if (this.ledgeWait < 0) {
      this.ledgeWait = p.ledgeWaitMin + Math.floor(this.random() * (p.ledgeWaitMax - p.ledgeWaitMin + 1));
      const r = this.random();
      this.ledgeOption = r < p.ledgeClimbChance ? 'climb' : r < p.ledgeClimbChance + p.ledgeJumpChance ? 'jump' : 'attack';
    }
    if (this.ledgeWait > 0) {
      this.ledgeWait--;
      return want;
    }
    const inward = -self.ledgeSide;
    if (this.ledgeOption === 'jump') {
      want.jump = want.holdJump = true;
      want.dirX = inward;
    } else if (this.ledgeOption === 'attack') {
      want.attack = true;
    } else {
      want.dirX = inward;
    }
    return want;
  }

  /** Grab now? Standing on the ground facing a target the grab box would reach. */
  wantsGrab(self, target, dir) {
    if (this.cooldown > 0 || !self.grounded || (self.state !== 'idle' && self.state !== 'run')) return false;
    if (dir !== self.facing || !target.grounded) return false;
    const id = self.moveIdFor('grab');
    const gb = id && self.moves[id].grabbox;
    if (!gb || !this.inReach(self, { hitboxes: [gb] }, self.facing, target)) return false;
    if (target.state === 'shield') return true;
    return this.tick % this.p.thinkEvery === 0 && this.random('grabRngState') < this.p.grabChance;
  }

  /** Held by a grab: mash (a fresh attack press and a new direction) on a seeded coin flip. */
  mash(want) {
    if (this.random('grabRngState') < this.p.mashChance) {
      want.attack = true;
      want.dirX = this.tick % 4 < 2 ? 1 : -1;
    }
    return want;
  }

  /**
   * Holding the target: pummel `grabPummels` times, then throw. High percent: the back throw if
   * the nearer edge is behind, else the forward throw toward it. Low percent: the up throw to
   * juggle, or the down throw to hit again. Otherwise the forward throw.
   */
  chooseThrow(self, target, want) {
    if (this.pummels < this.p.grabPummels) {
      this.pummels++;
      want.attack = true;
      return want;
    }
    const percent = target?.percent ?? 0;
    const edge = Math.sign(self.x) || self.facing; // the nearer edge's side
    if (percent >= this.p.bthrowPercent) want.dirX = self.p.koThrow === 'fthrow' ? self.facing : edge;
    else if (percent < this.p.uthrowPercent) want.dirY = this.random('pressRngState') < this.p.dthrowChance ? 1 : -1;
    else want.dirX = self.facing;
    return want;
  }

  /** How far it can fall before landing on something below it (Infinity: nothing below). */
  fallRoom(self) {
    const st = this.stage;
    if (!st) return Infinity;
    const hw = self.p.ecbWidth / 2;
    let room = Infinity;
    for (const s of [...st.solids, ...st.platforms]) {
      if (self.x + hw <= s.left || self.x - hw >= s.right || s.top < self.y) continue;
      if (s.oneWay && self.fastFalling === false && s.top === self.y) continue;
      room = Math.min(room, s.top - self.y);
    }
    return room;
  }

  /** Turn held buttons into an InputFrame with one-step *Pressed edges, like InputState. */
  /**
   * The wrecking ball (hazards.js) is about to sweep through where it stands: jump over it (a
   * full hop), or shield if it's too late to jump; if jumping wouldn't clear it either, walk out
   * from under it. Decided once per swing (`ballDodgeChance`); null when there's nothing to dodge.
   */
  dodgeBall(self, stage, want) {
    const hz = this.world?.hazards;
    if (!hz?.ball || !self.grounded || (self.state !== 'idle' && self.state !== 'run' && self.state !== 'shield')) return null;
    const look = this.p.ballLook ?? 40;
    const hb = self.hurtboxRect();
    const hits = (t, lift = 0) => {
      const b = ballAhead(hz, stage, t);
      if (!b) return false;
      const x = Math.max(hb.left, Math.min(b.x, hb.right));
      const y = Math.max(hb.top - lift, Math.min(b.y, hb.bottom - lift));
      return (b.x - x) * (b.x - x) + (b.y - y) * (b.y - y) <= b.r * b.r;
    };
    let arrival = 0;
    for (let t = 1; t <= look && !arrival; t++) if (hits(t)) arrival = t;
    if (!arrival) return null;
    const swing = hz.ball.swings + 1;
    if (this.ballSwing !== swing) {
      this.ballSwing = swing;
      this.ballDodging = this.random('defRngState') < (this.p.ballDodgeChance ?? 1);
    }
    if (!this.ballDodging) return null;
    // Feet height of a full hop started now, `t` steps later.
    const p = self.p;
    const lift = (t) => {
      let y = 0;
      let vy = -p.fullHopVelocity;
      for (let i = p.jumpsquatFrames; i < t; i++) {
        y += vy;
        vy = Math.min(vy + p.gravity, p.maxFallSpeed);
      }
      return Math.max(0, -y);
    };
    if (arrival <= (this.p.ballShieldFrames ?? 6)) {
      want.shield = true;
      return want;
    }
    let jumpClears = true;
    for (let t = arrival; t < arrival + 12 && jumpClears; t++) if (hits(t, lift(t))) jumpClears = false;
    if (jumpClears) {
      if (arrival <= (this.p.ballJumpFrames ?? 26)) want.jump = want.holdJump = this.overBall = true;
      return want; // wait for it
    }
    // A jump would meet it: get out from under its path instead (toward the stage centre if near an edge).
    const away = Math.sign(self.x - hz.ball.x) || 1;
    want.dirX = keepOnGround(self.x, away, stage.groundFor?.(self, this) ?? mainGround(stage), 40) || -away;
    return want;
  }

  press(want) {
    const h = this.held;
    // A press needs a release first. If the button is still held from last step, let go for one
    // step so the next request becomes a fresh press (jump stays held through jumpsquat).
    const dirY = want.dirY ?? 0;
    const down = dirY > 0 || (want.down && !h.down);
    const frame = {
      dirX: want.dirX,
      dirY: dirY !== 0 ? dirY : down ? 1 : 0,
      up: dirY < 0,
      down,
      jump: want.jump && (!h.jump || want.holdJump),
      attack: want.attack && (!h.attack || !!want.holdAttack),
      special: want.special && (!h.special || !!want.holdSpecial),
      shield: !!want.shield,
      upPressed: false,
      downPressed: false,
      jumpPressed: false,
      attackPressed: false,
      specialPressed: false,
      shieldPressed: false,
    };
    frame.downPressed = frame.down && !h.down;
    frame.upPressed = frame.up && !h.up;
    frame.jumpPressed = frame.jump && !h.jump;
    frame.attackPressed = frame.attack && !h.attack;
    frame.specialPressed = frame.special && !h.special;
    frame.shieldPressed = frame.shield && !h.shield;
    h.shield = frame.shield;
    h.jump = frame.jump;
    h.down = frame.down;
    h.up = frame.up;
    h.attack = frame.attack;
    h.special = frame.special;
    return frame;
  }
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const DUCK_FROM = ['idle', 'run', 'duck', 'landing']; // where ▼ by itself is a duck
/** Does any of `move` come in low enough from here to touch the target, and not go over its head? */
const lowEnough = (self, move, target) => !!move && move.hitboxes.some((hb) => self.y + hb.y + hb.h / 2 > target.hurtbox.top + 2);
/** Length of (dx, dy). Math.sqrt is exactly rounded on every engine; Math.hypot is not. */
const vecLen = (dx, dy) => Math.sqrt(dx * dx + dy * dy);

/** The widest solid: the stage's main platform. */
function mainGround(stage) {
  let best = stage.solids[0];
  for (const s of stage.solids) if (s.right - s.left > best.right - best.left) best = s;
  return best;
}

function isOffstage(self, main) {
  return self.x < main.left || self.x > main.right || self.y > main.top;
}

/** Cancel a step that would carry the feet within `margin` of the main platform's edge. */
function keepOnGround(x, dirX, main, margin) {
  if (dirX < 0 && x <= main.left + margin) return 0;
  if (dirX > 0 && x >= main.right - margin) return 0;
  return dirX;
}
