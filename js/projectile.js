// Projectiles: things a move throws (see `spawn` on moves and PROJECTILES in config.js). Each one
// flies, falls, bounces off the stage and hits fighters through combat.resolveHits.
// Pure: no DOM, timers or randomness. Plain fields only, so JSON.stringify(game) still works.
import { PROJECTILES } from './config.js';
import { surfaceTop } from './stage.js';

export class Projectile {
  /**
   * `kind` is a key of PROJECTILES (or pass `def`, a kind object). `owner` is the throwing
   * fighter's id: it is never hit by its own projectile (but for one that `hitsOwner`). `facing` is the thrower's facing.
   */
  constructor({ id, kind, owner, move = null, stale = 1, x, y, vx = 0, vy = 0, facing = 1, mul = 1, def = PROJECTILES[kind] }) {
    if (!def) throw new RangeError(`unknown projectile ${kind}`);
    this.id = id; // unique in a game: 'proj0', 'proj1', ...
    this.kind = kind;
    this.owner = owner;
    this.facing = facing;
    this.x = this.prevX = x; // centre
    this.y = this.prevY = y;
    this.vx = vx;
    this.vy = vy;
    this.w = def.w;
    this.h = def.h;
    this.gravity = def.gravity ?? 0;
    this.maxFall = def.maxFall ?? Infinity;
    this.lifetime = def.lifetime;
    this.life = def.lifetime; // frames left
    this.maxBounces = def.bounces ?? 0;
    this.bounces = this.maxBounces; // bounces left
    this.restitution = def.restitution ?? 0.6;
    this.bounceKeep = def.bounceKeep ?? 1;
    this.pierce = !!def.pierce;
    this.solid = def.solid ?? true; // false: passes through the stage
    this.drag = def.drag ?? 1;
    // Boomerang: after `returnAfter` frames it homes back to its owner, who catches it.
    this.returnAfter = def.returnAfter ?? null;
    this.returnAccel = def.returnAccel ?? 0;
    this.returnMaxSpeed = def.returnMaxSpeed ?? Infinity;
    this.returning = false;
    // Hit data, read by combat.js like a hitbox entry.
    this.damage = def.damage ?? 0;
    this.baseKnockback = def.baseKnockback ?? 0;
    this.knockbackGrowth = def.knockbackGrowth ?? 0;
    this.angle = def.angle ?? 45;
    this.launchDir = def.launchDir ?? 'velocity';
    this.hitstunMul = def.hitstunMul ?? 1;
    this.group = 0;
    this.tough = !!def.tough; // survives clanks and shields
    this.harmless = !!def.harmless;
    this.fixed = !!def.fixed; // can't be batted
    this.hitsOwner = !!def.hitsOwner;
    this.super = !!def.super; // breaks shields
    this.heavy = !!def.heavy; // only a super can bat it
    this.wrecks = !!def.wrecks; // breaks whatever is in its way on a breakable stage (supers.js wreckers)
    this.crawls = !!def.crawls; // runs along the floor
    this.slowed = 0; // steps spent in someone else's slow time, and frames before another wormhole
    this.warpLock = 0;
    this.mul = mul; // damage and launch × this (a charged throw)
    this.move = move; // the owner's move that fired it: its stale-queue entry when it lands
    this.stale = stale; // the stale-move multiplier when it was fired (damage and launch × this)
    this.staleLanded = false; // it has joined its owner's stale queue
    this.hitIds = []; // fighters it has hit (pierce)
    this.age = 0;
    this.dead = false; // set when it hits, is blocked, clanks, runs out or leaves; Game removes it
  }

  hitboxRect() {
    return { left: this.x - this.w / 2, right: this.x + this.w / 2, top: this.y - this.h / 2, bottom: this.y + this.h / 2 };
  }

  /**
   * Advance one step: gravity, move X then Y against the stage's solids (all sides) and platform
   * tops. A touch with no bounces left, or running out of lifetime, kills it with a 'fizzle' event.
   * A bounce emits 'projbounce'. `fighters` (the game's) lets a boomerang find its owner.
   */
  step(stage, events, fighters = []) {
    this.prevX = this.x;
    this.prevY = this.y;
    if (this.slowed % 2 === 1) return; // slow time: every other step (spacetime.js)
    this.age++;
    if (this.warpLock > 0) this.warpLock--;
    if (--this.life <= 0) return this.fizzle(events);
    if (this.drag !== 1) {
      this.vx *= this.drag;
      this.vy *= this.drag;
    }
    if (this.returnAfter !== null && this.age >= this.returnAfter) {
      const owner = fighters.find((f) => f.id === this.owner && !f.out);
      if (!owner) return this.fizzle(events);
      this.returning = true;
      this.homeTo(owner);
    }
    this.vy = Math.min(this.vy + this.gravity, this.maxFall);
    if (this.crawls && !this.floorAhead(stage)) return this.fizzle(events);
    if (!this.solid) {
      this.x += this.vx;
      this.y += this.vy;
      return;
    }
    const hw = this.w / 2;
    const hh = this.h / 2;

    const x0 = this.x;
    this.x += this.vx;
    for (const s of stage.solids) {
      if (!this.overlapsSurface(s)) continue;
      this.x = x0 < (s.left + s.right) / 2 ? s.left - hw : s.right + hw;
      if (!this.bounce(true, events)) return;
    }

    const y0 = this.y;
    this.y += this.vy;
    for (const s of stage.solids) {
      if (!this.overlapsSurface(s)) continue;
      if (this.vy >= 0 && y0 + hh <= s.top) this.y = s.top - hh;
      else if (this.vy < 0 && y0 - hh >= s.bottom) this.y = s.bottom + hh;
      else continue;
      if (!this.bounce(false, events)) return;
    }
    if (this.vy > 0) {
      for (const s of stage.platforms) {
        const crossed = y0 + hh <= s.top && this.y + hh >= s.top;
        if (crossed && this.x + hw > s.left && this.x - hw < s.right) {
          this.y = s.top - hh;
          if (!this.bounce(false, events)) return;
        }
      }
    }
  }

  /** Is there still floor under it, one step on? (A wave stops where the floor does.) */
  floorAhead(stage) {
    const x = this.x + this.vx;
    const bottom = this.y + this.h / 2;
    const under = (s) => x > s.left && x < s.right && Math.abs(surfaceTop(s, x) - bottom) < 2;
    return stage.solids.some(under) || stage.platforms.some(under);
  }

  /**
   * Boomerang return: accelerate toward the owner's body centre, capped at returnMaxSpeed. Only
   * + − × ÷ and sqrt (correctly rounded everywhere), so it stays deterministic across engines.
   */
  homeTo(owner) {
    const box = owner.hurtboxRect();
    const dx = owner.x - this.x;
    const dy = (box.top + box.bottom) / 2 - this.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > 1e-9) {
      this.vx += (dx / d) * this.returnAccel;
      this.vy += (dy / d) * this.returnAccel;
    }
    const speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
    if (speed > this.returnMaxSpeed) {
      const k = this.returnMaxSpeed / speed;
      this.vx *= k;
      this.vy *= k;
    }
  }

  /**
   * A returning boomerang that touches its owner's hurtbox is caught ('catch' event) and gone.
   * Game calls this after the fighters and projectiles have moved.
   */
  checkCatch(fighters, events) {
    if (!this.returning || this.dead) return false;
    const owner = fighters.find((f) => f.id === this.owner && !f.out);
    if (!owner) return false;
    const a = this.hitboxRect();
    const b = owner.hurtboxRect();
    if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) {
      this.dead = true;
      events.push({ type: 'catch', id: this.id, kind: this.kind, owner: this.owner, x: this.x, y: this.y });
      return true;
    }
    return false;
  }

  overlapsSurface(s) {
    const hw = this.w / 2;
    const hh = this.h / 2;
    return this.x - hw < s.right && this.x + hw > s.left && this.y - hh < s.bottom && this.y + hh > s.top;
  }

  /** Bounce off a side (`sideways`) or a top/bottom. Returns false if it fizzled instead. */
  bounce(sideways, events) {
    if (this.bounces <= 0) {
      this.fizzle(events);
      return false;
    }
    this.bounces--;
    if (sideways) {
      this.vx = -this.vx * this.restitution;
      this.vy *= this.bounceKeep;
    } else {
      this.vy = -this.vy * this.restitution;
      this.vx *= this.bounceKeep;
    }
    events.push({ type: 'projbounce', id: this.id, kind: this.kind, x: this.x, y: this.y });
    return true;
  }

  fizzle(events) {
    this.dead = true;
    events.push({ type: 'fizzle', id: this.id, kind: this.kind, x: this.x, y: this.y });
  }
}
