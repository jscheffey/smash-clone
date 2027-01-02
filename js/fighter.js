import { angleVector, boxRect, moveFrames, normaliseMoves, round6, staleMultiplier } from './combat.js';
import { CHARACTERS, COMBAT, DEFAULT_CHARACTER, MECHANICS } from './config.js';
import { surfaceTop } from './stage.js';

const approach = (value, target, delta) =>
  value < target ? Math.min(value + delta, target) : Math.max(value - delta, target);
const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
const inWindow = (frame, window) => !!window && frame >= window[0] && frame < window[1];
// Ledge numbers for a character that leaves any out (see the ledge block in config.js).
const LEDGE_DEFAULTS = {
  ledgeGrabScale: { x: 0.4, y: -1.05, w: 1.8, h: 0.6 },
  ledgeHang: 0.85,
  ledgeIntangible: 40,
  ledgeHangMax: 150,
  ledgeActDelay: 6,
  ledgeRegrabFrames: 30,
  ledgeClimbFrames: 20,
  ledgeClimbIntangible: 14,
  ledgeJumpVelocity: 13,
};
/** Vertical direction of an InputFrame: -1 up, 1 down, 0. Accepts frames without dirY. */
const dirYOf = (input) => input.dirY ?? (input.up ? -1 : input.down ? 1 : 0);

// Where a moveset slot falls back to when a character leaves it out (see MOVESET in config.js).
const SLOT_FALLBACK = {
  side: 'jab',
  up: 'jab',
  down: 'jab',
  fair: 'nair',
  bair: 'nair',
  uair: 'nair',
  dair: 'nair',
  nspecialAir: 'nspecial',
  sspecialAir: 'sspecial',
  uspecialAir: 'uspecial',
  dspecialAir: 'dspecial',
  bthrow: 'fthrow',
  uthrow: 'fthrow',
  dthrow: 'fthrow',
};
const FLOAT_GRAVITY = 0.4; // the share of gravity on a fighter let go of by a throw with `float`
const LEGACY_SLOT = { jab: 'ground', nair: 'air' };
// States a full jug can overflow in: free, not mid-hit, held, hanging or tumbling already.
const SPILL_STATES = new Set(['idle', 'run', 'duck', 'jumpsquat', 'air', 'landing', 'shield']);

/** The input slot an attack press picks (ground: jab/side/up/down; air: nair/fair/bair/uair/dair). */
export function attackSlot(grounded, facing, dirX, dirY) {
  if (grounded) return dirY < 0 ? 'up' : dirY > 0 ? 'down' : dirX !== 0 ? 'side' : 'jab';
  if (dirY < 0) return 'uair';
  if (dirY > 0) return 'dair';
  if (dirX !== 0) return dirX === facing ? 'fair' : 'bair';
  return 'nair';
}

/** The way a wormhole goes for a held direction, as a unit vector (+y down): up, or as held. */
export function warpVector(dirX, dirY) {
  if (dirX === 0 && dirY <= 0) return [0, -1];
  const [ux, uy] = angleVector(dirX === 0 ? -90 : dirY < 0 ? 50 : dirY > 0 ? -40 : 12);
  return [dirX * ux, -uy];
}

/** The input slot a special press picks; in the air the `...Air` slot (falling back to the same). */
export function specialSlot(grounded, dirX, dirY) {
  const base = dirY < 0 ? 'uspecial' : dirY > 0 ? 'dspecial' : dirX !== 0 ? 'sspecial' : 'nspecial';
  return grounded ? base : `${base}Air`;
}

/**
 * One fighter: a state machine (idle, run, duck, jumpsquat, air, attack, landing, helpless, hitstun,
 * shield, roll, airdodge) plus movement, stage
 * collision and combat state (damage percent, hit-pause, hitstun). Pure simulation: no DOM, no
 * wall-clock time, no randomness, so the same inputs always produce the same result. (x, y) is the
 * bottom-centre of the collision box (the feet). Hits are found and applied by combat.js.
 */
export class Fighter {
  /**
   * `character` is a key of CHARACTERS or a character object (config.js): its stats, hurtbox,
   * moveset and moves. `params` and `moves` override parts of it (handy in tests).
   */
  constructor({
    id = 'player',
    kind = 'player',
    slot = 0,
    character = DEFAULT_CHARACTER,
    params = typeof character === 'string' ? CHARACTERS[character] : character,
    moves = params?.moves,
    combat = COMBAT,
    mechanics = MECHANICS,
    team = null,
  } = {}) {
    if (!params) throw new RangeError(`unknown character ${character}`);
    if (!moves) throw new RangeError(`character ${params.name ?? character} has no moves`);
    this.id = id; // unique in a game; hit bookkeeping stores ids, not references
    this.slot = slot; // index in game.fighters: player number - 1, picks the colours
    this.kind = kind; // which look the renderer draws: 'player', 'cpu' or 'dummy'
    this.team = team; // fighters with the same non-null team don't hit or target each other (the Gauntlet's 2-v-1)
    this.p = params; // the character: stats, hurtbox, moveset (read-only, shared between fighters)
    this.moves = normaliseMoves(moves); // every move in one shape (combat.normaliseMove)
    this.combat = combat;
    this.mech = mechanics; // signature mechanics: momentum, rally, splat, flail (config.MECHANICS)
    this.x = 0;
    this.y = 0;
    this.prevX = 0; // position after the previous step, for render interpolation
    this.prevY = 0;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1; // 1 right, -1 left
    this.state = 'air';
    this.stateFrame = 0; // frames since entering `state`
    this.groundId = null; // id of the surface stood on; null while airborne
    this.airJumpsLeft = params.airJumps;
    this.jumpBuffer = 0; // frames a jump press stays usable
    this.coyote = 0; // frames left after walking off an edge in which a jump is still a ground jump
    this.tapFrames = 0; // steps left after take-off in which letting go of jump makes it a short hop
    this.downBuffer = 0; // a ▼ press on the way up waits for the top of the jump
    this.launched = false; // sent flying: not in charge of its own fall until it lands or jumps
    this.pulled = false; // something drags at its feet this step (spacetime.js): it can't dig in
    this.hopAttack = false; // jump + attack pressed together: a short hop straight into the aerial
    this.attackBuffer = 0;
    this.aimX = this.aimY = 0; // the direction held when attack or special was last pressed
    this.shieldBuffer = 0; // an air dodge press waits like a jump or attack press
    this.specialBuffer = 0;
    this.shieldHp = params.shieldMax; // shield strength left; 0 breaks it
    this.airDodgeUsed = false; // one air dodge per airtime
    this.dodgeDir = 0; // direction of the current roll or air dodge (-1, 0, 1)
    this.moveId = null; // key of `moves` for the current (or last) attack
    this.attackAerial = false; // current attack started (or continued) in the air: landing cancels it
    this.attackButton = 'attack'; // 'attack' or 'special': the button that started it (charge holds it)
    this.hitIds = []; // victims the current attack has hit: combat.hitKey(id, group), each once per use
    this.charge = 0; // frames the current move has been charged
    this.charging = false; // paused at the move's charge.at frame, button held
    this.landingFrames = 0; // length of the current `landing` state
    this.fastFalling = false; // fast-falling: falls at fastFallSpeed until it lands, jumps or is hit
    this.spawns = []; // projectile requests from this step's move ({ kind, x, y, vx, vy, facing }); Game fires them
    this.percent = 0; // damage taken; more percent, faster launches
    this.hitpause = 0; // frames left frozen by a hit (attacker and victim alike)
    this.frozen = false; // the latest step was spent frozen in hit-pause
    this.hitstunFrames = 0; // length of the current hitstun
    this.snap = 0; // steps left of a hard launch's start, which go by two at a time (flyOn)
    this.invincible = 0; // frames left of respawn invincibility: attacks pass through the hurtbox
    this.stocks = null; // lives left in a stock match (game.js sets it); null = endless
    // Ledges: the one held (state 'ledge'), its side (-1 left, 1 right), frames before another grab
    // is allowed, whether the next grab gives intangibility (reset by landing, being hit or
    // respawning), how long this hang is intangible, and the climb's path.
    this.ledgeId = null;
    this.ledgeSide = 0;
    this.ledgeRegrab = 0;
    this.ledgeFresh = true;
    this.ledgeInvuln = 0;
    this.climb = null; // { fromX, fromY, toX, toY, surfaceId } while climbing
    this.out = false; // lost its last stock: Game stops stepping it and it can't be hit
    // Grabs (combat.js resolveGrabs): links are ids, so the game still serialises.
    this.holding = null; // id of the fighter this one holds (state `grabbing`, or a pummel/throw)
    this.grabbedBy = null; // id of the fighter holding this one (state `grabbed`)
    this.lugs = null; // id of the fighter carried overhead (the breakable stages: demolition/lug.js)
    this.grabTimer = 0; // while grabbed: frames left until it wriggles free (mashing cuts it)
    this.grabGuard = 0; // frames before anyone can catch it again (counted out of hitstun)
    this.pullX = 0; // just grabbed: how much of the way into the holder's hands is left (wu)
    this.pullY = 0;
    this.prevDirX = 0; // the previous unfrozen step's held direction: new directions mash and throw
    this.prevDirY = 0;
    // A thrown fighter is a live body-projectile for a while: { owner, frames, hitIds } or null.
    this.bodyHit = null;
    // Signature mechanics (see MECHANICS in config.js).
    this.attackSeq = 0; // counts move uses; `${id}:${attackSeq}` names one attack for rally
    // Anti-spam (COMBAT.stale*; docs/combat.md "Stale moves and cooldowns"). `staleMoves` lists
    // the moves whose hits landed most recently (newest last, at most COMBAT.staleQueue);
    // `moveStale` is the current move's damage and launch multiplier, fixed when it starts, and
    // `staleLanded` whether this use has joined the queue yet. `cooldowns` maps a move id to the
    // frames left before it can start again (a move's `cooldown`), and `ground:<id>` to the frames
    // left before it can start again from the ground (`groundCooldown`).
    this.staleMoves = [];
    this.moveStale = 1;
    this.staleLanded = false;
    this.cooldowns = {};
    this.rally = 0; // distinct attacks that hit it since it last had control (combo heat)
    this.rallyLast = null; // the attack that raised `rally` last (a multi-hit move counts once)
    this.rallyFree = 0; // unfrozen steps out of hitstun since the last hit; rally resets at the grace
    this.splat = 0; // frames left stuck to a wall or ceiling (in hitstun, its clock waiting)
    this.splatNx = 0; // the splat surface's normal
    this.splatNy = 0;
    this.splats = 0; // splats in the current rally (MECHANICS.splatsPerRally)
    this.flailDir = { x: 0, y: 0 }; // direction held while flailing in hitstun this step (-1/0/1)
    this.flailSum = { x: 0, y: 0 }; // velocity flail has added since the last hit (capped)
    // Wriggle free (the victim's escape): uses left this stock, and frames left of its intangibility.
    this.escapes = mechanics.escapesPerStock ?? 0;
    this.escapeInvuln = 0;
    // Power-up (the glove item): frames left, and its launch multiplier for this fighter's hits.
    this.powerFrames = 0;
    this.powerMul = 1;
    // The Juice (a character with `juice`, its move with `juice`): frames left juiced, then
    // crashed, and uses left this stock.
    this.juiceFrames = 0;
    this.crashFrames = 0;
    this.juiceLeft = params.juice?.perStock ?? 0;
    // Napoleon's hat (a character with `bicorne`; gadgets.js moves the hat itself): 0 while it is on
    // his head, else the frames since it was knocked off, all of which he spends in a tantrum.
    this.hatOff = 0;
    // A gadget a move sets down (`deploy`), waiting for gadgets.js to put it on the stage.
    this.deploying = null;
    // Damage and launch multiplier of the slap that answers a countered hit.
    this.counterMul = 1;
    // Mog's glow-up (a character with `glow`, its move with `glowup`): frames left glowing.
    this.glowFrames = 0;
    // Juice Boy's jug (a character with `jug`): how full (0..jug.max), and frames it has been full.
    this.jug = 0;
    this.jugFull = 0;
    // The Professor's hair (a character with `hair`): the different attacks landed in a row, by move
    // id, at most hair.need; and the last attack that counted, so one use counts once.
    this.hair = [];
    this.hairUse = null;
    this.warped = null; // the two ends of the wormhole he just went through, for spacetime.js to open
    // Supers (js/supers.js): uses left this life, and the frames the one under way has been held (in
    // the air, waiting for the pitch, or with the box in his hands, and then `boxed` too).
    this.superLeft = this.supersPerStock;
    this.superHeld = 0;
    this.boxed = null;
    this.blast = null; // a box that has just gone off ({ held, bad }), for supers.js
    this.undo = null; // what the move a button just started used up, in case the other one makes it a super
    // Slow time and wormholes, whoever they are (js/spacetime.js): steps spent in a bubble of slow
    // time (0 outside), frames before it can go through a hole again, and of floating off (a throw).
    this.slowed = 0;
    this.warpLock = 0;
    this.floating = 0;
    // Who hit it last and whether they were juiced then (a KO it causes gets an asterisk), and
    // the KOs this fighter scored juiced.
    this.lastHitBy = null;
    this.lastHitJuiced = false;
    this.asteriskKOs = 0;
    // Cosmetic only: read by the renderer, never by gameplay.
    this.runPhase = 0;
    this.landTimer = 0;
    this.doubleJumpTimer = 0;
    this.respawnTimer = 0;
    this.events = []; // what happened this step, for effects: { type, x, y, facing }
  }

  get grounded() {
    return this.groundId !== null;
  }

  /** The move being performed, or null outside the attack state. */
  get move() {
    return this.state === 'attack' ? this.moves[this.moveId] : null;
  }

  setState(state) {
    this.state = state;
    this.stateFrame = 0;
    if (state !== 'air') this.coyote = 0;
    if (state !== 'jumpsquat') this.hopAttack = false;
  }

  placeOnGround(x, surface) {
    this.x = this.prevX = x;
    this.y = this.prevY = surfaceTop(surface, x);
    this.vx = this.vy = 0;
    this.groundId = surface.id;
    this.airJumpsLeft = this.p.airJumps;
    this.doubleJumpTimer = 0;
    this.hitpause = 0;
    this.frozen = false;
    this.airDodgeUsed = false;
    this.fastFalling = false;
    this.launched = this.pulled = false;
    this.resetLedge();
    this.splat = 0;
    this.setState('idle');
  }

  /** Back in after a KO (or a test teleport): airborne at (x, y), 0%, no combat state left. */
  respawn(x, y, invincibleFrames = 0) {
    this.x = this.prevX = x;
    this.y = this.prevY = y; // prev = current, so the renderer doesn't streak across the screen
    this.vx = this.vy = 0;
    this.groundId = null;
    this.airJumpsLeft = this.p.airJumps;
    this.jumpBuffer = this.attackBuffer = this.shieldBuffer = this.specialBuffer = 0;
    this.doubleJumpTimer = 0;
    this.airDodgeUsed = false;
    this.fastFalling = false;
    this.launched = this.pulled = false;
    this.tapFrames = this.downBuffer = 0;
    this.charge = 0;
    this.charging = false;
    this.spawns.length = 0;
    this.shieldHp = this.p.shieldMax;
    this.percent = 0;
    this.hitpause = 0;
    this.frozen = false;
    this.hitIds.length = 0;
    this.resetLedge();
    this.holding = this.grabbedBy = this.lugs = null; // Game's syncGrabs lets the other one go
    this.grabTimer = this.grabGuard = 0;
    this.bodyHit = null;
    this.resetRally();
    this.splat = 0;
    this.flailDir.x = this.flailDir.y = 0;
    this.escapes = this.mech.escapesPerStock ?? 0;
    this.escapeInvuln = 0;
    this.powerFrames = 0;
    this.juiceFrames = this.crashFrames = 0;
    this.juiceLeft = this.p.juice?.perStock ?? 0;
    this.glowFrames = 0;
    this.hatOff = 0;
    this.deploying = null;
    this.jug = this.jugFull = 0;
    this.hair = [];
    this.hairUse = this.warped = null;
    this.superLeft = this.supersPerStock;
    this.boxed = this.blast = this.undo = null;
    this.slowed = this.warpLock = this.floating = 0;
    this.lastHitBy = null;
    this.lastHitJuiced = false;
    this.cooldowns = {};
    this.setState('air');
    this.respawnTimer = this.p.respawnBlinkFrames;
    this.invincible = invincibleFrames;
    this.emit('respawn');
  }

  /**
   * Advance one fixed 1/60 s step. `input` is an InputFrame (see input.js). `ledgesTaken` (a Set
   * of ledge ids, optional) holds the ledges other fighters hang on; Game passes it so only one
   * fighter holds a ledge, and a grab here adds to it.
   */
  step(input, stage, ledgesTaken = null) {
    const p = this.p;
    this.events.length = 0;
    this.spawns.length = 0;
    this.prevX = this.x;
    this.prevY = this.y;
    if (input.jumpPressed) this.jumpBuffer = p.inputBufferFrames;
    if (input.attackPressed) this.attackBuffer = p.inputBufferFrames;
    if (input.specialPressed) this.specialBuffer = p.inputBufferFrames;
    if (input.shieldPressed) this.shieldBuffer = p.inputBufferFrames;
    if (input.downPressed && !this.grounded) this.downBuffer = p.inputBufferFrames;
    if (input.attackPressed || input.specialPressed) {
      this.aimX = input.dirX;
      this.aimY = dirYOf(input);
    }

    // In a bubble of slow time every other step passes it by.
    if (this.slowed % 2 === 1) {
      this.frozen = true;
      return;
    }

    // Hit-pause: frozen where the hit happened. Presses still buffer (above), and the buffers
    // don't run down, so a press during the freeze is kept for when it ends.
    this.frozen = this.hitpause > 0;
    if (this.frozen) {
      this.hitpause--;
      return;
    }

    this.flailDir.x = this.flailDir.y = 0;
    for (const id in this.cooldowns) if (--this.cooldowns[id] <= 0) delete this.cooldowns[id];
    if (this.escapeInvuln > 0) this.escapeInvuln--;
    if (this.powerFrames > 0) this.powerFrames--;
    if (this.juiceFrames > 0 && --this.juiceFrames === 0) {
      this.crashFrames = this.p.juice.crashFrames;
      this.emit('crash');
    } else if (this.crashFrames > 0) this.crashFrames--;
    if (this.glowFrames > 0) this.glowFrames--;
    if (this.p.jug) this.updateJug();
    if (this.hatOff > 0) this.hatOff++;
    if (this.warpLock > 0) this.warpLock--;
    if (this.floating > 0) this.floating--;
    if (this.grabGuard > 0 && this.state !== 'hitstun') this.grabGuard--;
    // Wriggle free: a shield press in the middle of a combo (rally 2+), once per stock.
    if (this.shieldBuffer > 0 && this.canEscape) this.wriggleFree();
    // Stuck to a wall or ceiling: hold there (the hitstun clock waits), then peel off.
    if (this.splat > 0) {
      this.updateSplat(stage);
      return;
    }

    this.stateFrame++;
    if (this.invincible > 0) this.invincible--;
    if (this.bodyHit && (--this.bodyHit.frames <= 0 || (this.state !== 'hitstun' && this.state !== 'grabbed'))) this.bodyHit = null;
    // Timed states that are over hand over before the state logic runs, so there is no dead frame.
    if (
      (this.state === 'attack' && this.stateFrame >= moveFrames(this.move)) ||
      (this.state === 'hitstun' && this.stateFrame >= this.hitstunFrames) ||
      (this.state === 'landing' && this.stateFrame >= this.landingFrames) ||
      (this.state === 'roll' && this.stateFrame >= p.rollFrames) ||
      (this.state === 'airdodge' && this.stateFrame >= p.airDodgeFrames) ||
      (this.state === 'ledgeclimb' && this.grounded)
    ) {
      if (this.state === 'roll') this.facing = -this.dodgeDir; // rolled past: face back the other way
      const helpless = this.state === 'attack' && this.move.helpless && !this.grounded;
      const holding = this.state === 'attack' && this.holding; // a pummel ends still holding
      this.setState(holding ? 'grabbing' : this.grounded ? 'idle' : helpless ? 'helpless' : 'air');
    }
    if (this.state !== 'shield') this.shieldHp = Math.min(p.shieldMax, this.shieldHp + p.shieldRegen);
    // Rally: back in control long enough, and the combo is over.
    if (this.state !== 'hitstun' && this.rally > 0 && ++this.rallyFree >= this.mech.rallyGraceFrames) this.resetRally();

    switch (this.state) {
      case 'idle':
      case 'run':
      case 'duck':
        this.updateGround(input, stage);
        break;
      case 'jumpsquat':
        this.updateJumpsquat(input);
        break;
      case 'air':
        this.updateAir(input, stage);
        break;
      case 'attack':
        this.updateAttack(input, stage);
        break;
      case 'landing':
        // A plain landing runs straight on, or stops, as the way held says; an aerial's lag skids, and
        // so does coming down into a duck.
        if (this.landingFrames <= (p.landFrames ?? 0) && dirYOf(input) <= 0) this.walk(input.dirX);
        else this.vx = approach(this.vx, 0, p.groundFriction);
        break;
      case 'helpless':
        this.updateHelpless(input);
        break;
      case 'hitstun':
        this.updateHitstun(input);
        break;
      case 'shield':
        this.updateShield(input);
        break;
      case 'roll':
        this.updateRoll();
        break;
      case 'airdodge':
        this.updateAirDodge();
        break;
      case 'ledge':
        this.updateLedge(input, stage);
        break;
      case 'ledgeclimb':
        this.updateLedgeClimb();
        break;
      case 'grabbing':
        this.updateGrabbing(input);
        break;
      case 'grabbed':
        this.updateGrabbed(input);
        break;
    }

    // Hanging and climbing follow their own path, not physics; a held fighter goes where its
    // holder puts it (combat.resolveGrabs).
    if (this.aloft && this.aloft !== 'fall') {
      this.x += this.vx; // up through whatever there is, and over it all (supers.js breaks what can be broken)
      this.y += this.vy;
    } else if (this.state !== 'ledge' && this.state !== 'ledgeclimb' && this.state !== 'grabbed') this.moveAndCollide(stage);
    if (this.snap > 0) this.flyOn(input, stage);
    if (this.ledgeRegrab > 0) this.ledgeRegrab--;
    if (this.grounded) this.ledgeFresh = true;
    this.checkLedgeGrab(stage, ledgesTaken);
    this.prevDirX = input.dirX;
    this.prevDirY = dirYOf(input);

    // Presses wait out landing lag (like hit-pause) and the first frames on a ledge, so they come
    // out on the first free frame.
    const ledgeWait = this.state === 'ledge' && this.stateFrame < this.ledgeParam('ledgeActDelay');
    if (this.state !== 'landing' && !ledgeWait) {
      if (this.jumpBuffer > 0) this.jumpBuffer--;
      if (this.attackBuffer > 0) this.attackBuffer--;
      if (this.shieldBuffer > 0) this.shieldBuffer--;
      if (this.specialBuffer > 0) this.specialBuffer--;
    }
    if (this.downBuffer > 0) this.downBuffer--;
    if (this.tapFrames > 0) this.tapFrames--;
    this.pulled = false;
    if (this.landTimer > 0) this.landTimer--;
    if (this.doubleJumpTimer > 0) this.doubleJumpTimer--;
    if (this.respawnTimer > 0) this.respawnTimer--;
    if (this.grounded) this.runPhase += Math.abs(this.vx);
  }

  /**
   * The direction for a waiting attack or special press, as [x, y]: the one held now or, with none
   * held, the one held when it was pressed, so a direction let go too soon still counts.
   */
  aim(input) {
    const dirY = dirYOf(input);
    const waiting = this.attackBuffer > 0 || this.specialBuffer > 0;
    return waiting && input.dirX === 0 && dirY === 0 ? [this.aimX, this.aimY] : [input.dirX, dirY];
  }

  updateGround(input, stage) {
    const p = this.p;
    const dir = input.dirX;
    const [aimX, dirY] = this.aim(input);
    // Attack and special together: the super, if there is one left.
    if (!input.shield && this.bothPressed && this.startSuper(aimX)) {
      this.vx = approach(this.vx, 0, p.groundFriction);
      return;
    }
    // Up only aims. (With jump pressed as well it is a jump, and the attack comes out of that.)
    if (dirY < 0 && this.jumpBuffer === 0 && (this.attackBuffer > 0 || this.specialBuffer > 0) && this.startUpMove(aimX)) {
      this.vx = approach(this.vx, 0, p.groundFriction);
      return;
    }
    if (this.jumpBuffer > 0) {
      this.jumpBuffer = 0;
      this.setState('jumpsquat');
      this.hopAttack = this.attackBuffer > 0; // jump + attack together: short hop aerial
      return;
    }
    if (input.shield) {
      // Shield + attack grabs (if the character has a grab). Else a direction rolls that way,
      // otherwise put the shield up.
      if (this.attackBuffer > 0 && this.startGrab()) {
        this.vx = approach(this.vx, 0, p.groundFriction); // a running grab slides in
        return;
      }
      this.shieldBuffer = 0;
      if (dir !== 0) this.startRoll(dir);
      else this.setState('shield');
      this.vx = approach(this.vx, 0, p.groundFriction);
      return;
    }
    // A buffered attack beats a drop-through (down + attack is the down strong).
    if (this.attackBuffer > 0 || this.specialBuffer > 0) {
      const special = this.attackBuffer === 0;
      const slot = special ? specialSlot(true, aimX, dirY) : attackSlot(true, this.facing, aimX, dirY);
      if (aimX !== 0 && dirY === 0) this.facing = aimX; // side moves turn to face the way held
      if (this.startAttack(slot, special ? 'special' : 'attack')) {
        this.vx = approach(this.vx, 0, p.groundFriction);
        return;
      }
    }
    if (input.downPressed && stage.byId[this.groundId].oneWay) {
      this.dropThrough();
      return;
    }
    if (this.ducks(input)) {
      this.vx = approach(this.vx, 0, p.groundFriction); // out of a run it slides
      if (this.state !== 'duck') this.setState('duck');
      return;
    }
    this.walk(dir);
    if (dir !== 0) this.facing = dir;
    const state = dir !== 0 ? 'run' : 'idle';
    if (this.state !== state) this.setState(state);
  }

  /**
   * Down it goes for as long as ▼ is held, whichever way is held with it. Let go, it is up (and off)
   * at once, except that the quickest tap still bobs for `duckLeast` steps if nothing else is wanted.
   * Not with something over its head.
   */
  ducks(input) {
    if (this.carry || this.lugs) return false;
    if (dirYOf(input) > 0 || input.downPressed) return true;
    return this.state === 'duck' && this.stateFrame < this.p.duckLeast && input.dirX === 0;
  }

  /**
   * The feet, one step, for the way held (`dir`, 0 for none). Setting off jumps straight to runBurst
   * of the run speed, so that a tap moves at once instead of ramping up. Turning round brakes at
   * turnAccel and sets off the other way with turnBurst. With nothing held it digs in and stops
   * (stopFriction), unless something is dragging at it.
   */
  walk(dir) {
    const p = this.p;
    if (dir === 0) {
      this.vx = approach(this.vx, 0, this.pulled ? p.groundFriction : p.stopFriction ?? p.groundFriction);
      return;
    }
    const top = this.runSpeed;
    const going = this.vx * dir; // its speed the way held
    let v = going < 0 ? Math.min(going + p.turnAccel, top) : approach(going, top, p.runAccel);
    if (going < 0 && v >= 0) v = Math.max(v, top * (p.turnBurst ?? 0));
    else if (going >= 0 && this.state !== 'run') v = Math.max(v, top * (p.runBurst ?? 0));
    this.vx = dir * v;
  }

  updateJumpsquat(input) {
    const p = this.p;
    // Attack pressed with the jump (same frame, or within jumpAttackWindow after): short hop aerial.
    if (input.attackPressed && this.stateFrame <= (p.jumpAttackWindow ?? 0)) this.hopAttack = true;
    if (this.stateFrame < p.jumpsquatFrames) return; // crouching; ground speed carries through
    // Jump still held when the crouch ends → full hop. Released (or only tapped) → short hop.
    const hopAttack = this.hopAttack;
    const full = input.jump && !hopAttack;
    this.vy = -this.jumpSpeed(full ? p.fullHopVelocity : p.shortHopVelocity);
    this.vx = clamp(
      this.vx * p.jumpMomentumKeep + input.dirX * p.jumpDirSpeed,
      -p.jumpMaxTakeoffSpeed,
      p.jumpMaxTakeoffSpeed,
    );
    this.groundId = null;
    this.setState('air');
    this.tapFrames = full ? (p.tapFrames ?? 0) + 1 : 0;
    this.emit(full ? 'jump' : 'shorthop');
    // The aerial comes out on the takeoff frame, aimed by the direction held now.
    if (hopAttack) {
      this.attackBuffer = 0;
      this.startAttack(attackSlot(false, this.facing, input.dirX, dirYOf(input)), 'attack');
    }
  }

  updateAir(input, stage) {
    const p = this.p;
    const [aimX, dirY] = this.aim(input);
    this.checkFastFall(input);
    // A quick tap that let go just too late is the short hop it was meant to be.
    if (this.tapFrames > 0 && !input.jump) {
      const risen = (p.tapFrames ?? 0) - this.tapFrames; // steps of gravity since take-off
      this.vy = Math.max(this.vy, p.gravity * risen - this.jumpSpeed(p.shortHopVelocity));
      this.tapFrames = 0;
    }
    if (this.comingDown(input, stage)) this.fallQuickly();
    else this.applyGravity();
    this.drift(input.dirX, !this.launched);
    // Up + special is the way home: it beats a double jump pressed with it, which it would only waste.
    if (dirY < 0 && this.attackBuffer === 0 && this.specialBuffer > 0 && this.startUpMove(aimX)) return;
    // Coyote time: just walked off an edge, a jump is still the ground jump (a full hop that keeps
    // the double jump).
    if (this.jumpBuffer > 0 && this.coyote > 0) {
      this.jumpBuffer = 0;
      this.coyote = 0;
      this.vy = -this.jumpSpeed(p.fullHopVelocity);
      this.vx = clamp(this.vx * p.jumpMomentumKeep + input.dirX * p.jumpDirSpeed, -p.jumpMaxTakeoffSpeed, p.jumpMaxTakeoffSpeed);
      this.fastFalling = false;
      this.emit('jump', { coyote: true });
      return;
    }
    if (this.coyote > 0) this.coyote--;
    if (this.jumpBuffer > 0 && this.airJumpsLeft > 0) {
      this.jumpBuffer = 0;
      this.airJumpsLeft--;
      this.vy = -this.jumpSpeed(p.doubleJumpVelocity);
      this.fastFalling = this.launched = false;
      if (input.dirX !== 0) this.vx = input.dirX * p.doubleJumpDriftSpeed;
      this.doubleJumpTimer = p.doubleJumpSpinFrames;
      this.emit('doublejump');
    } else if (this.attackBuffer > 0) {
      this.startAttack(attackSlot(false, this.facing, aimX, dirY), 'attack');
    } else if (this.specialBuffer > 0) {
      const slot = specialSlot(false, aimX, dirY);
      if (slot.startsWith('sspecial') && aimX !== 0) this.facing = aimX;
      this.startAttack(slot, 'special');
    } else if (this.shieldBuffer > 0 && !this.airDodgeUsed) {
      this.startAirDodge(input.dirX);
    }
  }

  /**
   * On the way down from a jump of its own with the button let go: it falls quicker. Holding jump
   * floats down, and so does whoever was sent flying or has no floor below to come down on, so that
   * getting back to the stage is never harder for it.
   */
  comingDown(input, stage) {
    if (this.vy < 0 || input.jump || this.launched || this.fastFalling || this.floating > 0) return false;
    const hw = this.p.ecbWidth / 2;
    const under = (s) => this.x + hw > s.left && this.x - hw < s.right && s.bottom > this.y;
    return stage.solids.some(under) || stage.platforms.some(under);
  }

  /** Falling helpless after a recovery move: drift and fast-fall only, until it lands. */
  updateHelpless(input) {
    this.jumpBuffer = this.attackBuffer = this.specialBuffer = this.shieldBuffer = 0;
    this.checkFastFall(input);
    this.applyGravity();
    this.drift(input.dirX);
  }

  /** A down press at or past the peak of a jump, or just before it: drop at fastFallSpeed until landing. */
  checkFastFall(input) {
    if (!(input.downPressed || this.downBuffer > 0) || this.fastFalling || this.vy < 0 || this.grounded) return;
    this.fastFalling = true;
    this.downBuffer = 0;
    this.vy = this.p.fastFallSpeed ?? this.p.maxFallSpeed;
    this.emit('fastfall');
  }

  /** Up + attack (the up strong) or up + special (the up special), whichever was pressed. The special goes the way held, `dir`. */
  startUpMove(dir) {
    const special = this.attackBuffer === 0;
    const slot = special ? (this.grounded ? 'uspecial' : 'uspecialAir') : this.grounded ? 'up' : 'uair';
    const facing = this.facing;
    if (special && dir !== 0) this.facing = dir;
    if (!this.startAttack(slot, special ? 'special' : 'attack')) {
      this.facing = facing;
      return false;
    }
    this.jumpBuffer = 0;
    return true;
  }

  /** Shield up: slides to a stop, wears down, and lets go into a jump, a roll or standing. */
  updateShield(input) {
    const p = this.p;
    this.shieldBuffer = 0;
    if (this.jumpBuffer > 0) {
      this.jumpBuffer = 0;
      this.setState('jumpsquat');
      return;
    }
    if (this.attackBuffer > 0 && this.startGrab()) return; // grab out of shield
    if (!input.shield) {
      this.setState('idle');
      return;
    }
    if (input.dirX !== 0) {
      this.startRoll(input.dirX);
      return;
    }
    this.vx = approach(this.vx, 0, p.groundFriction);
    this.shieldHp -= p.shieldDecay;
    if (this.shieldHp <= 0) this.breakShield();
  }

  startRoll(dir) {
    this.dodgeDir = dir;
    this.facing = dir;
    this.setState('roll');
    this.emit('roll');
  }

  /** Rolling: fast while it can't be hit, then skids to a stop. Rolling off an edge falls. */
  updateRoll() {
    const p = this.p;
    // Attack pressed just after shield and a direction was meant as a grab.
    if (this.stateFrame <= p.rollGrabFrames && this.attackBuffer > 0 && this.grounded && this.startGrab()) return;
    if (this.stateFrame < p.rollIntangible[1]) this.vx = this.dodgeDir * p.rollSpeed;
    else this.vx = approach(this.vx, 0, p.groundFriction);
    if (!this.grounded) this.applyGravity();
  }

  startAirDodge(dir) {
    this.shieldBuffer = 0;
    this.airDodgeUsed = true;
    this.dodgeDir = dir;
    this.vx = dir * this.p.airDodgeSpeed;
    this.vy = Math.min(this.vy, 0) * 0.3; // stalls a fall, keeps a little of a rise
    this.setState('airdodge');
    this.emit('airdodge');
  }

  updateAirDodge() {
    this.applyGravity();
    // Coasts in the dodge's direction, then air friction takes it back to normal drift speed.
    if (this.stateFrame >= this.p.airDodgeIntangible[1]) this.drift(0);
  }

  /** Can't be hit: the intangible part of a roll or an air dodge. */
  get intangible() {
    if (this.escapeInvuln > 0) return true; // just wriggled free
    if (this.state === 'ledge') return this.stateFrame < this.ledgeInvuln;
    if (this.state === 'ledgeclimb') return this.stateFrame < this.ledgeParam('ledgeClimbIntangible');
    if (this.state === 'attack') return inWindow(this.stateFrame, this.move.intangible); // a move's `intangible: [start, end)`
    const window =
      this.state === 'roll' ? this.p.rollIntangible : this.state === 'airdodge' ? this.p.airDodgeIntangible : null;
    return window !== null && this.stateFrame >= window[0] && this.stateFrame < window[1];
  }

  get shielding() {
    return this.state === 'shield';
  }

  /**
   * A hit on the shield (combat.js decides it): no damage, no launch. The shield wears down by
   * `damage` and the fighter slides back at `push` (signed, wu/frame). Breaks at 0.
   */
  applyShieldHit({ damage, push }) {
    this.shieldHp -= damage;
    this.vx = push;
    if (this.shieldHp <= 0) this.breakShield();
  }

  /** Shield worn out: popped up into the air, dizzy, with a fresh shield for later. */
  breakShield() {
    const p = this.p;
    this.shieldHp = p.shieldMax;
    this.vx = 0;
    this.vy = -p.shieldBreakLaunch;
    this.groundId = null;
    this.hitstunFrames = p.shieldBreakStun;
    this.jumpBuffer = this.attackBuffer = this.shieldBuffer = this.specialBuffer = 0;
    this.setState('hitstun');
    this.emit('shieldbreak');
  }

  updateAttack(input, stage) {
    if (this.undo && this.secondButton(input)) return;
    const move = this.move;
    // Charge: paused on charge.at while the button that started the move is held. The frame is
    // rewound so the move resumes from charge.at once released (or fully charged).
    const ch = move.charge;
    if (ch && this.stateFrame === ch.at && this.charge < ch.max && input[this.attackButton]) {
      if (this.charge === 0) this.emit('chargestart', { move: this.moveId });
      this.charge++;
      this.charging = true;
      this.stateFrame--;
    } else {
      this.charging = false;
    }

    if (move.super && this.updateSuper(input, move)) return;
    if (move.repeat && this.tapRepeat(move.repeat)) return;
    if (move.ride && inWindow(this.stateFrame, move.ride.frames)) {
      this.updateRide(input, move.ride);
      return;
    }

    if (this.grounded) {
      const walk = this.charging && move.wait ? input.dirX * move.wait.walk : 0;
      this.vx = approach(this.vx, walk, move.slideFriction ?? this.p.groundFriction);
    } else {
      this.checkFastFall(input);
      if (!inWindow(this.stateFrame, move.noGravity)) this.applyGravity();
      this.drift(move.noDrift ? 0 : input.dirX);
    }
    if (this.charging) return;

    if (move.motion) {
      for (const m of move.motion) {
        if (m.frame !== this.stateFrame) continue;
        // `chargeVx`: a full charge adds this share to the speed (a lunge that goes further).
        const far = m.chargeVx && move.charge ? 1 + (m.chargeVx * this.charge) / move.charge.max : 1;
        if (m.vx !== undefined) this.vx = (m.add ? this.vx : 0) + m.vx * far * this.facing;
        if (m.vy !== undefined) this.vy = (m.add ? this.vy : 0) + m.vy;
        if (this.vy < 0 && this.grounded) {
          this.groundId = null; // lifted off: from here it's an air move
          this.attackAerial = true;
        }
      }
    }
    if (move.spawn) {
      // A charged throw flies faster and hits harder, by the charge multiplier.
      const mul = this.chargeMul;
      for (const s of move.spawn) {
        if (s.frame !== this.stateFrame) continue;
        this.spawns.push({
          kind: s.projectile,
          move: this.moveId,
          ...(this.moveStale !== 1 && { stale: this.moveStale }),
          x: this.x + this.facing * (s.x ?? 0),
          y: this.y + (s.y ?? 0),
          vx: this.facing * (s.vx ?? 0) * mul,
          vy: (s.vy ?? 0) * mul,
          facing: this.facing,
          ...(mul !== 1 && { mul }),
        });
      }
    }
    if (move.aim?.frame === this.stateFrame) this.launchAimed(input, move.aim);
    if (move.warp?.frame === this.stateFrame) this.goThrough(input, move.warp, stage);
    if (move.deploy?.frame === this.stateFrame) {
      const d = move.deploy;
      this.deploying = { kind: d.kind, x: this.x + this.facing * d.x, y: this.y + d.y, facing: this.facing, move: this.moveId, stale: this.moveStale };
    }
    if (move.juice === this.stateFrame) this.startJuice();
    // Cosmetic cues: a bat slammed into the floor, a bellow.
    if (move.quake === this.stateFrame && this.grounded) this.emit('quake');
    if (move.roar === this.stateFrame) this.emit('roar');
    if (move.glowup === this.stateFrame && this.p.glow) {
      this.glowFrames = this.p.glow.frames;
      this.emit('glowup', { frames: this.glowFrames });
    }
  }

  /** Damage/launch multiplier from charging the current move: 1 + (mul − 1) × charge / max. */
  get chargeMul() {
    const move = this.move;
    if (move?.answer) return this.counterMul;
    const ch = move?.charge ?? move?.ride; // a ride counts the frames ridden as its charge
    return ch ? 1 + ((ch.mul - 1) * Math.min(this.charge, ch.max)) / ch.max : 1;
  }

  /**
   * `repeat: { at, from, max }`: an attack press waiting on frame `at` goes back to frame `from`
   * for another hit, up to `max` hits in all. One use of the move: one stale entry, one rally step.
   */
  tapRepeat(r) {
    if (this.stateFrame !== r.at || this.attackBuffer <= 0 || this.charge >= r.max - 1) return false;
    this.attackBuffer = 0;
    this.charge++;
    this.stateFrame = r.from;
    this.hitIds.length = 0;
    this.emit('attack', { move: this.moveId, repeat: this.charge });
    return true;
  }

  /**
   * `ride: { frames, speed, accel, jump, max, mul }`: gallops the way it faces, steered by a held
   * direction, with real jumps. `charge` counts the frames ridden (chargeMul). It ends after a
   * hit, on a press of special, or against a wall, which throws the rider off.
   */
  updateRide(input, r) {
    const end = () => {
      this.stateFrame = r.frames[1];
      this.specialBuffer = 0;
    };
    // Stopped dead without steering back: that was a wall.
    if (this.charge > 2 && this.vx === 0 && (input.dirX === 0 || input.dirX === this.facing)) {
      if (this.grounded) this.buck();
      else end();
      return;
    }
    if (this.hitIds.length || this.specialBuffer > 0) return end();
    this.charge++;
    const dir = input.dirX || this.facing;
    this.vx = approach(this.vx, dir * r.speed, this.vx * dir < 0 ? r.accel * 1.5 : r.accel);
    if (this.vx * dir > 0) this.facing = dir;
    if (!this.grounded) this.applyGravity();
    else if (this.jumpBuffer > 0) {
      this.jumpBuffer = 0;
      this.vy = -r.jump;
      this.groundId = null;
      this.emit('jump', { ride: true });
    }
  }

  /** Thrown off the horse by a wall or a shield: a short tumble backwards. */
  buck() {
    const dir = -this.facing;
    this.applyHit({ vx: dir * 4, vy: -7, hitstun: 34, facing: this.facing });
    this.emit('bucked');
  }

  /** `aim: { frame, speed }`: off he goes the way held now: up, up and across, or low across. */
  launchAimed(input, aim) {
    const up = dirYOf(input) < 0;
    if (input.dirX !== 0) this.facing = input.dirX;
    const [ux, uy] = angleVector(input.dirX === 0 ? 90 : up ? 62 : 38);
    this.vx = this.facing * aim.speed * ux;
    this.vy = -aim.speed * uy;
    this.groundId = null;
    this.attackAerial = true;
    this.fastFalling = false;
    this.emit('cannonball');
  }

  /**
   * `warp: { frame, distance }`: gone, and out again `distance` away the way held now, or as far
   * that way as there is room for him.
   */
  goThrough(input, warp, stage) {
    if (input.dirX !== 0) this.facing = input.dirX;
    const [dx, dy] = warpVector(input.dirX, dirYOf(input));
    const from = { x: this.x, y: this.y };
    for (let k = 10; k >= 0; k--) {
      this.x = from.x + round6((dx * warp.distance * k) / 10);
      this.y = from.y + round6((dy * warp.distance * k) / 10);
      if (!stage.solids.some((s) => this.overlaps(s))) break;
    }
    this.prevX = this.x; // he isn't anywhere in between
    this.prevY = this.y;
    this.vx = 0;
    this.vy = -2;
    this.groundId = null;
    this.attackAerial = true;
    this.fastFalling = false;
    this.warped = { fromX: from.x, fromY: from.y, toX: this.x, toY: this.y };
    this.emit('wormhole', { fromX: from.x, fromY: from.y });
  }

  /** Posing with a hand in the coat (a move's `counter` window): the next blow is answered. */
  get countering() {
    return this.state === 'attack' && (!this.frozen || this.slowed > 0) && inWindow(this.stateFrame, this.move.counter?.frames);
  }

  /** A blow of `damage` from `from` met the pose: into the answering move, turned to face it. */
  answerHit(damage, from) {
    const c = this.move.counter;
    const button = this.attackButton;
    this.facing = Math.sign(from.x - this.x) || this.facing;
    this.startMove(c.into);
    this.attackButton = button;
    this.counterMul = Math.max(1, Math.min(c.maxMul, (damage * c.mul) / this.move.damage));
    this.emit('countered');
  }

  // ---- The hat --------------------------------------------------------------------------------

  /** Bareheaded and furious: faster, hits harder, and is launched further (character `bicorne`). */
  get tantrum() {
    return this.hatOff > 0;
  }

  /** Launch multiplier on this fighter's own hits from the tantrum. */
  get tantrumLaunchMul() {
    return this.hatOff > 0 ? this.p.bicorne.launchMul : 1;
  }

  /** Launch multiplier on hits it takes during the tantrum. */
  get tantrumTakenMul() {
    return this.hatOff > 0 ? this.p.bicorne.takenMul : 1;
  }

  /** Back on his head (gadgets.js, when he reaches it). */
  putHatOn() {
    this.hatOff = 0;
    this.emit('haton');
  }

  /** The current move's armor (or the Juice's, on its strongs) holds against a hit that would launch at `speed`. */
  armorHolds(speed) {
    const move = this.move;
    if (!move) return false;
    if (move.armor && inWindow(this.stateFrame, move.armor) && speed <= (move.armorMax ?? Infinity)) return true;
    const j = this.p.juice;
    return this.juiceFrames > 0 && j.armorMoves.includes(this.moveId) && speed <= j.armorMax;
  }

  // ---- The Juice ------------------------------------------------------------------------------

  /** Juiced: the character's `juice` buff runs for juice.frames, then the crash. */
  get juiced() {
    return this.juiceFrames > 0;
  }

  /** Run speed now: the character's, faster juiced, slower crashed or with a `burden` (a prop
   *  carried on the Demolition Site: the share of his speed it leaves him). */
  get runSpeed() {
    const j = this.p.juice;
    const speed = this.p.runSpeed * (this.burden ?? 1) * (this.hatOff > 0 ? this.p.bicorne.runMul : 1);
    if (!j) return speed;
    return speed * (this.juiceFrames > 0 ? j.runMul : this.crashFrames > 0 ? j.crashRunMul : 1);
  }

  /** A jump's take-off speed now: a burden costs it half as much as it does the run. */
  jumpSpeed(speed) {
    return this.burden === undefined ? speed : speed * (0.5 + 0.5 * this.burden);
  }

  /** Launch multiplier on this fighter's own hits from the Juice. */
  get juiceLaunchMul() {
    return this.juiceFrames > 0 ? this.p.juice.launchMul : 1;
  }

  /** Launch multiplier on hits it takes while crashed. */
  get crashLaunchMul() {
    return this.crashFrames > 0 ? this.p.juice.crashLaunchMul : 1;
  }

  /** Launch multiplier on this fighter's own hits from Mog's glow-up. */
  get glowLaunchMul() {
    return this.glowFrames > 0 ? this.p.glow.launchMul : 1;
  }

  /** The glass face (character `face`) in world coordinates, or null (none, or lying flat). */
  faceRect() {
    const fc = this.p.face;
    return fc && !this.lying ? boxRect(this.x, this.y, this.facing, fc) : null;
  }

  /** A hit on the face: the glow-up ends at once (event `glowend`). */
  faceHit() {
    if (this.glowFrames <= 0) return;
    this.glowFrames = 0;
    this.emit('glowend');
  }

  /**
   * Juice Boy's jug: `damage` percent dealt (`dealt`) or taken fills it by that × jug.gainDealt or
   * jug.gainTaken. Emits 'jugfull' when it tops up. Nothing for a character without `jug`.
   */
  fillJug(damage, dealt) {
    const j = this.p.jug;
    if (!j || damage <= 0 || this.jug >= j.max) return;
    this.jug = Math.min(j.max, this.jug + damage * (dealt ? j.gainDealt : j.gainTaken));
    if (this.jug >= j.max) {
      this.jugFull = 0;
      this.emit('jugfull');
    }
  }

  /** Full for jug.overflowFrames, the jug overflows the next time he's free to: see spillJug. */
  updateJug() {
    const j = this.p.jug;
    if (this.jug < j.max) return;
    this.jugFull++;
    if (this.jugFull >= j.overflowFrames && SPILL_STATES.has(this.state)) this.spillJug();
  }

  /** Overflow: the lid pops, he's popped straight up in a short tumble, and the jug empties. */
  spillJug() {
    const j = this.p.jug;
    this.jug = this.jugFull = 0;
    this.applyHit({ vx: 0, vy: -j.spillVy, hitstun: j.spillStun, facing: this.facing });
    this.emit('overflow');
  }

  /** The jug is full: the neutral special is the Gusher. */
  get jugFullNow() {
    return !!this.p.jug && this.jug >= this.p.jug.max;
  }

  /**
   * The Professor's hair: his attack `moveId` landed (`use` names this one use of it). A different
   * one each time charges it; a repeat starts the count again from itself.
   */
  chargeHair(moveId, use) {
    const h = this.p.hair;
    if (!h || !moveId || this.hairFull || use === this.hairUse) return;
    this.hairUse = use;
    if (this.hair.includes(moveId)) this.hair = [];
    this.hair = [...this.hair, moveId];
    this.emit(this.hairFull ? 'hairfull' : 'hair', { count: this.hair.length });
  }

  /** The hair is charged: the neutral special is Critical Mass. */
  get hairFull() {
    return !!this.p.hair && this.hair.length >= this.p.hair.need;
  }

  /** The Juice can start: one left this stock, and not juiced or crashed now. */
  get canJuice() {
    return !!this.p.juice && this.juiceLeft > 0 && this.juiceFrames === 0 && this.crashFrames === 0;
  }

  startJuice() {
    if (!this.canJuice) return;
    this.juiceLeft--;
    this.juiceFrames = this.p.juice.frames;
    this.emit('juice', { frames: this.juiceFrames });
  }

  // ---- Supers (config.js "SUPERS"; js/supers.js) ----------------------------------------------

  /** How many he gets a life: none without a super. */
  get supersPerStock() {
    return this.moveIdFor('super') ? this.mech.supersPerStock ?? 0 : 0;
  }

  /** Attack and special were pressed together, or as good as. */
  get bothPressed() {
    return this.attackBuffer > 0 && this.specialBuffer > 0 && Math.abs(this.attackBuffer - this.specialBuffer) <= this.mech.superWindow;
  }

  /** The super, facing the way held. False (and nothing happens) with none left. */
  startSuper(dirX) {
    if (this.superLeft <= 0) return false;
    if (dirX !== 0) this.facing = dirX;
    this.attackBuffer = 0;
    return this.startAttack('super', 'special');
  }

  /**
   * Nobody's thumbs are that exact: the other button came a few steps after the first, which had
   * started a move by then. That move never happened, and it is the super after all.
   */
  secondButton(input) {
    const was = this.undo;
    const late = this.stateFrame > this.mech.superWindow || !this.grounded || this.hitIds.length > 0;
    if (late) this.undo = null;
    const other = this.attackButton === 'special' ? this.attackBuffer : this.specialBuffer;
    if (late || other <= 0 || input.shield || this.superLeft <= 0) return false;
    delete this.cooldowns[was.id];
    delete this.cooldowns[`ground:${was.id}`];
    this.jug = was.jug;
    this.jugFull = was.jugFull;
    this.hair = was.hair;
    this.vx = approach(this.vx, 0, this.p.groundFriction);
    return this.startSuper(input.dirX);
  }

  /** It is used up, on the frame it goes off. Endless training never runs out. */
  spendSuper() {
    if (this.stocks !== null) this.superLeft--;
    this.emit('super', { move: this.moveId });
  }

  /** What a super does that other moves don't. True if it has moved him itself. */
  updateSuper(input, move) {
    const n = this.stateFrame;
    if (move.turnsUntil > n && input.dirX !== 0) this.facing = input.dirX;
    if (move.wait?.at === n) this.awaitPress(input, move.wait);
    if (move.box) this.holdBox(input, move.box);
    if (move.spend === n && !this.charging) this.spendSuper();
    if (move.flop?.frame === n && this.hitIds.length === 0) {
      this.flop(move.flop);
      return true;
    }
    if (!move.aloft || n < move.aloft.from) return false;
    this.flyOver(input, move.aloft);
    return true;
  }

  /** `wait`: held on that frame until a button is pressed, or he has stood there long enough. */
  awaitPress(input, w) {
    if (this.superHeld >= w.max || this.attackBuffer > 0 || this.specialBuffer > 0) {
      this.attackBuffer = this.specialBuffer = 0;
      return;
    }
    this.superHeld++;
    this.stateFrame--;
    this.charging = true;
    if (input.dirX !== 0) this.facing = input.dirX;
  }

  /** `box`: it is in his hands for as long as a button is held, and open on frame `fire`. */
  holdBox(input, b) {
    if (this.stateFrame === b.at) {
      this.boxed = this.superHeld;
      if (input.attack || input.special) {
        this.superHeld++;
        this.stateFrame--;
        this.charging = true;
      }
    } else if (this.stateFrame === b.fire && this.boxed !== null) this.openBox(false);
  }

  /** The box goes off, `bad` if that wasn't his doing. supers.js does the rest. */
  openBox(bad) {
    this.blast = { held: this.boxed, bad };
    this.boxed = null;
    this.charging = false;
    if (this.superLeft > 0) this.spendSuper();
  }

  /** `flop`: a swing like that with nobody at the end of it takes him along. */
  flop({ vx, vy, stun, limp }) {
    this.applyHit({ vx: this.facing * vx, vy: -vy, hitstun: stun, facing: this.facing });
    this.emit('flop', { limp });
  }

  /** On his way up, steering about over the picture, or on his way down (`aloft`); null otherwise. */
  get aloft() {
    const a = this.state === 'attack' ? this.move.aloft : null;
    if (!a || this.stateFrame < a.from) return null;
    return this.stateFrame >= a.from + a.rise ? 'fall' : this.superHeld > 0 ? 'hover' : 'rise';
  }

  /** `aloft`: up and away, over to wherever the way held takes him, and straight down from there. */
  flyOver(input, a) {
    const top = a.from + a.rise;
    this.fastFalling = false;
    if (this.stateFrame === a.from) {
      this.groundId = null;
      this.attackAerial = true;
      this.emit('blastoff');
    }
    if (this.stateFrame === top) {
      const pressed = this.attackBuffer > 0 || this.specialBuffer > 0 || input.downPressed;
      if (this.superHeld < a.hover && !(pressed && this.superHeld >= a.least)) {
        this.superHeld++;
        this.stateFrame--;
      } else {
        this.attackBuffer = this.specialBuffer = 0;
        this.emit('plunge');
      }
    }
    const falling = this.stateFrame >= top;
    this.vx = falling ? 0 : approach(this.vx, input.dirX * a.speed, a.accel);
    this.vy = falling ? Math.min(a.fall, a.pull * (this.stateFrame - top + 1)) : this.superHeld > 0 ? 0 : -a.height / a.rise;
  }

  /** Shield + attack on the ground: the moveset's `grab`. False (nothing happens) without one. */
  startGrab() {
    if (!this.moveIdFor('grab')) return false;
    this.shieldBuffer = 0;
    return this.startAttack('grab');
  }

  /** The active grab box in world coordinates, or null (combat.js catches with it). */
  grabboxRect() {
    const gb = this.move?.grabbox;
    return gb && inWindow(this.stateFrame, gb.frames) ? boxRect(this.x, this.y, this.facing, gb) : null;
  }

  /**
   * Holding someone (combat.resolveGrabs places them): attack pummels; a new direction throws
   * (▲ uthrow, ▼ dthrow, toward facing fthrow, away bthrow). A direction already held when the
   * grab caught doesn't count until it's let go and pressed again.
   */
  updateGrabbing(input) {
    this.vx = approach(this.vx, 0, this.p.groundFriction);
    this.jumpBuffer = this.shieldBuffer = this.specialBuffer = 0;
    const dirY = dirYOf(input);
    const newX = input.dirX !== 0 && input.dirX !== this.prevDirX ? input.dirX : 0;
    const newY = dirY !== 0 && dirY !== this.prevDirY ? dirY : 0;
    const slot = newY < 0 ? 'uthrow' : newY > 0 ? 'dthrow' : newX === 0 ? null : newX === this.facing ? 'fthrow' : 'bthrow';
    if (slot) {
      const id = this.moveIdFor(slot);
      if (id) {
        this.startMove(id);
        return;
      }
    }
    if (this.attackBuffer > 0) {
      this.attackBuffer = 0;
      const id = this.moveIdFor('pummel');
      if (id) this.startMove(id);
    }
  }

  /** Caught by a grab: no control, held in place. Mashing (new presses or directions) frees it sooner. */
  enterGrabbed() {
    if (this.boxed !== null) this.openBox(true); // in both their faces
    this.setState('grabbed');
    this.vx = this.vy = 0;
    this.groundId = null;
    this.charging = false;
    this.fastFalling = false;
    this.bodyHit = null;
    this.airJumpsLeft = this.p.airJumps;
    this.airDodgeUsed = false;
    this.jumpBuffer = this.attackBuffer = this.shieldBuffer = this.specialBuffer = 0;
  }

  updateGrabbed(input) {
    this.jumpBuffer = this.attackBuffer = this.shieldBuffer = this.specialBuffer = 0;
    this.grabTimer--;
    const dirY = dirYOf(input);
    const mash =
      input.attackPressed ||
      input.jumpPressed ||
      input.specialPressed ||
      input.shieldPressed ||
      (input.dirX !== 0 && input.dirX !== this.prevDirX) ||
      (dirY !== 0 && dirY !== this.prevDirY);
    if (mash) this.grabTimer -= this.combat.grabMashFrames;
  }

  /**
   * Launched by a hit: no control. Skids to a stop on the ground, arcs in the air, where a held
   * direction flails (bends the arc a little; see flail()).
   */
  updateHitstun(input = null) {
    if (this.grounded) {
      this.vx = approach(this.vx, 0, this.p.groundFriction);
    } else {
      this.applyGravity();
      this.drift(0);
      if (input) this.flail(input.dirX, dirYOf(input));
    }
  }

  /** The start of a hard launch (`snap` steps of it) goes by two steps at a time: the same path, sooner. */
  flyOn(input, stage) {
    this.snap--;
    if (this.state !== 'hitstun' || this.stateFrame + 1 >= this.hitstunFrames) {
      this.snap = 0;
      return;
    }
    this.stateFrame++;
    this.updateHitstun(input);
    this.moveAndCollide(stage);
  }

  /**
   * Flail (replaces DI): a held direction adds flailAccel per frame to the velocity, at most
   * flailMax in total per axis since the hit. Hitstun is untouched, so it can't escape a combo.
   * Flailing up never speeds a rise (that would only carry it toward the top blast zone), so
   * holding toward safety is never a mistake.
   */
  flail(dx, dy) {
    const m = this.mech;
    this.flailDir.x = dx;
    this.flailDir.y = dy;
    for (const [axis, d, v] of [['x', dx, 'vx'], ['y', dy, 'vy']]) {
      if (!d) continue;
      if (axis === 'y' && d < 0 && this.vy < 0) continue;
      const sum = this.flailSum[axis];
      const add = clamp(d * m.flailAccel, -m.flailMax - sum, m.flailMax - sum);
      this.flailSum[axis] = sum + add;
      this[v] += add;
    }
  }

  /** Can wriggle free now: in hitstun, mid-combo (rally ≥ escapeMinRally), with a use left. */
  get canEscape() {
    return this.state === 'hitstun' && this.escapes > 0 && this.rally >= (this.mech.escapeMinRally ?? 2);
  }

  /**
   * Wriggle free (the shared escape, once per stock): out of hitstun at once, most of the launch
   * gone, a little hop up, the double jump and air dodge back, intangible for escapeIntangible
   * frames and the rally over. Game shoves anyone close away (event `wriggle`).
   */
  wriggleFree() {
    const m = this.mech;
    this.escapes--;
    this.splat = 0;
    this.shieldBuffer = 0;
    this.vx *= m.escapeKeep;
    this.vy = Math.min(this.vy * m.escapeKeep, -m.escapeHop);
    this.groundId = null;
    this.fastFalling = false;
    this.bodyHit = null;
    this.airJumpsLeft = Math.max(this.airJumpsLeft, 1);
    this.airDodgeUsed = false;
    this.escapeInvuln = m.escapeIntangible;
    const rally = this.rally;
    this.resetRally();
    this.setState('air');
    this.emit('wriggle', { rally, escapes: this.escapes });
  }

  resetRally() {
    this.rally = 0;
    this.rallyLast = null;
    this.rallyFree = 0;
    this.splats = 0;
  }

  /** Hitting a wall or ceiling this fast (along its normal) in hitstun sticks (once per rally). */
  splatsAt(normalSpeed) {
    const m = this.mech;
    return this.state === 'hitstun' && Math.abs(normalSpeed) >= m.splatMinSpeed && this.splats < m.splatsPerRally;
  }

  /** Splat against a surface whose normal is (nx, ny): stuck, flattened, still hittable. */
  startSplat(nx, ny) {
    const strength = Math.abs(nx !== 0 ? this.vx : this.vy);
    this.snap = 0;
    this.splat = this.mech.splatFrames;
    this.splatNx = nx;
    this.splatNy = ny;
    this.splats++;
    this.vx = this.vy = 0;
    this.fastFalling = false;
    this.emit('splat', { nx, ny, strength });
  }

  /** One step stuck: slide slowly down a wall (not a ceiling); peel off when time's up or landed. */
  updateSplat(stage) {
    const m = this.mech;
    this.splat--;
    this.vx = 0;
    this.vy = this.splatNx !== 0 ? m.splatSlide : 0;
    this.moveAndCollide(stage);
    if (this.grounded) this.splat = 0;
    if (this.splat > 0) return;
    // Peel off: away from the surface, tumbling for a while longer.
    this.vx = this.splatNx * m.splatPeelSpeed;
    this.vy = this.splatNy > 0 ? m.splatPeelSpeed : this.grounded ? 0 : -m.splatPeelSpeed;
    this.hitstunFrames = Math.max(this.hitstunFrames, this.stateFrame + m.splatPeelStun);
    this.emit('unsplat', { nx: this.splatNx, ny: this.splatNy });
  }

  /**
   * The key of `moves` a moveset slot names, following the fallbacks (side → jab, fair → nair,
   * nspecialAir → nspecial, ...). null if the character has nothing there (a missing special).
   */
  moveIdFor(slot) {
    const ms = this.p.moveset ?? {};
    for (let s = slot; s; s = SLOT_FALLBACK[s]) {
      const id = ms[s] ?? ms[LEGACY_SLOT[s]];
      if (id && this.moves[id]) return id;
    }
    return null;
  }

  /**
   * Start the move the moveset puts in `slot` (see MOVESET in config.js; 'ground' and 'air' still
   * mean jab and nair). `button` ('attack' or 'special') is the one a charge holds. Returns false,
   * doing nothing but eating the press, if the slot is empty.
   */
  startAttack(slot, button = 'attack') {
    if (button === 'special') this.specialBuffer = 0;
    else this.attackBuffer = 0;
    if (slot === 'dair' || slot === 'dspecialAir') this.downBuffer = 0; // that ▼ was for the move
    let id = this.moveIdFor(slot === 'ground' ? 'jab' : slot === 'air' ? 'nair' : slot);
    if (!id) return false;
    // A full jug turns the neutral special into the Gusher, and pouring it empties the jug. The
    // Professor's charged hair turns it into Critical Mass the same way.
    const full = id === this.moveIdFor('nspecial') && this.moves.nspecialFull;
    const gush = full && this.jugFullNow;
    const critical = full && this.hairFull;
    if (gush || critical) id = 'nspecialFull';
    // Bareheaded, a move may have a wilder form (or, for the hat's own butt, a smaller one).
    if (this.hatOff > 0 && this.moves[id].hatless) id = this.moves[id].hatless;
    if (this.moves[id].juice !== undefined && !this.canJuice) return false; // none left: the press is eaten
    if (this.cooldowns[id] > 0 || (this.grounded && this.cooldowns[`ground:${id}`] > 0)) {
      this.emit('cooldown', { move: id }); // still cooling down: the press is eaten (a dud click)
      return false;
    }
    const was = { id, jug: this.jug, jugFull: this.jugFull, hair: this.hair };
    this.attackButton = button;
    this.startMove(id);
    if (this.grounded && this.superLeft > 0 && slot !== 'grab' && slot !== 'super') this.undo = was;
    if (gush) {
      this.jug = this.jugFull = 0;
      this.emit('gush');
    }
    if (critical) {
      this.hair = [];
      this.emit('critical');
    }
    return true;
  }

  /** Start a move by its key in `moves`, whatever the input. */
  startMove(id) {
    this.invincible = 0; // attacking gives up respawn invincibility, so it can't be used to bully
    this.attackSeq++;
    this.moveId = id;
    if (!this.moves[id].keepsHits) this.hitIds.length = 0; // a new use can hit everyone again
    this.superHeld = 0;
    this.undo = null;
    this.charge = 0;
    this.charging = false;
    this.attackAerial = !this.grounded;
    const move = this.moves[id];
    if (move.cooldown > 0) this.cooldowns[id] = move.cooldown;
    // A ground cooldown blocks only ground starts, so a recovery in the air always works.
    if (move.groundCooldown > 0 && this.grounded) this.cooldowns[`ground:${id}`] = move.groundCooldown;
    this.moveStale = staleMultiplier(this.staleMoves, id, this.combat);
    this.staleLanded = false;
    this.setState('attack');
    this.emit('attack', { move: id });
  }

  // ---- Ledges ---------------------------------------------------------------------------------

  /** A ledge number from the character, or its default (LEDGE_DEFAULTS). */
  ledgeParam(name) {
    return this.p[name] ?? LEDGE_DEFAULTS[name];
  }

  /** The hands' grab box relative to the feet (x mirrored by facing), in wu. */
  get ledgeGrabBox() {
    const p = this.p;
    if (p.ledgeGrab) return p.ledgeGrab;
    const s = this.ledgeParam('ledgeGrabScale');
    return { x: s.x * p.ecbWidth, y: s.y * p.ecbHeight, w: s.w * p.ecbWidth, h: s.h * p.ecbHeight };
  }

  /** The grab box in world coordinates (in front of `facing`, by default the way it faces). */
  ledgeGrabRect(facing = this.facing) {
    return boxRect(this.x, this.y, facing, this.ledgeGrabBox);
  }

  /** Where the feet are while hanging on `ledge`: just outside the wall, below the edge. */
  hangPoint(ledge) {
    return {
      x: ledge.x + ledge.side * (this.p.ecbWidth / 2),
      y: ledge.y + Math.round(this.ledgeParam('ledgeHang') * this.p.ecbHeight),
    };
  }

  /** Where the feet are after climbing `ledge`: standing on the edge. */
  standPoint(ledge) {
    return { x: ledge.x - ledge.side * (this.p.ecbWidth / 2 + 4), y: ledge.y };
  }

  resetLedge() {
    this.ledgeId = null;
    this.ledgeSide = 0;
    this.ledgeRegrab = 0;
    this.ledgeFresh = true;
    this.ledgeInvuln = 0;
    this.climb = null;
  }

  /**
   * Auto ledge grab: falling in `air` or `helpless`, facing a free ledge (helpless: either way)
   * whose point is inside the grab box, from the outside of the stage, not in the regrab cooldown.
   */
  checkLedgeGrab(stage, taken) {
    if (!stage.ledges || this.ledgeRegrab > 0 || this.grounded || this.vy < 0) return;
    if (this.state !== 'air' && this.state !== 'helpless') return;
    for (const l of stage.ledges) {
      if ((this.x - l.x) * l.side <= 0 || taken?.has(l.id)) continue;
      if (this.facing !== -l.side && this.state !== 'helpless') continue; // helpless grabs facing either way
      const box = this.ledgeGrabRect(-l.side);
      if (l.x < box.left || l.x > box.right || l.y < box.top || l.y > box.bottom) continue;
      this.grabLedge(l);
      taken?.add(l.id);
      return;
    }
  }

  /** Snap onto `ledge`: hanging, air jump and air dodge back, intangible if the grab is fresh. */
  grabLedge(ledge) {
    const p = this.p;
    const hang = this.hangPoint(ledge);
    this.ledgeId = ledge.id;
    this.ledgeSide = ledge.side;
    this.facing = -ledge.side;
    this.x = hang.x;
    this.y = hang.y;
    this.vx = this.vy = 0;
    this.airJumpsLeft = p.airJumps;
    this.airDodgeUsed = false;
    this.fastFalling = this.launched = false;
    this.doubleJumpTimer = 0;
    const fresh = this.ledgeFresh;
    this.ledgeInvuln = fresh ? this.ledgeParam('ledgeIntangible') : 0;
    this.ledgeFresh = false; // regrabs without landing or being hit give no intangibility
    this.setState('ledge');
    this.emit('ledgegrab', { ledge: ledge.id, side: ledge.side, fresh });
  }

  /**
   * Hanging. After `ledgeActDelay` frames: jump → ledge jump, attack → getup attack (or climb
   * without a `ledgeAttack` move), ▼ or away → let go, ▲ or toward the stage → climb. Lets go by
   * itself after `ledgeHangMax` frames. Special and shield presses are eaten.
   */
  updateLedge(input, stage) {
    this.vx = this.vy = 0;
    const ledge = stage.ledges?.find((l) => l.id === this.ledgeId);
    if (!ledge || this.stateFrame >= this.ledgeParam('ledgeHangMax')) {
      this.letGoOfLedge();
      return;
    }
    if (this.stateFrame < this.ledgeParam('ledgeActDelay')) return;
    const side = ledge.side;
    const dirY = dirYOf(input);
    this.specialBuffer = this.shieldBuffer = 0;
    if (this.jumpBuffer > 0) {
      this.jumpBuffer = 0;
      this.ledgeJump(ledge);
    } else if (this.attackBuffer > 0) {
      this.attackBuffer = 0;
      if (this.moveIdFor('ledgeAttack')) this.ledgeGetupAttack(ledge);
      else this.startLedgeClimb(ledge);
    } else if (dirY > 0 || input.dirX === side) {
      this.letGoOfLedge();
    } else if (dirY < 0 || input.dirX === -side) {
      this.startLedgeClimb(ledge);
    }
  }

  letGoOfLedge() {
    this.ledgeId = null;
    this.ledgeRegrab = this.ledgeParam('ledgeRegrabFrames');
    this.vx = this.vy = 0;
    this.setState('air');
    this.emit('ledgedrop');
  }

  ledgeJump(ledge) {
    this.ledgeId = null;
    this.ledgeRegrab = this.ledgeParam('ledgeRegrabFrames');
    this.vy = -this.ledgeParam('ledgeJumpVelocity');
    this.vx = 0; // straight up the wall; air control steers it in once it clears the edge
    this.setState('air');
    this.emit('jump', { ledge: ledge.id });
  }

  startLedgeClimb(ledge) {
    const stand = this.standPoint(ledge);
    this.climb = { fromX: this.x, fromY: this.y, toX: stand.x, toY: stand.y, surfaceId: ledge.surfaceId };
    this.ledgeId = null;
    this.setState('ledgeclimb');
    this.emit('ledgeclimb', { ledge: ledge.id });
  }

  /**
   * Climbing: straight up the wall for the first 60% of `ledgeClimbFrames`, then in onto the edge.
   * Standing on the last frame (grounded), which hands over to idle on the next.
   */
  updateLedgeClimb() {
    const c = this.climb;
    const n = this.ledgeParam('ledgeClimbFrames');
    const rise = Math.max(1, Math.ceil(n * 0.6));
    const k = Math.min(this.stateFrame, n);
    this.vx = this.vy = 0;
    if (k <= rise) {
      this.x = c.fromX;
      this.y = c.fromY + ((c.toY - c.fromY) * k) / rise;
    } else {
      this.y = c.toY;
      this.x = c.fromX + ((c.toX - c.fromX) * (k - rise)) / (n - rise);
    }
    if (k >= n) {
      this.x = c.toX;
      this.y = c.toY;
      this.groundId = c.surfaceId;
      this.climb = null;
    }
  }

  /** Attack on the ledge: up onto the edge and straight into the `ledgeAttack` move. */
  ledgeGetupAttack(ledge) {
    const stand = this.standPoint(ledge);
    this.x = stand.x;
    this.y = stand.y;
    this.groundId = ledge.surfaceId;
    this.ledgeId = null;
    this.emit('ledgeclimb', { ledge: ledge.id, attack: true });
    this.attackButton = 'attack';
    this.startMove(this.moveIdFor('ledgeAttack'));
  }

  /** Touched down with no actions for `frames` (landing lag). */
  startLanding(frames) {
    if (frames > 0) {
      this.landingFrames = frames;
      this.setState('landing');
    } else {
      this.setState('idle');
    }
  }

  /**
   * Hit by an attack (combat.js has already added the damage). Launch at (vx, vy) and lose control
   * for `hitstun` frames, which start counting once the hit-pause ends. `snap`: see flyOn().
   */
  applyHit({ vx, vy, hitstun, facing, snap = 0 }) {
    this.vx = vx;
    this.vy = vy;
    this.facing = facing;
    this.hitstunFrames = hitstun;
    this.snap = snap;
    this.jumpBuffer = this.attackBuffer = this.shieldBuffer = this.specialBuffer = 0;
    this.doubleJumpTimer = 0;
    this.fastFalling = false;
    this.launched = true;
    if (this.boxed !== null) this.openBox(true); // that sets it off
    this.charging = false;
    this.airDodgeUsed = false; // launched: gets its air dodge back to recover with
    this.ledgeFresh = true; // and its next ledge grab is intangible again
    this.ledgeId = null; // knocked off a ledge
    this.climb = null;
    this.holding = this.grabbedBy = null; // a hit breaks any grab (syncGrabs lets the other go)
    this.bodyHit = null;
    this.splat = 0; // knocked off the wall
    this.flailSum.x = this.flailSum.y = 0;
    this.floating = 0;
    // An upward launch leaves the ground. A flat or downward one on the ground skids along it.
    if (vy < 0) this.groundId = null;
    else if (this.grounded) this.vy = 0;
    this.setState('hitstun');
    // A big enough launch leaves the hat behind (gadgets.js drops it where he was).
    const hat = this.p.bicorne;
    if (hat && this.hatOff === 0 && vx * vx + vy * vy >= hat.minSpeed * hat.minSpeed) {
      this.hatOff = 1;
      this.emit('hatoff');
    }
  }

  /** Hit-pause: stay frozen for `frames` steps (the longer one wins if already frozen). */
  freeze(frames) {
    this.hitpause = Math.max(this.hitpause, frames);
  }

  dropThrough() {
    this.groundId = null;
    // Start just below the surface: the one-way landing test only catches feet that were at or
    // above a platform before the move, so this fighter falls through it.
    this.y += this.p.dropNudge;
    this.setState('air');
    this.launched = false;
    this.emit('drop');
  }

  applyGravity() {
    const p = this.p;
    const cap = this.fastFalling ? p.fastFallSpeed ?? p.maxFallSpeed : p.maxFallSpeed;
    this.vy = Math.min(this.vy + (this.floating > 0 ? p.gravity * FLOAT_GRAVITY : p.gravity), cap);
  }

  /** Its gravity on the way down from a jump of its own (comingDown). */
  fallQuickly() {
    const p = this.p;
    this.vy = Math.min(this.vy + p.gravity * (p.dropGravity ?? 1), p.maxFallSpeed * (p.dropSpeed ?? 1));
  }

  /** Steer in the air. `own`: under its own power, so letting go of the direction pulls up (airStop). */
  drift(dir, own = false) {
    const p = this.p;
    if (dir === 0) {
      const pullsUp = own && Math.abs(this.vx) <= p.jumpMaxTakeoffSpeed;
      this.vx = approach(this.vx, 0, pullsUp ? p.airStop ?? p.airFriction : p.airFriction);
      return;
    }
    // Faster than air speed in the held direction (e.g. after a running jump): bleed off slowly.
    const overMax = Math.abs(this.vx) > p.airSpeed && Math.sign(this.vx) === dir;
    this.vx = approach(this.vx, dir * p.airSpeed, overMax ? p.airFriction : p.airAccel);
  }

  /** Move by (vx, vy), resolving X then Y against the stage. */
  moveAndCollide(stage) {
    const hw = this.p.ecbWidth / 2;
    const h = this.p.ecbHeight;

    // Horizontal: solids block from the sides. Standing exactly on a top doesn't count as overlap.
    // A breakable surface (`smash`, only on the Demolition Site) gives way to a fast enough body.
    const x0 = this.x;
    const vx0 = this.vx;
    this.x += this.vx;
    let through = null;
    for (const s of stage.solids) {
      if (!this.overlaps(s)) continue;
      if (this.smashes(s, vx0)) {
        (through ??= []).push(s);
        continue;
      }
      const side = x0 < (s.left + s.right) / 2 ? -1 : 1; // which side of the solid we hit
      this.x = side < 0 ? s.left - hw : s.right + hw;
      if (this.splatsAt(this.vx)) this.startSplat(side, 0);
      else if (this.bounces(this.vx)) this.bounce(side, 0);
      else this.vx = 0;
    }
    if (through) this.smashThrough(through, Math.sign(-vx0), 0);

    if (this.grounded) {
      const ground = stage.byId[this.groundId];
      if (this.x + hw <= ground.left || this.x - hw >= ground.right) this.leaveGround();
      else if (ground.slope) this.y = surfaceTop(ground, this.x); // walking along a tilted plank
      return;
    }

    // Vertical. Landing needs the feet at or above a surface before the move and below it after.
    const feet0 = this.y;
    const vy0 = this.vy;
    this.y += this.vy;
    let landOn = null;
    let down = null;
    for (const s of stage.solids) {
      if (!this.overlaps(s) || through?.includes(s)) continue;
      if (this.smashes(s, vy0) && (vy0 >= 0 ? feet0 <= s.top : feet0 - h >= s.bottom)) {
        (down ??= []).push(s);
        continue;
      }
      if (this.vy >= 0 && feet0 <= s.top) {
        if (!landOn || s.top < landOn.top) landOn = s;
      } else if (this.vy < 0 && feet0 - h >= s.bottom) {
        this.y = s.bottom + h; // head hits the underside
        if (this.splatsAt(this.vy)) this.startSplat(0, 1);
        else if (this.bounces(this.vy)) this.bounce(0, 1);
        else this.vy = 0;
      }
    }
    if (this.vy >= 0) {
      for (const s of stage.platforms) {
        if (s.behind && this.aloft) continue; // out of the sky, and past what hangs there
        // A tilted plank's top is taken under the fighter, before and after the move.
        const crossed = feet0 <= surfaceTop(s, x0) && this.y >= surfaceTop(s, this.x);
        if (crossed && this.x + hw > s.left && this.x - hw < s.right) {
          if (this.smashes(s, vy0)) (down ??= []).push(s);
          else if (!landOn || surfaceTop(s, this.x) < surfaceTop(landOn, this.x)) landOn = s;
        }
      }
    }
    if (down) this.smashThrough(down, 0, Math.sign(-vy0));
    if (!landOn) return;
    if (this.bounces(this.vy)) {
      this.y = surfaceTop(landOn, this.x);
      this.bounce(0, -1, landOn.id);
    } else {
      this.land(landOn, this.vy);
    }
  }

  /** A launched fighter going this fast breaks through a breakable surface instead of hitting it. */
  smashes(s, speed) {
    if (s.smash && this.aloft === 'fall') return s.oneWay; // through the planks, down onto the floor
    return !!s.smash && this.state === 'hitstun' && Math.abs(speed) >= s.smash.speed;
  }

  /**
   * Through `surfaces` (the face it hit has normal (nx, ny)): keep going, slower. The stage's own
   * step (demolition/site.js) reads the event and takes the pieces away.
   */
  smashThrough(surfaces, nx, ny) {
    const keep = this.aloft ? 1 : surfaces[0].smash.keep;
    this.emit('crashthrough', { nx, ny, vx: this.vx, vy: this.vy, kinds: surfaces.map((s) => s.kind), strength: Math.abs(nx !== 0 ? this.vx : this.vy) });
    this.vx *= keep;
    this.vy *= keep;
  }

  /** A launched fighter hitting a surface this fast (along its normal) bounces off it. */
  bounces(normalSpeed) {
    return this.state === 'hitstun' && Math.abs(normalSpeed) >= this.combat.bounceMinSpeed;
  }

  /**
   * Bounce off a surface whose normal is (nx, ny): the speed into it reverses and shrinks, the
   * speed along it is mostly kept. Stays airborne and in hitstun.
   */
  bounce(nx, ny, surfaceId = null) {
    const c = this.combat;
    const strength = Math.abs(nx !== 0 ? this.vx : this.vy);
    this.snap = 0;
    if (nx !== 0) {
      this.vx = -this.vx * c.bounceRestitution;
      this.vy *= c.bounceKeep;
    } else {
      this.vy = -this.vy * c.bounceRestitution;
      this.vx *= c.bounceKeep;
    }
    this.emit('bounce', { nx, ny, strength, ...(surfaceId && { surfaceId }) });
  }

  overlaps(s) {
    const hw = this.p.ecbWidth / 2;
    return (
      this.x - hw < s.right &&
      this.x + hw > s.left &&
      this.y - this.p.ecbHeight < s.bottom &&
      this.y > s.top
    );
  }

  /** Touch down on `surface`, coming down at `speed` (wu/frame; the `land` event carries it). */
  land(surface, speed = 0) {
    const plunged = this.aloft === 'fall';
    this.y = surfaceTop(surface, this.x);
    this.vy = 0;
    this.groundId = surface.id;
    this.airJumpsLeft = this.p.airJumps;
    this.airDodgeUsed = false;
    this.fastFalling = this.launched = false;
    this.tapFrames = this.downBuffer = 0;
    const p = this.p;
    if (this.state === 'air' || this.state === 'airdodge') {
      this.startLanding(p.landFrames ?? 0);
    } else if (this.state === 'helpless') {
      this.startLanding(p.helplessLandFrames ?? p.landFrames ?? 0);
    } else if (this.state === 'attack' && this.attackAerial) {
      const move = this.move;
      if (move.ride && inWindow(this.stateFrame, move.ride.frames)) this.attackAerial = false; // still in the saddle
      else if (move.super && !move.onLand) this.attackAerial = false; // it takes more than a hole in the floor
      else if (move.onLand && this.moves[move.onLand]) this.startMove(move.onLand);
      else this.startLanding(move.landingLag ?? p.landFrames ?? 0);
    }
    this.landTimer = this.p.landSquashFrames;
    this.doubleJumpTimer = 0; // landing ends the double-jump flip
    this.emit('land', { surfaceId: surface.id, speed: plunged ? 0 : speed }); // (`splashdown` has the rest of it)
    if (plunged) this.emit('splashdown', { surfaceId: surface.id });
  }

  leaveGround() {
    this.groundId = null;
    if (this.state === 'attack') this.attackAerial = true; // a jab slid off an edge keeps going
    else if (this.state === 'roll') return; // a roll off an edge finishes in the air
    else if (this.state !== 'hitstun') {
      // Walked (or slid) off: a few frames of coyote time in which jump is still a ground jump.
      const walked = this.state === 'idle' || this.state === 'run' || this.state === 'duck' || this.state === 'landing';
      this.setState('air'); // a skid off an edge stays launched
      if (walked) this.coyote = this.p.coyoteFrames ?? 0;
    }
  }

  emit(type, extra) {
    this.events.push({ type, id: this.id, x: this.x, y: this.y, facing: this.facing, ...extra });
  }

  /** Collision box in world coordinates. */
  ecbRect() {
    const hw = this.p.ecbWidth / 2;
    return { left: this.x - hw, right: this.x + hw, top: this.y - this.p.ecbHeight, bottom: this.y };
  }

  /** Lying flat: skidding along the ground in hitstun (the ragdoll is drawn on its back). */
  get lying() {
    return this.state === 'hitstun' && this.grounded;
  }

  /** All the way down in a duck: what comes in high goes over it. */
  get ducked() {
    return this.state === 'duck' && this.stateFrame >= this.p.duckFrames;
  }

  /** Hurtbox in world coordinates: where attacks can land. Low and wide while lying flat, low while ducked. */
  hurtboxRect() {
    let box = this.lying ? this.p.lyingHurtbox : this.p.hurtbox;
    if (this.ducked) box = { ...box, y: box.y * this.p.duckHeight, h: box.h * this.p.duckHeight };
    if (this.juiceFrames > 0) {
      // Juiced, it swells: the box grows by hurtMul about the feet.
      const k = this.p.juice.hurtMul;
      return boxRect(this.x, this.y, this.facing, { x: box.x * k, y: box.y * k, w: box.w * k, h: box.h * k });
    }
    return boxRect(this.x, this.y, this.facing, box);
  }

  /**
   * The current move's hitboxes that are out this frame, in list order (sweet spots first):
   * [{ rect (world coordinates), data (the normalised hitbox entry: hit data and group) }].
   */
  activeHitboxes() {
    const move = this.move;
    if (!move || this.charging) return [];
    const out = [];
    for (const hb of move.hitboxes) {
      if (!inWindow(this.stateFrame, hb.frames)) continue;
      out.push({ rect: boxRect(this.x, this.y, this.facing, hb.chargeW && this.charge ? this.widened(hb) : hb), data: hb });
    }
    return out;
  }

  /** A hitbox with `chargeW`: that much wider at a full charge, all of it on the far side. */
  widened(hb) {
    const add = round6((hb.chargeW * this.charge) / this.move.charge.max);
    return { x: hb.x + (Math.sign(hb.x) * add) / 2, y: hb.y, w: hb.w + add, h: hb.h };
  }

  /** The first active hitbox in world coordinates, or null (handy for tests and the CPU). */
  hitboxRect() {
    return this.activeHitboxes()[0]?.rect ?? null;
  }
}
