// The look of grabs and throws in 3D (grapplemoves.js, curve.js): complete, smooth, and in step with the moves.
import assert from 'node:assert/strict';
import test from 'node:test';

import { hermite, monotoneSlope, pathAt } from '../js/curve.js';
import { CHARACTERS } from '../js/config.js';
import { GRAPPLES, grappleAt } from '../js/grapplemoves.js';
import { CHUD_MOVES } from '../js/chudmoves.js';
import { JUICE_MOVES } from '../js/juicemoves.js';
import { NAPOLEON_MOVES } from '../js/napoleonmoves.js';
import { PROFESSOR_MOVES } from '../js/professormoves.js';
import { SLUGGER_MOVES } from '../js/sluggermoves.js';

const THROWS = ['fthrow', 'bthrow', 'uthrow', 'dthrow'];
const POSES = { brawler: CHUD_MOVES, kettle: JUICE_MOVES, slugger: SLUGGER_MOVES, napoleon: NAPOLEON_MOVES, professor: PROFESSOR_MOVES };
const CHANNELS = ['tip', 'nx', 'ny', 'orbit', 'loose'];

const holder = (key, moveId, stateFrame) => ({ state: 'attack', moveId, move: CHARACTERS[key].moves[moveId], stateFrame });

test('pathAt goes through its keys, starts from rest, never overshoots and lets go at speed', () => {
  const keys = [[0, 1, 0], [6, 0.4, -20], [12, 0, -90], [20, -1, -40]];
  for (const [t, ...v] of keys) assert.deepEqual(pathAt(keys, t), v);
  assert.deepEqual(pathAt(keys, 99), [-1, -40]);
  assert.ok(Math.abs(pathAt(keys, 0.1)[0] - 1) < 0.001, 'from rest');
  assert.ok(pathAt(keys, 19)[1] < -42, 'still moving at the last key');
  let last = 1;
  for (let t = 0; t <= 20; t += 0.25) {
    const [x, y] = pathAt(keys, t);
    assert.ok(x <= last + 1e-9, 'x only ever falls');
    assert.ok(y >= -90 - 1e-9 && y <= 1e-9, 'y stays within its keys');
    last = x;
  }
});

test('a slope is zero where the motion turns back, and a flat piece stays flat', () => {
  assert.equal(monotoneSlope(0, 1, 0, 1, 1), 0);
  assert.ok(Math.abs(monotoneSlope(0, 1, 2, 1, 1) - 1) < 1e-12);
  assert.ok(Math.abs(hermite(3, 3, 0, 0, 5, 0.3) - 3) < 1e-12);
});

for (const [key, set] of Object.entries(GRAPPLES)) {
  test(`${key}: a hold, a pummel and four throws, for the body and for the thrower`, () => {
    for (const id of ['hold', 'pummel', ...THROWS]) {
      assert.ok(set[id], `body: ${id}`);
      assert.ok(id === 'hold' ? POSES[key].hold : POSES[key].tracks[id], `thrower: ${id}`);
    }
    for (const id of THROWS) {
      const { keys, hands } = set[id];
      assert.equal(keys[0][0], 0, id);
      assert.equal(keys.at(-1)[0], 1, id);
      assert.equal(hands[0][0], 0, id);
      for (let i = 1; i < keys.length; i++) assert.ok(keys[i][0] > keys[i - 1][0], `${id} keys rise`);
      for (const [, c] of keys) for (const name of Object.keys(c)) assert.ok(CHANNELS.includes(name), `${id}: ${name}`);
    }
  });

  test(`${key}: a throw starts from the hold, turns without a jump and lets go of a floppy body`, () => {
    const hold = grappleAt(key, { state: 'grabbing' });
    for (const id of THROWS) {
      const { release } = CHARACTERS[key].moves[id];
      let last = grappleAt(key, holder(key, id, 0));
      for (const name of CHANNELS) assert.equal(last[name], hold[name], `${id} ${name}`);
      for (let f = 1; f <= release; f++) {
        const now = grappleAt(key, holder(key, id, f));
        for (const name of CHANNELS) assert.ok(Number.isFinite(now[name]), `${id} ${name}`);
        assert.ok(Math.abs(now.tip - last.tip) < 0.55 && Math.abs(now.orbit - last.orbit) < 0.65, `${id} frame ${f} jumps`);
        last = now;
      }
      assert.ok(last.loose > 0.95, `${id} lets go of a floppy body`);
    }
  });
}

test('a fighter with no 3D model has no grapple', () => {
  assert.equal(grappleAt('nobody', { state: 'grabbing' }), null);
});
