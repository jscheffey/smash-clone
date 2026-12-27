// The evening on the Demolition Site, as numbers: a match starts at sunset and ends at night under
// the floodlights. `evening(clock, last)` says how far on it is (0 sunset .. 1 night), `daylight(k)`
// what colour everything is then, and `lampPower` how the floodlights come on. Pure and cosmetic:
// it all follows from the match clock, so every online player sees the same sky.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255].map((v) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
});

export const EVENING = {
  from: 420, // frames of full sunset first
  until: 0.9, // night has fallen by this share of the way to the finale
  lamps: 0.58, // how far on it is when the floodlights come on
  strike: 34, // frames a floodlight takes to strike and settle
  apart: 26, // the second bank follows the first
};

/**
 * Sky, light and haze at four moments of the evening: gold against blue, a short red dusk, then cold
 * blue with warm lamps in it. Colours are hex, the rest plain numbers. `back` is the light that casts
 * the shadows (from behind), `key` what falls on the side you see.
 */
const MOMENTS = [
  {
    at: 0, // sunset
    top: 0x123070, mid: 0x5a74b4, horizon: 0xff9a48, glow: 0xffa244, sunY: 0.066, disc: 1, stars: 0,
    key: 0xffe6d0, keyPower: 1.4, sky: 0x9cbcff, ground: 0x5a4438, ambient: 0.85, back: 0xffa050, backPower: 7.4, rim: 0x8cb8ff, rimPower: 1.2,
    hazeWarm: 0xc05e2a, hazeCool: 0x32447c, haze: 0.7, cityLight: 0x5c6ca0, citySun: 1, lit: 0.12, windows: 1.3, env: 0.45, shafts: 1, thick: 0.00001, misty: 0.14,
  },
  {
    at: 0.36, // the sun going under
    top: 0x162a66, mid: 0x7c6098, horizon: 0xff8450, glow: 0xff9356, sunY: 0.012, disc: 0.85, stars: 0.05,
    key: 0xffd6c4, keyPower: 1.1, sky: 0x86a0f4, ground: 0x5e4a50, ambient: 0.95, back: 0xff7c42, backPower: 5, rim: 0x7c9cff, rimPower: 1.2,
    hazeWarm: 0xd8603a, hazeCool: 0x444c84, haze: 0.86, cityLight: 0x505c92, citySun: 0.8, lit: 0.26, windows: 1.5, env: 0.4, shafts: 0.9, thick: 0.000022, misty: 0.3,
  },
  {
    at: 0.62, // blue hour
    top: 0x08173e, mid: 0x284278, horizon: 0xa4667c, glow: 0xc86a5c, sunY: -0.05, disc: 0, stars: 0.45,
    key: 0xb8c4ff, keyPower: 0.8, sky: 0x7494e4, ground: 0x34364a, ambient: 0.95, back: 0x9a7c9c, backPower: 1.5, rim: 0x6c94ff, rimPower: 1.3,
    hazeWarm: 0x7c5074, hazeCool: 0x243a68, haze: 0.95, cityLight: 0x304478, citySun: 0.1, lit: 0.38, windows: 1.3, env: 0.32, shafts: 0, thick: 0.000036, misty: 0.36,
  },
  {
    at: 1, // night
    top: 0x030815, mid: 0x08142a, horizon: 0x26344e, glow: 0x383a4c, sunY: -0.12, disc: 0, stars: 1,
    key: 0x8cacf0, keyPower: 0.5, sky: 0x3c64a8, ground: 0x181c28, ambient: 0.6, back: 0x5a7cb8, backPower: 0.7, rim: 0x6490ff, rimPower: 1.3,
    hazeWarm: 0x283452, hazeCool: 0x0d1c36, haze: 0.9, cityLight: 0x141f3a, citySun: 0, lit: 0.44, windows: 1.2, env: 0.26, shafts: 0, thick: 0.000036, misty: 0.36,
  },
];
const COLOURS = ['top', 'mid', 'horizon', 'glow', 'key', 'sky', 'ground', 'back', 'rim', 'hazeWarm', 'hazeCool', 'cityLight'];
const STOPS = MOMENTS.map((m) => ({ ...m, ...Object.fromEntries(COLOURS.map((c) => [c, hex(m[c])])) }));

/** How far on the evening is `clock` frames into a match whose finale comes at `finale`. */
export function evening(clock, finale) {
  const until = finale * EVENING.until;
  return clamp((clock - EVENING.from) / Math.max(1, until - EVENING.from), 0, 1);
}

/** Everything about the light at `k` (0..1). Colours come as linear [r, g, b]. */
export function daylight(k) {
  let i = 1;
  while (i < STOPS.length - 1 && k > STOPS[i].at) i++;
  const a = STOPS[i - 1];
  const b = STOPS[i];
  const t = clamp((k - a.at) / (b.at - a.at), 0, 1);
  const out = {};
  for (const name of Object.keys(a)) out[name] = Array.isArray(a[name]) ? a[name].map((v, n) => lerp(v, b[name][n], t)) : lerp(a[name], b[name], t);
  return out;
}

/** The frame of the match the first bank of floodlights is switched on. */
export const lampsAt = (finale) => Math.round(EVENING.from + EVENING.lamps * (finale * EVENING.until - EVENING.from));

/** Brightness 0..1 of floodlight bank 0 or 1: it catches, drops, catches again and warms up. */
export function lampPower(clock, finale, bank) {
  const t = clock - lampsAt(finale) - bank * EVENING.apart;
  if (t < 0) return 0;
  if (t < 4) return 0.7;
  if (t < 11) return 0.08;
  if (t < 14) return 0.85;
  if (t < 19) return 0.2;
  return clamp(0.55 + (0.45 * (t - 19)) / (EVENING.strike - 19), 0, 1);
}
