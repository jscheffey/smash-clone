// Fighters take up room on the breakable stages (makeRoom in js/demolition/bodies.js), and in the picture
// they pass in front of or behind each other, not through (js/demolition/passing.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_INPUT } from '../js/input.js';
import { ELBOW } from '../js/demolition/bodies.js';
import { siteGame } from '../js/demolition/match.js';
import { PASSING, asides } from '../js/demolition/passing.js';
import { QUIET } from '../js/demolition/practice.js';
import { airportGame } from '../js/airport/match.js';

function pair(first, second, xa, xb, make = siteGame) {
  const game = make({ pace: 'slower', seed: 1, countdownFrames: 0, squeezeStart: null, ...(make === siteGame && { times: QUIET }), lineup: [first, second].map((character) => ({ kind: 'player', character })) });
  const floor = [...game.stage.solids].filter((s) => s.left < 0 && s.right > 0).sort((a, b) => a.top - b.top)[0];
  const [a, b] = game.fighters;
  a.placeOnGround(xa, floor);
  b.placeOnGround(xb, floor);
  a.facing = 1;
  b.facing = -1;
  const step = (n, input = NO_INPUT) => {
    for (let i = 0; i < n; i++) game.step([input, NO_INPUT]);
  };
  const room = ((a.p.ecbWidth + b.p.ecbWidth) / 2) * ELBOW.room;
  return { game, a, b, step, room, floor };
}

for (const [name, make] of [['the Demolition Site', siteGame], ['the Airport', airportGame]]) {
  test(`${name}: two standing in much the same spot ease apart, the heavier one less`, () => {
    const { a, b, step, room } = pair('brawler', 'kettle', -90, -88, make);
    step(30);
    assert.ok(b.x - a.x > room * 0.9, `${(b.x - a.x).toFixed(1)} apart, of ${room}`);
    assert.ok(-90 - a.x > (b.x + 88) * 1.3, 'Chud gave more than Juice Boy');
    const was = [a.x, b.x];
    step(60);
    assert.ok(Math.abs(a.x - was[0]) < 1.5 && Math.abs(b.x - was[1]) < 1.5, 'and then they stand still');
  });
}

test('nobody is pushed off the end of the floor, or into a wall: the other one gives all the way', () => {
  const s = pair('brawler', 'kettle', 0, 0);
  s.game.site.wallL.fill(0);
  s.game.stage.sync(s.game.site);
  const floor = s.game.stage.byId.deck0;
  s.a.placeOnGround(floor.left + 2, floor);
  s.b.placeOnGround(floor.left + 6, floor);
  s.step(60);
  assert.ok(s.a.grounded && s.a.x >= floor.left, `at ${s.a.x}, the floor from ${floor.left}`);
  assert.ok(s.b.x - s.a.x > s.room * 0.9);

  const t = pair('brawler', 'kettle', 0, 0);
  const wall = t.game.stage.solids.find((p) => p.kind === 'wall' && p.left > 0 && p.bottom >= -1);
  t.b.placeOnGround(wall.left - t.b.p.ecbWidth / 2, t.game.stage.byId.deck0);
  t.a.placeOnGround(t.b.x - 8, t.game.stage.byId.deck0);
  t.step(60);
  assert.ok(t.b.x <= wall.left - t.b.p.ecbWidth / 2 + 0.01, 'not into the wall');
  assert.ok(t.b.x - t.a.x > t.room * 0.9);
});

test('a run still gets past somebody, and hits, holds and jumps are left alone', () => {
  const { a, b, step } = pair('brawler', 'kettle', -70, 0);
  step(60, { ...NO_INPUT, dirX: 1 });
  assert.ok(a.x > b.x + 40, `${a.x} and ${b.x}`);

  const s = pair('brawler', 'kettle', 0, 6);
  s.b.applyHit({ vx: 0, vy: 0, hitstun: 30, facing: -1 });
  const x = s.a.x;
  s.step(5);
  assert.equal(s.a.x, x);
});

test('crossing in the picture: the smaller one in front, further round the closer they are', () => {
  const { game, a, b } = pair('brawler', 'kettle', 0, 10);
  const all = asides(game.fighters);
  assert.ok(all[a.id] > 8 && all[b.id] < -8);
  assert.ok(all[a.id] - all[b.id] <= PASSING.most * 2);
  a.x = -50;
  const some = asides(game.fighters);
  assert.ok(some[a.id] > 0 && some[a.id] < all[a.id]);
  a.x = -120;
  assert.deepEqual(asides(game.fighters), { [a.id]: 0, [b.id]: 0 });
  a.x = 0;
  a.y = -140; // well over the other's head
  assert.deepEqual(asides(game.fighters), { [a.id]: 0, [b.id]: 0 });
});

test('whoever has their hands full stays on the plane, and so do two in a grab', () => {
  const { game, a, b } = pair('brawler', 'kettle', 0, 10);
  b.carry = 'block1';
  const all = asides(game.fighters);
  assert.equal(all[b.id], 0);
  assert.ok(all[a.id] > 20, 'the other goes all the way round');
  b.carry = null;
  b.holding = a.id;
  a.grabbedBy = b.id;
  assert.deepEqual(asides(game.fighters), { [a.id]: 0, [b.id]: 0 });
});
