// Projectiles: spawning from a move, flight, bounces, hits, shields, clanks, fizzles.
import assert from 'node:assert/strict';
import test from 'node:test';

import { MOVES, PROJECTILES } from '../js/config.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { Projectile } from '../js/projectile.js';
import { createStage } from '../js/stage.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });
const SPECIAL = input({ special: true, specialPressed: true });
const BALL = PROJECTILES.ball;

function stepUntil(game, check, frames = NO_INPUT, limit = 400) {
  for (let i = 0; i < limit; i++) {
    game.step(frames);
    const r = check();
    if (r) return r;
  }
  throw new Error(`condition not reached in ${limit} steps`);
}

test('the neutral special throws a ball on its spawn frame, with a deterministic id', () => {
  const game = new Game({ opponent: null });
  const p = game.fighter;
  p.facing = -1;
  game.step(SPECIAL);
  const ev = stepUntil(game, () => game.events.find((e) => e.type === 'projectile'));
  const spawn = MOVES.nspecial.spawn[0];
  assert.equal(p.stateFrame, spawn.frame);
  assert.equal(ev.id, 'proj0');
  assert.equal(ev.owner, 'player');
  const [ball] = game.projectiles;
  assert.equal(ball.kind, 'ball');
  assert.equal(ball.x, p.x - spawn.x, 'mirrored by facing');
  assert.equal(ball.vx, -spawn.vx);
  stepUntil(game, () => p.state === 'idle');
  game.step(SPECIAL);
  const second = stepUntil(game, () => game.events.find((e) => e.type === 'projectile'));
  assert.equal(second.id, 'proj1');
});

test('a ball arcs, bounces off the floor a few times and fizzles', () => {
  const stage = createStage();
  const events = [];
  const ball = new Projectile({ id: 'b', kind: 'ball', owner: 'x', x: 0, y: -100, vx: 0, vy: 0 });
  let bounces = 0;
  for (let i = 0; i < BALL.lifetime && !ball.dead; i++) {
    ball.step(stage, events);
    assert.ok(ball.y + ball.h / 2 <= stage.byId.main.top + 1e-9, 'never sinks into the floor');
    bounces = events.filter((e) => e.type === 'projbounce').length;
  }
  assert.equal(bounces, BALL.bounces);
  assert.ok(ball.dead);
  assert.equal(events.at(-1).type, 'fizzle');
});

test('a projectile runs out after its lifetime and is removed from the game', () => {
  const game = new Game({ opponent: null });
  game.projectiles.push(new Projectile({ id: 'x', kind: 'ball', owner: 'nobody', x: 0, y: -300, vx: 0, vy: 0, def: { ...BALL, gravity: 0, lifetime: 10 } }));
  for (let i = 0; i < 9; i++) game.step(NO_INPUT);
  assert.equal(game.projectiles.length, 1);
  game.step(NO_INPUT);
  assert.equal(game.projectiles.length, 0);
  assert.ok(game.events.some((e) => e.type === 'fizzle'));
});

test('a ball hits the dummy (credited to its owner) and is gone; it never hits its owner', () => {
  const game = new Game({ opponent: 'dummy' });
  const p = game.fighter;
  const d = game.dummy;
  p.placeOnGround(d.x - 90, game.stage.byId.main);
  p.facing = 1;
  game.step(SPECIAL);
  const hit = stepUntil(game, () => game.events.find((e) => e.type === 'hit'));
  assert.equal(hit.id, 'dummy');
  assert.equal(hit.by, 'player');
  assert.equal(hit.projectile, 'proj0');
  assert.equal(d.percent, BALL.damage);
  assert.equal(d.state, 'hitstun');
  assert.ok(d.vx > 0, 'sent the way the ball travels');
  assert.equal(game.projectiles.length, 0, 'used up');
  assert.equal(p.hitpause, 0, 'the thrower does not freeze');

  // Own ball dropped right on the thrower: nothing.
  const g2 = new Game({ opponent: null });
  g2.projectiles.push(new Projectile({ id: 'own', kind: 'ball', owner: 'player', x: 0, y: -40, vx: 0, vy: 0 }));
  for (let i = 0; i < 20; i++) g2.step(NO_INPUT);
  assert.equal(g2.fighter.percent, 0);
});

test('a shield blocks a projectile and destroys it; intangible and invincible fighters are skipped', () => {
  const game = new Game({ opponent: 'dummy' });
  const d = game.dummy;
  game.fighter.placeOnGround(-300, game.stage.byId.main);
  game.projectiles.push(new Projectile({ id: 'b', kind: 'ball', owner: 'player', x: d.x - 60, y: -40, vx: 6, vy: 0, def: { ...BALL, gravity: 0 } }));
  const block = stepUntil(game, () => game.events.find((e) => e.type === 'shieldhit'), [NO_INPUT, input({ shield: true, shieldPressed: true })]);
  assert.equal(block.projectile, 'b');
  assert.equal(d.percent, 0);
  assert.equal(game.projectiles.length, 0);

  const g2 = new Game({ opponent: 'dummy' });
  g2.fighter.placeOnGround(-300, g2.stage.byId.main);
  g2.dummy.invincible = 100;
  g2.projectiles.push(new Projectile({ id: 'b', kind: 'ball', owner: 'player', x: g2.dummy.x - 60, y: -40, vx: 6, vy: 0, def: { ...BALL, gravity: 0, bounces: 0 } }));
  for (let i = 0; i < 30; i++) g2.step(NO_INPUT);
  assert.equal(g2.dummy.percent, 0, 'passed through');
});

test('projectiles of different owners clank and both vanish; the same owner\'s pass through each other', () => {
  const game = new Game({ opponent: null });
  const flat = { ...BALL, gravity: 0 };
  game.projectiles.push(
    new Projectile({ id: 'a', kind: 'ball', owner: 'p1', x: -100, y: -200, vx: 5, vy: 0, def: flat }),
    new Projectile({ id: 'b', kind: 'ball', owner: 'p2', x: 100, y: -200, vx: -5, vy: 0, def: flat }),
  );
  const clank = stepUntil(game, () => game.events.find((e) => e.type === 'clank'));
  assert.deepEqual([clank.id, clank.other], ['a', 'b']);
  assert.equal(game.projectiles.length, 0);

  const g2 = new Game({ opponent: null });
  g2.projectiles.push(
    new Projectile({ id: 'a', kind: 'ball', owner: 'p1', x: -100, y: -200, vx: 5, vy: 0, def: flat }),
    new Projectile({ id: 'b', kind: 'ball', owner: 'p1', x: 100, y: -200, vx: -5, vy: 0, def: flat }),
  );
  for (let i = 0; i < 60; i++) g2.step(NO_INPUT);
  assert.equal(g2.projectiles.length, 2);
});

test('a projectile that leaves the blast zone is removed; the game stays JSON-serialisable', () => {
  const game = new Game({ opponent: null });
  game.projectiles.push(new Projectile({ id: 'far', kind: 'ball', owner: 'p', x: 990, y: -500, vx: 20, vy: 0, def: { ...BALL, gravity: 0 } }));
  game.step(NO_INPUT);
  assert.equal(game.projectiles.length, 0);
  game.step(SPECIAL);
  for (let i = 0; i < 20; i++) game.step(NO_INPUT);
  const copy = JSON.parse(JSON.stringify(game));
  assert.equal(copy.projectiles.length, 1);
  assert.equal(copy.projectiles[0].kind, 'ball');
});
