// The camera that frames the fighters and the KO punch-in (render.js). Pure parts only: the
// forecast, the framing maths and the Renderer's camera/punch state, with a stub canvas.
import assert from 'node:assert/strict';
import test from 'node:test';

import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { CAMERA, PUNCH, REPLAY, Renderer, clampShot, frameFighters, fullView, koForecast } from '../js/render.js';

const stubCanvas = () => ({ width: 0, height: 0, getContext: () => ({}) });
function renderer(w = 1600, h = 900) {
  const r = new Renderer(stubCanvas());
  r.resize(w, h, 1);
  return r;
}

/** Brawler side-strongs the other at `percent`; calls onHit(game) on the hit step. Returns whether it KO'd. */
function sideStrong(percent, onHit = () => {}) {
  const game = new Game({ characters: ['brawler', 'brawler'] });
  const [a, d] = game.fighters;
  const main = game.stage.byId.main;
  d.placeOnGround(200, main);
  a.placeOnGround(200 - a.moves[a.moveIdFor('side')].hitboxes[0].x, main);
  a.facing = 1;
  d.facing = -1;
  d.percent = percent;
  a.startMove(a.moveIdFor('side'));
  a.attackButton = 'attack';
  let hit = false;
  for (let i = 0; i < 400; i++) {
    game.step([NO_INPUT, NO_INPUT]);
    if (game.events.some((e) => e.type === 'ko' && e.id === d.id)) return true;
    if (!hit && game.events.some((e) => e.type === 'hit' && e.id === d.id)) {
      hit = true;
      onHit(game, d);
    }
    if (hit && d.state !== 'hitstun') return false;
  }
  return false;
}

test('koForecast agrees with what actually happens, low to high percent', () => {
  let sawKo = false;
  let sawSurvive = false;
  for (let p = 0; p <= 200; p += 10) {
    let forecast = null;
    const ko = sideStrong(p, (game, d) => (forecast = koForecast(game, d.id)));
    assert.equal(forecast, ko, `percent ${p}`);
    if (ko) sawKo = true;
    else sawSurvive = true;
  }
  assert.ok(sawKo && sawSurvive, 'the sweep crosses the KO percent');
});

test('koForecast reads the game and never changes it', () => {
  sideStrong(180, (game, d) => {
    const before = JSON.stringify(game);
    assert.equal(koForecast(game, d.id), true);
    assert.equal(JSON.stringify(game), before);
  });
});

test('framing: zooms in on close fighters, never past the full view, never outside it', () => {
  const game = new Game({ characters: ['brawler', 'brawler'] });
  const view = fullView(game.stage.camera, 1600, 900);
  const aspect = 16 / 9;
  const close = frameFighters(game.fighters, view, aspect);
  assert.ok(close.w >= CAMERA.minWidth - 1e-9 && close.w < view.right - view.left, 'closer than the full view');
  // Far apart: as wide as it goes.
  game.fighters[0].x = -900;
  game.fighters[1].x = 900;
  const wide = frameFighters(game.fighters, view, aspect);
  assert.ok(Math.abs(wide.w - (view.right - view.left)) < 1e-6);
  // Any shot stays inside the view.
  for (const shot of [close, wide, clampShot({ x: 5000, y: -5000, w: 300 }, view, aspect)]) {
    const h = shot.w / aspect;
    assert.ok(shot.x - shot.w / 2 >= view.left - 1e-6 && shot.x + shot.w / 2 <= view.right + 1e-6);
    assert.ok(shot.y - h / 2 >= view.top - 1e-6 && shot.y + h / 2 <= view.bottom + 1e-6);
  }
});

test('the camera follows a fighter smoothly and frames nobody as the full view', () => {
  const r = renderer();
  const game = new Game({ characters: ['brawler', 'brawler'] });
  r.addEvents([], 1, game);
  const start = r.cam;
  game.fighters.forEach((f) => (f.x -= 250));
  r.addEvents([], 2, game);
  assert.ok(r.cam.x < start.x && r.cam.x > start.x - 250, 'moves part of the way per step');
  for (const f of game.fighters) f.out = true;
  for (let i = 0; i < 200; i++) r.addEvents([], 3 + i, game);
  const v = r.fullView(game);
  assert.ok(Math.abs(r.cam.w - (v.right - v.left)) < 1);
});

test('a KO hit punches in: the renderer holds the game, snaps the camera in, then lets go', () => {
  const r = renderer();
  let punched = false;
  sideStrong(200, (game) => {
    r.stepCamera(game); // the shot before the hit
    r.addEvents(game.events, game.frame, game);
    assert.ok(r.punch && r.holding, 'punch-in started');
    const before = JSON.stringify(game);
    const w0 = r.cam.w;
    let steps = 0;
    while (r.holding) {
      r.holdStep(game);
      steps++;
    }
    assert.equal(steps, PUNCH.hold);
    assert.ok(r.cam.w < w0 && Math.abs(r.cam.w - PUNCH.width) < 30, 'zoomed in on the victim');
    assert.equal(JSON.stringify(game), before, 'the freeze changes nothing in the game');
    punched = true;
  });
  assert.ok(punched);
  // A hit that won't KO doesn't.
  const r2 = renderer();
  sideStrong(0, (game) => {
    r2.addEvents(game.events, game.frame, game);
    assert.equal(r2.punch, null);
  });
});

test('instant replay: plays the recorded KO (punch-in included) without touching the game', () => {
  const r = renderer();
  // The side strong KO from sideStrong, with the renderer watching every step the way main.js does.
  const g = new Game({ characters: ['brawler', 'brawler'] });
  const [a, d] = g.fighters;
  const main = g.stage.byId.main;
  d.placeOnGround(200, main);
  a.placeOnGround(200 - a.moves[a.moveIdFor('side')].hitboxes[0].x, main);
  a.facing = 1;
  d.facing = -1;
  d.percent = 200;
  a.startMove(a.moveIdFor('side'));
  a.attackButton = 'attack';
  for (let i = 0; i < 150; i++) {
    if (r.holding) r.holdStep(g);
    else {
      g.step([NO_INPUT, NO_INPUT]);
      r.addEvents(g.events, g.frame, g);
    }
  }
  assert.ok(r.history.some((h) => h.events.some((e) => e.type === 'ko')));
  const before = JSON.stringify(g);
  assert.equal(r.startReplay(g), true);
  let steps = 0;
  let punched = false;
  while (r.replayStep() !== null && steps < 2000) {
    steps++;
    if (r.holding) punched = true;
  }
  assert.ok(punched, 'the punch-in plays again in the replay');
  assert.equal(r.replay, null);
  assert.equal(JSON.stringify(g), before);
  assert.ok(steps > REPLAY.slow * 20);
});
