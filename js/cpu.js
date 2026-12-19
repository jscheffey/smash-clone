// Rule-based CPU opponent. It drives a fighter through the same InputFrame that the keyboard
// and touch controls produce, so the fighter can't tell a CPU from a person:
//   { dirX, down, jump, attack, downPressed, jumpPressed, attackPressed }
// Pure: no DOM, timers or randomness. The same game state always gives the same frame.
import { CPU } from './config.js';

/**
 * One CPU brain per fighter. Call `think(self, target, stage)` once per simulation step, before
 * `self.step()`, and pass the returned frame to it. `target` may be null (nothing to fight).
 */
export class CpuController {
  constructor(params = CPU) {
    this.p = params;
    this.held = { jump: false, down: false, attack: false }; // buttons held on the previous step
    this.cooldown = 0; // steps until the next jab press is allowed
    this.seen = []; // recent target snapshots, oldest first, for the reaction delay
  }

  /** Forget everything (e.g. after a KO, or when the match restarts). */
  reset() {
    this.held.jump = this.held.down = this.held.attack = false;
    this.cooldown = 0;
    this.seen.length = 0;
  }

  think(self, target, stage) {
    const want = this.decide(self, this.perceive(target), stage);
    return this.press(want);
  }

  /** Where the CPU believes the target is: its state `reactionFrames` steps ago. */
  perceive(target) {
    if (!target) {
      this.seen.length = 0;
      return null;
    }
    this.seen.push({ x: target.x, y: target.y, grounded: target.grounded, groundId: target.groundId });
    if (this.seen.length > this.p.reactionFrames + 1) this.seen.shift();
    return this.seen[0];
  }

  /** Pick which buttons to hold this step. Returns { dirX, jump, holdJump, down, attack }. */
  decide(self, target, stage) {
    const p = this.p;
    const main = mainGround(stage);
    const want = { dirX: 0, jump: false, holdJump: false, down: false, attack: false };
    if (this.cooldown > 0) this.cooldown--;

    // Mid-jab: nothing to decide. Hold nothing so the next press is a fresh one.
    if (self.state === 'attack') {
      this.cooldown = p.attackCooldown;
      return want;
    }
    // Crouching before a jump: keep jump held for a full hop.
    if (self.state === 'jumpsquat') {
      want.jump = want.holdJump = true;
      return want;
    }

    // Off the stage: get back before anything else.
    if (!self.grounded && isOffstage(self, main)) return this.recover(self, main, want);

    if (!target) return want;
    const dx = target.x - self.x;
    const dy = target.y - self.y; // negative: the target is higher up
    const dir = Math.sign(dx);

    // In reach: jab toward the target.
    if (Math.abs(dx) <= p.attackReachX && Math.abs(dy) <= p.attackReachY && this.cooldown === 0) {
      want.attack = true;
      want.dirX = dir; // a grounded jab turns to face the held direction
      return want;
    }

    if (self.grounded) {
      const ground = stage.byId[self.groundId];
      // The target stands on a higher platform: get under it, then full hop.
      if (dy < -p.climbHeight && target.grounded) {
        const plat = stage.byId[target.groundId];
        const under = self.x > plat.left && self.x < plat.right;
        if (under) want.jump = true;
        else want.dirX = Math.sign(clamp(self.x, plat.left + 20, plat.right - 20) - self.x);
        return want;
      }
      // The target is below us: drop through a pass-through platform, or walk off a side one.
      if (dy > p.dropHeight && ground.oneWay) {
        want.down = true;
        return want;
      }
      // Same level: walk toward the target, but never off the main platform.
      if (Math.abs(dx) > p.closeEnough) want.dirX = dir;
      if (ground === main) want.dirX = keepOnGround(self.x, want.dirX, main, p.edgeMargin);
      return want;
    }

    // Airborne over the stage: drift toward the target, and double jump if it's well above us
    // and we're already coming down.
    if (Math.abs(dx) > p.closeEnough) want.dirX = dir;
    if (dy < -p.climbHeight && self.vy > 0 && self.airJumpsLeft > 0) want.jump = true;
    return want;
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
      downPressed: false,
      jumpPressed: false,
      attackPressed: false,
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
