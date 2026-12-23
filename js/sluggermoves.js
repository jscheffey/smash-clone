// Hand-set key poses for the Slugger's 3D moves (anim3d.js plays them; ?render=3d only), in the same
// format as chudmoves.js: each key is [phase, at, channels], placed on the move's own startup /
// active / recovery, so the bat arrives with the hitbox. He is a ballplayer: he loads behind his
// shoulder, swings level through the camera side and wraps the follow-through round. Pure data.
//
// Arm and bat angles are on screen (0 forward, π/2 down, −π/2 up, π back). On top of the Animator's
// channels (sluggeranim.js): `bat` and `batOut` (where the bat points, and how far toward the
// camera), `batYaw` (turns the bat and bat arm round him: a level swing), `two` (the off hand on the
// bat too), `needle` (where the syringe points) and `flex` (the double biceps).
const PI = Math.PI;
const TAU = PI * 2;
const D = PI / 2;

/** His stance, and where a channel starts if a track doesn't set it first. */
export const GUARD = {
  armN: 1.15, bendN: 2.1, armF: D - 0.25, bendF: 0.6, growN: 1, growF: 1, outN: 0.2, outF: 0.22, fist: 1.1,
  yaw: D - 0.66, lean: 0.04, twist: -0.1, hipTwist: 0, sway: 0, nod: 0, hipX: 0, hipY: 0.79,
  footNx: 0.2, footNy: 0, footNp: 0, footFx: -0.24, footFy: 0, footFp: 0,
  bat: -2.42, batOut: 0.12, batYaw: 0, two: 0, needle: 0, flex: 0,
};
/** Loose in the air, the bat cocked behind him. */
const AIR = {
  ...GUARD, armN: 0.95, bendN: 1.3, armF: D - 0.6, bendF: 1.0, bat: -2.75, hipY: 0.832,
  footNx: 0.18, footNy: 0.18, footFx: -0.2, footFy: 0.1, footNp: -0.2, footFp: -0.4,
};
const air = (keys, last = AIR) => [['w', 0, { ...AIR }], ...keys, ['r', 1, { ...last }]];

/** Loaded for a level swing: hands back by his ear, the bat up behind him. */
const LOAD = { two: 1, batYaw: -2.5, armN: 0.3, bendN: 1.35, bat: -1.15, batOut: 0.1 };
/** Contact: both arms out, the bat level, the hips through. */
const CONTACT = {
  two: 1, batYaw: -0.05, armN: 0.12, bendN: 0.1, growN: 1.22, growF: 1.15, bat: 0.03,
  twist: 0.55, hipTwist: 0.35, lean: 0.3, hipX: 0.28, hipY: 0.72,
  footNx: 0.5, footNy: 0, footFx: -0.36, footFp: -0.7,
};
/** Wrapped round the far shoulder. */
const WRAP = { batYaw: 2.2, armN: -0.35, bendN: 0.8, growN: 1.05, growF: 1, bat: -0.5, twist: 0.85 };

export const TRACKS = {
  // Bat poke: the knob shoved out in front, the barrel back.
  jab: [
    ['w', 0, { ...GUARD }],
    ['w', 0.6, { armN: 2.2, bendN: 1.7, bat: -3.05, twist: -0.45, hipX: -0.07, hipY: 0.77 }],
    ['w', 1, { armN: 0.02, bendN: 0.06, growN: 1.3, bat: -3.12, batOut: 0.22, twist: 0.5, lean: 0.34, hipX: 0.42, footNx: 0.54, footFp: -0.6 }],
    ['a', 1, {}],
    ['r', 0.35, { armN: 0.6, bendN: 0.9, growN: 1, twist: 0.2, lean: 0.15, hipX: 0.15 }],
    ['r', 1, { ...GUARD }],
  ],
  // The Home Run Swing: steps and coils, then the whole of him comes round.
  side: [
    ['w', 0, { ...GUARD }],
    ['w', 0.45, { ...LOAD, twist: -0.7, hipX: -0.12, hipY: 0.74, lean: -0.06, footNx: 0.14, footNy: 0.14, footFx: -0.4, nod: 0.05 }],
    ['w', 0.78, { batYaw: -2.8, bat: -1.3, twist: -1.0, hipX: -0.19, footNy: 0.2 }],
    ['w', 1, { ...CONTACT, nod: 0 }],
    ['a', 1, { batYaw: 0.45, lean: 0.33 }],
    ['r', 0.22, { ...WRAP }],
    ['r', 0.62, { batYaw: 2.5, bat: -0.95, twist: 0.5, lean: 0.14, hipY: 0.76 }],
    ['r', 1, { ...GUARD }],
  ],
  // Pop-Up: drops the barrel and sweeps it up and over his head.
  up: [
    ['w', 0, { ...GUARD }],
    ['w', 0.55, { two: 1, hipY: 0.66, lean: 0.3, armN: 1.25, bendN: 0.9, bat: 0.7, twist: -0.5, hipX: -0.05, footNx: 0.34, footFx: -0.34, nod: 0.1 }],
    ['w', 1, { armN: -0.3, bendN: 0.2, growN: 1.22, growF: 1.15, bat: -0.45, hipY: 0.82, hipX: 0.12, lean: 0.02, twist: 0.2, nod: -0.15 }],
    ['a', 0.4, { armN: -1.45, bat: -1.55, growN: 1.3, lean: -0.1, footFp: -0.6 }],
    ['a', 1, { armN: -2.2, bat: -2.35, lean: -0.24, nod: -0.3 }],
    ['r', 0.3, { armN: -2.55, bat: -2.9, bendN: 0.6, growN: 1.05, twist: 0.5 }],
    ['r', 1, { ...GUARD }],
  ],
  // Grounder: down on his haunches, a low sweep in front, then round behind.
  down: [
    ['w', 0, { ...GUARD }],
    ['w', 0.7, { two: 1, hipY: 0.55, lean: 0.4, batYaw: -1.9, armN: 0.9, bendN: 0.7, bat: 0.1, twist: -0.5, footNx: 0.36, footFx: -0.4 }],
    ['w', 1, { batYaw: 0, armN: 1.0, bendN: 0.12, growN: 1.18, bat: 0.26, hipY: 0.48, lean: 0.55, hipX: 0.1, twist: 0.25 }],
    ['a', 0.35, {}],
    ['a', 0.72, { batYaw: -3.1, lean: 0.25, hipX: -0.12, twist: -0.7 }],
    ['a', 1, {}],
    ['r', 0.35, { batYaw: -3.3, hipY: 0.6, lean: 0.2 }],
    ['r', 1, { ...GUARD }],
  ],
  // Fungo: holds the ball out, tosses it up and drives it.
  nspecial: [
    ['w', 0, { ...GUARD }],
    ['w', 0.4, { armN: 1.6, bendN: 1.5, bat: -2.3, armF: 0.55, bendF: 0.8, hipY: 0.77, hipX: -0.06, nod: 0.1 }],
    ['w', 0.7, { ...LOAD, two: 0, armF: -0.75, bendF: 0.2, twist: -0.6, lean: -0.08, hipX: -0.14, footNx: 0.14, footFx: -0.36, nod: -0.2 }],
    ['w', 0.86, { two: 1, armF: 0.3 }],
    ['w', 1, { ...CONTACT, growN: 1.15, lean: 0.22, hipX: 0.2, hipY: 0.74, footNx: 0.42, nod: 0 }],
    ['a', 1, { batYaw: 0.5 }],
    ['r', 0.3, { ...WRAP }],
    ['r', 1, { ...GUARD }],
  ],
  // Charge the Mound: the bat on his back, head down, arms out for the grab.
  sspecial: [
    ['w', 0, { lean: 0.1, armN: 1.2, bendN: 1.5, armF: D, bendF: 1.2, outN: 0.2, outF: 0.2, twist: -0.1, hipX: 0, nod: 0 }],
    ['w', 0.6, { lean: -0.2, hipX: -0.16, twist: -0.5, armN: D + 0.9, bendN: 1.2, armF: D + 0.8, bendF: 1.2, outN: 0.5, outF: 0.5 }],
    ['w', 1, { lean: 0.95, hipX: 0.22, twist: 0.2, armN: 0.35, bendN: 0.6, armF: 0.2, bendF: 0.5, outN: 0.65, outF: 0.65, nod: -0.5 }],
    ['a', 0.55, { armN: 0.05, armF: 0.55 }],
    ['a', 1, { lean: 1.02 }],
    ['r', 0.45, { lean: 0.35, armN: D - 0.3, bendN: 1.4, armF: D + 0.2, bendF: 1.2, nod: 0.1, outN: 0.2, outF: 0.2 }],
    ['r', 1, { lean: 0.04, hipX: 0, twist: -0.1, armN: 1.15, bendN: 2.1, armF: D - 0.25, bendF: 0.6, nod: 0 }],
  ],
  // Pole Vault: plants the barrel, goes up and over it, and brings it back up behind him. The bat's
  // last angle is one turn on from AIR's, so it comes round the back rather than through his face.
  uspecial: [
    ['w', 0, { ...GUARD }],
    ['w', 0.6, { two: 1, armN: 0.75, bendN: 0.3, bat: 1.45, batOut: 0.05, lean: 0.35, hipY: 0.64, twist: 0, footNx: 0.2, footFx: -0.3 }],
    ['w', 1, { armN: 1.1, bendN: 0.2, bat: 1.75, lean: 0.5, hipY: 0.86, footNx: -0.25, footNy: 0.25, footFx: -0.45, footFy: 0.25, footNp: -0.8, footFp: -0.9 }],
    ['a', 0.5, { armN: 1.75, bat: 1.9, lean: 0.2, growN: 1.2, growF: 1.2, footNx: 0.35, footNy: 0.55, footFx: 0.1, footFy: 0.45, footNp: 0.2, footFp: 0 }],
    ['a', 1, { armN: 2.5, bat: 2.5, lean: -0.15, footNx: 0.45, footNy: 0.5 }],
    ['r', 0.45, { armN: TAU - 1.9, bat: TAU - 2.0, bendN: 0.7, two: 0, lean: 0, growN: 1, growF: 1, footNx: 0.2, footNy: 0.25, footFx: -0.2, footFy: 0.15, footNp: -0.2, footFp: -0.4 }],
    ['r', 1, { ...AIR, armN: AIR.armN + TAU, bat: AIR.bat + TAU }],
  ],
  // The Juice: fetches the syringe round behind, jabs it in, leaps, and flexes at the camera.
  dspecial: [
    ['w', 0, { ...GUARD }],
    ['w', 0.4, { armN: D + 0.2, bendN: 0.8, needle: -0.5, yaw: D - 0.15, lean: 0.05, armF: D - 0.5 }],
    ['w', 0.72, { armN: PI - 0.15, bendN: 0.4, growN: 1.2, needle: 0.15, twist: -0.55, lean: -0.08, nod: 0.25, footNx: 0.28, armF: D - 0.9 }],
    ['w', 0.92, { armN: PI - 0.55, bendN: 0.25, needle: 0.45, twist: -0.3, hipX: 0.06, lean: 0.1, nod: 0 }],
    ['w', 1, { hipY: 0.86, hipX: 0.16, lean: -0.14, nod: -0.5, footNy: 0.1, footFy: 0.08, footNp: -0.5, footFp: -0.6, twist: 0 }],
    ['a', 0.6, { flex: 1, hipY: 0.77, hipX: 0, lean: -0.1, nod: -0.15, yaw: 0.3, armN: 0, armF: 0, bendN: 1.5, bendF: 1.5, footNx: 0.34, footFx: -0.34, footNy: 0, footFy: 0, footNp: 0, footFp: 0 }],
    ['a', 1, {}],
    ['r', 0.65, {}],
    ['r', 1, { ...GUARD }],
  ],
  // Climbs up and sweeps the bat along the edge.
  ledgeAttack: [
    ['w', 0, { ...GUARD }],
    ['w', 0.6, { two: 1, hipY: 0.6, batYaw: -2.4, armN: 0.6, bendN: 1.0, bat: 0, lean: 0.3, twist: -0.6 }],
    ['w', 1, { batYaw: 0, armN: 0.8, bendN: 0.12, growN: 1.2, bat: 0.24, lean: 0.55, hipY: 0.55, hipX: 0.16, twist: 0.4, footNx: 0.5, footFx: -0.36 }],
    ['a', 1, { batYaw: 0.6 }],
    ['r', 0.5, { batYaw: 1.8, bat: -0.4, lean: 0.3 }],
    ['r', 1, { ...GUARD }],
  ],
  // Collar grab: one long arm, open-handed.
  grab: [
    ['w', 0, { ...GUARD }],
    ['w', 0.6, { armN: 2.0, bendN: 1.2, fist: 0.2, twist: -0.4, hipX: -0.06 }],
    ['w', 1, { armN: -0.05, bendN: 0.08, growN: 1.3, fist: 0.05, twist: 0.5, lean: 0.3, hipX: 0.24, hipY: 0.75, footNx: 0.48, footFp: -0.5, outN: 0.15 }],
    ['a', 1, {}],
    ['r', 0.4, { armN: 0.4, bendN: 0.8, growN: 1.05, lean: 0.2 }],
    ['r', 1, { ...GUARD }],
  ],
  // The two throws' follow-throughs (while he still holds them, the arms follow them instead).
  // Fastball: the arm carries on down across him.
  fthrow: [
    ['w', 0, { ...GUARD }],
    ['w', 1, { armN: -0.3, bendN: 0.2, growN: 1.2, twist: 0.6, lean: 0.35, hipX: 0.22, footNx: 0.46 }],
    ['a', 1, { armN: 1.0, lean: 0.45 }],
    ['r', 0.6, { armN: 1.4, bendN: 0.6, growN: 1, lean: 0.22 }],
    ['r', 1, { ...GUARD }],
  ],
  // Batting Practice: they're up, and he swings for them.
  bthrow: [
    ['w', 0, { ...GUARD }],
    ['w', 1, { ...LOAD, twist: -0.8, lean: -0.05, hipX: -0.14 }],
    ['a', 1, { ...CONTACT }],
    ['r', 0.3, { ...WRAP }],
    ['r', 1, { ...GUARD }],
  ],
  // Batting Circle: all the way round with the bat out.
  nair: air([
    ['w', 0, { rot: 0 }], // a level spin, not the 2D art's cartwheel
    ['w', 1, { rot: 0, armN: 0.05, bendN: 0.08, growN: 1.25, bat: -0.03, batOut: 0.05, armF: PI - 0.3, bendF: 0.3, growF: 1.15, outF: 0.6, batYaw: 0, footNx: 0.4, footNy: 0.25, footFx: -0.4, footFy: 0.18, twist: 0 }],
    ['a', 0.5, { batYaw: PI, yaw: GUARD.yaw + PI }],
    ['a', 1, { batYaw: TAU, yaw: GUARD.yaw + TAU }],
    ['r', 0.5, { batYaw: TAU + 0.35, armN: 0.6, bendN: 1.0, growN: 1, growF: 1, bat: -1.4 }],
  ], { ...AIR, batYaw: TAU, yaw: GUARD.yaw + TAU }),
  // Chop Swing: up behind his head and down through them.
  fair: air([
    ['w', 0.7, { two: 1, armN: -2.0, bendN: 0.9, bat: -2.6, lean: -0.15, hipX: -0.08, footNx: 0.25, footNy: 0.45, footFy: 0.35, nod: -0.1 }],
    ['w', 1, { armN: -0.8, bendN: 0.15, growN: 1.2, growF: 1.15, bat: -0.75, lean: 0.2, hipX: 0.05 }],
    ['a', 0.5, { armN: 0.3, bat: 0.45, growN: 1.28, lean: 0.48, hipX: 0.15, nod: 0.1 }],
    ['a', 1, { armN: 0.8, bat: 0.95 }],
    ['r', 0.45, { armN: 1.0, bat: 1.2, bendN: 0.6, growN: 1, growF: 1, lean: 0.3 }],
  ]),
  // Backhand: swung out behind him with one hand.
  bair: air([
    ['w', 0.7, { batYaw: 0, armN: 0.2, bendN: 0.6, bat: -0.6, twist: 0.5, lean: 0.1 }],
    ['w', 1, { batYaw: -PI, armN: 0.1, bendN: 0.1, growN: 1.22, bat: 0.05, twist: -0.6, lean: 0.15, hipX: -0.1, footNx: 0.3, footNy: 0.3, footFx: -0.35, footFy: 0.25 }],
    ['a', 1, { batYaw: -PI - 0.35 }],
    ['r', 0.45, { batYaw: -PI - 0.55, armN: 0.6, bendN: 0.8, bat: -0.4, growN: 1 }],
  ]),
  // Can of Corn: straight up over his cap.
  uair: air([
    ['w', 0.6, { two: 1, armN: 0.2, bendN: 1.3, bat: -0.3, lean: 0.2, footNy: 0.4, footFy: 0.3 }],
    ['w', 1, { armN: -D - 0.05, bendN: 0.05, growN: 1.3, growF: 1.25, bat: -D + 0.08, lean: -0.1, nod: -0.3 }],
    ['a', 1, { armN: -D - 0.45, bat: -D - 0.6, lean: -0.18 }],
    ['r', 0.5, { armN: -D - 0.6, bendN: 0.8, bat: -2.4, growN: 1, growF: 1, nod: 0 }],
  ]),
  // Cleats: the bat held up out of the way, both feet driven down.
  dair: air([
    ['w', 0.8, { footNx: 0.22, footNy: 0.6, footFx: -0.1, footFy: 0.55, armN: -1.8, bendN: 0.6, bat: -2.0, armF: -1.3, bendF: 0.6, lean: 0.15 }],
    ['w', 1, { footNx: 0.1, footNy: -0.22, footNp: 0, footFx: -0.08, footFy: -0.2, footFp: 0, hipY: 0.87, armN: -1.9, bendN: 0.25, bat: -1.75, armF: -1.2, bendF: 0.3, outN: 0.6, outF: 0.6, lean: -0.05 }],
    ['a', 1, {}],
  ]),
};

/** For anim3d.js's movePose. */
export const SLUGGER_MOVES = { tracks: TRACKS, guard: GUARD };
