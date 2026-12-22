// How Chud's 3D model moves (chudmodel.js draws it; ?render=3d only). figure.js's poseFigure says where a
// move wants the limbs, but as separate drawings that jump from one to the next. This layer turns
// those into motion: every joint is a spring that chases its target once per simulation step, so
// poses flow into each other, overshoot and settle; the body puts its weight into a punch; the run
// is a real gait; feet are planted points that a leg reaches for (the model solves the knee).
// Pure (no DOM, clock or randomness) and cosmetic: it only reads the fighter.
//
// Units: model units (he is 1.9 tall), +x the way he faces, +y up, origin at the feet. Angles are
// figure.js's: 0 forward, π/2 down, −π/2 up. Sides: N is the limb nearer the camera, F the far one.
import { movePose } from './chudmoves.js';
import { poseFigure, timingOf } from './figure.js';

const PI = Math.PI;
const DOWN = PI / 2;
const TAU = PI * 2;
export const LEG = { hipY: 0.855, thigh: 0.337, shin: 0.322, ankle: 0.2, z: 0.15 };
const HIPS = 0.906; // height of the hips joint, standing straight
const RUN_STEPS = 18; // simulation steps per run cycle (two strides) at full speed

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const nearestTurn = (a, target) => a - TAU * Math.round((a - target) / TAU);

/** Spring settings [stiffness, damping] per 1/60 s step. Lower damping overshoots more. */
export const SPRINGS = {
  snap: [0.62, 1.05], // a strike: there in two steps, a touch past it
  quick: [0.3, 0.72],
  loose: [0.13, 0.42], // settling back, walking about
  lazy: [0.07, 0.3], // head, wrists
  jelly: [0.24, 0.4], // squash and stretch: wobbles
  track: [0.55, 0.9], // following a move's key poses (chudmoves.js), with a little carry
};

/** How far an elbow folds (radians) for a pose limb drawn at `len` against its resting length. */
export const elbowBend = (len, rest) => clamp((1.55 - len / rest) * 1.7, 0.08, 2.2);
/** The same for a knee: a leg at its resting length is all but straight. */
export const kneeBend = (len, rest) => clamp((1.06 - len / rest) * 2.4, 0.04, 2);

const ANGLES = new Set(['armN', 'armF']);

/** Where the ankle is for a leg at angle `a` folded by `bend`, from the hip joint. */
function legPoint(a, bend, stretch = 1) {
  const up = a - bend * 0.5;
  const low = a + bend * 0.5;
  return [
    (Math.cos(up) * LEG.thigh + Math.cos(low) * LEG.shin) * stretch,
    -(Math.sin(up) * LEG.thigh + Math.sin(low) * LEG.shin) * stretch,
  ];
}

/**
 * One foot through a run cycle at phase `p` (0–1): on the ground sweeping back for the first 40%,
 * then heel up behind, knee through, reaching forward. [x, lift, pitch], pitch > 0 toes up.
 */
export function gait(p, stride) {
  p -= Math.floor(p);
  const stance = 0.4;
  if (p < stance) {
    const k = p / stance;
    return [lerp(stride, -stride, k), 0, lerp(0.25, -0.35, k * k)];
  }
  const k = (p - stance) / (1 - stance);
  const e = k * k * (3 - 2 * k);
  const lift = Math.sin(PI * Math.min(1, k * 1.12)) * (0.34 - 0.12 * k);
  return [lerp(-stride, stride, e), Math.max(0, lift) * Math.min(1, stride / 0.3), -1.25 * Math.sin(PI * Math.min(1, k * 1.25)) * (1 - k) + 0.3 * k];
}

export class ChudAnimator {
  constructor() {
    this.now = null; // channel → value this step
    this.prev = null; // and the step before, to interpolate between
    this.vel = {};
    this.phase = 0;
    this.facing = 0;
    this.lastVx = 0;
    this.lastVy = 0;
    this.accel = 0;
  }

  /** One simulation step. ctx: { extra (ledge/grab hands), rag (a Ragdoll pose or null), roll }. */
  step(f, L, t, { extra = null, rag = null, roll = 0 } = {}) {
    if (this.facing && f.facing !== this.facing) this.mirror();
    this.facing = f.facing;
    const { target, springs } = this.targets(f, L, t, extra, rag, roll);
    if (!this.now) {
      this.now = { ...target };
      this.prev = { ...target };
      for (const k in target) this.vel[k] = 0;
    }
    const now = this.now;
    this.prev = { ...now };
    const frozen = f.hitpause > 0 || f.frozen; // hit-pause: hold the impact, as the simulation does
    for (const k in target) {
      if (k === 'rot') continue;
      const [stiff, damp] = springs[k];
      const goal = ANGLES.has(k) ? nearestTurn(target[k], now[k]) : target[k];
      this.vel[k] += (goal - now[k]) * stiff * (frozen ? 0.1 : 1) - this.vel[k] * damp;
      if (frozen) this.vel[k] *= 0.35;
      now[k] += this.vel[k];
    }
    // Flips are exact (they are timed); take the short way when a finished one resets to upright.
    now.rot = target.rot;
    this.prev.rot = nearestTurn(this.prev.rot, now.rot);
    if (f.grounded && !rag) for (const k of ['footNy', 'footFy']) if (now[k] < 0) [now[k], this.vel[k]] = [0, 0];
    this.lastVx = f.vx;
    this.lastVy = f.vy;
  }

  /** The channels part-way between the last two steps. */
  sample(alpha) {
    const out = {};
    for (const k in this.now) out[k] = lerp(this.prev[k], this.now[k], alpha);
    return out;
  }

  /**
   * He turned round: the renderer mirrors him, so mirror what he was doing too. He stays where he
   * was on screen, and then swings round through facing the camera instead of flipping like a card.
   */
  mirror() {
    for (const s of [this.now, this.prev]) {
      if (!s) continue;
      for (const k of ['armN', 'armF']) s[k] = PI - s[k];
      for (const k of ['yaw', 'lean', 'twist', 'hipTwist', 'hipX', 'footNx', 'footFx', 'nod', 'rot']) s[k] = -s[k];
    }
    for (const k in this.vel) if (!/y$|sx|sy|bend|grow/.test(k)) this.vel[k] = -this.vel[k];
    this.accel = -this.accel;
  }

  targets(f, L, t, extra, rag, roll) {
    // Look a step ahead in a move, so the springs land the strike on its first active frame.
    const ahead = f.move ? Object.create(f, { stateFrame: { value: f.stateFrame + 1 } }) : f;
    const pose = poseFigure(ahead, L, t, 0, extra);
    const speed = clamp(Math.abs(f.vx) / f.p.runSpeed, 0, 1.2);
    const fwd = f.vx * f.facing; // wu/step the way he faces
    this.accel += ((f.vx - this.lastVx) * f.facing - this.accel) * 0.35;
    const move = f.move;
    const kind = rag ? 'rag' : move ? move.pose ?? 'punch' : f.state;
    const planted = f.grounded && !rag && kind !== 'ledge' && kind !== 'ledgeclimb' && kind !== 'roll';
    const running = planted && speed > 0.08 && (!move || kind === 'dash') && !extra && kind !== 'landing' && kind !== 'jumpsquat';
    const striking = !!move && !f.charging;

    const T = {
      armN: pose.fa[0], armF: pose.ba[0],
      bendN: elbowBend(pose.fa[1], L.armSeg), bendF: elbowBend(pose.ba[1], L.armSeg),
      growN: clamp(0.6 + 0.25 * (pose.fa[1] / L.armSeg), 1, 1.3), growF: clamp(0.6 + 0.25 * (pose.ba[1] / L.armSeg), 1, 1.3),
      outN: 0.22, outF: 0.22,
      wristN: 0, wristF: 0,
      fist: pose.palms ? 0 : move || f.shielding ? 1.15 : 0.6,
      yaw: DOWN - (move || !f.grounded || running ? 0.35 : 0.62),
      lean: pose.lean, twist: 0, hipTwist: 0, sway: 0, nod: 0,
      hipX: 0, hipY: HIPS - pose.dy * 0.0244,
      footNx: 0, footNy: 0, footNp: 0, footFx: 0, footFy: 0, footFp: 0,
      sx: pose.sx, sy: pose.sy,
      scarf: 0, rot: pose.rot + roll,
    };
    // Shoulders follow the hands: a punch turns the whole upper body, the hips half as far.
    T.twist = 0.5 * (Math.cos(T.armN) - Math.cos(T.armF));

    // Legs in the air (or kicking): from the pose's angles, hanging off the hips.
    const fold = { N: kneeBend(pose.fl[1], L.legSeg), F: kneeBend(pose.bl[1], L.legSeg) };
    const hang = (S, [a, len], extraBend = 0) => {
      const bend = Math.min(2.2, fold[S] + extraBend);
      const [x, y] = legPoint(a, bend, clamp(0.55 + 0.35 * (len / L.legSeg), 1, 1.25));
      T[`foot${S}x`] = x;
      T[`foot${S}y`] = T.hipY - 0.04 + y - LEG.ankle;
      T[`foot${S}p`] = DOWN - (a + bend * 0.5) - (f.grounded ? 0 : 0.35); // toes trail
    };

    if (rag) {
      this.ragdoll(T, L, rag, t, hang, pose, fold);
    } else if (planted) {
      const kicks = kind === 'kick' || kind === 'sweep';
      if (running) this.run(T, f, speed, fwd, kind === 'dash');
      else this.stand(T, f, t, kind, pose);
      if (kicks) {
        if (Math.abs(pose.fl[0] - DOWN) > 0.5) hang('N', pose.fl);
        if (Math.abs(pose.bl[0] - DOWN) > 0.75) hang('F', pose.bl);
        T.hipX -= 0.05;
      }
    } else {
      // Airborne: knees loose, the body trailing its own speed.
      hang('N', pose.fl, move ? 0 : 0.35);
      hang('F', pose.bl, move ? 0 : 0.6);
      if (!move && kind !== 'ledge' && kind !== 'ledgeclimb') {
        T.lean += clamp(fwd * 0.025, -0.2, 0.25);
        T.nod = clamp(-f.vy * 0.03, -0.3, 0.3);
      }
    }
    // A move with key poses of its own (chudmoves.js) takes over the channels they set.
    const keys = move && !extra && !rag ? movePose(f.moveId, timingOf(move), f.stateFrame + 2) : null;
    if (keys) {
      Object.assign(T, keys);
      T.hipTwist = keys.hipTwist || (keys.twist ?? 0) * 0.4;
      // Arm angles are keyed as seen on screen; the channels are in the leaning torso's frame.
      if ('armN' in keys) T.armN -= T.lean;
      if ('armF' in keys) T.armF -= T.lean;
      if (f.charging) {
        T.hipX += Math.sin(t * 1.7) * 0.012;
        T.twist += Math.sin(t * 2.3) * 0.04;
      }
    }

    // Weight: lean into speeding up, sit back into stopping; land hard, squash more.
    if (planted) T.lean += clamp(this.accel * 0.16, -0.35, 0.25);
    if (f.grounded && this.lastVy > 3 && this.now) {
      this.vel.hipY -= Math.min(0.11, this.lastVy * 0.011);
      this.vel.nod -= 0.09;
      this.vel.sy -= Math.min(0.1, this.lastVy * 0.008);
    }
    // Hands drag behind the arm's swing, the scarf behind everything.
    T.wristN = clamp((this.vel.armN ?? 0) * 1.4, -0.7, 0.7);
    T.wristF = clamp((this.vel.armF ?? 0) * 1.4, -0.7, 0.7);
    T.scarf = clamp(fwd * 0.09, -0.4, 1) + clamp(f.vy * 0.09, -0.2, 1) + Math.sin(t * 0.21) * (0.06 + 0.1 * speed);
    T.nod += -T.lean * 0.55;

    // Which spring each joint gets: strikes snap, recoveries and idling are loose.
    const arm = striking || kind === 'shield' || extra || kind === 'grabbed' ? 'snap' : rag ? 'quick' : running ? 'quick' : 'loose';
    const body = striking || extra ? 'quick' : 'loose';
    const foot = running || striking || rag || extra || !f.grounded ? (striking ? 'snap' : 'quick') : 'loose';
    const springs = {};
    for (const k in T) {
      if (keys && k in keys && !/^(sx|sy)$/.test(k)) {
        springs[k] = SPRINGS.track;
        continue;
      }
      const name = /^(arm|grow|fist)/.test(k) ? arm
        : /^bend/.test(k) ? (arm === 'snap' ? 'quick' : arm) // the forearm whips after the upper arm
          : /^foot/.test(k) ? foot
            : /^(sx|sy)$/.test(k) ? 'jelly'
              : /^(nod|wrist|scarf)/.test(k) ? 'lazy'
                : k === 'yaw' ? (striking ? 'quick' : 'loose')
                  : body;
      springs[k] = SPRINGS[name];
    }
    if (running) for (const k of ['footNx', 'footNy', 'footFx', 'footFy', 'hipY']) springs[k] = SPRINGS.snap;
    return { target: T, springs };
  }

  /** Standing: a loose brawler's stance, bouncing on his knees, fists up; moves widen and lunge. */
  stand(T, f, t, kind, pose) {
    const at = t + f.slot * 23;
    const bounce = Math.sin(at * 0.16);
    const drift = Math.sin(at * 0.041);
    const spread = clamp(Math.abs(pose.fl[0] - DOWN) - 0.06, 0, 0.6);
    const near = 0.2 + spread * 0.4;
    T.footNx = near;
    T.footFx = -near - 0.02;
    T.footFp = 0;
    T.hipY = Math.min(T.hipY, HIPS - 0.03 - spread * 0.12);
    if (kind === 'idle' || kind === 'run') {
      // A boxer's guard: sunk into his knees and bouncing, fists up by his chin.
      T.hipY += bounce * 0.024 - 0.04;
      T.hipX = drift * 0.06;
      T.sway = drift * 0.05;
      T.armN = 0.25 + bounce * 0.09 + drift * 0.05;
      T.bendN = 2.25 + drift * 0.1;
      T.armF = 0.02 - bounce * 0.09;
      T.bendF = 2.05 - drift * 0.1;
      T.outN = T.outF = 0.2;
      T.fist = 1.1;
      T.lean = 0.14 + bounce * 0.025;
      T.twist = -0.22 + drift * 0.12;
      T.hipTwist = drift * -0.05;
      T.nod += bounce * -0.03;
      T.sx = T.sy = 1; // breathing is in the body, not a scale
    } else if (kind === 'jumpsquat') {
      T.hipY -= 0.1;
      T.lean = 0.35;
    } else if (kind === 'landing') {
      T.hipY -= 0.06;
      T.lean = 0.2;
    } else if (kind === 'shield') {
      T.hipY -= 0.05;
      T.lean = 0.14;
      T.bendN = T.bendF = 1.7;
    } else if (f.move && kind !== 'kick' && kind !== 'sweep') {
      // Weight goes back in the wind-up and through the target on the strike.
      const drive = clamp(T.twist, -0.9, 0.9);
      const heavy = f.move.frames > 34 ? 1.25 : 1;
      T.twist = drive * 1.15 * heavy;
      T.hipX = drive * 0.13 * heavy;
      T.footNx += Math.max(0, drive) * 0.14;
      T.footFp = drive > 0.3 ? -0.5 : 0; // back heel comes up
      T.lean += drive * 0.16;
    }
    T.hipTwist += T.twist * 0.45;
  }

  /** The run: feet from gait(), hips bobbing and rolling, chest against the hips, arms pumping. */
  run(T, f, speed, fwd, tackle) {
    this.phase += (0.45 + 0.55 * Math.min(1, speed)) / RUN_STEPS;
    const p = this.phase;
    const back = fwd < 0 ? -1 : 1; // sliding backward: step backward
    const stride = (0.15 + 0.36 * speed) * back;
    const w = Math.min(1, speed * 1.3);
    [T.footNx, T.footNy, T.footNp] = gait(p, stride);
    [T.footFx, T.footFy, T.footFp] = gait(p + 0.5, stride);
    T.footNy *= w;
    T.footFy *= w;
    const swing = Math.cos(p * TAU); // 1: near foot forward
    const bob = Math.cos((p - 0.2) * TAU * 2); // lowest over the planted foot
    T.hipY = HIPS - 0.055 - 0.035 * bob * w;
    T.hipX = 0.04 * w;
    T.sway = Math.sin(p * TAU) * 0.07 * w;
    T.hipTwist = -swing * 0.22 * w;
    if (tackle) return; // the arms and lean are the tackle's
    T.twist = swing * -0.42 * w;
    T.armN = DOWN + swing * 0.95 * w;
    T.armF = DOWN - swing * 0.95 * w;
    T.bendN = 1.35 - swing * 0.45 * w;
    T.bendF = 1.35 + swing * 0.45 * w;
    T.outN = T.outF = 0.2;
    T.fist = 1.1;
    T.lean = 0.3 * speed * back;
    T.sx = T.sy = 1;
  }

  /** Launched: the ragdoll's spin and trailing limbs, with the spine whipping against the spin. */
  ragdoll(T, L, rag, t, hang, pose, fold) {
    const rot = rag.theta * rag.facing;
    const angle = (l) => {
      const [ax, ay] = l.anchor;
      const c = Math.cos(rag.theta);
      const s = Math.sin(rag.theta);
      const x = rag.cx + ax * rag.facing * c - ay * s;
      const y = rag.cy + ax * rag.facing * s + ay * c;
      return Math.atan2(l.at[1] - y, (l.at[0] - x) * rag.facing) - rot;
    };
    const wob = (i, k) => Math.sin(t * k + i * 1.9);
    const { frontArm, backArm, frontLeg, backLeg } = rag.limbs;
    T.armN = angle(frontArm);
    T.armF = angle(backArm);
    T.bendN = 0.7 + 0.5 * wob(0, 0.33);
    T.bendF = 0.8 + 0.5 * wob(1, 0.29);
    T.outN = T.outF = 0.45;
    T.growN = T.growF = 1;
    T.fist = 0.2;
    T.hipY = HIPS;
    fold.N = 0.75 + 0.5 * wob(2, 0.27);
    fold.F = 0.9 + 0.5 * wob(3, 0.31);
    const near = (a) => clamp(nearestTurn(a, DOWN), DOWN - 1.9, DOWN + 1.6); // hips only bend so far
    hang('N', [near(angle(frontLeg)), L.legSeg]);
    hang('F', [near(angle(backLeg)), L.legSeg]);
    T.lean = 0.35 * wob(4, 0.17);
    T.twist = 0.4 * wob(5, 0.21);
    T.hipTwist = -0.25 * wob(5, 0.21);
    T.nod = 0.5 * wob(6, 0.25);
    T.sx = T.sy = 1;
    T.rot = rot;
  }
}
