// The storm that comes in over the Demolition Site as night falls, as numbers: cloud closing in from
// the left, the wind getting up, the first drops as the light goes, a downpour under the floodlights,
// and lightning behind the city. Pure and cosmetic: it follows from the match clock alone, so every
// online player has the same weather, and it never moves, hides or slows anybody.
import { evening, EVENING } from './daylight.js';

export const STORM = {
  // Between which two shares of the evening (daylight.js) each of them builds up.
  cover: [0.14, 0.56],
  wind: [0.18, 0.7],
  rain: [0.4, 0.7],
  soak: [0.44, 0.84], // how wet everything has become
  strikes: 0.52, // no lightning before this share
  gap: [380, 660], // frames from one flash of it to the next
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
/** A number 0..1 that belongs to `n`. */
const lot = (n) => {
  const s = Math.sin(n * 91.7 + 12.3) * 43758.5453;
  return s - Math.floor(s);
};

/** How far the storm has come, each 0..1: { cover, wind, rain, soak }. */
export function weather(clock, finale) {
  const k = evening(clock, finale);
  const along = ([a, b]) => {
    const t = clamp((k - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  return { cover: along(STORM.cover), wind: 0.2 + 0.8 * along(STORM.wind), rain: along(STORM.rain), soak: along(STORM.soak) };
}

/** The last flash of lightning up to `clock`: { n (which), at (its frame), side (-1..1: where in the sky), far (0..1) }, or null. */
export function lastStrike(clock, finale) {
  const [least, most] = STORM.gap;
  let at = Math.round(EVENING.from + STORM.strikes * (finale * EVENING.until - EVENING.from) + 90 * lot(0));
  if (clock < at) return null;
  for (let n = 0; ; n++) {
    const next = at + Math.round(least + (most - least) * lot(n + 1));
    if (next > clock) return { n, at, side: lot(n + 0.37) * 2 - 1, far: lot(n + 0.71) };
    at = next;
  }
}

/**
 * How bright a flash is `age` steps on, 0..1: it catches, drops, catches again and dies away. At most
 * two peaks, and the next flash is seconds off. `calm`, for whoever asks for less motion: one dim, slow swell.
 */
export function glare(age, calm = false) {
  if (age < 0) return 0;
  if (calm) return 0.22 * Math.max(0, Math.sin((Math.PI * age) / 50)) * (age < 50 ? 1 : 0);
  if (age < 3) return 1;
  if (age < 6) return 0.25;
  if (age < 9) return 0.8;
  return Math.max(0, 0.8 * Math.exp(-(age - 9) / 7) - 0.01);
}

/** How long after a flash its thunder comes (steps), by how `far` off it is. */
export const thunderAfter = (far) => Math.round(12 + 70 * far);

/** How the wind blows at `time` (steps), about 0.4 to 1.4 of what it does on the whole. */
export const gust = (time) => 0.9 + 0.3 * Math.sin(time * 0.013) + 0.2 * Math.sin(time * 0.031 + 2);
