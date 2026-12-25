// What the Demolition Site's camera frames (js/demolition/framing.js): close on the fight, a
// straggler left out when there are three or four in, and never the person at the keyboard.
import assert from 'node:assert/strict';
import test from 'node:test';

import { view3d } from '../js/camera3d.js';
import { CHARACTERS } from '../js/config.js';
import { Framing, FRAMING, glide } from '../js/demolition/framing.js';
import { SITE_ROSTER, siteGame } from '../js/demolition/match.js';
import { checksum } from '../js/snapshot.js';

const ASPECT = 16 / 9;

function match(n, seed = 3) {
  const lineup = Array.from({ length: n }, (_, i) => ({ kind: 'cpu', character: CHARACTERS[SITE_ROSTER[i % 3]], level: 'normal' }));
  const game = siteGame({ lineup, seed, pace: 'slower' });
  while (game.phase === 'countdown') game.step([]);
  return game;
}
const place = (game, ...spots) => spots.forEach(([x, y], i) => Object.assign(game.fighters[i], { x, y }));
function settle(framing, game, mine, steps = 150) {
  let shot;
  for (let i = 0; i < steps; i++) shot = framing.step(game, view3d(game.stage, ASPECT), ASPECT, mine);
  return shot;
}
const sees = (shot, f) => Math.abs(f.x - shot.x) < shot.w / 2 && f.y > shot.y - shot.w / ASPECT / 2 && f.y - 60 < shot.y + shot.w / ASPECT / 2;

test('everyone is in the shot while they are near each other', () => {
  const game = match(4);
  place(game, [-200, 0], [-60, 0], [40, -80], [180, 0]);
  const shot = settle(new Framing(), game, []);
  assert.ok(game.fighters.every((f) => sees(shot, f)));
  assert.ok(shot.w <= FRAMING.soft);
});

test('one far from the rest is left out, and is back once they come near', () => {
  const game = match(4);
  const framing = new Framing();
  place(game, [-120, 0], [0, 0], [120, 0], [60, -560]);
  const near = settle(framing, game, [game.fighters[0].id]);
  assert.ok(!sees(near, game.fighters[3]), 'the shot still goes up after them');
  assert.ok(game.fighters.slice(0, 3).every((f) => sees(near, f)));
  place(game, [-120, 0], [0, 0], [120, 0], [60, -60]);
  assert.ok(sees(settle(framing, game, [game.fighters[0].id]), game.fighters[3]));
});

test('a person sent flying is followed, with the stage to get back to', () => {
  const game = match(4);
  place(game, [-120, 0], [0, 0], [120, 0], [60, -400]);
  const shot = settle(new Framing(), game, [game.fighters[3].id]);
  assert.ok(game.fighters.every((f) => sees(shot, f)));
});

test('nobody standing where the fight is gets left out, however spread out they are', () => {
  const game = match(4);
  place(game, [-400, 0], [-380, 0], [-360, 0], [400, 0]);
  const shot = settle(new Framing(), game, [game.fighters[0].id]);
  assert.ok(game.fighters.every((f) => sees(shot, f)));
});

test('a duel never leaves either of them out', () => {
  const game = match(2);
  place(game, [-380, 0], [380, -300]);
  const shot = settle(new Framing(), game, [game.fighters[0].id]);
  assert.ok(game.fighters.every((f) => sees(shot, f)));
});

test('the camera gets there without going past, and sets off gently', () => {
  const view = { left: -2000, right: 2000, top: -1200, bottom: 1200 };
  const target = { x: 300, y: -100, w: 1200 };
  let [last, shot] = [{ x: 0, y: 0, w: 700 }, { x: 0, y: 0, w: 700 }];
  const zooms = [];
  for (let i = 0; i < 120; i++) {
    const next = glide(shot, last, target, view, ASPECT);
    zooms.push(next.w - shot.w);
    [last, shot] = [shot, next];
    assert.ok(shot.x <= 300.01 && shot.w <= 1200.01);
  }
  assert.ok(Math.abs(shot.x - 300) < 1 && Math.abs(shot.y + 100) < 1 && Math.abs(shot.w - 1200) < 1);
  assert.ok(zooms[0] < zooms[2], 'faster after a moment than at first');
});

test('through whole matches the person stays on screen, the shot never jumps, and the game is only read', () => {
  for (const seed of [2, 5]) {
    const game = match(4, seed);
    const framing = new Framing();
    const me = game.fighters[0];
    let shot = null;
    let last = null;
    let speed = 0;
    let lost = 0;
    let frames = 0;
    while (game.phase !== 'over' && frames < 60 * 120) {
      game.step([]);
      const view = view3d(game.stage, ASPECT);
      const before = frames % 200 ? null : checksum(game.snapshot());
      const target = framing.step(game, view, ASPECT, [me.id]);
      if (before !== null) assert.equal(checksum(game.snapshot()), before);
      const next = shot ? glide(shot, last ?? shot, target, view, ASPECT) : target;
      if (shot) {
        const zoom = (next.w - shot.w) / shot.w;
        assert.ok(Math.abs(zoom) < 0.08, `zoomed ${(100 * zoom).toFixed(1)}% in a frame`);
        // (At the ends of the view it stops dead.)
        const free = next.w < view.right - view.left - 1 && next.w / ASPECT < view.bottom - view.top - 1;
        if (free) assert.ok(Math.abs(zoom - speed) < 0.06, `from ${(100 * speed).toFixed(1)}% to ${(100 * zoom).toFixed(1)}% a frame`);
        speed = zoom;
      }
      last = shot;
      shot = next;
      frames++;
      if (!me.out && !sees(shot, me)) lost++;
    }
    assert.ok(lost / frames < 0.02, `off screen ${((100 * lost) / frames).toFixed(1)}% of the time`);
  }
});
