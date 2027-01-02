// How the 3D models move (model3d.js draws them; ?render=3d only). figure.js's poseFigure says where a
// move wants the limbs, but as separate drawings that jump from one to the next. This layer turns
// those into motion: every joint is a spring that chases its target once per simulation step, so
// poses flow into each other, overshoot and settle; the body puts its weight into a punch; the run
// is a real gait; feet are planted points that a leg reaches for (the model solves the knee).
// Pure (no DOM, clock or randomness) and cosmetic: it only reads the fighter.
//
// `Animator` is the machinery and an athletic fighter's stance and run (Chud). A fighter that should
// move differently subclasses it (juiceanim.js) and says how long its legs are and what its moves'
// key poses are (chudmoves.js, juicemoves.js).
//
// Units: model units (a model is 1.9 tall), +x the way the fighter faces, +y up, origin at the feet.
// Angles are figure.js's: 0 forward, π/2 down, −π/2 up. Sides: N is the limb nearer the camera, F the
// far one.
import { Airborne } from './airborne.js';
import { hermite, through } from './curve.js';
import { CLIMB, EVADE_STYLE, armTo, climbing, dodging, hanging, rolling, under } from './evade.js';
import { poseFigure, timingOf } from './figure.js';

const PI = Math.PI;
const DOWN = PI / 2;
const TAU = PI * 2;
/** A model's legs: lengths, the ankle's height off the floor, half the hips' width, and `hips`, the
 *  height of the hips joint standing straight. And its arms: how far up the chest joint is from the hips
 *  and the shoulders from that, half the shoulders' width, and [upper arm, forearm]. */
export const CHUD_BODY = {
  hipY: 0.855, thigh: 0.337, shin: 0.322, ankle: 0.2, z: 0.15, hips: 0.906,
  chest: 0.354, shoulder: 0.148, breadth: 0.279, arm: [0.32, 0.234],
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const nearestTurn = (a, target) => a - TAU * Math.round((a - target) / TAU);

/** Spring settings [stiffness, damping] per 1/60 s step. Lower damping overshoots more. */
export const SPRINGS = {
  snap: [0.62, 1.05], // a strike: there in two steps, a touch past it
  feet: [0.8, 1], // a running foot: gait() has no jerks in it to smooth, and lagging behind it a foot skates
  quick: [0.3, 0.72],
  loose: [0.13, 0.42], // settling back, walking about
  lazy: [0.07, 0.3], // head, wrists
  jelly: [0.24, 0.4], // squash and stretch: wobbles
  track: [0.55, 0.9], // following a move's key poses (chudmoves.js), with a little carry
  duck: [0.42, 0.86], // down in three steps; up again on `quick`, for UP of them
};
const UP = 9;
/** Chud's feet, ducked: where his captured guard has them (chudclips.js), the far one in front. */
const DUCK_FEET = { footNx: -0.23, footFx: 0.26 };

/** How far an elbow folds (radians) for a pose limb drawn at `len` against its resting length. */
export const elbowBend = (len, rest) => clamp((1.55 - len / rest) * 1.7, 0.08, 2.2);
/** The same for a knee: a leg at its resting length is all but straight. */
export const kneeBend = (len, rest) => clamp((1.06 - len / rest) * 2.4, 0.04, 2);

// These take the short way round (az, el and needle are the Slugger's, sluggeranim.js).
const EXACT = [1, 1]; // the spring that is always where it should be
const ANGLES = new Set(['armN', 'armF', 'yaw', 'az', 'el', 'needle']);

/** Where the ankle is for a leg at angle `a` folded by `bend`, from the hip joint. */
function legPoint(leg, a, bend, stretch = 1) {
  const up = a - bend * 0.5;
  const low = a + bend * 0.5;
  return [
    (Math.cos(up) * leg.thigh + Math.cos(low) * leg.shin) * stretch,
    -(Math.sin(up) * leg.thigh + Math.sin(low) * leg.shin) * stretch,
  ];
}

/**
 * One foot through a run cycle at phase `p` (0–1): on the ground sweeping back for the first `stance`
 * of it, then heel up behind, knee through, reaching forward. [x, lift, pitch], pitch > 0 toes up.
 * Nothing in it stops or starts dead: the foot leaves the floor still going back, and is on its way
 * back again when it comes down.
 */
export function gait(p, stride, stance = 0.4) {
  p -= Math.floor(p);
  if (p < stance) {
    const k = p / stance;
    return [lerp(stride, -stride, k), 0, lerp(0.2, -0.4, k * k * (3 - 2 * k))];
  }
  const k = (p - stance) / (1 - stance);
  const e = k * k * (3 - 2 * k);
  const sweep = Math.min(2.2, (2 * (1 - stance)) / stance) * -stride; // its speed over the floor, as far as looks right
  const up = 4 * Math.pow(k, 0.85) * (1 - Math.pow(k, 0.85)); // soonest up behind him
  return [
    hermite(-stride, stride, sweep, sweep, 1, k),
    0.3 * Math.pow(up, 1.4) * Math.min(1, Math.abs(stride) / 0.24),
    lerp(-0.4, 0.2, e) - 0.95 * 6.75 * k * (1 - k) * (1 - k),
  ];
}

/**
 * The run at `speed` (0 to 1 of his full one), going over the floor at `over` (model units a step), on
 * legs `leg` long: { stride (half of it), stance, rate (of the cycle, a step) }. Faster is longer steps
 * and more time in the air, and only then quicker legs: small ones going round ten times a second were a blur.
 */
export function runCycle(speed, over, leg) {
  const k = Math.min(1, speed);
  const stride = leg * (0.24 + 0.33 * k);
  const stance = lerp(0.44, 0.27, k);
  const rate = clamp((over * stance * RUN.slip) / (2 * stride), RUN.rate[0], RUN.rate[1]);
  // Legs too short for the speed don't whirl: they bound, each foot down for less of the cycle.
  return { stride, stance: over > 0 ? clamp((2 * stride * rate) / (over * RUN.slip), 0.18, stance) : stance, rate };
}
export const RUN = { slip: 1, rate: [1 / 44, 1 / 16] };

/** The channels of a move's key poses at frame `fr`, given its `timing` (figure.js's timingOf), or
 *  null if `set` ({ tracks, guard }, see chudmoves.js) has none for move `id`. `turn`: the frame the
 *  move turns him round on, if it does, and whether he has `turned` yet. */
export function movePose(set, id, timing, fr, { turn, turned = false } = {}) {
  const track = set.tracks[id];
  if (!track) return null;
  const { startup, active, recovery } = timing;
  const when = ([phase, at]) => (phase === 'w' ? at * startup : phase === 'a' ? startup + at * active : startup + active + at * recovery);
  const keys = fill(track, set.guard);
  // A back throw turns round partway: its keys before that are for the way he faced then.
  if (turn !== undefined) fr = turned ? Math.max(fr, turn) : Math.min(fr, turn - 0.01);
  return through(keys.map((k) => k[2]), keys.map(when), fr);
}

/** A pose as it looks once he has turned to face the other way without moving (channels in place). */
export function mirrorPose(s) {
  for (const k of ['armN', 'armF', 'az', 'needle']) if (k in s) s[k] = PI - s[k];
  for (const k of ['yaw', 'lean', 'twist', 'hipTwist', 'hipX', 'footNx', 'footFx', 'nod', 'rot', 'tip', 'gx']) if (k in s) s[k] = -s[k];
  return s;
}

const resolved = new WeakMap();

/**
 * How a body gives past a blow that a track holds (a key after the hit that sets nothing): on the way it was
 * going, this share of what the blow itself moved, at most so far. Without it whoever had struck stood like a
 * statue until the recovery, for up to half a second.
 */
const GIVE = [
  [/^(arm|az|el|haz|hel)/, 0.09, 0.2],
  [/^bend/, 0.08, 0.16],
  [/^(lean|twist|hipTwist|nod|sway)$/, 0.13, 0.09],
  [/^(gx|gy|gz|hx|hy|hz)$/, 0.09, 0.05],
  [/^(hipX|hipY)$/, 0.13, 0.03],
];

/** `held` (the pose of a blow that `from` led to), given `k` (0 to 1) of the way it gives. */
export function giving(from, held, k) {
  const out = { ...held };
  for (const c in held) {
    const give = GIVE.find(([names]) => names.test(c));
    if (give) out[c] += k * clamp((held[c] - from[c]) * give[1], -give[2], give[2]);
    if (/^bend/.test(c)) out[c] = Math.max(Math.min(held[c], 0.02), out[c]); // (no elbow the wrong way)
  }
  return out;
}

/** A track with every key carrying every channel the track ever sets. */
function fill(track, guard) {
  let out = resolved.get(track);
  if (out) return out;
  const used = new Set(track.flatMap(([, , c]) => Object.keys(c)));
  let now = Object.fromEntries([...used].map((k) => [k, guard[k]]));
  let from = now; // the pose before the one held
  out = track.map(([phase, at, c], i) => {
    if (phase !== 'w' && !Object.keys(c).length) {
      const more = track[i + 1] && !Object.keys(track[i + 1][2]).length;
      return [phase, at, giving(from, now, more ? 0.7 : 1)];
    }
    from = now;
    return [phase, at, (now = { ...now, ...c })];
  });
  resolved.set(track, out);
  return out;
}

/** The winner's dance, `n` steps in: arms up and pumping, a crouch before each hop, to the camera. */
export function cheerPose(T, n, body) {
  const beat = Math.sin(n * CHEER_RATE);
  const crouch = Math.max(0, -beat);
  Object.assign(T, {
    // Turned to the camera, the near shoulder is on the screen's left: its arm goes up and back.
    armN: -DOWN - 0.65 - beat * 0.22, armF: -DOWN + 0.65 + beat * 0.22,
    bendN: 0.35 + 0.45 * crouch, bendF: 0.35 + 0.45 * crouch,
    growN: 1.18, growF: 1.18, outN: 0.2, outF: 0.2, wristN: 0, wristF: 0, fist: 1.15,
    yaw: 0.25, lean: -0.08, twist: beat * 0.12, hipTwist: 0, sway: 0, nod: -0.2,
    hipX: 0, hipY: body.hips - 0.03 - 0.08 * crouch,
    footNx: -0.22, footNy: 0, footNp: 0, footFx: 0.24, footFy: 0, footFp: 0,
    sx: 1 + 0.05 * crouch, sy: 1 - 0.06 * crouch,
  });
  return T;
}
export const CHEER_RATE = 0.21; // radians a step: a hop every half second

export class Animator {
  /** `body` is the model's limbs (CHUD_BODY's shape), `moves` its key poses ({ tracks, guard }), `air` his
   *  way of jumping (airborne.js's AIR_STYLE) and `evade` of rolling (evade.js's EVADE_STYLE). */
  constructor({ body = CHUD_BODY, moves = { tracks: {}, guard: {} }, air = {}, evade = {} } = {}) {
    this.body = body;
    this.moves = moves;
    this.springs = SPRINGS;
    this.turn = { idle: 0.62, busy: 0.35 }; // how far (radians) it is turned from side-on toward the camera
    this.farLeads = false; // which foot is in front: a fighter turned to the camera leads with the far one
    this.air = new Airborne(air); // how he looks in a jump (airborne.js)
    this.evade = { ...EVADE_STYLE, ...evade }; // and getting out of the way (evade.js)
    this.now = null; // channel → value this step
    this.prev = null; // and the step before, to interpolate between
    this.vel = {};
    this.phase = 0;
    this.facing = 0;
    this.unit = 39; // world units to a model unit
    this.lastVx = 0;
    this.lastVy = 0;
    this.accel = 0;
    this.evading = null; // the state, while evade.js has him
    this.up = UP; // steps since he last ducked
    this.bob = null; // the springs he goes down on, or comes up on again
  }

  /** One simulation step. ctx: { extra (ledge/grab hands, or { carry }), rag (a Ragdoll pose or null), roll, cheer }. */
  step(f, L, t, { extra = null, rag = null, roll = 0, cheer = null } = {}) {
    if (this.facing && f.facing !== this.facing) this.mirror();
    this.facing = f.facing;
    this.unit = L.height / 2;
    const { target, springs } = this.targets(f, L, t, extra, rag, roll);
    if (cheer !== null) {
      cheerPose(target, cheer, this.body);
      for (const k in target) if (/^(arm|bend|grow|foot|hip)/.test(k)) springs[k] = this.springs.quick;
    }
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
    for (const s of [this.now, this.prev]) if (s) mirrorPose(s);
    for (const k in this.vel) if (!/y$|sx|sy|bend|grow|two|flex|^(gz|el|ik)$/.test(k)) this.vel[k] = -this.vel[k];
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
    const running = planted && speed > 0.08 && (!move || kind === 'dash') && (!extra || extra.carry) && kind !== 'landing' && kind !== 'jumpsquat' && kind !== 'duck';
    this.up = kind === 'duck' ? 0 : this.up + 1;
    const striking = !!move && !f.charging;

    const T = {
      armN: pose.fa[0], armF: pose.ba[0],
      bendN: elbowBend(pose.fa[1], L.armSeg), bendF: elbowBend(pose.ba[1], L.armSeg),
      growN: clamp(0.6 + 0.25 * (pose.fa[1] / L.armSeg), 1, 1.3), growF: clamp(0.6 + 0.25 * (pose.ba[1] / L.armSeg), 1, 1.3),
      outN: 0.22, outF: 0.22,
      wristN: 0, wristF: 0,
      fist: pose.palms ? 0 : move || f.shielding ? 1.15 : 0.6,
      yaw: DOWN - (move || !f.grounded || running ? this.turn.busy : this.turn.idle),
      lean: pose.lean, twist: 0, hipTwist: 0, sway: 0, nod: 0,
      tip: 0, flat: 0, // tipped forward about the middle, and resting on the floor that way
      floor: 0, // 1: whatever part of him is lowest is on the floor (model3d.js)
      hipX: 0, hipY: this.body.hips - pose.dy * 0.0244,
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
      const [x, y] = legPoint(this.body, a, bend, clamp(0.55 + 0.35 * (len / L.legSeg), 1, 1.25));
      T[`foot${S}x`] = x;
      T[`foot${S}y`] = T.hipY - 0.04 + y - this.body.ankle;
      T[`foot${S}p`] = DOWN - (a + bend * 0.5) - (f.grounded ? 0 : 0.35); // toes trail
    };

    const flying = !f.grounded && !rag && kind === 'air' && !extra;
    if (!flying) this.air.land();
    // Getting out of the way, or on a ledge (evade.js).
    const evading = !move && !rag && (kind === 'roll' || kind === 'airdodge' ? !extra : extra?.hand) ? kind : null;
    this.evading = evading;
    if (rag) {
      this.ragdoll(T, L, rag, t, hang, pose, fold);
    } else if (flying) {
      this.fly(T, f);
    } else if (evading === 'roll' || evading === 'airdodge') {
      this.dodge(T, f, evading);
    } else if (evading) {
      this.ledge(T, f, L, extra.hand);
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
      if (!move) {
        T.lean += clamp(fwd * 0.025, -0.2, 0.25);
        T.nod = clamp(-f.vy * 0.03, -0.3, 0.3);
      }
    }
    // A move with key poses of its own takes over the channels they set.
    const keys = move && (!extra || extra.grip || extra.carry) && !rag
      ? movePose(this.moves, f.moveId, timingOf(move), f.stateFrame + (extra?.grip ? 3 : 2), { turn: move.turn, turned: f.stateFrame >= move.turn })
      : null;
    if (extra?.grip && !move && this.moves.hold) this.holding(T, f, t, extra);
    if (extra?.held && !rag) this.heldUp(T, f, t, extra.held);
    if (extra?.carry && !move && !rag) this.carrying(T, f, t, extra.carry); // something over his head (demolition/heaves.js)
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

    // Somebody heavy shakes in his arms.
    if (keys && extra?.grip) {
      T.sway += Math.sin(t * 2.1) * 0.05 * extra.strain;
      T.hipY += Math.sin(t * 1.7) * 0.012 * extra.strain;
    }

    // Weight: lean into speeding up, sit back into stopping; land hard, squash more.
    if (planted) T.lean += clamp(this.accel * 0.16, -0.35, 0.25);
    if (f.grounded && this.lastVy > 3 && this.now) {
      this.vel.hipY -= Math.min(0.16, this.lastVy * 0.013);
      this.vel.nod -= 0.09;
      this.vel.sy -= Math.min(0.1, this.lastVy * 0.008);
    }
    // Hands drag behind the arm's swing, the scarf behind everything.
    T.wristN = clamp((this.vel.armN ?? 0) * 1.4, -0.7, 0.7);
    T.wristF = clamp((this.vel.armF ?? 0) * 1.4, -0.7, 0.7);
    T.scarf = clamp(fwd * 0.09, -0.4, 1) + clamp(f.vy * 0.09, -0.2, 1) + Math.sin(t * 0.21) * (0.06 + 0.1 * speed);
    T.nod += -T.lean * 0.55;

    // Which spring each joint gets: strikes snap, recoveries and idling are loose.
    const curled = flying && this.flight.tucked > 0.5; // into a somersault: at once
    const arm = striking || kind === 'shield' || extra || kind === 'grabbed' ? 'snap' : curled ? 'snap' : rag || running || flying || kind === 'jumpsquat' || kind === 'landing' ? 'quick' : 'loose';
    const body = striking || extra || flying || kind === 'jumpsquat' ? 'quick' : 'loose';
    const foot = running || striking || rag || extra || !f.grounded ? (striking || curled ? 'snap' : 'quick') : 'loose';
    const springs = {};
    // Ducking and straight up again has to keep time with the thumb that does it.
    const bob = (this.bob = !planted || move || running || extra ? null : kind === 'duck' ? 'duck' : this.up < UP ? 'quick' : null);
    for (const k in T) {
      if (keys && k in keys && !/^(sx|sy)$/.test(k)) {
        springs[k] = this.springs.track;
        continue;
      }
      if (bob && !/^(sx|sy|wrist|scarf)/.test(k)) {
        springs[k] = this.springs[bob];
        continue;
      }
      const name = /^(arm|grow|fist)/.test(k) ? arm
        : /^bend/.test(k) ? (arm === 'snap' ? 'quick' : arm) // the forearm whips after the upper arm
          : /^foot/.test(k) ? foot
            : /^(sx|sy)$/.test(k) ? 'jelly'
              : /^(nod|wrist|scarf)/.test(k) ? 'lazy'
                : k === 'yaw' ? (striking || flying ? 'quick' : 'loose')
                  : body;
      springs[k] = this.springs[name];
    }
    if (evading) {
      const held = evading === 'ledge' || evading === 'ledgeclimb'; // hands and feet on something: no lagging behind
      for (const k in T) if (!/^(sx|sy|scarf|wrist)/.test(k)) springs[k] = held ? EXACT : this.springs.track;
    }
    springs.floor = EXACT;
    if (running) for (const k of ['footNx', 'footNy', 'footFx', 'footFy', 'hipY']) springs[k] = this.springs.feet;
    return { target: T, springs };
  }

  /** In the air between moves: airborne.js's pose, put on his own legs. */
  fly(T, f) {
    const fast = Math.abs(this.lastVx) > 0.4 * f.p.runSpeed;
    const air = this.air.step(f, fast ? (Math.cos(this.phase * TAU) > 0 ? 'N' : 'F') : null);
    for (const S of ['N', 'F']) {
      const [a, bend] = air.legs[S];
      const [x, y] = legPoint(this.body, a, bend);
      T[`foot${S}x`] = x;
      T[`foot${S}y`] = T.hipY - 0.04 + y - this.body.ankle;
      T[`foot${S}p`] = DOWN - (a + bend * 0.5) + air.toe;
      for (const c of ['arm', 'bend', 'out']) T[c + S] = air[c + S];
      T[`grow${S}`] = 1;
    }
    T.twist = air.twist;
    T.hipTwist = air.hips;
    T.lean = air.lean;
    T.nod = air.nod;
    T.rot = this.air.style.twirl ? 0 : air.turn;
    if (this.air.style.twirl) T.yaw += air.turn;
    this.flight = air;
  }

  /** Rolling along the floor, or slipping something in the air (evade.js). */
  dodge(T, f, kind) {
    const p = kind === 'roll' ? rolling(f, f.stateFrame + 1, this.evade) : dodging(f, f.stateFrame + 1);
    const at = { lead: legPoint(this.body, p.lead, p.leadK), trail: legPoint(this.body, p.trail, p.trailK) };
    if (kind === 'roll') T.hipY = 0.04 + this.body.ankle - Math.min(at.lead[1], at.trail[1]); // the lower foot on the floor
    for (const [S, leg] of this.farLeads ? [['F', 'lead'], ['N', 'trail']] : [['N', 'lead'], ['F', 'trail']]) {
      T[`foot${S}x`] = at[leg][0];
      T[`foot${S}y`] = T.hipY - 0.04 + at[leg][1] - this.body.ankle;
      T[`foot${S}p`] = DOWN - (p[leg] + p[`${leg}K`] * 0.5) + p.toe;
    }
    Object.assign(T, {
      armF: p.fore, bendF: p.foreK, outF: p.foreO, armN: p.rear, bendN: p.rearK, outN: p.rearO, growN: 1, growF: 1,
      lean: p.lean * this.evade.bend, nod: p.nod, twist: 0, hipTwist: 0, fist: 1, sx: 1, sy: 1,
      rot: p.turn, floor: kind === 'roll' ? 1 : 0, // (off an edge too: he goes on turning over the same point)
    });
    T.yaw += p.spin;
  }

  /** On a ledge: `hand` is its corner as fighters.js and render3d.js give it (world units from the feet, not mirrored). */
  ledge(T, f, L, [x, y]) {
    const { body } = this;
    const unit = L.height / 2;
    const lip = [(x * f.facing) / unit - 0.26, -(y + 4) / unit]; // the corner itself, model units from his feet, +y up
    const c = f.state === 'ledge' ? null : climbing(f.stateFrame / f.ledgeParam('ledgeClimbFrames'));
    const hold = c?.hold ?? 1;
    Object.assign(T, { twist: 0, hipTwist: 0, sx: 1, sy: 1, rot: 0, fist: 0.75 });
    const turn = lerp(this.turn.busy, Math.min(this.turn.busy, 0.42), hold); // nearly side-on, so that both hands reach
    T.yaw = DOWN - turn;
    const [back, down] = under(body, turn);
    if (!c) {
      const h = hanging(f.stateFrame);
      T.hipX = lip[0] + back - h.swing * 0.12;
      T.hipY = lip[1] + down + h.above;
      T.lean = 0.04 + h.swing * 0.3;
      T.nod = -0.25 - h.swing * 0.3;
      for (const [S, a, bend] of [['N', DOWN + h.swing, h.fold], ['F', DOWN + h.swing * 0.7 + 0.12, h.fold + 0.25]]) {
        const [fx, fy] = legPoint(body, a, bend);
        T[`foot${S}x`] = T.hipX + fx;
        T[`foot${S}y`] = T.hipY - 0.04 + fy - body.ankle;
        T[`foot${S}p`] = DOWN - (a + bend * 0.5) - 0.7;
      }
    } else {
      T.hipX = lip[0] + c.hipX + (back - CLIMB[0][1].hipX) * c.under;
      T.hipY = lip[1] + c.hipY + (down - CLIMB[0][1].hipY) * c.under;
      T.lean = c.lean;
      T.nod = c.nod;
      for (const [S, leg] of [['N', 'lead'], ['F', 'trail']]) {
        T[`foot${S}x`] = lip[0] + c[`${leg}X`];
        T[`foot${S}y`] = lip[1] + c[`${leg}Y`];
        T[`foot${S}p`] = c[`${leg}P`];
      }
    }
    // Both hands on the corner, from where his shoulders are.
    const turned = Math.cos(T.yaw);
    for (const [S, side] of [['N', -1], ['F', 1]]) {
      const sx = T.hipX + Math.sin(T.lean * 0.55) * body.chest + Math.sin(T.lean) * body.shoulder + side * body.breadth * turned;
      const sy = T.hipY + Math.cos(T.lean * 0.55) * body.chest + Math.cos(T.lean) * body.shoulder;
      const { angle, bend, grow } = armTo(lip[0] - 0.02 - sx, sy - lip[1] - 0.05, ...body.arm);
      const free = { arm: DOWN + side * 0.5, bend: 0.8 };
      T[`arm${S}`] = free.arm + (angle - T.lean - free.arm) * hold;
      T[`bend${S}`] = free.bend + (bend - free.bend) * hold;
      T[`grow${S}`] = 1 + (grow - 1) * hold;
      T[`out${S}`] = 0.12 + 0.3 * (1 - hold);
    }
  }

  /** Somebody in his hands: braced, and hauled about by their struggling (grapple3d.js says how hard). */
  holding(T, f, t, { strain = 0, tug = 0 }) {
    const sway = Math.sin(t * 0.21);
    Object.assign(T, this.moves.hold);
    T.armN -= T.lean;
    T.armF -= T.lean;
    T.hipTwist = this.moves.hold.hipTwist ?? T.twist * 0.4;
    T.lean += sway * 0.07 + Math.sin(t * 0.47) * 0.04 + tug * 0.3;
    T.hipX += sway * 0.04 + tug * 0.1;
    T.hipY += Math.sin(t * 0.42) * 0.012 - 0.03 * strain;
    T.twist += Math.sin(t * 0.17) * 0.1;
  }

  /** Held on his feet: pulled forward onto his toes and fighting it, or knocked back by a pummel. */
  heldUp(T, f, t, { struggle, jolt }) {
    const pull = Math.sin(t * 0.33);
    const step = Math.sin(t * 0.66);
    Object.assign(T, {
      rot: 0, sx: 1, sy: 1, yaw: DOWN - (this.farLeads ? this.turn.busy : 0.3),
      lean: -0.02 - struggle * 0.55 + pull * 0.1 - jolt * 0.6,
      nod: -0.15 + struggle * 0.25 - jolt * 0.9,
      twist: pull * (0.12 + 0.3 * struggle),
      hipTwist: -pull * 0.15,
      hipX: -0.03 - struggle * 0.22 - jolt * 0.12,
      hipY: this.body.hips - 0.05 - struggle * 0.13 - jolt * 0.05,
      footNx: 0.2 + 0.1 * struggle * step, footNy: Math.max(0, step) * 0.1 * struggle, footNp: 0,
      footFx: -0.24 - 0.12 * struggle, footFy: Math.max(0, -step) * 0.08 * struggle, footFp: -0.35,
      armN: 0.1, bendN: 0.9, armF: -0.1, bendF: 0.9, outN: 0.4, outF: 0.4, growN: 1, growF: 1, fist: 0.9,
    });
    if (this.farLeads) for (const c of ['x', 'y', 'p']) [T[`footN${c}`], T[`footF${c}`]] = [T[`footF${c}`], T[`footN${c}`]];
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
    T.hipY = Math.min(T.hipY, this.body.hips - 0.03 - spread * 0.12);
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
      if (this.up < UP) Object.assign(T, DUCK_FEET);
    } else if (kind === 'jumpsquat') {
      // Down into his legs, arms swung back.
      T.hipY -= 0.14;
      T.lean = 0.42;
      T.armN = DOWN + 0.85;
      T.armF = DOWN + 1.1;
      T.bendN = T.bendF = 0.5;
    } else if (kind === 'landing') {
      // The weight comes down through his arms too: each drops on the side it is on, not across his face.
      T.hipY -= 0.1;
      T.lean = 0.26;
      for (const S of ['N', 'F']) {
        T[`arm${S}`] = this.now && Math.cos(this.now[`arm${S}`]) < 0 ? DOWN + 0.7 : DOWN - 0.6;
        T[`bend${S}`] = 0.5;
        T[`out${S}`] = 0.6;
      }
    } else if (kind === 'shield') {
      T.hipY -= 0.05;
      T.lean = 0.14;
      T.bendN = T.bendF = 1.7;
    } else if (kind === 'duck') {
      // Down on his back knee, chin tucked in behind both fists.
      Object.assign(T, {
        hipX: -0.07, hipY: 0.42 + bounce * 0.008,
        ...DUCK_FEET, footNy: 0.07, footNp: -0.75,
        lean: 0.62 + bounce * 0.015, twist: -0.1, nod: 0.1,
        armN: -0.35, bendN: 2.3, armF: -0.5, bendF: 2.15, outN: 0.25, outF: 0.25, fist: 1.15,
        sx: 1.04, sy: 0.95,
      });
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

  /** One step on through the run cycle: { p (the phase), stride, stance }. */
  legs(speed, fwd) {
    const { stride, stance, rate } = runCycle(speed, Math.abs(fwd) / this.unit, this.body.thigh + this.body.shin);
    this.phase += rate;
    return { p: this.phase, stride, stance };
  }

  /** The run: feet from gait(), hips bobbing and rolling, chest against the hips, arms pumping. */
  run(T, f, speed, fwd, tackle) {
    const back = fwd < 0 ? -1 : 1; // sliding backward: step backward
    const { p, stride, stance } = this.legs(speed, fwd);
    const w = Math.min(1, speed * 1.3);
    [T.footNx, T.footNy, T.footNp] = gait(p, stride * back, stance);
    [T.footFx, T.footFy, T.footFp] = gait(p + 0.5, stride * back, stance);
    T.footNy *= w;
    T.footFy *= w;
    const swing = Math.cos(p * TAU); // 1: near foot forward
    const bob = Math.cos((p - stance / 2) * TAU * 2); // lowest over the planted foot
    T.hipY = this.body.hips - 0.05 - 0.035 * bob * w;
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
    T.hipY = this.body.hips;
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
