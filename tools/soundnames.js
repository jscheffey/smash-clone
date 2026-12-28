// What the buttons of tools/sounds.html are called. A test (tests/sounds.test.js) sees to it that nothing the
// game can play is missing. Pure data.
import { NAMES } from '../js/demolition/practice.js';

/** The cries (CRIES, js/voices.js). */
export const CRY = {
  pick: 'When picked', jump: 'Jumping', light: 'With a quick hit', heavy: 'With a big hit', heave: 'Lifting, throwing', roar: 'Roar', super: 'With the super',
  hurt: 'Hit', pain: 'Hit hard', dazed: 'Dazed', fly: 'Sent flying', ko: 'Knocked out', taunt: 'Taunt', laugh: 'Laugh', brag: 'Winning',
};

const PLAIN = {
  jab: 'Jab', side: 'Side attack', up: 'Up attack', down: 'Down attack', nair: 'Air: neutral', fair: 'Air: ahead', bair: 'Air: behind', uair: 'Air: up', dair: 'Air: down',
  uspecial: 'Up special', dspecial: 'Down special', ledgeAttack: 'Off the ledge',
};
/** The two who are only in the Classic game, which has no list of moves to show (the others: practice.js). */
const CLASSIC = {
  pip: { nspecial: 'Seed Shot', sspecial: 'Leaf-a-rang', dspecial: 'Ground pound' },
  looks: { up: 'Jaw Check', nspecial: 'Ring Light', sspecial: 'Selfie Stick', uspecial: 'Clout Chase', dspecial: 'Mog' },
};
export const GRABS = { grab: 'Grab', pummel: 'Pummel', fthrow: 'Throw ahead', bthrow: 'Throw behind', uthrow: 'Throw up', dthrow: 'Throw down' };

/** What move `id` of `key` is called, without what the practice list adds in brackets. */
export const moveName = (key, id) => (NAMES[key]?.[id] ?? CLASSIC[key]?.[id] ?? PLAIN[id] ?? GRABS[id])?.replace(/ \(.*/, '');

const WHAT = {
  wall: 'A wall', deck: 'A floor', plank: 'A plank', glass: 'A window', loo: 'The toilet cabin', bowl: 'The toilet bowl', drum: 'A drum', beam: 'A beam', suitcase: 'A suitcase', carryon: 'A carry-on',
  vending: 'The vending machine',
};
const DOES = { crack: 'cracks', break: 'breaks', crumble: 'crumbles', propland: 'lands', propbat: 'is hit away', propshove: 'is pushed' };
const HAPPENS = {
  boom: 'An explosion', clang: 'Anvil', spring: 'Spring', itemwhack: 'An item is hit', seesaw: 'Seesaw', ballwarn: 'Wrecking ball: warning', ballswing: 'Wrecking ball: swing', ballrest: 'Wrecking ball: at rest',
  crashthrough: 'Somebody goes through a floor', lift: 'Something heavy is lifted', hurl: 'It is thrown', catch: 'It is caught', barrelland: 'A loose drum lands', fuse: 'A drum about to go up',
  ballhit: 'The big ball hits', ballland: 'The big ball lands', ballwhoosh: 'The big ball goes by', ballcall: 'The ball is called', bonk: 'Bonk', looarrive: 'The toilet arrives', looland: 'The toilet is set down',
  cablesnap: 'A cable snaps', loadland: 'A load lands', cranewarn: 'The crane groans', cranefall: 'The crane falls', jibhit: 'The crane hits something', cranecrash: 'The crane lands',
  enginewarn: 'Engine: starting', enginepull: 'Engine: pulling', enginedown: 'Engine: dying down', swallow: 'Engine: somebody goes in', spitout: 'Engine: and comes out', choke: 'Engine: chokes',
  buggywarn: 'Buggy: warning', buggygo: 'Buggy: off it goes', buggycrash: 'Buggy: crashes', buggyland: 'Buggy: lands', slideblow: 'Escape slide: blows up', slidebounce: 'Escape slide: a bounce', slideflat: 'Escape slide: goes flat',
  rollwarn: 'Jet: about to roll', rolloff: 'Jet: rolling', takeoff: 'Jet: takes off', liftoff: 'Jet: wheels up', scrape: 'Somebody meets the runway',
};

/** What an event of a stage or an item is called (js/foley.js: "type" or "type:kind"). */
export function eventName(key) {
  const [type, kind] = key.split(':');
  if (!DOES[type]) return HAPPENS[type];
  const what = kind ? WHAT[kind] : 'A block';
  return what && `${what} ${DOES[type]}`;
}
