// Hand-set key poses for Chud's 3D moves (anim3d.js plays them; ?render=3d only). Each move is a short
// timeline: wind up against the strike, drive the whole body through it, hold the extension, follow
// through and settle back to guard. Times are placed on the move's own startup / active / recovery,
// so the strike always lands on the frame the hitbox does. Pure data.
//
// Channels are the Animator's. Arm angles here are on screen (0 forward, π/2 down, −π/2 up, π back).
import { mirrorPose } from './anim3d.js';
import { timingOf } from './figure.js';

const PI = Math.PI;
const F = 0;
const D = PI / 2;
const U = -PI / 2;
const B = PI;

const GUARD = {
  armN: 0.25, bendN: 2.25, armF: 0.02, bendF: 2.05, growN: 1, growF: 1, outN: 0.2, outF: 0.2,
  fist: 1.1, yaw: D - 0.35, lean: 0.08, twist: -0.1, hipTwist: 0, sway: 0, nod: 0, hipX: 0, hipY: 0.86,
  footNx: 0.22, footNy: 0, footNp: 0, footFx: -0.26, footFy: 0, footFp: 0,
};
/** Somebody by the collar: braced against their weight, leaning back a little. */
const HOLD = {
  ...GUARD, armN: 0.1, bendN: 0.9, armF: -0.05, bendF: 0.9, outN: 0.35, outF: 0.35, fist: 1.2,
  lean: 0.06, twist: 0, nod: 0.05, hipX: -0.02, hipY: 0.79, footNx: 0.32, footFx: -0.34, footFp: -0.2,
};
const AIR = { ...GUARD, hipY: 0.906, footNx: 0.18, footNy: 0.18, footFx: -0.2, footFy: 0.1, footNp: -0.2, footFp: -0.4 };

// Each key: [phase, at, channels]. phase 'w' wind-up, 'a' active, 'r' recovery; `at` 0–1 within it.
// A key keeps whatever the one before it set. 'w' 1 is the frame the hit comes out.
const jab = [
  ['w', 0, {}],
  ['w', 0.6, { armN: D + 0.45, bendN: 2.15, twist: -0.4, hipX: -0.05, hipY: 0.83 }],
  ['w', 1, { armN: F - 0.03, bendN: 0.05, growN: 1.2, outN: 0.18, twist: 0.45, lean: 0.2, hipX: 0.14, armF: D + 0.1, bendF: 2.2, footFp: -0.45, footNx: 0.32 }],
  ['a', 1, {}],
  ['r', 0.35, { armN: 0.25, bendN: 0.6, growN: 1, twist: 0.45 }],
  ['r', 1, { ...GUARD }],
];

export const TRACKS = {
  jab,
  // The haymaker: sinks and coils away, then everything unwinds into one long arm.
  side: [
    ['w', 0, {}],
    ['w', 0.4, { hipY: 0.77, hipX: -0.14, twist: -0.85, lean: -0.05, armN: D + 0.9, bendN: 1.3, outN: 0.45, armF: 0.1, bendF: 0.55, growF: 1.05, footNx: 0.12, footFx: -0.46 }],
    ['w', 0.8, { hipY: 0.73, hipX: -0.2, twist: -1.15, armN: B - 0.15, bendN: 1.25, nod: 0.08 }],
    ['w', 1, { armN: F, bendN: 0.02, growN: 1.3, outN: 0.2, twist: 0.55, hipTwist: 0.3, lean: 0.45, hipX: 0.28, hipY: 0.75, armF: B - 0.45, bendF: 0.9, outF: 0.6, footNx: 0.5, footFx: -0.36, footFp: -0.7, nod: -0.05 }],
    ['a', 1, { lean: 0.52, hipX: 0.3 }],
    ['r', 0.3, { armN: 0.85, bendN: 0.55, growN: 1.05, twist: 0.8, lean: 0.55, armF: B - 0.2 }],
    ['r', 0.65, { armN: D - 0.4, bendN: 1.2, growN: 1, twist: 0.45, hipTwist: 0.15, lean: 0.25, hipY: 0.8, footNx: 0.45, footFp: -0.2 }],
    ['r', 1, { ...GUARD }],
  ],
  // The uppercut: drops under it, then drives up off the back toe.
  up: [
    ['w', 0, {}],
    ['w', 0.5, { hipY: 0.68, lean: 0.35, twist: -0.6, armN: D + 0.35, bendN: 1.2, hipX: -0.06, armF: D - 0.9, footNx: 0.34, footFx: -0.34, nod: 0.12 }],
    ['w', 0.82, { hipY: 0.64, armN: D + 0.3, bendN: 1.5, twist: -0.75 }],
    ['w', 1, { armN: U + 0.2, bendN: 0.2, growN: 1.3, outN: 0.25, hipY: 0.93, hipX: 0.12, lean: -0.2, twist: 0.4, armF: D + 0.6, bendF: 1.4, footFp: -0.9, footFy: 0.04, nod: -0.3 }],
    ['a', 1, { armN: U - 0.2, lean: -0.32 }],
    ['r', 0.35, { armN: U + 0.8, bendN: 0.9, growN: 1.05, lean: -0.15, hipY: 0.88, twist: 0.45 }],
    ['r', 0.65, { armN: F + 0.5, bendN: 1.6, growN: 1, hipY: 0.8, lean: 0.15, footFy: 0, footFp: 0 }],
    ['r', 1, { ...GUARD }],
  ],
  // The sweep: one long low leg out front, then the other out behind.
  down: [
    ['w', 0, {}],
    ['w', 0.65, { hipY: 0.55, lean: 0.35, twist: 0.5, armN: D + 0.6, bendN: 1.0, footNx: 0.15, footNy: 0.12 }],
    ['w', 1, { hipY: 0.47, hipX: -0.14, lean: -0.1, twist: -0.6, footNx: 0.82, footNy: 0.04, footNp: 0.15, footFx: -0.3, armF: D - 0.15, bendF: 0.2, growF: 1.2, armN: B - 0.5, bendN: 0.5, outN: 0.6 }],
    ['a', 0.38, {}],
    ['a', 0.85, { footNx: 0.16, footNy: 0, footNp: 0, footFx: -0.86, footFy: 0.04, footFp: -0.5, hipX: 0.14, lean: 0.4, twist: 0.9, armN: F + 0.3, bendN: 0.4, armF: B - 0.6, growF: 1 }],
    ['r', 0.25, { footFx: -0.7 }],
    ['r', 0.65, { hipY: 0.72, hipX: 0.02, footFx: -0.34, footFy: 0, footFp: 0, lean: 0.18, twist: 0.2 }],
    ['r', 1, { ...GUARD }],
  ],
  nspecial: [
    ['w', 0, {}],
    ['w', 0.75, { armN: D + 0.9, bendN: 2.1, armF: D + 0.75, bendF: 2.1, twist: -0.6, hipX: -0.14, hipY: 0.77, lean: -0.12, footFx: -0.4 }],
    ['w', 1, { armN: F - 0.05, bendN: 0.12, growN: 1.2, armF: F + 0.08, bendF: 0.18, growF: 1.2, outN: 0.02, outF: 0.02, twist: 0.1, hipX: 0.2, hipY: 0.79, lean: 0.3, footNx: 0.52, footFp: -0.6 }],
    ['a', 1, {}],
    ['r', 0.25, { lean: 0.02, hipX: 0.04, armN: 0.3, bendN: 0.6, armF: 0.45, bendF: 0.7, growN: 1, growF: 1 }],
    ['r', 1, { ...GUARD }],
  ],
  grab: [
    ['w', 0, {}],
    ['w', 0.6, { armN: D + 0.3, bendN: 1.6, armF: D + 0.1, bendF: 1.6, hipX: -0.1, lean: -0.08, twist: 0 }],
    ['w', 1, { armN: F - 0.1, bendN: 0.25, armF: F + 0.15, bendF: 0.35, growN: 1.15, growF: 1.15, fist: 0.1, lean: 0.38, hipX: 0.24, hipY: 0.78, footNx: 0.48, footFp: -0.5 }],
    ['a', 1, {}],
    ['r', 0.4, { armN: 0.5, armF: 0.7, lean: 0.25 }],
    ['r', 1, { ...GUARD }],
  ],
  // Holding somebody (HOLD) his hands go to them by themselves (grapple3d.js): these set the body, and
  // the arms only for after he lets go. He hauls them in and drives his forehead into them.
  pummel: [
    ['w', 0, { ...HOLD }],
    ['w', 0.5, { lean: -0.4, nod: -0.4, hipX: -0.12, hipY: 0.82 }],
    ['w', 1, { lean: 0.58, nod: 0.6, hipX: 0.26, hipY: 0.84, footFp: -0.6 }],
    ['a', 1, {}],
    ['r', 0.5, { lean: 0.05, nod: 0 }],
    ['r', 1, { ...HOLD }],
  ],
  // The shoulder throw: ducks in under them, stands up with them across his shoulders, steps and hurls.
  fthrow: [
    ['w', 0, { ...HOLD }],
    ['w', 0.25, { hipY: 0.64, hipX: 0.12, lean: 0.42, footNx: 0.42, footFx: -0.26, nod: -0.2 }],
    ['w', 0.55, { hipY: 0.8, hipX: -0.06, lean: -0.12, twist: -0.35, armN: U + 0.1, armF: U - 0.3, nod: 0.2, footFx: -0.34 }],
    ['w', 0.77, { hipY: 0.77, hipX: -0.16, lean: -0.3, twist: -0.5, armN: U - 0.4, armF: U - 0.7, footNx: 0.2, footNy: 0.14, footFx: -0.32 }],
    ['w', 1, { hipY: 0.8, hipX: 0.24, lean: 0.4, twist: 0.35, hipTwist: 0.2, armN: F - 0.35, bendN: 0.15, armF: F - 0.55, bendF: 0.15, growN: 1.2, growF: 1.2, footNx: 0.52, footNy: 0, footFx: -0.36, footFp: -0.8, nod: -0.15, fist: 0.2 }],
    ['a', 1, { lean: 0.62, armN: F + 0.05, armF: F - 0.1 }],
    ['r', 0.3, { lean: 0.66, armN: D - 0.7, armF: D - 1.0, bendN: 0.4, bendF: 0.4, growN: 1, growF: 1, hipY: 0.76 }],
    ['r', 1, { ...GUARD }],
  ],
  // The suplex: sinks, locks his hands behind them, and bridges right over backward.
  bthrow: [
    ['w', 0, { ...HOLD }],
    ['w', 0.27, { hipY: 0.6, hipX: 0.16, lean: 0.4, footNx: 0.36, footFx: -0.2, nod: 0.1, twist: 0 }],
    ['w', 0.54, { hipY: 0.9, hipX: 0.12, lean: -0.5, nod: -0.35, armN: U + 0.4, armF: U + 0.2, footNp: -0.5, footFp: -0.5, footNx: 0.24 }],
    ['w', 0.73, { hipY: 0.88, hipX: 0.16, lean: -0.95, nod: -0.5, armN: U - 0.4, armF: U - 0.5, footNp: -0.8, footFp: -0.7 }],
    ['w', 1, { hipY: 0.72, hipX: 0.2, lean: -1.5, nod: -0.4, armN: B + 0.35, bendN: 0.2, armF: B + 0.2, bendF: 0.2, growN: 1.2, growF: 1.2, fist: 0.2, footNx: 0.28, footNp: -0.6, footFx: -0.12 }],
    // (Turned round.) Comes up out of it facing them.
    ['a', 0, mirrorPose({ ...HOLD, hipY: 0.72, hipX: 0.2, lean: -1.5, nod: -0.4, armN: B + 0.35, bendN: 0.2, armF: B + 0.2, bendF: 0.2, growN: 1.2, growF: 1.2, fist: 0.2, footNx: 0.28, footFx: -0.12, footNp: -0.6 })],
    ['a', 1, { lean: 1.4 }],
    ['r', 0.35, { ...GUARD, hipY: 0.66, lean: 0.8, armN: D - 0.5, armF: D - 0.9, bendN: 0.5, bendF: 0.5, footNx: 0.4 }],
    ['r', 1, { ...GUARD }],
  ],
  // Down under them, and up off his toes with both arms.
  uthrow: [
    ['w', 0, { ...HOLD }],
    ['w', 0.44, { hipY: 0.54, hipX: 0.1, lean: 0.4, footNx: 0.34, footFx: -0.3, nod: -0.3, twist: 0 }],
    ['w', 0.72, { hipY: 0.76, lean: 0.05, armN: F - 0.6, armF: F - 0.7 }],
    ['w', 1, { hipY: 0.98, hipX: 0.06, lean: -0.22, nod: -0.5, armN: U + 0.15, bendN: 0.05, armF: U - 0.05, bendF: 0.05, growN: 1.25, growF: 1.25, fist: 0, footNp: -0.9, footFp: -0.9, footNy: 0.08, footFy: 0.08 }],
    ['a', 1, { hipY: 1.0, lean: -0.3 }],
    ['r', 0.4, { hipY: 0.84, lean: -0.1, footNy: 0, footFy: 0, footNp: 0, footFp: 0, armN: U + 0.5, armF: U + 0.3, growN: 1, growF: 1 }],
    ['r', 1, { ...GUARD }],
  ],
  // The body slam: scoops them up across his chest, and goes down with them.
  dthrow: [
    ['w', 0, { ...HOLD }],
    ['w', 0.18, { hipY: 0.64, lean: 0.4, hipX: 0.1 }],
    ['w', 0.4, { hipY: 0.86, lean: -0.18, hipX: -0.04, footNx: 0.28, footFx: -0.28 }],
    ['w', 0.64, { hipY: 0.94, lean: -0.38, hipX: -0.06, nod: -0.1, footNp: -0.4, footFp: -0.5, armN: F - 0.7, armF: F - 0.9 }],
    ['w', 1, { hipY: 0.5, hipX: 0.12, lean: 1.0, nod: 0.1, armN: D - 0.45, bendN: 0.1, armF: D - 0.6, bendF: 0.1, growN: 1.15, growF: 1.15, fist: 0.2, footNx: 0.46, footNp: 0, footFx: -0.42, footFp: -0.7 }],
    ['a', 1, {}],
    ['r', 0.45, { hipY: 0.66, lean: 0.6, growN: 1, growF: 1 }],
    ['r', 1, { ...GUARD }],
  ],
  // The tackle keeps the running legs: only the upper body is set.
  sspecial: [
    ['w', 0, { lean: 0.1 }],
    ['w', 0.6, { lean: -0.2, hipX: -0.16, twist: -0.6, armN: D + 0.9, bendN: 1.6, armF: F + 0.2, bendF: 0.8 }],
    ['w', 1, { lean: 0.72, hipX: 0.18, twist: 0.85, armN: D + 0.3, bendN: 2.2, armF: B - 0.5, bendF: 0.6, outF: 0.6, nod: -0.15 }],
    ['a', 1, { lean: 0.8 }],
    ['r', 0.45, { lean: 0.35, twist: 0.3, armN: D - 0.3, bendN: 1.4, armF: D + 0.6, bendF: 1.2, nod: 0.1 }],
    ['r', 1, { lean: 0.1, hipX: 0, twist: -0.1, armN: GUARD.armN, bendN: GUARD.bendN, armF: GUARD.armF, bendF: GUARD.bendF }],
  ],
  // Rising spin: coil low, then one fist leads the whole body up.
  uspecial: [
    ['w', 0, {}],
    ['w', 0.8, { hipY: 0.62, lean: 0.3, armN: D + 0.3, bendN: 1.3, armF: D - 0.8, bendF: 1.8, twist: -0.8, footNy: 0 }],
    ['w', 1, { hipY: 0.93, lean: -0.08, armN: U + 0.06, bendN: 0.05, growN: 1.3, outN: 0.05, armF: D + 0.35, bendF: 1.0, twist: 0.5, footNx: 0.14, footNy: 0.26, footNp: -0.7, footFx: -0.12, footFy: -0.06, footFp: -1.0, nod: -0.25 }],
    ['a', 1, {}],
    ['r', 0.5, { armN: U + 1.2, bendN: 0.9, growN: 1, armF: D - 0.5, twist: 0, nod: 0, footNy: 0.2, footFy: 0.05 }],
    ['r', 1, { ...AIR }],
  ],
};
TRACKS.shoulderDash = TRACKS.sspecial;

// Sunday Punch, his super: one hand picks out who it is for while the other arm goes round like a
// propeller, faster and faster, and then all of him goes in behind it. (His fist swells: models3d.js.)
const TURNS = 5;
const ROUND = PI * 2 * TURNS;
const PLANTED = { footNx: -0.34, footNy: 0, footNp: 0, footFx: 0.44, footFy: 0, footFp: 0 };
const mill = Array.from({ length: TURNS * 4 }, (_, i) => {
  const k = (i + 1) / (TURNS * 4);
  const over = i % 4 < 2 ? 1 : -1; // the arm's weight pulls him forward as it goes over, and back under
  return ['w', 0.14 + 0.7 * Math.pow(k, 0.6), {
    armN: B + ROUND * k, bendN: 0.12, growN: 1.05 + 0.3 * k, outN: 0.35, twist: -0.42 - 0.12 * over * k, lean: -0.1 + 0.07 * over * k,
    hipX: -0.06 + 0.05 * over * k, hipY: 0.79 + 0.025 * over * k,
  }];
});
/** How far his fist has swollen up behind it, 0 to 1, on `frame` of it: and it takes a while to go down again. */
export function swollen(move, frame) {
  if (!move?.super) return 0;
  const { spend } = move;
  if (frame <= spend) return Math.max(0, (frame - 8) / (spend - 8));
  const k = Math.min(1, (frame - spend) / 34);
  return (1 - k) * (1 + 0.3 * Math.sin(k * 14));
}
TRACKS.super = [
  ['w', 0, {}],
  ['w', 0.07, { hipY: 0.9, hipX: -0.04, footNy: 0.1, footFy: 0.08, armF: F - 0.5, bendF: 0.3 }], // hops his feet apart
  ['w', 0.14, { ...PLANTED, armN: B, bendN: 0.2, armF: F - 0.06, bendF: 0.06, growF: 1.12, outF: 0.1, hipY: 0.77, hipX: -0.05, lean: -0.08, twist: -0.45, nod: 0.12 }],
  ...mill,
  ['w', 0.93, { armN: B + 0.25 + ROUND, bendN: 0.7, hipY: 0.7, hipX: -0.24, twist: -1.2, lean: -0.24, armF: F - 0.12, footFx: 0.38, footFy: 0.12, nod: 0.16 }],
  ['w', 1, { armN: 2 * PI - 0.02 + ROUND, bendN: 0.02, growN: 1.55, outN: 0.2, twist: 0.65, hipTwist: 0.4, lean: 0.52, hipX: 0.36, hipY: 0.7, armF: B - 0.35, bendF: 0.7, growF: 1, outF: 0.6, footFx: 0.62, footFy: 0, footNx: -0.5, footNp: -0.8, nod: -0.12 }],
  ['a', 1, { lean: 0.6, hipX: 0.4 }],
  ['r', 0.35, { lean: 0.55, growN: 1.4 }], // and there he stays, admiring it
  ['r', 0.62, { armN: 2 * PI + 0.5 + ROUND, bendN: 0.7, growN: 1.05, lean: 0.24, twist: 0.4, hipX: 0.14, hipY: 0.78, footNp: -0.3, armF: B - 0.8 }],
  ['r', 1, { ...GUARD, armN: 2 * PI + GUARD.armN + ROUND }],
];

// Aerials start from and settle back to a loose tuck.
const air = (keys) => [['w', 0, { ...AIR }], ...keys, ['r', 1, { ...AIR }]];
Object.assign(TRACKS, {
  nair: air([
    ['w', 1, { armN: F, bendN: 0.15, growN: 1.2, outN: 0.9, armF: B, bendF: 0.15, growF: 1.2, outF: 0.9, footNx: 0.55, footNy: 0.3, footFx: -0.55, footFy: 0.2 }],
    ['a', 1, {}],
  ]),
  // The hip thrust: curls up, then hips and belt fire forward with everything else left behind: back bent like a C,
  // open hands flung back, legs trailing. Turned a little to the camera, for the star of his buckle and the wink
  // (chudprops.js). His head goes back with `lean`, and `nod` brings the chin DOWN.
  fair: air([
    ['w', 0.65, { hipX: -0.24, lean: 0.5, armN: F + 0.3, bendN: 0.8, armF: F + 0.5, bendF: 0.9, footNx: 0.3, footNy: 0.5, footFx: 0.1, footFy: 0.45, nod: -0.1 }],
    ['w', 1, { hipX: 0.47, lean: -0.95, twist: 0, armN: B - 0.35, bendN: 0.2, outN: 0.65, growN: 1.2, armF: B - 0.15, bendF: 0.3, outF: 0.55, growF: 1.2, fist: -0.4, footNx: -0.35, footNy: 0.22, footNp: -1.1, footFx: -0.65, footFy: 0.42, footFp: -1.2, yaw: D - 0.65, nod: 0.05 }],
    ['a', 1, { hipX: 0.5, lean: -1.05 }],
    ['r', 0.4, { hipX: 0.1, lean: -0.3, armN: D + 0.6, armF: D + 1.0, growN: 1, growF: 1, footNx: -0.2, footNy: 0.15, footNp: -0.8, footFx: -0.42, footFy: 0.33, footFp: -1, nod: 0.1 }],
    ['r', 0.7, { hipX: 0.03, lean: -0.05, armN: D, bendN: 1, armF: D + 0.2, bendF: 1, fist: 0.6, footNx: 0.05, footNy: 0.12, footNp: -0.4, footFx: -0.33, footFy: 0.17, footFp: -0.7 }],
  ]),
  bair: air([
    ['w', 0.7, { lean: 0.15, twist: -0.5, footFx: 0.05, footFy: 0.55, footNy: 0.4, armN: D + 0.3, armF: F + 0.4 }],
    ['w', 1, { lean: 0.78, twist: 0.5, hipX: 0.08, footFx: -0.86, footFy: 0.62, footFp: -1.3, footNx: 0.2, footNy: 0.34, armN: F + 0.2, bendN: 0.5, armF: F - 0.4, bendF: 0.4, nod: -0.1 }],
    ['a', 1, {}],
    ['r', 0.45, { lean: 0.3, footFx: -0.35, footFy: 0.35, footFp: -0.6, twist: 0.1 }],
  ]),
  dair: air([
    ['w', 0.8, { footNx: 0.22, footNy: 0.62, footFx: -0.1, footFy: 0.55, armN: U + 0.5, bendN: 0.8, armF: U - 0.3, bendF: 0.8, lean: 0.2 }],
    ['w', 1, { footNx: 0.1, footNy: -0.24, footNp: 0, footFx: -0.08, footFy: -0.22, footFp: 0, hipY: 0.95, armN: U + 0.75, bendN: 0.2, armF: U - 0.75, bendF: 0.2, outN: 0.6, outF: 0.6, lean: -0.05 }],
    ['a', 1, {}],
  ]),
  // Ground pound: ball up, then fists first.
  dspecial: air([
    ['w', 0.6, { lean: 0.5, footNx: 0.3, footNy: 0.55, footFx: 0.05, footFy: 0.5, armN: U + 0.2, bendN: 1.0, armF: U - 0.2, bendF: 1.0 }],
    ['w', 1, { lean: 0.35, armN: D - 0.15, bendN: 0.15, growN: 1.25, armF: D + 0.2, bendF: 0.15, growF: 1.25, footNx: 0.05, footNy: 0.38, footFx: -0.3, footFy: 0.45, nod: -0.2 }],
    ['a', 1, {}],
  ]),
});
TRACKS.dspecialLand = [
  ['w', 0, { ...GUARD, hipY: 0.56, lean: 0.55, armN: D - 0.3, bendN: 0.3, armF: D + 0.2, bendF: 0.3, footNx: 0.46, footFx: -0.46, nod: -0.15 }],
  ['r', 0.3, { hipY: 0.6 }],
  ['r', 0.7, { hipY: 0.8, lean: 0.2, armN: GUARD.armN, bendN: GUARD.bendN, armF: GUARD.armF, bendF: GUARD.bendF, footNx: 0.3, footFx: -0.34, nod: 0 }],
  ['r', 1, { ...GUARD }],
];

/** How far along the hip thrust `f` is, in steps from the one it lands on, and that move's timing; null if they are doing anything else. */
function thrusting(f) {
  if (f.moveId !== 'fair' || !f.move || f.move.pose !== 'thrust') return null;
  const { startup, active, recovery } = timingOf(f.move);
  return { at: f.stateFrame - startup, active, recovery };
}

/** Whether he is winking (1) or not (0): it is shut by the time the belt lands, and for a moment after (chudprops.js). */
export function winking(f) {
  const t = thrusting(f);
  return t && t.at >= -3 && t.at < t.active + t.recovery * 0.4 ? 1 : 0;
}

/** Whether the star of his buckle is out (1) or not (0). */
export function starring(f) {
  const t = thrusting(f);
  return t && t.at >= -4 && t.at < t.active + t.recovery * 0.3 ? 1 : 0;
}

/** For anim3d.js's movePose. `guard` is where a channel starts if a track doesn't set it first. */
export const CHUD_MOVES = { tracks: TRACKS, guard: GUARD, hold: HOLD };
