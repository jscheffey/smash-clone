// Do the CPUs use their supers in the matches people play? tools/supers.js only knows four CPUs among themselves,
// and there they always did; against one person they hardly ever did, and nobody had looked. So here somebody
// sits in the first place: a CPU's head on a person's shoulders, that waits for nobody's turn and never goes
// for a super of its own.
//
//   node tools/superuse.js [matches of each kind] [first seed] [the CPUs' level] [the person's level]
//
// `lives` is the share of the CPUs' lives (of fighters who have a super) in which it went off; `none` the matches
// with such a CPU in them that saw none at all.
import { airportGame } from '../js/airport/match.js';
import { GAUNTLET, MATCH, ROSTER, cpuParams } from '../js/config.js';
import { CpuController } from '../js/cpu.js';
import { SITE_ROSTER, siteGame } from '../js/demolition/match.js';
import { Game } from '../js/game.js';
import { FightTracker, GauntletRun } from '../js/gauntlet.js';
import { NO_INPUT } from '../js/input.js';
import { hasSuper } from '../js/supers.js';

const [count = '60', first = '1', level = 'normal', person = 'normal'] = process.argv.slice(2);
const LONGEST = 60 * 300; // steps
const { stocks, respawnInvincibleFrames: invincibleFrames, countdownFrames, squeezeStart, squeezeFrames, squeezeMin, squeezeLaunch } = MATCH;
const classic = (options) => new Game({ stocks, invincibleFrames, countdownFrames, squeezeStart, squeezeFrames, squeezeMin, squeezeLaunch, ...options });

/** `people` different fighters, everybody in every place in turn, the first of them the person's. */
function lineup(roster, people, seed) {
  const step = 1 + (Math.floor(seed / roster.length) % (roster.length - 1));
  const at = (i) => (i === 0 ? seed : seed + step + i - 1) % roster.length;
  const picked = [roster[at(0)]];
  for (let i = 1; picked.length < people; i++) if (!picked.includes(roster[at(i)])) picked.push(roster[at(i)]);
  return picked.map((character, i) => ({ kind: i ? 'cpu' : 'player', character, level }));
}

/** Plays it to the end and counts. `seen` is called after every step. */
function play(game, seed, tally, seen = null) {
  const [me, ...cpus] = game.fighters;
  const head = new CpuController({ params: { ...cpuParams(person), superChance: 0, superWhim: 0 }, seed: seed * 31 + 7 });
  const have = new Set(cpus.filter(hasSuper).map((f) => f.id));
  let off = 0;
  let lives = have.size;
  while (game.phase !== 'over' && game.frame < LONGEST) {
    const up = game.phase !== 'countdown' && !me.out;
    game.step([up ? head.think(me, head.pickTarget(me, game.fighters), game.stage, game) : NO_INPUT]);
    seen?.();
    for (const e of game.events) {
      if (e.type === 'super' && e.id !== me.id) {
        off++;
        if (off === 1) tally.firsts.push(game.clock / 60);
      } else if (e.type === 'hit' && e.super && e.id === me.id && e.by !== me.id) tally.hits++;
      else if (e.type === 'ko' && have.has(e.id) && !game.fighters.find((f) => f.id === e.id).out) lives++;
    }
  }
  tally.seconds += game.clock / 60;
  tally.matches++;
  if (game.winner === me.id) tally.won++;
  if (!have.size) return;
  tally.withOne++;
  tally.off += off;
  tally.lives += lives;
  if (!off) tally.none++;
}

const KINDS = {
  'Demolition Site, one on one': (seed, t) => play(siteGame({ lineup: lineup(SITE_ROSTER, 2, seed), seed, pace: 'slower' }), seed, t),
  'Demolition Site, four': (seed, t) => play(siteGame({ lineup: lineup(SITE_ROSTER, 4, seed), seed, pace: 'slower' }), seed, t),
  'Airport, one on one': (seed, t) => play(airportGame({ lineup: lineup(SITE_ROSTER, 2, seed), seed, pace: 'slower' }), seed, t),
  'Airport, four': (seed, t) => play(airportGame({ lineup: lineup(SITE_ROSTER, 4, seed), seed, pace: 'slower' }), seed, t),
  'Classic, one on one': (seed, t) => play(classic({ lineup: lineup(ROSTER, 2, seed), cpuSeed: seed, stage: seed % 2 ? 'arena' : 'construction' }), seed, t),
  'Classic, four': (seed, t) => play(classic({ lineup: lineup(ROSTER, 4, seed), cpuSeed: seed, stage: seed % 2 ? 'arena' : 'construction' }), seed, t),
  // Its own levels; as many fights of it, one run after the other.
  'The Gauntlet': (seed, t) => {
    if (t.matches >= Number(count)) return;
    const run = new GauntletRun({ character: ROSTER[seed % ROSTER.length], seed });
    for (let i = 0; !run.done && i < GAUNTLET.fights.length * 3; i++) {
      const game = new Game(run.gameOptions());
      const tracker = new FightTracker(game);
      play(game, seed * 10 + i, t, () => tracker.step(game, game.events));
      run.finish(game, tracker);
    }
  },
};

console.log(`${count} matches of each kind from seed ${first}: ${level} CPUs against somebody as good as a ${person} one`);
const row = (cells) => console.log(cells.map((s, i) => String(s).padEnd(i ? 11 : 30)).join(''));
row(['', 'a match', 'none', 'lives', 'first', 'hit them', 'they win', 'length']);
for (const [name, one] of Object.entries(KINDS)) {
  const t = { matches: 0, withOne: 0, off: 0, none: 0, lives: 0, hits: 0, won: 0, seconds: 0, firsts: [] };
  for (let seed = Number(first); seed < Number(first) + Number(count); seed++) one(seed, t);
  t.firsts.sort((a, b) => a - b);
  const share = (a, b) => `${Math.round((100 * a) / Math.max(1, b))}%`;
  const each = (n) => (n / Math.max(1, t.withOne)).toFixed(1);
  row([name, each(t.off), share(t.none, t.withOne), share(t.off, t.lives), `${(t.firsts[t.firsts.length >> 1] ?? 0).toFixed(0)} s`, each(t.hits), share(t.won, t.matches), `${(t.seconds / t.matches).toFixed(0)} s`]);
}
