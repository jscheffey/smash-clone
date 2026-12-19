// The victim's tools: wriggle free (the shared once-per-stock escape) and the stronger flail.
import assert from 'node:assert/strict';
import test from 'node:test';

import { MECHANICS as M } from '../js/config.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });
const shield = input({ shield: true, shieldPressed: true });

/** The dummy (slot 1) airborne in hitstun at (x, y), with `rally` attacks on it so far. */
function comboed({ x = 0, y = -300, vx = 8, vy = -6, rally = 2, hitstun = 200 } = {}) {
  const game = new Game();
  const d = game.dummy;
  d.respawn(x, y);
  d.applyHit({ vx, vy, hitstun, facing: -1 });
  d.rally = rally;
  return { game, p: game.fighter, d };
}

test('wriggle free: a shield press mid-combo ends hitstun, kills the launch and hops up', () => {
  const { game, d } = comboed();
  assert.equal(d.canEscape, true);
  game.step([NO_INPUT, shield]);
  assert.equal(d.state, 'air');
  assert.equal(d.escapes, M.escapesPerStock - 1);
  assert.equal(d.rally, 0, 'the combo is over');
  assert.ok(Math.abs(d.vx) < 2, `launch mostly gone: vx ${d.vx}`);
  assert.ok(d.vy < 0, 'hops up');
  assert.ok(d.airJumpsLeft >= 1 && !d.airDodgeUsed, 'double jump and air dodge back');
  assert.equal(d.intangible, true, 'intangible for a moment');
  assert.ok(game.events.some((e) => e.type === 'wriggle' && e.id === 'dummy'));
  for (let i = 0; i < M.escapeIntangible; i++) game.step();
  assert.equal(d.intangible, false, 'not for long');
});

test('wriggle free: only mid-combo (rally 2+), only in hitstun, once per stock, back on respawn', () => {
  const single = comboed({ rally: 1 });
  single.game.step([NO_INPUT, shield]);
  assert.equal(single.d.state, 'hitstun', 'one big hit is not a combo: flail is the answer there');

  const { game, d } = comboed();
  game.step([NO_INPUT, shield]);
  assert.equal(d.escapes, 0);
  d.applyHit({ vx: 8, vy: -6, hitstun: 100, facing: -1 });
  d.rally = 3;
  game.step();
  game.step([NO_INPUT, shield]);
  assert.equal(d.state, 'hitstun', 'none left this stock');
  d.respawn(0, -300);
  assert.equal(d.escapes, M.escapesPerStock);
});

test('wriggle free: a press during hit-pause waits for it to end; a splatted fighter can wriggle off the wall', () => {
  const { game, d } = comboed();
  d.freeze(6);
  game.step([NO_INPUT, shield]);
  assert.equal(d.state, 'hitstun', 'frozen');
  for (let i = 0; i < 6; i++) game.step();
  assert.equal(d.state, 'air', 'the buffered press breaks out as the freeze ends');

  const wall = comboed();
  wall.d.splat = 20;
  wall.game.step([NO_INPUT, shield]);
  assert.equal(wall.d.splat, 0);
  assert.equal(wall.d.state, 'air');
});

test('wriggle free shoves fighters close by away; far ones are untouched', () => {
  const { game, p, d } = comboed({ x: 0, y: -200, vx: 0, vy: 0 });
  p.respawn(-60, -200);
  game.step([NO_INPUT, shield]);
  assert.equal(p.state, 'hitstun');
  assert.ok(p.vx < 0, 'pushed away from it');
  assert.ok(game.events.some((e) => e.type === 'shoved' && e.id === 'player' && e.by === 'dummy'));
  assert.equal(p.percent, 0, 'no damage');

  const far = comboed({ x: 0, y: -200, vx: 0, vy: 0 });
  far.p.respawn(-400, -200);
  far.game.step([NO_INPUT, shield]);
  assert.notEqual(far.p.state, 'hitstun');
});

test('flail: holding up never speeds a rise; holding down slows it', () => {
  const rise = (frame) => {
    const { game, d } = comboed({ vx: 0, vy: -14, rally: 1 });
    for (let i = 0; i < 12; i++) game.step([NO_INPUT, frame]);
    return d.y;
  };
  const still = rise(NO_INPUT);
  assert.equal(rise(input({ dirY: -1, up: true })), still, 'up adds nothing while rising');
  assert.ok(rise(input({ dirY: 1, down: true })) > still + 5, 'down pulls it out of the rise');
});
