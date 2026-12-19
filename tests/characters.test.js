// Data-driven characters, self-hits and hits that land on the same frame.
import assert from 'node:assert/strict';
import test from 'node:test';

import { normaliseMoves, resolveHits } from '../js/combat.js';
import { CHARACTERS, COMBAT, FIGHTER, makeCharacter, MOVES } from '../js/config.js';
import { Fighter } from '../js/fighter.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { createStage } from '../js/stage.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });
const ATTACK = input({ attack: true, attackPressed: true });
const RIGHT = input({ dirX: 1, right: true });

// A heavier, slower character that hits harder: nothing but new numbers.
const HEAVY = makeCharacter(CHARACTERS.brawler, {
  name: 'Heavy',
  runSpeed: 5,
  gravity: 0.95,
  fullHopVelocity: 15,
  moves: { jab: { damage: 6, baseKnockback: 6 }, nair: { hitbox: { x: 0, y: -40, w: 120, h: 96 } } },
});

/** A fighter standing on the main platform at x, mid-jab on its first active frame. */
function jabbing(id, x, facing, character = 'brawler') {
  const f = new Fighter({ id, kind: 'dummy', character });
  f.placeOnGround(x, createStage().byId.main);
  f.facing = facing;
  f.step(ATTACK, createStage());
  while (!f.hitboxRect()) f.step(NO_INPUT, createStage());
  return f;
}

test('makeCharacter changes only what is listed, and leaves the base alone', () => {
  assert.equal(HEAVY.runSpeed, 5);
  assert.equal(HEAVY.airSpeed, FIGHTER.airSpeed, 'unlisted stats come from the base');
  assert.equal(HEAVY.moves.jab.damage, 6);
  assert.equal(HEAVY.moves.jab.startup, MOVES.jab.startup, 'unlisted move numbers come from the base');
  assert.equal(HEAVY.moves.nair.damage, MOVES.nair.damage);
  assert.equal(HEAVY.moves.nair.hitbox.w, 120);
  assert.equal(MOVES.jab.damage, 3, 'the base is not changed');
  assert.equal(FIGHTER.runSpeed, 8);
});

test('a game can give each slot its own character, by name or as an object', () => {
  const game = new Game({ characters: ['brawler', HEAVY] });
  const [p, d] = game.fighters;
  assert.equal(p.p, CHARACTERS.brawler);
  assert.equal(d.p, HEAVY);
  assert.equal(d.moves, normaliseMoves(HEAVY.moves), 'its own moves, normalised');
  assert.throws(() => new Fighter({ character: 'nobody' }), RangeError);

  // The heavy runs slower and falls faster.
  const race = new Game({ players: 2, characters: [CHARACTERS.brawler, HEAVY] });
  for (let i = 0; i < 30; i++) race.step([RIGHT, RIGHT]);
  assert.equal(race.fighters[0].vx, FIGHTER.runSpeed);
  assert.equal(race.fighters[1].vx, HEAVY.runSpeed);
});

test("a character's moves are its own: the heavy's jab does the heavy's damage", () => {
  for (const [character, damage] of [['brawler', 3], [HEAVY, 6]]) {
    const game = new Game({ characters: [character] });
    const p = game.fighter;
    p.placeOnGround(game.dummy.x - 50, game.stage.byId.main);
    p.facing = 1;
    game.step(ATTACK);
    for (let i = 0; i < 20 && !game.events.some((e) => e.type === 'hit'); i++) game.step(NO_INPUT);
    assert.equal(game.dummy.percent, damage, `${character.name ?? character}`);
  }
});

test('a fighter never hits itself with any move', () => {
  const game = new Game({ opponent: null });
  const p = game.fighter;
  const seen = new Set();
  const check = () => {
    if (p.hitboxRect()) seen.add(p.moveId);
    assert.ok(!game.events.some((e) => e.type === 'hit'), 'no hit event');
    assert.equal(p.percent, 0);
    assert.notEqual(p.state, 'hitstun');
  };
  game.step(ATTACK); // jab on the ground, its hitbox right next to its own hurtbox
  for (let i = 0; i < 30; i++) game.step(NO_INPUT), check();
  game.step(input({ jump: true, jumpPressed: true }));
  for (let i = 0; i < 6; i++) game.step(input({ jump: true }));
  game.step(ATTACK); // neutral aerial: its hitbox covers its whole body
  for (let i = 0; i < 30; i++) game.step(NO_INPUT), check();
  assert.deepEqual([...seen].sort(), ['jab', 'nair'], 'both hitboxes came out');
});

test('two fighters in the same spot trading aerials hit only each other, once each', () => {
  const game = new Game({ players: 2 });
  const [a, b] = game.fighters;
  a.respawn(0, -100);
  b.respawn(0, -100);
  game.step([ATTACK, ATTACK]);
  const hits = [];
  for (let i = 0; i < 30; i++) {
    game.step([NO_INPUT, NO_INPUT]);
    hits.push(...game.events.filter((e) => e.type === 'hit'));
  }
  assert.deepEqual(hits.map((h) => `${h.by}>${h.id}`).sort(), ['p1>p2', 'p2>p1']);
  assert.deepEqual([a.percent, b.percent], [MOVES.nair.damage, MOVES.nair.damage]);
  assert.equal(hits[0].strength, hits[1].strength, 'an even trade');
});

test('two attackers hitting one victim on the same frame: all the damage, the strongest launch', () => {
  const run = (order) => {
    const victim = new Fighter({ id: 'v', kind: 'dummy' });
    victim.placeOnGround(0, createStage().byId.main);
    victim.percent = 20;
    const light = jabbing('light', -50, 1); // jabs from the left: sends right
    const heavy = jabbing('heavy', 50, -1, HEAVY); // jabs harder from the right: sends left
    const all = { light, heavy, victim };
    const events = [];
    resolveHits(order.map((id) => all[id]), events);
    return { victim, light, heavy, events };
  };
  const one = run(['light', 'heavy', 'victim']);
  const two = run(['victim', 'heavy', 'light']);
  const { victim } = one;

  assert.equal(victim.percent, 20 + MOVES.jab.damage + HEAVY.moves.jab.damage, 'both hits count');
  assert.equal(one.events.length, 2);
  assert.ok(victim.vx < 0, 'the heavy jab wins: launched left');
  const speed = HEAVY.moves.jab.baseKnockback + victim.percent * HEAVY.moves.jab.knockbackGrowth * COMBAT.growthScale;
  assert.ok(Math.abs(Math.hypot(victim.vx, victim.vy) - speed) < 1e-4, 'at the percent after both hits');
  for (const key of ['percent', 'vx', 'vy', 'hitstunFrames', 'hitpause', 'facing', 'state']) {
    assert.equal(two.victim[key], victim[key], `same ${key} whatever the slot order`);
  }
  assert.ok(one.light.hitpause > 0 && one.heavy.hitpause > 0, 'both attackers freeze');
  assert.ok(one.light.hitIds.includes('v') && one.heavy.hitIds.includes('v'));
});
