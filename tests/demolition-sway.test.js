import assert from 'node:assert/strict';
import test from 'node:test';

import { createSiteState } from '../js/demolition/site.js';
import { HANG, Hang } from '../js/demolition/sway.js';

// The hung things' give is drawing only: all it needs of a game is the site and who stands where.
const rider = (extra = {}) => ({ id: 1, out: false, groundId: null, x: -220, vx: 0, vy: 0, p: { weight: 100 }, ...extra });
const world = (...fighters) => ({ site: createSiteState(), fighters });
const run = (hang, game, n) => {
  for (let i = 0; i < n; i++) hang.step(game);
};

test('a plank sags under whoever stands on it, more at the end they are on, and comes back', () => {
  const f = rider({ groundId: 'plank0', x: -160 }); // near its right end
  const game = world(f);
  const hang = new Hang();
  run(hang, game, 300);
  const near = hang.under('plank0', -145).y;
  const far = hang.under('plank0', -295).y;
  assert.ok(Math.abs(hang.of('plank0').y - HANG.plank.sag) < 0.5);
  assert.ok(near > far + 2, `${near} ${far}`);
  assert.ok(Math.abs(hang.of('plank1').y) < 0.01, 'the other plank stays put');
  f.groundId = null;
  run(hang, game, 300);
  assert.ok(Math.abs(hang.of('plank0').y) < 0.2);
});

test('landing hard bounces it further than standing does', () => {
  const f = rider({ vy: 14 });
  const game = world(f);
  const hang = new Hang();
  run(hang, game, 2);
  f.groundId = 'plank0';
  f.vy = 0;
  let deepest = 0;
  for (let i = 0; i < 40; i++) {
    hang.step(game);
    deepest = Math.max(deepest, hang.of('plank0').y);
  }
  assert.ok(deepest > HANG.plank.sag * 1.7, `${deepest}`);
  assert.ok(deepest <= HANG.maxDip);
});

test('a blow swings the bundle away from the nearest fighter, and only while it is hung', () => {
  const game = world(rider({ x: -60 }));
  const hang = new Hang();
  run(hang, game, 5);
  const still = createSiteState();
  game.site.load.hp -= 6;
  run(hang, game, 25);
  assert.ok(hang.of('load').x > 8, `${hang.of('load').x}`);
  assert.equal(game.site.load.x, still.load.x, 'the fight itself never moves');
  game.site.load.state = 'falling';
  run(hang, game, 1);
  assert.deepEqual(hang.of('load'), { x: 0, y: 0, lean: 0 });
  assert.deepEqual(hang.under('load', 0), { x: 0, y: 0 });
});

test('a blast swings them outward, and nothing ever swings far', () => {
  const game = world();
  const hang = new Hang();
  run(hang, game, 2);
  for (let i = 0; i < 6; i++) hang.step(game, [{ type: 'boom', x: 0, y: 0 }]);
  run(hang, game, 25);
  assert.ok(hang.of('plank0').x < 0);
  assert.ok(hang.of('plank1').x > 0);
  for (const id of ['plank0', 'plank1', 'load']) assert.ok(Math.abs(hang.of(id).x) <= HANG.maxSwing);
});
