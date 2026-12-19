// Projectiles: things a move throws (see `spawn` on moves and PROJECTILES in config.js). Each one
// flies, falls, bounces off the stage and hits fighters through combat.resolveHits.
// Pure: no DOM, timers or randomness. Plain fields only, so JSON.stringify(game) still works.
import { PROJECTILES } from './config.js';

export class Projectile {
  /**
   * `kind` is a key of PROJECTILES (or pass `def`, a kind object). `owner` is the throwing
   * fighter's id: it is never hit by its own projectile. `facing` is the thrower's facing.
   */
  constructor({ id, kind, owner, x, y, vx = 0, vy = 0, facing = 1, def = PROJECTILES[kind] }) {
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
    this.life = def.lifetime; // frames left
    this.bounces = def.bounces ?? 0; // bounces left
    this.restitution = def.restitution ?? 0.6;
    this.bounceKeep = def.bounceKeep ?? 1;
    this.pierce = !!def.pierce;
    // Hit data, read by combat.js like a hitbox entry.
    this.damage = def.damage ?? 0;
    this.baseKnockback = def.baseKnockback ?? 0;
    this.knockbackGrowth = def.knockbackGrowth ?? 0;
    this.angle = def.angle ?? 45;
    this.launchDir = def.launchDir ?? 'velocity';
    this.hitstunMul = def.hitstunMul ?? 1;
    this.group = 0;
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
   * A bounce emits 'projbounce'.
   */
  step(stage, events) {
    this.prevX = this.x;
    this.prevY = this.y;
    this.age++;
    if (--this.life <= 0) return this.fizzle(events);
    this.vy = Math.min(this.vy + this.gravity, this.maxFall);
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
