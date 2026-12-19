import { FIGHTER } from './config.js';

const approach = (value, target, delta) =>
  value < target ? Math.min(value + delta, target) : Math.max(value - delta, target);
const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));

/** Length of the placeholder jab in frames. */
export const jabFrames = (p) => p.jab.startup + p.jab.active + p.jab.recovery;

/**
 * One fighter: a state machine (idle, run, jumpsquat, air, attack) plus movement and stage
 * collision. Pure simulation: no DOM, no wall-clock time, no randomness, so the same inputs
 * always produce the same result. (x, y) is the bottom-centre of the collision box (the feet).
 */
export class Fighter {
  constructor(params = FIGHTER) {
    this.p = params;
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
    this.attackAerial = false; // current jab started (or continued) in the air: landing cancels it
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
    this.setState('idle');
  }

  respawn(x, y) {
    this.x = this.prevX = x;
    this.y = this.prevY = y; // prev = current, so the renderer doesn't streak across the screen
    this.vx = this.vy = 0;
    this.groundId = null;
    this.airJumpsLeft = this.p.airJumps;
    this.jumpBuffer = this.attackBuffer = 0;
    this.doubleJumpTimer = 0;
    this.setState('air');
    this.respawnTimer = this.p.respawnBlinkFrames;
    this.emit('respawn');
  }

  /** Advance one fixed 1/60 s step. `input` is an InputFrame (see input.js). */
  step(input, stage) {
    const p = this.p;
    this.events.length = 0;
    this.prevX = this.x;
    this.prevY = this.y;
    this.stateFrame++;
    if (input.jumpPressed) this.jumpBuffer = p.inputBufferFrames;
    if (input.attackPressed) this.attackBuffer = p.inputBufferFrames;

    // A finished jab hands over before the state logic runs, so there is no dead frame.
    if (this.state === 'attack' && this.stateFrame >= jabFrames(p)) {
      this.setState(this.grounded ? 'idle' : 'air');
    }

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
    }

    this.moveAndCollide(stage);

    if (this.jumpBuffer > 0) this.jumpBuffer--;
    if (this.attackBuffer > 0) this.attackBuffer--;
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
    if (this.attackBuffer > 0) {
      if (dir !== 0) this.facing = dir;
      this.startJab();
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
      this.startJab();
    }
  }

  updateAttack(input) {
    if (this.grounded) {
      this.vx = approach(this.vx, 0, this.p.groundFriction);
    } else {
      this.applyGravity();
      this.drift(input.dirX);
    }
  }

  startJab() {
    this.attackBuffer = 0;
    this.attackAerial = !this.grounded;
    this.setState('attack');
    this.emit('jab');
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
      this.x = x0 < (s.left + s.right) / 2 ? s.left - hw : s.right + hw;
      this.vx = 0;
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
        this.vy = 0;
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
    if (landOn) this.land(landOn);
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
    if (this.state === 'air' || (this.state === 'attack' && this.attackAerial)) this.setState('idle');
    this.landTimer = this.p.landSquashFrames;
    this.doubleJumpTimer = 0; // landing ends the double-jump flip
    this.emit('land');
  }

  leaveGround() {
    this.groundId = null;
    if (this.state === 'attack') this.attackAerial = true; // a jab slid off an edge keeps going
    else this.setState('air');
  }

  emit(type) {
    this.events.push({ type, x: this.x, y: this.y, facing: this.facing });
  }

  /** Collision box in world coordinates. */
  ecbRect() {
    const hw = this.p.ecbWidth / 2;
    return { left: this.x - hw, right: this.x + hw, top: this.y - this.p.ecbHeight, bottom: this.y };
  }

  /** Jab hitbox in world coordinates during its active frames, otherwise null. */
  jabHitbox() {
    if (this.state !== 'attack') return null;
    const { startup, active, hitbox } = this.p.jab;
    if (this.stateFrame < startup || this.stateFrame >= startup + active) return null;
    const cx = this.x + this.facing * hitbox.x;
    const cy = this.y + hitbox.y;
    return {
      left: cx - hitbox.w / 2,
      right: cx + hitbox.w / 2,
      top: cy - hitbox.h / 2,
      bottom: cy + hitbox.h / 2,
    };
  }
}
