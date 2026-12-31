// Hand-set key poses for Napoleon's 3D moves (anim3d.js plays them; ?render=3d only), placed on each
// move's own startup / active / recovery like chudmoves.js, so the blow arrives with the hitbox. Pure
// data. Besides anim3d.js's channels (arm angles are on screen: 0 forward, π/2 down, −π/2 up), his
// right hand has these (napoleonprops.js brings it to them; model units, +x forward, +y up, +z toward
// the camera):
//   gx gy gz   where that fist is, from his chest joint
//   az el      which way what it holds points: az 0 forward, π/2 at the camera, π back; el up
//   ik         the arm follows those (1) or the armN and bendN channels (0)
//   tuck       the hand is in his waistcoat instead (0–1)
// and his left: `hip`, that fist on his hip and the elbow out (1), or armF and bendF (0). Its shoulder
// is the one away from the camera, so an arm left hanging there is hidden: he looks one-armed. Keep it on
// his hip, out in front of him or thrown up behind; a key that moves armF lets go of the hip by itself.
// And `nag`: how far up his stick horse has its nose (radians), when it is under him.
const PI = Math.PI;
const TAU = PI * 2;
const D = PI / 2;
const U = -PI / 2;

/** His stance, and where a channel starts if a track doesn't set it first: hand in his waistcoat. */
export const GUARD = {
  armN: D - 0.35, bendN: 1.3, armF: D + 0.62, bendF: 0.3, growN: 1, growF: 1, outN: 0.4, outF: 0.8, fist: 1.1,
  yaw: D - 0.9, lean: -0.05, twist: 0, hipTwist: 0, sway: 0, nod: -0.06, hipX: 0, hipY: 0.775,
  footNx: -0.17, footNy: 0, footNp: 0, footFx: 0.2, footFy: 0, footFp: 0,
  gx: 0.2, gy: 0.02, gz: 0.3, az: 0, el: D, ik: 1, tuck: 1, hip: 1, sx: 1, sy: 1, nag: 0.2,
};
/** Loose in the air. */
const AIR = {
  ...GUARD, tuck: 0, ik: 0, hip: 0, armN: D + 0.25, bendN: 0.8, armF: D - 1.05, bendF: 0.7, hipY: 0.792, lean: 0.05,
  footNx: -0.18, footNy: 0.14, footNp: -0.4, footFx: 0.16, footFy: 0.2, footFp: -0.2,
};
const air = (keys) => [['w', 0, { ...AIR }], ...keys, ['r', 1, { ...AIR }]];
/** What's in his fist: where the fist is, and where the thing points. */
const hold = (gx, gy, gz, az, el) => ({ ik: 1, tuck: 0, gx, gy, gz, az, el });

/** Somebody by the collar at the end of his far arm, and his other hand where it always is. */
const HOLD = {
  ...GUARD, hip: 0, armF: 0, bendF: 0.5, lean: 0.04, nod: -0.2, twist: -0.2, hipY: 0.76, footNx: -0.3, footFx: 0.3, footNp: -0.2,
};

export const TRACKS = {
  // Glove Slap: across the face and back again.
  jab: [
    ['w', 0, { ...GUARD, tuck: 0 }],
    ['w', 0.5, { ...hold(-0.02, 0.26, 0.42, 2.2, 0.5), twist: -0.45, hipX: -0.04 }],
    ['w', 1, { ...hold(0.5, 0.26, 0.16, 0.35, 0.1), twist: 0.45, lean: 0.12, hipX: 0.1, nod: -0.1 }],
    ['a', 1, { ...hold(0.42, 0.24, 0, -0.7, 0), twist: 0.6 }],
    ['r', 0.35, { ...hold(0.36, 0.2, 0.06, -0.3, -0.5), twist: 0.4 }],
    ['r', 1, { ...GUARD, tuck: 0 }],
  ],
  // Sabre Lunge: salutes, draws it back, and goes in behind the point.
  side: [
    ['w', 0, { ...GUARD, tuck: 0 }],
    ['w', 0.3, { ...hold(0.24, 0.24, 0.24, 0, D), hipX: -0.03, nod: -0.15 }],
    ['w', 0.68, { ...hold(-0.12, 0.2, 0.4, 0.1, 0.12), twist: -0.55, hipTwist: -0.25, hipX: -0.16, hipY: 0.69, lean: -0.12, footFx: 0.12, footFy: 0.1, footNx: -0.32 }],
    ['w', 0.86, { ...hold(0.1, 0.2, 0.36, 0.05, 0.05), footFx: 0.4, footFy: 0.12 }],
    ['w', 1, { ...hold(0.58, 0.16, 0.12, 0, 0), twist: 0.6, hipTwist: 0.35, hipX: 0.22, hipY: 0.63, lean: 0.34, footFx: 0.55, footFy: 0, footNx: -0.46, footNp: -0.7, armF: PI + 0.35, bendF: 0.3, nod: -0.08 }],
    ['a', 1, { gx: 0.6, lean: 0.4 }],
    ['r', 0.3, { ...hold(0.46, 0.12, 0.2, 0.1, -0.2), lean: 0.26 }],
    ['r', 0.65, { ...hold(0.24, 0.2, 0.28, 0.1, 1.1), twist: 0.1, hipTwist: 0, hipX: 0.04, hipY: 0.74, lean: 0, footFx: 0.26, footNx: -0.22, footNp: 0, hip: 1 }],
    ['r', 1, { ...GUARD, tuck: 0 }],
  ],
  // Raise the Standard: up from his boots to over his head.
  up: [
    ['w', 0, { ...GUARD, tuck: 0 }],
    ['w', 0.55, { ...hold(0.16, -0.12, 0.36, 0.3, 0.75), hipY: 0.66, lean: 0.24, twist: -0.3, nod: 0.05 }],
    ['w', 1, { ...hold(0.34, 0.4, 0.2, 0, D - 0.12), hipY: 0.82, lean: -0.1, twist: 0.2, nod: -0.35, footNp: -0.5 }],
    ['a', 1, { ...hold(0.3, 0.5, 0.2, 0, D + 0.1), lean: -0.14 }],
    ['r', 0.45, { ...hold(0.14, 0.4, 0.26, 0, D + 0.25), nod: -0.2, hipY: 0.79 }],
    ['r', 1, { ...GUARD, tuck: 0 }],
  ],
  // Foot Stamp.
  down: [
    ['w', 0, { ...GUARD, ik: 0, tuck: 0 }],
    ['w', 0.6, { hipY: 0.84, lean: -0.12, footFx: 0.2, footFy: 0.36, footFp: 0.2, armN: D - 1.2, bendN: 1.3, armF: D - 1.1, bendF: 1.3, nod: -0.1 }],
    ['w', 1, { hipY: 0.67, lean: 0.3, footFx: 0.28, footFy: 0, footFp: 0, footNx: -0.26, armN: D + 0.2, bendN: 0.15, armF: D - 0.55, bendF: 0.15, outN: 0.6, outF: 0.6, nod: 0.12 }],
    ['a', 1, { hipY: 0.63, lean: 0.36, nod: 0.2, armN: D + 0.34, armF: D - 0.72 }],
    ['r', 0.4, { hipY: 0.72, lean: 0.18, nod: -0.06, armN: D + 0.1, armF: D - 0.5, bendN: 0.4, bendF: 0.4 }],
    ['r', 1, { ...GUARD, ik: 0, tuck: 0 }],
  ],
  // The same without his hat: one foot, the other, then both, fists going.
  stamps: [
    ['w', 0, { ...GUARD, ik: 0, tuck: 0 }],
    ['w', 0.55, { hipY: 0.82, lean: 0.1, footFy: 0.34, armN: U + 0.7, bendN: 1.2, armF: D, bendF: 0.8 }],
    ['w', 1, { hipY: 0.68, lean: 0.34, footFx: 0.26, footFy: 0, armN: D, bendN: 0.3, armF: U + 0.7, bendF: 1.2, footNx: -0.24, nod: 0.15 }],
    ['a', 0.2, { hipY: 0.82, lean: 0.12, footNy: 0.34, footNx: -0.1 }],
    ['a', 0.39, { hipY: 0.68, lean: 0.34, footNy: 0, footNx: -0.24, armN: U + 0.7, bendN: 1.2, armF: D, bendF: 0.3 }],
    ['a', 0.62, { hipY: 1.06, lean: -0.1, footNy: 0.34, footFy: 0.36, armF: U + 0.6, bendF: 1.2, nod: -0.2 }],
    ['a', 0.84, { hipY: 0.6, lean: 0.45, footNy: 0, footFy: 0, footNx: -0.3, footFx: 0.34, armN: D + 0.1, bendN: 0.15, armF: D - 0.55, bendF: 0.15, outN: 0.6, outF: 0.6, nod: 0.2 }],
    ['a', 1, {}],
    ['r', 0.45, { hipY: 0.68 }],
    ['r', 1, { ...GUARD, ik: 0, tuck: 0 }],
  ],
  // Fit of Rage: both fists going round like a mill and both boots kicking, a fling to each of its four
  // hits, while the move turns him head over heels. He never turns his back: his face is the joke.
  nair: air([
    ['w', 1, { armN: U, bendN: 0.15, armF: D, bendF: 0.15, outN: 0.5, outF: 0.5, growN: 1.15, growF: 1.15, yaw: 0.75, twist: 0.3, footNx: -0.3, footNy: 0.3, footFx: 0.3, footFy: 0.2, nod: -0.2 }],
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((q) => {
      const side = q % 4 < 2 ? 1 : -1;
      return ['a', q / 8, {
        armN: U + q * D, armF: D + q * D, yaw: 0.3 + 0.45 * side, twist: 0.35 * side, lean: 0.05 + 0.2 * side, sway: 0.16 * side, nod: -0.05 - 0.2 * side,
        footNx: -0.3 - 0.12 * side, footNy: 0.28 + 0.16 * side, footNp: -0.4 * side, footFx: 0.3 - 0.12 * side, footFy: 0.24 - 0.14 * side, footFp: 0.4 * side,
      }];
    }),
    ['r', 0.4, { armN: U + 0.5, bendN: 0.5, armF: D - 0.5, bendF: 0.5, twist: 0, lean: 0.05, sway: 0, nod: -0.1 }],
  ]),
  // Sabre Cut: from behind his ear down through them.
  fair: air([
    ['w', 0.65, { ...hold(-0.1, 0.46, 0.26, 0, 2.3), lean: -0.18, twist: -0.3, footFy: 0.4, footFx: 0.24, footNy: 0.3, nod: -0.1, armF: 0.2, bendF: 0.3 }],
    ['w', 1, { ...hold(0.36, 0.4, 0.2, 0, 0.9), lean: 0.2, twist: 0.3 }],
    ['a', 0.45, { ...hold(0.52, 0.06, 0.16, 0, -0.3), lean: 0.45, twist: 0.5, armF: PI, footNx: -0.4 }],
    ['a', 1, { ...hold(0.4, -0.14, 0.2, 0, -0.9) }],
    ['r', 0.5, { ...hold(0.3, -0.08, 0.28, 0.2, -0.9), lean: 0.25 }],
  ]),
  // Crossing the Alps: rears on his stick horse as if somebody were painting it, and both his boots go out
  // behind him when it has had enough (napoleonbuck.js: his hat, and his face).
  bair: air([
    ['w', 0.45, { nag: 0.66, lean: -0.16, hipY: 0.84, hipX: -0.1, nod: -0.16, footNx: 0.16, footNy: 0.2, footNp: 0.35, footFx: 0.3, footFy: 0.3, footFp: 0.35, armN: 0.75, bendN: 0.95, outN: 0.35, armF: -0.8, bendF: 0.05, growF: 1.2, outF: 0.2 }],
    ['w', 0.72, { nag: 0.72, armF: -1 }],
    ['w', 1, { nag: -0.5, lean: 0.98, hipX: -0.4, hipY: 0.98, nod: -0.72, footNx: -1.34, footNy: 0.7, footNp: -1.5, footFx: -1.26, footFy: 0.9, footFp: -1.4, armN: 0.42, bendN: 0.35, growN: 1.15, outN: 0.5, armF: -1.5, bendF: 0.3, growF: 1.15, outF: 0.3 }],
    ['a', 1, { nag: -0.62, footNy: 0.76, footFy: 0.98 }],
    ['r', 0.3, { nag: 0.35, lean: 0.4, hipX: -0.08, hipY: 0.9, nod: -0.2, footNx: -0.5, footNy: 0.36, footNp: -0.8, footFx: -0.3, footFy: 0.5, footFp: -0.6, armN: 0.5, bendN: 0.8, armF: -0.9 }],
    ['r', 0.6, { nag: 0.1, lean: 0.1, footNx: -0.2, footNy: 0.2, footNp: -0.4, footFx: 0.1, footFy: 0.26, footFp: 0, armN: D - 0.5, bendN: 1.1, armF: D - 1.2 }],
  ]),
  // Hat Butt: tucks, then stretches up into it, arms at his sides like a soldier.
  uair: air([
    ['w', 0.7, { hipY: 0.7, lean: 0.3, nod: 0.35, footNy: 0.34, footFy: 0.36, armN: D - 0.3, bendN: 1.2, armF: D - 0.8, bendF: 1.2 }],
    ['w', 1, { hipY: 0.92, lean: -0.05, nod: -0.12, footNy: 0, footFy: 0.04, footNx: -0.08, footFx: 0.08, footNp: -0.9, footFp: -0.9, armN: D + 0.12, bendN: 0.04, armF: D - 0.5, bendF: 0.04, outN: 0.35, outF: 0.35, sx: 0.94, sy: 1.1 }],
    ['a', 1, {}],
    ['r', 0.4, { hipY: 0.84, sx: 1, sy: 1 }],
  ]),
  // Waterloo: crouched on a cannonball, holding on to nothing.
  dair: air([
    ['w', 0.4, { hipY: 0.9, footNx: -0.16, footFx: 0.16, footNy: 0.3, footFy: 0.3, footNp: 0, footFp: 0, armN: PI + 0.3, bendN: 0.4, armF: -0.4, bendF: 0.5 }],
    ['w', 1, { hipY: 0.84, footNy: 0.36, footFy: 0.36, armN: PI + 0.75, bendN: 0.2, armF: U + 0.65, bendF: 0.25, lean: 0.08, nod: -0.1, outN: 0.3, outF: 0.3 }],
    ['a', 1, {}],
    ['r', 0.4, { hipY: 0.72, armN: PI - 0.3, armF: 0.4 }],
  ]),
  // Field Cannon: heaved up over his head, set down on the beat, and his fingers in his ears.
  nspecial: [
    ['w', 0, { ...GUARD, ik: 0, tuck: 0 }],
    ['w', 0.55, { armN: U - 0.25, bendN: 0.5, armF: U - 0.45, bendF: 0.5, lean: -0.2, hipY: 0.82, hipX: -0.06, nod: -0.25 }],
    ['w', 1, { armN: 0.6, bendN: 0.15, armF: 0.45, bendF: 0.15, growN: 1.1, growF: 1.1, lean: 0.55, hipY: 0.66, hipX: 0.06, nod: 0.05, footFx: 0.34, footNx: -0.3 }],
    ['a', 0.6, {}],
    ['r', 0.35, { armN: U + 0.75, bendN: 2.2, armF: U + 0.65, bendF: 2.2, growN: 1, growF: 1, outN: 0.75, outF: 0.75, lean: -0.16, hipY: 0.72, hipX: -0.08, nod: 0.2 }],
    ['r', 0.75, { hipY: 0.67, lean: -0.24, nod: 0.32, hipX: -0.11 }], // wincing
    ['r', 1, { ...GUARD, ik: 0, tuck: 0 }],
  ],
  // Cavalry Charge: one hand on the reins, the other waving everybody on (napoleonanim.js gallops).
  sspecial: [
    ['w', 0, { ...GUARD, tuck: 0 }],
    ['w', 0.5, { ...hold(0.2, 0.1, 0.24, 0, D), lean: -0.25, hipY: 0.88, footNy: 0.1, footFy: 0.1, armF: U + 0.2, bendF: 0.4 }],
    ['w', 1, { ...hold(0.4, 0.02, 0.2, 0, D), lean: 0.16, hipY: 0.86, armF: U + 0.5, bendF: 0.2, outF: 0.3, nod: -0.1 }],
    ['a', 1, {}],
    ['r', 1, { ...GUARD, tuck: 0 }],
  ],
  // Human Cannonball: arms in and down the barrel, then out of it like an arrow (`rot` is the pose's).
  uspecial: [
    ['w', 0, { ...GUARD, ik: 0, tuck: 0 }],
    ['w', 0.4, { hipY: 0.98, footNy: 0.3, footFy: 0.3, armN: U + 0.3, bendN: 0.5, armF: U - 0.3, bendF: 0.5, footNx: -0.08, footFx: 0.08 }],
    ['w', 0.8, { hipY: 0.52, footNy: 0, footFy: 0, armN: U + 0.25, bendN: 1.2, armF: U - 0.25, bendF: 1.2, nod: 0.25 }],
    ['w', 1, { hipY: 0.86, armN: U + 0.08, bendN: 0.04, armF: U - 0.08, bendF: 0.04, growN: 1.1, growF: 1.1, outN: 0.15, outF: 0.15, lean: 0, nod: -0.2, footNx: -0.05, footFx: 0.05, footNy: 0.02, footFy: 0.05, footNp: -1.1, footFp: -1.1 }],
    ['a', 1, {}],
    ['r', 1, { ...AIR }],
  ],
  // The Portrait: hold still, chin up.
  dspecial: [
    ['w', 0, { ...GUARD }],
    ['w', 0.3, { lean: -0.16, nod: -0.3, hipY: 0.785, yaw: D - 1.1, footFx: 0.26, footNx: -0.14, footFp: 0.12 }],
    ['a', 1, {}],
    ['r', 1, { ...GUARD }],
  ],
  // And the answer: the glove, all the way round.
  riposte: [
    ['w', 0, { ...GUARD, tuck: 0 }],
    ['w', 0.6, { ...hold(-0.24, 0.3, 0.34, 2.6, 0.4), twist: -0.95, hipTwist: -0.4, hipX: -0.12, hipY: 0.7, lean: -0.1, nod: 0 }],
    ['w', 0.85, { ...hold(0.14, 0.26, 0.5, 1.5, 0.15), twist: -0.2 }],
    ['w', 1, { ...hold(0.58, 0.26, 0.12, 0.2, 0.05), twist: 0.6, hipTwist: 0.35, hipX: 0.24, hipY: 0.72, lean: 0.32, footFx: 0.48, footNp: -0.6 }],
    ['a', 1, { ...hold(0.36, 0.24, -0.12, -1.2, 0), twist: 0.9 }],
    ['r', 0.4, { ...hold(0.3, 0.16, 0, -1.2, -0.4), twist: 0.6, lean: 0.14 }],
    ['r', 1, { ...GUARD, tuck: 0 }],
  ],
  ledgeAttack: [
    ['w', 0, { ...GUARD, tuck: 0, hipY: 0.6 }],
    ['w', 0.6, { ...hold(-0.1, 0.06, 0.36, 0.1, 0), hipY: 0.58, lean: 0.1, twist: -0.4 }],
    ['w', 1, { ...hold(0.56, -0.04, 0.12, 0, -0.1), hipY: 0.6, lean: 0.45, twist: 0.6, hipX: 0.12, footFx: 0.42, footNx: -0.36, footNp: -0.6 }],
    ['a', 1, {}],
    ['r', 1, { ...GUARD, tuck: 0 }],
  ],
  grab: [
    ['w', 0, { ...GUARD }],
    ['w', 0.6, { armF: D + 0.2, bendF: 1.7, twist: 0.3, hipX: -0.06 }],
    ['w', 1, { armF: -0.1, bendF: 0.15, growF: 1.2, twist: -0.45, lean: 0.3, hipX: 0.2, hipY: 0.72, footFx: 0.42, footNp: -0.5, fist: 0.3 }],
    ['a', 1, {}],
    ['r', 0.4, { armF: 0.4, lean: 0.18 }],
    ['r', 1, { ...GUARD }],
  ],
  // Holding somebody his far hand goes to their collar by itself (grapple3d.js); this is the rest of him.
  // The pummel is a knee, without taking his hand out of his coat.
  pummel: [
    ['w', 0, { ...HOLD }],
    ['w', 0.5, { lean: -0.12, footNx: -0.34, footNy: 0.05, hipY: 0.75 }],
    ['w', 1, { lean: -0.2, hipX: 0.16, hipY: 0.82, footNx: 0.3, footNy: 0.46, footNp: -0.4 }],
    ['a', 1, {}],
    ['r', 1, { ...HOLD }],
  ],
  // Exile: shows them where they are going, and boots them there.
  fthrow: [
    ['w', 0, { ...HOLD, ik: 0, tuck: 0 }],
    ['w', 0.35, { armN: -0.25, bendN: 0.05, growN: 1.15, twist: 0.35, lean: -0.1, nod: -0.25 }],
    ['w', 0.7, { armN: -0.35, footNx: -0.42, footNy: 0.24, footNp: -0.8, lean: 0.1, hipX: -0.06 }],
    ['w', 1, { armN: PI - 0.5, bendN: 0.4, growN: 1, armF: PI + 0.2, bendF: 0.4, footNx: 0.68, footNy: 0.44, footNp: 0.5, lean: -0.38, hipX: 0.12, hipY: 0.79, twist: -0.3, nod: 0.1 }],
    ['a', 1, {}],
    ['r', 0.45, { footNx: 0.2, footNy: 0.2, footNp: 0, lean: -0.1 }],
    ['r', 1, { ...GUARD, ik: 0, tuck: 0 }],
  ],
  // Retreat: up, over his head, and he faces the other way.
  bthrow: [
    ['w', 0, { ...HOLD, ik: 0, tuck: 0 }],
    ['w', 0.34, { hipY: 0.6, lean: 0.2, hipX: 0.1 }],
    ['w', 0.66, { hipY: 0.82, lean: -0.4, nod: -0.3, armN: U + 0.1, bendN: 0.2, armF: U - 0.1, bendF: 0.2 }],
    ['w', 1, { hipY: 0.72, lean: 0.45, nod: -0.1, hipX: 0.1, armN: 0.2, bendN: 0.1, armF: 0.1, bendF: 0.1, footFx: 0.36, footNx: -0.32, footNp: -0.5 }],
    ['a', 1, { lean: 0.55 }],
    ['r', 0.4, { armN: 0.8, armF: 0.9 }],
    ['r', 1, { ...GUARD, ik: 0, tuck: 0 }],
  ],
  // Loading Drill: up, down the barrel, and touched off.
  uthrow: [
    ['w', 0, { ...HOLD, ik: 0, tuck: 0 }],
    ['w', 0.4, { hipY: 0.82, lean: -0.12, armN: U + 0.6, bendN: 0.2, armF: U + 0.5, bendF: 0.2, nod: -0.2 }],
    ['w', 0.72, { hipY: 0.64, lean: 0.42, armN: 0.35, bendN: 0.3, armF: 0.3, bendF: 0.3, nod: 0.1 }],
    ['w', 0.88, { hipY: 0.7, lean: 0, armN: U + 0.8, bendN: 2.1, armF: U + 0.7, bendF: 2.1, outN: 0.7, outF: 0.7, nod: 0.2 }],
    ['w', 1, { lean: -0.2, hipX: -0.1 }],
    ['a', 1, {}],
    ['r', 0.5, { lean: -0.1, nod: -0.4 }],
    ['r', 1, { ...GUARD, ik: 0, tuck: 0 }],
  ],
  // The Coronation: down onto the floor, with ceremony.
  dthrow: [
    ['w', 0, { ...HOLD, ik: 0, tuck: 0 }],
    ['w', 0.35, { hipY: 0.84, lean: -0.2, armN: U + 0.2, bendN: 0.4, armF: U + 0.4, bendF: 0.4, nod: -0.25 }],
    ['w', 0.62, { hipY: 0.6, lean: 0.55, armN: 0.75, bendN: 0.1, armF: 0.65, bendF: 0.1, nod: 0.1, footFx: 0.36, footNx: -0.32 }],
    ['w', 1, { hipY: 0.57, lean: 0.62 }],
    ['a', 1, {}],
    ['r', 0.5, { hipY: 0.66, lean: 0.25 }],
    ['r', 1, { ...GUARD, ik: 0, tuck: 0 }],
  ],
};
TRACKS.headbutt = TRACKS.uair;
// Grand Battery, his super: out with the sabre, up on his toes with it over his head, and down: fire
// everything. What comes is gadgets.js's.
TRACKS.super = [
  ['w', 0, { ...GUARD, tuck: 0 }],
  ['w', 0.45, { ...hold(0.06, 0.02, 0.42, 2.4, 0.35), twist: -0.3, hipX: -0.05, hipY: 0.74, nod: 0.02 }],
  ['w', 1, { ...hold(0.08, 0.6, 0.24, 0, D + 0.05), twist: -0.15, hipX: 0, hipY: 0.83, lean: -0.14, nod: -0.34, footNx: -0.16, footFx: 0.2, footNp: -0.45, footFp: -0.35 }],
  ['a', 0.5, { ...hold(0.02, 0.64, 0.24, 0, D + 0.3), hipY: 0.845, lean: -0.2 }],
  ['a', 0.72, { ...hold(0.6, 0.18, 0.12, 0, -0.06), twist: 0.6, hipTwist: 0.3, hipX: 0.16, hipY: 0.66, lean: 0.3, nod: -0.1, footFx: 0.5, footNx: -0.36, footNp: -0.6, footFp: 0, armF: PI + 0.4, bendF: 0.3, hip: 0 }],
  ['a', 1, { ...hold(0.6, 0.14, 0.12, 0, -0.12), lean: 0.34 }],
  ['r', 0.5, { ...hold(0.52, 0.2, 0.18, 0, 0.1), lean: 0.2, twist: 0.45 }],
  ['r', 1, { ...GUARD, tuck: 0 }],
];
for (const track of Object.values(TRACKS)) for (const [, , to] of track) if ('armF' in to) to.hip ??= 0;

export const NAPOLEON_MOVES = { tracks: TRACKS, guard: GUARD, hold: HOLD };
