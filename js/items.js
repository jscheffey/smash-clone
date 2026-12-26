// Items: silly things that drop into a match (ITEM_KINDS and ITEM_RATES in config.js hold the
// numbers). Game owns an ItemManager when the match has items on and steps it once per step,
// after the fighters and projectiles move and before attacks are resolved.
// Pure: no DOM, timers or Math.random. Where and what drops comes from a seeded generator, so a
// seed and the same inputs always give the same items.
import { angleVector, hitpauseFrames, hitstunFrames, launchSpeed, snapSteps } from './combat.js';
import { ITEM_KINDS, ITEM_RATES } from './config.js';
import { surfaceTop } from './stage.js';

const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const round6 = (v) => Math.round(v * 1e6) / 1e6;

/** One item in the world. (x, y) is its centre. */
export class Item {
  constructor({ id, kind, x, y, vx = 0, vy = 0, state = 'drop' }) {
    const def = ITEM_KINDS[kind];
    if (!def) throw new RangeError(`unknown item ${kind}`);
    this.id = id;
    this.kind = kind;
    this.def = def;
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.vx = vx;
    this.vy = vy;
    this.w = def.w;
    this.h = def.h;
    this.age = 0;
    // 'drop' (falling or sliding about), 'rest' (sitting on a surface), 'warn' (anvil: shadow
    // only), 'fall' (anvil dropping), 'landed' (anvil sitting after a drop), 'flying' (bomb whacked).
    this.state = state;
    this.groundId = null;
    this.fuse = def.fuse ?? 0; // bomb: frames until it blows (burns once it has landed or been whacked)
    this.lit = false;
    this.owner = null; // bomb: who whacked it last
    this.hitIds = []; // anvil: who it has already flattened
    this.dead = false;
  }

  rect() {
    return { left: this.x - this.w / 2, right: this.x + this.w / 2, top: this.y - this.h / 2, bottom: this.y + this.h / 2 };
  }
}

/** Deterministic number in [0, 1) (mulberry32) from a state object's `s`. */
function rand(st) {
  let t = (st.s = (st.s + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export class ItemManager {
  /**
   * `rate` is a key of ITEM_RATES ('some', 'lots') or a { every, max, first } object; `kinds`
   * limits which kinds drop (default: all, by their `weight`).
   */
  constructor({ rate = 'some', kinds = Object.keys(ITEM_KINDS), seed = 1 } = {}) {
    this.rate = typeof rate === 'string' ? ITEM_RATES[rate] : rate;
    this.kinds = kinds.filter((k) => ITEM_KINDS[k]);
    this.rng = { s: (Math.imul(seed, 0x2545f491) ^ 0x9e3779b9) >>> 0 || 1 };
    this.list = [];
    this.count = 0; // ids are item0, item1, ...
    this.timer = this.rate?.first ?? 0;
  }

  /** Put an item in the world by hand (tests, tools). */
  add(kind, x, y, extra = {}) {
    const item = new Item({ id: `item${this.count++}`, kind, x, y, ...extra });
    this.list.push(item);
    return item;
  }

  /** Maybe drop a new item: the kind by weight, somewhere over the main platform (seeded). */
  spawn(game, events) {
    if (!this.rate || !this.kinds.length) return;
    if (--this.timer > 0) return;
    this.timer = this.rate.every;
    if (this.list.filter((i) => !i.dead).length >= this.rate.max) return;
    const total = this.kinds.reduce((a, k) => a + (ITEM_KINDS[k].weight ?? 1), 0);
    let r = rand(this.rng) * total;
    let kind = this.kinds[0];
    for (const k of this.kinds) {
      r -= ITEM_KINDS[k].weight ?? 1;
      if (r < 0) {
        kind = k;
        break;
      }
    }
    const main = game.stage.solids[0];
    const span = main.right - main.left - 80;
    let x = round6(main.left + 40 + rand(this.rng) * span);
    if (kind === 'anvil') {
      // Aimed (roughly) at someone: comedy needs a victim.
      const live = game.fighters.filter((f) => !f.out);
      if (live.length) x = round6(live[Math.floor(rand(this.rng) * live.length)].x + (rand(this.rng) - 0.5) * 80);
      const item = this.add('anvil', x, main.top - 520, { state: 'warn' });
      events.push({ type: 'itemwarn', id: item.id, kind, x, y: main.top });
      return;
    }
    const item = this.add(kind, x, game.stage.camera.top - 40);
    events.push({ type: 'itemdrop', id: item.id, kind, x, y: item.y });
  }

  /** One step: spawn, move, then every interaction with fighters. */
  step(game, events) {
    if (game.phase === 'play') this.spawn(game, events);
    const live = game.fighters.filter((f) => !f.out);
    for (const item of this.list) {
      if (item.dead) continue;
      item.prevX = item.x;
      item.prevY = item.y;
      item.age++;
      this[item.kind](item, game, live, events);
      const bz = game.blastZone;
      if (item.x < bz.left || item.x > bz.right || item.y > bz.bottom) item.dead = true;
      const life = item.def.lifetime;
      if (!item.dead && life && item.age > life && item.state !== 'flying') {
        item.dead = true;
        events.push({ type: 'itemgone', id: item.id, kind: item.kind, x: item.x, y: item.y });
      }
    }
    this.list = this.list.filter((i) => !i.dead);
  }

  /** Gravity and landing on platform tops (items pass through walls; off the edge they fall away). */
  fall(item, stage, { bounce = 0 } = {}) {
    const d = item.def;
    const bottom = item.y + item.h / 2;
    if (item.groundId) {
      const s = stage.byId[item.groundId];
      if (item.x < s.left || item.x > s.right) item.groundId = null; // slid off
      else if (s.slope) item.y = surfaceTop(s, item.x) - item.h / 2; // riding the seesaw
    }
    if (!item.groundId) {
      item.vy = Math.min(item.vy + d.gravity, d.maxFall);
      item.y += item.vy;
    }
    item.x += item.vx;
    if (item.groundId) return false;
    if (item.vy < 0) return false;
    for (const s of [...stage.solids, ...stage.platforms]) {
      if (item.x < s.left || item.x > s.right) continue;
      const top = surfaceTop(s, item.x);
      if (bottom <= top + 0.001 && item.y + item.h / 2 >= top) {
        item.y = top - item.h / 2;
        if (bounce && item.vy > 4) {
          item.vy = -item.vy * bounce;
          return true;
        }
        item.vy = 0;
        item.groundId = s.id;
        return true;
      }
    }
    return false;
  }

  /** The first fighter attack (active hitbox) touching the item (grown a little): { attacker, data } or null. */
  struckBy(item, live) {
    // A little generous upward: items sit low, and a standing jab should still connect.
    const b = item.rect();
    const r = { left: b.left - 6, right: b.right + 6, top: b.top - 18, bottom: b.bottom };
    for (const f of live) {
      if (f.frozen) continue;
      for (const { rect, data } of f.activeHitboxes()) if (overlaps(rect, r)) return { attacker: f, data };
    }
    return null;
  }

  // ---- Kinds -----------------------------------------------------------------

  bomb(item, game, live, events) {
    const d = item.def;
    if (item.state === 'flying') {
      const before = item.y + item.h / 2;
      item.vy = Math.min(item.vy + d.gravity, d.maxFall);
      item.x += item.vx;
      item.y += item.vy;
      // Touching anyone but the whacker (who gets a moment to get clear), or the floor, sets it off.
      const r = item.rect();
      const hit = live.some((f) => (f.id !== item.owner || item.age > 30) && !f.intangible && overlaps(r, f.hurtboxRect()));
      const landed = item.vy > 0 && landingSurface(game.stage, item.x, before, r.bottom);
      if (hit || landed || --item.fuse <= 0) this.explode(item, game, live, events);
      return;
    }
    const landed = this.fall(item, game.stage, { bounce: 0.35 });
    if (landed && !item.lit) {
      item.lit = true;
      events.push({ type: 'itemland', id: item.id, kind: 'bomb', x: item.x, y: item.y });
    }
    if (item.groundId) item.vx *= 0.85;
    const struck = this.struckBy(item, live);
    if (struck) {
      const { attacker, data } = struck;
      const dir = data.launchDir === 'back' ? -attacker.facing : data.launchDir === 'away' ? Math.sign(item.x - attacker.x) || attacker.facing : attacker.facing;
      const [ux, uy] = angleVector(Math.max(25, data.angle ?? 45));
      item.vx = round6(dir * d.whackSpeed * ux);
      item.vy = round6(-d.whackSpeed * uy);
      item.state = 'flying';
      item.groundId = null;
      item.owner = attacker.id;
      item.age = 0;
      item.lit = true;
      item.fuse = Math.min(item.fuse, d.whackedFuse);
      events.push({ type: 'itemwhack', id: item.id, kind: 'bomb', by: attacker.id, x: item.x, y: item.y });
      return;
    }
    if (item.lit && --item.fuse <= 0) this.explode(item, game, live, events);
  }

  explode(item, game, live, events) {
    const d = item.def;
    item.dead = true;
    events.push({ type: 'boom', id: item.id, kind: 'bomb', x: item.x, y: item.y, radius: d.radius, by: item.owner });
    for (const f of live) {
      if (f.intangible || f.invincible > 0) continue;
      const h = f.hurtboxRect();
      const cx = Math.max(h.left, Math.min(item.x, h.right));
      const cy = Math.max(h.top, Math.min(item.y, h.bottom));
      if ((cx - item.x) * (cx - item.x) + (cy - item.y) * (cy - item.y) > d.radius * d.radius) continue;
      const dir = Math.sign((h.left + h.right) / 2 - item.x) || 1;
      itemHit(game, f, d, dir, { x: cx, y: cy, by: item.owner, item: 'bomb' }, events);
    }
  }

  soap(item, game, live, events) {
    const d = item.def;
    this.fall(item, game.stage);
    if (item.groundId) item.vx = Math.abs(item.vx) <= d.friction ? 0 : item.vx - Math.sign(item.vx) * d.friction;
    const r = item.rect();
    const struck = this.struckBy(item, live);
    if (struck && Math.abs(item.vx) < 2) {
      item.vx = (struck.attacker.facing || 1) * d.squirt;
      events.push({ type: 'itemwhack', id: item.id, kind: 'soap', by: struck.attacker.id, x: item.x, y: item.y });
    }
    for (const f of live) {
      if (!f.grounded || f.state === 'hitstun' || f.intangible || f.state === 'grabbed') continue;
      if (Math.abs(f.vx) < d.slipSpeed) continue;
      const feet = { left: f.x - 12, right: f.x + 12, top: f.y - 8, bottom: f.y + 2 };
      if (!overlaps(feet, r)) continue;
      const dir = Math.sign(f.vx);
      f.applyHit({ vx: dir * d.slipVx, vy: -d.slipVy, hitstun: d.slipStun, facing: dir });
      f.events.push({ type: 'slip', id: f.id, x: f.x, y: f.y, facing: dir });
      events.push({ type: 'slip', id: f.id, x: item.x, y: item.y, facing: dir, item: item.id });
      item.vx = -dir * d.squirt; // it squirts out the other way
      break;
    }
  }

  spring(item, game, live, events) {
    const d = item.def;
    this.fall(item, game.stage);
    if (!item.groundId) return;
    item.vx = 0;
    const r = item.rect();
    for (const f of live) {
      if (f.state === 'grabbed' || f.state === 'ledge' || f.state === 'ledgeclimb' || f.frozen) continue;
      // The feet came down through its top this step (walking across it on the floor doesn't count).
      if (f.y <= f.prevY || f.prevY > r.top + 6 || f.y < r.top) continue;
      if (f.x + 10 < r.left || f.x - 10 > r.right) continue;
      const launched = f.state === 'hitstun';
      f.groundId = null;
      f.y = r.top - 1;
      f.vy = -(launched ? d.stunLaunch : d.launch);
      f.fastFalling = false;
      if (!launched && f.state !== 'attack') {
        f.setState('air');
        f.airJumpsLeft = Math.max(f.airJumpsLeft, 1);
      }
      events.push({ type: 'spring', id: f.id, x: item.x, y: r.top, item: item.id, launched });
    }
  }

  anvil(item, game, live, events) {
    const d = item.def;
    if (item.state === 'warn') {
      if (item.age >= d.warn) {
        item.state = 'fall';
        item.vy = d.fallSpeed;
        events.push({ type: 'anvildrop', id: item.id, x: item.x, y: item.y });
      }
      return;
    }
    if (item.state === 'landed') {
      if (item.age > d.restFrames) {
        item.dead = true;
        events.push({ type: 'itemgone', id: item.id, kind: 'anvil', x: item.x, y: item.y });
      }
      return;
    }
    // Falling: straight down, flattening whoever is under it, until it hits a surface top.
    const before = item.y + item.h / 2;
    item.y += item.vy;
    const r = item.rect();
    for (const f of live) {
      if (item.hitIds.includes(f.id) || f.intangible || f.invincible > 0 || f.state === 'grabbed') continue;
      const h = f.hurtboxRect();
      if (!overlaps(r, h)) continue;
      item.hitIds.push(f.id);
      if (f.shielding) {
        f.applyShieldHit({ damage: d.shieldDamage, push: 0 });
        f.freeze(8);
        events.push({ type: 'shieldhit', id: f.id, x: item.x, y: h.top, item: 'anvil' });
        continue;
      }
      const dir = Math.sign(f.x - item.x) || 1;
      itemHit(game, f, d, dir, { x: f.x, y: h.top, by: null, item: 'anvil' }, events);
    }
    for (const s of [...game.stage.solids, ...game.stage.platforms]) {
      if (s.oneWay || item.x < s.left || item.x > s.right) continue;
      if (before <= s.top && item.y + item.h / 2 >= s.top) {
        item.y = s.top - item.h / 2;
        item.state = 'landed';
        item.age = 0;
        events.push({ type: 'clang', id: item.id, x: item.x, y: s.top, strength: 14 });
        return;
      }
    }
  }

  glove(item, game, live, events) {
    const d = item.def;
    this.fall(item, game.stage);
    if (item.groundId) item.vx = 0;
    const r = item.rect();
    for (const f of live) {
      if (f.state === 'hitstun' || f.state === 'grabbed' || !overlaps(r, f.hurtboxRect())) continue;
      f.powerFrames = d.frames;
      f.powerMul = d.mul;
      item.dead = true;
      events.push({ type: 'powerup', id: f.id, x: item.x, y: item.y, item: 'glove', frames: d.frames });
      return;
    }
  }
}

/** The surface whose top a falling bottom edge crossed this step (from `before` to `after`), or null. */
function landingSurface(stage, x, before, after) {
  for (const s of [...stage.solids, ...stage.platforms]) {
    if (x >= s.left && x <= s.right && before <= surfaceTop(s, x) + 0.001 && after >= surfaceTop(s, x)) return s;
  }
  return null;
}

/**
 * An item's hit on fighter `f`: the hit pipeline's damage, launch (with weight and this step's
 * combat rules, overtime included), hitstun and hit-pause, launched `dir` (-1/1) at data.angle.
 * Shields block it. It doesn't join a rally (nobody's combo). A `hit` event with `item`.
 */
export function itemHit(game, f, data, dir, { x, y, by = null, item }, events) {
  const c = game.hitCombat();
  if (f.shielding) {
    f.applyShieldHit({ damage: data.damage * c.shieldDamage, push: dir * (c.shieldPushBase + data.damage * c.shieldPushPerDamage) });
    f.freeze(Math.floor(c.hitpauseBase + data.damage * c.shieldPausePerDamage));
    events.push({ type: 'shieldhit', id: f.id, x, y, item });
    return;
  }
  f.percent += data.damage;
  const speed = launchSpeed(data, f.percent, { weight: f.p.weight ?? c.weightRef, c });
  const [ux, uy] = angleVector(data.angle);
  f.applyHit({ vx: dir * speed * ux, vy: -speed * uy, hitstun: hitstunFrames(speed, c), facing: -dir, snap: snapSteps(speed, c) });
  const pause = hitpauseFrames(speed, c, data.damage);
  f.freeze(pause);
  events.push({ type: 'hit', id: f.id, by, item, x, y, damage: data.damage, strength: speed, pause, dir, angle: data.angle, rally: f.rally, rallyMul: 1, momentum: 0 });
}
