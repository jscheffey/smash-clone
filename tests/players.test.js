// Headless tests for two-player mode: layout, per-player input, hits between players, bindings.
import assert from 'node:assert/strict';
import test from 'node:test';

import { KEY_BINDINGS, KEY_BINDINGS_2P, UI_KEYS } from '../js/config.js';
import { Game } from '../js/game.js';
import { ACTIONS, NO_INPUT } from '../js/input.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });
const PRESS_JUMP = input({ jump: true, jumpPressed: true });
const PRESS_ATTACK = input({ attack: true, attackPressed: true });

test('two players spawn apart, facing each other, with no training dummy', () => {
  const game = new Game({ players: 2 });
  const [p1, p2] = game.fighters;
  assert.equal(game.fighters.length, 2);
  assert.equal(game.dummy, null);
  assert.equal(game.fighter, p1);
  assert.deepEqual([p1.id, p2.id], ['p1', 'p2']);
  assert.deepEqual([p1.kind, p2.kind], ['player', 'player']);
  assert.deepEqual([p1.slot, p2.slot], [0, 1]);
  assert.deepEqual([p1.x, p2.x], game.stage.duelSpawns.map((s) => s.x));
  assert.ok(p1.x < 0 && p2.x > 0);
  assert.deepEqual([p1.facing, p2.facing], [1, -1]);
  assert.ok(p1.grounded && p2.grounded);
});

test('the default game is still one player plus the training dummy', () => {
  const game = new Game();
  assert.equal(game.players, 1);
  assert.deepEqual(
    game.fighters.map((f) => [f.id, f.kind, f.slot]),
    [
      ['player', 'player', 0],
      ['dummy', 'dummy', 1],
    ],
  );
  assert.throws(() => new Game({ players: 3 }), RangeError);
  assert.throws(() => new Game({ players: 2, dummy: true }), RangeError);
});

test('each input frame drives only its own player', () => {
  const game = new Game({ players: 2 });
  const [p1, p2] = game.fighters;
  game.step([NO_INPUT, PRESS_JUMP]);
  assert.equal(p1.state, 'idle');
  assert.equal(p2.state, 'jumpsquat');

  const p1Start = p1.x;
  for (let i = 0; i < 10; i++) game.step([input({ dirX: 1 }), NO_INPUT]);
  assert.ok(p1.x > p1Start, 'P1 ran right');
  assert.equal(p2.vx, 0, 'P2 jumped straight up and drifts nowhere');
});

test('player 1 and player 2 can hit each other', () => {
  const game = new Game({ players: 2 });
  const [p1, p2] = game.fighters;
  p1.placeOnGround(p2.x - 50, game.stage.byId.main);

  game.step([PRESS_ATTACK, NO_INPUT]);
  let hit;
  for (let i = 0; i < 30 && !hit; i++) {
    hit = game.events.find((e) => e.type === 'hit');
    if (!hit) game.step([NO_INPUT, NO_INPUT]);
  }
  assert.ok(hit, 'P1 landed a hit');
  assert.deepEqual([hit.id, hit.by], ['p2', 'p1']);
  assert.ok(p2.percent > 0);

  // Now P2 hits back once both have recovered.
  for (let i = 0; i < 120; i++) game.step([NO_INPUT, NO_INPUT]);
  p1.placeOnGround(p2.x - 50, game.stage.byId.main);
  p2.facing = -1;
  const p1Before = p1.percent;
  game.step([NO_INPUT, PRESS_ATTACK]);
  hit = null;
  for (let i = 0; i < 30 && !hit; i++) {
    hit = game.events.find((e) => e.type === 'hit');
    if (!hit) game.step([NO_INPUT, NO_INPUT]);
  }
  assert.ok(hit, 'P2 landed a hit');
  assert.deepEqual([hit.id, hit.by], ['p1', 'p2']);
  assert.ok(p1.percent > p1Before);
});

test('two-player random fights are deterministic', () => {
  const play = () => {
    const game = new Game({ players: 2 });
    let seed = 777;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const randomInput = () => {
      const r = rand();
      return {
        dirX: r < 0.35 ? -1 : r < 0.7 ? 1 : 0,
        down: false,
        jump: rand() < 0.4,
        attack: rand() < 0.2,
        downPressed: rand() < 0.03,
        jumpPressed: rand() < 0.08,
        attackPressed: rand() < 0.1,
      };
    };
    for (let i = 0; i < 3000; i++) game.step([randomInput(), randomInput()]);
    return JSON.stringify(game);
  };
  assert.equal(play(), play());
});

test('two-player keyboard bindings: every action bound for each player, no key shared', () => {
  assert.equal(KEY_BINDINGS_2P.length, 2);
  const owner = new Map();
  const uiCodes = Object.values(UI_KEYS).flat();
  KEY_BINDINGS_2P.forEach((bindings, player) => {
    for (const action of ACTIONS) {
      assert.ok(bindings[action]?.length > 0, `P${player + 1} has a key for ${action}`);
    }
    for (const codes of Object.values(bindings)) {
      for (const code of codes) {
        // One key may drive two actions of the same player (the super's: attack and special at once).
        assert.ok(!owner.has(code) || owner.get(code) === player, `${code} is bound for both players`);
        assert.ok(!uiCodes.includes(code), `${code} is also a UI key`);
        owner.set(code, player);
      }
    }
    // Jumping has a key of its own: up only aims, and down only aims and ducks.
    for (const code of bindings.jump) assert.ok(!bindings.up.includes(code) && !bindings.down.includes(code), `P${player + 1} ${code} only jumps`);
  });
  assert.deepEqual(KEY_BINDINGS_2P[0].jump, ['Space']);
  assert.ok(KEY_BINDINGS_2P[1].jump.includes('Enter'), 'the Space bar is taken: player 2 has Enter');
});

test('one-player keyboard bindings: every action bound, Space and nothing else jumps, no UI key', () => {
  const uiCodes = Object.values(UI_KEYS).flat();
  for (const action of ACTIONS) assert.ok(KEY_BINDINGS[action]?.length > 0, `a key for ${action}`);
  assert.deepEqual(KEY_BINDINGS.jump, ['Space']);
  const used = new Map();
  for (const [action, codes] of Object.entries(KEY_BINDINGS)) {
    for (const code of codes) {
      assert.ok(!uiCodes.includes(code), `${code} is also a UI key`);
      const shared = used.get(code);
      // (The super's key is both buttons.)
      assert.ok(!shared || [shared, action].sort().join() === 'attack,special', `${code} in ${shared} and ${action}`);
      used.set(code, action);
    }
  }
});
