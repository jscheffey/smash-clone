// The finale: the tower crane's tie bar gives way and its jib comes down across the site like a
// felled tree. Pure, like the rest of the simulation (site.js): a beam hinged on the mast head,
// falling under its own weight, losing speed to everything it breaks, until it meets the foundation.
// What it hits is site.js's business.
//
// The state is plain data in `game.site.jib`. Coordinates are the simulation's (+y down); `angle`
// is how far below level the jib has swung.

import { round6 } from '../combat.js';

export const JIB = {
  x: -860, // the hinge, on the mast head
  y: -662,
  length: 1420, // it reaches to x 560 while it stands
  half: 17, // half its depth
  at: 2400, // frames of play before it starts to groan (40 s): down by 44 s, so most matches see it
  warn: 150, // the warning
  accel: 0.00014, // rad/frame² when level: something this long falls slowly
  max: 0.75, // rad, if nothing stops it
  safeX: -250, // left of here it passes overhead (for the CPU)
  keep: { deck: 0.9, wall: 0.94, plank: 0.98, load: 0.92, barrel: 0.98, loo: 0.96 }, // speed kept through each
};

export const createJib = () => ({
  mode: 'up', // 'up' | 'warn' | 'fall' | 'down'
  t: 0, // frames in this mode
  angle: 0,
  vel: 0, // rad/frame
  hit: [], // fighters it has struck
});

/** The point `r` along the jib at `angle` from level. */
export const jibPoint = (angle, r) => ({ x: JIB.x + r * round6(Math.cos(angle)), y: JIB.y + r * round6(Math.sin(angle)) });

/** Where the jib at `angle` first (from the hinge) touches `rect`: { x, y, r }, or null. */
export function jibTouches(angle, rect) {
  const cos = round6(Math.cos(angle));
  const sin = round6(Math.sin(angle));
  const reach = JIB.half * JIB.half;
  for (let r = 0; r <= JIB.length; r += 16) {
    const x = JIB.x + r * cos;
    const y = JIB.y + r * sin;
    const dx = x - Math.max(rect.left, Math.min(x, rect.right));
    const dy = y - Math.max(rect.top, Math.min(y, rect.bottom));
    if (dx * dx + dy * dy <= reach) return { x, y, r };
  }
  return null;
}

/** One step of the crane, `clock` frames into play. It starts to go at `at`, or once `hold` lets it. */
export function moveJib(j, clock, events, at = JIB.at, hold = false) {
  if (j.mode === 'up') {
    if (clock < at || hold) return;
    j.mode = 'warn';
    j.t = 0;
    events.push({ type: 'cranewarn', x: JIB.x, y: JIB.y, frames: JIB.warn });
    return;
  }
  j.t++;
  if (j.mode === 'warn') {
    if (j.t < JIB.warn) return;
    j.mode = 'fall';
    j.t = 0;
    events.push({ type: 'cranefall', x: JIB.x, y: JIB.y });
    return;
  }
  if (j.mode !== 'fall') return;
  j.vel += JIB.accel * round6(Math.cos(j.angle));
  j.angle = Math.min(JIB.max, j.angle + j.vel);
}
