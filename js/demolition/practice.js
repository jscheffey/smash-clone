// Practice on the Demolition Site: one fighter, a dummy that never hits back, nothing of the site's own
// going on, and everything broken put back after a while. This is the part without a page: the list
// of a fighter's moves, which of them have been tried, and the tidying up. It changes the game from
// outside its step (`tend`), so it is for matches at one screen only.
import { QUIET, siteGame } from './match.js';
import { CARRY, createProp } from './props.js';
import { SITE, pieceRects } from './site.js';


export { QUIET };

export const MEND = 480; // frames after the last damage to a piece before it is whole again
const RESTOCK = 240; // frames before a block that has gone is replaced
const REST = 40; // frames the dummy has been left alone before its damage is put back
const FAR = 90; // frames it may stay down on the foundation before it is stood back up top

/** What the dummy's damage does between hits: builds up, or goes back to this. */
export const DAMAGE = [null, 0, 60, 120];

/** Practice for `character` (a key of CHARACTERS). The dummy is always Chud, so hits can be compared. */
export function practiceGame({ character, pace, seed = 1 }) {
  const game = siteGame({
    lineup: [{ kind: 'player', character }, { kind: 'dummy', character: 'brawler' }],
    seed,
    pace,
    times: QUIET,
    stocks: null,
    countdownFrames: 0,
    squeezeStart: null,
  });
  game.fighters.forEach((f, i) => f.placeOnGround(i ? 60 : -110, game.stage.byId.deck0));
  return game;
}

// What to press, in words the page turns into keys or button names.
const PRESS = {
  jab: ['attack'], side: ['side', 'attack'], up: ['up', 'attack'], down: ['down', 'attack'],
  nair: ['attack'], fair: ['ahead', 'attack'], bair: ['behind', 'attack'], uair: ['up', 'attack'], dair: ['down', 'attack'],
  nspecial: ['special'], nspecialFull: ['special'], sspecial: ['side', 'special'], shoulderDash: ['side', 'special'], uspecial: ['up', 'special'], dspecial: ['down', 'special'],
  grab: ['shield', 'attack'], pummel: ['attack'], fthrow: ['ahead'], bthrow: ['behind'], uthrow: ['up'], dthrow: ['down'],
  duck: ['down'], shield: ['shield'], roll: ['shield', 'side'], airdodge: ['shield'],
  lift: ['shield', 'attack'], hurl: ['attack'], ballcall: ['up', 'attack'],
  super: ['attack', 'special'],
};

// Title, a note, the moves, and whether they go two to a line (the list has to fit a laptop's window).
const GROUPS = [
  ['On the ground', 'hold attack to wind up', ['jab', 'side', 'up', 'down']],
  ['In the air', '', ['nair', 'fair', 'bair', 'uair', 'dair']],
  ['Specials', '', ['nspecial', 'nspecialFull', 'sspecial', 'shoulderDash', 'uspecial', 'dspecial']],
  ['Super', 'both at once; in a match, once a life', ['super']],
  ['Grab', 'then throw them', ['grab', 'pummel', 'fthrow', 'bthrow', 'uthrow', 'dthrow']],
  ['Guard', '', ['duck', 'shield', 'roll', 'airdodge'], true],
  ['Drums, blocks, limp people', 'beside one', ['lift', 'hurl'], true],
  ['The crane', 'stand under the yellow box, lamp green', ['ballcall']],
];

const COMMON = { duck: 'Duck', shield: 'Shield', roll: 'Roll', airdodge: 'Air dodge', lift: 'Lift it', hurl: 'Throw it', ballcall: 'Swing the ball' };

/** What each fighter's moves are called, by move id. One without a name here is not listed. */
export const NAMES = {
  brawler: {
    jab: 'Jab', side: 'Haymaker', up: 'Uppercut', down: 'Sweep',
    nair: 'Spin', fair: 'Hip Thrust', bair: 'Back Kick', uair: 'Flip Kick', dair: 'Stomp',
    nspecial: 'Bouncing Ball', sspecial: 'Tackle', shoulderDash: 'Shoulder Dash (in the air)', uspecial: 'Corkscrew', dspecial: 'Ground Pound', super: 'Sunday Punch',
    grab: 'Collar Grab', pummel: 'Headbutt', fthrow: 'Shoulder Throw', bthrow: 'Suplex', uthrow: 'Pop-up', dthrow: 'Body Slam',
  },
  kettle: {
    jab: 'Slap', side: 'Haymaker', up: 'Lid Whack', down: 'Sweep',
    nair: 'Belly Spin', fair: 'Big Boot', bair: 'Back Kick', uair: 'Blow His Top', dair: 'Anvil Stomp',
    nspecial: 'Juice Splash', nspecialFull: 'Gusher (when his jug is full)', sspecial: 'Belly Barge', uspecial: 'Juice Jet', dspecial: 'Belly Flop', super: 'Splashdown (steer; attack to drop)',
    grab: 'Bear Hug', pummel: 'Belly Bonk', fthrow: 'Press Throw', bthrow: 'Giant Swing', uthrow: 'Belly Pop', dthrow: 'Slam',
  },
  slugger: {
    jab: 'Triple Play', side: 'Home Run Swing', up: 'Moonshot', down: 'Earthshaker',
    nair: 'Batting Circle', fair: 'Chop Swing', bair: 'No-look Backhand', uair: 'Can of Corn', dair: 'Stake Driver',
    nspecial: 'Fungo', sspecial: 'Dizzy Bat', uspecial: 'Pole Vault', dspecial: 'The Juice', super: 'Called Shot (attack to swing)',
    grab: 'Bat Clinch', pummel: 'Knob Knock', fthrow: 'Line Drive', bthrow: 'Batting Practice', uthrow: 'Pop Fly', dthrow: 'Slide into Home',
  },
  napoleon: {
    jab: 'Glove Slap', side: 'Sabre Lunge', up: 'Raise the Standard', down: 'Foot Stamp',
    nair: 'Fit of Rage', fair: 'Sabre Cut', bair: 'Crossing the Alps', uair: 'Hat Butt', dair: 'Waterloo',
    nspecial: 'Field Cannon', sspecial: 'Cavalry Charge', uspecial: 'Human Cannonball', dspecial: 'The Portrait', super: 'Grand Battery',
    grab: 'Lapel Grab', pummel: 'Finger Jab', fthrow: 'Exile', bthrow: 'Retreat', uthrow: 'Loading Drill', dthrow: 'Coronation',
  },
  professor: {
    jab: 'Eraser Clap', side: 'Pendulum', up: 'Bright Idea', down: 'Static Shuffle',
    nair: 'Orbit', fair: 'Violin Bow', bair: 'Hair-raiser', uair: 'Loose Papers', dair: 'Falling Elevator',
    nspecial: 'Gravity Well', nspecialFull: 'Critical Mass (when his hair is charged)', sspecial: 'Sour Note', uspecial: 'Wormhole', dspecial: 'Slow Time', super: 'Thought Experiment (hold it)',
    grab: 'Absent-minded Hug', pummel: 'Chalk Tap', fthrow: 'Shortcut', bthrow: 'Equal and Opposite', uthrow: 'Zero Gravity', dthrow: 'Heavy Reading',
  },
};

/** Everything `key` (of NAMES) can do: [{ title, note, rows: [{ id, name, press }] }]. */
export function moveList(key) {
  const names = { ...NAMES[key], ...COMMON };
  return GROUPS.map(([title, note, ids, paired = false]) => ({ title, note, paired, rows: ids.filter((id) => names[id]).map((id) => ({ id, name: names[id], press: PRESS[id] })) }));
}

/** Moves that count as another: the way it is thrown, how it ends, Napoleon's without his hat. */
const AS = { superLand: 'super', hurlUp: 'hurl', hurlDown: 'hurl', dspecialLand: 'dspecial', stamps: 'down', headbutt: 'uair', riposte: 'dspecial' };

/** The row of the list that `f` is doing just now, or null. */
export function doing(f) {
  if (f.shielding) return 'shield';
  if (f.state === 'duck' || f.state === 'roll' || f.state === 'airdodge') return f.state;
  const id = f.move && f.moveId;
  if (!id) return null;
  return AS[id] ?? id;
}

/** Which moves have been tried, and which to try next. */
export class Tried {
  constructor(key) {
    this.ids = moveList(key).flatMap((g) => g.rows.map((r) => r.id));
    this.done = new Set();
    this.now = null;
  }

  /** After each step. True if anything to show changed. */
  see(f, events = []) {
    // Having the ball swung (controls.js) takes an attack like any other: it is what came of it that counts.
    const called = events.some((e) => e.type === 'ballcall' && e.id === f.id);
    const id = f.out ? null : called ? 'ballcall' : doing(f);
    const now = this.ids.includes(id) ? id : null;
    if (now === this.now) return false;
    this.now = now;
    if (now) this.done.add(now);
    return true;
  }

  get next() {
    return this.ids.find((id) => !this.done.has(id)) ?? null;
  }
}

const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** Puts the site and the dummy back to rights as practice goes on. */
export class Practice {
  /** `damage`: one of DAMAGE. */
  constructor(game, damage = null) {
    this.game = game;
    this.damage = damage;
    this.hurt = new Map(); // piece → { hp, at }: what it had left, and when that last changed
    this.gone = new Map(); // block → the frame it was missed
    this.calm = 0; // frames since the dummy was last busy
    this.down = 0; // frames it has stood on the foundation
  }

  /** After each step of the game. Returns true if something of the site was put back. */
  tend() {
    const { game } = this;
    this.tendDummy();
    this.restock();
    return this.mend(game.site);
  }

  tendDummy() {
    const { game } = this;
    const d = game.dummy;
    if (!d || d.out) return;
    const calm = d.grounded && d.state === 'idle' && !d.limp && !(d.hitpause > 0);
    this.calm = calm ? this.calm + 1 : 0;
    if (this.damage !== null && this.calm > REST) d.percent = this.damage;
    // Knocked down below, it can't climb out by itself.
    this.down = calm && d.y > 60 ? this.down + 1 : 0;
    if (this.down < FAR) return;
    this.down = 0;
    const deck = [3, 4, 2, 5, 1].find((i) => game.site.deck[i] > 0);
    if (deck === undefined) return;
    const { left, right } = pieceRects.deck(deck);
    d.placeOnGround((left + right) / 2, game.stage.solids.find((s) => s.kind === 'deck' && s.left <= left && s.right >= right));
  }

  /** The two blocks come back where they lay once they have broken up or gone over the side. */
  restock() {
    const { game } = this;
    CARRY.start.forEach((s, i) => {
      const key = `block${i}`;
      if (game.site.loose.filter((q) => q.kind === 'block').length > i) return this.gone.delete(key);
      if (!this.gone.has(key)) return this.gone.set(key, game.frame);
      if (game.frame - this.gone.get(key) < RESTOCK || game.site.deck[s.x < 0 ? 0 : 6] <= 0) return undefined;
      this.gone.delete(key);
      const x = game.site.loose.some((q) => Math.abs(q.x - s.x) < 60 && q.kind === 'block') ? -s.x : s.x;
      game.site.loose.push(createProp(`loose${game.site.nextLoose++}`, 'block', x, 0));
      return undefined;
    });
  }

  mend(st) {
    const { game } = this;
    const mine = [
      ...st.deck.map((hp, i) => ({ key: `deck${i}`, hp, full: SITE.deck.hp, rect: pieceRects.deck(i), set: () => (st.deck[i] = SITE.deck.hp) })),
      ...['wallL', 'wallR'].flatMap((w, side) => st[w].map((hp, j) => ({ key: `${w}${j}`, hp, full: SITE.wall.hp, rect: pieceRects.wall(side ? 1 : -1, j), under: j ? `${w}${j - 1}` : null, set: () => (st[w][j] = SITE.wall.hp) }))),
      ...st.planks.map((hp, i) => ({ key: `plank${i}`, hp, full: SITE.plank.hp, rect: pieceRects.plank(i), set: () => (st.planks[i] = SITE.plank.hp) })),
      { key: 'load', hp: st.load.state === 'hung' ? st.load.hp : 0, full: SITE.load.hp, rect: { left: -SITE.load.halfW, right: SITE.load.halfW, top: SITE.load.top, bottom: SITE.load.top + SITE.load.thick }, set: () => Object.assign(st.load, { state: 'hung', hp: SITE.load.hp, x: 0, y: SITE.load.top, vy: 0, hit: [] }) },
    ];
    const ready = mine.filter((p) => {
      if (p.hp >= p.full) return this.hurt.delete(p.key) && false;
      const was = this.hurt.get(p.key);
      if (!was || was.hp !== p.hp) this.hurt.set(p.key, { hp: p.hp, at: game.frame });
      return game.frame - this.hurt.get(p.key).at >= MEND && !this.blocked(p.rect);
    });
    if (!ready.length) return false;
    for (const p of ready) {
      // A wall goes up from the bottom.
      if (p.under && this.hurt.has(p.under) && !ready.some((o) => o.key === p.under)) continue;
      p.set();
      this.hurt.delete(p.key);
    }
    st.falling = [];
    game.stage.sync(st);
    return true;
  }

  /** Is anybody, or anything loose, where that piece would go? */
  blocked(rect) {
    const r = { left: rect.left - 4, right: rect.right + 4, top: rect.top - 2, bottom: rect.bottom + 4 };
    return this.game.fighters.some((f) => !f.out && overlaps(r, { left: f.x - f.p.ecbWidth / 2, right: f.x + f.p.ecbWidth / 2, top: f.y - f.p.ecbHeight, bottom: f.y - 3 }));
  }
}
