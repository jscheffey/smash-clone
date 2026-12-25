// How a fighter with a 3D model looks in the air between moves: pushing off, gathered at the top,
// reaching for the floor; a leap when he took off running; a tucked somersault (or a pirouette) for the
// second jump. anim3d.js's Animator asks it for its airborne targets, and its springs follow them.
// Pure (no DOM, clock or randomness) and cosmetic: it only reads the fighter.
//
// Legs are keyed by what they do, not by side: `lead` is the one in front and `trail` the one behind. Which
// that is, is the foot that was ahead when he took off, and it changes with each jump. The arms keep to
// their sides: everyone is drawn turned a little to the camera, so the far one goes in front (`fore`) and
// the near one behind (`rear`). The other way round they would cross over his face.
import { through } from './curve.js';

const PI = Math.PI;
const DOWN = PI / 2;
const TAU = PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => {
  const k = clamp((v - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};

/**
 * Key poses along a jump: 0 leaving the floor at a full hop's speed, 0.5 the top, 1 falling as fast as he
 * falls. Per leg its angle (0 forward, π/2 down) and how far the knee folds; `toe` toes up; per arm its
 * angle (−π/2 up), the elbow's fold and how far out to the side; `twist`: the fore arm's shoulder forward.
 */
export const AIR = {
  // Straight up: long off the floor behind one fist, knees gathered under him, arms out to balance, then legs down.
  up: [
    [0, { lead: DOWN + 0.02, leadK: 0.1, trail: DOWN + 0.3, trailK: 0.12, toe: -0.75, fore: -1.3, foreK: 0.35, foreO: 0.25, rear: DOWN + 0.75, rearK: 0.95, rearO: 0.35, lean: -0.02, nod: -0.22, twist: 0.3 }],
    [0.24, { lead: DOWN - 0.42, leadK: 1.15, trail: DOWN + 0.32, trailK: 0.75, toe: -0.55, fore: -1.05, foreK: 0.5, foreO: 0.35, rear: DOWN + 0.95, rearK: 0.8, rearO: 0.5, lean: 0.04, nod: -0.1, twist: 0.26 }],
    [0.5, { lead: DOWN - 0.5, leadK: 1.75, trail: DOWN + 0.08, trailK: 1.7, toe: -0.3, fore: 0.05, foreK: 0.7, foreO: 0.6, rear: PI - 0.15, rearK: 0.6, rearO: 0.6, lean: 0.16, nod: 0.08, twist: 0.16 }],
    [0.76, { lead: DOWN - 0.42, leadK: 0.6, trail: DOWN + 0.2, trailK: 1.0, toe: 0.1, fore: -0.45, foreK: 0.55, foreO: 0.6, rear: PI + 0.45, rearK: 0.6, rearO: 0.6, lean: 0.1, nod: 0.24, twist: 0.1 }],
    [1, { lead: DOWN - 0.2, leadK: 0.32, trail: DOWN + 0.1, trailK: 0.5, toe: 0.22, fore: -1.0, foreK: 0.5, foreO: 0.45, rear: PI + 0.95, rearK: 0.55, rearO: 0.5, lean: 0.04, nod: 0.34, twist: 0.05 }],
  ],
  // Off the run: a knee driven up and the back leg straight behind, a long split at the top, and the front foot down.
  leap: [
    [0, { lead: DOWN - 0.75, leadK: 1.55, trail: DOWN + 0.72, trailK: 0.12, toe: -0.6, fore: -0.35, foreK: 1.2, foreO: 0.2, rear: DOWN + 1.0, rearK: 0.9, rearO: 0.25, lean: 0.2, nod: -0.12, twist: 0.4 }],
    [0.26, { lead: DOWN - 1.05, leadK: 0.8, trail: DOWN + 0.85, trailK: 0.45, toe: -0.5, fore: -0.5, foreK: 0.6, foreO: 0.35, rear: PI + 0.05, rearK: 0.5, rearO: 0.4, lean: 0.24, nod: -0.05, twist: 0.42 }],
    [0.5, { lead: DOWN - 1.0, leadK: 0.4, trail: DOWN + 0.7, trailK: 1.05, toe: -0.25, fore: -0.2, foreK: 0.4, foreO: 0.5, rear: PI + 0.1, rearK: 0.4, rearO: 0.5, lean: 0.24, nod: 0.05, twist: 0.32 }],
    [0.76, { lead: DOWN - 0.7, leadK: 0.3, trail: DOWN + 0.3, trailK: 1.35, toe: 0.15, fore: -0.45, foreK: 0.5, foreO: 0.6, rear: PI + 0.4, rearK: 0.5, rearO: 0.6, lean: 0.14, nod: 0.16, twist: 0.12 }],
    [1, { lead: DOWN - 0.42, leadK: 0.28, trail: DOWN + 0.02, trailK: 0.95, toe: 0.25, fore: -0.95, foreK: 0.5, foreO: 0.5, rear: PI + 0.85, rearK: 0.55, rearO: 0.5, lean: 0.06, nod: 0.26, twist: 0 }],
  ],
  // The second jump: knees to his chest and arms round them.
  tuck: { lead: DOWN - 0.95, leadK: 2.15, trail: DOWN - 0.75, trailK: 2.15, toe: -0.3, fore: 0.75, foreK: 1.1, foreO: 0.15, rear: 0.95, rearK: 1.1, rearO: 0.15, lean: 0.5, nod: 0.35, twist: 0 },
  // Going round upright instead: up on one leg, the other foot at its knee, an arm in the air.
  twirl: { lead: DOWN - 0.62, leadK: 1.95, trail: DOWN + 0.02, trailK: 0.06, toe: -0.95, fore: -1.35, foreK: 0.8, foreO: 0.35, rear: 0.35, rearK: 1.5, rearO: 0.7, lean: -0.06, nod: -0.25, twist: 0 },
  // Dropping fast on purpose: heel first, a knee up, arms left behind.
  dart: { lead: DOWN - 0.4, leadK: 1.0, trail: DOWN + 0.05, trailK: 0.1, toe: 0.25, fore: -0.95, foreK: 0.3, foreO: 0.6, rear: PI + 0.8, rearK: 0.3, rearO: 0.65, lean: 0.02, nod: 0.42, twist: 0 },
};

/** What a fighter can have his own way: which leg leads off a standing jump; the highest his fore arm goes
 *  (lower for a head it would vanish behind); how far (radians) and how fast his legs go on treading the
 *  air; how much his arms beat; and whether he spins upright. */
export const AIR_STYLE = { lead: 'N', raise: -DOWN, tread: 0.1, rate: 0.2, beat: 0.06, twirl: false };

const CHANNELS = Object.keys(AIR.tuck);
const mix = (a, b, k) => {
  if (k <= 0) return a;
  const out = {};
  for (const c of CHANNELS) out[c] = lerp(a[c], b[c], k);
  return out;
};
const [UP, LEAP] = [AIR.up, AIR.leap].map((keys) => ({ keys: keys.map((k) => k[1]), times: keys.map((k) => k[0]) }));

/** How far along a jump `f` is: 0 leaving the floor, 0.5 the top, 1 falling as fast as he falls. */
export function along(f) {
  const { fullHopVelocity: up, maxFallSpeed: down } = f.p;
  return f.vy < 0 ? 0.5 - 0.5 * Math.min(1, -f.vy / up) : 0.5 + 0.5 * Math.min(1, f.vy / down);
}

export class Airborne {
  constructor(style = {}) {
    this.style = { ...AIR_STYLE, ...style };
    this.lead = this.style.lead;
    this.off = false; // off the floor
    this.age = 0;
    this.leap = 0; // 0 straight up, 1 off a run
    this.fell = false; // walked off an edge: he never pushed off
    this.spin = 0; // doubleJumpTimer last step
  }

  /** On the floor, or busy: the next time he is in the air he has only just left it. */
  land() {
    this.off = false;
  }

  /**
   * One step. `ahead`: which foot is in front as he runs ('N', 'F' or null if he isn't). Returns the pose,
   * per side: { legs: { N: [angle, fold], F }, toe, armN, bendN, outN, …, lean, nod, twist, hips (how far the
   * leading leg's hip is forward), along (the jump, 0–1), turn (radians round: head over heels, or upright if that is his style), tucked (0–1) }.
   */
  step(f, ahead = null) {
    const { style } = this;
    const going = clamp((f.vx * f.facing) / f.p.airSpeed, -1, 1);
    const jumped = f.doubleJumpTimer > this.spin;
    if (!this.off) {
      this.off = true;
      this.age = 0;
      this.leap = smooth(0.25, 0.85, going);
      this.fell = f.vy > -2 && !(f.doubleJumpTimer > 0);
      this.lead = ahead ?? style.lead;
    } else if (jumped) {
      this.fell = false;
      this.lead = this.lead === 'N' ? 'F' : 'N'; // (behind the tuck)
    }
    this.spin = f.doubleJumpTimer;
    this.age++;
    this.leap += (smooth(0.25, 0.85, going) - this.leap) * 0.07;

    let s = along(f);
    if (this.fell) s = Math.max(s, 0.68); // nothing to gather for
    let p = mix(through(UP.keys, UP.times, s), through(LEAP.keys, LEAP.times, s), this.leap);
    const { maxFallSpeed: slow, fastFallSpeed: fast } = f.p;
    p = mix(p, AIR.dart, smooth(slow * 1.05, fast, f.vy));
    const n = f.p.doubleJumpSpinFrames;
    const round = f.doubleJumpTimer > 0 ? 1 - f.doubleJumpTimer / n : 1;
    const tucked = round < 1 ? 1 - smooth(0.45, 0.85, round) : 0;
    p = mix(p, style.twirl ? AIR.twirl : AIR.tuck, tucked);

    // Never quite still: legs tread the air and arms beat, less while he is curled up.
    const loose = (1 - tucked) * Math.min(1, this.age / 8);
    const at = this.age * style.rate;
    const tread = Math.sin(at) * style.tread * loose;
    const fold = Math.cos(at) * style.tread * 1.2 * loose;
    const beat = Math.sin(at * 0.8 + 1) * style.beat * loose;
    const [L, T] = this.lead === 'N' ? ['N', 'F'] : ['F', 'N'];
    const back = Math.min(0, going); // drifting backwards: legs out in front, sat back into it
    return {
      legs: {
        [L]: [p.lead - tread + back * 0.25, Math.max(0.04, p.leadK + fold)],
        [T]: [p.trail + tread + back * 0.35, Math.max(0.04, p.trailK - fold)],
      },
      toe: p.toe,
      armF: Math.max(p.fore, style.raise) + beat, bendF: p.foreK, outF: p.foreO + beat,
      armN: p.rear - beat, bendN: p.rearK, outN: p.rearO + beat,
      lean: p.lean + back * 0.14, nod: p.nod,
      twist: -p.twist, hips: 0.4 * p.twist * (L === 'N' ? 1 : -1),
      turn: round < 1 ? TAU * round * round * (3 - 2 * round) : 0, // once he has curled up, and opening out
      along: s, tucked,
    };
  }
}
