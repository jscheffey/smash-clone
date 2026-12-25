// The text behind "Copy match report" and "Test this computer" (js/demolition/report.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteGame } from '../js/demolition/match.js';
import { Frames, MatchLog, machineText, matchesText, verdict } from '../js/demolition/report.js';

test('a match report says who won, who fell to what, and how long each was out of control', () => {
  const game = siteGame({ pace: 'slower', seed: 7, lineup: ['brawler', 'kettle', 'slugger', 'professor'].map((character) => ({ kind: 'cpu', character, level: 'normal' })) });
  const log = new MatchLog(game, { stage: 'Demolition Site', build: 'abc', mode: 'one player', pace: 'slower', level: 'normal', labels: ['You', 'CPU', 'CPU', 'CPU'] });
  while (game.phase !== 'over' && game.frame < 60 * 200) {
    game.step([]);
    log.step(game, game.events);
    log.frames.add(16.7, 4);
  }
  const s = log.summary(game, { date: 'today' });
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s, 'plain data, to be kept');
  assert.equal(s.kos.length, game.fighters.reduce((n, f) => n + 2 - f.stocks, 0));
  assert.ok(s.kos.every((k) => k.what && k.percent >= 0));
  for (const f of s.fighters) assert.ok(f.out > 0.01 && f.out < 0.6 && f.longest < 15, JSON.stringify(f));
  const text = matchesText([s, s]);
  assert.match(text, /^Smash Clone, 2 matches/);
  assert.match(text, /Chud \(You\)/);
  assert.match(text, /59\.9 fps/);
  assert.doesNotMatch(text, /undefined|NaN|null/);
});

test('the frame record: late ones, the worst, and a hidden tab left out', () => {
  const f = new Frames();
  for (let i = 0; i < 95; i++) f.add(16);
  for (let i = 0; i < 5; i++) f.add(50, 30);
  f.add(9000);
  const r = f.read();
  assert.equal(r.n, 100);
  assert.equal(r.usual, 16);
  assert.equal(r.worst, 50);
  assert.equal(r.late, 0.05);
  assert.equal(verdict(r), 'some stutter');
  assert.equal(verdict(new Frames().read()), 'too few frames to say');
});

test('the machine report', () => {
  const f = new Frames();
  for (let i = 0; i < 300; i++) f.add(16.7, 5);
  const text = machineText({ browser: 'B', graphics: 'G', cores: 8, screen: '1×1' }, [{ picture: 'high', size: '10×10', frames: f.read() }], { hidden: true });
  assert.match(text, /High picture \(10×10\): smooth\. 59\.9 fps/);
  assert.match(text, /background/);
});
