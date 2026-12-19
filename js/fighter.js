import { boxRect, moveFrames } from './combat.js';
import { CHARACTERS, COMBAT, DEFAULT_CHARACTER } from './config.js';

const approach = (value, target, delta) =>
  value < target ? Math.min(value + delta, target) : Math.max(value - delta, target);
const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));

/**
 * One fighter: a state machine (idle, run, jumpsquat, air, attack, hitstun, shield, roll,
 * airdodge) plus movement, stage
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
  } = {}) {
    if (!params) throw new RangeError(`unknown character ${character}`);
    if (!moves) throw new RangeError(`character ${params.name ?? character} has no moves`);
    this.id = id; // unique in a game; hit bookkeeping stores ids, not references
    this.slot = slot; // index in game.fighters: player number - 1, picks the colours
    this.kind = kind; // which look the renderer draws: 'player', 'cpu' or 'dummy'
    this.p = params; // the character: stats, hurtbox, moveset (read-only, shared between fighters)
    this.moves = moves;
    this.combat = combat;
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
    this.attackBuffer = 0;
    this.shieldBuffer = 0; // an air dodge press waits like a jump or attack press
    this.shieldHp = params.shieldMax; // shield strength left; 0 breaks it
    this.airDodgeUsed = false; // one air dodge per airtime
    this.dodgeDir = 0; // direction of the current roll or air dodge (-1, 0, 1)
    this.moveId = null; // key of `moves` for the current (or last) attack
    this.attackAerial = false; // current attack started (or continued) in the air: landing cancels it
    this.hitIds = []; // ids of fighters the current attack has hit: each at most once per use
    this.percent = 0; // damage taken; more percent, faster launches
    this.hitpause = 0; // frames left frozen by a hit (attacker and victim alike)
    this.frozen = false; // the latest step was spent frozen in hit-pause
    this.hitstunFrames = 0; // length of the current hitstun
    this.invincible = 0; // frames left of respawn invincibility: attacks pass through the hurtbox
    this.stocks = null; // lives left in a stock match (game.js sets it); null = endless
    this.out = false; // lost its last stock: Game stops stepping it and it can't be hit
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
  }

  placeOnGround(x, surface) {
    this.x = this.prevX = x;
    this.y = this.prevY = surface.top;
    this.vx = this.vy = 0;
    this.groundId = surface.id;
    this.airJumpsLeft = this.p.airJumps;
    this.doubleJumpTimer = 0;
    this.hitpause = 0;
    this.frozen = false;
    this.airDodgeUsed = false;
    this.setState('idle');
  }

  /** Back in after a KO (or a test teleport): airborne at (x, y), 0%, no combat state left. */
  respawn(x, y, invincibleFrames = 0) {
    this.x = this.prevX = x;
    this.y = this.prevY = y; // prev = current, so the renderer doesn't streak across the screen
    this.vx = this.vy = 0;
    this.groundId = null;
    this.airJumpsLeft = this.p.airJumps;
    this.jumpBuffer = this.attackBuffer = this.shieldBuffer = 0;
    this.doubleJumpTimer = 0;
    this.airDodgeUsed = false;
    this.shieldHp = this.p.shieldMax;
    this.percent = 0;
    this.hitpause = 0;
    this.frozen = false;
    this.hitIds.length = 0;
    this.setState('air');
    this.respawnTimer = this.p.respawnBlinkFrames;
    this.invincible = invincibleFrames;
    this.emit('respawn');
  }

  /** Advance one fixed 1/60 s step. `input` is an InputFrame (see input.js). */
  step(input, stage) {
    const p = this.p;
    this.events.length = 0;
    this.prevX = this.x;
    this.prevY = this.y;
    if (input.jumpPressed) this.jumpBuffer = p.inputBufferFrames;
    if (input.attackPressed) this.attackBuffer = p.inputBufferFrames;
    if (input.shieldPressed) this.shieldBuffer = p.inputBufferFrames;

    // Hit-pause: frozen where the hit happened. Presses still buffer (above), and the buffers
    // don't run down, so a press during the freeze is kept for when it ends.
    this.frozen = this.hitpause > 0;
    if (this.frozen) {
      this.hitpause--;
      return;
    }

    this.stateFrame++;
    if (this.invincible > 0) this.invincible--;
    // Timed states that are over hand over before the state logic runs, so there is no dead frame.
    if (
      (this.state === 'attack' && this.stateFrame >= moveFrames(this.move)) ||
      (this.state === 'hitstun' && this.stateFrame >= this.hitstunFrames) ||
      (this.state === 'roll' && this.stateFrame >= p.rollFrames) ||
      (this.state === 'airdodge' && this.stateFrame >= p.airDodgeFrames)
    ) {
      if (this.state === 'roll') this.facing = -this.dodgeDir; // rolled past: face back the other way
      this.setState(this.grounded ? 'idle' : 'air');
    }
    if (this.state !== 'shield') this.shieldHp = Math.min(p.shieldMax, this.shieldHp + p.shieldRegen);

    switch (this.state) {
      case 'idle':
      case 'run':
        this.updateGround(input, stage);
        break;
      case 'jumpsquat':
        this.updateJumpsquat(input);
        break;
      case 'air':
        this.updateAir(input);
        break;
      case 'attack':
        this.updateAttack(input);
        break;
      case 'hitstun':
        this.updateHitstun();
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
    }

    this.moveAndCollide(stage);

    if (this.jumpBuffer > 0) this.jumpBuffer--;
    if (this.attackBuffer > 0) this.attackBuffer--;
    if (this.shieldBuffer > 0) this.shieldBuffer--;
    if (this.landTimer > 0) this.landTimer--;
    if (this.doubleJumpTimer > 0) this.doubleJumpTimer--;
    if (this.respawnTimer > 0) this.respawnTimer--;
    if (this.grounded) this.runPhase += Math.abs(this.vx);
  }

  updateGround(input, stage) {
    const p = this.p;
    const dir = input.dirX;
    if (this.jumpBuffer > 0) {
      this.jumpBuffer = 0;
      this.setState('jumpsquat');
      return;
    }
    if (input.shield) {
      // Shield held: a direction rolls that way, otherwise put the shield up.
      this.shieldBuffer = 0;
      if (dir !== 0) this.startRoll(dir);
      else this.setState('shield');
      this.vx = approach(this.vx, 0, p.groundFriction);
      return;
    }
    if (this.attackBuffer > 0) {
      if (dir !== 0) this.facing = dir;
      this.startAttack('ground');
      this.vx = approach(this.vx, 0, p.groundFriction);
      return;
    }
    if (input.downPressed && stage.byId[this.groundId].oneWay) {
      this.dropThrough();
      return;
    }
    if (dir !== 0) {
      this.facing = dir;
      const accel = this.vx * dir < 0 ? p.turnAccel : p.runAccel;
      this.vx = approach(this.vx, dir * p.runSpeed, accel);
      if (this.state !== 'run') this.setState('run');
    } else {
      this.vx = approach(this.vx, 0, p.groundFriction);
      if (this.state !== 'idle') this.setState('idle');
    }
  }

  updateJumpsquat(input) {
    const p = this.p;
    if (this.stateFrame < p.jumpsquatFrames) return; // crouching; ground speed carries through
    // Jump still held when the crouch ends → full hop. Released (or only tapped) → short hop.
    const full = input.jump;
    this.vy = -(full ? p.fullHopVelocity : p.shortHopVelocity);
    this.vx = clamp(
      this.vx * p.jumpMomentumKeep + input.dirX * p.jumpDirSpeed,
      -p.jumpMaxTakeoffSpeed,
      p.jumpMaxTakeoffSpeed,
    );
    this.groundId = null;
    this.setState('air');
    this.emit(full ? 'jump' : 'shorthop');
  }

  updateAir(input) {
    const p = this.p;
    this.applyGravity();
    this.drift(input.dirX);
    if (this.jumpBuffer > 0 && this.airJumpsLeft > 0) {
      this.jumpBuffer = 0;
      this.airJumpsLeft--;
      this.vy = -p.doubleJumpVelocity;
      if (input.dirX !== 0) this.vx = input.dirX * p.doubleJumpDriftSpeed;
      this.doubleJumpTimer = p.doubleJumpSpinFrames;
      this.emit('doublejump');
    } else if (this.attackBuffer > 0) {
      this.startAttack('air');
    } else if (this.shieldBuffer > 0 && !this.airDodgeUsed) {
      this.startAirDodge(input.dirX);
    }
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
    this.jumpBuffer = this.attackBuffer = this.shieldBuffer = 0;
    this.setState('hitstun');
    this.emit('shieldbreak');
  }

  updateAttack(input) {
    if (this.grounded) {
      this.vx = approach(this.vx, 0, this.p.groundFriction);
    } else {
      this.applyGravity();
      this.drift(input.dirX);
    }
  }

  /** Launched by a hit: no control at all. Skids to a stop on the ground, arcs in the air. */
  updateHitstun() {
    if (this.grounded) {
      this.vx = approach(this.vx, 0, this.p.groundFriction);
    } else {
      this.applyGravity();
      this.drift(0);
    }
  }

  /** Start the move the moveset puts in `slot` ('ground' or 'air'). */
  startAttack(slot) {
    this.attackBuffer = 0;
    this.invincible = 0; // attacking gives up respawn invincibility, so it can't be used to bully
    this.moveId = this.p.moveset[slot];
    this.hitIds.length = 0; // a new use can hit everyone again
    this.attackAerial = !this.grounded;
    this.setState('attack');
    this.emit('attack', { move: this.moveId });
  }

  /**
   * Hit by an attack (combat.js has already added the damage). Launch at (vx, vy) and lose control
   * for `hitstun` frames, which start counting once the hit-pause ends.
   */
  applyHit({ vx, vy, hitstun, facing }) {
    this.vx = vx;
    this.vy = vy;
    this.facing = facing;
    this.hitstunFrames = hitstun;
    this.jumpBuffer = this.attackBuffer = this.shieldBuffer = 0;
    this.doubleJumpTimer = 0;
    this.airDodgeUsed = false; // launched: gets its air dodge back to recover with
    // An upward launch leaves the ground. A flat or downward one on the ground skids along it.
    if (vy < 0) this.groundId = null;
    else if (this.grounded) this.vy = 0;
    this.setState('hitstun');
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
    this.emit('drop');
  }

  applyGravity() {
    this.vy = Math.min(this.vy + this.p.gravity, this.p.maxFallSpeed);
  }

  drift(dir) {
    const p = this.p;
    if (dir === 0) {
      this.vx = approach(this.vx, 0, p.airFriction);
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
    const x0 = this.x;
    this.x += this.vx;
    for (const s of stage.solids) {
      if (!this.overlaps(s)) continue;
      const side = x0 < (s.left + s.right) / 2 ? -1 : 1; // which side of the solid we hit
      this.x = side < 0 ? s.left - hw : s.right + hw;
      if (this.bounces(this.vx)) this.bounce(side, 0);
      else this.vx = 0;
    }

    if (this.grounded) {
      const ground = stage.byId[this.groundId];
      if (this.x + hw <= ground.left || this.x - hw >= ground.right) this.leaveGround();
      return;
    }

    // Vertical. Landing needs the feet at or above a surface before the move and below it after.
    const feet0 = this.y;
    this.y += this.vy;
    let landOn = null;
    for (const s of stage.solids) {
      if (!this.overlaps(s)) continue;
      if (this.vy >= 0 && feet0 <= s.top) {
        if (!landOn || s.top < landOn.top) landOn = s;
      } else if (this.vy < 0 && feet0 - h >= s.bottom) {
        this.y = s.bottom + h; // head hits the underside
        if (this.bounces(this.vy)) this.bounce(0, 1);
        else this.vy = 0;
      }
    }
    if (this.vy >= 0) {
      for (const s of stage.platforms) {
        const crossed = feet0 <= s.top && this.y >= s.top;
        if (crossed && this.x + hw > s.left && this.x - hw < s.right) {
          if (!landOn || s.top < landOn.top) landOn = s;
        }
      }
    }
    if (!landOn) return;
    if (this.bounces(this.vy)) {
      this.y = landOn.top;
      this.bounce(0, -1);
    } else {
      this.land(landOn);
    }
  }

  /** A launched fighter hitting a surface this fast (along its normal) bounces off it. */
  bounces(normalSpeed) {
    return this.state === 'hitstun' && Math.abs(normalSpeed) >= this.combat.bounceMinSpeed;
  }

  /**
   * Bounce off a surface whose normal is (nx, ny): the speed into it reverses and shrinks, the
   * speed along it is mostly kept. Stays airborne and in hitstun.
   */
  bounce(nx, ny) {
    const c = this.combat;
    const strength = Math.abs(nx !== 0 ? this.vx : this.vy);
    if (nx !== 0) {
      this.vx = -this.vx * c.bounceRestitution;
      this.vy *= c.bounceKeep;
    } else {
      this.vy = -this.vy * c.bounceRestitution;
      this.vx *= c.bounceKeep;
    }
    this.emit('bounce', { nx, ny, strength });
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

  land(surface) {
    this.y = surface.top;
    this.vy = 0;
    this.groundId = surface.id;
    this.airJumpsLeft = this.p.airJumps;
    this.airDodgeUsed = false;
    if (this.state === 'air' || this.state === 'airdodge' || (this.state === 'attack' && this.attackAerial)) {
      this.setState('idle');
    }
    this.landTimer = this.p.landSquashFrames;
    this.doubleJumpTimer = 0; // landing ends the double-jump flip
    this.emit('land');
  }

  leaveGround() {
    this.groundId = null;
    if (this.state === 'attack') this.attackAerial = true; // a jab slid off an edge keeps going
    else if (this.state === 'roll') return; // a roll off an edge finishes in the air
    else if (this.state !== 'hitstun') this.setState('air'); // a skid off an edge stays launched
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

  /** Hurtbox in world coordinates: where attacks can land. Low and wide while lying flat. */
  hurtboxRect() {
    return boxRect(this.x, this.y, this.facing, this.lying ? this.p.lyingHurtbox : this.p.hurtbox);
  }

  /** The current move's hitbox in world coordinates on its active frames, otherwise null. */
  hitboxRect() {
    const move = this.move;
    if (!move || this.stateFrame < move.startup || this.stateFrame >= move.startup + move.active) {
      return null;
    }
    return boxRect(this.x, this.y, this.facing, move.hitbox);
  }
}
