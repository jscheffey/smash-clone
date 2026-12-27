import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_INPUT } from '../js/input.js';
import { MEND, Practice, Tried, moveList, practiceGame } from '../js/demolition/practice.js';
import { SITE } from '../js/demolition/site.js';
import { SITE_ROSTER } from '../js/demolition/match.js';

const AIR = ['nair', 'fair', 'bair', 'uair', 'dair', 'shoulderDash', 'airdodge'];
const THROWS = ['pummel', 'fthrow', 'bthrow', 'uthrow', 'dthrow'];

/** The buttons a row of the list says to press, as an InputFrame, for somebody facing `facing`. */
function pressed(row, facing) {
  const f = { ...NO_INPUT };
  for (const k of row.press) {
    if (k === 'up') Object.assign(f, { dirY: -1, up: true, upPressed: true });
    else if (k === 'down') Object.assign(f, { dirY: 1, down: true, downPressed: true });
    else if (k === 'side' || k === 'ahead') f.dirX = facing;
    else if (k === 'behind') f.dirX = -facing;
    else Object.assign(f, { [k]: true, [`${k}Pressed`]: true });
  }
  return f;
}

for (const character of SITE_ROSTER) {
  test(`practice: every move on ${character}'s list comes out by pressing what it says`, () => {
    const rows = moveList(character).flatMap((g) => g.rows);
    assert.ok(rows.length >= 24);
    for (const row of rows) {
      const game = practiceGame({ character, pace: 'slower' });
      const [me, dummy] = game.fighters;
      const tried = new Tried(character);
      const run = (n, input = NO_INPUT) => {
        for (let i = 0; i < n; i++) {
          game.step(i ? { ...input, attackPressed: false, specialPressed: false, shieldPressed: false, upPressed: false, downPressed: false, jumpPressed: false } : input);
          tried.see(me, game.events);
        }
      };
      run(5);
      if (row.id === 'nspecialFull' && me.p.jug) me.jug = me.p.jug.max;
      if (row.id === 'nspecialFull' && me.p.hair) me.hair = ['jab', 'side', 'up'];
      if (AIR.includes(row.id)) {
        run(4, { ...NO_INPUT, jump: true, jumpPressed: true });
        run(12);
        assert.ok(!me.grounded);
      } else if (THROWS.includes(row.id)) {
        dummy.placeOnGround(me.x + 62, game.stage.byId.deck0);
        run(3, pressed({ press: ['shield', 'attack'] }, 1));
        for (let i = 0; i < 60 && me.state !== 'grabbing'; i++) run(1);
        assert.equal(me.state, 'grabbing', `${row.name}: no hold`);
        run(6);
      } else if (row.id === 'ballcall') {
        me.placeOnGround(0, game.stage.byId.deck0);
        dummy.placeOnGround(-300, game.stage.byId.deck0);
        while (!game.site.controls.ready) run(1);
      } else if (row.id === 'lift' || row.id === 'hurl') {
        const block = game.site.loose[1];
        me.placeOnGround(block.x - 40, game.stage.byId.deck0);
        dummy.placeOnGround(-200, game.stage.byId.deck0);
        if (row.id === 'hurl') {
          run(3, pressed({ press: ['shield', 'attack'] }, 1));
          run(40);
        }
      }
      run(3, pressed(row, me.facing));
      run(30);
      assert.ok(tried.done.has(row.id), `${row.name} (${row.press}): got ${[...tried.done]}`);
      for (let i = 0; i < 240 && tried.now !== null; i++) run(1); // (Splashdown takes its time)
      assert.equal(tried.now, null, `${row.name} still lit`);
    }
  });
}

test('practice: nothing of the site’s own happens, and it never ends', () => {
  const game = practiceGame({ character: 'kettle', pace: 'slower' });
  for (let i = 0; i < 60 * 100; i++) game.step(NO_INPUT);
  assert.equal(game.phase, 'play');
  assert.equal(game.site.broken, 0);
  assert.equal(game.site.ball.mode, 'hang');
  assert.equal(game.site.jib.mode, 'up');
});

test('practice: what breaks is put back, once nobody is in the way', () => {
  const game = practiceGame({ character: 'brawler' });
  const practice = new Practice(game);
  const run = (n) => {
    for (let i = 0; i < n; i++) {
      game.step(NO_INPUT);
      practice.tend();
    }
  };
  run(5);
  game.site.deck[5] = 0;
  game.site.deck[1] = 20;
  game.site.wallL.fill(0);
  game.site.planks[0] = 0;
  Object.assign(game.site.load, { state: 'rest', y: 200 });
  game.site.loose = [];
  game.stage.sync(game.site);
  run(MEND - 20);
  assert.equal(game.site.deck[5], 0);
  run(60);
  assert.ok(game.site.deck.every((hp) => hp === SITE.deck.hp));
  assert.ok(game.site.wallL.every((hp) => hp === SITE.wall.hp));
  assert.equal(game.site.planks[0], SITE.plank.hp);
  assert.equal(game.site.load.state, 'hung');
  assert.equal(game.stage.solids.filter((s) => s.kind === 'deck').length, 1);
  assert.equal(game.site.loose.filter((q) => q.kind === 'block').length, 2);
});

test('practice: the dummy goes back to the damage asked for, and up again from the foundation', () => {
  const game = practiceGame({ character: 'brawler' });
  const practice = new Practice(game, 60);
  const dummy = game.fighters[1];
  const run = (n) => {
    for (let i = 0; i < n; i++) {
      game.step(NO_INPUT);
      practice.tend();
    }
  };
  run(60);
  assert.equal(dummy.percent, 60);
  dummy.percent = 71;
  run(60);
  assert.equal(dummy.percent, 60);
  practice.damage = null;
  dummy.percent = 71;
  dummy.placeOnGround(0, game.stage.byId.base);
  run(140);
  assert.equal(dummy.percent, 71);
  assert.equal(dummy.y, 0);
});
