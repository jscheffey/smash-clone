// Match length, measured headless: `node tools/matchlength.js [matches] [firstSeed] [p1 p2 | roster] [site|airport|plain]`.
// Runs CPU-vs-CPU matches, one on one, each with its own seed, and prints how long they last and at
// what percent the KOs happen. The CPU is only a proxy for people, but it shows whether the stock
// count, knockback and overtime squeeze give short matches. Two character names pick the fighters
// (default brawler vs brawler); `roster` runs every pairing of ROSTER and sums them up. The place comes
// last: the Demolition Site (the default) or the Airport at their slower pace, or the bare stage the
// tests use. Not loaded by the page.
import { airportGame } from '../js/airport/match.js';
import { MATCH, ROSTER } from '../js/config.js';
import { siteGame } from '../js/demolition/match.js';
import { Game } from '../js/game.js';

const STAGES = { site: siteGame, airport: airportGame, plain: null };
const cli = process.argv.slice(2);
const stage = Object.hasOwn(STAGES, cli.at(-1) ?? '') ? cli.pop() : 'site';

/** Options for a Game that plays by the page's match rules. */
export function matchOptions(match = MATCH) {
  return {
    stocks: match.stocks,
    invincibleFrames: match.respawnInvincibleFrames,
    countdownFrames: match.countdownFrames,
    squeezeStart: match.squeezeStart,
    squeezeFrames: match.squeezeFrames,
    squeezeMin: match.squeezeMin,
    squeezeLaunch: match.squeezeLaunch,
  };
}

/** That match on one of STAGES. */
function build(stage, seed, match, { characters = ['brawler', 'brawler'], ...extra }) {
  if (!STAGES[stage]) return new Game({ players: 0, cpuSeed: seed, characters, ...matchOptions(match), ...extra });
  return STAGES[stage]({ lineup: characters.map((character) => ({ kind: 'cpu', character })), seed, pace: 'slower', ...extra });
}

/**
 * One CPU-vs-CPU match. Returns { seconds (from GO to the last KO, or the cap), frames, kos:
 * [{ percent, frame, squeezed }], winner, finished }.
 */
export function playMatch(seed, { capFrames = 60 * 300, match = MATCH, stage = 'plain', ...extra } = {}) {
  const game = build(stage, seed, match, extra);
  const kos = [];
  const lastPercent = new Map(game.fighters.map((f) => [f.id, 0]));
  while (game.phase !== 'over' && game.frame < capFrames + (match.countdownFrames ?? 0)) {
    for (const f of game.fighters) lastPercent.set(f.id, f.percent);
    game.step([]);
    for (const e of game.events) {
      if (e.type === 'ko') kos.push({ percent: lastPercent.get(e.id), frame: game.clock, squeezed: game.squeezing });
    }
  }
  const frames = game.clock;
  return { seconds: frames / 60, frames, kos, winner: game.winner, finished: game.phase === 'over' };
}

/** Run `n` matches from seed `first`; returns the per-match results and a summary. */
export function measure(n = 40, first = 1, opts = {}) {
  const results = [];
  for (let s = first; s < first + n; s++) results.push(playMatch(s, opts));
  const secs = results.map((r) => r.seconds).sort((a, b) => a - b);
  const pcts = results.flatMap((r) => r.kos.map((k) => k.percent)).sort((a, b) => a - b);
  const q = (arr, f) => arr[Math.min(arr.length - 1, Math.floor(f * arr.length))];
  return {
    results,
    mean: secs.reduce((a, b) => a + b, 0) / secs.length,
    median: q(secs, 0.5),
    p90: q(secs, 0.9),
    max: secs[secs.length - 1],
    over80: secs.filter((s) => s > 80).length,
    unfinished: results.filter((r) => !r.finished).length,
    kos: pcts.length,
    koPercent: { p10: q(pcts, 0.1), p25: q(pcts, 0.25), median: q(pcts, 0.5), p75: q(pcts, 0.75), p90: q(pcts, 0.9) },
    squeezedKos: results.flatMap((r) => r.kos).filter((k) => k.squeezed).length,
    // KOs under 40% before overtime: mostly self-destructs (falling off, failed recoveries).
    lowKos: results.flatMap((r) => r.kos).filter((k) => k.percent < 40 && !k.squeezed).length,
  };
}

if (import.meta.url === `file://${process.argv[1]}` && cli[2] === 'roster') {
  const n = Number(cli[0] ?? 30);
  const first = Number(cli[1] ?? 1);
  const all = [];
  let kos = 0;
  let overtimeKos = 0;
  console.log(`${n} CPU-vs-CPU matches per pairing, ${MATCH.stocks} stocks, stage ${stage}`);
  for (let i = 0; i < ROSTER.length; i++) {
    for (let j = i; j < ROSTER.length; j++) {
      const m = measure(n, first, { characters: [ROSTER[i], ROSTER[j]], stage });
      all.push(...m.results.map((r) => r.seconds));
      kos += m.kos;
      overtimeKos += m.squeezedKos;
      const f = (v) => v.toFixed(1);
      console.log(`${`${ROSTER[i]} v ${ROSTER[j]}`.padEnd(18)} mean ${f(m.mean)}  median ${f(m.median)}  max ${f(m.max)}  KO% median ${f(m.koPercent.median)}  overtime KOs ${m.squeezedKos}/${m.kos}`);
    }
  }
  all.sort((a, b) => a - b);
  const mean = all.reduce((a, b) => a + b, 0) / all.length;
  const before = kos - overtimeKos;
  console.log(
    `all: mean ${mean.toFixed(1)}  p90 ${all[Math.floor(all.length * 0.9)].toFixed(1)}  max ${all[all.length - 1].toFixed(1)}  KOs before overtime ${before}/${kos} (${Math.round((100 * before) / kos)}%)`,
  );
} else if (import.meta.url === `file://${process.argv[1]}`) {
  const n = Number(cli[0] ?? 40);
  const first = Number(cli[1] ?? 1);
  const characters = cli[2] ? [cli[2], cli[3] ?? cli[2]] : undefined;
  const m = measure(n, first, { ...(characters && { characters }), stage });
  const f = (v) => v.toFixed(1);
  console.log(`${n} CPU-vs-CPU matches${characters ? ` (${characters.join(' v ')})` : ''}, ${MATCH.stocks} stocks, seeds ${first}..${first + n - 1}, stage ${stage}`);
  console.log(`match length (s): mean ${f(m.mean)}  median ${f(m.median)}  p90 ${f(m.p90)}  max ${f(m.max)}  over 80 s: ${m.over80}  unfinished: ${m.unfinished}`);
  const k = m.koPercent;
  console.log(`KO percent (${m.kos} KOs): p10 ${f(k.p10)}  p25 ${f(k.p25)}  median ${f(k.median)}  p75 ${f(k.p75)}  p90 ${f(k.p90)}`);
  console.log(`KOs during overtime: ${m.squeezedKos}   KOs under 40% before overtime (mostly self-destructs): ${m.lowKos}`);
  const hist = new Map();
  for (const r of m.results) {
    const b = Math.min(12, Math.floor(r.seconds / 10));
    hist.set(b, (hist.get(b) ?? 0) + 1);
  }
  for (const b of [...hist.keys()].sort((a, c) => a - c)) {
    console.log(`  ${String(b * 10).padStart(3)}–${b === 12 ? '…' : String(b * 10 + 9).padEnd(3)} s  ${'#'.repeat(hist.get(b))}`);
  }
}
