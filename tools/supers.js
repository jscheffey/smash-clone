// How the supers do in four-player matches between CPUs: how often they are tried, go off and land,
// what share of the knockouts they make, and what they do to who wins and how long a match takes.
//
//   node tools/supers.js [site|airport|classic] [matches] [first seed] [level] [slower|original]
//
// Every match has four different fighters, going round all the ways to pick four from that place's
// roster (five in 3D, seven in the classic game). So a fair share is 25% of the matches it is in.
import { airportGame } from '../js/airport/match.js';
import { CHARACTERS, MATCH, ROSTER } from '../js/config.js';
import { SITE_ROSTER, siteGame } from '../js/demolition/match.js';
import { Game } from '../js/game.js';

const [place = 'site', count = '100', first = '1', level = 'normal', pace = 'slower'] = process.argv.slice(2);
const roster = place === 'classic' ? ROSTER : SITE_ROSTER;
const LONGEST = 60 * 300; // steps

/** Every way to pick four from `list`. */
function fours(list) {
  const out = [];
  const add = (from, picked) => {
    if (picked.length === 4) out.push(picked);
    else for (let i = from; i < list.length; i++) add(i + 1, [...picked, list[i]]);
  };
  add(0, []);
  return out;
}
const sets = fours(roster);

function build(seed) {
  const set = sets[seed % sets.length];
  const turn = Math.floor(seed / sets.length) % 4; // who starts where goes round as well
  const lineup = set.map((_, i) => ({ kind: 'cpu', character: set[(i + turn) % 4], level }));
  if (place === 'site') return [lineup, siteGame({ lineup, seed, pace })];
  if (place === 'airport') return [lineup, airportGame({ lineup, seed, pace })];
  const { stocks, respawnInvincibleFrames: invincibleFrames, countdownFrames, squeezeStart, squeezeFrames, squeezeMin, squeezeLaunch } = MATCH;
  return [lineup, new Game({ stage: seed % 2 ? 'arena' : 'construction', lineup, cpuSeed: seed, stocks, invincibleFrames, countdownFrames, squeezeStart, squeezeFrames, squeezeMin, squeezeLaunch })];
}

const tally = Object.fromEntries(roster.map((k) => [k, { matches: 0, wins: 0, tried: 0, off: 0, landed: 0, people: 0, flops: 0, kos: 0, own: 0 }]));
const lengths = [];
const firsts = []; // when the first of a match goes off, seconds
let kos = 0;
let bySuper = 0;
for (let seed = Number(first); seed < Number(first) + Number(count); seed++) {
  const [lineup, game] = build(seed);
  const of = Object.fromEntries(game.fighters.map((f, i) => [f.id, tally[lineup[i].character]]));
  const last = {}; // fighter → the last blow it took
  const open = {}; // fighter → its latest super has landed already
  let quiet = true;
  for (const f of game.fighters) of[f.id].matches++;
  while (game.phase !== 'over' && game.frame < LONGEST) {
    game.step([]);
    // (A hit is reported before the super it came from.)
    for (const e of game.events) {
      if (e.type !== 'super') continue;
      of[e.id].off++;
      open[e.id] = true;
      if (quiet) firsts.push(game.clock / 60);
      quiet = false;
    }
    for (const e of game.events) {
      if (e.type === 'attack' && e.move === 'super') of[e.id].tried++;
      else if (e.type === 'flop') of[e.id].flops++;
      else if (e.type === 'hit') {
        last[e.id] = e;
        if (!e.super || !e.by || e.by === e.id) continue;
        of[e.by].people++;
        if (open[e.by]) of[e.by].landed++;
        open[e.by] = false;
      } else if (e.type === 'ko') {
        kos++;
        const blow = last[e.id];
        delete last[e.id];
        if (!blow?.super) continue;
        bySuper++;
        if (blow.by && blow.by !== e.id) of[blow.by].kos++;
        else of[e.id].own++;
      }
    }
  }
  lengths.push(game.clock / 60);
  if (game.winner) of[game.winner].wins++;
}

const share = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '-');
const all = Object.values(tally);
const total = (k) => all.reduce((n, o) => n + o[k], 0);
lengths.sort((a, b) => a - b);
firsts.sort((a, b) => a - b);
console.log(`${place}: ${count} matches of four ${level} CPUs from seed ${first}${place === 'classic' ? '' : `, ${pace} pace`}`);
console.log(`length: mean ${(lengths.reduce((a, b) => a + b, 0) / lengths.length).toFixed(1)} s, median ${lengths[lengths.length >> 1].toFixed(1)} s, longest ${lengths.at(-1).toFixed(0)} s`);
console.log(`knockouts: ${(kos / count).toFixed(1)} a match, ${share(bySuper, kos)} by a super. Supers: ${(total('off') / count).toFixed(1)} go off a match, ${(total('landed') / count).toFixed(1)} land; the first after ${(firsts[firsts.length >> 1] ?? 0).toFixed(0)} s (median)`);
const row = (cells) => console.log(cells.map((s, i) => String(s).padEnd(i ? 12 : 16)).join(''));
row(['', 'wins', 'tried', 'went off', 'landed', 'people hit', 'flops', 'knockouts', 'own goals']);
for (const [k, o] of Object.entries(tally)) {
  const each = (n) => (n / o.matches).toFixed(2);
  row([CHARACTERS[k].name, share(o.wins, o.matches), each(o.tried), each(o.off), `${each(o.landed)} (${share(o.landed, o.off)})`, each(o.people), each(o.flops), each(o.kos), each(o.own)]);
}
