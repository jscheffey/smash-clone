// Tight controls: how many steps from a key press to a visible response, through the same path the
// page uses (InputState → InputFrame → fighter.step), for every character; plus coyote time, the
// same-frame jump + attack short-hop aerial and the run-start burst.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CHARACTERS, ROSTER } from '../js/config.js';
import { Fighter } from '../js/fighter.js';
import { InputState, NO_INPUT } from '../js/input.js';
import { createStage } from '../js/stage.js';

function setup(character = 'brawler', x = 0) {
  const stage = createStage();
  const f = new Fighter({ character });
  f.placeOnGround(x, stage.byId.main);
  return { stage, f, input: new InputState() };
}

/** Hold `actions` from now on, then step until `pred(f)`; returns steps taken (1 = the press step). */
function stepsUntil({ stage, f, input }, actions, pred, limit = 60) {
  for (const a of actions) input.set('kb', a, true);
  for (let i = 1; i <= limit; i++) {
    f.step(input.sample(), stage);
    if (pred(f)) return i;
  }
  return Infinity;
}

const press = (sim, actions) => {
  for (const a of actions) sim.input.set('kb', a, true);
  sim.f.step(sim.input.sample(), sim.stage);
};
const release = (sim, actions) => {
  for (const a of actions) sim.input.set('kb', a, false);
};

test('press to response: attack, special, shield, jump and run all answer on the press step', () => {
  for (const name of ROSTER) {
    const c = CHARACTERS[name];
    assert.equal(stepsUntil(setup(name), ['attack'], (f) => f.state === 'attack'), 1, `${name} jab`);
    assert.equal(stepsUntil(setup(name), ['special'], (f) => f.state === 'attack'), 1, `${name} special`);
    assert.equal(stepsUntil(setup(name), ['shield'], (f) => f.state === 'shield'), 1, `${name} shield`);
    assert.equal(stepsUntil(setup(name), ['jump'], (f) => f.state === 'jumpsquat'), 1, `${name} jumpsquat`);
    assert.equal(stepsUntil(setup(name), ['jump'], (f) => !f.grounded), c.jumpsquatFrames + 1, `${name} takeoff`);
    // Running: moving at the run-start burst on the very first step.
    const sim = setup(name);
    assert.equal(stepsUntil(sim, ['right'], (f) => f.vx >= c.runSpeed * c.runBurst - 1e-9), 1, `${name} run`);
    assert.ok(sim.f.x > 0, `${name} moved on the press step`);
  }
});

test('press to response: the first hitbox is out on the move’s startup frame, never later', () => {
  for (const name of ROSTER) {
    const sim = setup(name);
    const startup = new Fighter({ character: name }).moves[sim.f.moveIdFor('jab')].startup;
    const steps = stepsUntil(sim, ['attack'], (f) => f.activeHitboxes().length > 0);
    assert.equal(steps, startup + 1, `${name}: jab hitbox ${steps} steps after the press, startup ${startup}`);
  }
});

test('a run reaches full speed quickly: the burst plus a few frames of acceleration', () => {
  for (const name of ROSTER) {
    const c = CHARACTERS[name];
    const steps = stepsUntil(setup(name), ['right'], (f) => f.vx >= c.runSpeed - 1e-9);
    assert.ok(steps <= 5, `${name} full run speed after ${steps} steps`);
  }
});

test('a held direction against the run keeps turning (no burst backwards from a run)', () => {
  const sim = setup('brawler');
  stepsUntil(sim, ['right'], () => false, 20);
  release(sim, ['right']);
  press(sim, ['left']);
  assert.equal(sim.f.facing, -1);
  assert.ok(sim.f.vx > 0, 'still sliding right while it turns');
});

/** Run right off the main platform; returns the step count since leaving the ground. */
function runOffEdge(name = 'brawler') {
  const sim = setup(name, 330);
  sim.input.set('kb', 'right', true);
  for (let i = 0; i < 60 && sim.f.grounded; i++) sim.f.step(sim.input.sample(), sim.stage);
  assert.equal(sim.f.state, 'air');
  return sim;
}

test('coyote time: a jump within coyoteFrames of walking off is a ground jump (keeps the double jump)', () => {
  for (const name of ROSTER) {
    const c = CHARACTERS[name];
    assert.ok(c.coyoteFrames >= 4, `${name} coyoteFrames`);
    const sim = runOffEdge(name);
    for (let i = 1; i < c.coyoteFrames; i++) sim.f.step(sim.input.sample(), sim.stage);
    press(sim, ['jump']);
    assert.equal(sim.f.vy, -c.fullHopVelocity + 0, `${name}: full hop velocity`);
    assert.equal(sim.f.airJumpsLeft, c.airJumps, `${name}: the air jumps are all still there`);
    assert.ok(sim.f.events.some((e) => e.type === 'jump' && e.coyote));
  }
});

test('coyote time runs out: a late jump is the double jump', () => {
  const c = CHARACTERS.brawler;
  const sim = runOffEdge();
  for (let i = 0; i < c.coyoteFrames; i++) sim.f.step(sim.input.sample(), sim.stage);
  press(sim, ['jump']);
  assert.equal(sim.f.airJumpsLeft, c.airJumps - 1);
  assert.ok(sim.f.events.some((e) => e.type === 'doublejump'));
});

test('no coyote time after a jump, a drop-through or a launch', () => {
  // Jumped: the first air jump press is the double jump.
  const sim = setup('brawler');
  stepsUntil(sim, ['jump'], (f) => !f.grounded);
  assert.equal(sim.f.coyote, 0);
  // Launched off the edge in hitstun: no coyote either.
  const hit = setup('brawler', 340);
  hit.f.setState('hitstun');
  hit.f.hitstunFrames = 30;
  hit.f.vx = 6;
  for (let i = 0; i < 10 && hit.f.grounded; i++) hit.f.step(NO_INPUT, hit.stage);
  assert.equal(hit.f.coyote, 0);
});

test('jump + attack on the same frame: a short hop with the aerial out on the takeoff frame', () => {
  for (const name of ROSTER) {
    const c = CHARACTERS[name];
    const sim = setup(name);
    // Jump stays held the whole time: without the attack this would be a full hop.
    press(sim, ['jump', 'attack']);
    assert.equal(sim.f.state, 'jumpsquat');
    while (sim.f.grounded) sim.f.step(sim.input.sample(), sim.stage);
    assert.equal(sim.f.state, 'attack', `${name}: aerial on takeoff`);
    assert.equal(sim.f.moveId, sim.f.moveIdFor('nair'));
    assert.ok(sim.f.attackAerial);
    assert.ok(sim.f.vy > -c.fullHopVelocity, `${name}: short hop`);
    assert.ok(sim.f.events.some((e) => e.type === 'shorthop'));
  }
});

test('jump + attack + forward gives the forward aerial; attack a frame later still counts', () => {
  const sim = setup('brawler');
  press(sim, ['jump']);
  press(sim, ['attack', 'right']);
  while (sim.f.grounded) sim.f.step(sim.input.sample(), sim.stage);
  assert.equal(sim.f.moveId, 'fair');
  assert.ok(sim.f.events.some((e) => e.type === 'shorthop'));
});

test('jump held, attack pressed late in jumpsquat: still a full hop (the old buffered aerial)', () => {
  const c = CHARACTERS.brawler;
  const sim = setup('brawler');
  press(sim, ['jump']);
  for (let i = 1; i < c.jumpsquatFrames - 1; i++) sim.f.step(sim.input.sample(), sim.stage);
  press(sim, ['attack']);
  while (sim.f.grounded) sim.f.step(sim.input.sample(), sim.stage);
  assert.ok(sim.f.events.some((e) => e.type === 'jump'), 'full hop');
});

test('jump + attack + up is the hop with the up aerial; up + attack without jump is the up strong', () => {
  const sim = setup('brawler');
  press(sim, ['up', 'jump', 'attack']);
  while (sim.f.grounded) sim.f.step(sim.input.sample(), sim.stage);
  assert.equal(sim.f.moveId, 'uair');
  const still = setup('brawler');
  press(still, ['up', 'attack']);
  assert.equal(still.f.moveId, 'up');
  assert.ok(still.f.grounded);
});

/** Land with `keys` pressed `early` steps before the floor and let go one step later; what comes out? */
function landWith(keys, early = 3, character = 'brawler') {
  const sim = setup(character);
  const { f, input, stage } = sim;
  f.startMove?.('jab');
  while (f.state === 'attack' && f.stateFrame < f.move.frames - early) f.step(input.sample(), stage);
  press(sim, keys);
  release(sim, keys);
  for (let i = 0; i < 12 && f.moveId === 'jab'; i++) f.step(input.sample(), stage);
  return f;
}

test('a waiting press remembers the direction it was made with', () => {
  assert.equal(landWith(['right', 'attack']).moveId, landWith(['right', 'attack'], 0).moveId);
  const side = landWith(['left', 'attack']);
  assert.equal(side.moveId, CHARACTERS.brawler.moveset.side);
  assert.equal(side.facing, -1);
  assert.equal(landWith(['down', 'attack']).moveId, CHARACTERS.brawler.moveset.down);
  assert.equal(landWith(['up', 'special']).moveId, CHARACTERS.brawler.moveset.uspecial);
  assert.notEqual(landWith(['attack']).moveId, CHARACTERS.brawler.moveset.side);
});

test('attack just after shield and a direction is a grab, not a roll', () => {
  for (const [late, state] of [[3, 'attack'], [12, 'roll']]) {
    const sim = setup();
    press(sim, ['right', 'shield']);
    assert.equal(sim.f.state, 'roll');
    for (let i = 1; i < late; i++) sim.f.step(sim.input.sample(), sim.stage);
    press(sim, ['attack']);
    assert.equal(sim.f.state, state);
  }
});

test('the up special goes the way held', () => {
  const sim = setup('slugger');
  sim.f.facing = 1;
  press(sim, ['left', 'up', 'special']);
  assert.equal(sim.f.moveId, CHARACTERS.slugger.moveset.uspecial);
  assert.equal(sim.f.facing, -1);
});
