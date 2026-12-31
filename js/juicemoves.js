// Hand-set key poses for Juice Boy's 3D moves (anim3d.js plays them; ?render=3d only), in the same
// format as chudmoves.js: each key is [phase, at, channels], placed on the move's own startup /
// active / recovery. He is a heavy full jug, so he coils further, throws his whole weight into a hit,
// over-swings and takes his time getting back. His belly spin turns him like a top and his flop is a
// real flop: `tip` tips the whole body forward about its middle and `flat` rests it on the floor.
// Pure data.
//
// Arm angles here are on screen (0 forward, π/2 down, −π/2 up, π back).
import { mirrorPose } from './anim3d.js';

const PI = Math.PI;
const F = 0;
const D = PI / 2;
const U = -PI / 2;
const B = PI;

/** His stance, and where a channel starts if a track doesn't set it first. */
export const GUARD = {
  armN: D - 0.15, bendN: 0.8, armF: D - 0.55, bendF: 0.95, growN: 1, growF: 1, outN: 0.55, outF: 0.45,
  fist: 1.1, yaw: D - 0.82, lean: 0.07, twist: -0.08, hipTwist: 0, sway: 0, nod: 0, hipX: 0, hipY: 0.84,
  footNx: -0.22, footNy: 0, footNp: 0, footFx: 0.24, footFy: 0, footFp: 0, sx: 1, sy: 1, rot: 0, tip: 0, flat: 0,
};
/** Somebody hugged up against the jug, their feet off the floor (juiceanim.js, grapple3d.js). */
const HOLD = {
  ...GUARD, armN: 0.35, bendN: 0.9, armF: 0.2, bendF: 0.9, outN: 0.5, outF: 0.5, fist: 0.8,
  lean: -0.16, twist: 0, nod: 0.05, hipX: 0.04, hipY: 0.82, footNx: -0.26, footFx: 0.3,
};
/** Going round with somebody by the ankles: leaning back against their weight, stepping round. */
const whirl = (at, turn, i) => ['w', at, {
  yaw: D - 0.1 - turn, lean: 0, sway: 0, hipY: 0.74, hipX: 0, twist: 0,
  footNx: i % 2 ? -0.24 : 0.24, footFx: i % 2 ? 0.24 : -0.24, footNy: i % 2 ? 0.1 : 0, footFy: i % 2 ? 0 : 0.1,
}];
const RELEASED = {
  ...GUARD, yaw: D - 0.1 - 3 * PI, lean: -0.3, hipY: 0.76, hipX: -0.12, footNx: 0.24, footFx: -0.24,
  armN: B + 0.1, bendN: 0.1, armF: B - 0.1, bendF: 0.1, growN: 1.3, growF: 1.3, fist: 0.1,
};
/** Loose in the air. */
const AIR = { ...GUARD, hipY: 0.906, footNx: -0.2, footNy: 0.2, footFx: 0.2, footFy: 0.13, footNp: -0.2, footFp: -0.4 };
const air = (keys) => [['w', 0, { ...AIR }], ...keys, ['r', 1, { ...AIR }]];
const SPUN = GUARD.yaw + PI * 2; // one full turn on from where he started

export const TRACKS = {
  // A big open-hand slap: the arm goes right back, then across.
  jab: [
    ['w', 0, {}],
    ['w', 0.6, { armN: B - 0.35, bendN: 0.7, outN: 0.9, twist: -0.55, lean: -0.1, hipX: -0.08, fist: 0.1 }],
    ['w', 1, { armN: F + 0.42, bendN: 0.12, outN: 0.75, growN: 1.25, twist: 0.4, hipTwist: 0.1, lean: 0.22, hipX: 0.16, footFx: 0.42, footNx: -0.24, armF: D + 0.2, yaw: D - 0.8 }],
    ['a', 1, {}],
    ['r', 0.35, { armN: F + 0.95, bendN: 0.7, growN: 1, twist: 0.45, lean: 0.26 }],
    ['r', 1, { ...GUARD }],
  ],
  // The haymaker: coils all the way round, lifts the front foot, and falls into it.
  side: [
    ['w', 0, {}],
    ['w', 0.35, { hipY: 0.77, hipX: -0.14, twist: -0.9, lean: -0.18, armN: B - 0.6, bendN: 1.1, outN: 0.75, armF: F + 0.25, bendF: 0.6, footNx: -0.42 }],
    ['w', 0.85, { hipY: 0.73, hipX: -0.2, twist: -1.2, lean: -0.26, armN: B - 0.2, bendN: 0.9, growN: 1.1, nod: 0.12, footFy: 0.16, footFx: 0.34 }],
    ['w', 1, { armN: F + 0.4, bendN: 0.02, growN: 1.5, outN: 0.75, fist: 1.25, twist: 0.45, hipTwist: 0.15, lean: 0.36, hipX: 0.32, hipY: 0.74, armF: B - 0.3, bendF: 0.8, outF: 0.75, footFx: 0.56, footFy: 0, footNx: -0.34, footNp: -0.7, nod: -0.1, yaw: D - 0.85 }],
    ['a', 1, { lean: 0.44, hipX: 0.37 }],
    ['r', 0.25, { armN: D - 0.6, bendN: 0.4, growN: 1.1, twist: 0.4, lean: 0.5, footNx: -0.22, footNy: 0.08 }],
    ['r', 0.6, { armN: D, bendN: 0.9, growN: 1, twist: 0.5, hipTwist: 0.15, lean: 0.24, hipY: 0.78, footNy: 0, footNp: 0 }],
    ['r', 1, { ...GUARD }],
  ],
  // The lid whack: sits right down, then springs up and drives the cap into whoever is above.
  up: [
    ['w', 0, {}],
    ['w', 0.55, { hipY: 0.66, lean: 0.35, armN: D + 0.2, bendN: 1.3, armF: D - 0.2, bendF: 1.3, outN: 0.8, outF: 0.8, nod: 0.3, sx: 1.12, sy: 0.88, footNx: -0.3, footFx: 0.3 }],
    ['w', 0.85, { hipY: 0.6, lean: 0.44, sx: 1.16, sy: 0.84 }],
    ['w', 1, { hipY: 0.99, lean: -0.24, hipX: 0.08, armN: D + 0.5, bendN: 0.15, armF: D + 0.3, bendF: 0.2, footNp: -0.8, footFp: -0.9, footNy: 0.07, footFy: 0.07, nod: -0.35, sx: 0.9, sy: 1.17 }],
    ['a', 1, { hipY: 1.02, footNy: 0.12, footFy: 0.12, lean: -0.3 }],
    ['r', 0.4, { hipY: 0.86, lean: -0.05, footNy: 0, footFy: 0, footNp: 0, footFp: 0, sx: 1, sy: 1, nod: 0 }],
    ['r', 0.6, { hipY: 0.74, lean: 0.16, sx: 1.09, sy: 0.92 }],
    ['r', 1, { ...GUARD }],
  ],
  // The sweep: drops his jug nearly to the floor and swings one leg out, then the other.
  down: [
    ['w', 0, {}],
    ['w', 0.7, { hipY: 0.54, lean: 0.25, twist: 0.55, armN: D + 0.4, bendN: 0.7, outN: 0.95, outF: 0.95, footNx: 0.14, footNy: 0.18, footFx: -0.3 }],
    ['w', 1, { hipY: 0.47, hipX: -0.14, lean: -0.22, twist: -0.6, footNx: 0.86, footNy: 0.05, footNp: 0.1, armF: D - 0.45, bendF: 0.2, growF: 1.2, armN: B - 0.8, bendN: 0.4, yaw: D - 0.95 }],
    ['a', 0.38, {}],
    ['a', 0.85, { footNx: 0.18, footNy: 0, footNp: 0, footFx: -0.86, footFy: 0.05, footFp: -0.5, hipX: 0.14, lean: 0.4, twist: 0.9, armN: F + 0.3, armF: B - 0.6, growF: 1 }],
    ['r', 0.25, { footFx: -0.72 }],
    ['r', 0.65, { hipY: 0.7, hipX: 0.02, footFx: -0.34, footFy: 0, footFp: 0, lean: 0.18, twist: 0.15 }],
    ['r', 1, { ...GUARD }],
  ],
  // The belly spin: winds back, then turns a full circle with both arms flung out.
  nair: air([
    ['w', 0.8, { yaw: GUARD.yaw - 0.9, armN: F + 0.5, bendN: 0.8, armF: B - 0.5, bendF: 0.8, twist: -0.5, sx: 1.06, sy: 0.95 }],
    ['w', 1, { yaw: GUARD.yaw, armN: F, bendN: 0.05, outN: 1.3, growN: 1.3, armF: B, bendF: 0.05, outF: 1.3, growF: 1.3, twist: 0, footNx: -0.42, footNy: 0.36, footFx: 0.42, footFy: 0.3, sx: 1.08, sy: 0.93 }],
    ['a', 0.5, { yaw: GUARD.yaw + PI }],
    ['a', 1, { yaw: SPUN }],
    ['r', 0.5, { yaw: SPUN + 0.35, armN: D - 0.2, bendN: 0.6, outN: 0.6, growN: 1, armF: D + 0.2, bendF: 0.6, outF: 0.6, growF: 1, sx: 1, sy: 1 }],
    ['r', 0.8, { yaw: SPUN }],
  ]).map(([phase, at, c]) => [phase, at, phase === 'r' && at === 1 ? { ...c, yaw: SPUN } : c]),
  // The heavy boot: leans right back and plants the sole in front.
  fair: air([
    ['w', 0.65, { hipX: -0.15, lean: 0.32, footNx: 0.14, footNy: 0.56, footNp: -0.2, footFx: 0.2, footFy: 0.35, armN: F + 0.45, bendN: 0.8, armF: F + 0.2 }],
    ['w', 1, { hipX: 0.16, lean: -0.46, footNx: 0.84, footNy: 0.42, footNp: 0.35, footFx: 0.12, footFy: 0.24, armN: B - 0.3, bendN: 0.2, growN: 1.15, armF: B + 0.2, bendF: 0.3, nod: 0.2 }],
    ['a', 1, { lean: -0.53 }],
    ['r', 0.45, { hipX: 0.05, lean: -0.2, footNx: 0.45, footNy: 0.35, armN: D + 0.6, growN: 1, armF: D + 1.0, nod: 0 }],
  ]),
  // The back kick, with all of him behind it.
  bair: air([
    ['w', 0.7, { lean: 0.1, twist: -0.5, footNx: -0.1, footNy: 0.55, footFy: 0.45, armN: D + 0.3, armF: F + 0.4 }],
    ['w', 1, { lean: 0.75, twist: 0.4, hipX: 0.12, footNx: -0.86, footNy: 0.56, footNp: -1.3, footFx: 0.22, footFy: 0.36, armN: F + 0.15, bendN: 0.4, armF: F - 0.35, bendF: 0.4, nod: -0.1 }],
    ['a', 1, {}],
    ['r', 0.45, { lean: 0.3, footNx: -0.4, footNy: 0.35, footNp: -0.6, twist: 0.1 }],
  ]),
  // Blow His Top: folds up and squeezes himself with both hands until his cap goes off like a cork (juicecork.js), which
  // stretches him out from end to end; then it lands on him again, crooked, and he pats it down.
  uair: air([
    ['w', 0.5, { hipY: 0.8, lean: 0.3, nod: 0.2, armN: D - 0.1, bendN: 1.9, outN: 0.95, armF: D - 0.75, bendF: 1.9, outF: 0.7, fist: 0.5, footNx: -0.16, footNy: 0.44, footNp: -0.1, footFx: 0.24, footFy: 0.4, footFp: 0.1, sx: 1.16, sy: 0.83 }],
    ['w', 0.85, { hipY: 0.77, lean: 0.36, sx: 1.27, sy: 0.72 }],
    ['w', 1, { hipY: 0.95, hipX: 0.02, lean: -0.1, nod: -0.1, armN: B - 0.42, bendN: 0.08, outN: 1.15, growN: 1.25, armF: F + 0.42, bendF: 0.08, outF: 1.15, growF: 1.25, fist: 0, footNx: -0.16, footNy: -0.02, footNp: -0.9, footFx: 0.18, footFy: -0.05, footFp: -1, sx: 0.86, sy: 1.18 }],
    ['a', 1, { sx: 0.92, sy: 1.09, lean: -0.16 }],
    ['r', 0.3, { hipY: 0.86, sx: 1.08, sy: 0.94, lean: 0.02, armN: B - 0.2, bendN: 0.5, armF: F + 0.2, bendF: 0.6, growN: 1, growF: 1, outN: 0.8, outF: 0.8, footNy: 0.26, footFy: 0.2, footNp: -0.4, footFp: -0.5 }],
    ['r', 0.5, { armF: U + 0.25, bendF: 0.75, sx: 1.1, sy: 0.9, hipY: 0.84, armN: D - 0.15, bendN: 0.8 }],
    ['r', 0.68, { armF: U + 0.05, bendF: 1.05, sx: 0.98, sy: 1.02 }],
  ]),
  // The anvil stomp: pulls his knees up to the jug, then drives both sneakers down.
  dair: air([
    ['w', 0.75, { footNx: -0.22, footNy: 0.65, footFx: 0.14, footFy: 0.58, armN: U - 0.55, bendN: 0.8, armF: U + 0.5, bendF: 0.8, lean: 0.2, sx: 1.1, sy: 0.9 }],
    ['w', 1, { footNx: -0.14, footNy: -0.22, footNp: 0, footFx: 0.12, footFy: -0.2, footFp: 0, hipY: 0.97, armN: U - 0.65, bendN: 0.2, armF: U + 0.65, bendF: 0.2, outN: 0.75, outF: 0.75, lean: -0.05, sx: 0.9, sy: 1.14 }],
    ['a', 1, {}],
    ['r', 0.5, { footNy: 0.1, footFy: 0.05, sx: 1, sy: 1 }],
  ]),
  // The juice splash: hauls both hands back, then shoves them out with his whole body.
  nspecial: [
    ['w', 0, {}],
    ['w', 0.55, { armN: D + 0.9, bendN: 2.0, armF: D + 0.7, bendF: 2.0, lean: -0.24, hipX: -0.14, hipY: 0.76, nod: 0.15, footNx: -0.42, sx: 1.07, sy: 0.94 }],
    ['w', 0.9, { lean: -0.32, tip: -0.12, hipX: -0.18, sx: 1.11, sy: 0.91 }],
    ['w', 1, { armN: F - 0.02, bendN: 0.1, armF: F + 0.12, bendF: 0.15, growN: 1.35, growF: 1.35, outN: 0.55, outF: 0.35, fist: 0.1, lean: 0.38, hipX: 0.2, hipY: 0.78, footFx: 0.5, footNx: -0.3, footNp: -0.6, tip: 0.12, yaw: D - 0.6, sx: 0.96, sy: 1.04 }],
    ['a', 1, {}],
    ['r', 0.3, { lean: 0.08, hipX: 0, tip: 0, armN: F + 0.35, bendN: 0.6, armF: F + 0.5, bendF: 0.7, growN: 1, growF: 1 }],
    ['r', 1, { ...GUARD }],
  ],
  // The Gusher: braces wide, rears back, then throws the jug forward and blasts from the mouth.
  nspecialFull: [
    ['w', 0, {}],
    ['w', 0.6, { lean: -0.34, tip: -0.3, hipY: 0.72, armN: D + 0.4, bendN: 1.3, armF: D - 0.1, bendF: 1.3, footNx: -0.42, footFx: 0.44, sx: 1.14, sy: 0.89, yaw: D - 0.55 }],
    ['w', 1, { lean: 0.3, tip: 0.2, hipY: 0.76, armN: B - 0.45, bendN: 0.2, armF: B - 0.15, bendF: 0.2, outN: 0.85, outF: 0.85, nod: -0.2, yaw: D - 0.4, sx: 0.95, sy: 1.03 }],
    ['a', 1, { lean: 0.12, tip: 0.04, hipX: -0.16 }],
    ['r', 0.3, { hipX: -0.2, tip: -0.12, lean: -0.1 }],
    ['r', 1, { ...GUARD }],
  ],
  // The belly barge: only the top half, so his legs keep charging under it.
  sspecial: [
    ['w', 0, { lean: 0.05 }],
    ['w', 0.6, { lean: 0.36, hipX: -0.12, armN: F + 0.4, bendN: 1.6, armF: F + 0.2, bendF: 1.6, tip: -0.1, nod: 0.1, sx: 1, sy: 1 }],
    ['w', 1, { lean: -0.3, hipX: 0.22, tip: 0.14, armN: B - 0.45, bendN: 0.3, armF: B - 0.15, bendF: 0.3, outN: 0.85, outF: 0.85, nod: -0.1, yaw: D - 0.6, sx: 1.07, sy: 0.96 }],
    ['a', 1, { lean: -0.38, tip: 0.2 }],
    ['r', 0.45, { lean: 0.18, tip: 0, hipX: 0, armN: D - 0.3, armF: D + 0.5, bendN: 1.0, bendF: 1.0, sx: 1, sy: 1 }],
    ['r', 1, { lean: 0.05 }],
  ],
  // The juice jet: squashes, then rides it up with arms and legs dangling.
  uspecial: [
    ['w', 0, {}],
    ['w', 0.8, { hipY: 0.64, lean: 0.2, armN: D + 0.3, bendN: 1.2, armF: D - 0.1, bendF: 1.2, sx: 1.15, sy: 0.85, nod: 0.2 }],
    ['w', 1, { hipY: 0.93, lean: -0.06, armN: U - 1.25, armF: U + 0.9, bendN: 0.25, bendF: 0.25, outN: 0.8, outF: 0.8, growN: 1.2, growF: 1.2, footNx: 0.2, footNy: 0.08, footNp: -0.8, footFx: -0.2, footFy: -0.02, footFp: -0.9, sx: 0.9, sy: 1.14, nod: -0.3 }],
    ['a', 1, {}],
    ['r', 0.5, { sx: 1, sy: 1, armN: U - 1.6, armF: U + 1.3, growN: 1, growF: 1, footNy: 0.2, footFy: 0.1, nod: 0 }],
    ['r', 1, { ...AIR }],
  ],
  // The belly flop: rears back at the top of the hop, then falls flat on his face.
  dspecial: [
    ['w', 0, { ...AIR }],
    ['w', 0.4, { lean: -0.2, tip: -0.4, armN: U + 0.5, bendN: 0.4, armF: U - 0.1, bendF: 0.4, footNx: 0.3, footNy: 0.34, footFy: 0.3, nod: 0.1 }],
    ['w', 1, { lean: 0, tip: PI / 2, armN: U - 0.25, bendN: 0.15, armF: U + 0.3, bendF: 0.15, growN: 1.2, growF: 1.2, outN: 1.15, outF: 1.15, footNx: 0.3, footNy: 0.3, footFx: -0.3, footFy: 0.36, fist: 0.1, yaw: D - 0.55 }],
    ['r', 1, {}],
  ],
  // Flat on the floor in the shockwave, then pushes himself back up.
  dspecialLand: [
    ['w', 0, { ...GUARD, tip: PI / 2, flat: 1, lean: 0, armN: U - 0.25, armF: U + 0.3, bendN: 0.1, bendF: 0.1, outN: 1.3, outF: 1.3, footNx: 0.46, footFx: -0.46, footNy: 0.1, footFy: 0.1, yaw: D - 0.55, sx: 1.2, sy: 0.86 }],
    ['a', 1, { sx: 1.14, sy: 0.9 }],
    ['r', 0.25, { tip: PI / 2 - 0.2, sx: 1, sy: 1, footNy: 0.3, footFy: 0.25 }],
    ['r', 0.5, { tip: 0.75, flat: 0.7, armN: D - 0.7, armF: D - 0.3, bendN: 0.2, bendF: 0.2, outN: 0.7, outF: 0.7 }],
    ['r', 0.75, { tip: 0.08, flat: 0, hipY: 0.7, footNx: 0.3, footFx: -0.32, footNy: 0, footFy: 0, yaw: GUARD.yaw }],
    ['r', 1, { ...GUARD }],
  ],
  // Off the ledge: swings the cap round in front of him.
  ledgeAttack: [
    ['w', 0, {}],
    ['w', 0.7, { lean: -0.3, tip: -0.3, twist: -0.8, hipY: 0.72, armN: D - 0.6, bendN: 0.9, armF: F + 0.3 }],
    ['w', 1, { lean: 0.45, tip: 0.55, twist: 0.7, hipX: 0.2, hipY: 0.76, armN: B - 0.4, bendN: 0.2, armF: B, bendF: 0.3, outN: 0.8, footFx: 0.45 }],
    ['a', 1, { tip: 0.65 }],
    ['r', 0.5, { lean: 0.2, tip: 0.1, twist: 0.3, armN: D, armF: D - 0.3 }],
    ['r', 1, { ...GUARD }],
  ],
  // A two-armed hug.
  grab: [
    ['w', 0, {}],
    ['w', 0.6, { armN: D + 0.3, bendN: 0.3, outN: 1.2, armF: D - 0.2, bendF: 0.3, outF: 1.2, lean: -0.15, hipX: -0.1, twist: 0 }],
    ['w', 1, { armN: F + 0.75, bendN: 0.3, armF: F + 0.25, bendF: 0.35, outN: 0.35, outF: 0.2, growN: 1.3, growF: 1.3, fist: 0.1, lean: 0.35, hipX: 0.24, hipY: 0.76, footFx: 0.48, footNx: -0.3, footNp: -0.5 }],
    ['a', 1, {}],
    ['r', 0.4, { armN: F + 0.9, armF: F + 0.6, lean: 0.25, growN: 1, growF: 1 }],
    ['r', 1, { ...GUARD }],
  ],
  // His hands go to whoever he holds by themselves (grapple3d.js); these set the body, and the arms
  // only for after he lets go. The pummel: a squeeze and a bonk off the belly.
  pummel: [
    ['w', 0, { ...HOLD }],
    ['w', 0.6, { lean: 0.16, hipX: -0.16, hipY: 0.78, sx: 1.05, sy: 0.96 }],
    ['w', 1, { lean: -0.36, hipX: 0.24, hipY: 0.84, sx: 0.95, sy: 1.05 }],
    ['a', 1, {}],
    ['r', 0.4, { hipX: 0, sx: 1.03, sy: 0.98 }],
    ['r', 1, { ...HOLD, sx: 1, sy: 1 }],
  ],
  // The press: gets under them, straightens up with them over the cap, rocks back and throws.
  fthrow: [
    ['w', 0, { ...HOLD }],
    ['w', 0.25, { hipY: 0.64, lean: 0.3, sx: 1.08, sy: 0.93, footNx: -0.34, footFx: 0.36 }],
    ['w', 0.57, { hipY: 0.9, lean: -0.08, sx: 0.97, sy: 1.04, armN: U - 0.2, armF: U + 0.2 }],
    ['w', 0.75, { hipY: 0.8, hipX: -0.18, lean: -0.26, tip: -0.1, armN: U - 0.5, armF: U - 0.2, footFx: 0.3, footFy: 0.14 }],
    ['w', 1, { hipY: 0.8, hipX: 0.24, lean: 0.36, tip: 0.1, armN: F - 0.4, bendN: 0.1, armF: F - 0.55, bendF: 0.1, growN: 1.3, growF: 1.3, fist: 0.1, footFx: 0.54, footFy: 0, footNx: -0.34, footNp: -0.7 }],
    ['a', 1, { lean: 0.5, tip: 0.16 }],
    ['r', 0.35, { armN: D - 0.6, armF: D - 0.9, bendN: 0.4, bendF: 0.4, growN: 1, growF: 1, lean: 0.4, tip: 0.04, hipY: 0.74 }],
    ['r', 1, { ...GUARD }],
  ],
  // The giant swing.
  bthrow: [
    ['w', 0, { ...HOLD }],
    ['w', 0.12, { hipY: 0.66, lean: 0.5, hipX: 0.06 }],
    ['w', 0.28, { hipY: 0.74, lean: -0.1, hipX: -0.08, yaw: D - 0.1 }],
    ...[[0.4, 0.25], [0.4875, 0.5], [0.5625, 0.75], [0.625, 1], [0.6875, 1.25], [0.7425, 1.5], [0.7925, 1.75], [0.84, 2],
      [0.8825, 2.25], [0.925, 2.5], [0.9625, 2.75]].map(([at, halves], i) => whirl(at, halves * PI, i)),
    ['w', 1, RELEASED],
    // (Turned round, and dizzy for a moment.)
    ['a', 0, mirrorPose({ ...RELEASED })],
    ['a', 1, { lean: 0.36 }],
    ['r', 0.3, { yaw: 2 * PI + D - 0.55, armN: F + 0.5, armF: F + 0.2, growN: 1, growF: 1, lean: 0.24, sway: 0.2, hipX: 0.1 }],
    ['r', 0.5, { sway: -0.22, hipX: -0.1, lean: 0.05, armN: D - 0.5, armF: D - 0.8, bendN: 0.6, bendF: 0.6 }],
    ['r', 0.75, { sway: 0.12, hipX: 0.05 }],
    ['r', 1, { ...GUARD, yaw: GUARD.yaw + 2 * PI }],
  ],
  // The pop: sits right down with them, then up off the belly.
  uthrow: [
    ['w', 0, { ...HOLD }],
    ['w', 0.42, { hipY: 0.56, lean: 0.12, sx: 1.16, sy: 0.85, footNx: -0.36, footFx: 0.38, nod: 0.1 }],
    ['w', 0.67, { hipY: 0.84, lean: -0.12, sx: 0.96, sy: 1.06 }],
    ['w', 1, { hipY: 1.0, hipX: 0.12, lean: -0.3, tip: -0.08, sx: 0.88, sy: 1.18, armN: U - 0.1, bendN: 0.1, armF: U + 0.25, bendF: 0.1, growN: 1.25, growF: 1.25, fist: 0, footNp: -0.8, footFp: -0.8, footNy: 0.08, footFy: 0.08 }],
    ['a', 1, {}],
    ['r', 0.35, { hipY: 0.76, sx: 1.1, sy: 0.92, footNy: 0, footFy: 0, footNp: 0, footFp: 0, lean: 0, tip: 0, armN: U + 0.7, armF: U + 0.9, growN: 1, growF: 1 }],
    ['r', 1, { ...GUARD }],
  ],
  // The slam: overhead, a beat, and down with all his weight behind it.
  dthrow: [
    ['w', 0, { ...HOLD }],
    ['w', 0.21, { hipY: 0.64, lean: 0.3, sx: 1.08, sy: 0.93 }],
    ['w', 0.46, { hipY: 0.9, lean: -0.1, sx: 0.97, sy: 1.04, armN: U - 0.1, armF: U + 0.2 }],
    ['w', 0.64, { hipY: 0.98, lean: -0.3, hipX: -0.08, footNp: -0.6, footFp: -0.6, footNy: 0.05, footFy: 0.05, sx: 0.93, sy: 1.09 }],
    ['w', 1, { hipY: 0.52, hipX: 0.14, lean: 0.72, tip: 0.24, armN: D - 0.55, bendN: 0.1, armF: D - 0.7, bendF: 0.1, growN: 1.3, growF: 1.3, fist: 0.2, footNx: -0.4, footFx: 0.48, footNy: 0, footFy: 0, footNp: -0.4, footFp: 0, sx: 1.12, sy: 0.88 }],
    ['a', 1, {}],
    ['r', 0.4, { hipY: 0.62, lean: 0.5, tip: 0.1, sx: 1.02, sy: 0.98, growN: 1, growF: 1 }],
    ['r', 1, { ...GUARD }],
  ],
};
// Splashdown, his super: pumps himself up, goes off like a bottle rocket, and comes down out of the
// clouds hugging his knees. Then he sits there until his head has stopped going round.
TRACKS.super = [
  ['w', 0, {}],
  ['w', 0.25, { hipY: 0.62, lean: 0.24, armN: D + 0.3, bendN: 1.2, armF: D - 0.1, bendF: 1.2, outN: 0.8, outF: 0.8, sx: 1.18, sy: 0.84, nod: 0.2, footNx: -0.3, footFx: 0.3 }],
  ['w', 0.4, { hipY: 0.68, lean: 0.1, sx: 1.08, sy: 0.93 }],
  ['w', 0.6, { hipY: 0.52, lean: 0.3, sx: 1.32, sy: 0.72, nod: 0.3, armN: D + 0.6, armF: D + 0.2 }],
  ['w', 0.7, { hipY: 0.96, lean: 0, armN: D + 0.35, bendN: 0.08, armF: D - 0.2, bendF: 0.08, outN: 0.35, outF: 0.35, growN: 1.15, growF: 1.15, footNx: -0.08, footNy: 0.05, footNp: -1.1, footFx: 0.08, footFy: 0.02, footFp: -1.1, sx: 0.8, sy: 1.28, nod: -0.4 }],
  ['w', 1, {}],
  ['a', 0.05, { hipY: 0.86, lean: 0.3, armN: F + 0.75, bendN: 1.3, armF: F + 0.55, bendF: 1.4, outN: 0.9, outF: 0.7, growN: 1.1, growF: 1.1, footNx: 0.2, footNy: 0.5, footNp: 0.2, footFx: 0.34, footFy: 0.44, footFp: 0.2, sx: 1.08, sy: 0.94, nod: 0.1, rot: 0 }],
  ['a', 0.6, { rot: PI * 2 }],
  ['r', 1, {}],
];
const SAT = { hipY: 0.4, lean: -0.05, footNx: 0.42, footNy: 0.02, footNp: 0.5, footFx: 0.5, footFy: 0.02, footFp: 0.5, armN: D + 0.75, bendN: 0.25, armF: D - 0.85, bendF: 0.5, outN: 0.7, outF: 0.6 };
TRACKS.superLand = [
  ['w', 0, { ...GUARD, ...SAT, hipY: 0.36, footNy: 0.3, footFy: 0.26, armN: U - 0.9, armF: U + 0.6, outN: 1.2, outF: 1.2, growN: 1.2, growF: 1.2, sx: 1.42, sy: 0.6, rot: 0 }],
  ['a', 1, { sx: 1.34, sy: 0.66 }],
  ['r', 0.08, { hipY: 0.52, sx: 0.88, sy: 1.14, footNy: 0.2, footFy: 0.18 }], // he bounces, once
  ['r', 0.17, { ...SAT, growN: 1, growF: 1, sx: 1.14, sy: 0.88 }],
  ['r', 0.26, { sx: 1, sy: 1, sway: 0.16, nod: 0.12 }],
  ['r', 0.42, { sway: -0.16, nod: -0.1 }],
  ['r', 0.58, { sway: 0.1, nod: 0.14 }],
  ['r', 0.72, { sway: 0, nod: 0.1, hipY: 0.44, lean: 0.3, armN: D + 0.1, armF: D - 0.5, bendN: 0.2, bendF: 0.2 }], // hands to the floor, and up
  ['r', 0.86, { hipY: 0.68, lean: 0.34, footNx: -0.24, footNy: 0, footNp: 0, footFx: 0.26, footFy: 0, footFp: 0 }],
  ['r', 1, { ...GUARD }],
];
/** For anim3d.js's movePose. */
export const JUICE_MOVES = { tracks: TRACKS, guard: GUARD, hold: HOLD };
