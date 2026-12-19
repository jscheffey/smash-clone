// The cosmetic ragdoll (js/ragdoll.js): driven by a real game, checked for sane, repeatable motion.
import assert from 'node:assert/strict';
import test from 'node:test';

import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { RAGDOLL, Ragdoll, torsoToWorld } from '../js/ragdoll.js';

const ATTACK = { ...NO_INPUT, attack: true, attackPressed: true };
const floorAt = (stage) => (x, y) => {
  let best = null;
  for (const s of [...stage.solids, ...stage.platforms]) {
    if (x >= s.left && x <= s.right && s.top >= y && (best === null || s.top < best)) best = s.top;
  }
  return best;
};

/** Player jabs the dummy; the renderer's wiring is copied: a hit starts the victim's ragdoll. */
function jabbed(percent) {
  const game = new Game();
  const p = game.fighter;
  const d = game.dummy;
  d.percent = percent;
  p.placeOnGround(d.x - 50, game.stage.byId.main);
  p.facing = 1;
  const r = new Ragdoll();
  const step = (inp = NO_INPUT) => {
    game.step(inp);
    for (const e of game.events) {
      if (e.type === 'hit' && e.id === 'dummy') r.hit(d, e.dir, e.strength);
      if (e.type === 'bounce' && e.id === 'dummy') r.bounce(e.strength);
    }
    r.step(d, floorAt(game.stage));
  };
  step(ATTACK);
  while (!r.active) step();
  return { game, d, r, step };
}

test('a hit starts the ragdoll, frozen through hit-pause, then spinning the launch way', () => {
  const { d, r, step } = jabbed(80);
  assert.ok(r.omega > 0, 'spins clockwise for a launch to the right');
  while (d.hitpause > 0) {
    step();
    assert.equal(r.theta, 0, 'still during hit-pause');
  }
  for (let i = 0; i < 6; i++) step();
  assert.ok(r.theta > 0.3, `tumbling (theta ${r.theta})`);
  assert.equal(r.cx, d.x, 'the torso follows the simulated fighter');
  assert.equal(r.cy, d.y + RAGDOLL.centreY);
});

test('limbs stay attached at their lengths and never sink into the floor', () => {
  const { game, d, r, step } = jabbed(120);
  const floor = floorAt(game.stage);
  for (let i = 0; i < 240 && r.active; i++) {
    step();
    if (!r.active) break;
    for (const l of r.limbs) {
      const [ax, ay] = torsoToWorld(r.cx, r.cy, r.theta, r.facing, l.anchor);
      assert.ok(Math.abs(Math.hypot(l.x - ax, l.y - ay) - l.length) < 1e-6, `${l.name} length`);
      const top = floor(l.x, r.cy);
      if (top !== null) assert.ok(l.y <= top + 4, `${l.name} at most a hair under the floor`);
    }
    assert.ok(Number.isFinite(r.theta));
  }
  assert.ok(d);
});

test('it lies flat while skidding in hitstun and stands back up when hitstun ends', () => {
  // A flat 0° launch keeps the dummy on the ground, skidding.
  const { game, d, r, step } = jabbed(0);
  game.dummy.applyHit({ vx: 6, vy: 0, hitstun: 50, facing: -1 });
  r.omega = 0.2;
  for (let i = 0; i < 30; i++) step();
  assert.equal(d.state, 'hitstun');
  assert.ok(d.grounded);
  assert.ok(Math.abs(Math.abs(Math.sin(r.theta)) - 1) < 0.05, `lying flat (theta ${r.theta})`);
  for (let i = 0; i < 80 && r.active; i++) step();
  assert.notEqual(d.state, 'hitstun');
  assert.equal(r.active, false, 'back upright and handed back to the normal drawing');
  assert.equal(r.theta, 0);
});

test('the same fight gives the same ragdoll motion', () => {
  const run = () => {
    const { r, step } = jabbed(100);
    for (let i = 0; i < 90; i++) step();
    return JSON.stringify(r);
  };
  assert.equal(run(), run());
});
