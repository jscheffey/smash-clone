// How Juice Boy's 3D model moves (anim3d.js's Animator, made heavy; ?render=3d only): a wide, low
// wrestler's stance with slow breaths, a stamping waddle, soft springs so the jug wobbles and settles
// late, and a squash that keeps going after he lands. His attacks' key poses are in juicemoves.js.
// Pure (no DOM, clock or randomness) and cosmetic.
import { Animator, gait, SPRINGS } from './anim3d.js';
import { JUICE_MOVES } from './juicemoves.js';

const PI = Math.PI;
const DOWN = PI / 2;
const TAU = PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** His legs, measured off the model (assets/juiceboy.glb). */
export const JUICE_BODY = { hipY: 0.872, thigh: 0.322, shin: 0.352, ankle: 0.207, z: 0.135, hips: 0.912 };
/** Simulation steps per run cycle (two strides) at full speed: slower than a lean fighter's. */
const RUN_STEPS = 23;
/** The furthest he twists away from the camera (radians, hips and shoulders together). */
const FACE_TWIST = 0.4;
/** His shoulder joint (model units from the middle and from the soles) and arm length. */
const SHOULDER = { x: 0.31, y: 1.337 };
const ARM = 0.54;

export const HEAVY_SPRINGS = {
  ...SPRINGS,
  snap: [0.56, 0.98],
  quick: [0.24, 0.62],
  loose: [0.095, 0.34], // a big swing back and forth before it settles
  lazy: [0.06, 0.26],
  jelly: [0.19, 0.27],
  track: [0.5, 0.88],
};

export class JuiceAnimator extends Animator {
  constructor() {
    super({ body: JUICE_BODY, moves: JUICE_MOVES });
    this.springs = HEAVY_SPRINGS;
    this.turn = { idle: 0.85, busy: 0.75 }; // his face is on the front of the jug: keep it in view
    this.farLeads = true;
  }

  stand(T, f, t, kind, pose) {
    if (!['idle', 'run', 'jumpsquat', 'landing', 'shield'].includes(kind)) return super.stand(T, f, t, kind, pose);
    const at = t + f.slot * 23;
    const breath = Math.sin(at * 0.075);
    const shift = Math.sin(at * 0.029); // his weight going from foot to foot
    // Turned toward the camera, his near hip is the one behind: the near foot goes back, or his
    // legs would cross.
    T.footNx = -0.22;
    T.footFx = 0.24;
    T.footFp = 0;
    T.hipY = Math.min(T.hipY, this.body.hips - 0.06);
    T.outN = 0.55;
    T.outF = 0.45;
    T.fist = 1.1;
    if (kind === 'jumpsquat') {
      T.hipY -= 0.15;
      T.lean = 0.28;
      T.armN = DOWN + 0.55;
      T.armF = DOWN + 0.3;
      T.bendN = T.bendF = 0.5;
    } else if (kind === 'landing') {
      T.hipY -= 0.11;
      T.lean = 0.2;
      T.armN = DOWN - 0.5;
      T.armF = DOWN - 0.9;
      T.bendN = T.bendF = 0.5;
      T.outN = T.outF = 0.95;
      T.footNx = -0.3;
      T.footFx = 0.32;
    } else if (kind === 'shield') {
      T.hipY -= 0.08;
      T.lean = 0.14;
      T.armN = 0.55;
      T.armF = 0.2;
      T.bendN = T.bendF = 1.5;
      T.outN = 0.7;
      T.outF = 0.5;
    } else {
      T.hipY += breath * 0.02 - 0.015;
      T.hipX = shift * 0.07;
      T.sway = shift * 0.08;
      T.hipTwist = shift * -0.07;
      T.armN = DOWN - 0.15 + breath * 0.07;
      T.bendN = 0.8 + breath * 0.14;
      T.armF = DOWN - 0.55 - breath * 0.06;
      T.bendF = 0.95 - breath * 0.12;
      T.lean = 0.07 + breath * 0.025;
      T.twist = -0.08 + shift * 0.12;
      T.nod += breath * -0.03;
      T.sx = 1 + breath * 0.014;
      T.sy = 1 - breath * 0.014;
    }
  }

  /** A waddle: short stamping steps, the jug dropping hard onto each one and rocking over it. */
  run(T, f, speed, fwd, tackle) {
    this.phase += (0.45 + 0.55 * Math.min(1, speed)) / RUN_STEPS;
    const p = this.phase;
    const back = fwd < 0 ? -1 : 1;
    const stride = (0.13 + 0.31 * speed) * back;
    const w = Math.min(1, speed * 1.3);
    [T.footNx, T.footNy, T.footNp] = gait(p, stride);
    [T.footFx, T.footFy, T.footFp] = gait(p + 0.5, stride);
    T.footNy *= w * 0.8;
    T.footFy *= w * 0.8;
    const swing = Math.cos(p * TAU); // 1: near foot forward
    const bob = Math.cos((p - 0.2) * TAU * 2); // 1: stamped down on the planted foot
    T.hipY = this.body.hips - 0.075 - 0.055 * bob * w;
    T.hipX = 0.05 * w;
    T.sway = Math.sin(p * TAU) * 0.17 * w;
    T.hipTwist = -swing * 0.3 * w;
    T.sx = 1 + Math.max(0, bob) * 0.04 * w;
    T.sy = 1 - Math.max(0, bob) * 0.05 * w;
    if (tackle) return; // the arms and lean are the barge's
    T.twist = swing * -0.34 * w;
    T.armN = DOWN + swing * 0.62 * w; // the near arm stays low, under his face
    T.armF = DOWN - 0.15 - swing * 0.8 * w;
    T.bendN = 0.75 - swing * 0.2 * w;
    T.bendF = 0.95 + swing * 0.4 * w;
    T.outN = T.outF = 0.6;
    T.fist = 1.15;
    T.lean = (0.17 * speed + 0.04 * bob * w) * back;
  }

  /**
   * Reach for a ledge corner (world units from the feet, not mirrored) from where his own shoulders
   * are: high on the jug, well above the 2D rig's that the pose was worked out for.
   */
  hang(T, f, L, [x, y]) {
    const unit = L.height / 2;
    const turned = Math.sin(PI / 2 - T.yaw); // turned toward the camera: far shoulder forward
    for (const [S, side] of [['N', -1], ['F', 1]]) {
      const dx = x * f.facing - 6 - side * SHOULDER.x * turned * unit;
      const dy = y + SHOULDER.y * unit; // +y down
      T[`arm${S}`] = Math.atan2(dy, dx) - T.lean;
      T[`bend${S}`] = 0;
      T[`out${S}`] = 0.2;
      T[`grow${S}`] = clamp(Math.sqrt(dx * dx + dy * dy) / (ARM * unit), 1, 1.3);
    }
  }

  targets(f, L, t, extra, rag, roll) {
    const falling = this.lastVy;
    const out = super.targets(f, L, t, extra, rag, roll);
    if (extra?.hand && (f.state === 'ledge' || f.state === 'ledgeclimb')) this.hang(out.target, f, L, extra.hand);
    // An air dodge hugs himself in at the waist, under his face.
    if (f.state === 'airdodge' && !f.move && !rag) {
      Object.assign(out.target, { armN: DOWN - 0.35, bendN: 1.2, armF: DOWN - 0.9, bendF: 1.2 });
    }
    // Landing his weight: the legs give further and the jug squashes and wobbles.
    if (f.grounded && falling > 3 && this.now && !rag) {
      this.vel.hipY -= Math.min(0.07, falling * 0.006);
      this.vel.sy -= Math.min(0.09, falling * 0.008);
      this.vel.sx += Math.min(0.09, falling * 0.008);
    }
    // Never so far round that his face is gone: he stands turned toward the camera (GUARD.yaw), and
    // hips and shoulders together may only give back part of that. The wind-up the other way is free.
    const air = !f.grounded && !f.move && !rag;
    out.target.hipTwist = Math.min(out.target.hipTwist, 0.15);
    out.target.twist = clamp(out.target.twist * (air ? 0.25 : 1), -1.2, FACE_TWIST - Math.max(0, out.target.hipTwist));
    if (rag) {
      // A jug doesn't bend much in the middle.
      out.target.lean = clamp(out.target.lean * 0.4, -0.2, 0.2);
      out.target.twist *= 0.5;
    }
    return out;
  }
}
