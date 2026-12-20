// Match pace: 2 stocks, the overtime squeeze (blast zone and launch growth), the match clock,
// CPU-vs-CPU games, CPU ledge recovery and the match-length tool.
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMBAT, MATCH, ROSTER } from '../js/config.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { STAGE_KEYS } from '../js/stage.js';
import { matchOptions, measure, playMatch } from '../tools/matchlength.js';

const MIN = { left: -500, right: 500, top: -400, bottom: 300 };
const squeezeGame = (extra = {}) =>
  new Game({ stocks: 2, squeezeStart: 100, squeezeFrames: 50, squeezeMin: MIN, squeezeLaunch: 3, ...extra });

test('matches are 2 stocks by default', () => {
  assert.equal(MATCH.stocks, 2);
  const game = new Game({ opponent: 'cpu', ...matchOptions() });
  for (const f of game.fighters) assert.equal(f.stocks, 2);
});

test('the match clock counts frames of play: not the countdown, and it stops when the match is over', () => {
  const game = new Game({ stocks: 1, countdownFrames: 10 });
  for (let i = 0; i < 10; i++) game.step([]);
  assert.equal(game.clock, 0);
  game.step([]);
  assert.equal(game.phase, 'play');
  assert.equal(game.clock, 1);
  game.dummy.respawn(0, game.stage.blastZone.bottom + 50);
  game.step([]);
  assert.equal(game.phase, 'over');
  const at = game.clock;
  for (let i = 0; i < 5; i++) game.step([]);
  assert.equal(game.clock, at);
});

test('the squeeze: blast zone closes in linearly from squeezeStart, with a squeeze event', () => {
  const game = squeezeGame();
  const orig = { ...game.stage.blastZone };
  let squeezeAt = null;
  for (let i = 0; i < 99; i++) {
    game.step([]);
    if (game.events.some((e) => e.type === 'squeeze')) squeezeAt = game.clock;
  }
  assert.deepEqual(game.blastZone, orig, 'unchanged before overtime');
  assert.equal(game.squeezing, false);
  game.step([]);
  assert.equal(game.clock, 100);
  assert.ok(game.events.some((e) => e.type === 'squeeze' && e.frames === 50));
  assert.equal(squeezeAt, null, 'only once, at the start');
  assert.equal(game.squeezing, true);
  for (let i = 0; i < 25; i++) game.step([]);
  assert.equal(game.squeezeT, 0.5);
  assert.deepEqual(game.blastZone, Game.squeezedZone(orig, MIN, 0.5));
  assert.equal(game.blastZone.left, (orig.left + MIN.left) / 2);
  for (let i = 0; i < 100; i++) game.step([]);
  assert.deepEqual(game.blastZone, MIN, 'stops at the minimum');
  assert.deepEqual(game.stage.blastZone, orig, 'the stage keeps the original');
  assert.ok(!game.events.some((e) => e.type === 'squeeze'));
});

test('the squeezed zone KOs a fighter the original would not, and stays clear of the stage and respawn', () => {
  const game = squeezeGame();
  for (let i = 0; i < 160; i++) game.step([]);
  const d = game.dummy;
  d.respawn(MIN.right + 20, -100);
  game.step([]);
  assert.ok(game.events.some((e) => e.type === 'ko' && e.id === 'dummy'));
  // The page's minimum keeps the main platform, its ledges and the respawn point inside.
  const m = MATCH.squeezeMin;
  const main = game.stage.byId.main;
  assert.ok(m.left < main.left - 60 && m.right > main.right + 60);
  assert.ok(m.top < game.stage.respawn.y && m.bottom > main.bottom + 120);
});

test('overtime launches grow up to squeezeLaunch × the growth', () => {
  const game = squeezeGame();
  assert.equal(game.hitCombat(), game.combat);
  for (let i = 0; i < 150; i++) game.step([]);
  assert.equal(game.hitCombat().growthScale, COMBAT.growthScale * 3);
  const half = squeezeGame();
  for (let i = 0; i < 125; i++) half.step([]);
  assert.equal(half.hitCombat().growthScale, COMBAT.growthScale * 2);
  // A real hit: launched harder in overtime.
  const strength = (g) => {
    const [p, d] = g.fighters;
    p.placeOnGround(0, g.stage.byId.main);
    d.placeOnGround(34, g.stage.byId.main);
    p.facing = 1;
    d.percent = 50;
    p.startMove('jab');
    for (let i = 0; i < 20; i++) {
      g.step([]);
      const hit = g.events.find((e) => e.type === 'hit');
      if (hit) return hit.strength;
    }
    return null;
  };
  const calm = squeezeGame();
  assert.ok(strength(game) > strength(calm) * 1.5);
});

test('training (no stocks) has no squeeze, whatever the options', () => {
  const game = new Game({ squeezeStart: 10, squeezeFrames: 10, squeezeMin: MIN });
  for (let i = 0; i < 40; i++) game.step([]);
  assert.equal(game.squeeze, null);
  assert.deepEqual(game.blastZone, game.stage.blastZone);
});

test('players: 0 is CPU vs CPU: two seeded CPUs at the duel spawns that fight each other', () => {
  const game = new Game({ players: 0, cpuSeed: 3 });
  assert.deepEqual(game.fighters.map((f) => [f.id, f.kind]), [['cpu1', 'cpu'], ['cpu2', 'cpu']]);
  assert.equal(game.cpus.size, 2);
  const [a, b] = game.fighters;
  assert.equal(a.x, game.stage.duelSpawns[0].x);
  assert.equal(b.x, game.stage.duelSpawns[1].x);
  assert.notEqual(game.cpus.get(a).seed, game.cpus.get(b).seed);
  let hitsA = 0;
  let hitsB = 0;
  for (let i = 0; i < 1200; i++) {
    game.step([]);
    for (const e of game.events) if (e.type === 'hit') (e.by === 'cpu1' ? hitsA++ : hitsB++);
  }
  assert.ok(hitsA > 0 && hitsB > 0, `both attack: ${hitsA}, ${hitsB}`);
  assert.throws(() => new Game({ players: 0, opponent: 'cpu' }), RangeError);
  assert.throws(() => new Game({ players: 3 }), RangeError);
});

test('a CPU-vs-CPU match under MATCH rules ends, the same way every time for a seed', () => {
  const a = playMatch(5);
  assert.equal(a.finished, true);
  assert.ok(a.kos.length >= MATCH.stocks);
  assert.ok(a.seconds < 100, `lasted ${a.seconds} s`);
  assert.deepEqual(playMatch(5), a);
});

/** A CPU dropped off the right side of the stage; the player stands far away. */
function offstageCpu(x, y, airJumps) {
  const game = new Game({ opponent: 'cpu', cpuSeed: 2 });
  game.fighter.placeOnGround(-300, game.stage.byId.main);
  const cpu = game.cpu;
  cpu.respawn(x, y);
  cpu.facing = -1;
  cpu.airJumpsLeft = airJumps;
  return { game, cpu };
}

test('the CPU recovers to the ledge: double jump, then the up special when that is spent', () => {
  for (const [x, y, jumps] of [
    [470, 40, 1],
    [460, 60, 0],
    [560, -40, 1],
    [440, 160, 0],
  ]) {
    const { game, cpu } = offstageCpu(x, y, jumps);
    let ko = false;
    let grabbed = false;
    let upSpecial = false;
    let back = false;
    for (let i = 0; i < 400 && !back; i++) {
      game.step(NO_INPUT);
      for (const e of game.events) {
        if (e.type === 'ko' && e.id === 'cpu') ko = true;
        if (e.type === 'ledgegrab' && e.id === 'cpu') grabbed = true;
        if (e.type === 'attack' && e.id === 'cpu' && e.move === 'uspecial') upSpecial = true;
      }
      if (cpu.grounded && cpu.groundId === 'main') back = true;
    }
    assert.equal(ko, false, `self-destructed from (${x}, ${y}) with ${jumps} jumps`);
    assert.ok(back, `never got back on the stage from (${x}, ${y})`);
    assert.ok(grabbed || cpu.grounded, 'grabbed the ledge or landed');
    if (jumps === 0) assert.ok(upSpecial, `used the up special from (${x}, ${y})`);
  }
});

test('the CPU leaves a ledge by climbing, jumping or a getup attack, decided by its seed', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 12; seed++) {
    const game = new Game({ opponent: 'cpu', cpuSeed: seed });
    game.fighter.placeOnGround(-300, game.stage.byId.main);
    const cpu = game.cpu;
    cpu.respawn(395, 60);
    cpu.grabLedge(game.stage.ledges[1]);
    for (let i = 0; i < 200; i++) {
      game.step(NO_INPUT);
      for (const e of game.events) {
        if (e.id !== 'cpu') continue;
        if (e.type === 'ledgeclimb') seen.add(e.attack ? 'attack' : 'climb');
        if (e.type === 'jump' && e.ledge) seen.add('jump');
      }
      if (cpu.grounded) break;
    }
  }
  assert.deepEqual([...seen].sort(), ['attack', 'climb', 'jump']);
});

// Sprint 1 pace goals, on the normal CPU over every pairing (10 seeds each; the full measurement
// is `node tools/matchlength.js 30 1 roster [stage]`): hits, not the overtime squeeze, decide
// matches. On every stage: the Construction Site's hazards mustn't drag matches out.
for (const stage of STAGE_KEYS) test(`pace goals on ${stage}: most KOs before overtime, mean ≤ 55 s, every pairing ≤ 65 s, p90 ≤ 75 s, Pip mirror ≤ 70 s`, () => {
  const secs = [];
  let kos = 0;
  let overtime = 0;
  let pipMirror = 0;
  for (let i = 0; i < ROSTER.length; i++) {
    for (let j = i; j < ROSTER.length; j++) {
      const m = measure(10, 1, { characters: [ROSTER[i], ROSTER[j]], stage });
      assert.ok(m.mean <= 65, `${ROSTER[i]} v ${ROSTER[j]} mean ${m.mean.toFixed(1)} s`);
      secs.push(...m.results.map((r) => r.seconds));
      kos += m.kos;
      overtime += m.squeezedKos;
      if (ROSTER[i] === 'pip' && ROSTER[j] === 'pip') pipMirror = m.mean;
    }
  }
  secs.sort((a, b) => a - b);
  const mean = secs.reduce((a, b) => a + b, 0) / secs.length;
  const p90 = secs[Math.floor(secs.length * 0.9)];
  assert.ok((kos - overtime) / kos >= 0.5, `${kos - overtime}/${kos} KOs before overtime`);
  assert.ok(mean <= 55, `mean ${mean.toFixed(1)} s`);
  assert.ok(p90 <= 75, `p90 ${p90.toFixed(1)} s`);
  assert.ok(pipMirror <= 70, `Pip mirror ${pipMirror.toFixed(1)} s`);
});
