// How a landed blow shows, by how heavy it was (heft, ../impact.js): the camera is knocked along with it and springs back,
// whoever took it shudders the way they are about to go, and flies off trailing smoke, whoever landed it with their hips is
// right up against them till then; and how often the picture may flash.
// Pure, and cosmetic: reads the fighters and their events, and nothing reads it back.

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
  most: 32, // wu that he is drawn ahead of where he is, at the very most
  back: 0.8, // the share of it that is left after each step once the freeze is over
};

/**
 * Who hits with their own body (Chud's belt) is drawn right up against whoever it struck for as long as the blow
 * freezes, and goes with them as they give: it only has to touch their box, and that is wider than they are.
 * How far ahead of where he is that has him now, from how far a step ago (`was`) and the `gap` there would be
 * without it: null once the freeze is over, or with nobody there to be up against.
 */
export function pressed(was, gap) {
  if (gap === null) return was < 0.5 ? 0 : was * PRESS.back;
  return clamp(gap, was, PRESS.most);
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
