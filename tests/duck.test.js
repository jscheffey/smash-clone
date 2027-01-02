// Ducking: ▼ held on the ground. Down on the press and up as soon as it is let go, so that it can be
// tapped as fast as anybody likes; low enough for what comes in high to go over; and nothing else is
// any slower for it. Through InputState, the path the page uses, for the fighters of the 3D stages.
import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveHits } from '../js/combat.js';
import { CHARACTERS } from '../js/config.js';
import { siteGame } from '../js/demolition/match.js';
import { createProp } from '../js/demolition/props.js';
import { Fighter } from '../js/fighter.js';
import { InputState, NO_INPUT } from '../js/input.js';
import { createStage } from '../js/stage.js';

const FIVE = ['brawler', 'kettle', 'slugger', 'napoleon', 'professor'];

function setup(character = 'brawler', { x = 0, on = 'main' } = {}) {
  const stage = createStage();
  const f = new Fighter({ character });
  f.placeOnGround(x, stage.byId[on]);
  const input = new InputState();
  const hold = (...actions) => actions.forEach((a) => input.set('kb', a, true));
  const letGo = (...actions) => actions.forEach((a) => input.set('kb', a, false));
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) f.step(input.sample(), stage);
  };
  return { stage, f, input, hold, letGo, step };
}

test('down on the press, for as long as it is held, and up on the very step it is let go', () => {
  for (const name of FIVE) {
    const { f, hold, letGo, step } = setup(name);
    hold('down');
    step();
    assert.equal(f.state, 'duck', name);
    step(200);
    assert.equal(f.state, 'duck');
    assert.equal(f.x, 0);
    letGo('down');
    step();
    assert.equal(f.state, 'idle', `${name} is up again`);
  }
});

test('every tap shows, however quick: eight a second, ten a second, or over between two steps', () => {
  for (const name of FIVE) {
    for (const [down, up] of [[4, 4], [3, 3], [2, 4]]) {
      const { f, hold, letGo, step } = setup(name);
      let bobs = 0;
      for (let tap = 0; tap < 10; tap++) {
        const was = f.state;
        hold('down');
        step();
        if (was === 'idle' && f.state === 'duck') bobs++;
        step(down - 1);
        assert.equal(f.state, 'duck');
        letGo('down');
        step(up);
      }
      assert.equal(bobs, 10, `${name}, ${down} down and ${up} up`);
    }
    // Pressed and let go before the next step is taken: it still goes down, and stays for a moment.
    const { f, hold, letGo, step } = setup(name);
    hold('down');
    letGo('down');
    for (let i = 0; i < f.p.duckLeast; i++) {
      step();
      assert.equal(f.state, 'duck', `${name}, step ${i}`);
    }
    step();
    assert.equal(f.state, 'idle');
  }
});

test('out of a run it slides on and stops, facing the way it was going; let go, it runs off at once', () => {
  for (const name of FIVE) {
    const { f, hold, letGo, step } = setup(name, { x: -200 });
    hold('right');
    step(20);
    const from = f.x;
    hold('down');
    step();
    assert.equal(f.state, 'duck', `${name}: down wins over the way held`);
    step(20);
    assert.equal(f.vx, 0);
    assert.ok(f.x - from > 12 && f.x - from < 60, `${name} slid ${f.x - from}`);
    letGo('right');
    hold('left');
    step(5);
    assert.equal(f.facing, 1, 'no turning round down there');
    assert.equal(f.vx, 0, 'nor walking');
    letGo('down');
    step();
    assert.equal(f.state, 'run');
    assert.ok(f.vx <= -f.p.runSpeed * f.p.runBurst + 1e-9);
  }
});

test('everything comes straight out of it, on the step it is pressed', () => {
  for (const name of FIVE) {
    const { moveset } = CHARACTERS[name];
    for (const [press, state, move] of [
      [['jump'], 'jumpsquat'],
      [['attack'], 'attack', moveset.down],
      [['special'], 'attack', moveset.dspecial],
      [['shield'], 'shield'],
      [['shield', 'attack'], 'attack', moveset.grab],
      [['attack', 'special'], 'attack', moveset.super],
    ]) {
      const { f, hold, step } = setup(name);
      f.superLeft = 1;
      hold('down');
      step(10);
      hold(...press);
      step();
      assert.equal(f.state, state, `${name}: ${press}`);
      if (move) assert.equal(f.moveId, move);
    }
    // And out of the last steps of a quick tap as well.
    const { f, hold, letGo, step } = setup(name);
    hold('down');
    step();
    letGo('down');
    hold('right');
    step();
    assert.equal(f.state, 'run', `${name} is not kept down by a tap`);
  }
});

test('still held when it lands, it comes down into a duck, skidding', () => {
  const { f, hold, letGo, step } = setup('brawler', { x: -200 });
  hold('right', 'jump');
  for (let i = 0; i < 60 && !(f.vy > 0); i++) step();
  letGo('jump');
  hold('down');
  step();
  assert.ok(f.fastFalling);
  for (let i = 0; i < 60 && !f.grounded; i++) step();
  const { vx } = f;
  step(f.p.landFrames + 1);
  assert.equal(f.state, 'duck');
  assert.ok(f.vx < vx, 'not running on');
});

test('a fresh press still drops through a platform; held through the landing it ducks there', () => {
  const { f, hold, letGo, step, stage } = setup('brawler', { x: -180, on: 'left' });
  hold('down');
  step();
  assert.equal(f.state, 'air', 'dropped through');
  letGo('down');
  f.placeOnGround(-180, stage.byId.left);
  f.y -= 60;
  f.groundId = null;
  f.setState('air');
  hold('down');
  for (let i = 0; i < 60 && !f.grounded; i++) step();
  step(6);
  assert.equal(f.groundId, 'left');
  assert.equal(f.state, 'duck');
});

test('sliding off an edge in a duck still leaves a moment to jump', () => {
  const { f, hold, letGo, step } = setup('brawler', { x: 352 });
  f.vx = 8;
  hold('down');
  for (let i = 0; i < 30 && f.grounded; i++) step();
  assert.ok(!f.grounded);
  letGo('down');
  hold('jump');
  step();
  assert.equal(f.airJumpsLeft, f.p.airJumps, 'a ground jump, not the double jump');
  assert.ok(f.vy < -10);
});

/** Does `attacker`'s move `slot` touch `victim`, standing or ducked, from `gap` in front of it? */
function touches(attacker, slot, victim, ducked, gap = 44) {
  const stage = createStage();
  const a = new Fighter({ id: 'a', character: attacker });
  const v = new Fighter({ id: 'v', slot: 1, character: victim });
  a.placeOnGround(0, stage.byId.main);
  v.placeOnGround(gap, stage.byId.main);
  v.facing = -1;
  const low = { ...NO_INPUT, down: true, dirY: 1 };
  for (let i = 0; i < 10; i++) v.step(ducked ? low : NO_INPUT, stage);
  a.startMove(CHARACTERS[attacker].moveset[slot]);
  const { frames } = a.move;
  for (let i = 0; i < frames; i++) {
    const events = [];
    a.step(NO_INPUT, stage);
    v.step(ducked ? low : NO_INPUT, stage);
    resolveHits([a, v], events);
    if (v.state !== (ducked ? 'duck' : 'idle')) return true;
  }
  return false;
}

test('ducked, it is a low target: what comes in high goes over, low blows and grabs do not', () => {
  for (const name of FIVE) {
    const { f, hold, step } = setup(name);
    const tall = f.hurtboxRect();
    hold('down');
    step();
    assert.deepEqual(f.hurtboxRect(), tall, 'it takes a moment to get down there');
    step(f.p.duckFrames);
    const low = f.hurtboxRect();
    assert.equal(low.bottom, 0);
    assert.ok(Math.abs(low.top - tall.top * f.p.duckHeight) < 1e-9);
    assert.ok(f.p.duckHeight >= 0.5 && f.p.duckHeight <= 0.75, `${name} ${f.p.duckHeight}`);
    for (const other of FIVE) {
      assert.ok(touches(other, 'down', name, true), `${other}'s low strong catches ${name} ducking`);
      assert.ok(touches(other, 'grab', name, true), `${other}'s grab does too`);
    }
  }
  assert.ok(touches('kettle', 'jab', 'napoleon', false), "Juice Boy's slap");
  assert.ok(!touches('kettle', 'jab', 'napoleon', true), 'goes over a small man ducking');
});

// ---- On the stage people play it on -------------------------------------------------------------

function onSite(lineup, options = {}) {
  const game = siteGame({ lineup, seed: 3, countdownFrames: 0, ...options });
  for (const d of game.site.barrels) Object.assign(d, { state: 'gone', timer: 1e9 });
  game.site.loose = [];
  game.site.ball.wait = 1e9;
  game.site.loo.timer = 1e9;
  game.fighters.forEach((f) => (f.invincible = 0));
  return game;
}
const DOWN = { ...NO_INPUT, down: true, dirY: 1 };

test('with something over his head he stands: the way down is for throwing it', () => {
  const game = onSite([{ kind: 'player', character: 'brawler' }, { kind: 'player', character: 'kettle' }]);
  const [f, other] = game.fighters;
  f.placeOnGround(0, game.stage.byId.deck0);
  other.placeOnGround(300, game.stage.byId.deck0);
  const block = createProp('loose50', 'block', 34, 0);
  game.site.loose.push(block);
  // Out of a duck beside it, the same press as ever picks it up.
  for (let i = 0; i < 10; i++) game.step([DOWN, NO_INPUT]);
  assert.equal(f.state, 'duck');
  game.step([{ ...DOWN, shield: true, shieldPressed: true, attack: true, attackPressed: true }, NO_INPUT]);
  assert.equal(f.moveId, 'lift');
  for (let i = 0; i < 60; i++) game.step([DOWN, NO_INPUT]);
  assert.equal(f.state, 'idle');
  assert.equal(f.carry, block.key, 'he still has it');
  game.step([{ ...DOWN, attack: true, attackPressed: true }, NO_INPUT]);
  assert.equal(f.moveId, 'hurlDown');
});

test('ducking is no way to be left alone: every CPU still hits whoever does nothing else', () => {
  for (const cpu of FIVE) {
    for (const person of FIVE) {
      const game = onSite([{ kind: 'player', character: person }, { kind: 'cpu', character: cpu, level: 'normal' }]);
      const [me, it] = game.fighters;
      let down = 0;
      let accidents = 0;
      while (me.percent === 0 && ++down < 60 * 20) {
        game.step([DOWN]);
        if (it.state === 'duck') accidents++;
      }
      assert.ok(me.percent > 0, `${cpu} never touched ${person}`);
      assert.equal(accidents, 0, `${cpu} ducked by accident`);
    }
  }
});

test('a CPU over somebody a level below smashes its way down, ground pound or not', () => {
  for (const cpu of FIVE) {
    const game = onSite([{ kind: 'player', character: 'brawler' }, { kind: 'cpu', character: cpu, level: 'normal' }], { pace: 'slower' });
    const [me, it] = game.fighters;
    me.placeOnGround(60, game.stage.byId.base);
    it.placeOnGround(70, game.stage.byId.deck0);
    let steps = 0;
    while (it.y < 200 && me.percent === 0 && ++steps < 60 * 45) game.step([DOWN]);
    assert.ok(steps < 60 * 45, `${cpu} stood there`);
  }
});

test('taken back to the middle of a duck, the match goes on just the same', () => {
  const lineup = [{ kind: 'player', character: 'napoleon' }, { kind: 'cpu', character: 'professor', level: 'hard' }];
  const game = onSite(lineup);
  const tap = (t) => (t % 7 < 4 ? { ...DOWN, downPressed: t % 7 === 0 } : NO_INPUT);
  let from = 0;
  while (from < 120 || game.fighters[0].state !== 'duck') game.step([tap(from++)]);
  const snap = game.snapshot();
  const play = () => {
    for (let t = from; t < from + 400; t++) game.step([tap(t)]);
    return JSON.stringify(game.snapshot());
  };
  const once = play();
  game.restore(snap);
  assert.equal(play(), once);
});
