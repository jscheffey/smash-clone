// Stages and hazards: stage keys, the Construction Site's tilted seesaw plank, the wrecking ball's
// timer and hit, the seesaw's slam and catapult, and the CPU dodging the ball.
import assert from 'node:assert/strict';
import test from 'node:test';

import { HAZARDS, cpuParams } from '../js/config.js';
import { Game } from '../js/game.js';
import { ballAhead, framesToSwing } from '../js/hazards.js';
import { NO_INPUT } from '../js/input.js';
import { STAGE_KEYS, createStage, surfaceTop } from '../js/stage.js';

const B = HAZARDS.ball;
const S = HAZARDS.seesaw;
const site = (extra = {}) => new Game({ stage: 'construction', players: 2, ...extra });
const run = (game, n, inputs = []) => {
  const events = [];
  for (let i = 0; i < n; i++) {
    game.step(inputs);
    events.push(...game.events.map((e) => ({ ...e, frame: game.frame })));
  }
  return events;
};
// Park fighters where nothing reaches them (on the ground near the ledges).
const park = (game, ...fs) => fs.forEach((f, i) => f.placeOnGround(i % 2 ? 350 : -350, game.stage.byId.main));

test('stages: every key builds, the default is the arena (no hazards), and Game takes a key', () => {
  assert.deepEqual(STAGE_KEYS, ['arena', 'construction']);
  for (const key of STAGE_KEYS) {
    const s = createStage(key);
    assert.equal(s.key, key);
    assert.ok(s.byId.main && s.ledges.length === 2 && s.camera && s.blastZone);
  }
  assert.throws(() => createStage('moon'));
  assert.equal(new Game().stage.key, 'arena');
  assert.equal(new Game().hazards, null);
  const g = site();
  assert.equal(g.stage.key, 'construction');
  assert.ok(g.hazards.ball && g.hazards.seesaw);
  JSON.parse(JSON.stringify(g)); // snapshot-safe
});

test('a tilted plank: its top slopes about the pivot, fighters land on it and walk along it', () => {
  const g = site();
  const plank = g.stage.byId.seesaw;
  assert.ok(plank.slope < 0, 'starts with the left end down (right end up)');
  assert.equal(surfaceTop(plank, plank.pivotX), plank.top);
  assert.ok(surfaceTop(plank, plank.right) < surfaceTop(plank, plank.left));
  const [a, b] = g.fighters;
  park(g, b);
  a.respawn(100, -110); // over the low half, floating down gently (jump held)
  const events = run(g, 60, { ...NO_INPUT, jump: true });
  const land = events.find((e) => e.type === 'land' && e.id === a.id);
  assert.equal(land.surfaceId, 'seesaw');
  assert.ok(land.speed > 0 && land.speed < S.slamSpeed, 'a gentle drop, not a slam');
  assert.equal(a.groundId, 'seesaw');
  assert.ok(Math.abs(a.y - surfaceTop(plank, a.x)) < 1e-9);
  // Walking right along it, uphill: the feet stay on the top.
  const right = { ...NO_INPUT, dirX: 1 };
  for (let i = 0; i < 8; i++) {
    g.step([right, NO_INPUT]);
    assert.equal(a.groundId, 'seesaw');
    assert.ok(Math.abs(a.y - surfaceTop(plank, a.x)) < 1e-9, `on the plank at x ${a.x}`);
  }
});

test('the seesaw: weight on the raised half tips it slowly and launches nobody', () => {
  const g = site();
  const [a, b] = g.fighters;
  const plank = g.stage.byId.seesaw;
  a.placeOnGround(290, plank); // the raised right end
  b.placeOnGround(100, plank); // the low left end
  run(g, 10);
  assert.equal(g.hazards.seesaw.tilt, -S.maxTilt, 'held down by the one on the low end');
  park(g, b);
  const events = run(g, 80);
  assert.equal(g.hazards.seesaw.tilt, S.maxTilt, 'tipped all the way to the right');
  assert.ok(!events.some((e) => e.type === 'catapult' || e.type === 'seesaw'));
  assert.equal(a.groundId, 'seesaw', 'rode it down');
  assert.ok(Math.abs(a.y - surfaceTop(plank, a.x)) < 1e-9);
});

test('the seesaw: a hard landing on the raised half slams it and catapults the rider on the other half', () => {
  const g = site();
  const [a, b] = g.fighters;
  const plank = g.stage.byId.seesaw;
  b.placeOnGround(100, plank); // left end, down
  a.respawn(290, -500); // falls a long way onto the raised right end
  const events = [];
  let peak = 0;
  for (let i = 0; i < 90; i++) {
    g.step([]);
    events.push(...g.events.map((e) => ({ ...e, frame: g.frame })));
    peak = Math.min(peak, b.y);
  }
  const slam = events.find((e) => e.type === 'seesaw');
  assert.ok(slam && slam.id === a.id && slam.side === 1, 'slammed to the right');
  const cat = events.find((e) => e.type === 'catapult');
  assert.ok(cat && cat.id === b.id, 'the rider was flung');
  assert.ok(cat.strength >= S.catapult && cat.strength <= S.catapultMax);
  assert.ok(cat.frame - slam.frame <= 1);
  assert.ok(peak < -300, `flung high (feet up to ${peak.toFixed(0)})`);
  assert.equal(g.hazards.seesaw.tilt, S.maxTilt);
  assert.ok(events.filter((e) => e.type === 'catapult').length === 1, 'once per slam');
});

test('the wrecking ball: rests, warns on its timer, swings across once and rests on the other side', () => {
  const g = site();
  park(g, ...g.fighters);
  const ball = g.hazards.ball;
  assert.equal(ball.phase, 'rest');
  assert.ok(ball.x > 300, 'starts on the right');
  assert.equal(framesToSwing(g.hazards), B.firstAt + B.warnFrames);
  const events = run(g, B.firstAt + B.warnFrames + B.swingFrames + 5);
  const warn = events.find((e) => e.type === 'ballwarn');
  const swing = events.find((e) => e.type === 'ballswing');
  const rest = events.find((e) => e.type === 'ballrest');
  assert.equal(warn.frame, B.firstAt);
  assert.equal(swing.frame - warn.frame, B.warnFrames);
  assert.equal(rest.frame - swing.frame, B.swingFrames);
  assert.equal(ball.side, -1);
  assert.ok(ball.x < -300, 'rests on the left');
  assert.ok(!events.some((e) => e.type === 'hit'), 'the parked fighters were out of its path');
  // The next swing comes `every` frames after the first warning, the other way.
  const next = run(g, B.every);
  const warn2 = next.find((e) => e.type === 'ballwarn');
  assert.equal(warn2.frame - warn.frame, B.every);
});

test('the wrecking ball hits a fighter standing in its path once, the way it swings; shields block it', () => {
  const g = site();
  const [a, b] = g.fighters;
  park(g, b);
  a.placeOnGround(0, g.stage.byId.main);
  g.hazards.ball.timer = 1;
  const events = run(g, B.warnFrames + B.swingFrames + 5);
  const hits = events.filter((e) => e.type === 'hit' && e.item === 'wreckingball');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, a.id);
  assert.equal(hits[0].dir, -1, 'swinging right to left, so launched left');
  assert.equal(a.percent, B.damage);

  // Shielding: blocked, no damage.
  const g2 = site();
  const [c, d] = g2.fighters;
  park(g2, d);
  c.placeOnGround(0, g2.stage.byId.main);
  g2.hazards.ball.timer = 1;
  const shield = { ...NO_INPUT, shield: true };
  const ev2 = run(g2, B.warnFrames + B.swingFrames + 5, [shield, NO_INPUT]);
  assert.ok(ev2.some((e) => e.type === 'shieldhit' && e.item === 'wreckingball'));
  assert.equal(c.percent, 0);
});

test('ballAhead predicts the swing exactly: where the ball will be is where it is', () => {
  const g = site();
  park(g, ...g.fighters);
  g.hazards.ball.timer = 1;
  run(g, 20);
  const t = B.warnFrames - 20 + 30; // 30 frames into the swing
  const p = ballAhead(g.hazards, g.stage, t);
  run(g, t);
  assert.ok(Math.abs(p.x - g.hazards.ball.x) < 1e-6 && Math.abs(p.y - g.hazards.ball.y) < 1e-6);
});

test('the CPU gets out of the ball’s way: it is never caught by it while free to dodge', () => {
  const ballHits = (cpu) => {
    let all = 0;
    let standing = 0; // hits on somebody who was on their feet with nothing else going on
    for (let seed = 1; seed <= 8; seed++) {
      const g = new Game({ stage: 'construction', players: 0, cpuSeed: seed, cpu, stocks: 2 });
      g.hazards.ball.timer = 60;
      for (let i = 0; i < 60 * 40 && g.phase !== 'over'; i++) {
        const before = new Map(g.fighters.map((f) => [f.id, f.state]));
        g.step([]);
        for (const e of g.events) {
          if (e.type !== 'hit' || e.item !== 'wreckingball') continue;
          all++;
          if (['idle', 'run', 'shield'].includes(before.get(e.id))) standing++;
        }
      }
    }
    return { all, standing };
  };
  const dodging = ballHits(cpuParams('normal'));
  const ignoring = ballHits({ ...cpuParams('normal'), ballDodgeChance: 0 });
  assert.equal(dodging.standing, 0);
  assert.ok(ignoring.standing > 0, 'one that ignores it is');
  assert.ok(dodging.all < ignoring.all, `dodging ${dodging.all} hits, ignoring ${ignoring.all}`);
});
