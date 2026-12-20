// Gauntlet runs, headless: `node tools/gauntlet.js [runs] [firstSeed] [pilot level] [character | roster]`.
// A CPU (default 'hard') flies whole Gauntlet runs in the player's slot (GauntletRun with `pilot`),
// one run per seed, and prints how many it clears, where runs end, the score, and how long a run
// takes: match time plus the countdowns, the KO slow-motion and an allowance for the cards between
// fights. Goal (docs/gauntlet.md): a hard pilot clears 20–50% of runs; a run takes 6–10 minutes.
// `roster` (the default) rotates the hero through ROSTER by seed. Not loaded by the page.
import { GAUNTLET, MATCH, ROSTER } from '../js/config.js';
import { Game } from '../js/game.js';
import { FightTracker, GauntletRun } from '../js/gauntlet.js';

// Seconds a person spends between fights: the winner pause and replay, the result card, a click.
export const BETWEEN_FIGHTS = 10;

/** One whole run. Returns the GauntletRun (results, score, state) and its estimated real seconds. */
export function playRun(seed, { pilot = 'hard', character = ROSTER[seed % ROSTER.length], capFrames = 60 * 240 } = {}) {
  const run = new GauntletRun({ character, seed, pilot });
  let seconds = 0;
  while (!run.done) {
    const game = new Game(run.gameOptions());
    const tracker = new FightTracker(game);
    while (game.phase !== 'over' && game.clock < capFrames) {
      game.step([]);
      tracker.step(game, game.events);
    }
    seconds += (game.frame + MATCH.slowMoFrames + MATCH.resultsDelayFrames) / 60 + BETWEEN_FIGHTS;
    run.finish(game, tracker);
  }
  return { run, seconds };
}

/** `n` runs from seed `first`: clears, where runs ended, scores, run length. */
export function measureRuns(n = 20, first = 1, opts = {}) {
  const runs = [];
  for (let s = first; s < first + n; s++) runs.push(playRun(s, opts));
  const cleared = runs.filter((r) => r.run.state === 'cleared');
  const endedAt = GAUNTLET.fights.map(() => 0);
  for (const r of runs) if (r.run.state === 'over') endedAt[r.run.index]++;
  const losses = GAUNTLET.fights.map(() => 0);
  for (const r of runs) for (const res of r.run.results) if (!res.won) losses[res.fight - 1]++;
  const secs = GAUNTLET.fights.map((_, i) => {
    const list = runs.flatMap((r) => r.run.results.filter((res) => res.fight === i + 1).map((res) => res.seconds));
    return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
  });
  const mins = runs.map((r) => r.seconds / 60).sort((a, b) => a - b);
  const q = (arr, f) => arr[Math.min(arr.length - 1, Math.floor(f * arr.length))];
  return {
    runs,
    clearRate: cleared.length / runs.length,
    endedAt,
    losses,
    secs,
    minutes: { mean: mins.reduce((a, b) => a + b, 0) / mins.length, median: q(mins, 0.5), p10: q(mins, 0.1), p90: q(mins, 0.9) },
    clearMinutes: cleared.length ? cleared.reduce((a, r) => a + r.seconds / 60, 0) / cleared.length : null,
    meanScore: runs.reduce((a, r) => a + r.run.score, 0) / runs.length,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [n = 20, first = 1, pilot = 'hard', who = 'roster'] = process.argv.slice(2);
  const opts = { pilot, ...(who !== 'roster' && { character: who }) };
  const m = measureRuns(Number(n), Number(first), opts);
  const f1 = (x) => (x === null ? '-' : x.toFixed(1));
  console.log(`${n} Gauntlet runs, pilot ${pilot}, hero ${who}, seeds ${first}..${Number(first) + Number(n) - 1}`);
  console.log(`cleared ${Math.round(m.clearRate * 100)}% · mean score ${Math.round(m.meanScore)}`);
  console.log(`run minutes: mean ${f1(m.minutes.mean)}, p10 ${f1(m.minutes.p10)}, median ${f1(m.minutes.median)}, p90 ${f1(m.minutes.p90)}; cleared runs ${f1(m.clearMinutes)}`);
  GAUNTLET.fights.forEach((fight, i) => console.log(`  ${i + 1} ${fight.name.padEnd(15)} losses ${String(m.losses[i]).padStart(3)}  runs ended ${String(m.endedAt[i]).padStart(2)}  mean match ${f1(m.secs[i])} s`));
}
