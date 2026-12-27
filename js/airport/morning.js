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
    top: 0x1f4ca8, mid: 0x7492d6, horizon: 0xffa862, glow: 0xffa050, sunY: 0.04, disc: 1, stars: 0,
    key: 0xffeedd, keyPower: 1.2, sky: 0x98b6fa, ground: 0x746050, ambient: 0.95, back: 0xffa860, backPower: 6.4, rim: 0x90b4ff, rimPower: 1.2,
    hazeWarm: 0xde9058, hazeCool: 0x6078b4, haze: 0.76, cityLight: 0x8498cc, citySun: 0.9, lit: 0.2, windows: 1, env: 0.5, shafts: 0.9, thick: 0.000024, misty: 0.34,
  },
  {
    at: 0.72, // sunrise, down the runway
    top: 0x174ca8, mid: 0x6290de, horizon: 0xffac62, glow: 0xffa452, sunY: 0.09, disc: 1, stars: 0,
    key: 0xfff4e8, keyPower: 1.35, sky: 0xaac8ff, ground: 0x746a50, ambient: 0.98, back: 0xffbc78, backPower: 7, rim: 0xa8c8ff, rimPower: 1.2,
    hazeWarm: 0xe49c62, hazeCool: 0x6a8ac8, haze: 0.66, cityLight: 0xa8b4d4, citySun: 1, lit: 0.05, windows: 0.8, env: 0.55, shafts: 0.9, thick: 0.000015, misty: 0.28,
  },
  {
    at: 1, // above the clouds
    top: 0x0b3a9a, mid: 0x4486e0, horizon: 0xffc48a, glow: 0xffb768, sunY: 0.135, disc: 1, stars: 0,
    key: 0xffffff, keyPower: 1.7, sky: 0xc4dcff, ground: 0xd4d4e0, ambient: 1.25, back: 0xffd09a, backPower: 6.6, rim: 0xc0dcff, rimPower: 1.2,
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
