// No grab loops: whoever has just been thrown can't be caught again before they have had time to do
// something about it. Every thrower against every victim, at the timing that suits the thrower best.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CHARACTERS, COMBAT, ROSTER } from '../js/config.js';
import { startGrabHold } from '../js/combat.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';

const press = (o) => ({ ...NO_INPUT, ...o });
const GRAB = press({ shield: true, shieldPressed: true, attack: true, attackPressed: true });

/** `a` throws `b` down at `percent`; the game as `b` is let go. */
function thrown(a, b, percent) {
  const g = new Game({ characters: [CHARACTERS[a], CHARACTERS[b]], players: 2 });
  const [f, v] = g.fighters;
  f.placeOnGround(-200, g.stage.byId.main);
  v.placeOnGround(-160, g.stage.byId.main);
  f.facing = 1;
  v.percent = percent;
  startGrabHold(f, v, []);
  for (let i = 0; i < 90; i++) {
    g.step([f.state === 'grabbing' && i % 2 === 0 ? press({ dirY: 1, down: true, downPressed: true }) : NO_INPUT, NO_INPUT]);
    if (g.events.some((e) => e.type === 'throw')) return g;
  }
  assert.fail(`${a} never threw ${b}`);
}

/** Walk after them and grab, starting `wait` steps after the throw. Steps out of hitstun before the catch, or null. */
function chase(g, wait) {
  const [f, v] = g.fighters;
  let free = 0;
  for (let i = 0; i < wait + 40; i++) {
    const to = Math.sign(v.x - f.x) || 1;
    const near = Math.abs(v.x - f.x) < 45;
    g.step([i === wait ? GRAB : i > wait || (near && f.facing === to) ? NO_INPUT : press({ dirX: to }), NO_INPUT]);
    if (g.events.some((e) => e.type === 'grab')) return free;
    if (v.state !== 'hitstun' && !v.frozen) free++;
  }
  return null;
}

for (const a of ROSTER) {
  test(`${CHARACTERS[a].name} can't regrab anyone out of a down throw`, () => {
    for (const b of ROSTER) {
      for (const percent of [0, 60]) {
        const g = thrown(a, b, percent);
        const snap = g.snapshot();
        for (let wait = 1; wait <= 60; wait += 2) {
          g.restore(snap);
          const free = chase(g, wait);
          assert.ok(free === null || free >= COMBAT.grabGuard - 1, `${b} at ${percent}% was caught ${free} steps after coming round (wait ${wait})`);
        }
      }
    }
  });
}

test('the guard runs out: a fighter who stands about after a throw can be grabbed again', () => {
  const g = thrown('napoleon', 'kettle', 0);
  for (let i = 0; i < 150; i++) g.step([NO_INPUT, NO_INPUT]);
  assert.equal(g.fighters[1].grabGuard, 0);
  assert.notEqual(chase(g, 60), null);
});
