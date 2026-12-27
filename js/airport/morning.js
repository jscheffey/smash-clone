// The light at the Airport, as numbers: a match starts before sunrise, with the lounge lit up, the
// sun comes up as the jet pulls away, and above the clouds it is a bright morning. Pure and cosmetic:
// it follows from the match alone, so every online player sees the same sky.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255].map((v) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
});

/** Sky, light and haze at five moments. The names are ../demolition/daylight.js's. */
const MOMENTS = [
  {
    at: 0, // before dawn
    top: 0x071034, mid: 0x203c7c, horizon: 0xe8825c, glow: 0xff8c58, sunY: -0.045, disc: 0, stars: 0.6,
    key: 0xb4ccff, keyPower: 0.7, sky: 0x6c90ec, ground: 0x34344a, ambient: 0.8, back: 0xffc49c, backPower: 2.6, rim: 0x7ca0ff, rimPower: 1.4,
    hazeWarm: 0x9a5c66, hazeCool: 0x22386e, haze: 0.9, cityLight: 0x36488a, citySun: 0.1, lit: 0.5, windows: 1.4, env: 0.34, shafts: 0, thick: 0.00003, misty: 0.4,
  },
  {
    at: 0.3, // it gets light
    top: 0x17337c, mid: 0x5672b4, horizon: 0xff9c68, glow: 0xffa066, sunY: -0.008, disc: 0.5, stars: 0.15,
    key: 0xe0e6ff, keyPower: 1, sky: 0x88a8f8, ground: 0x565060, ambient: 0.95, back: 0xffa470, backPower: 3.6, rim: 0x86aaff, rimPower: 1.3,
    hazeWarm: 0xd07c60, hazeCool: 0x4a62a0, haze: 0.9, cityLight: 0x5e70b0, citySun: 0.4, lit: 0.35, windows: 1.2, env: 0.42, shafts: 0.4, thick: 0.00003, misty: 0.42,
  },
  {
    at: 0.5, // the first of the sun
    top: 0x2454b0, mid: 0x84a0dc, horizon: 0xffbe7c, glow: 0xffc27a, sunY: 0.04, disc: 1, stars: 0,
    key: 0xfff0e2, keyPower: 1.3, sky: 0xa4c0ff, ground: 0x84705e, ambient: 1.05, back: 0xffb46c, backPower: 6, rim: 0x90b4ff, rimPower: 1.2,
    hazeWarm: 0xeca872, hazeCool: 0x7490c8, haze: 0.85, cityLight: 0x8498cc, citySun: 0.9, lit: 0.2, windows: 1, env: 0.5, shafts: 0.8, thick: 0.000028, misty: 0.42,
  },
  {
    at: 0.72, // sunrise, down the runway
    top: 0x2a66c2, mid: 0x86acea, horizon: 0xffcb8c, glow: 0xffc880, sunY: 0.09, disc: 1, stars: 0,
    key: 0xfff8f0, keyPower: 1.6, sky: 0xbcd4ff, ground: 0x8c8068, ambient: 1.15, back: 0xffc88e, backPower: 6, rim: 0xa8c8ff, rimPower: 1.2,
    hazeWarm: 0xf0b888, hazeCool: 0x86a4d8, haze: 0.8, cityLight: 0xa8b4d4, citySun: 1, lit: 0.05, windows: 0.8, env: 0.6, shafts: 0.8, thick: 0.00002, misty: 0.4,
  },
  {
    at: 1, // above the clouds
    top: 0x1454bc, mid: 0x4a98f0, horizon: 0xffdcae, glow: 0xffd89c, sunY: 0.15, disc: 1, stars: 0,
    key: 0xffffff, keyPower: 1.7, sky: 0xc4dcff, ground: 0xd4d4e0, ambient: 1.25, back: 0xffe4c0, backPower: 6.4, rim: 0xc0dcff, rimPower: 1.2,
    hazeWarm: 0xffd8ac, hazeCool: 0x9cc4f4, haze: 0.8, cityLight: 0xc8d8f0, citySun: 1, lit: 0, windows: 0.6, env: 0.7, shafts: 0.6, thick: 0.000004, misty: 0.3,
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
