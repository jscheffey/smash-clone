// What everything that isn't a fighter sounds like: things that break, fall, swing, roll and take off, out of
// the recordings (bank.js). Data and one small player; the synthesised sounds for the same events (sound.js,
// demolition/audio.js, airport/audio.js) stand in until the recordings are here, and lend them their deepest
// part after that (Sound.deep). Cosmetic only.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Pages: an event's type, or `type:kind`, → [[sound, gain, how], …], all of them together. how: delay, pitch,
 * room, cut, long, swell, glide as Sound.sample takes them.
 */
// Everywhere: the Classic stages' hazards and the items.
export const FOLEY = {
  boom: [['common/bomb', 1.2, { room: 0.2 }]],
  clang: [['common/anvil', 1]],
  spring: [['common/boing', 0.9]],
  itemwhack: [['common/clank', 0.5]],
  seesaw: [['common/floor', 0.7]],
  ballwarn: [['stage/airhorn', 0.45, { room: 0.3 }]],
  ballswing: [['common/gust', 0.8, { pitch: 0.6 }], ['stage/chain', 0.35, { pitch: 0.8 }]],
  ballrest: [['stage/chain', 0.4]],
};

const FALLS = [['stage/concrete', 0.9], ['stage/rubble', 0.7, { delay: 0.08 }]];

// Both breakable stages: walls and floors, and what is thrown about there.
export const RUIN = {
  'break:wall': [['stage/concrete', 1.1], ['stage/rubble', 0.9, { delay: 0.05 }]],
  'break:deck': [['stage/concrete', 1.1, { pitch: 0.82 }], ['stage/rubble', 1, { delay: 0.08, pitch: 0.9 }], ['stage/groan', 0.35, { delay: 0.1 }]],
  'break:plank': [['stage/wood', 1]],
  'crack:wall': [['stage/brick', 0.35, { pitch: 1.1 }]],
  'crack:deck': [['stage/brick', 0.4, { pitch: 0.9 }]],
  'crack:plank': [['stage/wood', 0.3, { pitch: 1.3 }]],
  crashthrough: [...FALLS, ['stage/wood', 0.6]],
  boom: [['stage/blast', 1.2, { room: 0.3 }], ['stage/rubble', 0.6, { delay: 0.45 }]],
  // Things picked up, thrown, hit with and let fall, by what they are made of.
  'propbat:beam': [['stage/steel', 0.8, { pitch: 1.25 }]],
  'propbat:drum': [['stage/drum', 0.9]],
  'propbat:suitcase': [['stage/plastic', 0.8]],
  'propbat:carryon': [['stage/plastic', 0.8, { pitch: 1.15 }]],
  'propbat:vending': [['stage/crash', 0.8]],
  propbat: [['stage/brick', 1]],
  'propshove:beam': [['stage/scrape', 0.6]],
  'propshove:drum': [['stage/drum', 0.5, { pitch: 0.9 }]],
  propshove: [['stage/scrape', 0.4, { pitch: 0.8 }]],
  'propland:beam': [['stage/clang', 0.8]],
  'propland:drum': [['stage/drum', 0.9]],
  'propland:bowl': [['stage/brick', 0.7, { pitch: 1.3 }]],
  'propland:suitcase': [['common/floor', 0.7, { pitch: 1.1 }], ['stage/plastic', 0.4]],
  'propland:carryon': [['common/floor', 0.6, { pitch: 1.25 }], ['stage/plastic', 0.4, { pitch: 1.2 }]],
  'propland:vending': [['stage/crash', 1, { pitch: 0.85 }]],
  propland: [['stage/brick', 1], ['common/floor', 0.4]],
  'crumble:bowl': [['stage/glass', 0.7, { pitch: 1.2 }], ['stage/brick', 0.8, { pitch: 1.2 }]],
  'crumble:suitcase': [['stage/plastic', 1], ['stage/wood', 0.4]],
  'crumble:carryon': [['stage/plastic', 1, { pitch: 1.15 }]],
  'crumble:vending': [['stage/crash', 1], ['stage/glass', 0.8, { delay: 0.06 }]],
  crumble: [['stage/concrete', 0.8], ['stage/rubble', 0.5, { delay: 0.05, pitch: 1.15 }]],
  lift: [['stage/scrape', 0.35, { pitch: 0.9 }]],
  hurl: [['common/gust', 0.7, { pitch: 0.8 }]],
  catch: [['common/clutch', 0.6]],
  barrelland: [['stage/drum', 0.9]],
  fuse: [['napoleon/fuse', 1.6]],
};

// The Demolition Site.
export const SITE = {
  ...RUIN,
  'break:loo': [['stage/plastic', 1.1], ['stage/crash', 0.5], ['site/flush', 0.8, { delay: 0.2 }]],
  'crack:loo': [['stage/plastic', 0.5]],
  ballhit: [['stage/steel', 1, { pitch: 0.8 }], ['stage/concrete', 0.7], ['stage/chain', 0.5, { delay: 0.05 }]],
  ballland: [['stage/concrete', 1, { pitch: 0.75 }], ['stage/steel', 0.6, { pitch: 0.7 }]],
  ballwhoosh: [['common/gust', 0.9, { pitch: 0.55 }], ['stage/chain', 0.3, { pitch: 0.8, delay: 0.1 }]],
  ballcall: [['site/motor', 0.9], ['common/clank', 0.4]],
  bonk: [['common/clank', 0.7, { pitch: 0.8 }]],
  looarrive: [['stage/beep', 0.8], ['site/crane', 0.5]],
  looland: [['stage/plastic', 0.9, { pitch: 0.75 }], ['common/floor', 0.6]],
  cablesnap: [['stage/snap', 1.1]],
  loadland: [['stage/clang', 1.2, { pitch: 0.8 }], ['stage/concrete', 0.9, { pitch: 0.7 }]],
  // The finale.
  cranewarn: [['stage/groan', 1.1, { room: 0.3 }], ['stage/groan', 1, { delay: 1.05, pitch: 0.8, room: 0.3 }], ['stage/airhorn', 0.4, { room: 0.3 }]],
  cranefall: [['stage/snap', 1.2, { pitch: 0.7 }], ['stage/groan', 1.2, { delay: 0.1, pitch: 0.7 }], ['common/gust', 1, { delay: 0.3, pitch: 0.45 }]],
  jibhit: [['stage/steel', 1], ['stage/crash', 0.7]],
  cranecrash: [['stage/clang', 1.3, { pitch: 0.7, room: 0.3 }], ['stage/crash', 1.2, { pitch: 0.75 }], ['stage/blast', 0.7, { pitch: 0.8 }], ['stage/rubble', 1, { delay: 0.3, pitch: 0.8 }], ['stage/crash', 0.7, { delay: 0.7 }]],
};

// The Airport's alone (it has RUIN as well).
export const GATE = {
  'break:glass': [['stage/glass', 1.1]],
  'crack:glass': [['gate/tink', 0.8]],
  // The engine: one recording of it running, bent up and down.
  enginewarn: [['gate/jet', 0.55, { long: 2.3, swell: 2, pitch: 0.4, glide: 2.4, vary: 0 }]],
  enginepull: [['gate/jet', 1.1, { long: 3.6, swell: 0.25, glide: 1.06, vary: 0 }], ['common/gust', 0.8, { pitch: 0.5 }]],
  enginedown: [['gate/jet', 0.6, { long: 1.7, glide: 0.35, vary: 0 }]],
  swallow: [['stage/tin', 0.9], ['stage/crash', 0.7, { delay: 0.12, pitch: 1.2 }], ['stage/tin', 0.7, { delay: 0.3, pitch: 1.2 }]],
  spitout: [['common/bomb', 0.7, { pitch: 1.2 }], ['common/gust', 1]],
  choke: [['stage/crash', 1], ['common/bomb', 0.7, { delay: 0.16, pitch: 1.3 }], ['common/bomb', 0.8, { delay: 0.38, pitch: 1.1 }]],
  buggywarn: [['stage/beep', 0.9]],
  buggygo: [['gate/horn', 0.9], ['gate/squeal', 0.8, { delay: 0.05 }]],
  buggycrash: [['stage/crash', 1.2], ['stage/glass', 0.6, { delay: 0.05 }]],
  buggyland: [['stage/crash', 1, { pitch: 0.8 }], ['stage/plastic', 0.7]],
  slideblow: [['gate/gas', 1.1], ['common/boom', 0.35, { pitch: 1.3 }]],
  slidebounce: [['gate/tyre', 1.1]],
  slideflat: [['gate/flat', 1]],
  rollwarn: [['gate/jet', 0.5, { long: 2.9, swell: 2.4, pitch: 0.35, glide: 2, vary: 0, delay: 0.4 }]],
  rolloff: [['gate/jet', 0.45, { long: 6, pitch: 0.7, glide: 1.25, vary: 0 }], ['stage/groan', 0.6]],
  takeoff: [['gate/takeoff', 1.2], ['gate/jet', 0.5, { long: 6.5, swell: 3, pitch: 0.88, glide: 1.25, vary: 0 }]],
  liftoff: [['common/clank', 0.6, { delay: 1.2, pitch: 0.6 }]],
  scrape: [['stage/scrape', 1], ['common/scuff', 0.8]],
};

// How hard is as hard as it gets, for those that say (wu a step).
const HARD = { ballhit: 11, ballland: 14, barrelland: 10, propland: 13, propbat: 12, propshove: 9, buggyland: 14, slidebounce: 16 };
const LOUD = 0.6; // against the fighters' own (fightersound.js)

/** Play what `page` has for `e`; false when it has nothing, or it isn't here (yet). */
export function foley(sound, page, e) {
  const list = page[`${e.type}:${e.kind}`] ?? page[e.type];
  if (!list || !sound.ready) return false;
  const hard = HARD[e.type] ? 0.3 + 0.7 * clamp((e.strength ?? HARD[e.type] * 0.6) / HARD[e.type], 0, 1) : 1;
  let heard = false;
  for (const [name, gain = 1, how] of list) {
    const [file, kind] = name.split('/');
    if (sound.sample(file, kind, { x: e.x, room: 0.14, ...how, gain: gain * hard * LOUD })) heard = true;
  }
  return heard;
}
