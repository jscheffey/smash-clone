// What every fighter's moves, steps and falls sound like: data only, played by fightersound.js out of the
// recordings (bank.js). A page per fighter, found by the `voice` of their entry in config.js.
//
// A sound is the name of its recordings: the fighter's own ones first, then everybody's ('common/swing'
// asks for exactly that one). For a move:
//   swing  the air it cuts, once for every time it can hit, loudest as it does
//   lands  what it hits with (one, or several together), on top of the blow itself (impact.js)
//   cry    what he shouts with it: a key of CRIES (voices.js), or [cry, frame, chance]; as the blow lands
//          unless there is a frame
//   cues   [frame, sound, gain, pitch]: anything else, begun on that frame
//   floor  what is heard as he comes down in the middle of it
//   while  what goes on for as long as he rides
// `acted`: the same again for the moves that only their 3D models act out (a cap that goes off, a horse, gum):
// it goes over the others wherever those are what is seen.
// Frames are the ones written in config.js; a stage that plays them slower (retime.js) moves them along.
// What a page doesn't say about a move is as in MOVES.
import { playedFrame } from './retime.js';

const MOVES = {
  jab: { swing: 'swing', lands: 'punch', cry: 'light' },
  side: { swing: 'big', lands: 'wallop', cry: 'heavy' },
  up: { swing: 'big', lands: 'wallop', cry: 'heavy' },
  down: { swing: 'sweep', lands: 'wallop', cry: 'heavy' },
  nair: { swing: 'swing', lands: 'punch', cry: 'light' },
  fair: { swing: 'swing', lands: 'punch', cry: 'light' },
  bair: { swing: 'big', lands: 'wallop', cry: 'light' },
  uair: { swing: 'swing', lands: 'punch', cry: 'light' },
  dair: { swing: 'big', lands: 'wallop', cry: 'light' },
  nspecial: { lands: 'punch', cry: 'light' },
  nspecialFull: { lands: 'wallop', cry: 'heavy' },
  sspecial: { swing: 'big', lands: 'wallop', cry: 'heavy' },
  uspecial: { swing: 'swing', lands: 'punch', cry: 'heavy' },
  dspecial: { swing: 'sweep', lands: 'wallop', cry: 'heavy' },
  dspecialLand: { lands: 'wallop', cues: [[1, 'land', 1.3, 0.8], [1, 'floor', 0.9, 0.85]] },
  ledgeAttack: { swing: 'swing', lands: 'punch', cry: 'light' },
  grab: { swing: 'swing' },
  pummel: { lands: 'punch' },
  fthrow: { swing: 'sweep', cry: 'heave' },
  bthrow: { swing: 'sweep', cry: 'heave' },
  uthrow: { swing: 'sweep', cry: 'heave' },
  dthrow: { swing: 'sweep', cry: 'heave' },
  super: { lands: 'wallop', cry: 'super' },
  superLand: { lands: 'wallop' },
};

/**
 * One page each.
 *   stride  how far he runs from one footfall to the next (wu); step: how loud it is
 *   back    the sound of him being put back on the stage
 *   gone    what is heard from wherever he went: [seconds after the knockout, sound, gain]
 */
export const SOUNDBOOK = {
  // A stuntman: leather, a belt buckle, trainers, and somebody else's scenery.
  brawler: {
    stride: 88,
    step: 0.2,
    back: 'slate',
    gone: [[0.75, 'crash', 0.6]],
    moves: {
      down: { lands: 'punch' },
      fair: { swing: 'big', lands: ['wallop', 'body'], cues: [[5, 'body', 0.4]] },
      nspecial: { cues: [[12, 'ball', 0.8]] },
      sspecial: { cues: [[21, 'skid', 0.5]] },
      shoulderDash: { swing: 'big', lands: 'wallop', cry: 'heavy' },
      pummel: { lands: ['punch', 'body'] },
      super: { swing: 'big' },
    },
  },

  // A jug of juice, two metres of it, and all of it moving.
  kettle: {
    stride: 106,
    step: 0.34,
    back: 'pour',
    gone: [[0.5, 'drown', 0.8]],
    moves: {
      jab: { lands: ['wet', 'punch'] },
      side: { lands: ['wallop', 'wet'] },
      up: { lands: ['wallop', 'wet'] },
      down: { swing: 'big', lands: ['wallop', 'wet'] },
      nair: { swing: 'big', lands: ['wallop', 'wet'] },
      fair: { swing: 'big', lands: ['wallop', 'wet'] },
      bair: { lands: ['wallop', 'wet'] },
      uair: { swing: 'big', lands: ['wallop', 'wet'] },
      dair: { lands: ['wallop', 'wet'] },
      nspecial: { lands: 'wet', cry: 'heavy', cues: [[21, 'burst']] },
      nspecialFull: { lands: ['wet', 'wallop'], cues: [[13, 'gush']] },
      sspecial: { lands: ['wallop', 'body'], cues: [[10, 'rattle', 0.6]] },
      uspecial: { swing: null, lands: 'wet', cues: [[5, 'jet', 0.8]] },
      dspecial: { lands: ['wallop', 'wet'] },
      dspecialLand: { lands: ['wallop', 'wet'], cues: [[1, 'flop'], [1, 'floor', 0.8, 0.8]] },
      ledgeAttack: { swing: 'big', lands: ['punch', 'wet'] },
      pummel: { lands: 'body' },
      super: { lands: ['wallop', 'wet'], cry: ['super', 24] },
      superLand: { lands: ['wallop', 'wet'] },
    },
    acted: {
      uair: { swing: 'cap', cues: [[1, 'rattle', 0.5], [7, 'burst', 0.6]] },
    },
  },

  // A light tread, a squeak, and whatever grows on his head.
  pip: {
    stride: 78,
    step: 0.13,
    back: 'pop',
    gone: [[0.55, 'pop', 0.8]],
    moves: {
      jab: { lands: 'slap' },
      down: { swing: 'swing', lands: 'punch' },
      up: { swing: 'swing', lands: 'punch' },
      nair: { lands: 'slap' },
      uair: { lands: 'slap' },
      nspecial: { lands: 'acorn', cues: [[7, 'seed']] },
      sspecial: { swing: null, lands: 'slap', cry: 'light', cues: [[9, 'rang']] },
      uspecial: { swing: null, lands: 'slap', cry: 'light', cues: [[5, 'copter', 0.9]] },
      dspecial: { lands: 'punch', cry: 'light' },
      dspecialLand: { lands: 'punch', cues: [[1, 'acorn'], [1, 'land', 1.2]] },
      pummel: { lands: 'slap' },
    },
  },

  // Everything he does, he does with the bat.
  slugger: {
    stride: 94,
    step: 0.24,
    back: 'tap',
    gone: [[0.35, 'window', 0.7], [0.9, 'ooh', 0.55]],
    moves: {
      jab: { lands: 'crack' },
      side: { lands: 'crack' },
      up: { lands: 'crack' },
      down: { swing: 'big', lands: 'crack' },
      nair: { swing: 'big', lands: 'crack' },
      fair: { swing: 'big', lands: 'crack' },
      bair: { lands: 'crack' },
      uair: { lands: 'crack' },
      dair: { lands: 'crack' },
      nspecial: { swing: 'big', cry: 'heavy', cues: [[4, 'glove', 0.5], [20, 'crack']] },
      sspecial: { lands: 'crack' },
      uspecial: { swing: 'big', lands: 'crack', cues: [[3, 'pole', 0.9]] },
      dspecial: { swing: null, cry: null },
      ledgeAttack: { swing: 'big', lands: 'crack' },
      grab: { swing: 'swing', cues: [[8, 'glove', 0.5]] },
      pummel: { lands: 'tap' },
      fthrow: { swing: 'swing', cues: [[24, 'crack']] },
      bthrow: { swing: 'big', cues: [[32, 'crack']] },
      uthrow: { swing: 'big', cues: [[20, 'crack']] },
      dthrow: { swing: 'big', cues: [[24, 'crack']] },
      super: { swing: 'big', lands: 'crack', cues: [[5, 'tap', 0.9], [13, 'tap', 0.9]] },
    },
    acted: {
      bair: { cues: [[7, 'gum', 0.9]] },
    },
  },

  // In love with his own reflection, and it sounds like it.
  looks: {
    stride: 88,
    step: 0.18,
    back: 'shutter',
    gone: [[0.6, 'glass', 0.8]],
    moves: {
      jab: { lands: 'tap' },
      side: { lands: ['wallop', 'slap'] },
      up: { swing: 'swing', lands: 'slap', cues: [[3, 'hairspray', 0.7]] },
      down: { swing: 'swing', lands: 'slap', cues: [[4, 'skid', 0.4]] },
      nair: { lands: 'slap', cues: [[4, 'shutter', 0.5], [9, 'shutter', 0.4]] },
      fair: { lands: 'slap' },
      uair: { lands: 'slap', cues: [[2, 'hairspray', 0.5]] },
      nspecial: { lands: null, cues: [[13, 'flash', 0.9]] },
      sspecial: { swing: 'swing', lands: ['tap', 'slap'], cry: 'light', cues: [[7, 'stick']] },
      uspecial: { swing: null, lands: 'slap', cry: 'light', cues: [[4, 'buzz', 0.8]] },
      dspecial: { swing: null, lands: 'slap', cry: null },
      ledgeAttack: { lands: 'slap' },
      pummel: { lands: 'shutter' },
      fthrow: { swing: 'swing', cues: [[13, 'slap']] },
      uthrow: { swing: 'swing', cues: [[14, 'buzz', 0.5]] },
      dthrow: { swing: 'swing', cues: [[15, 'slap'], [19, 'slap', 0.8], [23, 'slap', 0.8]] },
    },
  },

  // Boots, medals, a sabre, a horse and artillery.
  napoleon: {
    stride: 66,
    step: 0.2,
    back: 'ruff',
    gone: [[0.7, 'sour', 0.75]],
    moves: {
      jab: { swing: 'common/swing', lands: 'glove' },
      side: { lands: 'cut', cues: [[1, 'draw', 0.5]] },
      up: { swing: null, lands: 'punch', cues: [[7, 'flag']] },
      down: { swing: null, cues: [[7, 'stomp']] },
      stamps: { swing: null, lands: 'punch', cry: 'roar', cues: [[6, 'stomp'], [13, 'stomp'], [21, 'stomp', 1.2, 0.9]] },
      nair: { swing: 'common/swing', lands: 'punch', cry: 'heavy' },
      fair: { lands: 'cut' },
      bair: { swing: 'common/sweep', lands: ['wallop', 'stomp'] },
      uair: { swing: 'common/swing', lands: 'punch', cues: [[4, 'hat', 0.6]] },
      headbutt: { swing: 'common/swing', lands: 'wallop', cry: 'light' },
      dair: { swing: 'common/sweep', lands: ['wallop', 'body'], cry: 'heavy', floor: 'stomp' },
      nspecial: { cues: [[7, 'wheel', 0.7]] },
      sspecial: { swing: null, cues: [[3, 'neigh', 0.8]], while: 'gallop' },
      uspecial: { swing: null, lands: 'wallop', cry: null, cues: [[1, 'fuse', 0.5]] },
      dspecial: { swing: null, cry: null, cues: [[3, 'frame']] },
      riposte: { swing: 'common/swing', lands: 'glove', cry: ['taunt', 12] },
      ledgeAttack: { lands: 'cut' },
      pummel: { lands: 'glove' },
      fthrow: { cues: [[24, 'stomp']] },
      uthrow: { swing: null, cues: [[2, 'fuse', 0.4], [22, 'cannon', 0.7, 1.15]] },
      dthrow: { swing: null, cues: [[20, 'stomp'], [27, 'stomp', 0.8]] },
      super: { cry: ['super', 8], cues: [[1, 'draw'], [2, 'roll']] },
    },
    acted: {
      bair: { cues: [[1, 'neigh', 0.6, 1.1], [24, 'hat', 0.5]] },
    },
  },

  // Leather soles, loose papers, chalk, and a good deal of electricity.
  professor: {
    stride: 84,
    step: 0.2,
    back: 'chalk',
    gone: [[0.7, 'lab', 0.75]],
    moves: {
      jab: { swing: null, lands: 'punch', cues: [[4, 'eraser']] },
      side: { lands: ['wallop', 'tock'], cues: [[12, 'tock', 0.7], [18, 'tock', 0.5, 0.9]] },
      up: { swing: null, lands: 'zap', cues: [[9, 'bulb']] },
      down: { swing: null, lands: 'zap', cues: [[7, 'zap']] },
      nair: { swing: null, cues: [[4, 'orbit', 0.8]] },
      fair: { swing: null, cues: [[5, 'bow', 0.8]] },
      uair: { swing: null, cues: [[4, 'papers']] },
      dair: { swing: 'big', cues: [[1, 'cable', 0.7]], floor: 'ding' },
      nspecial: { cues: [[12, 'warp', 0.5, 0.7]] },
      nspecialFull: { cues: [[10, 'shock', 0.8]] },
      sspecial: { swing: null, cry: 'light', cues: [[12, 'sour', 0.8]] },
      uspecial: { swing: null, cry: null },
      dspecial: { swing: null, cry: null },
      pummel: { lands: 'eraser' },
      fthrow: { swing: null, cues: [[14, 'warp', 0.7]] },
      bthrow: { cues: [[20, 'shock', 0.5]] },
      uthrow: { swing: null, cues: [[9, 'warp', 0.6, 0.8]] },
      dthrow: { swing: null, cues: [[22, 'book'], [27, 'book', 0.8], [31, 'book', 0.8]] },
      super: { cry: ['taunt', 5, 1] },
    },
    acted: {
      bair: { swing: 'zap', lands: ['wallop', 'zap'], cues: [[1, 'papers', 0.3, 1.5]] },
    },
  },
};

/** What `voice` sounds like doing the move `id`: its page over the ordinary one. `acted`: with their 3D models to be seen. */
export function pageOf(voice, id, acted = false) {
  const book = SOUNDBOOK[voice];
  const own = book?.moves[id];
  return own || MOVES[id] ? { ...MOVES[id], ...own, ...(acted && book?.acted?.[id]) } : null;
}

/** How many steps ahead of a blow its swing and its shout are begun, if the move leaves them that long. */
export const LEAD = 10;

/** The frames on which `move` hits, fires, lets go or whatever it is it does, on its own timing; at least three apart. */
export function beatsOf(move) {
  const { hitboxes = [], grabbox, spawn, deploy, warp, aim, counter, box } = move;
  const at = hitboxes.map((h) => h.frames[0]).sort((a, b) => a - b).filter((v, i, all) => i === 0 || v - all[i - 1] >= 3);
  if (at.length) return at;
  return [grabbox?.frames[0] ?? move.pummelAt ?? move.release ?? spawn?.[0].frame ?? deploy?.frame ?? warp?.frame ?? aim?.frame ?? counter?.frames[0] ?? box?.fire ?? 1];
}

const worked = new WeakMap(); // move → voice → its cues

/**
 * Everything to be heard in the course of `move`, in order: { at, moment, sound | cry, gain, pitch, chance }.
 * at: the frame to begin on; moment: the one it is to be at its loudest on (null: it just begins). While a move
 * waits (a charge, the Slugger's super) the blow is still to come, and so is the sound of it.
 */
export function cuesOf(voice, id, move, acted = false) {
  let mine = worked.get(move);
  if (!mine) worked.set(move, (mine = {}));
  const key = acted ? `${voice}, acted` : voice;
  if (mine[key]) return mine[key];
  const page = pageOf(voice, id, acted) ?? {};
  const beats = beatsOf(move);
  const waits = move.charge?.at ?? move.wait?.at ?? move.box?.at ?? -1;
  const begin = (moment) => Math.max(moment - LEAD, waits < moment ? waits + 0.01 : 0, 0);
  const out = [];
  if (page.swing) beats.forEach((moment, i) => out.push({ at: begin(moment), moment, sound: page.swing, gain: i ? 0.8 : 1, pitch: 1 + 0.05 * Math.min(i, 4) }));
  if (page.cry) {
    const [cry, frame, chance] = [page.cry].flat();
    const moment = frame === undefined ? beats[0] : playedFrame(move, frame);
    out.push({ at: begin(moment), moment, cry, chance });
  }
  for (const [frame, sound, gain = 1, pitch = 1] of page.cues ?? []) out.push({ at: playedFrame(move, frame), moment: null, sound, gain, pitch });
  mine[key] = out.sort((a, b) => a.at - b.at);
  return mine[key];
}
