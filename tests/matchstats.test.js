import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../js/game.js';
import { MATCH } from '../js/config.js';
import { MatchStats, formatStats } from '../js/matchstats.js';

const cpuMatch = (seed) =>
  new Game({
    lineup: [
      { kind: 'cpu', character: 'brawler' },
      { kind: 'cpu', character: 'kettle' },
    ],
    cpuSeed: seed,
    stocks: MATCH.stocks,
    countdownFrames: 0,
    squeezeStart: MATCH.squeezeStart,
    squeezeFrames: MATCH.squeezeFrames,
    squeezeMin: MATCH.squeezeMin,
    squeezeLaunch: MATCH.squeezeLaunch,
  });

test('MatchStats records every KO of a CPU match with its percent and time', () => {
  const game = cpuMatch(3);
  const stats = new MatchStats(game, { mode: 'cpu', stage: 'arena' });
  let kos = 0;
  for (let i = 0; i < 60 * 240 && game.phase !== 'over'; i++) {
    game.step([]);
    kos += game.events.filter((e) => e.type === 'ko').length;
    stats.step(game, game.events);
  }
  assert.equal(game.phase, 'over');
  const s = stats.summary(game);
  assert.equal(s.kos.length, kos);
  // Every stock lost is one KO.
  assert.equal(s.kos.length, game.fighters.reduce((n, f) => n + MATCH.stocks - f.stocks, 0));
  assert.ok(s.kos.every((k) => k.percent >= 0 && k.time > 0 && k.time <= s.seconds));
  assert.ok(s.seconds > 10, `match lasted ${s.seconds}s`);
  assert.ok(s.fighters.some((f) => f.dealt > 0));
  assert.notEqual(s.winner, 'draw');
  assert.doesNotThrow(() => JSON.stringify(s));
});

test('formatStats gives one block per match and a totals line', () => {
  const m = {
    mode: 'cpu', stage: 'arena', seconds: 50, winner: 'P1 Brawler',
    fighters: [{ who: 'P1 Brawler', perSecond: 3.1 }, { who: 'P2 Pip (CPU)', perSecond: 2 }],
    kos: [{ victim: 'P2 Pip (CPU)', by: 'P1 Brawler', percent: 90, time: 20, overtime: false }, { victim: 'P2 Pip (CPU)', by: 'P1 Brawler', percent: 110, time: 49, overtime: true }],
    splats: 1, rallies: 2,
  };
  const text = formatStats([m, m]);
  assert.match(text, /#1 cpu arena 50s winner P1 Brawler/);
  assert.match(text, /\[OT\]/);
  assert.match(text, /all: 2 matches, mean 50s, KOs 4, before overtime 2\/4, KO% median 110/);
  assert.match(formatStats([]), /No matches recorded/);
});
