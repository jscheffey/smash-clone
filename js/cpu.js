// Rule-based CPU opponent. It drives a fighter through the same InputFrame that the keyboard
// and touch controls produce, so the fighter can't tell a CPU from a person:
//   { dirX, dirY, up, down, jump, attack, special, shield, upPressed, downPressed, jumpPressed, ... }
// Pure: no DOM, timers or Math.random. Its few coin flips come from a seeded generator, so the
// same game state and seed always give the same frames.
import { CPU, MECHANICS } from './config.js';
import { attackSlot } from './fighter.js';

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
    this.held = { jump: false, down: false, up: false, attack: false }; // buttons held on the previous step
    this.cooldown = 0; // steps until the next attack press is allowed
    this.seen = []; // recent target snapshots, oldest first, for the reaction delay
    this.rngState = this.seed >>> 0 || 1;
    this.tick = 0;
    this.hesitate = 0; // steps left of holding back
    this.hopIn = false; // committed to a short hop toward the target
    this.flailing = false; // in hitstun: flailing toward the stage centre (decided by coin flips)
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

  /** Pick which buttons to hold this step. Returns { dirX, dirY, jump, holdJump, down, attack }. */
  decide(self, target, stage) {
    const p = this.p;
    const main = mainGround(stage);
    const want = { dirX: 0, dirY: 0, jump: false, holdJump: false, down: false, attack: false };
    if (this.cooldown > 0) this.cooldown--;
    if (this.hesitate > 0) this.hesitate--;

    // Launched or attacking: no control anyway. Hold no buttons so the next press is a fresh one.
    // Launched, it may flail toward the stage centre (and up, when below the stage top).
    if (self.state === 'hitstun') {
      this.hopIn = false;
      if (this.tick % p.thinkEvery === 0) this.flailing = this.random() < this.mech.cpuFlailChance;
      if (this.flailing && !self.grounded) {
        want.dirX = Math.sign(-self.x);
        if (self.y > main.top) want.dirY = -1;
      }
      return want;
    }
    if (self.state === 'attack' || self.state === 'landing') {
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

    // Helpless after a recovery move: just drift back.
    if (self.state === 'helpless') {
      want.dirX = Math.sign(-self.x);
      return want;
    }

    // In reach: attack toward the target with a move that reaches it.
    const pick = this.cooldown === 0 ? this.chooseAttack(self, target, dir) : null;
    if (pick) {
      want.attack = true;
      want.dirX = pick.dirX;
      want.dirY = pick.dirY;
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

  /**
   * An attack (direction to hold with the attack press) whose move would reach the target if
   * pressed now, or null. On the ground: jab (if already facing it), side, up or down strong; in
   * the air: the aerial for each direction. Several in reach: the first, or with chance
   * `moveMixChance` another one.
   */
  chooseAttack(self, target, dir) {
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
          { dirX: 0, dirY: 1 },
        ];
    const reach = options.filter((o) => {
      const slot = attackSlot(self.grounded, self.facing, o.dirX, o.dirY);
      const id = self.moveIdFor(slot);
      const facing = self.grounded && o.dirX !== 0 && o.dirY === 0 ? o.dirX : self.facing;
      return id && this.inReach(self, self.moves[id], facing, target);
    });
    if (!reach.length) return null;
    // On the ground, wait until the quick first option (the jab, or the side move that turns
    // around) reaches, so it doesn't swing slow strongs from their longer range.
    if (self.grounded && reach[0] !== options[0]) return null;
    // Usually the first (the jab, or the side move that turns to face the target); sometimes
    // another move that reaches.
    if (reach.length > 1 && this.random() < this.p.moveMixChance) return reach[1 + Math.floor(this.random() * (reach.length - 1))];
    return reach[0];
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
    const dirY = want.dirY ?? 0;
    const down = dirY > 0 || (want.down && !h.down);
    const frame = {
      dirX: want.dirX,
      dirY: dirY !== 0 ? dirY : down ? 1 : 0,
      up: dirY < 0,
      down,
      jump: want.jump && (!h.jump || want.holdJump),
      attack: want.attack && !h.attack,
      special: false,
      shield: false,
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
    frame.attackPressed = frame.attack;
    h.jump = frame.jump;
    h.down = frame.down;
    h.up = frame.up;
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
