// Rule-based CPU opponent. It drives a fighter through the same InputFrame that the keyboard
// and touch controls produce, so the fighter can't tell a CPU from a person:
//   { dirX, dirY, up, down, jump, attack, special, shield, upPressed, downPressed, jumpPressed, ... }
// Pure: no DOM, timers or Math.random. Its few coin flips come from a seeded generator, so the
// same game state and seed always give the same frames.
import { CPU, MECHANICS } from './config.js';
import { attackSlot, specialSlot } from './fighter.js';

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
  }

  think(self, target, stage) {
    this.tick++;
    const want = this.decide(self, this.perceive(target), stage);
    return this.press(want);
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
    });
    if (this.seen.length > this.p.reactionFrames + 1) this.seen.shift();
    return this.seen[0];
  }

  /** Pick which buttons to hold this step. Returns { dirX, dirY, jump, holdJump, down, attack }. */
  decide(self, target, stage) {
    const p = this.p;
    const main = mainGround(stage);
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
      if (this.tick % p.thinkEvery === 0) this.flailing = this.random() < this.mech.cpuFlailChance;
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

    // Off the stage: get back before anything else.
    if (!self.grounded && isOffstage(self, main)) return this.recover(self, main, stage, want);

    if (!target) return want;
    const dx = target.x - self.x;
    const dy = target.y - self.y; // negative: the target is higher up
    const dir = Math.sign(dx);

    // Helpless after a recovery move: just drift back.
    if (self.state === 'helpless') {
      want.dirX = Math.sign(-self.x);
      return want;
    }

    // A shielding target in grab reach gets grabbed; a standing one sometimes.
    if (this.wantsGrab(self, target, dir)) {
      want.shield = true;
      want.attack = true;
      return want;
    }

    // In reach: attack toward the target with a move that reaches it. Not in the air past the
    // edge with no double jump left: an aerial there carries it down to its doom.
    const risky = !self.grounded && self.airJumpsLeft === 0 && (self.x < main.left || self.x > main.right);
    const pick = this.cooldown === 0 && !risky ? this.chooseAttack(self, target, dir, main) : null;
    if (pick) {
      want.attack = true;
      want.dirX = pick.dirX;
      want.dirY = pick.dirY;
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
  chooseAttack(self, target, dir, main = null) {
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
    const reach = options.filter((o) => {
      const move = moveOf(o);
      const facing = self.grounded && o.dirX !== 0 && o.dirY === 0 ? o.dirX : self.facing;
      return move && this.inReach(self, move, facing, target);
    });
    if (!reach.length) return null;
    // A heavy with armored strongs swings them as soon as they reach (they plough through the
    // target's light hits), on a coin flip of its own stream so other choices stay as they were.
    const armored = self.grounded ? reach.filter((o) => moveOf(o).armor) : [];
    if (armored.length && this.random('specialRngState') < this.p.armorChance) {
      return armored[Math.floor(this.random('specialRngState') * armored.length)];
    }
    // On the ground, wait until the quick first option (the jab, or the side move that turns
    // around) reaches, so it doesn't swing slow strongs from their longer range.
    if (self.grounded && reach[0] !== options[0]) return null;
    // Usually the first (the jab, or the side move that turns to face the target); sometimes
    // another move that reaches.
    if (reach.length > 1 && this.random() < this.p.moveMixChance) return reach[1 + Math.floor(this.random() * (reach.length - 1))];
    return reach[0];
  }

  /**
   * A special to use now (the direction to hold with the special press), or null. Decided only on
   * think steps, from the special stream (seeded), after no attack reached:
   * - a projectile special (nspecial or sspecial with `spawn`) at a target roughly level and
   *   between projectileMin and projectileMax away, facing it (`projectileChance`), then not again
   *   for projectileCooldown steps;
   * - an armored special whose hitboxes reach (Kettle's steam burst; `armorChance`);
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
      return id ? self.moves[id] : null;
    };
    const ns = moveFor('nspecial');
    const ss = moveFor('sspecial');
    // Projectiles from range.
    if (level && dx >= p.projectileMin && dx <= p.projectileMax) {
      const shots = [];
      if (ns?.spawn && self.facing === dir) shots.push({ dirX: 0, dirY: 0 });
      if (ss?.spawn) shots.push({ dirX: dir, dirY: 0 });
      if (shots.length && r() < p.projectileChance) {
        this.specialCooldown = p.projectileCooldown;
        return shots[Math.floor(r() * shots.length)];
      }
    }
    if (!self.grounded) return null;
    // An armored burst that reaches (it would otherwise only come out by chance).
    if (ns?.armor && !ns.spawn && self.facing === dir && this.inReach(self, ns, dir, target) && r() < p.armorChance) {
      this.specialCooldown = p.projectileCooldown;
      return { dirX: 0, dirY: 0 };
    }
    // A dash to close the distance, if it won't carry it off the stage.
    if (ss && !ss.spawn && ss.motion && level && target.grounded && dx >= p.dashMin && dx <= p.dashMax) {
      const room = main ? (dir > 0 ? main.right - self.x : self.x - main.left) : Infinity;
      if (room > p.dashMax + p.edgeMargin * 2 && r() < p.dashChance) {
        this.specialCooldown = p.projectileCooldown;
        return { dirX: dir, dirY: 0 };
      }
    }
    // A rare slam on a close target, well inside the stage.
    const ds = moveFor('dspecial');
    const inside = !main || (self.x > main.left + p.edgeMargin * 4 && self.x < main.right - p.edgeMargin * 4);
    if (ds && inside && level && dx <= p.slamRange && r() < p.slamChance) {
      this.specialCooldown = p.projectileCooldown;
      return { dirX: 0, dirY: 1 };
    }
    return null;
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
    const ledge = stage.ledges?.find((l) => l.side === side) ?? { x: side < 0 ? main.left : main.right, y: main.top, side };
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
   * juggle. Otherwise the forward throw.
   */
  chooseThrow(self, target, want) {
    if (this.pummels < this.p.grabPummels) {
      this.pummels++;
      want.attack = true;
      return want;
    }
    const percent = target?.percent ?? 0;
    const edge = Math.sign(self.x) || self.facing; // the nearer edge's side
    if (percent >= this.p.bthrowPercent) want.dirX = edge;
    else if (percent < this.p.uthrowPercent) want.dirY = -1;
    else want.dirX = self.facing;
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
      special: want.special && !h.special,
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
    frame.attackPressed = frame.attack;
    frame.specialPressed = frame.special;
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
