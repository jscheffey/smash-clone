// Animation clips for Chud's 3D model (model3d.js blends them over anim3d.js's poses;
// ?render=3d only). assets/chud-clips.json holds the run, jog and jab clips from Quaternius's Universal
// Animation Library (CC0), and the guard, sweep and ground pound from Mixamo (see CREDITS.md), retargeted onto his skeleton: per frame, every joint's
// orientation in model space and where his hips are. This picks the clip and the time in it from the
// fighter's state, and crossfades. The game stays in charge of timing: an attack's clip is warped so
// its strike lands on the move's first active frame. Pure (no DOM, clock or randomness), cosmetic.
import { timingOf } from './figure.js';

export const CLIPS_URL = new URL('../assets/chud-clips.json', import.meta.url);

/**
 * Per attack that uses a clip: the clip frame on which the hit is fully out (`strike`), and how many
 * frames further the clip travels while the hitbox is live (`through`, for a move that keeps swinging).
 */
export const MOVE_CLIPS = {
  jab: { clip: 'jab', strike: 7 },
  down: { clip: 'sweep', strike: 10, through: 7, last: 23 }, // (he only stands there after that)
  dspecial: { clip: 'pound', strike: 10 }, // the leap with both fists cocked, held all the way down
  dspecialLand: { clip: 'smash', strike: 2 },
};
/** Simulation steps per run cycle (two strides) at full speed. */
const RUN_STEPS = 20;
/** Clip frames of the standing guard per step (the clips are 30 frames a second). */
const GUARD_RATE = 0.5;
const FADE = { move: 0.5, other: 0.16 }; // weight gained per step
export const DUCKING = 0.45; // ...and lost, to duck

export async function loadClips(url = CLIPS_URL) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Where in an attack's clip to be on move frame `fr`: wind-up, hit on the hit frame, hold, return. */
export function moveTime(move, fr, strike, frames, through = 1.5) {
  const { startup, active, recovery } = timingOf(move);
  const last = frames - 1;
  if (fr < startup) return strike * clamp((fr + 1) / Math.max(1, startup), 0, 1);
  const hold = Math.min(through, last - strike);
  if (fr < startup + active) return strike + hold * ((fr - startup) / active);
  return strike + hold + (last - strike - hold) * clamp((fr - startup - active + 1) / recovery, 0, 1);
}

export class ChudClips {
  constructor(data) {
    this.data = data;
    this.layers = []; // { name, time (clip frames), w, prevTime, prevW }
    this.phase = 0; // of the run cycle, 0–1, shared by jog and sprint so they blend in step
    this.guardTime = 0; // clip frames into the standing guard
    this.falling = 0; // how fast he was coming down last step
    this.settling = 0; // steps left of getting up out of a landing
  }

  /** Down out of the air he takes the weight in his knees first (anim3d.js), and only then stands as captured. */
  settle(f) {
    this.settling = f.grounded && this.falling > 3 ? Math.min(16, Math.round(this.falling * 1.3)) : Math.max(0, this.settling - 1);
    this.falling = f.grounded ? 0 : f.vy;
  }

  /** The clip this fighter should be in, or null to leave the procedural pose alone. */
  choose(f, { extra = null, rag = null, roll = 0, cheer = null } = {}) {
    if (extra || rag || roll || cheer !== null) return null; // the win dance is all procedural
    const { clips } = this.data;
    if (f.move) {
      const m = MOVE_CLIPS[f.moveId];
      if (!m) return null; // a charged attack holds its wind-up where the move holds
      // One frame ahead, as the blend and the drawing interpolation trail the simulation.
      return { name: m.clip, time: moveTime(f.move, f.stateFrame + 1, m.strike, m.last ?? clips[m.clip].frames, m.through), fade: FADE.move };
    }
    const speed = Math.abs(f.vx) / f.p.runSpeed;
    if (f.state !== 'idle' && f.state !== 'run') return null;
    if (speed <= 0.08) return this.settling > 0 ? null : { name: 'guard', time: this.guardTime };
    const name = speed > 0.55 ? 'run' : 'jog';
    return { name, time: this.phase * this.data.clips[name].frames };
  }

  /** One simulation step (same context as Animator.step). */
  step(f, ctx) {
    const frozen = f.hitpause > 0 || f.frozen;
    for (const l of this.layers) [l.prevTime, l.prevW] = [l.time, l.w];
    if (frozen) return; // hold the impact, as the simulation does
    this.settle(f);
    const speed = Math.min(1, Math.abs(f.vx) / f.p.runSpeed);
    this.phase = (this.phase + (0.45 + 0.55 * speed) / RUN_STEPS) % 1;
    this.guardTime = (this.guardTime + GUARD_RATE) % this.data.clips.guard.frames;
    const want = this.choose(f, ctx);
    const fade = want?.fade ?? (f.state === 'duck' ? DUCKING : FADE.other);
    let layer = want && this.layers.find((l) => l.name === want.name);
    if (want && !layer) {
      layer = { name: want.name, time: want.time, prevTime: want.time, w: 0, prevW: 0 };
      this.layers.push(layer);
    }
    for (const l of this.layers) {
      if (l === layer) {
        l.time = want.time;
        l.w = Math.min(1, l.w + fade);
      } else {
        l.w = Math.max(0, l.w - fade);
      }
    }
    this.layers = this.layers.filter((l) => l.w > 0 || l.prevW > 0);
  }

  /**
   * The clips' pose `alpha` of the way between the last two steps: { weight (how much of it to use,
   * 0–1), q (x, y, z, w per joint of data.joints), hips [x, y, z] }, or null if no clip is playing.
   */
  sample(alpha = 1) {
    const { joints, clips } = this.data;
    const q = new Array(joints.length * 4).fill(0);
    const hips = [0, 0, 0];
    let total = 0;
    for (const l of this.layers) {
      const w = l.prevW + (l.w - l.prevW) * alpha;
      if (w <= 0) continue;
      const clip = clips[l.name];
      const n = clip.frames;
      let d = l.time - l.prevTime;
      if (clip.loop && Math.abs(d) > n / 2) d -= Math.sign(d) * n; // wrapped round
      let time = l.prevTime + d * alpha;
      time = clip.loop ? ((time % n) + n) % n : clamp(time, 0, n - 1);
      const a = Math.floor(time);
      const b = clip.loop ? (a + 1) % n : Math.min(n - 1, a + 1);
      const u = time - a;
      for (let j = 0; j < joints.length; j++) {
        const i = j * 4;
        const at = (frame) => clip.q.slice(frame * joints.length * 4 + i, frame * joints.length * 4 + i + 4);
        const qa = at(a);
        const qb = at(b);
        const flip = qa[0] * qb[0] + qa[1] * qb[1] + qa[2] * qb[2] + qa[3] * qb[3] < 0 ? -1 : 1;
        const v = qa.map((x, k) => x * (1 - u) + qb[k] * flip * u);
        // Same hemisphere as what has been summed so far, then add by weight.
        const sign = v[0] * q[i] + v[1] * q[i + 1] + v[2] * q[i + 2] + v[3] * q[i + 3] < 0 ? -1 : 1;
        for (let k = 0; k < 4; k++) q[i + k] += v[k] * sign * w;
      }
      for (let k = 0; k < 3; k++) hips[k] += (clip.hips[a * 3 + k] * (1 - u) + clip.hips[b * 3 + k] * u) * w;
      total += w;
    }
    if (total <= 0) return null;
    for (let i = 0; i < q.length; i += 4) {
      const len = Math.sqrt(q[i] * q[i] + q[i + 1] * q[i + 1] + q[i + 2] * q[i + 2] + q[i + 3] * q[i + 3]) || 1;
      for (let k = 0; k < 4; k++) q[i + k] /= len;
    }
    for (let k = 0; k < 3; k++) hips[k] /= total;
    return { weight: Math.min(1, total), q, hips };
  }
}
