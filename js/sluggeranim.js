// How the Slugger's 3D model moves (anim3d.js's Animator; ?render=3d only): a ballplayer's easy
// stance with the bat on his shoulder, and where the bat points in every state that has no key poses
// of its own (those are in sluggermoves.js). Pure (no DOM, clock or randomness) and cosmetic.
import { Animator } from './anim3d.js';
import { SLUGGER_MOVES } from './sluggermoves.js';

const PI = Math.PI;
const DOWN = PI / 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** His legs, measured off the model (assets/slugger.glb). */
export const SLUGGER_BODY = { hipY: 0.8, thigh: 0.312, shin: 0.313, ankle: 0.182, z: 0.125, hips: 0.832 };
/** His shoulder joint (model units from the middle and from the soles) and arm length. */
const SHOULDER = { x: 0.31, y: 1.29 };
const ARM = 0.64;
/** The channels the Animator doesn't have. */
const EXTRA = ['bat', 'batOut', 'batYaw', 'two', 'needle', 'flex'];

/** Where the bat is: in his hand, or slung on his back while he needs both. */
export function carry(f) {
  const { state, move } = f;
  if (f.holding || state === 'ledge' || state === 'ledgeclimb' || state === 'roll') return 'back';
  if (!move) return 'hand';
  if (move.pose === 'throw') return move.turn && f.stateFrame >= move.release ? 'hand' : 'back'; // Batting Practice
  if (move.juice !== undefined || move.pose === 'grab' || move.pose === 'pummel' || move.pose === 'dash') return 'back';
  return 'hand';
}

export class SluggerAnimator extends Animator {
  constructor() {
    super({ body: SLUGGER_BODY, moves: SLUGGER_MOVES });
    this.turn = { idle: 0.66, busy: 0.42 };
    this.cheering = false;
  }

  step(f, L, t, ctx = {}) {
    this.cheering = ctx.cheer != null;
    super.step(f, L, t, ctx);
  }

  stand(T, f, t, kind, pose) {
    if (kind !== 'idle' && kind !== 'run') return super.stand(T, f, t, kind, pose);
    const at = t + f.slot * 23;
    const breath = Math.sin(at * 0.085);
    const shift = Math.sin(at * 0.033); // his weight going from foot to foot
    T.footNx = 0.2;
    T.footFx = -0.24;
    T.footFp = 0;
    T.hipY = Math.min(T.hipY, this.body.hips - 0.035) + breath * 0.012;
    T.hipX = shift * 0.05;
    T.sway = shift * 0.05;
    T.hipTwist = shift * -0.05;
    T.lean = 0.04 + breath * 0.02;
    T.twist = -0.1 + shift * 0.1;
    T.nod += breath * -0.025;
    T.outN = T.outF = 0.22;
    T.fist = 1.1;
    T.armF = DOWN - 0.25 - breath * 0.05;
    T.bendF = 0.6 + breath * 0.1;
    T.sx *= 1 + breath * 0.008;
  }

  /** Reach for a ledge corner from his own shoulders (the pose was worked out for the 2D rig's). */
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

  /** Where the bat (and the hand holding it) goes when no move says. */
  hold(T, f, t, rag, extra) {
    const at = t + f.slot * 23;
    const bob = Math.sin(at * 0.085);
    const free = !rag && !extra && !f.move;
    // Screen angles for the arm; the channels are in the leaning torso's frame.
    const arm = (a, bend) => {
      if (!free) return;
      T.armN = a - T.lean;
      T.bendN = bend;
    };
    T.batOut = 0.12;
    if (this.cheering) {
      T.bat = -DOWN - 0.2 + Math.sin(t * 0.2) * 0.35;
      T.two = 0;
    } else if (rag || f.state === 'hitstun' || f.state === 'grabbed' || f.state === 'helpless') {
      // Loose in his fist: it carries on from the forearm and waggles.
      T.bat = T.armN - T.bendN / 2 + T.lean + Math.sin(t * 0.4) * 0.3;
    } else if (f.move || extra || f.state === 'ledge' || f.state === 'ledgeclimb') {
      T.bat = -2.2;
    } else if (f.state === 'shield') {
      // Squared up to bunt: the bat across in front of him, both hands on it.
      arm(0.85, 1.5);
      T.bat = -0.45;
      T.two = 1;
    } else if (f.state === 'airdodge') {
      arm(1.0, 1.9);
      T.bat = -2.2;
    } else if (f.state === 'roll') {
      T.bat = -2.2;
    } else if (f.grounded) {
      const running = Math.abs(f.vx) > 0.5;
      // On his shoulder.
      arm(running ? 1.3 : 1.15 + bob * 0.04, running ? 1.8 : 2.1);
      T.bat = running ? -2.75 + Math.sin(t * 0.34) * 0.08 : -2.42 + bob * 0.045;
      if (free && !running && f.state !== 'jumpsquat' && f.state !== 'landing') {
        T.armF = DOWN - 0.25 - bob * 0.05 - T.lean;
        T.bendF = 0.6 + bob * 0.1;
      }
    } else if (f.vy > 3) {
      arm(-1.75, 0.35); // held up over his head
      T.bat = -1.95 + Math.sin(t * 0.3) * 0.15;
    } else {
      arm(0.95, 1.3); // low, clear of his face
      T.bat = -2.75;
    }
  }

  targets(f, L, t, extra, rag, roll) {
    const out = super.targets(f, L, t, extra, rag, roll);
    const { target: T, springs } = out;
    const keyed = !!f.move && !extra && !rag && !!this.moves.tracks[f.moveId];
    if (!keyed) {
      for (const k of EXTRA) T[k] = 0;
      this.hold(T, f, t, rag, extra);
    }
    if (extra?.hand && (f.state === 'ledge' || f.state === 'ledgeclimb')) this.hang(T, f, L, extra.hand);
    for (const k of EXTRA) {
      T[k] ??= 0;
      springs[k] ??= this.springs.quick;
    }
    return out;
  }
}
