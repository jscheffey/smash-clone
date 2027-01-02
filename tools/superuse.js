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
import { ROSTER, cpuParams } from '../js/config.js';
import { CpuController } from '../js/cpu.js';
import { siteGame } from '../js/demolition/match.js';
import { NO_INPUT } from '../js/input.js';
import { hasSuper } from '../js/supers.js';

const [count = '60', first = '1', level = 'normal', person = 'normal'] = process.argv.slice(2);
const LONGEST = 60 * 300; // steps

/** `people` different fighters, everybody in every place in turn, the first of them the person's. */
function lineup(people, seed) {
  const step = 1 + (Math.floor(seed / ROSTER.length) % (ROSTER.length - 1));
  const at = (i) => (i === 0 ? seed : seed + step + i - 1) % ROSTER.length;
  const picked = [ROSTER[at(0)]];
  for (let i = 1; picked.length < people; i++) if (!picked.includes(ROSTER[at(i)])) picked.push(ROSTER[at(i)]);
  return picked.map((character, i) => ({ kind: i ? 'cpu' : 'player', character, level }));
}

/** Plays it to the end and counts. */
function play(game, seed, tally) {
  const [me, ...cpus] = game.fighters;
  const head = new CpuController({ params: { ...cpuParams(person), superChance: 0, superWhim: 0 }, seed: seed * 31 + 7 });
  const have = new Set(cpus.filter(hasSuper).map((f) => f.id));
  let off = 0;
  let lives = have.size;
  while (game.phase !== 'over' && game.frame < LONGEST) {
    const up = game.phase !== 'countdown' && !me.out;
    game.step([up ? head.think(me, head.pickTarget(me, game.fighters), game.stage, game) : NO_INPUT]);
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
  'Demolition Site, one on one': (seed, t) => play(siteGame({ lineup: lineup(2, seed), seed, pace: 'slower' }), seed, t),
  'Demolition Site, four': (seed, t) => play(siteGame({ lineup: lineup(4, seed), seed, pace: 'slower' }), seed, t),
  'Airport, one on one': (seed, t) => play(airportGame({ lineup: lineup(2, seed), seed, pace: 'slower' }), seed, t),
  'Airport, four': (seed, t) => play(airportGame({ lineup: lineup(4, seed), seed, pace: 'slower' }), seed, t),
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
