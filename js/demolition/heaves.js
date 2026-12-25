// How a fighter lifts, carries and throws a prop on the Demolition Site (props.js): key poses for its
// moves, in the form of chudmoves.js, and the way he staggers about with something heavy over his
// head. The same for all of them, fitted to each one's legs; the hands are put on the thing itself
// (lumps.js says where). Pure data and cosmetic.
const PI = Math.PI;
const D = PI / 2;
const U = -PI / 2;
/** Turned to the camera under it, or the near arm goes up across his face. */
const FRONT = 0.22;

/** The other foot forward: some of them stand with the far one leading. */
const swapFeet = (c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k.replace(/^foot([NF])/, (_, s) => `foot${s === 'N' ? 'F' : 'N'}`), v]));

/** Channels that put a hand somewhere of the fighter's own. */
const OWN = ['ik', 'two', 'hk', 'hip', 'tuck'];

/** `guard`: the pose he comes out of it in; `h`: the height of his hips standing. */
export function heaveTracks(guard, h, farLeads = false) {
  // The Slugger's bat is on his back meanwhile (sluggeranim.js); hands come out of waistcoats and off hips.
  const own = Object.fromEntries(OWN.filter((k) => k in guard).map((k) => [k, 0]));
  const both = (arm, bend, out = 0.3) => ({ armN: arm, armF: arm, bendN: bend, bendF: bend, outN: out, outF: out, growN: 1, growF: 1, fist: 0.35 });
  const over = { ...both(U, 0.35, 0.35), hipY: h * 0.92, lean: -0.1, twist: 0, hipTwist: 0, hipX: -0.02, nod: 0.05, footNx: 0.24, footNy: 0, footNp: 0, footFx: -0.26, footFy: 0, footFp: 0, yaw: FRONT, ...own };
  const side = guard.yaw;
  const done = { ...(farLeads ? swapFeet(guard) : guard), ...own };
  const tracks = {
    // Down over it with a bent back, a dead moment while it won't come, then up onto the knees, the
    // chest, and a jerk to get it overhead.
    lift: [
      ['w', 0, { ...own, yaw: side }],
      ['w', 0.45, { ...both(D - 0.35, 0.3), hipY: h * 0.62, lean: 0.95, hipX: -0.16, twist: 0, nod: -0.25, footNx: 0.34, footFx: -0.3 }],
      ['w', 1, { hipY: h * 0.58, lean: 0.88, hipX: -0.2, nod: -0.5 }],
      ['r', 0.3, { ...both(0.5, 1.2), hipY: h * 0.76, lean: 0.15, hipX: -0.12, nod: -0.1 }],
      ['r', 0.42, { hipY: h * 0.68, lean: 0.05, hipX: -0.08, yaw: side }],
      ['r', 0.75, { ...both(U, 0.1), hipY: h * 1.02, lean: -0.22, hipX: 0.02, footFp: -0.5, nod: -0.3, yaw: FRONT }],
      ['r', 1, over],
    ],
    setdown: [
      ['w', 0, over],
      ['w', 0.55, { ...both(0.35, 1.1), yaw: side, hipY: h * 0.78, lean: 0.25, hipX: -0.1 }],
      ['w', 1, { ...both(D - 0.4, 0.25), hipY: h * 0.6, lean: 0.95, hipX: -0.16, nod: -0.3 }],
      ['r', 0.4, { hipY: h * 0.7, lean: 0.6, nod: -0.1 }],
      ['r', 1, done],
    ],
    // Rocks right back under it, then the whole body goes after it and nearly over.
    hurl: [
      ['w', 0, over],
      ['w', 0.62, { ...both(U - 0.4, 0.6), yaw: side, hipY: h * 0.82, lean: -0.55, hipX: -0.16, nod: 0.35, footNx: 0.3, footNy: 0.1, footNp: 0.4, footFx: -0.34 }],
      ['w', 1, { ...both(-0.15, 0.05), hipY: h * 0.86, lean: 0.5, hipX: 0.24, nod: -0.2, footNx: 0.56, footNy: 0, footNp: 0, footFx: -0.4, footFp: -0.8 }],
      ['a', 1, { ...both(0.25, 0.05), lean: 0.8, hipX: 0.32, hipY: h * 0.8 }],
      ['r', 0.3, { ...both(0.95, 0.3), lean: 0.95, hipX: 0.34, footFx: -0.2, footFy: 0.16, footFp: -1 }],
      ['r', 0.6, { ...both(0.9, 0.9), lean: 0.5, hipX: 0.24, hipY: h * 0.84, footFx: 0.1, footFy: 0, footFp: 0, footNx: 0.44 }],
      ['r', 1, done],
    ],
    // Dips under it and drives it straight up off his toes, then stands looking after it.
    hurlUp: [
      ['w', 0, over],
      ['w', 0.62, { ...both(U, 1.3), hipY: h * 0.62, lean: 0.12, nod: -0.1, footNx: 0.32, footFx: -0.32 }],
      ['w', 1, { ...both(U, 0.03), hipY: h * 1.06, lean: -0.16, nod: -0.5, footNp: -0.7, footFp: -0.7 }],
      ['a', 1, { nod: -0.6, lean: -0.22 }],
      ['r', 0.35, { ...both(U + 0.5, 0.5), hipY: h * 0.94, footNp: 0, footFp: 0, nod: -0.6 }],
      ['r', 0.65, { ...both(0.6, 1), nod: -0.45, lean: -0.05 }],
      ['r', 1, done],
    ],
    // Right up and over: he folds in two behind it.
    hurlDown: [
      ['w', 0, over],
      ['w', 0.6, { ...both(U - 0.25, 0.1), yaw: side, hipY: h * 1.04, lean: -0.38, hipX: -0.06, nod: 0.1, footNp: -0.6, footFp: -0.6 }],
      ['w', 1, { ...both(0.35, 0.05), hipY: h * 0.74, lean: 0.95, hipX: -0.04, nod: -0.2, footNx: 0.4, footFx: -0.36, footNp: 0, footFp: 0 }],
      ['a', 1, { ...both(0.95, 0.1), hipY: h * 0.6, lean: 1.2, hipX: -0.1 }],
      ['r', 0.45, { ...both(1.1, 0.5), nod: -0.35 }],
      ['r', 1, done],
    ],
  };
  if (farLeads) for (const id in tracks) tracks[id] = tracks[id].map(([phase, at, c]) => [phase, at, swapFeet(c)]);
  return tracks;
}

/** Give a FighterModel's Animator the moves above and a way to carry. */
export function teachHeaving(anim) {
  const { tracks, guard } = anim.moves;
  const h = anim.body.hips;
  anim.moves = { ...anim.moves, tracks: { ...tracks, ...heaveTracks(guard, h, anim.farLeads) } };
  /** Under it: elbows locked, leaning back, and the legs always a moment behind the load. */
  anim.carrying = (T, f, t, { strain }) => {
    const sway = Math.max(-0.4, Math.min(0.4, anim.accel * 0.12));
    const at = t + f.slot * 31;
    const rock = Math.sin(at * 0.13) * 0.6 + Math.sin(at * 0.31) * 0.4;
    const moving = Math.min(1, Math.abs(f.vx) / f.p.runSpeed);
    Object.assign(T, { armN: U, armF: U, bendN: 0.3, bendF: 0.3, outN: 0.35, outF: 0.35, growN: 1, growF: 1, fist: 0.35 });
    for (const k of OWN) if (k in guard) T[k] = 0;
    T.lean = -0.12 + 0.2 * moving + rock * 0.07 * strain - sway * 0.5;
    T.twist *= 0.3;
    T.yaw = FRONT + 0.25 * moving;
    T.hipX += rock * 0.045 * strain + sway * 0.12;
    T.sway += Math.sin(at * 0.17) * 0.09 * strain;
    T.hipY -= 0.05 + 0.03 * strain - 0.012 * Math.sin(at * 0.9) * strain;
    T.nod = -0.05 + rock * 0.05;
    if (!moving && f.grounded) {
      const [front, back] = anim.farLeads ? ['footFx', 'footNx'] : ['footNx', 'footFx'];
      T[front] = 0.27 + Math.max(0, rock) * 0.05;
      T[back] = -0.28 + Math.min(0, rock) * 0.05;
    }
    T.armN -= T.lean;
    T.armF -= T.lean;
  };
}
