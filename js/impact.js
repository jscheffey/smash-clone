// How heavy a blow is, for everything that shows it (demolition/blows.js), plays it (sound.js) and
// shakes the pad with it (rumble.js); and what it sounds like, worked out sample by sample: the snap of
// the skin, the slap of the fist, the thump of the body behind it and, for the heaviest, the floor of
// the room shaking. Pure (no Web Audio), so tests can measure it.

const TAU = Math.PI * 2;

/** The weight of a blow (a `hit` or `throw` event), 0 (a tap) to 1 (one that takes a stock): what it did, and how hard it sends them off. */
export const heft = ({ damage = 0, strength = 0 }) => Math.max(0, Math.min(1, (damage * 0.4 + strength * 0.2 - 2) / 13));

/** Seeded noise, -1 to 1. */
function noiseFrom(seed) {
  let s = (seed * 48271 + 11) % 2147483647;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s / 2147483647) * 2 - 1;
  };
}

/** A two-pole filter, one sample at a time: 'low', 'high' or 'band' about `f` Hz. */
function filter(kind, f, q, rate) {
  const w = (TAU * f) / rate;
  const cos = Math.cos(w);
  const a = Math.sin(w) / (2 * q);
  const b = kind === 'low' ? [(1 - cos) / 2, 1 - cos] : kind === 'high' ? [(1 + cos) / 2, -1 - cos] : [a, 0];
  const b2 = kind === 'band' ? -a : b[0];
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  return (x) => {
    const y = (b[0] * x + b[1] * x1 + b2 * x2 + 2 * cos * y1 - (1 - a) * y2) / (1 + a);
    [x2, x1, y2, y1] = [x1, x, y1, y];
    return y;
  };
}

/**
 * A blow of `weight` 0 (a tap) to 1 (one that takes a stock), as samples at `rate`, -1 to 1. Each
 * `seed` is another take of it: a little higher or lower, never quite the same.
 */
export function blow(weight, rate = 44100, seed = 1) {
  const w = Math.max(0, Math.min(1, weight));
  const mix = (light, heavy) => light + (heavy - light) * w;
  const noise = noiseFrom(seed);
  const near = (f, by = 0.07) => f * (1 + by * noise());
  const out = new Float32Array(Math.ceil(mix(0.24, 0.8) * rate));

  const snap = filter('high', 2800, 0.7, rate);
  const slap = filter('band', near(mix(1500, 900), 0.12), 0.8, rate);
  const flesh = filter('band', near(mix(260, 150)), 0.7, rate);
  const [high, low] = [near(mix(270, 210)), near(mix(118, 76))]; // the thump falls from the one to the other
  const again = near(mix(0.008, 0.013), 0.2); // knuckles first, then the rest of the fist
  const last = { slap: mix(0.012, 0.026), flesh: mix(0.026, 0.06), thump: mix(0.036, 0.1), floor: 0.15 };
  const loud = { snap: mix(0.55, 0.9), slap: mix(1.5, 2.5), flesh: mix(1.6, 3.4), thump: mix(0.5, 0.85), floor: 0.34 * Math.max(0, (w - 0.35) / 0.65) };
  let turn = 0;
  let deep = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const n = noise();
    const fade = (over, from = 0) => (t < from ? 0 : Math.exp((from - t) / over));
    turn += (TAU * (low + (high - low) * fade(0.022))) / rate;
    deep += (TAU * (41 + 26 * fade(0.05))) / rate;
    out[i] =
      loud.snap * snap(n) * fade(0.0018) +
      loud.slap * slap(n) * (fade(last.slap) + 0.7 * fade(last.slap, again)) +
      loud.flesh * flesh(n) * fade(last.flesh) * (1 - fade(0.002)) +
      loud.thump * Math.sin(turn) * fade(last.thump) +
      loud.floor * Math.sin(deep) * fade(last.floor) * (1 - fade(0.008));
  }

  // The walls round about answer, duller; then the lot is driven a little hard, which is what lets a
  // small speaker carry the low end; and let out to nothing.
  const dull = filter('low', 1300, 0.7, rate);
  const wet = out.map((v) => dull(v));
  const walls = [[0.019, 0.2], [0.031, 0.17], [0.047, 0.13], [0.071, 0.09]].map(([delay, share]) => [Math.round(near(delay) * rate), share * mix(0.6, 1.2)]);
  const drive = mix(1.2, 1.7);
  let most = 0;
  for (let i = out.length - 1; i >= 0; i--) {
    for (const [back, share] of walls) if (i >= back) out[i] += share * wet[i - back];
    out[i] = Math.tanh(drive * out[i]) * Math.min(1, (out.length - i) / (0.06 * rate));
    most = Math.max(most, Math.abs(out[i]));
  }
  const top = mix(0.55, 1) / most;
  for (let i = 0; i < out.length; i++) out[i] *= top;
  return out;
}
