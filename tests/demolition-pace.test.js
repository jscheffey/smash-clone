// The Demolition Site's two paces (js/demolition/pace.js): the original is untouched, and the slower
// one has longer wind-ups, CPUs that take turns and a site that does one thing at a time.
import assert from 'node:assert/strict';
import test from 'node:test';

import { normaliseMove } from '../js/combat.js';
import { CHARACTERS } from '../js/config.js';
import { HERE, SITE_ROSTER, onlineSiteGame, siteGame } from '../js/demolition/match.js';
import { PACES, pacedCharacter } from '../js/demolition/pace.js';
import { heaver } from '../js/demolition/props.js';
import { SITE, createSiteStage } from '../js/demolition/site.js';
import { Game } from '../js/game.js';
import { retimeMove, writtenFrame } from '../js/retime.js';
import { checksum } from '../js/snapshot.js';

const four = (level = 'normal') => [0, 1, 2, 0].map((i) => ({ kind: 'cpu', character: SITE_ROSTER[i], level }));
const slower = PACES.slower;

test('a retimed move winds up and recovers longer around the same hit', () => {
  const raw = CHARACTERS.slugger.moves.side;
  const before = JSON.stringify(raw);
  const was = normaliseMove(raw);
  const m = normaliseMove(retimeMove(raw, { windup: 1.5, recover: 1.3 }));
  assert.equal(m.startup, 24);
  assert.equal(m.active, was.active);
  assert.equal(m.recovery, Math.round(was.recovery * 1.3));
  assert.equal(m.frames, m.startup + m.active + m.recovery);
  assert.equal(m.charge.at, 15, 'the charge pause moves with the wind-up');
  assert.equal(m.motion[0].frame, 23, 'and so does the step into it');
  assert.equal(m.hitboxes[0].damage, was.hitboxes[0].damage);
  assert.equal(JSON.stringify(raw), before, 'config.js is left alone');
  // Art set to the written frames finds its place again.
  assert.equal(writtenFrame(m, m.startup), was.startup);
  assert.equal(writtenFrame(m, m.frames), was.frames);
  assert.equal(writtenFrame(was, 7), 7);
});

test('armor lasts no longer on a retimed move', () => {
  const raw = CHARACTERS.kettle.moves.side;
  const m = retimeMove(raw, { windup: 1.6, recover: 1.3 });
  assert.equal(m.armor[1] - m.armor[0], raw.armor[1] - raw.armor[0]);
});

test('at the slower pace big attacks can be seen coming and jabs stay quick', () => {
  for (const key of SITE_ROSTER) {
    const at = pacedCharacter(key, slower);
    const written = CHARACTERS[key];
    for (const slot of ['side', 'up', 'down']) assert.ok(normaliseMove(at.moves[slot]).startup >= 14, `${key} ${slot}`);
    for (const id of ['jab', 'nair', 'uair', 'uspecial', 'fthrow']) assert.equal(at.moves[id], written.moves[id], `${key} ${id}`);
    assert.ok(at.runSpeed < written.runSpeed);
    assert.equal(at.fullHopVelocity, written.fullHopVelocity);
    assert.equal(pacedCharacter(key, PACES.original), written);
  }
});

test('the Slugger is lighter here, with the same moves; elsewhere and at the original pace he is not', () => {
  const [f, other] = siteGame({ lineup: [{ kind: 'player', character: 'slugger' }, { kind: 'player', character: 'brawler' }], seed: 1, pace: 'slower' }).fighters;
  const usual = pacedCharacter('slugger', slower);
  assert.equal(f.p.weight, HERE.slugger.weight);
  assert.ok(f.p.weight < usual.weight && CHARACTERS.slugger.weight === usual.weight);
  for (const id of Object.keys(usual.moves)) assert.deepEqual(f.p.moves[id], usual.moves[id], id);
  assert.deepEqual({ ...f.p, weight: 0, moves: 0 }, { ...usual, weight: 0, moves: 0 });
  assert.equal(other.p.weight, CHARACTERS.brawler.weight);
  assert.equal(siteGame({ lineup: [{ kind: 'player', character: 'slugger' }], seed: 1, pace: 'original' }).fighters[0].p.weight, usual.weight);
});

test('the original pace is the game as it was', () => {
  const lineup = four().map((e) => ({ ...e, character: heaver(CHARACTERS[e.character]) }));
  const plain = new Game({ stocks: 2, countdownFrames: 0, stage: createSiteStage(), lineup, cpuSeed: 9 });
  const paced = siteGame({ stocks: 2, countdownFrames: 0, squeezeStart: null, invincibleFrames: 0, lineup, seed: 9, pace: 'original' });
  for (let i = 0; i < 1500; i++) {
    plain.step([]);
    paced.step([]);
  }
  assert.equal(checksum(plain.snapshot()), checksum(paced.snapshot()));
});

test('CPUs take turns: two going in at most, never two on one fighter, and none at the start', () => {
  const { turns } = slower;
  let most = 0;
  for (const seed of [2, 5, 8]) {
    const game = siteGame({ lineup: four(), seed, pace: 'slower' });
    while (game.phase !== 'over' && game.frame < 60 * 150) {
      game.step([]);
      const on = [...game.cpus].filter(([f, b]) => !f.out && b.turn?.on).map(([, b]) => b.targetId);
      if (game.clock > 0 && game.clock < turns.open) assert.equal(on.length, 0, 'the opening');
      assert.ok(on.length <= turns.total[4], `${on.length} at once`);
      assert.equal(new Set(on).size, on.length, 'two on one fighter');
      most = Math.max(most, on.length);
    }
    assert.equal(game.phase, 'over', 'and it still finds a winner');
  }
  assert.equal(most, 2);
});

test('CPUs walking about make up their minds: hardly ever do they turn round and straight back', () => {
  let minutes = 0;
  let twitches = 0;
  for (const seed of [2, 5, 8]) {
    const game = siteGame({ lineup: four(), seed, pace: 'slower' });
    const turned = {};
    const facing = {};
    while (game.phase !== 'over' && game.frame < 60 * 150) {
      game.step([]);
      for (const f of game.fighters) {
        const walking = !f.out && f.grounded && (f.state === 'idle' || f.state === 'run');
        if (walking && facing[f.id] === -f.facing) {
          if (game.frame - turned[f.id] <= 14) twitches++;
          turned[f.id] = game.frame;
        }
        if (!walking) turned[f.id] = -99;
        facing[f.id] = f.facing;
        if (!f.out) minutes += 1 / 3600;
      }
    }
  }
  assert.ok(twitches / minutes < 3, `${(twitches / minutes).toFixed(1)} a minute each (it was 25)`);
});

test('the site does one thing at a time, after a quiet start', () => {
  for (const seed of [1, 4, 6]) {
    const game = siteGame({ lineup: four(), seed, pace: 'slower' });
    const { times } = game.stage;
    assert.equal(game.site.barrels.filter((b) => b.state === 'idle' && b.y === SITE.deck.top).length, 0, 'no drums on the deck yet');
    let last = -Infinity; // when the last big event ended
    while (game.phase !== 'over' && game.frame < 60 * 150) {
      game.step([]);
      for (const e of game.events) {
        if (['ballwarn', 'barreldrop', 'cranewarn'].includes(e.type)) {
          // (Somebody at the controls may have the ball sooner than it would come by itself.)
          const called = game.events.some((o) => o.type === 'ballcall');
          assert.ok(game.clock >= (called ? times.ready[0] : e.type === 'ballwarn' ? times.firstWait : 1140), `${e.type} at ${game.clock}`);
          assert.ok(game.clock - last >= times.settle, `${e.type} ${game.clock - last} frames after the last thing`);
          assert.ok(!['haul', 'swing'].includes(game.site.ball.mode) || e.type === 'ballwarn', `${e.type} during a swing`);
        }
        if (['boom', 'loadland', 'ballcatch', 'cranecrash'].includes(e.type)) last = game.clock;
      }
    }
  }
});

test('the slower pace rolls back like the original', () => {
  const game = siteGame({ lineup: four('hard'), seed: 3, pace: 'slower' });
  for (let i = 0; i < 1700; i++) game.step([]);
  const snap = game.snapshot();
  for (let i = 0; i < 900; i++) game.step([]);
  const sum = checksum(game.snapshot());
  game.restore(snap);
  for (let i = 0; i < 900; i++) game.step([]);
  assert.equal(checksum(game.snapshot()), sum);
});

test('online, the start message carries the pace; one nobody knows is the original', () => {
  const players = [{ seat: 0, character: 'brawler' }, { seat: 1, character: 'kettle' }, { seat: null, character: 'slugger' }];
  const spec = { n: 1, seed: 4, players, level: 'normal' };
  const at = (pace) => onlineSiteGame({ ...spec, pace });
  assert.equal(at('slower').stage.turns, slower.turns);
  assert.ok(at('slower').fighters[0].p.runSpeed < CHARACTERS.brawler.runSpeed);
  for (const pace of [undefined, 'original', 'toString', 'constructor']) {
    assert.equal(at(pace).stage.turns, null);
    assert.equal(at(pace).fighters[0].p.runSpeed, CHARACTERS.brawler.runSpeed);
  }
});

test('with the deck gone, a CPU under someone in the air stays put instead of hopping after them', () => {
  const game = siteGame({ lineup: [{ kind: 'player', character: 'brawler' }, { kind: 'cpu', character: 'slugger', level: 'easy' }], seed: 2, countdownFrames: 0 });
  game.site.deck.fill(0);
  game.stage.sync(game.site);
  const [me, cpu] = game.fighters;
  for (const [f, x] of [[me, 200], [cpu, -60]]) Object.assign(f, { x, prevX: x, y: SITE.base.top, prevY: SITE.base.top, groundId: 'base' });
  for (let i = 0; i < 200; i++) {
    Object.assign(me, { x: 200, y: -60, vx: 0, vy: 0, groundId: null, state: 'air' });
    game.step([]);
    assert.equal(cpu.climb ?? null, null);
    assert.equal(game.cpus.get(cpu).climb ?? null, null, 'there is no floor up there to climb to');
  }
});

test('a CPU coming up through a hole lands on one side of it, however the one it is after darts about', () => {
  const game = siteGame({ lineup: [{ kind: 'player', character: 'brawler' }, { kind: 'cpu', character: 'slugger', level: 'normal' }], seed: 2, countdownFrames: 0 });
  const { deck, base } = SITE;
  const hole = [3, 4];
  for (const i of hole) game.site.deck[i] = 0;
  game.stage.sync(game.site);
  const [me, cpu] = game.fighters;
  const mid = deck.left + hole[1] * deck.width;
  for (const f of [me, cpu]) Object.assign(f, { x: mid, prevX: mid, y: base.top, prevY: base.top, groundId: 'base' });
  let up = null;
  for (let i = 0; i < 240 && up === null; i++) {
    // Always over its other shoulder, out of reach.
    Object.assign(me, { x: cpu.x + (Math.floor(i / 5) % 2 ? 90 : -90), y: -170, vx: 0, vy: 0, groundId: null, state: 'air' });
    game.step([]);
    if (cpu.grounded && cpu.y < base.top - 40) up = i;
  }
  assert.ok(up !== null, 'it is up on the deck');
});
