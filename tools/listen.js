// What whole matches sound like, on paper: who cries out how often, how much of the time somebody does, how many
// recordings are heard at once, and which ones nobody ever plays. For tuning js/voices.js and js/soundbook.js.
//
//   node tools/listen.js [site|airport|classic] [matches] [first seed] [fighters: brawler,kettle,...] [names]
//
// The fighters are everybody in turn unless they are named. With `names`, every recording's count as well.
import { readFileSync } from 'node:fs';
import { airportGame } from '../js/airport/match.js';
import { CHARACTERS, MATCH } from '../js/config.js';
import { SITE_ROSTER, siteGame } from '../js/demolition/match.js';
import { FighterSound } from '../js/fightersound.js';
import { Game } from '../js/game.js';
import { Sound } from '../js/sound.js';
import { CRIES } from '../js/voices.js';

export const BANK = JSON.parse(readFileSync(new URL('../assets/sound/bank.json', import.meta.url), 'utf8'));

/** A seeded random number generator (mulberry32). */
export function random(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A Sound that plays nothing and writes down everything: heard = [{ file, kind, at, ends, how }]. */
export class Ear extends Sound {
  constructor(dice = random(1)) {
    super();
    this.ctx = { currentTime: 0 };
    this.dice = dice;
    this.heard = [];
    this.bank.index = BANK;
    for (const name of Object.keys(BANK.files)) this.bank.files.set(name, { buffer: null, late: 0 });
  }

  get ready() {
    return true;
  }

  sample(file, kind, { delay = 0, moment = null, pitch = 1, ...how } = {}) {
    const take = this.bank.take(file, kind, this.dice());
    if (!take) return null;
    const now = this.ctx.currentTime;
    const skip = moment === null ? 0 : Math.min(take.dur * 0.6, Math.max(0, take.loudest - moment * pitch));
    const at = now + (moment === null ? delay : Math.max(0, moment - take.loudest / pitch));
    const entry = { file, kind, at, ends: at + (take.dur - skip) / pitch, how };
    this.heard.push(entry);
    return {
      ends: entry.ends,
      fade: (over = 0.07, { after = 0 } = {}) => {
        entry.ends = Math.min(entry.ends, Math.max(this.ctx.currentTime, at) + after + over);
      },
    };
  }

  /** The step's events, as far as the fighters' recordings go: nothing is synthesised. */
  playEvents(events) {
    this.played.clear();
    for (const e of events) this.fighters.event(e);
  }
}

const GAMES = {
  site: (options) => siteGame({ pace: 'slower', ...options }),
  airport: (options) => airportGame({ pace: 'slower', ...options }),
  classic: ({ seed, lineup }) => new Game({ ...MATCH, lineup, cpuSeed: seed, itemSeed: seed, stage: seed % 2 ? 'arena' : 'construction' }),
};

/** One match between CPUs, listened to: { game, ear, seconds }. */
export function listen(place, characters, seed, longest = 60 * 300) {
  const ear = new Ear(random(seed));
  const fighters = new FighterSound(ear, ear.dice);
  fighters.acted = place !== 'classic';
  const game = GAMES[place]({ seed, lineup: characters.map((character) => ({ kind: 'cpu', character: typeof character === 'string' ? CHARACTERS[character] : character, level: 'normal' })) });
  let after = 0;
  while (after < 240 && game.frame < longest) {
    game.step([]);
    ear.ctx.currentTime = game.frame / 60;
    fighters.step(game);
    ear.playEvents(game.events);
    if (game.phase === 'over') after++;
  }
  return { game, ear, seconds: game.frame / 60 };
}

/** How much of `seconds` at least 1, 2, 3… of these go on at once, as shares. */
export function together(heard, seconds) {
  const counts = new Array(Math.ceil(seconds * 50) + 1).fill(0);
  for (const { at, ends } of heard) for (let i = Math.floor(at * 50); i < Math.min(counts.length, ends * 50); i++) counts[i]++;
  const most = Math.max(...counts);
  return Array.from({ length: most }, (_, n) => counts.filter((c) => c > n).length / counts.length);
}

const percent = (v) => `${Math.round(100 * v)}%`;

function main() {
  const [place = 'site', count = '10', first = '1', named = '', all = ''] = process.argv.slice(2);
  const roster = place === 'classic' ? Object.keys(CHARACTERS) : SITE_ROSTER;
  const cries = new Map();
  const names = new Map();
  const shares = [];
  const crowds = [];
  let seconds = 0;
  let mouths = 0;
  for (let seed = Number(first); seed < Number(first) + Number(count); seed++) {
    const people = place === 'classic' ? 2 + (seed % 3 === 0 ? 2 : 0) : 4;
    const lineup = named ? named.split(',') : Array.from({ length: people }, (_, i) => roster[(seed + i * (1 + (seed % 2))) % roster.length]);
    const { ear, seconds: long } = listen(place, lineup, seed);
    seconds += long;
    mouths += long * lineup.length;
    const voices = ear.heard.filter((h) => h.kind.startsWith('cry-'));
    for (const { kind } of voices) cries.set(kind.slice(4), (cries.get(kind.slice(4)) ?? 0) + 1);
    for (const { file, kind } of ear.heard) names.set(`${file}/${kind}`, (names.get(`${file}/${kind}`) ?? 0) + 1);
    shares.push(together(voices, long));
    crowds.push(together(ear.heard, long).length);
  }
  const mean = (n) => shares.reduce((sum, s) => sum + (s[n] ?? 0), 0) / shares.length;
  console.log(`${place}: ${count} matches, ${Math.round(seconds)} s. Somebody crying out ${percent(mean(0))} of the time, two at once ${percent(mean(1))}, three ${percent(mean(2))}; at most ${Math.max(...crowds)} recordings at once.`);
  console.log(`Cries a minute, each fighter: ${Object.keys(CRIES).filter((k) => cries.has(k)).map((k) => `${k} ${((60 * cries.get(k)) / mouths).toFixed(1)}`).join(', ')}; all ${((60 * [...cries.values()].reduce((a, b) => a + b, 0)) / mouths).toFixed(1)}.`);
  if (all) console.log([...names].sort((a, b) => b[1] - a[1]).map(([name, n]) => `${name} ${n}`).join(', '));
}

if (import.meta.url === `file://${process.argv[1]}`) main();
