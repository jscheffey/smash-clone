// How the Slugger's 3D model moves (anim3d.js's Animator; ?render=3d only): a hitter's stance
// with the bat up by his back shoulder, and where the bat points in every state that has no key poses
// of its own (those are in sluggermoves.js). Pure (no DOM, clock or randomness) and cosmetic.
import { Animator, CHEER_RATE, gait } from './anim3d.js';
import { through } from './curve.js';
import { GUARD, SLUGGER_MOVES } from './sluggermoves.js';

const PI = Math.PI;
const DOWN = PI / 2;

/** His legs, measured off the model (assets/slugger.glb). */
export const SLUGGER_BODY = {
  hipY: 0.8, thigh: 0.312, shin: 0.313, ankle: 0.182, z: 0.125, hips: 0.832,
  chest: 0.2, shoulder: 0.26, breadth: 0.31, arm: [0.296, 0.239],
};
/** The channels the Animator doesn't have (see sluggermoves.js). */
const EXTRA = ['gx', 'gy', 'gz', 'az', 'el', 'two', 'ik', 'needle', 'flex'];

/** Where his fists and the bat are along a jump (airborne.js), and as he goes over. */
const SWING = {
  times: [0, 0.25, 0.5, 0.78, 1],
  keys: [
    { gx: 0.12, gy: -0.12, gz: 0.34, az: PI - 0.5, el: -0.55 },
    { gx: -0.1, gy: 0.16, gz: 0.32, az: PI - 0.7, el: 0.3 },
    { gx: -0.28, gy: 0.38, gz: 0.27, az: GUARD.az, el: GUARD.el - 0.15 },
    { gx: -0.2, gy: 0.56, gz: 0.24, az: GUARD.az * 0.6, el: GUARD.el + 0.3 },
    { gx: -0.14, gy: 0.68, gz: 0.22, az: 0, el: 2.1 },
  ],
  tuck: { gx: 0.22, gy: -0.02, gz: 0.32, az: PI - 0.5, el: 0.9 },
};

/** Where the bat is: in his hands, or slung on his back while they're busy. */
export function carry(f) {
  const { state, move } = f;
  if (state === 'ledge' || state === 'ledgeclimb') return 'back';
  if (f.carry || f.lugs || move?.heave) return 'back'; // both hands on something heavier (demolition/props.js)
  // Out of his hands for the syringe.
  if (move?.juice !== undefined && f.stateFrame < move.juice + 5) return 'back';
  return 'hand';
}

export class SluggerAnimator extends Animator {
  constructor() {
    super({ body: SLUGGER_BODY, moves: SLUGGER_MOVES, air: { lead: 'F' }, evade: { roll: 'slide' } });
    this.turn = { idle: 0.66, busy: 0.42 };
    this.farLeads = true;
    this.cheer = null; // steps into the winner's dance
  }

  step(f, L, t, ctx = {}) {
    this.cheer = ctx.cheer ?? null;
    super.step(f, L, t, ctx);
  }

  /** A batter's stance, the bat cocked over his shoulder (the idle clip takes over when loaded). */
  stand(T, f, t, kind, pose) {
    if (kind !== 'idle' && kind !== 'run') {
      super.stand(T, f, t, kind, pose);
      [T.footNx, T.footFx] = [T.footFx, T.footNx]; // he bats right-handed: his far foot leads
      if (kind === 'duck') {
        // A catcher's crouch: on his toes, the far hand out for the ball.
        Object.assign(T, {
          hipX: -0.08, hipY: 0.35 + Math.sin((t + f.slot * 23) * 0.085) * 0.008,
          footNx: -0.37, footNy: 0.07, footNp: -0.7, footFx: 0.34,
          lean: 0.64, twist: -0.25, hipTwist: -0.1, nod: 0.05,
          armF: -0.15, bendF: 0.9, outF: 0.35, armN: DOWN - 0.3, bendN: 0.6, outN: 0.3,
          sx: 1.04, sy: 0.95,
        });
      }
      return;
    }
    const at = t + f.slot * 23;
    const breath = Math.sin(at * 0.085);
    const shift = Math.sin(at * 0.033); // his weight going from foot to foot
    T.footNx = GUARD.footNx;
    T.footFx = GUARD.footFx;
    T.footFp = 0;
    T.hipY = Math.min(T.hipY, GUARD.hipY) + breath * 0.012;
    T.hipX = GUARD.hipX + shift * 0.03;
    T.sway = shift * 0.03;
    T.hipTwist = GUARD.hipTwist + shift * -0.05;
    T.lean = GUARD.lean + breath * 0.02;
    T.twist = GUARD.twist + shift * 0.08;
    T.nod += breath * -0.025;
    T.sx *= 1 + breath * 0.008;
    // Raging: hunched over a wide stance, head down and glaring, heaving.
    if (f.juiceFrames > 0) {
      const heave = Math.sin(at * 0.25);
      T.footNx = -0.38;
      T.footFx = 0.38;
      T.hipTwist = 0;
      T.hipY = this.body.hips - 0.12 + heave * 0.022;
      T.hipX = Math.sin(at * 0.05) * 0.05;
      T.lean = 0.3 + heave * 0.07;
      T.nod = 0.3 - heave * 0.1;
      T.twist = -0.05 + Math.sin(at * 0.05) * 0.16;
      T.sx = 1 + heave * 0.03;
      T.sy = 1 - heave * 0.02;
    } else if (f.crashFrames > 0) {
      // Crashed after the Juice: slumped, heaving.
      T.twist = -0.2;
      T.lean = 0.42 + breath * 0.06;
      T.nod += 0.34;
      T.hipY -= 0.08;
    }
  }

  /** Where the bat (and so his hands) goes when no move says. */
  hold(T, f, L, t, rag, extra) {
    const at = t + f.slot * 23;
    const bob = Math.sin(at * 0.085);
    const grip = (gx, gy, gz, az, el) => Object.assign(T, { gx, gy, gz, az, el });
    T.ik = 1;
    T.two = 1;
    // Up by his back shoulder, waggling.
    grip(GUARD.gx, GUARD.gy + bob * 0.012, GUARD.gz, GUARD.az + Math.sin(at * 0.11) * 0.12, GUARD.el + bob * 0.05);
    if (this.cheer !== null) {
      // The winner, without the captured moves: the bat pumped up over his head in both fists.
      grip(0.02, 0.68 + Math.sin(this.cheer * CHEER_RATE) * 0.05, 0.26, 0, 1.5);
    } else if (rag || f.state === 'hitstun' || f.state === 'grabbed') {
      // Loose in his fist: his arms flail and the bat goes with the near one.
      T.ik = 0;
      T.two = 0;
    } else if (extra?.grip) {
      // One fist in their collar (grapple3d.js), the other shaking the bat at them.
      const { gx, gy, gz, az, el } = this.moves.hold;
      T.two = 0;
      grip(gx, gy + Math.sin(at * 0.2) * 0.02, gz, az, el + Math.sin(at * 0.27) * 0.14);
    } else if (f.state === 'shield') {
      grip(0.4, 0.14, 0.2, PI / 2 - 0.5, 0.12); // squared up to bunt
    } else if (f.state === 'duck') {
      // Still cocked, tapped or only just down; staying there, he trails it on the floor behind him.
      if (f.stateFrame < 11) grip(GUARD.gx, GUARD.gy - 0.06, GUARD.gz, GUARD.az, 1.5);
      else grip(0.02, -0.14, 0.42, PI - 0.35, -0.3);
      T.two = f.stateFrame < 11 ? 1 : 0;
    } else if (f.state === 'roll') {
      // Sliding: held up out of the way in one fist, the other hand on the floor.
      T.two = 0;
      grip(-0.12, 0.5, 0.34, PI - 0.35, 0.75);
    } else if (f.state === 'airdodge') {
      grip(0.16, 0.06, 0.36, 1.9, 1.25);
    } else if (f.state === 'helpless') {
      T.two = 0;
      grip(0.1, 0.4, 0.3, PI - 0.2, 0.2 + Math.sin(t * 0.3) * 0.25);
    } else if (f.state === 'landing' || f.state === 'jumpsquat') {
      grip(0.18, -0.04, 0.36, PI - 0.7, 0.35);
    } else if (!f.grounded) {
      // Dragged up after him, over his back shoulder at the top, and up over his head on the way down;
      // hugged in as he goes over.
      const { along, tucked } = this.flight ?? { along: 1, tucked: 0 };
      const bat = through(SWING.keys, SWING.times, along);
      for (const k in bat) T[k] = bat[k] + (SWING.tuck[k] - bat[k]) * tucked;
      T.el += Math.sin(t * 0.3) * 0.08 * (1 - tucked);
    } else if (Math.abs(f.vx) > 0.5) {
      grip(0.06, 0.1 + Math.sin(t * 0.37) * 0.03, 0.36, PI - 0.3, 0.55); // over his shoulder
    } else if (f.juiceFrames > 0) {
      // Wrung in both fists low in front of him, shaking, his face over it.
      grip(0.36, -0.14 + Math.sin(at * 0.25) * 0.03, 0.34, 2.85 + Math.sin(at * 1.9) * 0.05, 0.4 + Math.sin(at * 2.3) * 0.05);
    } else if (f.crashFrames > 0) {
      grip(0.34, -0.2, 0.3, 0.25, -0.46); // the barrel resting on the floor
    }
  }

  /** After them in quick little steps, the bat still cocked, while he waits for his moment (his super). */
  creep(T, springs, fwd) {
    const [stride, stance] = [0.2 * Math.sign(fwd), 0.6];
    this.phase += (Math.abs(fwd) / this.unit) * (stance / (2 * Math.abs(stride)));
    [T.footNx, T.footNy, T.footNp] = gait(this.phase, stride, stance);
    [T.footFx, T.footFy, T.footFp] = gait(this.phase + 0.5, stride, stance);
    T.footNx -= 0.06;
    T.footFx += 0.06;
    T.hipX = 0;
    for (const k of ['footNx', 'footNy', 'footFx', 'footFy']) springs[k] = this.springs.feet;
  }

  targets(f, L, t, extra, rag, roll) {
    const out = super.targets(f, L, t, extra, rag, roll);
    const { target: T, springs } = out;
    const keyed = !!f.move && (!extra || extra.grip) && !rag && !!this.moves.tracks[f.moveId];
    if (!keyed) {
      for (const k of EXTRA) T[k] = 0;
      this.hold(T, f, L, t, rag, extra);
    } else if (f.charging) {
      // Quivering with it.
      T.el += Math.sin(t * 2.1) * 0.05;
      T.gy += Math.sin(t * 1.7) * 0.012;
      if (f.move.wait && f.grounded && Math.abs(f.vx) > 0.4) this.creep(T, springs, f.vx * f.facing);
    }
    if (f.carry || f.lugs) T.ik = T.two = 0;
    if (this.bob && !keyed) springs.az = springs.el = this.springs.loose; // (too heavy to keep up with him)
    for (const k of EXTRA) {
      T[k] ??= 0;
      springs[k] ??= this.springs.quick;
    }
    return out;
  }
}
