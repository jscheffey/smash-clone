// Rule-based CPU opponent. It drives a fighter through the same InputFrame that the keyboard
// and touch controls produce, so the fighter can't tell a CPU from a person:
//   { dirX, down, jump, attack, shield, downPressed, jumpPressed, attackPressed, shieldPressed }
// Pure: no DOM, timers or Math.random. Its few coin flips come from a seeded generator, so the
// same game state and seed always give the same frames.
import { CPU } from './config.js';

/**
 * One CPU brain per fighter. Call `think(self, target, stage)` once per simulation step, before
 * `self.step()`, and pass the returned frame to it. `target` may be null (nothing to fight).
 */
export class CpuController {
  constructor({ params = CPU, seed = 1 } = {}) {
    this.p = params;
    this.seed = seed;
    this.reset();
  }

  /** Forget everything (e.g. when the match restarts). */
  reset() {
    this.held = { jump: false, down: false, attack: false }; // buttons held on the previous step
    this.cooldown = 0; // steps until the next attack press is allowed
    this.seen = []; // recent target snapshots, oldest first, for the reaction delay
    this.rngState = this.seed >>> 0 || 1;
    this.tick = 0;
    this.hesitate = 0; // steps left of holding back
    this.hopIn = false; // committed to a short hop toward the target
  }

  think(self, target, stage) {
    this.tick++;
    const want = this.decide(self, this.perceive(target), stage);
    return this.press(want);
  }

  /** Deterministic coin flip in [0, 1) (mulberry32). */
  random() {
    let t = (this.rngState = (this.rngState + 0x6d2b79f5) >>> 0);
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
    });
    if (this.seen.length > this.p.reactionFrames + 1) this.seen.shift();
    return this.seen[0];
  }

  /** Pick which buttons to hold this step. Returns { dirX, jump, holdJump, down, attack }. */
  decide(self, target, stage) {
    const p = this.p;
    const main = mainGround(stage);
    const want = { dirX: 0, jump: false, holdJump: false, down: false, attack: false };
    if (this.cooldown > 0) this.cooldown--;
    if (this.hesitate > 0) this.hesitate--;

    // Launched or attacking: no control anyway. Hold nothing so the next press is a fresh one.
    if (self.state === 'hitstun') {
      this.hopIn = false;
      return want;
    }
    if (self.state === 'attack') {
      this.cooldown = p.attackCooldown;
      return want;
    }
    if (self.state === 'jumpsquat') {
      // Keep jump held for a full hop; let go for a short hop in.
      want.jump = want.holdJump = !this.hopIn;
      if (target) want.dirX = Math.sign(target.x - self.x);
      return want;
    }
    if (self.grounded) this.hopIn = false;

    // Off the stage: get back before anything else.
    if (!self.grounded && isOffstage(self, main)) return this.recover(self, main, want);

    if (!target) return want;
    const dx = target.x - self.x;
    const dy = target.y - self.y; // negative: the target is higher up
    const dir = Math.sign(dx);

    // In reach: attack toward the target.
    if (this.cooldown === 0 && this.inReach(self, target, dir)) {
      want.attack = true;
      if (self.grounded) want.dirX = dir; // a grounded attack turns to face the held direction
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

    if (self.grounded) {
      const ground = stage.byId[self.groundId];
      if (this.hopIn) {
        want.jump = true;
        want.dirX = dir;
        return want;
      }
      if (this.hesitate > 0) return want;
      // The target stands on a higher platform: get under it, then full hop.
      if (dy < -p.climbHeight && target.grounded) {
        const plat = stage.byId[target.groundId];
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
      if (ground === main) want.dirX = keepOnGround(self.x, want.dirX, main, p.edgeMargin);
      return want;
    }

    // Airborne over the stage: drift toward the target, and double jump if it's well above us
    // and we're already coming down.
    if (Math.abs(dx) > p.closeEnough / 2) want.dirX = dir;
    if (dy < -p.climbHeight && self.vy > 0 && self.airJumpsLeft > 0) want.jump = true;
    return want;
  }

  /** Would the attack for our current situation reach the target if pressed now? */
  inReach(self, target, dir) {
    const move = self.moves[self.p.moveset[self.grounded ? 'ground' : 'air']];
    const facing = self.grounded && dir !== 0 ? dir : self.facing;
    const hb = move.hitbox;
    const cx = self.x + facing * hb.x;
    const cy = self.y + hb.y;
    const t = target.hurtbox;
    const s = this.p.attackSlack;
    return (
      cx - hb.w / 2 < t.right + s &&
      cx + hb.w / 2 > t.left - s &&
      cy - hb.h / 2 < t.bottom + s &&
      cy + hb.h / 2 > t.top - s
    );
  }

  /** Head back toward the main platform; use the double jump once falling below its top. */
  recover(self, main, want) {
    want.dirX = self.x < main.left ? 1 : self.x > main.right ? -1 : Math.sign(-self.x);
    if (self.airJumpsLeft > 0 && self.vy > 0 && self.y > main.top - 40) want.jump = true;
    return want;
  }

  /** Turn held buttons into an InputFrame with one-step *Pressed edges, like InputState. */
  press(want) {
    const h = this.held;
    // A press needs a release first. If the button is still held from last step, let go for one
    // step so the next request becomes a fresh press (jump stays held through jumpsquat).
    const frame = {
      dirX: want.dirX,
      down: want.down && !h.down,
      jump: want.jump && (!h.jump || want.holdJump),
      attack: want.attack && !h.attack,
      shield: false,
      downPressed: false,
      jumpPressed: false,
      attackPressed: false,
      shieldPressed: false,
    };
    frame.downPressed = frame.down;
    frame.jumpPressed = frame.jump && !h.jump;
    frame.attackPressed = frame.attack;
    h.jump = frame.jump;
    h.down = frame.down;
    h.attack = frame.attack;
    return frame;
  }
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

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
