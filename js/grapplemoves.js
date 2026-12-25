// How a grab looks in 3D: where the held body is and which way up, and where the holder's hands have
// hold of it, through every hold, pummel and throw. The holder's own key poses are in chudmoves.js,
// juicemoves.js, sluggermoves.js, napoleonmoves.js and professormoves.js; the path the held body's middle takes is the simulation's
// (`swing` in config.js), and this turns the body round it. grapple3d.js plays it. Pure data and
// lookups, cosmetic.
//
// `keys`: [k, channels], k from 0 (the throw starts) to 1 (it lets go):
//   tip      radians it is tipped: 0 upright, π/2 with its head toward (or over) the holder, −π/2 on its
//            back with its head away. Whole turns count, so a somersault goes round.
//   nx, ny   nudged away from the holder and up from where the simulation has it (wu, for a holder
//            of Chud's size)
//   orbit    radians round the holder's own axis (the giant swing), `reach` hold distances out
//   loose    0 it stands and struggles, 1 it hangs and flops from wherever it is held
// `hands`: [k, { N, F }]: what the near and far hand hold from k on, null for nothing. A place on the
//   torso is [up from hips (0) to neck (1), out of the chest (1) or the back (−1), toward the camera's
//   side (1) or the far side (−1)]; 'footR' and the like are joints.
// `firm`: which end is held firmly: the other end trails.
import { pathAt } from './curve.js';

const PI = Math.PI;
const TAU = PI * 2;
const CHANNELS = ['tip', 'nx', 'ny', 'orbit', 'loose'];

const COLLAR = { N: [0.72, 0.95, 0.5], F: [0.72, 0.95, -0.5] };
const WAIST = { N: [0.2, 0.2, 1], F: [0.2, 0.2, -1] };
const HUG = { N: [0.42, -0.75, 0.55], F: [0.3, -0.75, -0.55] };
const UNDER = { N: [0.9, -0.8, 0.45], F: [0.05, -0.8, -0.45] }; // flat on its back overhead, on both palms
const ANKLES = { N: 'footR', F: 'footL' };

export const GRAPPLES = {
  // Chud: both fists in their collar, and a wrestler's throws.
  brawler: {
    hold: { hands: COLLAR },
    pummel: { hands: COLLAR },
    // Onto the shoulders, belly down, and off again.
    fthrow: {
      firm: 'chest',
      keys: [[0, {}], [0.25, { tip: 0.25, nx: -4, loose: 0.6 }], [0.5, { tip: PI / 2, nx: 0, ny: 4, loose: 1 }], [0.7, { tip: PI / 2 + 0.15, ny: 2 }], [0.88, { tip: 1 }], [1, { tip: 0.3, ny: 0 }]],
      hands: [[0, COLLAR], [0.3, { N: [0.8, 0.9, 0.3], F: [0.0, 0.9, -0.3] }]],
    },
    // The suplex: up, over his head and down behind.
    bthrow: {
      firm: 'hips',
      keys: [[0, {}], [0.27, { tip: 0.1, nx: -5, loose: 0.6 }], [0.54, { tip: 1.5, loose: 1 }], [0.73, { tip: 2.7, nx: 0 }], [1, { tip: 4.1 }]],
      hands: [[0, COLLAR], [0.1, WAIST]],
    },
    uthrow: {
      firm: 'hips',
      keys: [[0, {}], [0.44, { tip: 0.12, nx: -3, loose: 0.5 }], [0.72, { tip: -0.5, loose: 1 }], [1, { tip: -1.1, nx: 0 }]],
      hands: [[0, COLLAR], [0.12, WAIST], [0.6, { N: [0.6, -0.9, 0.5], F: [0, -0.9, -0.5] }]],
    },
    // The body slam: up across his chest, over, and flat on their back.
    dthrow: {
      firm: 'chest',
      keys: [[0, {}], [0.36, { tip: -1.0, loose: 1 }], [0.64, { tip: -1.75, ny: 4 }], [1, { tip: -PI / 2 - 0.06, ny: -30 }]],
      hands: [[0, COLLAR], [0.15, UNDER], [0.75, { N: [0.8, 0.9, 0.3], F: [0.1, 0.9, -0.3] }]],
    },
  },
  // Juice Boy: a bear hug off the floor, then he does what he likes with them.
  kettle: {
    hold: { hands: HUG, loose: 1, nx: -6, firm: 'chest' },
    pummel: { hands: HUG, loose: 1, nx: -6, firm: 'chest' },
    // Pressed overhead, thrown head first.
    fthrow: {
      firm: 'chest',
      keys: [[0, { nx: -6, loose: 1 }], [0.25, { tip: -0.25 }], [0.57, { tip: -PI / 2, nx: 0 }], [0.75, { tip: -PI / 2 - 0.12 }], [1, { tip: -PI / 2 + 0.1 }]],
      hands: [[0, HUG], [0.2, UNDER]],
    },
    // The giant swing.
    bthrow: {
      firm: 'feet',
      keys: [[0, { nx: -6, loose: 1 }], [0.2, { tip: -PI / 2, nx: 4, ny: 4 }], [0.3, { orbit: 0, nx: 0 }],
        [0.4, { orbit: PI / 4 }], [0.4875, { orbit: PI / 2 }], [0.5625, { orbit: 0.75 * PI }], [0.625, { orbit: PI }], [0.6875, { orbit: 1.25 * PI }],
        [0.7425, { orbit: 1.5 * PI }], [0.7925, { orbit: 1.75 * PI }], [0.84, { orbit: TAU }], [0.8825, { orbit: 2.25 * PI }], [0.925, { orbit: 2.5 * PI }],
        [0.9625, { orbit: 2.75 * PI }], [1, { orbit: 3 * PI, ny: 0 }]],
      hands: [[0, HUG], [0.1, ANKLES]],
      reach: 1.4,
    },
    // Popped off the belly.
    uthrow: {
      firm: 'hips',
      keys: [[0, { nx: -6, loose: 1 }], [0.42, { tip: 0.15 }], [0.67, { tip: -0.15 }], [1, { tip: -0.7, nx: 0 }]],
      hands: [[0, HUG], [0.2, WAIST]],
    },
    dthrow: {
      firm: 'chest',
      keys: [[0, { nx: -6, loose: 1 }], [0.21, { tip: -0.3 }], [0.46, { tip: -PI / 2, nx: 0 }], [0.64, { tip: -PI / 2 - 0.2 }], [1, { tip: -PI / 2 - 0.04, ny: -22 }]],
      hands: [[0, HUG], [0.16, UNDER], [0.72, { N: [0.85, 0.9, 0.3], F: [0.1, 0.9, -0.3] }]],
    },
  },
  // The Slugger: one fist in their collar, the bat in the other.
  slugger: {
    hold: { hands: { N: null, F: [0.78, 0.95, 0] } },
    pummel: { hands: { N: null, F: [0.78, 0.95, 0] } },
    // Shoved off balance, arms wheeling, and hit.
    fthrow: {
      firm: 'chest',
      keys: [[0, {}], [0.2, { tip: 0.2, nx: -3, loose: 0.3 }], [0.5, { tip: -0.45, nx: 0, loose: 1 }], [1, { tip: -0.95 }]],
      hands: [[0, { N: null, F: [0.78, 0.95, 0] }], [0.46, { N: null, F: null }]],
    },
    // Tossed up over his shoulder, somersaulting.
    bthrow: {
      firm: 'hips',
      keys: [[0, {}], [0.19, { tip: 0.1, loose: 0.5 }], [0.41, { tip: 1.5, loose: 1 }], [0.63, { tip: 3.4 }], [1, { tip: 5.6 }]],
      hands: [[0, { N: null, F: [0.78, 0.95, 0] }], [0.46, { N: null, F: null }]],
    },
    uthrow: {
      firm: 'chest',
      keys: [[0, {}], [0.3, { tip: 0.1, loose: 0.4 }], [0.65, { tip: -1.0, loose: 1 }], [1, { tip: -1.45 }]],
      hands: [[0, { N: null, F: [0.78, 0.95, 0] }], [0.52, { N: null, F: null }]],
    },
    // Put on the floor.
    dthrow: {
      firm: 'chest',
      keys: [[0, {}], [0.25, { tip: 0.2, loose: 0.6 }], [0.54, { tip: -PI / 2, ny: -36, loose: 1 }], [1, { tip: -PI / 2 }]],
      hands: [[0, { N: null, F: [0.78, 0.95, 0] }], [0.54, { N: null, F: null }]],
    },
  },
  // Napoleon: one fist in their collar and the other in his waistcoat, until he throws.
  napoleon: {
    hold: { hands: { N: null, F: [0.6, 0.95, 0] } },
    pummel: { hands: { N: null, F: [0.6, 0.95, 0] } },
    // Shown the way out, and booted along it.
    fthrow: {
      firm: 'chest',
      keys: [[0, {}], [0.45, { tip: 0.12, nx: 0 }], [0.85, { tip: 0.3, loose: 0.8 }], [1, { tip: -0.5, nx: 3, loose: 1 }]],
      hands: [[0, { N: null, F: [0.6, 0.95, 0] }], [0.86, { N: null, F: null }]],
    },
    // Up over his head and down on the other side of him.
    bthrow: {
      firm: 'hips',
      keys: [[0, {}], [0.36, { tip: 0.2, nx: -3, ny: -4, loose: 0.6 }], [0.68, { tip: PI / 2, ny: -20, loose: 1 }], [1, { tip: 3.6, nx: 0, ny: 0 }]],
      hands: [[0, COLLAR], [0.15, WAIST]],
    },
    // Hoisted, stuffed down the barrel feet first, and fired.
    uthrow: {
      firm: 'chest', // so the legs hang straight, into the barrel
      keys: [[0, {}], [0.36, { loose: 1 }], [0.62, { loose: 0 }], [0.84, {}], [0.92, { loose: 1 }], [1, {}]], // no kicking in there
      hands: [[0, COLLAR], [0.12, WAIST], [0.8, { N: null, F: null }]],
    },
    // Laid on the floor.
    dthrow: {
      firm: 'chest',
      keys: [[0, {}], [0.3, { tip: -0.4, loose: 1 }], [0.6, { tip: -PI / 2, ny: -36 }], [1, { tip: -PI / 2 - 0.04, ny: -42 }]],
      hands: [[0, COLLAR], [0.6, { N: [0.75, 0.9, 0.4], F: [0.15, 0.9, -0.4] }]],
    },
  },
  professor: {
    // An absent-minded hug.
    hold: { hands: HUG },
    pummel: { hands: { N: null, F: [0.42, -0.75, -0.4] } }, // the near hand has the chalk
    // Steered to the door.
    fthrow: {
      firm: 'chest',
      keys: [[0, {}], [0.45, { tip: 0.1, nx: -3, loose: 0.4 }], [1, { tip: 1.1, nx: 2, loose: 1 }]],
      hands: [[0, HUG], [0.4, COLLAR]],
    },
    // Swung round by the lapels.
    bthrow: {
      firm: 'chest',
      keys: [[0, {}], [0.3, { tip: -0.25, loose: 0.8 }], [0.62, { tip: -0.9, ny: 5, loose: 1 }], [1, { tip: -1.2 }]],
      hands: [[0, COLLAR]],
    },
    // Up on both palms, and it turns out they weigh nothing.
    uthrow: {
      firm: 'hips',
      keys: [[0, {}], [0.45, { loose: 0.6 }], [0.75, { tip: -0.8, loose: 1 }], [1, { tip: -1.4 }]],
      hands: [[0, HUG], [0.2, WAIST], [0.6, UNDER]],
    },
    // Laid out flat, ready for the reading.
    dthrow: {
      firm: 'chest',
      keys: [[0, {}], [0.3, { tip: -0.4, ny: 4, loose: 1 }], [0.55, { tip: -PI / 2, ny: -36 }], [1, { tip: -PI / 2 - 0.04, ny: -42 }]],
      hands: [[0, COLLAR], [0.6, { N: null, F: null }]],
    },
  },
};

const tables = new WeakMap();

/** A throw's keys as rows for pathAt, each carrying on whatever it doesn't set. */
function rows(keys) {
  let out = tables.get(keys);
  if (out) return out;
  let now = { tip: 0, nx: 0, ny: 0, orbit: 0, loose: 0 };
  out = keys.map(([k, c]) => {
    now = { ...now, ...c };
    return [k, ...CHANNELS.map((name) => now[name])];
  });
  tables.set(keys, out);
  return out;
}

/**
 * How `holder` (its art key `art`) has hold of somebody this frame: { tip, nx, ny, orbit, loose, firm,
 * reach, hands: { N, F } }, or null for a fighter with no grapple of its own.
 */
export function grappleAt(art, holder) {
  const set = GRAPPLES[art];
  if (!set) return null;
  const move = holder.state === 'attack' ? holder.move : null;
  const g = (move && set[holder.moveId]) || set.hold;
  const base = { tip: 0, nx: 0, ny: 0, orbit: 0, loose: 0, firm: 'chest', reach: 1 };
  if (!g.keys) return { ...base, ...g };
  const k = Math.min(1, holder.stateFrame / move.release);
  const values = pathAt(rows(g.keys), k);
  const out = { ...base, firm: g.firm, reach: g.reach ?? 1, hands: g.hands[0][1] };
  CHANNELS.forEach((name, i) => (out[name] = values[i]));
  for (const [from, hands] of g.hands) if (k >= from) out.hands = hands;
  return out;
}
