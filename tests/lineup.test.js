// Who is in a match: lineups of up to four, people and CPUs in any mix, everybody for themselves.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CHARACTERS } from '../js/config.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { spawnsFor } from '../js/stage.js';
import { matchOptions } from '../tools/matchlength.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });

test('lineup: up to 4 slots of players and CPUs, ids by slot, spread along the stage', () => {
  const game = new Game({ lineup: [{ kind: 'player' }, { kind: 'cpu', level: 'hard' }, { kind: 'player', character: 'kettle' }, { kind: 'cpu' }] });
  assert.deepEqual(game.fighters.map((f) => f.id), ['p1', 'cpu2', 'p3', 'cpu4']);
  assert.equal(game.players, 2);
  assert.equal(game.cpus.size, 2);
  assert.equal(game.fighters[2].p.name, CHARACTERS.kettle.name);
  const xs = game.fighters.map((f) => f.x);
  assert.deepEqual(xs, spawnsFor(game.stage, 4).map((s) => s.x));
  assert.ok(game.fighters[0].facing === 1 && game.fighters[3].facing === -1, 'face the centre');
  assert.throws(() => new Game({ lineup: [] }), RangeError);
  assert.throws(() => new Game({ lineup: new Array(5).fill({ kind: 'cpu' }) }), RangeError);
});

test('a 4-CPU free-for-all ends with one winner, deterministically', () => {
  const play = () => {
    const g = new Game({ lineup: [1, 2, 3, 4].map(() => ({ kind: 'cpu' })), cpuSeed: 4, ...matchOptions() });
    const kos = new Set();
    while (g.phase !== 'over' && g.clock < 60 * 240) {
      g.step([]);
      for (const e of g.events) if (e.type === 'ko') kos.add(e.id);
    }
    return { winner: g.winner, clock: g.clock, kos: [...kos].sort(), phase: g.phase };
  };
  const a = play();
  assert.equal(a.phase, 'over');
  assert.ok(a.winner && a.winner.startsWith('cpu'));
  assert.ok(a.kos.length >= 3, 'the losers were KO\'d');
  assert.deepEqual(play(), a);
});

test('in a free-for-all each human slot takes its own frame; CPUs pick the closest target', () => {
  const game = new Game({ lineup: [{ kind: 'player' }, { kind: 'cpu' }, { kind: 'player' }] });
  const [p1, , p3] = game.fighters;
  for (let i = 0; i < 20; i++) game.step([input({ dirX: -1 }), undefined, input({ dirX: 1 })]);
  assert.ok(p1.vx < 0 && p3.vx > 0);
  const brain = game.cpus.get(game.fighters[1]);
  assert.ok(['p1', 'p3'].includes(brain.targetId));
});
