// Hand-set key poses for the Slugger's 3D moves (anim3d.js plays them; ?render=3d only), placed on
// each move's own startup / active / recovery like chudmoves.js, so the bat arrives with the hitbox.
// He holds the bat in both hands, so these say where the BAT is, and sluggerprops.js brings his
// hands to it. Where a motion-capture clip has his body (sluggerclips.js: side and the roar) only
// the bat channels here are seen. Pure data.
//
// The bat's channels (model units, in the way he faces: +x forward, +y up, +z toward the camera):
//   gx gy gz   where the grip is, from his chest joint
//   az         which way the barrel points round him: 0 forward, π/2 at the camera, π back
//   el         and how far up (past π/2 it leans back over the top)
//   two        his other hand on the bat too (0–1)
//   ik         his arms follow the bat (1) or the armN…/bendN channels (0: the syringe)
// The rest are anim3d.js's (arm angles are on screen: 0 forward, π/2 down, −π/2 up).
import { mirrorPose } from './anim3d.js';
import { timingOf } from './figure.js';

const PI = Math.PI;
const TAU = PI * 2;
const D = PI / 2;
const U = -PI / 2;

/** His stance, and where a channel starts if a track doesn't set it first. */
export const GUARD = {
  armN: 1.15, bendN: 2.1, armF: D - 0.25, bendF: 0.6, growN: 1, growF: 1, outN: 0.2, outF: 0.22, fist: 1.1,
  yaw: D - 0.66, lean: 0.02, twist: -1.2, hipTwist: -0.7, sway: 0, nod: 0, hipX: -0.05, hipY: 0.765,
  footFx: 0.34, footFy: 0, footFp: 0, footNx: -0.38, footNy: 0, footNp: 0,
  gx: -0.36, gy: 0.44, gz: 0.24, az: PI - 0.45, el: 2.1, two: 1, ik: 1, needle: 0, flex: 0,
};
/** Loose in the air, the bat cocked behind him. */
const AIR = {
  ...GUARD, armF: D - 0.6, bendF: 1.0, gx: -0.3, gy: 0.4, gz: 0.26, hipY: 0.832, twist: -1,
  footFx: 0.18, footFy: 0.18, footNx: -0.2, footNy: 0.1, footFp: -0.2, footNp: -0.4,
};
const air = (keys, last = AIR) => [['w', 0, { ...AIR }], ...keys, ['r', 1, { ...last }]];
/** The bat: where the grip is, and where the barrel points. */
const bat = (gx, gy, gz, az, el) => ({ gx, gy, gz, az, el });

/**
 * `turn` radians into a spin: his whole body round, the bat held out in front of it at `reach`.
 * (Turning him by +θ takes the bat's azimuth down by θ.)
 */
export const spin = (turn, reach = 0.42, el = -0.04) => {
  const yaw = GUARD.yaw + turn;
  const az = D - yaw;
  return { yaw, ...bat(reach * Math.cos(az), 0.12, reach * Math.sin(az), az, el) };
};
/** Keys every quarter turn from move frame `from` to `to`, `turns` times round, in an `a` phase. */
const whirl = (from, to, turns, startup, active, extra = () => ({})) => Array.from({ length: turns * 4 }, (_, i) => {
  const k = (i + 1) / (turns * 4);
  return ['a', (from + (to - from) * k - startup) / active, { ...spin(k * turns * TAU), ...extra(i) }];
});
/** The stance, `turns` whole turns on (so a track can end a spin without unwinding it). */
const after = (pose, turns) => ({ ...pose, yaw: pose.yaw + turns * TAU, az: pose.az - turns * TAU });

/** After his back air the bat goes up in the air and once round: from and to which share of the recovery, and how high. */
const FLIP = { from: 0.13, to: 0.82, up: 0.62 };

/** How far through that it is on this frame, 0 to 1; null while he has hold of it. */
export function flipping(f, alpha = 0) {
  if (!f.move || f.moveId !== 'bair') return null;
  const { startup, active, recovery } = timingOf(f.move);
  const k = ((f.stateFrame + alpha - startup - active) / recovery - FLIP.from) / (FLIP.to - FLIP.from);
  return k > 0 && k < 1 ? k : null;
}
/** ...and so where it is: { up, turn } from where he would be holding it. */
export const flipAt = (k) => ({ up: FLIP.up * 4 * k * (1 - k), turn: TAU * k });

/** How long the bat is drawn at the blow, for a cartoon's smear: these swing at things further off than it reaches. */
const LONG = { side: 1.24, bair: 1.2, uair: 1.12, up: 1.1, fair: 1.08 };
/** ...and on this frame (1: as it is): out in a step, and back over a few. */
export function stretched(f, alpha = 0) {
  const most = f.move && LONG[f.moveId];
  if (!most) return 1;
  const { startup, active } = timingOf(f.move);
  const t = f.stateFrame + alpha - startup;
  return 1 + (most - 1) * Math.max(0, Math.min(1, t < 0 ? t + 2 : (active + 5 - t) / 5));
}

/** Somebody by the collar at arm's length, the bat cocked in his other fist. */
const HOLD = {
  ...GUARD, ...bat(-0.26, 0.4, 0.34, PI - 0.35, 1.5), two: 0, armF: 0, bendF: 0.5,
  twist: -0.35, hipTwist: -0.2, lean: 0.02, hipX: 0, hipY: 0.77, footFx: 0.36, footNx: -0.34,
};
/** Halfway into slinging somebody over his shoulder. */
const SLUNG = {
  ...HOLD, hipY: 0.82, lean: -0.3, nod: -0.3, twist: 0.1, armF: -D - 0.2, bendF: 0.2, ...bat(0.1, 0.1, 0.4, 0.6, -0.2),
};
/** Legs and body for the big swing, at contact. */
const DRIVE = { twist: 0.55, hipTwist: 0.35, lean: 0.24, hipX: 0.12, hipY: 0.76, footFx: 0.42, footFy: 0, footNx: -0.3, footNp: -0.5 };

export const TRACKS = {
  // Triple Play: knob jab, backhand tap, pop-up swing.
  jab: [
    ['w', 0, { ...GUARD }],
    ['w', 0.4, { ...bat(-0.06, 0.14, 0.34, PI, 0.15), twist: -0.6, hipX: -0.07, hipY: 0.77 }],
    ['w', 0.85, { ...bat(0.85, 0.14, 0.16, PI + 0.1, 0.06), twist: 0.45, hipTwist: 0.1, lean: 0.42, hipX: 0.28, footFx: 0.42, footNp: -0.3 }],
    ['a', 0.12, {}], // the knob lands
    ['a', 0.25, { ...bat(0.2, 0.18, 0.4, 1.75, 0.3), twist: -0.15, lean: 0.14, hipX: 0.08 }],
    ['a', 0.36, { ...bat(0.46, 0.08, 0.2, 0.12, 0.1), twist: 0.5, lean: 0.24, hipX: 0.14 }], // backhand
    ['a', 0.5, { az: -0.25 }],
    ['a', 0.66, { ...bat(0.3, -0.14, 0.28, 0.35, -0.75), twist: -0.3, lean: 0.34, hipY: 0.72, hipX: 0.06 }],
    ['a', 0.84, { ...bat(0.46, 0.14, 0.18, 0.05, 0.42), twist: 0.4, lean: 0.14, hipY: 0.81, hipX: 0.18, nod: -0.12 }], // pop
    ['a', 1, { ...bat(0.34, 0.38, 0.22, 0, 1.3), lean: -0.04 }],
    ['r', 0.4, { ...bat(0.08, 0.4, 0.3, 0, 1.95), twist: 0.2, hipX: 0.06, nod: 0 }],
    ['r', 1, { ...GUARD, az: 0, el: PI - GUARD.el }],
  ],
  // The Home Run Swing: steps and coils (his clip's body), then the barrel comes all the way round.
  side: [
    ['w', 0, { ...GUARD }],
    ['w', 0.45, { ...bat(-0.06, 0.3, 0.36, PI - 0.45, 0.75), twist: -0.7, hipX: -0.1, hipY: 0.76, lean: -0.06, footFx: 0.14, footFy: 0.14, footNx: -0.32, nod: 0.05 }],
    ['w', 0.76, { ...bat(-0.14, 0.32, 0.38, PI - 0.12, 0.42), twist: -1.0, hipX: -0.14, footFy: 0.2 }],
    ['w', 0.9, { ...bat(0.14, 0.1, 0.46, 1.8, -0.12) }],
    ['w', 1, { ...bat(0.5, 0.08, 0.18, 0.1, 0), ...DRIVE, nod: 0 }],
    ['a', 1, { ...bat(0.44, 0.14, -0.06, -0.7, 0.12), lean: 0.33 }],
    ['r', 0.2, { ...bat(0.1, 0.3, -0.1, -2.1, 0.5), twist: 0.85 }],
    ['r', 0.6, { ...bat(-0.06, 0.34, 0.12, -2.9, 0.75), twist: 0.5, lean: 0.14, hipY: 0.76 }],
    ['r', 1, { ...GUARD, az: GUARD.az - TAU }],
  ],
  // Moonshot: drops the barrel and sweeps it up and over his head.
  up: [
    ['w', 0, { ...GUARD }],
    ['w', 0.55, { ...bat(0.24, -0.02, 0.34, 0.6, -0.55), hipY: 0.72, lean: 0.3, twist: -0.5, hipTwist: -0.2, hipX: -0.04, footFx: 0.32, footNx: -0.3, nod: 0.1 }],
    ['w', 1, { ...bat(0.48, 0.1, 0.2, 0.05, 0.15), hipY: 0.82, hipX: 0.05, lean: 0.02, twist: 0.2, hipTwist: 0.1, nod: -0.15 }],
    ['a', 0.4, { ...bat(0.3, 0.44, 0.2, 0, 1.25), lean: -0.1, footNp: -0.6 }],
    ['a', 1, { ...bat(0.04, 0.56, 0.2, 0, 1.85), lean: -0.24, nod: -0.3 }],
    ['r', 0.35, { ...bat(-0.14, 0.44, 0.28, 0, 2.5), twist: 0.5 }],
    ['r', 1, { ...GUARD, az: 0, el: PI - GUARD.el }],
  ],
  // Earthshaker: a hop with the bat back over his head, and hammers it into the floor.
  down: [
    ['w', 0, { ...GUARD }],
    ['w', 0.3, { hipY: 0.68, lean: 0.24, twist: -0.6, hipTwist: -0.2 }],
    ['w', 0.62, { ...bat(-0.04, 0.58, 0.2, 0, 2.5), twist: 0, hipTwist: 0, hipY: 1.02, lean: -0.26, nod: -0.25, footFx: 0.3, footFy: 0.34, footNx: -0.22, footNy: 0.28, footFp: -0.3, footNp: -0.6 }],
    ['w', 0.84, { ...bat(0.24, 0.5, 0.2, 0, 1.4), hipY: 0.94 }],
    ['w', 1, { ...bat(0.48, -0.14, 0.22, 0, -0.48), twist: 0.25, hipTwist: 0.1, hipY: 0.62, lean: 0.55, hipX: 0.04, nod: 0.15, footFx: 0.44, footFy: 0, footNx: -0.4, footNy: 0, footFp: 0, footNp: -0.1 }],
    ['a', 0.5, { ...bat(0.46, -0.08, 0.22, 0, -0.36), hipY: 0.6, lean: 0.6 }], // it bounces
    ['a', 1, { ...bat(0.47, -0.15, 0.22, 0, -0.5), hipY: 0.59, nod: 0.24 }],
    ['r', 0.45, { ...bat(0.43, -0.12, 0.24, 0, -0.45), hipY: 0.66, lean: 0.44, twist: 0.12, nod: 0.02 }], // and he leans on it to get up
    ['r', 1, { ...GUARD, az: 0, el: PI - GUARD.el }],
  ],
  // Batting Circle: two full turns with the bat out.
  nair: air([
    ['w', 0, { rot: 0 }], // a level spin, not the 2D art's cartwheel
    ['w', 0.55, { rot: 0, ...spin(-1.1, 0.34, 0.2), twist: -0.3, hipTwist: 0 }],
    ['w', 1, { ...spin(0), twist: 0, footFx: 0.4, footFy: 0.3, footNx: -0.4, footNy: 0.2 }],
    ...whirl(5, 19, 2, 5, 15),
    ['r', 0.45, { ...spin(2 * TAU + 0.5, 0.36, 0.3) }],
  ], after({ ...AIR }, 2)),
  // Chop Swing: up behind his head and down through them.
  fair: air([
    ['w', 0.65, { ...bat(-0.06, 0.55, 0.2, 0, 2.4), twist: 0, hipTwist: 0, lean: -0.15, hipX: -0.08, footFx: 0.25, footFy: 0.45, footNy: 0.35, nod: -0.1 }],
    ['w', 1, { ...bat(0.34, 0.4, 0.2, 0, 0.95), lean: 0.2, hipX: 0.05 }],
    ['a', 0.4, { ...bat(0.5, 0.02, 0.2, 0, -0.25), twist: 0.25, lean: 0.48, hipX: 0.15, nod: 0.1 }],
    ['a', 1, { ...bat(0.42, -0.14, 0.22, 0, -0.75) }],
    ['r', 0.45, { ...bat(0.34, -0.12, 0.26, 0.2, -0.9), lean: 0.3 }],
  ]),
  // No-look Backhand: coils up over his front knee, blowing a bubble (sluggergum.js), and swings the lot of it out behind him
  // with his chest to the camera. Then the bat goes up in the air, and there is time to show what he hit it with.
  bair: air([
    ['w', 0.5, { ...bat(0.3, 0.26, 0.32, 0.5, 0.75), twist: 0.35, hipTwist: 0.1, lean: 0.2, hipX: 0.06, hipY: 0.8, nod: -0.05, footFx: 0.3, footFy: 0.4, footNx: -0.1, footNy: 0.22 }],
    ['w', 0.8, { ...bat(0.24, 0.3, 0.36, 0.3, 0.95), twist: 0.5, lean: 0.26, hipX: 0.1 }],
    ['w', 0.9, { ...bat(0.02, 0.12, 0.5, 1.6, 0.05) }],
    ['w', 1, { ...bat(-0.6, 0.12, 0.4, PI, 0.03), twist: -1.3, hipTwist: -0.7, lean: 0.52, hipX: -0.12, hipY: 0.86, nod: 0.05, footFx: 0.56, footFy: 0.6, footFp: 0.35, footNx: -0.4, footNy: 0.02, footNp: -0.9 }],
    ['a', 1, { ...bat(-0.56, 0.18, 0.3, PI + 0.3, 0.1), lean: 0.58 }],
    ['r', 0.12, { ...bat(-0.42, 0.34, 0.32, PI + 0.25, 0.7), twist: -1.2, lean: 0.2 }],
    ['r', 0.24, { ...bat(-0.34, 0.42, 0.2, PI, 1.3), ik: 0, two: 0, flex: 1, twist: -0.95, hipTwist: -0.6, lean: -0.02, hipX: 0, nod: -0.04, footFx: 0.34, footFy: 0.3, footFp: 0, footNx: -0.3, footNy: 0.16, footNp: -0.5 }],
    ['r', 0.62, {}],
    ['r', 0.84, { ...bat(AIR.gx, AIR.gy, AIR.gz, AIR.az, AIR.el), ik: 1, two: 1, flex: 0 }],
  ]),
  // Can of Corn: straight up over his cap.
  uair: air([
    ['w', 0.55, { ...bat(0.3, 0.2, 0.34, 0, 0.2), twist: 0, hipTwist: 0, lean: 0.2, footFy: 0.4, footNy: 0.3 }],
    ['w', 1, { ...bat(0.06, 0.66, 0.24, 0, 1.4), lean: -0.1, nod: -0.3 }],
    ['a', 1, { ...bat(-0.06, 0.64, 0.24, 0, 2.0), lean: -0.18 }],
    ['r', 0.5, { ...bat(-0.14, 0.42, 0.3, 0, 2.6), nod: 0 }],
  ], { ...AIR, az: 0, el: PI - AIR.el }),
  // Stake Driver: raised in both hands, then driven straight down under his feet.
  dair: air([
    ['w', 0.65, { ...bat(0.14, 0.56, 0.22, 0, 1.4), twist: 0, hipTwist: 0, footFx: 0.3, footFy: 0.55, footNx: -0.3, footNy: 0.5, lean: -0.1 }],
    ['w', 1, { ...bat(0.2, -0.2, 0.32, 0, -1.54), footFx: 0.4, footFy: 0.42, footNx: -0.4, footNy: 0.36, footFp: 0, footNp: -0.2, lean: 0.25, hipY: 0.87, nod: 0.3 }],
    ['a', 1, {}],
    ['r', 0.4, { ...bat(0.24, -0.04, 0.34, 0, -1.2), lean: 0.15, nod: 0.1 }],
  ], { ...AIR, az: 0, el: PI - AIR.el }),
  // Fungo: holds the ball out, tosses it up and drives it.
  nspecial: [
    ['w', 0, { ...GUARD }],
    ['w', 0.4, { ...bat(-0.14, 0.14, 0.38, PI - 0.4, 0.8), two: 0, armF: 0.55, bendF: 0.8, hipY: 0.77, hipX: -0.06, nod: 0.1 }],
    ['w', 0.7, { ...bat(-0.14, 0.32, 0.34, PI + 0.2, 0.4), armF: -0.75, bendF: 0.2, twist: -0.8, lean: -0.08, hipX: -0.14, footFx: 0.14, footNx: -0.36, nod: -0.2 }],
    ['w', 0.86, { ...bat(0.1, 0.2, 0.46, 1.9, 0), two: 1, armF: 0.3 }],
    ['w', 1, { ...bat(0.46, 0.18, 0.18, 0.1, 0.06), ...DRIVE, lean: 0.22, hipX: 0.2, hipY: 0.74, footFx: 0.42, nod: 0 }],
    ['a', 1, { ...bat(0.42, 0.22, -0.06, -0.7, 0.2) }],
    ['r', 0.3, { ...bat(0.06, 0.34, -0.08, -2.2, 0.6), twist: 0.85 }],
    ['r', 1, { ...GUARD, az: GUARD.az - TAU }],
  ],
  // Dizzy Bat: a hammer-throw spin across the stage, then he wobbles about seeing stars.
  sspecial: [
    ['w', 0, { ...GUARD, rot: 0 }],
    ['w', 0.6, { rot: 0, ...spin(-1.3, 0.34, 0.35), twist: 0, hipTwist: 0, hipY: 0.72, lean: 0.25, hipX: -0.06, nod: 0.15 }],
    ['w', 1, { ...spin(0), hipY: 0.74, lean: -0.12, hipX: 0.04, nod: -0.1, footFx: 0.3, footNx: -0.3 }],
    ...whirl(10, 34, 3, 10, 25, (i) => ({ footFx: i % 2 ? 0.34 : 0.1, footNx: i % 2 ? -0.1 : -0.34, footFy: i % 2 ? 0 : 0.14, footNy: i % 2 ? 0.14 : 0 })),
    ['r', 0.12, { ...spin(3 * TAU + 0.55, 0.36, -0.5), lean: 0.2, hipY: 0.72, sway: 0.28, hipX: 0.22, nod: 0.35, footFx: 0.42, footFy: 0, footNx: -0.1, footNy: 0 }],
    ['r', 0.34, { ...spin(3 * TAU - 0.35, 0.34, -0.75), lean: -0.18, sway: -0.3, hipX: -0.2, nod: -0.25, footFx: 0.08, footNx: -0.44 }],
    ['r', 0.58, { ...spin(3 * TAU + 0.4, 0.34, -0.7), lean: 0.24, sway: 0.24, hipX: 0.16, nod: 0.3, footFx: 0.4, footNx: -0.12 }],
    ['r', 0.8, { ...spin(3 * TAU - 0.1, 0.36, -0.3), lean: -0.06, sway: -0.12, hipX: -0.06, nod: -0.1 }],
    ['r', 1, after({ ...GUARD }, 3)],
  ],
  // Pole Vault: plants the barrel, goes up and over it, and hammers it down from the top.
  uspecial: [
    ['w', 0, { ...GUARD }],
    ['w', 0.6, { ...bat(0.36, 0.04, 0.24, 0, -1.1), lean: 0.35, hipY: 0.64, twist: 0, hipTwist: 0, footFx: 0.2, footNx: -0.3 }],
    ['w', 1, { ...bat(0.3, -0.18, 0.24, 0, -1.45), lean: 0.5, hipY: 0.86, footFx: -0.25, footFy: 0.25, footNx: -0.45, footNy: 0.25, footFp: -0.8, footNp: -0.9 }],
    ['a', 0.3, { ...bat(0.34, 0.14, 0.24, 0, -0.3), lean: 0.2, footFx: 0.35, footFy: 0.55, footNx: 0.1, footNy: 0.45, footFp: 0.2, footNp: 0 }],
    ['a', 0.6, { ...bat(0.14, 0.52, 0.2, 0, 1.3), lean: -0.1 }],
    ['a', 0.82, { ...bat(-0.08, 0.54, 0.2, 0, 2.4), lean: -0.24, footFx: 0.45, footFy: 0.5 }],
    ['a', 1, { ...bat(0.48, 0.06, 0.2, 0, -0.5), lean: 0.4, footFx: 0.3, footFy: 0.3, footNx: -0.3, footNy: 0.2 }],
    ['r', 0.3, { ...bat(0.42, -0.14, 0.22, 0, -1.0), lean: 0.3 }],
    ['r', 1, { ...AIR, az: 0, el: PI - AIR.el }],
  ],
  // The Juice: fetches the syringe round behind and jabs it in; then the roar (his clip).
  dspecial: [
    ['w', 0, { ...GUARD, ik: 0, two: 0 }],
    ['w', 0.22, { armN: D + 0.2, bendN: 0.8, needle: -0.5, yaw: D - 0.15, twist: -0.1, hipTwist: 0, lean: 0.05, armF: D - 0.5 }],
    ['w', 0.5, { armN: PI - 0.15, bendN: 0.4, growN: 1.2, needle: 0.15, twist: -0.55, lean: -0.08, nod: 0.25, footFx: 0.28, armF: D - 0.9 }],
    ['w', 0.66, { armN: PI - 0.55, bendN: 0.25, needle: 0.45, twist: -0.3, hipX: 0.06, lean: 0.14, nod: 0 }],
    ['w', 0.82, { lean: 0.42, hipY: 0.66, nod: 0.3, twist: -0.1 }], // it hits
    ['w', 1, { ik: 1, two: 1, ...bat(0.36, -0.14, 0.36, 0.5, -0.2), hipY: 0.74, hipX: 0, lean: -0.22, nod: -0.55, yaw: 0.5, footFx: 0.4, footNx: -0.4 }], // head back, wringing it
    ['a', 1, { ...bat(0.38, -0.18, 0.36, 0.35, -0.3), nod: -0.65 }],
    ['r', 0.6, { ...bat(0.4, -0.08, 0.33, 0.2, -0.05), hipY: 0.71, lean: -0.1, nod: -0.36, twist: 0.08 }], // the shoulders come up with it
    ['r', 1, { ...GUARD, az: 0, el: PI - GUARD.el }],
  ],
  // Called Shot, his super: shows everybody where it is going, waits for it with a leg in the air
  // (sluggeranim.js has him shuffle about meanwhile), and swings out of his shoes. If it's gone, he
  // stands there and watches it go.
  super: [
    ['w', 0, { ...GUARD }],
    ['w', 0.2, { ...bat(0.36, 0.36, 0.16, 0.05, 0.7), two: 0, armF: D - 0.95, bendF: 1.9, outF: 0.7, twist: 0.3, hipTwist: 0.05, lean: -0.1, nod: -0.22, hipX: -0.02, hipY: 0.8, footFx: 0.26, footNx: -0.24 }],
    ['w', 0.5, { ...bat(0.4, 0.42, 0.16, 0.05, 0.86), lean: -0.13 }], // there. Over that
    ['w', 0.68, { ...bat(0.06, 0.44, 0.38, 1.7, 1.5), twist: -0.5, hipTwist: -0.3, nod: 0 }],
    ['w', 0.86, { ...bat(-0.34, 0.45, 0.27, PI - 0.55, 2.0), two: 1, twist: -1.35, hipTwist: -0.75, hipX: -0.17, hipY: 0.75, lean: -0.06, footFx: 0.2, footFy: 0.2, footFp: -0.35, footNx: -0.32, nod: 0.06 }],
    ['w', 0.94, { ...bat(-0.36, 0.44, 0.27, PI - 0.5, 1.9), hipX: -0.18 }],
    ['w', 0.97, { ...bat(0.02, 0.14, 0.48, 1.9, 0), footFx: 0.46, footFy: 0.03, twist: -0.3 }],
    ['w', 1, { ...bat(0.52, 0.14, 0.18, 0.08, 0.08), ...DRIVE, lean: 0.36, hipX: 0.24, hipY: 0.71, footFx: 0.52, footFy: 0, footFp: 0, footNx: -0.44, nod: 0 }],
    ['a', 1, { ...bat(0.42, 0.28, -0.06, -0.8, 0.4), lean: 0.24 }],
    ['r', 0.05, { ...bat(0.1, 0.4, -0.1, -2.1, 0.7), twist: 1.0 }],
    ['r', 0.13, { ...bat(-0.12, 0.38, 0.1, -2.95, 0.85), twist: 1.15, lean: 0.04, hipX: 0.16, hipY: 0.77, footNp: -0.8 }],
    ['r', 0.3, { ...bat(-0.2, 0.2, 0.4, -2.95, -0.1), two: 0, armF: U + 1.0, bendF: 1.7, outF: 0.4, twist: 0.35, hipTwist: 0.05, lean: -0.16, nod: -0.34, hipX: 0.02, hipY: 0.8, footFx: 0.3, footNx: -0.26, footNp: 0 }], // a hand up to his cap: look at that
    ['r', 0.72, { ...bat(-0.16, 0.04, 0.42, -2.9, -0.5), nod: -0.4 }],
    ['r', 1, { ...GUARD, az: GUARD.az - TAU }],
  ],
  // Climbs up and sweeps the bat along the edge.
  ledgeAttack: [
    ['w', 0, { ...GUARD }],
    ['w', 0.6, { ...bat(0, 0.14, 0.42, PI - 0.3, 0.1), hipY: 0.6, lean: 0.3, twist: -0.6 }],
    ['w', 1, { ...bat(0.46, -0.1, 0.18, 0.1, -0.1), lean: 0.55, hipY: 0.62, hipX: 0.06, twist: 0.4, hipTwist: 0.1, footFx: 0.44, footNx: -0.34 }],
    ['a', 1, { ...bat(0.4, -0.08, -0.08, -0.7, -0.05) }],
    ['r', 0.5, { ...bat(0.1, 0.16, -0.06, -2.1, 0.4), lean: 0.3 }],
    ['r', 1, { ...GUARD, az: GUARD.az - TAU }],
  ],
  // Bat Clinch: thrusts it out crosswise, hooks them and hauls them in.
  grab: [
    ['w', 0, { ...GUARD }],
    ['w', 0.6, { ...bat(-0.04, 0.1, 0.34, 1.7, 0.3), twist: -0.4, hipX: -0.06 }],
    ['w', 1, { ...bat(0.54, 0.16, 0.16, 0.8, 0.3), twist: 0.35, hipTwist: 0.1, lean: 0.3, hipX: 0.1, hipY: 0.79, footFx: 0.42, footNp: -0.3 }],
    ['a', 1, {}],
    ['r', 0.45, { ...bat(0.32, 0.1, 0.22, 1.2, 0.35), lean: 0.14 }],
    ['r', 1, { ...GUARD }],
  ],
  // Holding somebody, his far fist has their collar (grapple3d.js puts it there) and the bat is in the
  // other. The pummel: the knob, on the head.
  pummel: [
    ['w', 0, { ...HOLD }],
    ['w', 0.6, { ...bat(0.02, 0.5, 0.34, PI, 0.5), lean: -0.16, twist: -0.5 }],
    ['w', 1, { ...bat(0.6, 0.34, 0.12, PI, 0.55), lean: 0.24, twist: 0.3, hipX: 0.1 }],
    ['a', 1, {}],
    ['r', 0.5, { ...bat(0.16, 0.4, 0.34, PI - 0.2, 1.0), lean: 0 }],
    ['r', 1, { ...HOLD }],
  ],
  // Line Drive: shoves them off balance, loads up, and hits them.
  fthrow: [
    ['w', 0, { ...HOLD }],
    ['w', 0.2, { twist: -0.1, lean: -0.14, hipX: -0.08, hipY: 0.74 }],
    ['w', 0.48, { ...bat(-0.2, 0.38, 0.34, PI - 0.4, 1.2), twist: 0.1, lean: 0.26, hipX: 0.1, two: 0, footFx: 0.4 }],
    ['w', 0.72, { ...bat(-0.14, 0.32, 0.38, PI - 0.12, 0.45), two: 1, twist: -1.0, hipTwist: -0.4, lean: -0.05, hipX: -0.12, hipY: 0.76, footFx: 0.24, footFy: 0.16 }],
    ['w', 0.88, { ...bat(0.14, 0.12, 0.46, 1.8, 0) }],
    ['w', 1, { ...bat(0.5, 0.14, 0.18, 0.1, 0.08), ...DRIVE }],
    ['a', 1, { ...bat(0.44, 0.2, -0.06, -0.7, 0.2), lean: 0.33 }],
    ['r', 0.25, { ...bat(0.1, 0.32, -0.1, -2.1, 0.55), twist: 0.85 }],
    ['r', 0.6, { ...bat(-0.06, 0.34, 0.12, -2.9, 0.75), twist: 0.5, lean: 0.14, hipY: 0.76, footNp: 0 }],
    ['r', 1, { ...GUARD, az: GUARD.az - TAU }],
  ],
  // Batting Practice: slings them up over his shoulder, turns under them, waits, and swings for the
  // fence as they come down.
  bthrow: [
    ['w', 0, { ...HOLD }],
    ['w', 0.18, { hipY: 0.68, lean: 0.24, hipX: 0.08, twist: 0.2 }],
    ['w', 0.375, SLUNG],
    ['w', 0.376, mirrorPose({ ...SLUNG })], // (turned round)
    ['w', 0.6, { ...bat(-0.12, 0.36, 0.36, PI - 0.4, 1.1), yaw: GUARD.yaw, two: 1, twist: -1.0, hipTwist: -0.5, lean: -0.12, nod: -0.35, hipX: -0.1, hipY: 0.77, footFx: 0.3, footFy: 0, footNx: -0.34 }],
    ['w', 0.8, { ...bat(-0.16, 0.34, 0.38, PI - 0.12, 0.5), twist: -1.15, hipX: -0.15, footFx: 0.2, footFy: 0.2, nod: -0.15 }],
    ['w', 0.92, { ...bat(0.14, 0.08, 0.46, 1.8, -0.15) }],
    ['w', 1, { ...bat(0.5, 0.12, 0.18, 0.1, 0.1), ...DRIVE, nod: 0 }],
    ['a', 1, { ...bat(0.42, 0.26, -0.06, -0.7, 0.35), lean: 0.2 }],
    ['r', 0.25, { ...bat(0.06, 0.4, -0.1, -2.1, 0.7), twist: 0.9, lean: -0.1, nod: -0.3 }],
    ['r', 0.65, { ...bat(-0.06, 0.36, 0.12, -2.9, 0.9), twist: 0.6, lean: -0.06, hipY: 0.79, footNp: 0 }], // admires it
    ['r', 1, { ...GUARD, az: GUARD.az - TAU }],
  ],
  // Pop Fly: a short toss, and the barrel comes up under them.
  uthrow: [
    ['w', 0, { ...HOLD }],
    ['w', 0.3, { hipY: 0.68, lean: 0.24, hipX: 0.06 }],
    ['w', 0.55, { ...bat(-0.1, 0.0, 0.4, PI - 0.4, -0.3), two: 0, hipY: 0.78, lean: -0.05, twist: -0.3 }],
    ['w', 0.78, { ...bat(0.14, -0.12, 0.42, 1.4, -0.7), two: 1, hipY: 0.68, lean: 0.28, twist: -0.5, hipTwist: -0.2, nod: -0.2 }],
    ['w', 1, { ...bat(0.48, 0.14, 0.2, 0.05, 0.3), hipY: 0.84, hipX: 0.08, lean: -0.06, twist: 0.3, hipTwist: 0.15, nod: -0.35 }],
    ['a', 1, { ...bat(0.26, 0.5, 0.2, 0, 1.4), lean: -0.2, footNp: -0.6 }],
    ['r', 0.35, { ...bat(-0.1, 0.46, 0.28, 0, 2.4), twist: 0.5, nod: -0.4 }],
    ['r', 1, { ...GUARD, az: 0, el: PI - GUARD.el }],
  ],
  // Slide into Home: puts them down on their back, and hammers them.
  dthrow: [
    ['w', 0, { ...HOLD }],
    ['w', 0.25, { hipX: -0.08, lean: -0.1, hipY: 0.74 }],
    ['w', 0.52, { ...bat(-0.24, 0.42, 0.34, PI - 0.4, 1.4), hipY: 0.6, lean: 0.62, hipX: 0.14, twist: 0.2, footFx: 0.46 }],
    ['w', 0.78, { ...bat(-0.04, 0.58, 0.2, 0, 2.5), two: 1, twist: 0, hipTwist: 0, hipY: 0.95, hipX: 0, lean: -0.26, nod: 0.1, footFx: 0.34, footFy: 0.14, footNp: -0.5 }],
    ['w', 0.9, { ...bat(0.24, 0.5, 0.2, 0, 1.4), hipY: 0.9 }],
    ['w', 1, { ...bat(0.5, -0.14, 0.22, 0, -0.44), twist: 0.25, hipTwist: 0.1, hipY: 0.62, lean: 0.55, hipX: 0.06, nod: 0.15, footFx: 0.44, footFy: 0, footNx: -0.4 }],
    ['a', 0.5, { ...bat(0.48, -0.08, 0.22, 0, -0.34), hipY: 0.6, lean: 0.59 }],
    ['a', 1, { ...bat(0.49, -0.15, 0.22, 0, -0.48), hipY: 0.59, nod: 0.24 }],
    ['r', 0.4, { ...bat(0.44, -0.12, 0.24, 0, -0.42), hipY: 0.66, lean: 0.44, nod: 0.02 }],
    ['r', 1, { ...GUARD, az: 0, el: PI - GUARD.el }],
  ],
};

/** For anim3d.js's movePose. */
export const SLUGGER_MOVES = { tracks: TRACKS, guard: GUARD, hold: HOLD };
