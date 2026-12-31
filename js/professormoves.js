// Hand-set key poses for the Professor's 3D moves (anim3d.js plays them; ?render=3d only), placed on each
// move's own startup / active / recovery like chudmoves.js, so the blow arrives with the hitbox. Pure
// data. Besides anim3d.js's channels (arm angles are on screen: 0 forward, π/2 down, −π/2 up), each
// fist has these (professorprops.js brings it to them; model units, +x forward, +y up, +z toward the
// camera), the right one's first:
//   gx gy gz / hx hy hz   where that fist is, from his chest joint
//   az el / haz hel       which way what it holds points: az 0 forward, π/2 at the camera, π back; el up
//   ik / hk               the arm follows those (1) or the armN and bendN / armF and bendF channels (0)
// His left shoulder is the one away from the camera, so an arm left hanging there is hidden and he looks
// one-armed. Keep it out in front of him or above him; a key that moves armN or armF lets go of ik or hk.
const PI = Math.PI;
const TAU = PI * 2;
const D = PI / 2;
const U = -PI / 2;
const HIP = 0.665;

/** His stance: one hand on his lapel, the other making a point. */
export const GUARD = {
  armN: D + 0.3, bendN: 1.1, armF: D - 0.9, bendF: 1.2, growN: 1, growF: 1, outN: 0.4, outF: 0.4, fist: 1.1,
  yaw: D - 0.85, lean: 0.07, twist: 0, hipTwist: 0, sway: 0, nod: -0.04, hipX: 0, hipY: HIP,
  footNx: -0.13, footNy: 0, footNp: 0, footFx: 0.15, footFy: 0, footFp: 0,
  gx: 0.17, gy: 0.0, gz: 0.27, az: 0.3, el: 1.1, ik: 1,
  hx: 0.47, hy: 0.1, hz: -0.03, haz: 0.2, hel: 1.25, hk: 1, sx: 1, sy: 1,
};
/** Loose in the air. */
const AIR = {
  ...GUARD, ik: 0, hk: 0, armN: D + 0.45, bendN: 0.7, armF: D - 1.05, bendF: 0.6, hipY: 0.682, lean: 0.06,
  footNx: -0.16, footNy: 0.1, footNp: -0.4, footFx: 0.14, footFy: 0.15, footFp: -0.2,
};
const air = (keys) => [['w', 0, { ...AIR, rot: 0 }], ...keys, ['r', 1, { ...AIR }]];
const right = (gx, gy, gz, az = 0, el = 0) => ({ ik: 1, gx, gy, gz, az, el });
const left = (hx, hy, hz, haz = 0, hel = 0) => ({ hk: 1, hx, hy, hz, haz, hel });
/** Holding somebody: both arms round them (grapple3d.js puts the hands on). */
const HOLD = { ...GUARD, ik: 0, hk: 0, armN: 0.2, bendN: 0.5, armF: 0.1, bendF: 0.5, lean: 0.06, nod: -0.1, footNx: -0.2, footFx: 0.22 };

export const TRACKS = {
  // Eraser Clap.
  jab: [
    ['w', 0, { ...GUARD }],
    ['w', 0.6, { ...right(0.3, 0.12, 0.5, 0.6), ...left(0.42, 0.12, -0.4, -0.6), lean: -0.04 }],
    ['w', 1, { ...right(0.56, 0.14, 0.13, 0, 0.1), ...left(0.56, 0.14, -0.05, 0, 0.1), lean: 0.2, hipX: 0.07, nod: 0.06 }],
    ['a', 0.5, { ...right(0.52, 0.16, 0.2), ...left(0.54, 0.16, -0.14) }],
    ['a', 1, {}],
    ['r', 1, { ...GUARD }],
  ],
  // Pendulum: let go from overhead, down through the front and on round behind him (the bob is
  // professorprops.js's); his fist leads it.
  side: [
    ['w', 0, { ...GUARD }],
    ['w', 0.55, { ...right(-0.05, 0.42, 0.34, 0, D), ...left(0.42, 0.2, -0.1, 0, 1), lean: -0.16, hipX: -0.08, twist: -0.35, footFx: 0.2, footFy: 0.08 }],
    ['w', 1, { ...right(0.42, 0.24, 0.26), lean: 0.22, hipX: 0.12, hipY: 0.61, twist: 0.35, footFx: 0.34, footFy: 0, footNx: -0.28, footNp: -0.4 }],
    ['a', 0.36, { ...right(0.3, 0.0, 0.34), lean: 0.24 }],
    ['a', 0.7, { ...right(-0.3, 0.06, 0.4), lean: -0.02, hipX: -0.04, twist: -0.45, ...left(0.46, 0.22, -0.1, 0, 1) }],
    ['a', 1, { ...right(-0.42, 0.14, 0.36), lean: -0.12, hipX: -0.08, twist: -0.65 }],
    ['r', 0.5, { ...right(0.05, 0.02, 0.4), hipY: 0.65, twist: -0.1 }],
    ['r', 1, { ...GUARD }],
  ],
  // Bright Idea: a finger in the air.
  up: [
    ['w', 0, { ...GUARD }],
    ['w', 0.6, { ...right(0.16, 0.04, 0.3, 0, D), ...left(0.4, 0.02, -0.08, 0, D), hipY: 0.57, lean: 0.2, nod: 0.16 }],
    ['w', 1, { ...right(-0.2, 0.52, 0.4, 0, D), ...left(0.5, 0.28, -0.04, 0, D), hipY: 0.69, lean: -0.1, nod: -0.3, footNp: -0.5, footFp: -0.3 }],
    ['a', 1, {}],
    ['r', 0.4, { ...right(-0.13, 0.44, 0.42, 0, D - 0.2), ...left(0.5, 0.2, -0.05, 0, D), hipY: 0.655, lean: -0.02, nod: -0.12, twist: 0.12, footNp: -0.1, footFp: 0 }], // down off his toes, and he sees they are not listening
    ['r', 1, { ...GUARD }],
  ],
  // Static Shuffle: into the floor with both fists.
  down: [
    ['w', 0, { ...GUARD }],
    ['w', 0.5, { ...right(0.05, 0.1, 0.42, 0, 0.6), ...left(0.4, 0.12, -0.18, 0, 0.6), hipY: 0.6, lean: 0.16 }],
    ['w', 1, { ...right(0.0, -0.42, 0.42, 0, -0.6), ...left(0.46, -0.36, -0.04, 0, -0.6), hipY: 0.49, lean: 0.34, nod: -0.1, footNx: -0.24, footFx: 0.28 }],
    ['a', 1, { hipY: 0.47, lean: 0.4, nod: 0.06 }],
    ['r', 0.35, { ...right(0.02, -0.36, 0.44, 0, -0.45), ...left(0.46, -0.3, -0.06, 0, -0.45), hipY: 0.53, lean: 0.25, nod: -0.24 }], // up go his eyes, to see what it did
    ['r', 1, { ...GUARD }],
  ],
  // Orbit: he is the sun.
  nair: [
    ['w', 0, { ...AIR, rot: 0 }],
    ['w', 1, { armN: PI - 0.15, bendN: 0.1, armF: 0.15, bendF: 0.1, outN: 0.5, outF: 0.5, footNy: 0.2, footFy: 0.22, nod: -0.15 }],
    ...[0.25, 0.5, 0.75, 1].map((k, i) => ['a', k, { yaw: GUARD.yaw + ((i + 1) * TAU) / 4 }]),
    ['r', 1, { ...AIR, rot: 0, yaw: GUARD.yaw + TAU }],
  ],
  // Violin Bow: a fencer's lunge, more or less.
  fair: air([
    ['w', 0.55, { ...right(-0.05, 0.14, 0.4, 0, 0.1), ...left(0.4, 0.26, -0.2, 0, D), lean: -0.1, twist: -0.4 }],
    ['w', 1, { ...right(0.55, 0.12, 0.14), lean: 0.3, twist: 0.45, armF: PI + 0.5, bendF: 0.4, hk: 0, footNx: -0.34, footNy: 0.2, footFx: 0.26 }],
    ['a', 1, {}],
    ['r', 0.5, { ...right(0.36, 0.08, 0.24, 0, -0.2), lean: 0.14 }],
  ]),
  // Hair-raiser: rubs his hair up with both hands, head down, and throws it back into whoever is behind him
  // (professorstatic.js: the hair, and his face).
  bair: air([
    ['w', 0.28, { ...right(-0.06, 0.46, 0.36, 0.2, 0.1), ...left(0.24, 0.56, -0.16, 0.2, 0.1), lean: 0.26, nod: 0.3, hipX: -0.04, footNx: 0.06, footNy: 0.24, footFx: 0.24, footFy: 0.3, footNp: 0, footFp: 0 }],
    ['w', 0.42, { gx: -0.22, gy: 0.36, hx: 0.12, hy: 0.62 }],
    ['w', 0.56, { gx: -0.02, gy: 0.5, hx: 0.3, hy: 0.5 }],
    ['w', 0.7, { gx: -0.2, gy: 0.38, hx: 0.14, hy: 0.62, lean: 0.34, nod: 0.36 }],
    ['w', 1, { ik: 0, hk: 0, armN: 0.5, bendN: 0.25, growN: 1.12, outN: 0.7, armF: 1.3, bendF: 0.2, growF: 1.12, outF: 0.5, lean: -1.5, nod: -0.12, hipX: 0.24, hipY: 0.66, twist: -0.25, footNx: 0.66, footNy: 0.5, footNp: 0.8, footFx: 0.74, footFy: 0.78, footFp: 0.95 }],
    ['a', 1, { lean: -1.56 }],
    ['r', 0.35, { ...right(-0.3, 0.44, 0.3, 0.2, 0.1), lean: -0.2, nod: 0.02, hipX: 0.06, hipY: 0.682, twist: 0, armF: -0.2, bendF: 0.6, footNx: 0.2, footNy: 0.3, footNp: 0.2, footFx: 0.34, footFy: 0.38, footFp: 0.2 }],
    ['r', 0.48, { gx: -0.27, gy: 0.34 }], // patting it down
    ['r', 0.6, { gx: -0.22, gy: 0.47, lean: 0.05, nod: -0.05 }],
    ['r', 0.72, { gy: 0.36 }],
  ]),
  // Loose Papers: up they go.
  uair: air([
    ['w', 0.55, { armN: D - 0.2, bendN: 0.9, armF: D - 0.8, bendF: 0.9, hipY: 0.62, lean: 0.24, nod: 0.2 }],
    ['w', 1, { armN: U - 0.45, bendN: 0.1, armF: U + 0.45, bendF: 0.1, growN: 1.12, growF: 1.12, hipY: 0.72, lean: -0.1, nod: -0.35, outN: 0.4, outF: 0.4 }],
    ['a', 1, {}],
    ['r', 0.4, { armN: U - 0.8, armF: U + 0.8 }],
  ]),
  // Falling Elevator: adrift, looking down, seeing the problem, and down flat-footed.
  dair: air([
    ['w', 0.25, { armN: PI + 0.2, bendN: 0.3, armF: -0.2, bendF: 0.3, outN: 0.6, outF: 0.6, nod: 0, footNy: 0.2, footFy: 0.14, lean: 0 }],
    ['w', 0.62, { armN: PI - 0.1, armF: 0.1, footNy: 0.12, footFy: 0.2, lean: 0.08, nod: 0.1 }],
    ['w', 0.86, { nod: 0.42, lean: 0.14, armN: PI - 0.4, armF: 0.35, sy: 1 }],
    ['w', 1, { nod: -0.1, armN: U - 0.35, bendN: 0.15, armF: U + 0.35, bendF: 0.15, growN: 1.1, growF: 1.1, footNy: 0, footFy: 0, footNx: -0.12, footFx: 0.12, footNp: 0.1, footFp: 0.1, hipY: 0.66, lean: 0, sx: 0.94, sy: 1.08 }],
    ['a', 1, {}],
    ['r', 0.4, { sx: 1, sy: 1 }],
  ]),
  // Gravity Well: a heavy little thing, bowled underarm with both hands.
  nspecial: [
    ['w', 0, { ...GUARD }],
    ['w', 0.55, { ...right(-0.02, -0.18, 0.42, 0, -0.4), ...left(0.3, -0.2, 0.05, 0, -0.4), hipY: 0.59, lean: 0.16, twist: -0.35, hipX: -0.07 }],
    ['w', 1, { ...right(0.58, 0.12, 0.14, 0, 0.3), ...left(0.6, 0.12, -0.06, 0, 0.3), hipY: 0.67, lean: 0.14, twist: 0.2, hipX: 0.1, footNp: -0.4 }],
    ['a', 1, {}],
    ['r', 0.45, { ...right(0.4, 0.2, 0.3, 0, 1), ...left(0.56, 0.24, -0.06, 0, 1), lean: -0.05, hipX: -0.03 }],
    ['r', 1, { ...GUARD }],
  ],
  // Sour Note: under the chin, and one long scrape.
  sspecial: [
    ['w', 0, { ...GUARD }],
    ['w', 0.55, { ...left(0.44, 0.2, 0.06, -0.25, 0.1), ...right(0.24, 0.44, 0.3, 0.5, 0.9), lean: -0.04, nod: 0.12, twist: -0.1 }],
    ['w', 1, { ...left(0.46, 0.2, 0.08, -0.25, 0.1), ...right(0.2, 0.08, 0.5, 0.5, 0.75), lean: 0.12, nod: 0.2, hipX: 0.06 }],
    ['a', 1, { ...right(0.2, 0.0, 0.52, 0.5, 0.7) }],
    ['r', 0.4, { ...right(0.15, 0.05, 0.5, 0.5, 0.85), lean: 0.05, nod: 0.08, hipX: 0.02 }],
    ['r', 1, { ...GUARD }],
  ],
  // Wormhole: folded thin and gone, and out again the same way.
  uspecial: [
    ['w', 0, { ...GUARD, ik: 0, hk: 0 }],
    ['w', 0.5, { armN: U - 0.2, bendN: 0.2, armF: U + 0.2, bendF: 0.2, hipY: 0.6, lean: 0 }],
    ['w', 1, { sx: 0.04, sy: 1.3, hipY: 0.69, armN: U - 0.05, bendN: 0.02, armF: U + 0.05, bendF: 0.02 }],
    ['a', 0.3, { sx: 0.04, sy: 1.3 }],
    ['a', 0.8, { ...AIR, sx: 1.15, sy: 0.92 }],
    ['r', 0.4, { sx: 1, sy: 1 }],
    ['r', 1, { ...AIR }],
  ],
  // Slow Time: draws it round himself with both arms, and holds it there.
  dspecial: [
    ['w', 0, { ...GUARD }],
    ['w', 0.55, { ...right(0.2, -0.1, 0.36, 0, 0.5), ...left(0.42, -0.08, 0.0, 0, 0.5), hipY: 0.6, lean: 0.22, nod: 0.15 }],
    ['a', 0.35, { ...right(-0.24, 0.36, 0.46, 0, 1.2), ...left(0.56, 0.34, -0.16, 0, 1.2), hipY: 0.69, lean: -0.16, nod: -0.25, footNp: -0.3 }],
    ['a', 0.7, { ...right(-0.19, 0.29, 0.48, 0, 1.05), ...left(0.51, 0.37, -0.13, 0, 1.3), hipY: 0.655, twist: 0.14, nod: -0.32, footNp: 0 }], // turning it, like a great wheel
    ['a', 1, { ...right(-0.23, 0.34, 0.46, 0, 1.2), ...left(0.56, 0.31, -0.16, 0, 1.15), hipY: 0.675, twist: -0.04, nod: -0.24 }],
    ['r', 1, { ...GUARD }],
  ],
  ledgeAttack: [
    ['w', 0, { ...GUARD, ik: 0, hk: 0, hipY: 0.5 }],
    ['w', 0.55, { footNx: -0.3, footNy: 0.14, hipY: 0.54, lean: 0.1, armN: PI, bendN: 0.6, armF: D - 0.9, bendF: 0.6 }],
    ['w', 1, { footNx: 0.62, footNy: 0.2, footNp: 0.4, hipY: 0.58, lean: -0.3, hipX: 0.12, armN: PI - 0.3, armF: D - 1.4 }],
    ['a', 1, {}],
    ['r', 1, { ...GUARD, ik: 0, hk: 0 }],
  ],
  // Absent-minded Hug: arms wide, and round whoever it is.
  grab: [
    ['w', 0, { ...GUARD, ik: 0, hk: 0 }],
    ['w', 0.6, { armN: D + 0.4, bendN: 0.2, armF: -0.5, bendF: 0.2, outN: 1.1, outF: 0.9, lean: -0.12, nod: -0.15 }],
    ['w', 1, { armN: 0.12, bendN: 0.7, armF: 0, bendF: 0.7, growN: 1.1, growF: 1.1, outN: 0.4, outF: 0.4, lean: 0.26, hipX: 0.14, footFx: 0.32, footNp: -0.4 }],
    ['a', 1, {}],
    ['r', 0.4, { armN: 0.4, armF: 0.1, lean: 0.14 }],
    ['r', 1, { ...GUARD, ik: 0, hk: 0 }],
  ],
  // Chalk Tap: on the forehead, to help them remember.
  pummel: [
    ['w', 0, { ...HOLD }],
    ['w', 0.5, { ...right(0.2, 0.46, 0.36, 0, 0.9), nod: 0.1, lean: 0 }],
    ['w', 1, { ...right(0.46, 0.4, 0.2, 0, -0.1), lean: 0.12, nod: 0.18 }],
    ['a', 1, {}],
    ['r', 1, { ...HOLD }],
  ],
  // Shortcut: shown to the door, which is over there.
  fthrow: [
    ['w', 0, { ...HOLD }],
    ['w', 0.45, { hipX: -0.08, lean: -0.1, twist: -0.3, armN: 0.5, armF: 0.3 }],
    ['w', 1, { hipX: 0.12, lean: 0.34, twist: 0.35, armN: 0.05, bendN: 0.05, armF: -0.05, bendF: 0.05, growN: 1.1, growF: 1.1, footFx: 0.32, footNp: -0.4 }],
    ['a', 1, {}],
    ['r', 0.45, { armN: U + 0.6, bendN: 0.3, armF: U + 0.7, bendF: 0.3, lean: -0.1, nod: -0.3 }],
    ['r', 1, { ...GUARD, ik: 0, hk: 0 }],
  ],
  // Equal and Opposite: round, let go, and off the other way himself.
  bthrow: [
    ['w', 0, { ...HOLD }],
    ['w', 0.35, { hipY: 0.58, lean: 0.14 }],
    ['w', 0.7, { lean: -0.1, armN: U + 0.6, bendN: 0.3, armF: U + 0.5, bendF: 0.3 }],
    ['w', 1, { armN: 0.05, bendN: 0.05, armF: -0.05, bendF: 0.05, growN: 1.12, growF: 1.12, lean: 0.1, hipX: 0.06 }],
    ['a', 1, {}],
    ['r', 0.25, { armN: D - 1.9, armF: D - 2.1, lean: -0.55, nod: 0.3, footNx: 0.36, footNy: 0.26, footNp: 0.5, footFx: 0.3, footFy: 0.36, footFp: 0.5, hipX: -0.08 }],
    ['r', 0.6, { lean: -0.3 }],
    ['r', 1, { ...GUARD, ik: 0, hk: 0 }],
  ],
  // Zero Gravity: lifted with two hands and let go of like a balloon.
  uthrow: [
    ['w', 0, { ...HOLD }],
    ['w', 0.5, { hipY: 0.6, lean: 0.1, armN: 0.4, armF: 0.3 }],
    ['w', 1, { hipY: 0.7, lean: -0.1, armN: U + 0.35, bendN: 0.12, armF: U + 0.65, bendF: 0.12, nod: -0.35, footNp: -0.5, footFp: -0.3 }],
    ['a', 1, {}],
    ['r', 0.5, { armN: U - 0.6, armF: U + 0.8, nod: -0.4 }],
    ['r', 1, { ...GUARD, ik: 0, hk: 0 }],
  ],
  // Heavy Reading: flat on the floor, and then the collected works.
  dthrow: [
    ['w', 0, { ...HOLD }],
    ['w', 0.3, { hipY: 0.69, lean: -0.12, armN: U + 0.9, bendN: 0.4, armF: U + 0.9, bendF: 0.4 }],
    ['w', 0.55, { hipY: 0.5, lean: 0.45, armN: 0.7, bendN: 0.1, armF: 0.6, bendF: 0.1 }],
    ['w', 0.72, { hipY: 0.66, lean: -0.05, armN: U + 0.4, bendN: 0.2, armF: U + 0.6, bendF: 0.2, nod: -0.2 }],
    ['w', 1, { hipY: 0.56, lean: 0.36, armN: 0.5, bendN: 0.1, armF: 0.4, bendF: 0.1, nod: 0.12 }],
    ['a', 1, {}],
    ['r', 1, { ...GUARD, ik: 0, hk: 0 }],
  ],
};
TRACKS.nspecialFull = TRACKS.nspecial;
// Thought Experiment, his super: a box out from behind him, held as far away as his arms will go while
// he looks the other way (professoranim.js: the hands move apart as it swells). Then the lid is off.
TRACKS.super = [
  ['w', 0, { ...GUARD }],
  ['w', 0.4, { ...right(-0.22, -0.12, 0.34, PI, -0.3), ...left(0.14, -0.1, -0.24, PI, -0.3), hipY: 0.63, lean: 0.12, twist: -0.3, nod: 0.12 }], // where did he put it
  ['w', 0.8, { ...right(0.32, -0.06, 0.24), ...left(0.44, -0.02, -0.1), hipY: 0.65, lean: 0.06, twist: 0, nod: 0.1 }],
  ['a', 0.02, { ...right(0.44, 0, 0.24, 0, 0.25), ...left(0.6, 0.04, -0.14, 0, 0.25), hipX: -0.08, hipY: 0.59, lean: -0.24, nod: -0.16, footNx: -0.27, footNp: 0, footFx: 0.12 }],
  ['a', 0.1, {}],
  ['a', 0.2, { ...right(0.24, 0.5, 0.46, 0.6, 1.1), ...left(0.42, 0.52, -0.32, -0.6, 1.1), lean: -0.34, hipX: -0.16, nod: -0.24, footFx: 0.3, footFy: 0.1, footFp: 0.3 }],
  ['a', 0.6, { lean: -0.38 }],
  ['r', 0.4, { ...right(0.3, 0.2, 0.4, 0.4, 0.8), ...left(0.46, 0.24, -0.16, 0, 0.9), lean: -0.06, hipX: -0.04, footFx: 0.2, footFy: 0, footFp: 0, nod: -0.08 }], // well
  ['r', 1, { ...GUARD }],
];
for (const track of Object.values(TRACKS)) for (const [, , to] of track) {
  if ('armN' in to) to.ik ??= 0;
  if ('armF' in to) to.hk ??= 0;
}

export const PROFESSOR_MOVES = { tracks: TRACKS, guard: GUARD, hold: HOLD };
