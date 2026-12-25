// Smooth curves through keys, shared by the simulation (the path a throw swings its victim along)
// and the 3D animation (key poses). Monotone cubics (Fritsch–Carlson): they carry speed through a key,
// stop only where the motion turns back, and never overshoot one. Pure, and only + − × ÷, so
// every browser gets the same numbers.

/** The slope at a key valued `v1`, `before` after one valued `v0` and `after` before one valued `v2`. */
export function monotoneSlope(v0, v1, v2, before, after) {
  if (before <= 0 || after <= 0) return 0;
  const a = (v1 - v0) / before;
  const b = (v2 - v1) / after;
  if (a * b <= 0) return 0;
  const wa = 2 * after + before;
  const wb = after + 2 * before;
  return (wa + wb) / (wa / a + wb / b);
}

/** Between values `v0` and `v1` with slopes `m0` and `m1`, `h` apart, `u` (0–1) of the way. */
export function hermite(v0, v1, m0, m1, h, u) {
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * h * m0 + (3 * u2 - 2 * u3) * v1 + (u3 - u2) * h * m1;
}

/**
 * The values at `t` along `keys` ([time, ...values], times rising). It starts from rest and arrives
 * at the last key at full speed: a throw lets go in the middle of the heave, not at the end of it.
 */
export function pathAt(keys, t) {
  const last = keys.length - 1;
  if (t <= keys[0][0]) return keys[0].slice(1);
  if (t >= keys[last][0]) return keys[last].slice(1);
  let i = 0;
  while (keys[i + 1][0] <= t) i++;
  const h = keys[i + 1][0] - keys[i][0];
  const u = (t - keys[i][0]) / h;
  const slope = (k, c) => {
    if (k === 0) return 0;
    if (k === last) return (1.5 * (keys[k][c] - keys[k - 1][c])) / (keys[k][0] - keys[k - 1][0]);
    return monotoneSlope(keys[k - 1][c], keys[k][c], keys[k + 1][c], keys[k][0] - keys[k - 1][0], keys[k + 1][0] - keys[k][0]);
  };
  const out = [];
  for (let c = 1; c < keys[i].length; c++) out.push(hermite(keys[i][c], keys[i + 1][c], slope(i, c), slope(i + 1, c), h, u));
  return out;
}

/**
 * The values of `keys` (one object of channels each) reached at `times`, at `t`: from rest at the first
 * to rest at the last, the motion carrying on through the ones between instead of stopping on each.
 */
export function through(keys, times, t) {
  let i = 0;
  while (i < keys.length - 2 && times[i + 1] <= t) i++;
  const j = Math.min(i + 1, keys.length - 1);
  const h = times[j] - times[i];
  const u = h > 0 ? Math.max(0, Math.min(1, (t - times[i]) / h)) : 1;
  const slope = (k, c) => (k <= 0 || k >= keys.length - 1 ? 0
    : monotoneSlope(keys[k - 1][c], keys[k][c], keys[k + 1][c], times[k] - times[k - 1], times[k + 1] - times[k]));
  const out = {};
  for (const c in keys[j]) out[c] = hermite(keys[i][c], keys[j][c], slope(i, c), slope(j, c), h, u);
  return out;
}
