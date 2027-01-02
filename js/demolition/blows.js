// How a landed blow shows, by how heavy it was (heft, ../impact.js): the camera is knocked along with it and springs back,
// whoever took it shudders the way they are about to go, and flies off trailing smoke, whoever landed it with their hips is
// right up against them till then; and how often the picture may flash.
// Pure, and cosmetic: reads the fighters and their events, and nothing reads it back.
import { NO_INPUT } from '../input.js';
import { copyFighter } from '../snapshot.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const GIVE = {
  tap: 0.002, // how far the camera goes along with the lightest blow, in widths of the picture...
  heaviest: 0.024, // ...and with the heaviest
  floor: 0.014, // ...and down with a body that comes down as hard as they do
  others: 0.5, // the share of that for a blow between two who are both played by somebody else
  stiff: 0.16, // the spring that brings it back: there in 3 steps, home in 9
  damp: 0.44,
};

/** How far the camera is off its shot just now (wu, up is +y). */
export class Give {
  constructor() {
    this.reset();
  }

  reset() {
    this.x = this.y = this.vx = this.vy = this.wasX = this.wasY = 0;
  }

  /** Knocked `by` wu along (dx, dy), a unit vector. Two blows at once knock it as far as the harder of them. */
  knock(dx, dy, by) {
    const going = Math.max(0, this.vx * dx + this.vy * dy);
    const more = Math.max(0, by * 1.27 - going); // (1.27: what it takes to get that far against the spring)
    this.vx += dx * more;
    this.vy += dy * more;
  }

  step() {
    this.wasX = this.x;
    this.wasY = this.y;
    this.vx -= GIVE.stiff * this.x + GIVE.damp * this.vx;
    this.vy -= GIVE.stiff * this.y + GIVE.damp * this.vy;
    this.x += this.vx;
    this.y += this.vy;
  }

  /** `alpha` of the way through the last step. */
  at(alpha) {
    return [this.wasX + (this.x - this.wasX) * alpha, this.wasY + (this.y - this.wasY) * alpha];
  }
}

export const ZOOM = {
  hold: 6, // steps it stays right in, before it eases out for the rest of its life
  aside: 1.6, // how far it goes to the side of the shot for how far it goes in
  stiff: 0.2, // the spring that takes the picture there: most of the way in 6 steps, and never past it
  damp: 0.9,
};

/** The camera closing in on something for a moment: how far off its shot it is, [right, down, in], in wu and a share of the width. */
export class Zoom {
  constructor() {
    this.reset();
  }

  reset() {
    this.on = null; // { x, y, amount, life, age }
    this.now = [0, 0, 0];
    this.was = [0, 0, 0];
    this.speed = [0, 0, 0];
  }

  /** In on (x, y) by `amount` of the width, for `life` steps; not while it is on something that matters more. */
  start(x, y, amount, life) {
    if (this.on && this.on.amount > amount && this.on.age < this.on.life / 2) return;
    this.on = { x, y, amount, life, age: 0 };
  }

  /** `shot`: the one it is off from, { x, y }. From one thing to the next it goes without a jump. */
  step(shot) {
    let to = [0, 0, 0];
    if (this.on) {
      const { x, y, amount, life, age } = this.on;
      const out = Math.max(0, Math.min(1, (age - ZOOM.hold) / (life - ZOOM.hold)));
      const k = amount * (1 - out * out * (3 - 2 * out));
      to = [(x - shot.x) * k * ZOOM.aside, (y - shot.y) * k * ZOOM.aside, k];
      if (++this.on.age >= life) this.on = null;
    }
    this.was = [...this.now];
    this.now = this.now.map((v, i) => {
      this.speed[i] += ZOOM.stiff * (to[i] - v) - ZOOM.damp * this.speed[i];
      return v + this.speed[i];
    });
  }

  /** `alpha` of the way through the last step. */
  at(alpha) {
    return this.now.map((v, i) => this.was[i] + (v - this.was[i]) * alpha);
  }
}

export const GLARES = {
  within: 60, // steps in which one flash of the whole picture takes from the next...
  fade: 0.6, // ...leaving this much of it, and of the one after that as much again
  apart: 3, // closer together than this they are one flash
};

/**
 * How much the whole picture may flash. A super can knock three people out within half a second, and one
 * flash after another is a strobe: no more than three a second are held to be safe for everybody's eyes.
 */
export class Glares {
  constructor() {
    this.seen = []; // the steps they came on
  }

  /** What to show of a flash of `amount` on step `clock`, with `more` others in the last second that aren't counted here. */
  of(amount, clock, more = 0) {
    this.seen = this.seen.filter((at) => clock - at < GLARES.within);
    if (!this.seen.length || clock - this.seen.at(-1) >= GLARES.apart) this.seen.push(clock);
    return amount * Math.pow(GLARES.fade, this.seen.length - 1 + more);
  }
}

export const PRESS = {
  // How far from where they are they are drawn at the very most (wu): in the air, and with their feet on the ground, where
  // they lunge into it (fighters.js). A bigger fighter goes further.
  air: { across: 32, up: 32, down: 32 },
  ground: { across: 38, up: 8, down: 0 },
  sink: 2, // how far into them it goes
  left: 20, // with more air than this left between them even so, it is not worth it
  near: 6, // ...and with more than this it didn't touch them: something of its own did (a shock through the floor)
  back: 0.8, // the share of it that is left after each step once the freeze is over
};
/** How far back along a limb from its end it still counts as what struck, a share of its length: of the bat, all of it, down to the knob (`whole`). */
const ALONG = [0, 0.2, 0.4, 0.6, 0.8, 1, 1.2];
const LIMB = 4;

/**
 * What somebody struck with against who it struck, every part against every part: `look(s, x, y, dx, dy, d, r)`, for each stroke `s`,
 * a point (x, y) along it, how far it is from there to the middle of theirs (d, along dx, dy) and how thick that is.
 * `strokes`: [{ x, y, bx, by, r, whole, torso }], its end, the way back up the limb from there, and how thick it is; `trunk`: thick lines,
 * [{ ax, ay, ar, bx, by, br, shin }] (`torso`: somebody's shin won't do). Up is +.
 */
function against(strokes, trunk, look) {
  for (const s of strokes) {
    for (const along of ALONG.slice(0, !s.bx && !s.by ? 1 : s.whole ? ALONG.length : LIMB)) {
      const [x, y] = [s.x + s.bx * along, s.y + s.by * along];
      for (const c of trunk) {
        if (c.shin && s.torso) continue;
        const [vx, vy] = [c.bx - c.ax, c.by - c.ay];
        const k = clamp(((x - c.ax) * vx + (y - c.ay) * vy) / (vx * vx + vy * vy || 1), 0, 1);
        const [dx, dy] = [c.ax + vx * k - x, c.ay + vy * k - y];
        look(s, x, y, dx, dy, Math.hypot(dx, dy), c.ar + (c.br - c.ar) * k);
      }
    }
  }
}

/**
 * Whoever lands a blow is drawn right up against whoever it struck for as long as it freezes, and goes with them as they
 * give: it only has to touch their box, and that is wider than they are. How far, for what they struck with to
 * touch: { x, y }, none if it does already, null if it can't. `room`: how far they may go, one of PRESS's; `size`: times that.
 */
export function closing(strokes, trunk, room, size = 1) {
  let best = null;
  const [across, most, least] = [room.across * size, room.up * size, -room.down * size];
  against(strokes, trunk, (s, x, y, dx, dy, d, r) => {
    const touch = Math.max(1, s.r + r - PRESS.sink);
    const air = d - touch;
    if (air <= 0) best = { x: 0, y: 0, left: -Infinity };
    if (best?.left === -Infinity) return;
    // Straight at it; or, where there is little room up and down, along until it is no further off than that.
    const up = clamp((dy * air) / d, least, most);
    const over = dy - up;
    const level = Math.abs(over) < touch ? Math.abs(dx) - Math.sqrt(touch * touch - over * over) : Math.abs(dx);
    const to = { x: Math.sign(dx) * clamp(level, 0, across), y: up };
    const left = Math.hypot(dx - to.x, dy - to.y) - touch;
    if (!best || left < best.left - 0.5 || (left < best.left + 0.5 && Math.hypot(to.x, to.y) < Math.hypot(best.x, best.y))) best = { ...to, left };
  });
  return best && best.left <= PRESS.left ? { x: best.x, y: best.y } : null;
}

/** Where it met them, the same way round: { x, y }, on the outside of what they struck with. Null if it didn't. */
export function meeting(strokes, trunk) {
  let best = null;
  against(strokes, trunk, (s, x, y, dx, dy, d, r) => {
    const left = d - s.r - r;
    const out = Math.min(1, s.r / (d || 1));
    if (!best || left < best.left - 0.5) best = { left, x: x + dx * out, y: y + dy * out };
  });
  return best && best.left <= PRESS.near ? { x: best.x, y: best.y } : null;
}

/** ...and so how far that is this step, from how far it `was` a step ago ({ x, y }) and what `closing` says now: never back while the blow freezes; `null` lets go of them. */
export function pressed(was, now) {
  const far = Math.hypot(was.x, was.y);
  if (now === null) return far < 0.5 ? { x: 0, y: 0 } : { x: was.x * PRESS.back, y: was.y * PRESS.back };
  return Math.hypot(now.x, now.y) > far ? { x: now.x, y: now.y } : { x: was.x, y: was.y };
}

export const WAKE = {
  from: 11, // wu in one step from which a body in flight trails smoke...
  full: 34, // ...and at which it is thickest
  gap: 11, // wu from one puff to the next
};

/**
 * What whoever has been sent flying leaves behind them this step, or null: { k (how thick, 0 to 1),
 * dir (radians, up is +), puffs: [[x, y], ...] (up is +y), off: whether they have only just been let go }.
 * `held`: whether they were still frozen by the blow a step ago.
 */
export function wakeOf(f, held = false) {
  if (f.out || f.state !== 'hitstun' || f.frozen || f.hitpause > 0 || f.grabbedBy) return null;
  const [dx, dy] = [f.x - f.prevX, f.prevY - f.y];
  const went = Math.sqrt(dx * dx + dy * dy);
  if (went < WAKE.from) return null;
  const middle = f.p.ecbHeight * 0.45;
  const n = Math.min(5, Math.max(1, Math.round(went / WAKE.gap)));
  const puffs = [];
  for (let i = 0; i < n; i++) puffs.push([f.prevX + (dx * i) / n, middle - f.prevY + (dy * i) / n]);
  return { k: clamp((went - WAKE.from) / (WAKE.full - WAKE.from), 0, 1), dir: Math.atan2(dy, dx), puffs, off: held };
}

export const BURST = {
  x: 620, // the furthest out it goes off, whatever the picture shows...
  up: 560,
  down: 320,
  inward: 0.5, // ...pointing at least this much into the picture from the side they left by
  size: 0.68, // of the width of the picture
  least: 470,
  most: 720,
  floor: 60, // lower than this it comes from underneath: in front of the stage, which would hide it, and shorter
  short: 0.75,
  front: 150,
};

/**
 * Where a knockout's burst goes off, for its event `e` ({ x, y, vx, vy }) and the `shot` ({ x, y, w }): where they
 * left, or at the edge of the picture if that is further out than it shows, driven back the way they came.
 * { x, y, dir } (up is +y), how long it is, and how far in front.
 */
export function burstOf(e, shot, aspect) {
  const [w, h] = [shot.w, shot.w / aspect];
  const x = clamp(e.x, Math.max(-BURST.x, shot.x - w / 2), Math.min(BURST.x, shot.x + w / 2));
  const y = clamp(e.y, Math.max(-BURST.up, shot.y - h / 2), Math.min(BURST.down, shot.y + h / 2));
  const speed = Math.hypot(e.vx ?? 0, e.vy ?? 0) || 1;
  const into = (v, off) => (off ? Math.max(v * Math.sign(off), BURST.inward) * Math.sign(off) : v);
  const dir = Math.atan2(into((e.vy ?? 0) / speed, e.y - y), into(-(e.vx ?? 0) / speed, x - e.x));
  const under = y > BURST.floor;
  return { x, y: -y, dir, size: clamp(w * BURST.size, BURST.least, BURST.most) * (under ? BURST.short : 1), z: under ? BURST.front : 0 };
}

/**
 * Will this hit KO? Flies a copy of the just-hit fighter `id` with nothing pressed (no flail, no
 * wriggle) for up to `lookahead` steps: true if it leaves `game.blastZone` before its hitstun ends,
 * the same rule as tools/measure.js. Reads the game, never changes it. Ignores everyone else (a
 * follow-up hit, a ledge or an item can still change the outcome).
 */
export function koForecast(game, id, lookahead = 180) {
  const src = game.fighters.find((f) => f.id === id);
  if (!src || src.out || src.state !== 'hitstun') return false;
  const f = copyFighter(src); // its own copy of everything a step changes, down to the cooldowns
  f.events = [];
  f.spawns = [];
  const bz = game.blastZone ?? game.stage.blastZone;
  for (let i = 0; i < lookahead; i++) {
    f.step(NO_INPUT, game.stage, new Set());
    if (f.x < bz.left || f.x > bz.right || f.y < bz.top || f.y > bz.bottom) return true;
    if (f.state !== 'hitstun') return false;
  }
  return false;
}
