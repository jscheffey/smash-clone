// The front page's line-up (siteCast, airportCast) and the results' numbers (placings.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { looksLike } from '../js/figure.js';
import { NO_INPUT } from '../js/input.js';
import { ROSTER, airportCast } from '../js/airport/match.js';
import { SITE_ROSTER, siteCast, siteGame } from '../js/demolition/match.js';
import { Placings } from '../js/demolition/placings.js';
import { shown } from '../js/demolition/portraits.js';

for (const [name, cast, roster] of [['the Demolition Site', siteCast, SITE_ROSTER], ['the Airport', airportCast, ROSTER]]) {
  test(`${name}: everybody stands there to be picked, for as long as it takes`, () => {
    const game = cast('slower');
    assert.deepEqual(game.fighters.map((f) => looksLike(f.p)), roster);
    assert.equal(new Set(game.fighters.map((f) => f.id)).size, roster.length);
    const at = game.fighters.map((f) => f.x);
    for (let i = 0; i < 60 * 120; i++) {
      game.step(game.fighters.map(() => NO_INPUT));
      const busy = game.events.filter((e) => !['land'].includes(e.type));
      assert.deepEqual(busy, [], `step ${i}`);
    }
    game.fighters.forEach((f, i) => {
      assert.ok(Math.abs(f.x - at[i]) < 1 && f.grounded && f.state === 'idle', f.id);
    });
  });
}

test('places run from the winner to the first one out, and the knockouts add up', () => {
  for (let seed = 1; seed <= 4; seed++) {
    const game = siteGame({ pace: 'slower', seed, lineup: [0, 1, 2, 0].map((k) => ({ kind: 'cpu', character: SITE_ROSTER[k], level: 'normal' })) });
    const placings = new Placings(game);
    const out = [];
    let kos = 0;
    while (game.phase !== 'over') {
      game.step([]);
      placings.step(game, game.events);
      for (const e of game.events) {
        if (e.type !== 'ko') continue;
        kos++;
        if (e.stocks === 0) out.unshift(e.id);
      }
    }
    const table = placings.table(game);
    assert.equal(table[0].id, game.winner);
    assert.equal(table[0].place, 1);
    assert.deepEqual(table.slice(1).map((r) => r.id).sort(), [...out].sort());
    if (new Set(out.map((id) => placings.rows.get(id).outAt)).size === 3) assert.deepEqual(table.slice(1).map((r) => r.id), out);
    const credited = table.reduce((n, r) => n + r.kos, 0);
    assert.ok(credited <= kos && credited >= kos - 3, `${credited} of ${kos}`);
    assert.ok(table.reduce((n, r) => n + r.dealt, 0) > 200);
  }
});

test('knocked out by nobody: nobody is credited, and damage counts for whoever hit last', () => {
  const f = (id) => ({ id, percent: 0 });
  const game = { fighters: [f('a'), f('b'), f('c')], frame: 10, winner: 'a' };
  const p = new Placings(game);
  p.step(game, [{ type: 'ko', id: 'c', stocks: 0 }]);
  game.frame = 20;
  game.fighters[1].percent = 12.4;
  p.step(game, [{ type: 'hit', id: 'b', by: 'a' }, { type: 'break', by: 'a' }]);
  game.frame = 30;
  game.fighters[1].percent = 0;
  p.step(game, [{ type: 'ko', id: 'b', stocks: 0 }]);
  assert.deepEqual(p.table(game), [
    { id: 'a', place: 1, kos: 1, dealt: 12, broke: 1 },
    { id: 'b', place: 2, kos: 0, dealt: 0, broke: 0 },
    { id: 'c', place: 3, kos: 0, dealt: 0, broke: 0 },
  ]);
});

test("a face's picture: black stays black, brighter is brighter, and nothing leaves 0..255", () => {
  assert.deepEqual(shown([0, 0, 0]), [0, 0, 0]);
  let last = -1;
  for (const v of [0, 0.02, 0.1, 0.3, 0.6, 1, 2]) {
    const [r, g, b] = shown([v, v, v]);
    assert.ok(Number.isInteger(r) && r > last && r === g && g === b, `${v}: ${r} after ${last}`);
    last = r;
  }
  assert.deepEqual(shown([1000, 1000, 1000]), [255, 255, 255]);
  // A bright orange stays an orange.
  const [r, g, b] = shown([3, 1, 0.1]);
  assert.ok(r > g + 30 && g > b + 60, `${[r, g, b]}`);
});
