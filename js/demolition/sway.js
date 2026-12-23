// How the two hung planks and the bundle of beams give under weight and blows. Cosmetic: the fight
// still collides with them level and still; the page draws them, and whoever stands on them, a
// little off that. It only reads the game. Offsets are in sim units (+y down).
import { SITE } from './site.js';

export const HANG = {
  // sag: wu the middle goes down under one middleweight. lean: wu more at an end they stand on.
  // wind: wu of idle swing.
  plank: { sag: 4, lean: 5, wind: 0.6 },
  load: { sag: 2.5, lean: 3, wind: 2 },
  dip: { k: 0.09, damp: 0.1 }, // bouncy: about a third of a second a bounce
  swing: { k: 0.0025, damp: 0.014 }, // long cables: about two seconds a swing
  maxDip: 13,
  maxSwing: 24,
  maxLean: 0.11, // wu of dip per wu along
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const spring = () => ({ x: 0, v: 0 });
function pull(s, target, { k, damp }, max) {
  s.v = (s.v + (target - s.x) * k) * (1 - damp);
  s.x = clamp(s.x + s.v, -max, max);
}

/** The hung things as the state has them: { id, kind, cx, halfW, hp, maxHp }. */
function hung(st) {
  const out = SITE.plank.spans.map(([left, right], i) => ({ id: `plank${i}`, kind: 'plank', cx: (left + right) / 2, halfW: (right - left) / 2, hp: st.planks[i], maxHp: SITE.plank.hp, up: st.planks[i] > 0 }));
  out.push({ id: 'load', kind: 'load', cx: st.load.x, halfW: SITE.load.halfW, hp: st.load.hp, maxHp: SITE.load.hp, up: st.load.state === 'hung' });
  return out;
}

export class Hang {
  constructor() {
    this.reset();
  }

  reset() {
    this.things = new Map();
    this.riders = new Map(); // fighter id → { on, vy }
    this.steps = 0;
  }

  thing(id) {
    let t = this.things.get(id);
    if (!t) this.things.set(id, (t = { dip: spring(), lean: spring(), swing: spring(), prev: { x: 0, y: 0, lean: 0 }, cx: 0, hp: null, up: false }));
    return t;
  }

  /** One simulation step's worth, from the game as it now stands. */
  step(game, events = []) {
    this.steps++;
    const all = hung(game.site);
    const load = new Map(all.map((p) => [p.id, { weight: 0, moment: 0 }]));
    for (const f of game.fighters) {
      const rider = this.riders.get(f.id) ?? { on: null, vy: 0 };
      const on = !f.out && f.groundId && load.has(f.groundId) ? f.groundId : null;
      if (on) {
        const p = all.find((q) => q.id === on);
        const w = (f.p.weight ?? 100) / 100;
        load.get(on).weight += w;
        load.get(on).moment += w * clamp((f.x - p.cx) / p.halfW, -1, 1);
        if (rider.on !== on && p.up) {
          // Landing: a shove down as hard as they fell, and a little along the way they were going.
          const t = this.thing(on);
          t.dip.v += clamp(rider.vy * 0.24 * w, 0, 3.5);
          t.lean.v += clamp(rider.vy * 0.0022 * w, 0, 0.03) * clamp((f.x - p.cx) / p.halfW, -1, 1);
          t.swing.v += clamp(f.vx * 0.03 * w, -0.3, 0.3);
        }
      }
      this.riders.set(f.id, { on, vy: f.vy });
    }

    for (const p of all) {
      const t = this.thing(p.id);
      const c = HANG[p.kind];
      t.prev = { x: t.swing.x, y: t.dip.x, lean: t.lean.x };
      t.cx = p.cx;
      // Struck: it swings off, away from whoever is nearest.
      if (p.up && t.up && p.hp < t.hp) {
        const harm = (t.hp - p.hp) / p.maxHp;
        const by = game.fighters.filter((f) => !f.out).sort((a, b) => Math.abs(a.x - p.cx) - Math.abs(b.x - p.cx))[0];
        const way = by && by.x > p.cx ? -1 : 1;
        t.swing.v += way * clamp(0.35 + harm * 1.4, 0, 1);
        t.dip.v += clamp(harm * 5, 0, 2);
        t.lean.v += way * clamp(harm * 0.05, 0, 0.025);
      }
      for (const e of events) {
        if (e.type !== 'boom' || !p.up) continue;
        const near = 1 - Math.abs(e.x - p.cx) / 520;
        if (near > 0) t.swing.v += (p.cx >= e.x ? 1 : -1) * 1.3 * near;
      }
      t.hp = p.hp;
      t.up = p.up;
      if (!p.up) {
        t.dip = spring();
        t.lean = spring();
        t.swing = spring();
        continue;
      }
      const { weight, moment } = load.get(p.id);
      const wind = c.wind * Math.sin(this.steps * 0.021 + p.cx * 0.01);
      pull(t.dip, Math.min(weight * c.sag, c.sag * 2.5), HANG.dip, HANG.maxDip);
      pull(t.lean, (clamp(moment, -1.5, 1.5) * c.lean) / p.halfW, HANG.dip, HANG.maxLean);
      pull(t.swing, wind, HANG.swing, HANG.maxSwing);
    }
  }

  /** Where thing `id` is off level, `alpha` through the last step: { x, y, lean }. */
  of(id, alpha = 1) {
    const t = this.things.get(id);
    if (!t) return { x: 0, y: 0, lean: 0 };
    const mix = (a, b) => a + (b - a) * alpha;
    return { x: mix(t.prev.x, t.swing.x), y: mix(t.prev.y, t.dip.x), lean: mix(t.prev.lean, t.lean.x) };
  }

  /** How far off level the floor under a fighter at `x`, standing on `id`, is: { x, y }. */
  under(id, x, alpha = 1) {
    const t = this.things.get(id);
    if (!t) return { x: 0, y: 0 };
    const o = this.of(id, alpha);
    return { x: o.x, y: o.y + o.lean * (x - t.cx) };
  }
}
