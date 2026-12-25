// How a fighter with a 3D model gets out of the way, and up over an edge: rolling along the floor (or
// sliding, or turning on his toes, whichever is his way), slipping an attack in the air, hanging by both
// hands, and pulling himself up knee first. anim3d.js's Animator asks it for its targets in those states.
// Pure (no DOM, clock or randomness) and cosmetic: it only reads the fighter.
//
// Legs and arms are keyed as in airborne.js: `lead` and `trail` legs (angle, and how far the knee folds),
// `fore` (the far arm) and `rear` (the near one), angles 0 forward, π/2 down. `turn` is head over heels,
// `spin` round upright, both in radians.
import { through } from './curve.js';

const PI = Math.PI;
const DOWN = PI / 2;
const TAU = PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Ways to go along the floor, over the length of a roll (0 to 1). He covers the ground in the first two thirds. */
export const ROLL = {
  // Hands down, over a shoulder and round in a ball, and up off the front foot.
  tumble: [
    [0, { lead: DOWN - 0.6, leadK: 1.5, trail: DOWN + 0.35, trailK: 1.1, toe: 0, fore: -0.1, foreK: 0.4, foreO: 0.2, rear: 0.35, rearK: 0.4, rearO: 0.2, lean: 0.8, nod: 0.1, turn: 0.1, spin: 0 }],
    [0.1, { lead: DOWN + 0.05, leadK: 0.9, trail: DOWN + 0.6, trailK: 0.35, toe: -0.6, fore: -0.3, foreK: 0.5, foreO: 0.2, rear: -0.1, rearK: 0.5, rearO: 0.2, lean: 1.2, nod: 0.5, turn: 0.75, spin: 0 }],
    [0.27, { lead: DOWN - 0.95, leadK: 2.25, trail: DOWN - 0.8, trailK: 2.25, toe: -0.3, fore: 0.7, foreK: 1.1, foreO: 0.15, rear: 0.9, rearK: 1.1, rearO: 0.15, lean: 1.45, nod: 0.55, turn: 2.3, spin: 0 }],
    [0.52, { lead: DOWN - 0.95, leadK: 2.25, trail: DOWN - 0.8, trailK: 2.25, toe: -0.3, fore: 0.7, foreK: 1.1, foreO: 0.15, rear: 0.9, rearK: 1.1, rearO: 0.15, lean: 1.4, nod: 0.5, turn: 4.6, spin: 0 }],
    [0.68, { lead: DOWN - 0.75, leadK: 1.75, trail: DOWN - 0.35, trailK: 2.2, toe: 0, fore: -0.2, foreK: 0.6, foreO: 0.35, rear: 0.4, rearK: 0.9, rearO: 0.3, lean: 1.05, nod: 0.1, turn: 5.85, spin: 0 }],
    [0.82, { lead: DOWN - 0.8, leadK: 1.75, trail: DOWN + 0.05, trailK: 1.85, toe: 0, fore: 0.1, foreK: 0.7, foreO: 0.45, rear: 1.0, rearK: 0.8, rearO: 0.4, lean: 0.65, nod: -0.1, turn: TAU, spin: 0 }],
    [1, { lead: DOWN - 0.4, leadK: 0.95, trail: DOWN + 0.3, trailK: 0.9, toe: 0, fore: 0.3, foreK: 1.4, foreO: 0.3, rear: 1.0, rearK: 1.3, rearO: 0.3, lean: 0.25, nod: 0, turn: TAU, spin: 0 }],
  ],
  // Feet first, like into a base: down on one hip with the front leg out, and up again off it.
  slide: [
    [0, { lead: DOWN - 0.7, leadK: 0.9, trail: DOWN + 0.35, trailK: 1.0, toe: 0.2, fore: 0.3, foreK: 0.9, foreO: 0.3, rear: DOWN + 0.5, rearK: 0.8, rearO: 0.3, lean: 0.1, nod: 0, turn: 0, spin: 0 }],
    [0.13, { lead: DOWN - 1.15, leadK: 0.35, trail: DOWN - 0.45, trailK: 1.7, toe: 0.35, fore: 0.1, foreK: 0.6, foreO: 0.4, rear: DOWN + 0.9, rearK: 0.4, rearO: 0.4, lean: -0.45, nod: 0.35, turn: 0, spin: 0 }],
    [0.28, { lead: DOWN - 1.42, leadK: 0.12, trail: DOWN - 1.0, trailK: 2.2, toe: 0.4, fore: 0.05, foreK: 0.4, foreO: 0.5, rear: DOWN + 1.2, rearK: 0.3, rearO: 0.45, lean: -0.95, nod: 0.8, turn: 0, spin: 0 }],
    [0.6, { lead: DOWN - 1.22, leadK: 0.3, trail: DOWN - 0.8, trailK: 2.2, toe: 0.15, fore: -0.75, foreK: 0.3, foreO: 0.7, rear: DOWN + 1.0, rearK: 0.4, rearO: 0.45, lean: -0.5, nod: 0.45, turn: 0, spin: 0 }],
    [0.8, { lead: DOWN - 0.95, leadK: 1.4, trail: DOWN - 0.35, trailK: 2.1, toe: 0, fore: 0.2, foreK: 0.7, foreO: 0.4, rear: DOWN + 0.4, rearK: 0.6, rearO: 0.4, lean: 0.25, nod: 0, turn: 0, spin: 0 }],
    [1, { lead: DOWN - 0.4, leadK: 0.95, trail: DOWN + 0.3, trailK: 0.9, toe: 0, fore: 0.4, foreK: 1.2, foreO: 0.3, rear: 1.2, rearK: 1.1, rearO: 0.3, lean: 0.25, nod: 0, turn: 0, spin: 0 }],
  ],
  // No rolling about on the floor: once round on his toes, a hand to his hat.
  twirl: [
    [0, { lead: DOWN - 0.35, leadK: 0.8, trail: DOWN + 0.35, trailK: 0.5, toe: -0.3, fore: -0.4, foreK: 0.9, foreO: 0.4, rear: DOWN + 0.5, rearK: 0.6, rearO: 0.5, lean: 0.2, nod: 0.05, turn: 0, spin: 0.15 }],
    [0.16, { lead: DOWN - 0.6, leadK: 1.8, trail: DOWN + 0.08, trailK: 0.12, toe: -0.85, fore: -DOWN + 0.25, foreK: 0.5, foreO: 0.35, rear: DOWN + 0.6, rearK: 0.5, rearO: 0.8, lean: 0.16, nod: 0.05, turn: 0, spin: 1.5 }],
    [0.52, { lead: DOWN - 0.6, leadK: 1.8, trail: DOWN + 0.08, trailK: 0.12, toe: -0.85, fore: -DOWN + 0.25, foreK: 0.5, foreO: 0.35, rear: DOWN + 0.6, rearK: 0.5, rearO: 0.8, lean: 0.14, nod: 0.05, turn: 0, spin: 4.9 }],
    [0.76, { lead: DOWN - 0.45, leadK: 0.9, trail: DOWN + 0.3, trailK: 0.6, toe: -0.2, fore: -DOWN + 0.4, foreK: 0.7, foreO: 0.4, rear: DOWN + 0.5, rearK: 0.6, rearO: 0.6, lean: 0.05, nod: 0, turn: 0, spin: TAU }],
    [1, { lead: DOWN - 0.25, leadK: 0.4, trail: DOWN + 0.25, trailK: 0.4, toe: 0, fore: 0.3, foreK: 1.2, foreO: 0.3, rear: DOWN + 0.2, rearK: 0.8, rearO: 0.3, lean: 0, nod: -0.05, turn: 0, spin: TAU }],
  ],
};

/** Slipping something in the air: curled up small and once round, then opening out. `tilt`: how far over he goes the way he is going. */
export const DODGE = [
  [0, { lead: DOWN - 0.6, leadK: 1.2, trail: DOWN + 0.1, trailK: 1.3, toe: -0.3, fore: 0.2, foreK: 1.2, foreO: 0.3, rear: 1.0, rearK: 1.2, rearO: 0.3, lean: 0.2, nod: 0.15, tilt: 0.1, spin: 0.2 }],
  [0.14, { lead: DOWN - 1.05, leadK: 1.95, trail: DOWN - 0.35, trailK: 2.0, toe: -0.4, fore: 0.45, foreK: 1.9, foreO: 0.1, rear: 0.75, rearK: 1.9, rearO: 0.1, lean: 0.4, nod: 0.3, tilt: 0.55, spin: 1.5 }],
  [0.46, { lead: DOWN - 0.95, leadK: 1.9, trail: DOWN - 0.15, trailK: 1.8, toe: -0.4, fore: 0.45, foreK: 1.85, foreO: 0.1, rear: 0.75, rearK: 1.85, rearO: 0.1, lean: 0.35, nod: 0.25, tilt: 0.5, spin: 5.0 }],
  [0.68, { lead: DOWN - 0.55, leadK: 0.8, trail: DOWN + 0.35, trailK: 0.9, toe: -0.2, fore: -0.25, foreK: 0.5, foreO: 0.7, rear: PI + 0.05, rearK: 0.5, rearO: 0.7, lean: 0.05, nod: 0.05, tilt: 0.15, spin: TAU }],
  [1, { lead: DOWN - 0.42, leadK: 0.6, trail: DOWN + 0.2, trailK: 1.0, toe: 0.1, fore: -0.5, foreK: 0.55, foreO: 0.6, rear: PI + 0.4, rearK: 0.6, rearO: 0.6, lean: 0.08, nod: 0.2, tilt: 0, spin: TAU }],
];

/**
 * Up over an edge, along the climb (0 to 1). Hips and feet from the corner he holds, up and in over the
 * floor (model units). The leading foot goes up on the edge and stays there; the other comes past it.
 * `under`: how much he still hangs where his arms put him (`under()`); `hold`: how much his hands are on the corner.
 */
export const CLIMB = [
  [0, { hipX: -0.45, hipY: -1.05, leadX: -0.3, leadY: -1.72, leadP: -0.9, trailX: -0.42, trailY: -1.76, trailP: -0.9, lean: 0.02, nod: -0.2, under: 1, hold: 1 }],
  [0.28, { hipX: -0.42, hipY: -0.7, leadX: -0.22, leadY: -1.0, leadP: -0.5, trailX: -0.5, trailY: -1.42, trailP: -1.0, lean: 0.12, nod: -0.25, under: 0.35, hold: 1 }],
  [0.52, { hipX: -0.24, hipY: -0.02, leadX: 0.12, leadY: 0.02, leadP: 0, trailX: -0.5, trailY: -0.72, trailP: -1.1, lean: 0.75, nod: -0.3, under: 0, hold: 1 }],
  [0.72, { hipX: 0.12, hipY: 0.48, leadX: 0.2, leadY: 0, leadP: 0, trailX: -0.2, trailY: 0.12, trailP: -0.9, lean: 0.85, nod: -0.3, under: 0, hold: 0.55 }],
  [0.88, { hipX: 0.38, hipY: 0.68, leadX: 0.2, leadY: 0, leadP: -0.25, trailX: 0.42, trailY: 0.16, trailP: -0.1, lean: 0.5, nod: -0.15, under: 0, hold: 0 }],
  [1, { hipX: 0.5, hipY: 0.8, leadX: 0.22, leadY: 0, leadP: -0.1, trailX: 0.72, trailY: 0, trailP: 0, lean: 0.25, nod: 0, under: 0, hold: 0 }],
];

/** Hanging: how he drops on to his arms (model units, steps), and how he swings. */
export const HANG = { drop: 0.24, settle: 5, bounce: 0.42, swing: 0.34, calm: 26, sway: 0.07, rate: 0.13 };

/** What a fighter has his own way: how he goes along the floor, and how much his back bends (a jug's hardly does). */
export const EVADE_STYLE = { roll: 'tumble', bend: 1 };

const split = (keys) => ({ keys: keys.map((k) => k[1]), times: keys.map((k) => k[0]) });
const ROLLS = Object.fromEntries(Object.entries(ROLL).map(([name, keys]) => [name, split(keys)]));
const [DODGES, CLIMBS] = [DODGE, CLIMB].map(split);

/** Rolling, `at` steps in. */
export function rolling(f, at, style = EVADE_STYLE) {
  const { keys, times } = ROLLS[style.roll];
  return through(keys, times, clamp(at / f.p.rollFrames, 0, 1));
}

/** Dodging in the air, `at` steps in: leaning the way he is going, and going round that way. */
export function dodging(f, at) {
  const p = through(DODGES.keys, DODGES.times, clamp(at / f.p.airDodgeFrames, 0, 1));
  const way = f.dodgeDir * f.facing;
  return { ...p, turn: p.tilt * way, spin: way < 0 ? -p.spin : p.spin };
}

/** Hanging for `age` steps: { above (still, of where he ends up), swing (radians, + back from the wall), fold (his knees) }. */
export function hanging(age) {
  const above = HANG.drop * Math.exp(-age / HANG.settle) * Math.cos(age * HANG.bounce);
  const wild = Math.exp(-age / HANG.calm);
  const swing = Math.sin(age * HANG.rate + 0.6) * (HANG.swing * wild + HANG.sway);
  return { above, swing: 0.1 + swing, fold: 0.3 + 0.25 * wild };
}

/** Where the hips of a `body` (anim3d.js's CHUD_BODY) hang from the corner, facing `turned` (radians) from it: [in, up] (negative). */
export function under(body, turned) {
  const out = 0.2 + body.breadth * 0.75; // his chest clear of the wall
  const across = out + body.breadth * Math.sin(turned); // from the shoulder that is further back
  const far = 1.3 * (body.arm[0] + body.arm[1]);
  return [-out, -clamp(Math.sqrt(Math.max(0, far * far - across * across)), 0.25, 0.6) - body.chest - body.shoulder];
}

/** Climbing, `k` of the way (0 to 1). */
export const climbing = (k) => through(CLIMBS.keys, CLIMBS.times, clamp(k, 0, 1));

/**
 * An arm of `upper` and `fore` from a shoulder to a hand `dx` forward and `dy` down of it, the elbow low
 * and behind, stretching if it must: { angle, bend, grow } as the Animator's channels have them (the angle as seen, before the lean).
 */
export function armTo(dx, dy, upper, fore) {
  const d = Math.sqrt(dx * dx + dy * dy);
  const grow = clamp(d / ((upper + fore) * 0.995), 1, 1.4);
  const [a, b] = [upper * grow, fore * grow];
  const bend = Math.acos(clamp((d * d - a * a - b * b) / (2 * a * b), -0.9, 1));
  const off = Math.atan2((a - b) * Math.sin(bend / 2), (a + b) * Math.cos(bend / 2));
  return { angle: Math.atan2(dy, dx) - off, bend, grow };
}
