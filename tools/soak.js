// Plays many matches with random fighters, CPUs and button-mashers, and reports what no match should
// do: throw, never end, put a fighter at NaN, differ after a rollback, or leave a CPU on one spot.
//
//   node tools/soak.js [site|airport|classic] [matches] [first seed]
//
// Each line is "stage seed hash steps". The same command in another JavaScript engine must print the
// same lines, or people on different browsers can't play each other. Bun runs on Safari's engine:
//
//   node tools/soak.js airport 100 > a; bun tools/soak.js airport 100 > b; cmp a b
import { airportGame } from '../js/airport/match.js';
import { CHARACTERS, MUTATORS } from '../js/config.js';
import { SITE_ROSTER, siteGame } from '../js/demolition/match.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { onlineGameOptions } from '../js/session.js';
import { checksum, encodeSnapshot } from '../js/snapshot.js';

const [place = 'site', count = '50', first = '1'] = process.argv.slice(2);
const LONGEST = 60 * 300; // steps
const WAIT = 60 * 10; // a CPU this long on one spot is stuck
const KEYS = ['up', 'down', 'jump', 'attack', 'special', 'shield'];

/** A seeded random number generator (mulberry32). */
function random(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (list, r) => list[Math.floor(r() * list.length)];

/** Somebody who has just been handed the keyboard: () => their buttons for one step. */
function masher(r) {
  const held = {};
  let dirX = 0;
  return () => {
    if (r() < 0.09) dirX = pick([-1, 0, 1], r);
    const input = { ...NO_INPUT, dirX };
    for (const key of KEYS) {
      const was = !!held[key];
      if (r() < (was ? 0.18 : key === 'attack' ? 0.07 : 0.035)) held[key] = !was;
      input[key] = !!held[key];
      input[`${key}Pressed`] = input[key] && !was;
    }
    input.dirY = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    return input;
  };
}

function build(seed, r) {
  const roster = place === 'classic' ? Object.keys(CHARACTERS) : SITE_ROSTER;
  const lineup = Array.from({ length: 2 + Math.floor(r() * 3) }, () => ({
    kind: r() < 0.45 ? 'player' : 'cpu',
    character: pick(roster, r),
    level: pick(['easy', 'normal', 'hard'], r),
  }));
  if (place !== 'classic') return { lineup, game: (place === 'airport' ? airportGame : siteGame)({ lineup, seed, pace: r() < 0.7 ? 'slower' : 'original' }) };
  const players = lineup.map((e, i) => ({ character: e.character, seat: e.kind === 'player' ? i : null }));
  const spec = { seed, players, stage: pick(['arena', 'construction'], r), items: pick(['off', 'some', 'lots'], r), mutator: pick(['none', ...Object.keys(MUTATORS)], r), level: 'hard' };
  return { lineup, game: new Game(onlineGameOptions(spec)) };
}

let problems = 0;
for (let seed = Number(first); seed < Number(first) + Number(count); seed++) {
  const r = random(seed * 7919);
  const { lineup, game } = build(seed, r);
  const report = (text) => {
    problems++;
    console.error(`${place} ${seed} step ${game.frame}: ${text}`);
  };
  const people = lineup.map((e, i) => (e.kind === 'player' ? masher(random(seed * 31 + i)) : null));
  const spots = lineup.map(() => ({ x: 0, y: 0, for: 0 }));
  let hash = 0;
  try {
    while (game.phase !== 'over' && game.frame < LONGEST) {
      const inputs = people.map((p) => p?.() ?? null);
      if (game.frame % 211 === 100) {
        const from = game.snapshot();
        const [a, b] = [0, 1].map(() => {
          game.restore(from);
          for (let i = 0; i < 8; i++) game.step(inputs);
          return encodeSnapshot(game.snapshot());
        });
        game.restore(from);
        if (a !== b) report('played on differently after a rollback');
      }
      game.step(inputs);
      if (game.frame % 30 === 0) hash = (Math.imul(hash, 31) + parseInt(checksum(game.snapshot()), 16)) | 0;
      const lost = game.fighters.find((f) => ![f.x, f.y, f.vx, f.vy, f.percent].every(Number.isFinite));
      if (lost) {
        report(`${lost.id} is nowhere: ${lost.x}, ${lost.y}`);
        break;
      }
      game.fighters.forEach((f, i) => {
        const spot = spots[i];
        if (f.out || people[i] || Math.abs(f.x - spot.x) > 2 || Math.abs(f.y - spot.y) > 2) Object.assign(spot, { x: f.x, y: f.y, for: 0 });
        else if (++spot.for === WAIT) report(`${lineup[i].character} (CPU) on one spot: ${f.state} at ${Math.round(f.x)}, ${Math.round(f.y)}`);
      });
    }
    if (game.frame >= LONGEST) report('never ended');
  } catch (err) {
    report(err.stack);
  }
  console.log(place, seed, hash >>> 0, game.frame);
}
console.error(`${count} matches, ${problems} problems`);
process.exitCode = problems ? 1 : 0;
