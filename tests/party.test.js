// Party mode: free-for-all lineups of up to 4, items and mutators.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CHARACTERS, COMBAT, ITEM_KINDS, MATCH, MUTATORS } from '../js/config.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { mutateCharacter, mutateCombat, pickMutator } from '../js/mutators.js';
import { spawnsFor } from '../js/stage.js';
import { matchOptions } from '../tools/matchlength.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });

// ---- Free-for-all ------------------------------------------------------------

test('lineup: up to 4 slots of players and CPUs, ids by slot, spread along the stage', () => {
  const game = new Game({ lineup: [{ kind: 'player' }, { kind: 'cpu', level: 'hard' }, { kind: 'player', character: 'pip' }, { kind: 'cpu' }] });
  assert.deepEqual(game.fighters.map((f) => f.id), ['p1', 'cpu2', 'p3', 'cpu4']);
  assert.equal(game.players, 2);
  assert.equal(game.cpus.size, 2);
  assert.equal(game.fighters[2].p.name, CHARACTERS.pip.name);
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

// ---- Items -------------------------------------------------------------------

/** A training game with items on (but none dropping by themselves) and the dummy at x. */
function itemGame(dummyX = 100) {
  const game = new Game({ items: { rate: { every: 1e9, max: 0, first: 1e9 } } });
  game.dummy.placeOnGround(dummyX, game.stage.byId.main);
  game.fighter.placeOnGround(-250, game.stage.byId.main);
  return game;
}
const events = (game, n, type, frames = NO_INPUT) => {
  const seen = [];
  for (let i = 0; i < n; i++) {
    game.step(typeof frames === 'function' ? frames(i) : frames);
    seen.push(...game.events.filter((e) => e.type === type));
  }
  return seen;
};

test('items drop by themselves at the rate, from a seed, the same way every time', () => {
  const drops = (seed) => {
    const g = new Game({ items: { rate: 'lots' }, itemSeed: seed });
    return events(g, 900, 'itemdrop').concat(events(g, 1, 'itemwarn')).map((e) => `${e.kind}@${Math.round(e.x)}`);
  };
  const a = drops(1);
  assert.ok(a.length >= 2, `dropped ${a}`);
  assert.deepEqual(drops(1), a);
  assert.notDeepEqual(drops(2), a);
  assert.equal(new Game().items, null, 'no items unless asked');
});

test('bomb: lands, its fuse burns, and the blast launches everyone near it', () => {
  const game = itemGame(60);
  const bomb = game.items.add('bomb', 40, -200);
  const booms = events(game, ITEM_KINDS.bomb.fuse + 80, 'boom');
  assert.equal(booms.length, 1);
  assert.ok(game.dummy.percent >= ITEM_KINDS.bomb.damage, 'the dummy took the blast');
  assert.equal(game.fighter.percent, 0, 'the player was far away');
  assert.ok(bomb.dead);
});

test('bomb: an attack whacks it flying; it blows up on whoever it touches', () => {
  const game = itemGame(200);
  const p = game.fighter;
  p.placeOnGround(0, game.stage.byId.main);
  p.facing = 1;
  game.items.add('bomb', 30, -13, {}).groundId = 'main';
  const whack = [];
  const booms = [];
  for (let i = 0; i < 120; i++) {
    game.step(input({ attack: i === 0, attackPressed: i === 0 }));
    whack.push(...game.events.filter((e) => e.type === 'itemwhack'));
    booms.push(...game.events.filter((e) => e.type === 'boom'));
  }
  assert.equal(whack.length, 1);
  assert.equal(whack[0].by, 'player');
  assert.equal(booms.length, 1);
  assert.ok(game.dummy.percent > 0, 'it hit the dummy');
});

test('soap: running over it trips you (no damage) and it squirts away', () => {
  const game = itemGame(300);
  const p = game.fighter;
  p.placeOnGround(-150, game.stage.byId.main);
  const soap = game.items.add('soap', -60, -6);
  soap.groundId = 'main';
  const slips = events(game, 60, 'slip', input({ dirX: 1 }));
  assert.ok(slips.some((e) => e.id === 'player'));
  assert.equal(p.percent, 0);
  assert.ok(soap.vx < 0, 'squirted back the other way');
});

test('spring: landing on it flings you high; walking across does not', () => {
  const game = itemGame(300);
  const p = game.fighter;
  const spring = game.items.add('spring', 0, -ITEM_KINDS.spring.h / 2);
  spring.groundId = 'main';
  p.placeOnGround(-120, game.stage.byId.main);
  const walked = events(game, 50, 'spring', input({ dirX: 1 }));
  assert.equal(walked.length, 0, 'walking over it does nothing');
  p.respawn(0, -200);
  const fired = events(game, 60, 'spring');
  assert.equal(fired.length, 1);
  let top = 0;
  for (let i = 0; i < 60; i++) {
    game.step();
    top = Math.min(top, p.y);
  }
  assert.ok(top < -250, `flung up to ${top}`);
});

test('anvil: a warning, then it drops and flattens whoever is under it; shields hold', () => {
  const game = itemGame(100);
  game.items.add('anvil', 100, -520, { state: 'warn' });
  const hits = events(game, ITEM_KINDS.anvil.warn + 60, 'hit');
  assert.ok(hits.some((e) => e.id === 'dummy' && e.item === 'anvil'));
  assert.ok(game.dummy.percent >= ITEM_KINDS.anvil.damage);

  const g2 = itemGame(300);
  const p = g2.fighter;
  p.placeOnGround(0, g2.stage.byId.main);
  g2.items.add('anvil', 0, -520, { state: 'warn' });
  events(g2, ITEM_KINDS.anvil.warn + 60, 'hit', input({ shield: true }));
  assert.equal(p.percent, 0, 'shielded');
});

test('glove: touching it powers your hits up for a while', () => {
  const launch = (powered) => {
    const game = itemGame(40);
    const p = game.fighter;
    p.placeOnGround(0, game.stage.byId.main);
    p.facing = 1;
    if (powered) {
      game.items.add('glove', 0, -20);
      game.step();
      assert.equal(p.powerFrames > 0, true);
    }
    game.dummy.percent = 80;
    const hit = events(game, 20, 'hit', (i) => input({ dirX: 1, attack: i === 0, attackPressed: i === 0 }));
    return hit[0].strength;
  };
  const plain = launch(false);
  const boosted = launch(true);
  assert.ok(Math.abs(boosted / plain - ITEM_KINDS.glove.mul) < 0.05, `${boosted} vs ${plain}`);
});

test('a match with items stays deterministic and serialises', () => {
  const run = () => {
    const g = new Game({ players: 0, cpuSeed: 3, items: { rate: 'lots' }, ...matchOptions() });
    for (let i = 0; i < 2400; i++) g.step([]);
    return JSON.stringify(g);
  };
  assert.equal(run(), run());
});

// ---- Mutators ----------------------------------------------------------------

test('mutators change stats and rules on copies, never the shared config', () => {
  const moon = mutateCharacter('brawler', 'moon');
  assert.ok(moon.gravity < CHARACTERS.brawler.gravity);
  assert.equal(CHARACTERS.brawler.gravity, 0.42, 'untouched');
  assert.equal(mutateCharacter('brawler', null), CHARACTERS.brawler);
  assert.ok(mutateCombat(COMBAT, 'bighits').growthScale > COMBAT.growthScale);
  assert.equal(pickMutator('random', 3), pickMutator('random', 3 + Object.keys(MUTATORS).length));
  assert.equal(pickMutator('nope'), null);
});

test('moon jumps higher; ice slides further; big hits launch further', () => {
  const peak = (mutator) => {
    const g = new Game({ mutator });
    let top = 0;
    for (let i = 0; i < 90; i++) {
      g.step(input({ jump: i < 20, jumpPressed: i === 0 }));
      top = Math.min(top, g.fighter.y);
    }
    return -top;
  };
  assert.ok(peak('moon') > peak(null) * 1.5);

  const slide = (mutator) => {
    const g = new Game({ mutator });
    for (let i = 0; i < 30; i++) g.step(input({ dirX: 1 }));
    const x = g.fighter.x;
    for (let i = 0; i < 40; i++) g.step();
    return g.fighter.x - x;
  };
  assert.ok(slide('ice') > slide(null) * 3);

  const launch = (mutator) => {
    const g = new Game({ mutator });
    g.dummy.placeOnGround(40, g.stage.byId.main);
    g.dummy.percent = 60;
    g.fighter.facing = 1;
    return events(g, 20, 'hit', (i) => input({ dirX: 1, attack: i === 0, attackPressed: i === 0 }))[0].strength;
  };
  assert.ok(launch('bighits') > launch(null) * 1.15);
});

test('MATCH has no mutator by default; a mutator game is still a normal stock match', () => {
  const g = new Game({ players: 0, mutator: 'bouncy', cpuSeed: 2, ...matchOptions() });
  while (g.phase !== 'over' && g.clock < 60 * 200) g.step([]);
  assert.equal(g.phase, 'over');
  assert.equal(MATCH.mutator, undefined);
});
