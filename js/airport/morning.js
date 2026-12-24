// The light at the Airport, as numbers: a match starts before sunrise, with the lounge lit up, the
// sun comes up as the jet pulls away, and above the clouds it is a bright morning. Pure and cosmetic:
// it follows from the match alone, so every online player sees the same sky.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255].map((v) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
});

/** Sky, light and haze at four moments. The names are ../demolition/daylight.js's. */
const MOMENTS = [
  {
    at: 0, // before dawn
    top: 0x10204f, mid: 0x3f4f92, horizon: 0xe58f7c, glow: 0xff8f6a, sunY: -0.04, disc: 0, stars: 0.4,
    key: 0xc4ccff, keyPower: 2, sky: 0x93a4f0, ground: 0x6a5f70, ambient: 1.2, back: 0xff9c7a, backPower: 1.5, rim: 0x86a4ff, rimPower: 1.3,
    hazeWarm: 0xb06a72, hazeCool: 0x3c4478, haze: 0.9, cityLight: 0x4a5490, citySun: 0.1, lit: 0.5, windows: 1.4, env: 0.4, shafts: 0,
  },
  {
    at: 0.45, // the first of the sun
    top: 0x274a98, mid: 0x8a86c0, horizon: 0xffb070, glow: 0xffb468, sunY: 0.035, disc: 1, stars: 0,
    key: 0xffdcb8, keyPower: 3, sky: 0xb0bcff, ground: 0x86685c, ambient: 1.15, back: 0xffa860, backPower: 1.9, rim: 0x90b0ff, rimPower: 1.2,
    hazeWarm: 0xe08a60, hazeCool: 0x6a6c9c, haze: 0.9, cityLight: 0x8488b8, citySun: 0.9, lit: 0.2, windows: 1, env: 0.5, shafts: 0.7,
  },
  {
    at: 0.72, // sunrise, down the runway
    top: 0x2f64b8, mid: 0x7f9cdc, horizon: 0xffbc74, glow: 0xffb866, sunY: 0.09, disc: 1, stars: 0,
    key: 0xffe8c8, keyPower: 3.1, sky: 0xc4d6ff, ground: 0x8c8068, ambient: 1.15, back: 0xffc88a, backPower: 1.7, rim: 0xa8c4ff, rimPower: 1.2,
    hazeWarm: 0xe8a274, hazeCool: 0x7f96cc, haze: 0.8, cityLight: 0xa8b0cc, citySun: 1, lit: 0.05, windows: 0.8, env: 0.6, shafts: 0.8,
  },
  {
    at: 1, // above the clouds
    top: 0x1f62c4, mid: 0x4f98e6, horizon: 0xffc88e, glow: 0xffca80, sunY: 0.15, disc: 1, stars: 0,
    key: 0xfff6e4, keyPower: 3.4, sky: 0xcfe2ff, ground: 0xc8c4c8, ambient: 1.1, back: 0xffe0b0, backPower: 1.7, rim: 0xc0d8ff, rimPower: 1.2,
    hazeWarm: 0xffc894, hazeCool: 0x94bcf0, haze: 0.8, cityLight: 0xc8d4ec, citySun: 1, lit: 0, windows: 0.6, env: 0.7, shafts: 0.6,
  },
];
const COLOURS = ['top', 'mid', 'horizon', 'glow', 'key', 'sky', 'ground', 'back', 'rim', 'hazeWarm', 'hazeCool', 'cityLight'];
const STOPS = MOMENTS.map((m) => ({ ...m, ...Object.fromEntries(COLOURS.map((c) => [c, hex(m[c])])) }));

/** How far on the morning is (0..1): `clock` frames into a match whose jet leaves at `leaves`, `up` wu off the ground. */
export function morning(clock, leaves, up) {
  return 0.72 * clamp(clock / (leaves + 900), 0, 1) + 0.28 * clamp(up / 2200, 0, 1);
}

/** Everything about the light at `k` (0..1). Colours come as linear [r, g, b]. */
export function morningLight(k) {
  let i = 1;
  while (i < STOPS.length - 1 && k > STOPS[i].at) i++;
  const a = STOPS[i - 1];
  const b = STOPS[i];
  const t = clamp((k - a.at) / (b.at - a.at), 0, 1);
  const out = {};
  for (const name of Object.keys(a)) out[name] = Array.isArray(a[name]) ? a[name].map((v, n) => lerp(v, b[name][n], t)) : lerp(a[name], b[name], t);
  return out;
}
