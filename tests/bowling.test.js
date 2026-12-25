// Launched fighters on the breakable stages knock over whoever is in their way (BOWL, js/demolition/bodies.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_INPUT } from '../js/input.js';
import { siteGame } from '../js/demolition/match.js';
import { BOWL } from '../js/demolition/bodies.js';
import { PROPS, createProp } from '../js/demolition/props.js';

/** Three on the deck; a beam is on its way at the second, who is hurt enough to be sent flying past the third. */
function setup({ percent = 120, gap = 80, shield = false } = {}) {
  const game = siteGame({ lineup: ['brawler', 'brawler', 'kettle'].map((character) => ({ kind: 'player', character })), seed: 5, countdownFrames: 0 });
  const [thrower, ball, pin] = game.fighters;
  for (const d of game.site.barrels) Object.assign(d, { state: 'gone', timer: 1e9 });
  game.site.loose = [];
  game.site.ball.wait = 1e9;
  const { deck0 } = game.stage.byId;
  thrower.placeOnGround(-250, deck0);
  ball.placeOnGround(0, deck0);
  pin.placeOnGround(gap, deck0);
  ball.percent = percent;
  const beam = createProp('loose50', 'beam', -90, -30, 'thrown');
  Object.assign(beam, { owner: thrower.id, vx: 14, free: 0 });
  game.site.loose.push(beam);
  const hits = [];
  const seen = [];
  const run = (n) => {
    for (let i = 0; i < n; i++) {
      game.step([NO_INPUT, NO_INPUT, shield ? { ...NO_INPUT, shield: true, shieldPressed: i === 0 } : NO_INPUT]);
      for (const e of game.events) (e.type === 'hit' ? hits : seen).push({ ...e });
    }
  };
  return { game, thrower, ball, pin, hits, seen, run };
}

test('someone sent flying knocks over whoever is in the way, for whoever sent them', () => {
  const { thrower, ball, pin, hits, run } = setup();
  run(60);
  const [first, second] = hits;
  assert.equal(first.id, ball.id);
  assert.ok(first.strength >= BOWL.minSpeed);
  assert.equal(second.id, pin.id);
  assert.ok(second.body, 'by a body');
  assert.equal(second.by, thrower.id, 'credited to whoever threw the beam');
  assert.equal(pin.percent, BOWL.damage);
  assert.ok(second.strength > 6 && second.strength < BOWL.minSpeed, `knocked over, not out: ${second.strength}`);
  assert.equal(pin.limp ?? 0, 0);
});

test('a light hit bowls nobody over', () => {
  const { ball, hits, run } = setup({ percent: 0 });
  run(60);
  assert.ok(hits[0].strength < BOWL.minSpeed);
  assert.deepEqual(hits.map((e) => e.id), [ball.id]);
});

test('whoever is knocked over does not knock over anyone else', () => {
  const { pin, run, hits } = setup();
  for (let i = 0; i < 60; i++) {
    run(1);
    assert.equal(pin.bodyHit, null);
  }
  assert.equal(hits.length, 2);
});

test('a shield stops it', () => {
  const { pin, run, seen } = setup({ shield: true });
  run(60);
  assert.equal(pin.percent, 0);
  assert.ok(seen.some((e) => e.type === 'shieldhit' && e.id === pin.id) || pin.shieldHp < 100);
});

test('a block in the way is shoved along, and hurts nobody', () => {
  const { game, pin, run, seen } = setup({ gap: 400 });
  const block = createProp('loose51', 'block', 50, 0);
  game.site.loose.push(block);
  run(25);
  assert.ok(seen.some((e) => e.type === 'propshove' && e.kind === 'block'));
  assert.ok(block.x > 50 + PROPS.block.w / 2, `at ${block.x}`);
  assert.equal(pin.percent, 0);
});
