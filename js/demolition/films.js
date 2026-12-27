// Fire and smoke that were simulated beforehand and filmed from the front (tools/film.js): where each
// frame is in the pictures (assets/film/), and which one shows when. Pure: the tool and the game share it.

/** The pictures' frames are square, `tile` pixels across, `cols` to each of `rows` rows, whatever the shape of what is in them. */
export const SHEETS = {
  fire: { tile: 192, cols: 10, rows: 10 }, // fire.webp and heat.webp
  smoke: { tile: 128, cols: 8, rows: 8 }, // smoke.webp
};
export const HOTTEST = 1.4; // how hot white is in heat.webp

/** Steps of the simulation: from `from` on, `n` frames `every` steps apart, and so on. */
const steps = (from, ...runs) => {
  const at = [];
  for (const [n, every] of runs) for (let i = 0; i < n; i++) at.push((from = at.length ? from + every : from));
  return at;
};

/**
 * first: its first frame's place on the sheet; at: the step each frame was taken at; tall: its height for a width of 1;
 * mid: where the thing starts, from the bottom left; near(step): how much of the box is in the frame, round that point
 * (closer in while it is small); last: how long it goes on after its last frame, in steps.
 */
export const FILMS = {
  blast: {
    first: 0, at: steps(1, [14, 1], [13, 2], [10, 3], [7, 6]), tall: 1.2, mid: [0.5, 0.34],
    near: (step) => 0.3 + 0.7 * (1 - Math.exp(-step / 12)),
  },
  jet: {
    first: 44, at: steps(1, [12, 1], [11, 2], [9, 4]), tall: 0.75, mid: [0.04, 0.5],
    near: (step) => 0.3 + 0.7 * (1 - Math.exp(-step / 14)),
  },
  flame: { first: 76, at: steps(160, [24, 2]), tall: 1.5, mid: [0.5, 0], near: () => 1, loop: true },
};

/** Puffs of smoke and dust, coming apart: so many to choose from, each of so many frames, one row of the sheet to half of them. */
export const PUFFS = { kinds: 4, frames: 16, at: [3, 6, 9, 13, 17, 22, 27, 33, 39, 46, 54, 62, 72, 84, 98, 114] };

/** How long a film lasts, in steps of the simulation. */
export const lasts = (film) => film.at[film.at.length - 1] - film.at[0];

/**
 * What of `film` shows `step` steps after it began: [the frame before, the one after, how far between them, how much of
 * the box each has in it]. A loop goes round; anything else stops at its last frame.
 */
export function showing(film, step, out = []) {
  const { at, first } = film;
  const n = at.length;
  let a;
  let b;
  let k;
  if (film.loop) {
    const every = at[1] - at[0];
    const t = (((step / every) % n) + n) % n;
    a = Math.floor(t);
    b = (a + 1) % n;
    k = t - a;
  } else {
    const t = Math.max(0, Math.min(lasts(film), step)) + at[0];
    a = 0;
    while (a < n - 2 && at[a + 1] <= t) a++;
    b = a + 1;
    k = (t - at[a]) / (at[b] - at[a]);
  }
  out[0] = first + a;
  out[1] = first + b;
  out[2] = k;
  out[3] = film.near(at[a]);
  out[4] = film.near(at[b]);
  return out;
}
