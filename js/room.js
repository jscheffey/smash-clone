// The place a sound is heard in: what comes back off the floor, the walls and whatever stands about, as an
// impulse for Web Audio's convolver. Worked out here, so there is nothing to download. Pure and seeded.

/**
 * The places. tail: seconds until it has died away; early: the first things it bounces off, [seconds,
 * how loud, from which side (-1 left, 1 right)]; bright: 0 (dull) to 1; wet: how much of it is heard.
 */
export const ROOMS = {
  // Out in the open, high up: hardly anything but the deck itself.
  arena: { tail: 0.55, early: [[0.019, 0.5, -0.3], [0.033, 0.42, 0.4], [0.052, 0.25, -0.6]], bright: 0.45, wet: 0.55 },
  // Between half-built walls, with houses across the street to answer.
  construction: { tail: 0.95, early: [[0.014, 0.55, 0.5], [0.029, 0.5, -0.6], [0.071, 0.34, 0.7], [0.138, 0.3, -0.7], [0.241, 0.16, 0.5]], bright: 0.55, wet: 0.8 },
  // A hall as long as an aeroplane, stone floor, glass front.
  terminal: { tail: 1.7, early: [[0.023, 0.4, -0.5], [0.041, 0.42, 0.6], [0.067, 0.34, -0.8], [0.104, 0.28, 0.7]], bright: 0.75, wet: 0.9 },
};

/** A room as samples at `rate`: [left, right]. Every room is as loud as every other (`wet` is what sets them apart). */
export function impulse({ tail, early, bright }, rate) {
  const long = Math.ceil(tail * rate);
  let seed = 7;
  const noise = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };
  const sides = [new Float32Array(long), new Float32Array(long)];
  for (const side of sides) {
    let y = 0;
    for (let i = 0; i < long; i++) {
      const t = i / rate;
      const gone = t / tail;
      const open = (0.08 + 0.8 * bright) * (1 - 0.8 * gone); // the high notes are the first to go
      y += open * (noise() - y);
      side[i] = y * Math.exp(-6.9 * gone) * Math.min(1, t / 0.012);
    }
  }
  const rms = Math.sqrt(sides[0].reduce((sum, v) => sum + v * v, 0));
  early.forEach(([at, loud, from], n) => {
    const i = Math.round(at * rate);
    sides.forEach((side, right) => {
      const k = loud * rms * 0.7 * (1 + (right ? from : -from)) * (n % 2 ? -1 : 1);
      for (let j = 0; j < 24; j++) side[i + j] += (k * Math.exp(-j / 6)) / 2.4;
    });
  });
  const all = Math.sqrt(sides.reduce((sum, side) => side.reduce((s, v) => s + v * v, sum), 0) / 2);
  for (const side of sides) for (let i = 0; i < long; i++) side[i] /= all;
  return sides;
}
