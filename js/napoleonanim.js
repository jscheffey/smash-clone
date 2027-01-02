// How Napoleon's 3D model moves (anim3d.js's Animator; ?render=3d only): upright and chest out, a hand
// in his waistcoat, the other on his hip, and looking down his nose, until his hat comes off; then hunched, fists shaking
// and stamping. His attacks' key poses are in napoleonmoves.js. Pure (no DOM, clock or randomness)
// and cosmetic.
import { Animator } from './anim3d.js';
import { GUARD, NAPOLEON_MOVES } from './napoleonmoves.js';

const PI = Math.PI;
const DOWN = PI / 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** His legs, measured off the model (assets/napoleon.glb). */
export const NAPOLEON_BODY = {
  hipY: 0.775, thigh: 0.303, shin: 0.285, ankle: 0.172, z: 0.125, hips: 0.792,
  chest: 0.21, shoulder: 0.185, breadth: 0.285, arm: [0.277, 0.285],
};
/** The channels the Animator doesn't have (napoleonmoves.js). */
const EXTRA = ['gx', 'gy', 'gz', 'az', 'el', 'ik', 'tuck', 'hip', 'nag'];
/** The furthest his hips and shoulders turn his face away from the camera when no move says so. */
const FACE_TWIST = 0.35;

export class NapoleonAnimator extends Animator {
  constructor() {
    super({ body: NAPOLEON_BODY, moves: NAPOLEON_MOVES, air: { raise: -0.9, tread: 0.05, rate: 0.16, beat: 0.03, twirl: true }, evade: { roll: 'twirl' } });
    this.turn = { idle: 0.95, busy: 0.72 };
    this.farLeads = true;
    this.cheering = false;
  }

  step(f, L, t, ctx = {}) {
    this.cheering = (ctx.cheer ?? null) !== null;
    super.step(f, L, t, ctx);
  }

  stand(T, f, t, kind, pose) {
    if (kind !== 'idle' && kind !== 'run') {
      super.stand(T, f, t, kind, pose);
      [T.footNx, T.footFx] = [T.footFx, T.footNx];
      if (kind === 'shield') {
        // Down behind his hat, the brim in both fists.
        T.hipY -= 0.06;
        T.lean = 0.12;
        T.nod = 0.12;
        T.armN = T.armF = -DOWN + 0.75;
        T.bendN = T.bendF = 1.75;
        T.outN = T.outF = 0.95;
      } else if (kind === 'duck') {
        // Down on his haunches with one hand on his hat; with no hat on, both on his head.
        const bare = f.hatOff > 0;
        Object.assign(T, {
          hipX: -0.06, hipY: 0.33 + Math.sin((t + f.slot * 23) * 0.07) * 0.006,
          footNx: -0.2, footNy: 0.07, footNp: -0.7, footFx: 0.2, footFy: 0, footFp: 0,
          lean: 0.52, twist: -0.05, hipTwist: 0, nod: 0.15,
          armF: -DOWN + 0.1, bendF: 0.9, outF: 0.4, armN: bare ? -DOWN + 0.1 : DOWN - 0.5, bendN: bare ? 1.1 : 1.2, outN: 0.4,
          sx: 1.04, sy: 0.95,
        });
      }
      return;
    }
    const at = t + f.slot * 23;
    const breath = Math.sin(at * 0.07);
    const shift = Math.sin(at * 0.027); // his weight going from foot to foot
    for (const k of ['footNx', 'footFx', 'lean', 'twist', 'armN', 'bendN', 'armF', 'bendF', 'outN', 'outF', 'fist']) T[k] = GUARD[k];
    T.footFp = 0;
    T.sx = T.sy = 1;
    T.nod = 0;
    if (f.hatOff > 0) {
      // The tantrum: low, jutting and shaking, and every so often a stamp.
      const beat = Math.sin(at * 0.3);
      const stamp = Math.max(0, Math.sin(at * 0.15) - 0.35);
      T.hipY = this.body.hips - 0.09 + beat * 0.014;
      T.lean = 0.24 + beat * 0.03;
      T.nod = 0.08 + Math.sin(at * 1.7) * 0.05;
      T.twist = Math.sin(at * 0.15) * 0.18;
      T.footNx = -0.24;
      T.footFx = 0.24;
      T.footFy = stamp * 0.3;
      T.sway = stamp * 0.12;
      T.armN = DOWN - 0.45 + beat * 0.22;
      T.armF = DOWN - 0.6 - beat * 0.22;
      T.bendN = 1.35 + Math.sin(at * 1.9) * 0.06;
      T.bendF = 1.4 + Math.sin(at * 2.1) * 0.06;
      T.outN = T.outF = 0.5;
      return;
    }
    T.hipY = GUARD.hipY + breath * 0.007;
    T.hipX = shift * 0.02;
    T.sway = shift * 0.02;
    T.lean += -0.03 - breath * 0.015; // chest out
    T.nod += -0.09 + shift * 0.03; // and chin up
    T.twist += shift * 0.05;
    T.sx = 1 + breath * 0.008;
  }

  targets(f, L, t, extra, rag, roll) {
    const out = super.targets(f, L, t, extra, rag, roll);
    const { target: T, springs } = out;
    const keyed = !!f.move && (!extra || extra.grip) && !rag && !!this.moves.tracks[f.moveId];
    const holding = !!extra?.grip && !f.move;
    if (keyed) {
      if (f.move.pose === 'ride') this.gallop(T, f, t);
      if (f.charging && T.ik > 0.5) T.gy += Math.sin(t * 1.9) * 0.012; // quivering with it
    } else if (!holding) {
      // At ease with his hand in his waistcoat; everywhere else his arms are his own.
      const ease = f.state === 'idle' && f.grounded && !rag && !extra && !this.cheering && Math.abs(f.vx) < 0.5;
      for (const k of EXTRA) T[k] = GUARD[k];
      if (!ease) T.ik = T.tuck = T.hip = 0;
      if (!f.grounded && !rag && !this.evading) {
        this.aloft(T, f, extra);
      } else if (f.state === 'run' && f.grounded && !rag && !extra && !(f.hatOff > 0)) {
        // Running, that hand is up holding his hat on.
        T.armF = -DOWN + 0.25;
        T.bendF = 0.5;
        T.outF = 0.35;
      }
      T.twist = clamp(T.twist, -1, FACE_TWIST - Math.max(0, T.hipTwist));
    }
    if (f.hatOff > 0) T.hip = 0;
    if (f.hatOff > 0 && T.tuck > 0) {
      // Nobody poses like that in a tantrum.
      T.ik *= 1 - T.tuck;
      T.tuck = 0;
    }
    for (const k of EXTRA) {
      T[k] ??= 0;
      springs[k] ??= this.springs.quick;
    }
    return out;
  }

  /** In the air the near arm stays off his face, and the far hand goes up to his hat as he drops or spins. */
  aloft(T, f, extra) {
    if (f.state !== 'air' || extra) {
      T.armN = Math.max(T.armN, DOWN + 0.25);
      T.armF = clamp(T.armF, DOWN - 1.3, DOWN - 0.8);
      return;
    }
    const { along, tucked } = this.flight;
    T.nod = Math.max(T.nod, 0) + 0.12; // or it is the inside of his hat that shows
    T.armN = DOWN + 0.35 + (T.armN - DOWN - 0.35) * 0.35;
    const hold = f.hatOff > 0 ? 0 : Math.max(tucked, clamp((along - 0.45) / 0.3, 0, 1));
    T.armF += (-DOWN + 0.25 - T.armF) * hold;
    T.bendF += (0.5 - T.bendF) * hold;
    T.outF += (0.35 - T.outF) * hold;
  }

  /** Astride the stick horse: little legs going, bobbing with it. */
  gallop(T, f, t) {
    const beat = t * 0.62;
    const on = f.stateFrame >= 6 && f.stateFrame < f.move.frames - 14 ? 1 : 0;
    T.hipY += Math.abs(Math.sin(beat)) * 0.07 * on;
    T.footNx = -0.02 + Math.sin(beat) * 0.4 * on;
    T.footFx = 0.02 - Math.sin(beat) * 0.4 * on;
    T.footNy = Math.max(0, Math.cos(beat)) * 0.22 * on;
    T.footFy = Math.max(0, -Math.cos(beat)) * 0.22 * on;
    T.footNp = -Math.max(0, Math.cos(beat)) * 0.6 * on;
    T.footFp = -Math.max(0, -Math.cos(beat)) * 0.6 * on;
    T.armF += Math.sin(beat) * 0.25 * on;
    T.lean += Math.sin(beat * 2) * 0.04 * on;
  }
}
