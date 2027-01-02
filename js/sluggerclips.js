// Motion-captured clips for the Slugger's 3D model (?render=3d only): a batter's stance, a run with
// both hands on the bat, the swing, a roar, and a spinning leap for when he wins. assets/slugger-clips.json holds them
// (from Mixamo, see CREDITS.md), retargeted onto his skeleton: per frame every joint's orientation in
// model space, where his hips are, and where the bat is (the grip from the middle of his shoulders in
// arm lengths, the bat's direction and which way each elbow points). This picks the clip and the time
// in it from the fighter's state; model3d.js blends the body over anim3d.js's pose and
// sluggerprops.js puts both hands on the bat. Pure (no DOM, clock or randomness), cosmetic.
import { ChudClips, DUCKING } from './chudclips.js';
import { writtenFrame } from './retime.js';

export const SLUGGER_CLIPS_URL = new URL('../assets/slugger-clips.json', import.meta.url);

/**
 * Per move that uses a clip: [move frame, clip frame] pairs (straight lines between them), up to the
 * last one, after which the key poses in sluggermoves.js take over. `bat`: the move frames over which
 * the bat leaves the clip for those keys, so that it coils with his body but the barrel still goes
 * where the hitbox is (without it, the keys have the bat all along).
 */
export const CLIP_MOVES = {
  side: { clip: 'swing', keys: [[0, 0], [10, 42], [16, 68], [19, 72], [24, 76]], bat: [11, 15] },
  dspecial: { clip: 'powerup', keys: [[17, 13], [21, 43], [32, 49], [40, 62]] }, // head back, chest out: the roar
};
/** Simulation steps per run cycle (two strides) at full speed. */
const RUN_STEPS = 34;
const FADE = { move: 0.34, other: 0.14 }; // weight gained per step

/** Where on a [move frame, clip frame] line `fr` is, or null outside it. */
export function clipTime(keys, fr) {
  if (fr < keys[0][0] || fr > keys[keys.length - 1][0]) return null;
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1][0] <= fr) i++;
  const [a, from] = keys[i];
  const [b, to] = keys[i + 1];
  return from + (to - from) * Math.min(1, Math.max(0, (fr - a) / Math.max(1, b - a)));
}

const lerp3 = (arr, a, b, u) => [0, 1, 2].map((k) => arr[a * 3 + k] * (1 - u) + arr[b * 3 + k] * u);

export class SluggerClips extends ChudClips {
  /** The clip this fighter should be in, or null to leave the procedural pose alone. */
  choose(f, { extra = null, rag = null, roll = 0, cheer = null } = {}) {
    const { clips } = this.data;
    if (cheer !== null) {
      // The winner's show: a spinning leap and slam, then a roar, over and over.
      const at = cheer % (clips.slam.frames + 2 * clips.powerup.frames);
      return at < clips.slam.frames
        ? { name: 'slam', time: at, bat: 1 }
        : { name: 'powerup', time: Math.floor((at - clips.slam.frames) / 2), bat: 1 };
    }
    if (extra || rag || roll) return null;
    if (f.move) {
      const m = CLIP_MOVES[f.moveId];
      // One frame ahead, as the blend and the drawing interpolation trail the simulation.
      const fr = writtenFrame(f.move, f.stateFrame + 1);
      const time = m && clipTime(m.keys, fr);
      const bat = m?.bat ? Math.min(1, Math.max(0, (m.bat[1] - fr) / (m.bat[1] - m.bat[0]))) : 0;
      return time === null || time === undefined ? null : { name: m.clip, time, fade: FADE.move, bat };
    }
    if (f.state !== 'idle' && f.state !== 'run') return null;
    const speed = Math.abs(f.vx) / f.p.runSpeed;
    // Raging on the Juice he heaves, and crashed after it he slumps (sluggeranim.js), rather than
    // standing at the plate.
    if (speed <= 0.08) return this.settling > 0 || f.crashFrames > 0 || f.juiceFrames > 0 ? null : { name: 'idle', time: this.guardTime, bat: 1 };
    return { name: 'run', time: this.phase * clips.run.frames, bat: 1 };
  }

  /** One simulation step (same context as Animator.step). */
  step(f, ctx) {
    for (const l of this.layers) [l.prevTime, l.prevW, l.prevBat] = [l.time, l.w, l.bat];
    if (f.hitpause > 0 || f.frozen) return; // hold the impact, as the simulation does
    this.settle(f);
    const speed = Math.min(1, Math.abs(f.vx) / f.p.runSpeed);
    this.phase = (this.phase + (0.45 + 0.55 * speed) / RUN_STEPS) % 1;
    // The stance clip is 30 frames a second: half a frame a step.
    this.guardTime = (this.guardTime + 0.5) % this.data.clips.idle.frames;
    const want = this.choose(f, ctx);
    const fade = want?.fade ?? (f.state === 'duck' ? DUCKING : FADE.other);
    let layer = want && this.layers.find((l) => l.name === want.name);
    if (want && !layer) {
      layer = { name: want.name, time: want.time, prevTime: want.time, w: 0, prevW: 0, prevBat: want.bat };
      this.layers.push(layer);
    }
    for (const l of this.layers) {
      if (l === layer) {
        l.time = want.time;
        l.bat = want.bat;
        l.w = Math.min(1, l.w + fade);
      } else {
        l.w = Math.max(0, l.w - fade);
      }
    }
    this.layers = this.layers.filter((l) => l.w > 0 || l.prevW > 0);
  }

  /**
   * Where the clips have the bat `alpha` of the way between the last two steps: { weight, grip, dir,
   * poleR, poleL } (model space, the character facing +z), or null if no playing clip says.
   */
  batAt(alpha = 1) {
    const out = { weight: 0, grip: [0, 0, 0], dir: [0, 0, 0], poleR: [0, 0, 0], poleL: [0, 0, 0] };
    for (const l of this.layers) {
      const w = (l.prevW + (l.w - l.prevW) * alpha) * (l.prevBat + (l.bat - l.prevBat) * alpha);
      if (w <= 0) continue;
      const clip = this.data.clips[l.name];
      const n = clip.frames;
      let d = l.time - l.prevTime;
      if (clip.loop && Math.abs(d) > n / 2) d -= Math.sign(d) * n; // wrapped round
      let time = l.prevTime + d * alpha;
      time = clip.loop ? ((time % n) + n) % n : Math.max(0, Math.min(n - 1, time));
      const a = Math.floor(time);
      const b = clip.loop ? (a + 1) % n : Math.min(n - 1, a + 1);
      const u = time - a;
      const add = (to, from) => from.forEach((v, k) => (to[k] += v * w));
      add(out.grip, lerp3(clip.grip, a, b, u));
      add(out.dir, lerp3(clip.bat, a, b, u));
      add(out.poleR, [0, 1, 2].map((k) => clip.pole[a * 6 + k] * (1 - u) + clip.pole[b * 6 + k] * u));
      add(out.poleL, [3, 4, 5].map((k) => clip.pole[a * 6 + k] * (1 - u) + clip.pole[b * 6 + k] * u));
      out.weight += w;
    }
    if (out.weight <= 0) return null;
    for (const k of ['grip', 'dir', 'poleR', 'poleL']) out[k] = out[k].map((v) => v / out.weight);
    out.weight = Math.min(1, out.weight);
    return out;
  }
}
