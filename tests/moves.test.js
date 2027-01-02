// Move system v2: input slots, up and jump together, charge, several hitboxes, motion, landing lag, helpless,
// armor, onLand, fast-fall, weight and the up/special input actions.
import assert from 'node:assert/strict';
import test from 'node:test';

import { hitKey, launchSpeed, normaliseMove, weightFactor } from '../js/combat.js';
import { CHARACTERS, COMBAT, FIGHTER, makeCharacter, MOVES } from '../js/config.js';
import { Fighter } from '../js/fighter.js';
import { Game } from '../js/game.js';
import { InputState, NO_INPUT } from '../js/input.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });
const ATTACK = (fields = {}) => input({ attack: true, attackPressed: true, ...fields });
const SPECIAL = (fields = {}) => input({ special: true, specialPressed: true, ...fields });
const UP = { dirY: -1, up: true };
const DOWN = { dirY: 1, down: true };

/** Player `gap` wu left of the dummy (at x 160), facing it. */
function duel({ gap = 50, ...options } = {}) {
  const game = new Game({ opponent: 'dummy', ...options });
  const p = game.fighter;
  const d = game.dummy;
  p.placeOnGround(d.x - gap, game.stage.byId.main);
  p.facing = 1;
  return { game, p, d };
}

function run(game, n, frames = NO_INPUT) {
  for (let i = 0; i < n; i++) game.step(typeof frames === 'function' ? frames(i) : frames);
}

function stepUntil(game, check, frames = NO_INPUT, limit = 300) {
  for (let i = 0; i < limit; i++) {
    game.step(typeof frames === 'function' ? frames(i) : frames);
    const r = check();
    if (r) return r;
  }
  throw new Error(`condition not reached in ${limit} steps`);
}

/** The player airborne high above the stage, falling slowly, facing right. */
function airborne(game, y = -400) {
  const p = game.fighter;
  p.respawn(0, y);
  p.facing = 1;
  return p;
}

test('InputState: up and special are actions; dirY is -1/0/1 and the last pressed wins', () => {
  const s = new InputState();
  s.set('keyboard', 'up', true);
  s.set('keyboard', 'special', true);
  let f = s.sample();
  assert.deepEqual([f.dirY, f.up, f.upPressed, f.special, f.specialPressed], [-1, true, true, true, true]);
  f = s.sample();
  assert.deepEqual([f.upPressed, f.specialPressed], [false, false]);
  s.set('keyboard', 'down', true);
  assert.equal(s.sample().dirY, 1, 'down pressed last wins');
  s.set('keyboard', 'down', false);
  assert.equal(s.sample().dirY, -1);
  s.set('keyboard', 'up', false);
  assert.equal(s.sample().dirY, 0);
  for (const key of Object.keys(NO_INPUT)) assert.ok(key in f, `the frame has ${key}`);
});

test('ground attacks: jab, side (turns around), up and down; a buffered attack beats a drop-through', () => {
  const cases = [
    [ATTACK(), 'jab', 1],
    [ATTACK({ dirX: -1 }), 'side', -1],
    [ATTACK(UP), 'up', 1],
    [ATTACK(DOWN), 'down', 1],
    [ATTACK({ ...UP, dirX: -1 }), 'up', 1], // up/down beat left/right and don't turn
  ];
  for (const [frame, move, facing] of cases) {
    const { game, p } = duel();
    game.step(frame);
    assert.equal(p.state, 'attack');
    assert.equal(p.moveId, move);
    assert.equal(p.facing, facing, `${move} facing`);
  }
  const { game, p } = duel();
  p.placeOnGround(180, game.stage.byId.right);
  game.step(ATTACK({ ...DOWN, downPressed: true }));
  assert.equal(p.moveId, 'down');
  assert.equal(p.groundId, 'right', 'did not drop through');
});

test('aerials: nair, fair (toward facing), bair (away, no turn), uair, dair', () => {
  for (const [fields, move] of [
    [{}, 'nair'],
    [{ dirX: 1 }, 'fair'],
    [{ dirX: -1 }, 'bair'],
    [UP, 'uair'],
    [DOWN, 'dair'],
  ]) {
    const game = new Game({ opponent: null });
    const p = airborne(game);
    game.step(ATTACK(fields));
    assert.equal(p.moveId, move);
    assert.equal(p.facing, 1, `${move} does not turn`);
    assert.ok(p.attackAerial);
  }
});

test('up only aims: alone it does nothing on the ground or in the air, with a button it is the up move', () => {
  const { game, p } = duel();
  for (let i = 0; i < 20; i++) game.step(input({ ...UP, upPressed: i === 0 }));
  assert.equal(p.state, 'idle');
  game.step(ATTACK(UP));
  assert.equal(p.moveId, 'up');
  assert.ok(p.grounded);
  const b = duel();
  b.game.step(SPECIAL(UP));
  assert.equal(b.p.moveId, 'uspecial');

  const air = new Game({ opponent: null });
  const f = airborne(air);
  air.step(input({ ...UP, upPressed: true }));
  assert.equal(f.airJumpsLeft, FIGHTER.airJumps, 'no double jump');
  air.step(ATTACK(UP));
  assert.equal(f.moveId, 'uair');
});

test('a jump press always jumps, up or not: with an attack the up aerial comes out of it', () => {
  const upOffTheGround = (...frames) => {
    const { game, p } = duel();
    for (const f of frames) game.step(f);
    assert.equal(p.state, 'jumpsquat');
    for (let i = 0; i < 10 && p.grounded; i++) game.step(input({ ...UP, jump: true }));
    assert.ok(!p.grounded);
    for (let i = 0; i < 3 && p.state === 'air'; i++) game.step(input({ ...UP, jump: true }));
    return p;
  };
  assert.equal(upOffTheGround(ATTACK({ ...UP, jump: true, jumpPressed: true })).moveId, 'uair', 'all at once');
  assert.equal(upOffTheGround(input({ jump: true, jumpPressed: true }), ATTACK({ ...UP, jump: true })).moveId, 'uair', 'the attack a step later');
  assert.equal(upOffTheGround(SPECIAL({ ...UP, jump: true, jumpPressed: true })).moveId, 'uspecial', 'the special too');

  // In the air it is the double jump, then the attack.
  const game = new Game({ opponent: null });
  const p = airborne(game);
  game.step(ATTACK({ ...UP, jump: true, jumpPressed: true }));
  assert.equal(p.airJumpsLeft, FIGHTER.airJumps - 1);
  game.step(input({ ...UP, jump: true }));
  assert.equal(p.moveId, 'uair');
  // But the way home comes first: the jump would only be wasted under it.
  const home = new Game({ opponent: null });
  const q = airborne(home);
  home.step(SPECIAL({ ...UP, jump: true, jumpPressed: true }));
  assert.equal(q.moveId, 'uspecial');
  assert.equal(q.airJumpsLeft, FIGHTER.airJumps, 'kept the double jump');
});

test('specials by direction; the side special turns; a missing special does nothing', () => {
  for (const [fields, move, facing] of [
    [{}, 'nspecial', 1],
    [{ dirX: -1 }, 'sspecial', -1],
    [UP, 'uspecial', 1],
    [DOWN, 'dspecial', 1],
  ]) {
    const { game, p } = duel();
    game.step(SPECIAL(fields));
    assert.equal(p.moveId, move);
    assert.equal(p.facing, facing);
  }
  const bare = makeCharacter(CHARACTERS.brawler, { moveset: { nspecial: undefined } });
  const { game, p } = duel({ characters: [bare] });
  game.step(SPECIAL());
  assert.equal(p.state, 'idle', 'nothing happens');
  assert.equal(p.specialBuffer, 0, 'the press is eaten');
});

test('a minimal moveset falls back: side/up/down → jab, every aerial → nair, legacy ground/air keys', () => {
  const minimal = { ...CHARACTERS.brawler, moveset: { ground: 'jab', air: 'nair' } };
  const f = new Fighter({ character: minimal });
  for (const slot of ['jab', 'side', 'up', 'down']) assert.equal(f.moveIdFor(slot), 'jab', slot);
  for (const slot of ['nair', 'fair', 'bair', 'uair', 'dair']) assert.equal(f.moveIdFor(slot), 'nair', slot);
  assert.equal(f.moveIdFor('nspecial'), null);
  assert.equal(f.moveIdFor('uspecialAir'), null);
  const game = new Game({ characters: [minimal], opponent: null });
  game.step(ATTACK({ dirX: 1 }));
  assert.equal(game.fighter.moveId, 'jab');
});

test('normaliseMove: the old and new forms give one shape, and config is never changed', () => {
  const jab = normaliseMove(MOVES.jab);
  assert.equal(jab.hitboxes.length, 1);
  assert.deepEqual(jab.hitboxes[0].frames, [MOVES.jab.startup, MOVES.jab.startup + MOVES.jab.active]);
  assert.equal(jab.hitboxes[0].damage, MOVES.jab.damage);
  assert.equal(jab.frames, MOVES.jab.startup + MOVES.jab.active + MOVES.jab.recovery);
  assert.equal(MOVES.jab.hitboxes, undefined, 'the config object is left alone');
  assert.equal(normaliseMove(MOVES.jab), jab, 'cached');
  assert.equal(normaliseMove(jab), jab, 'idempotent');

  const fair = normaliseMove(MOVES.fair);
  assert.equal(fair.startup, 7);
  assert.equal(fair.frames, MOVES.fair.frames);
  assert.equal(fair.hitboxes[1].damage, 6, 'a hitbox override');
  assert.equal(fair.hitboxes[0].damage, MOVES.fair.damage, 'the move-level default');
  assert.equal(MOVES.fair.hitboxes[0].damage, undefined);

  const ns = normaliseMove(MOVES.nspecial);
  assert.equal(ns.hitboxes.length, 0);
  assert.equal(ns.startup, MOVES.nspecial.spawn[0].frame);
});

test('charge: holding attack pauses the strong at charge.at, up to max frames, and hits harder', () => {
  const side = normaliseMove(MOVES.side);
  const hitAfter = (holdFrames) => {
    const { game, p, d } = duel({ gap: 40 });
    game.step(ATTACK({ dirX: 1 }));
    let charged = false;
    for (let i = 0; i < 200; i++) {
      game.step(input({ attack: i < holdFrames }));
      if (game.events.some((e) => e.type === 'chargestart')) charged = true;
      const hit = game.events.find((e) => e.type === 'hit');
      if (hit) return { hit, p, d, charged, step: i };
    }
    throw new Error('no hit');
  };
  const tap = hitAfter(0);
  assert.equal(tap.charged, false);
  assert.equal(tap.d.percent, side.hitboxes[0].damage);
  assert.equal(tap.p.charge, 0);

  const half = hitAfter(side.charge.at + side.charge.max / 2);
  assert.ok(half.charged, 'chargestart event');
  assert.ok(half.step > tap.step + side.charge.max / 2 - 2, 'the move waited while held');

  const full = hitAfter(500);
  assert.equal(full.p.charge, side.charge.max, 'stops charging at max');
  assert.ok(Math.abs(full.d.percent - side.hitboxes[0].damage * side.charge.mul) < 1e-9, 'damage × mul');
  assert.ok(full.hit.strength > half.hit.strength && half.hit.strength > tap.hit.strength);
});

test('several hitboxes: the first listed wins on the same frame (sweet spot), groups hit separately', () => {
  // Fair: the foot (sweet) and the knee (sour) are both out; a target touching both gets the foot.
  const game = new Game({ opponent: 'dummy' });
  const p = airborne(game, -300);
  const d = game.dummy;
  const fair = normaliseMove(MOVES.fair);
  d.respawn(p.x + 40, -300);
  game.step([ATTACK({ dirX: 1 }), NO_INPUT]);
  const hit = stepUntil(game, () => game.events.find((e) => e.type === 'hit'), [NO_INPUT, NO_INPUT]);
  assert.ok(hit);
  assert.equal(d.percent, fair.hitboxes[0].damage);

  // Uspecial: four groups, each hits once.
  const u = duel({ gap: 20 });
  u.game.step(SPECIAL(UP));
  let hits = 0;
  for (let i = 0; i < 60; i++) {
    u.game.step(NO_INPUT);
    hits += u.game.events.filter((e) => e.type === 'hit').length;
  }
  const us = normaliseMove(MOVES.uspecial);
  assert.ok(hits >= 3 && hits <= us.hitboxes.length, `multi-hit: ${hits} hits`);
  assert.ok(u.p.hitIds.includes(hitKey('dummy', 1)));
});

test('motion: the side special dashes forward; the up special rises about 180 wu then is helpless', () => {
  const { game, p } = duel({ gap: 300 });
  const x0 = p.x;
  game.step(SPECIAL({ dirX: 1 }));
  run(game, 30);
  assert.ok(p.x - x0 > 50, `dashed ${p.x - x0} wu`);

  const g = new Game({ opponent: null });
  const f = g.fighter;
  g.step(SPECIAL(UP));
  let top = 0;
  stepUntil(g, () => {
    top = Math.min(top, f.y);
    return f.state === 'helpless';
  });
  assert.ok(-top > 160 && -top < 200, `rose ${-top} wu`);
  // Helpless: jump, attack, special and shield do nothing, drift still works.
  const vx = f.vx;
  g.step(input({ jump: true, jumpPressed: true, attack: true, attackPressed: true, special: true, specialPressed: true, shield: true, shieldPressed: true, dirX: 1 }));
  assert.equal(f.state, 'helpless');
  assert.ok(f.vx > vx, 'drifts');
  stepUntil(g, () => f.grounded);
  assert.equal(f.state, 'landing');
  assert.equal(f.landingFrames, FIGHTER.helplessLandFrames);
  run(g, FIGHTER.helplessLandFrames);
  assert.equal(f.state, 'idle');
});

test('landing lag: an aerial landing uses its landingLag; no actions until it is over', () => {
  const game = new Game({ opponent: null });
  const p = game.fighter;
  p.respawn(0, -30);
  game.step(ATTACK({ dirX: 1 }));
  assert.equal(p.moveId, 'fair');
  stepUntil(game, () => p.grounded);
  assert.equal(p.state, 'landing');
  assert.equal(p.landingFrames, MOVES.fair.landingLag);
  game.step(input({ dirX: 1 }));
  assert.equal(p.state, 'landing', 'cannot run out of it');
  run(game, MOVES.fair.landingLag);
  assert.notEqual(p.state, 'landing');
});

test('onLand: the ground pound turns into its shockwave on touchdown', () => {
  const { game, p, d } = duel({ gap: 60 });
  game.step(SPECIAL(DOWN));
  assert.equal(p.moveId, 'dspecial');
  stepUntil(game, () => !p.grounded);
  stepUntil(game, () => p.grounded);
  assert.equal(p.moveId, 'dspecialLand');
  assert.equal(p.state, 'attack');
  stepUntil(game, () => game.events.some((e) => e.type === 'hit'));
  assert.equal(d.percent, MOVES.dspecialLand.damage);
  assert.ok(d.vy < 0, 'popped up');
});

test('armor: a weak hit during the armor window deals damage but does not launch', () => {
  const armored = makeCharacter(CHARACTERS.brawler, {
    moves: { side: { armor: [1, 20], armorMax: 10 } },
  });
  const game = new Game({ players: 2, characters: ['brawler', armored] });
  const [a, b] = game.fighters;
  a.placeOnGround(0, game.stage.byId.main);
  b.placeOnGround(40, game.stage.byId.main);
  a.facing = 1;
  b.facing = -1;
  game.step([NO_INPUT, ATTACK({ dirX: -1 })]); // b starts its armored strong (charging is fine)
  game.step([ATTACK(), input({ attack: true })]);
  const hit = stepUntil(game, () => game.events.find((e) => e.type === 'hit' && e.id === b.id), [NO_INPUT, input({ attack: true })]);
  assert.ok(hit.armored);
  assert.equal(b.percent, MOVES.jab.damage);
  assert.equal(b.state, 'attack', 'kept attacking');
  assert.ok(b.hitpause > 0 || b.frozen, 'still froze');
});

test('fast-fall: a fresh down press at or past the peak drops at fastFallSpeed until landing', () => {
  const game = new Game({ opponent: null });
  const p = game.fighter;
  game.step(input({ jump: true, jumpPressed: true }));
  stepUntil(game, () => p.state === 'air', input({ jump: true }));
  game.step(input({ ...DOWN, downPressed: true }));
  assert.equal(p.fastFalling, false, 'not while rising');
  stepUntil(game, () => p.vy >= 0);
  game.step(input({ ...DOWN, downPressed: true }));
  assert.ok(p.fastFalling);
  assert.equal(p.vy, FIGHTER.fastFallSpeed);
  assert.ok(game.events.some((e) => e.type === 'fastfall'));
  game.step(NO_INPUT);
  assert.equal(p.vy, FIGHTER.fastFallSpeed, 'capped at fastFallSpeed');
  stepUntil(game, () => p.grounded);
  assert.equal(p.fastFalling, false);
  assert.ok(FIGHTER.fastFallSpeed > FIGHTER.maxFallSpeed);
});

test('fast-fall works during an aerial and is cleared by a double jump and by a hit', () => {
  const game = new Game({ opponent: null });
  const p = airborne(game);
  run(game, 3);
  game.step(ATTACK({ ...DOWN, downPressed: true }));
  assert.equal(p.moveId, 'dair');
  assert.ok(p.fastFalling);
  const g2 = new Game({ opponent: null });
  const q = airborne(g2);
  run(g2, 3);
  g2.step(input({ ...DOWN, downPressed: true }));
  assert.ok(q.fastFalling);
  g2.step(input({ jump: true, jumpPressed: true }));
  assert.equal(q.fastFalling, false);
  q.fastFalling = true;
  q.applyHit({ vx: 1, vy: -1, hitstun: 10, facing: 1 });
  assert.equal(q.fastFalling, false);
});

test('weight: heavier fighters fly slower (× 200 / (100 + weight))', () => {
  assert.equal(weightFactor(100), 1);
  assert.ok(Math.abs(weightFactor(150) - 0.8) < 1e-9);
  const hit = { baseKnockback: 5, knockbackGrowth: 0.1 };
  assert.ok(Math.abs(launchSpeed(hit, 50) - (5 + 5 * COMBAT.growthScale)) < 1e-9);
  assert.ok(Math.abs(launchSpeed(hit, 50, { weight: 150 }) - 0.8 * (5 + 5 * COMBAT.growthScale)) < 1e-9);
  const heavy = makeCharacter(CHARACTERS.brawler, { weight: 150 });
  const strength = (victim) => {
    const { game } = duel({ characters: ['brawler', victim] });
    game.step(ATTACK());
    return stepUntil(game, () => game.events.find((e) => e.type === 'hit')).strength;
  };
  assert.ok(Math.abs(strength(heavy) - strength('brawler') * 0.8) < 1e-9);
});

test('a scripted game with every new move is deterministic', () => {
  const script = (i) => {
    const k = Math.floor(i / 40) % 8;
    const press = i % 40 === 0;
    const dir = [{}, { dirX: 1 }, UP, DOWN][k % 4];
    if (!press) return input({ ...dir, attack: k < 4 && i % 40 < 20 });
    return k < 4 ? ATTACK(dir) : SPECIAL(dir);
  };
  const play = () => {
    const { game } = duel({ gap: 60 });
    run(game, 640, script);
    return JSON.stringify(game);
  };
  assert.equal(play(), play());
});
