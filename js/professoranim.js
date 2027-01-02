// How the Professor's 3D model moves (anim3d.js's Animator; ?render=3d only): stooped and rocking on
// his heels, one hand on his lapel and the other explaining something, and on tiptoe with his arms wide
// when his hair is charged. His attacks' key poses are in professormoves.js. Pure and cosmetic.
import { Animator } from './anim3d.js';
import { GUARD, PROFESSOR_MOVES } from './professormoves.js';
import { BOX } from './superprops3d.js';
import { boxGrowth, boxTicks } from './supers.js';

const PI = Math.PI;
const DOWN = PI / 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** His legs, measured off the model (assets/professor.glb). */
export const PROFESSOR_BODY = {
  hipY: 0.66, thigh: 0.239, shin: 0.252, ankle: 0.137, z: 0.1, hips: 0.682,
  chest: 0.31, shoulder: 0.155, breadth: 0.205, arm: [0.27, 0.236],
};
/** The channels the Animator doesn't have (professormoves.js). */
const EXTRA = ['gx', 'gy', 'gz', 'az', 'el', 'ik', 'hx', 'hy', 'hz', 'haz', 'hel', 'hk'];
/** The furthest his hips and shoulders turn his face away from the camera when no move says so. */
const FACE_TWIST = 0.3;

export class ProfessorAnimator extends Animator {
  constructor() {
    super({ body: PROFESSOR_BODY, moves: PROFESSOR_MOVES, air: { raise: -0.9, tread: 0.42, rate: 0.36, beat: 0.22 } }); // running on nothing
    this.turn = { idle: 0.95, busy: 0.75 };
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
        // Curled up behind his forearms.
        T.hipY -= 0.05;
        T.lean = 0.2;
        T.nod = 0.25;
        T.armN = T.armF = 0.15;
        T.bendN = T.bendF = 1.9;
        T.outN = T.outF = 0.6;
      } else if (kind === 'duck') {
        // Duck and cover: as small as he goes, both arms over his hair.
        Object.assign(T, {
          hipX: -0.06, hipY: 0.29 + Math.sin((t + f.slot * 29) * 0.11) * 0.006,
          footNx: -0.14, footNy: 0.05, footNp: -0.6, footFx: 0.15, footFy: 0, footFp: 0,
          lean: 0.72, twist: 0, hipTwist: 0, nod: 0.3,
          armN: -DOWN - 0.5, bendN: 1.7, armF: -DOWN - 0.6, bendF: 1.7, outN: 0.35, outF: 0.35,
          sx: 1.04, sy: 0.95,
        });
      }
      return;
    }
    const at = t + f.slot * 29;
    const rock = Math.sin(at * 0.05); // heels and toes
    const talk = Math.sin(at * 0.11) + 0.5 * Math.sin(at * 0.27);
    for (const k of ['footNx', 'footFx', 'lean', 'twist', 'armN', 'bendN', 'armF', 'bendF', 'outN', 'outF', 'fist']) T[k] = GUARD[k];
    T.footFp = 0;
    T.sx = T.sy = 1;
    T.nod = GUARD.nod + talk * 0.035;
    T.hipY = GUARD.hipY + rock * 0.008;
    T.hipX = rock * 0.03;
    T.lean += rock * 0.03;
    T.sway = Math.sin(at * 0.031) * 0.03;
    T.twist += Math.sin(at * 0.031) * 0.06;
    if (f.hairFull) {
      // Something is about to happen, and he can't wait.
      T.hipY += 0.012 + Math.abs(Math.sin(at * 0.22)) * 0.03;
      T.lean -= 0.14;
      T.nod -= 0.16;
    }
  }

  /** The box in his hands: further apart as it swells, and himself further away, and jumping at every tick. */
  hug(T, f, t) {
    const { box } = f.move;
    const grown = boxGrowth(box, f.boxed);
    const start = boxTicks(box, f.boxed) || boxTicks(box, f.boxed - 1) ? 1 : 0;
    const wide = ((BOX.big - BOX.small) / 2) * grown;
    const shake = 0.03 * grown * grown;
    T.gz += wide * 0.8;
    T.hz -= wide * 0.8;
    T.gx += Math.sin(t * 2.7) * shake;
    T.hx += Math.sin(t * 2.7 + 1) * shake;
    T.gy += 0.03 * start - 0.05 * grown;
    T.hy += 0.03 * start - 0.05 * grown;
    T.lean -= 0.16 * grown + 0.05 * start;
    T.hipX -= 0.05 * grown;
    T.hipY -= 0.03 * grown;
    T.footNx -= 0.1 * grown;
  }

  targets(f, L, t, extra, rag, roll) {
    const out = super.targets(f, L, t, extra, rag, roll);
    const { target: T, springs } = out;
    const keyed = !!f.move && (!extra || extra.grip) && !rag && !!this.moves.tracks[f.moveId];
    const holding = !!extra?.grip && !f.move;
    if (keyed) {
      if (f.charging) {
        T.gy += Math.sin(t * 1.7) * 0.015;
        if (f.boxed !== null && f.move.box) this.hug(T, f, t);
        else if (f.moveId === 'down') {
          // Scuffing his soles on the carpet.
          T.footNx += Math.sin(t * 0.9) * 0.13;
          T.footFx -= Math.sin(t * 0.9) * 0.13;
        }
      }
    } else if (!holding) {
      const ease = f.state === 'idle' && f.grounded && !rag && !extra && !this.cheering && Math.abs(f.vx) < 0.5;
      const at = t + f.slot * 29;
      for (const k of EXTRA) T[k] = GUARD[k];
      if (!ease) T.ik = T.hk = 0;
      else if (f.hairFull) {
        // Both hands up either side of it.
        Object.assign(T, { gx: -0.12, gy: 0.36 + Math.sin(at * 0.4) * 0.03, gz: 0.4, el: DOWN, hx: 0.5, hy: 0.32 + Math.sin(at * 0.4 + 1) * 0.03, hz: -0.05, hel: DOWN });
      } else {
        // The hand that does the explaining: round, up and over.
        T.hx += Math.sin(at * 0.11) * 0.05;
        T.hy += Math.sin(at * 0.27) * 0.05 + Math.sin(at * 0.05) * 0.04;
        T.haz += Math.sin(at * 0.11) * 0.3;
      }
      if (!f.grounded && !rag && !this.evading) {
        // Both arms clear of his body, the far one out in front where it can be seen.
        if (f.state !== 'air' || extra) {
          T.armN = Math.max(T.armN, DOWN + 0.35);
          T.armF = clamp(T.armF, DOWN - 1.35, DOWN - 0.8);
        }
      } else if (f.state === 'run' && f.grounded && !rag && !extra) {
        // Late for something: leaning into it, the far arm pumping well in front.
        T.lean += 0.08;
        T.armF = Math.min(T.armF, DOWN - 0.35);
        T.bendF = Math.max(T.bendF, 1.1);
      }
      T.twist = clamp(T.twist, -1, FACE_TWIST - Math.max(0, T.hipTwist));
    }
    for (const k of EXTRA) {
      T[k] ??= 0;
      springs[k] ??= this.springs.quick;
    }
    return out;
  }
}
