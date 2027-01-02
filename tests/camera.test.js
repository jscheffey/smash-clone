// The camera's arithmetic (camera3d.js): it never loses anyone who is inside the view that it may show, and
// never shows past that; and the forecast of whether a blow is a knockout (koForecast, demolition/blows.js),
// which is what the finish goes by. What it frames in a fight, and when, is demolition-framing.test.js's.
import assert from 'node:assert/strict';
import test from 'node:test';

import { createGateStage } from '../js/airport/gate.js';
import { CAMERA3D, cameraPose, clampShot, frameFighters, mixShot, stepShot, view3d } from '../js/camera3d.js';
import { koForecast } from '../js/demolition/blows.js';
import { createSiteStage } from '../js/demolition/site.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';

const WIDE = 16 / 9;
const ASPECTS = [WIDE, 4 / 3, 2.165]; // desktop, tablet, a phone on its side
const STAGES = { 'the Demolition Site': createSiteStage(), 'the Airport': createGateStage() };
const HEIGHT = () => 90;
const at = (x, y = 0) => ({ x, y, out: false });
const inside = (shot, view, aspect) => {
  const h = shot.w / aspect;
  return shot.x - shot.w / 2 >= view.left - 1e-6 && shot.x + shot.w / 2 <= view.right + 1e-6 && shot.y - h / 2 >= view.top - 1e-6 && shot.y + h / 2 <= view.bottom + 1e-6;
};

/** Perspective projection of a sim point at the fighters' depth: screen -1..1 each way. */
function project(shot, aspect, x, y) {
  const { position: [cx, cy, cz], target: [tx, ty] } = cameraPose(shot, aspect);
  const fy = ty - cy;
  const fz = -cz;
  const n = Math.sqrt(fy * fy + fz * fz);
  const dx = x - cx;
  const dy = -y - cy;
  const dz = -cz;
  const depth = (dy * fy + dz * fz) / n;
  const up = (dy * -fz + dz * fy) / n;
  const tan = Math.tan((CAMERA3D.fov * Math.PI) / 360);
  assert.equal(tx, cx); // never turned sideways
  return { x: dx / (depth * tan * aspect), y: up / (depth * tan) };
}

test('it closes in on two who are close, and not past its closest', () => {
  for (const [name, stage] of Object.entries(STAGES)) {
    const view = view3d(stage, WIDE);
    const near = frameFighters([at(-160), at(160)], view, WIDE, HEIGHT);
    assert.ok(near.w < 0.6 * (view.right - view.left), `${name}: ${near.w}`);
    assert.equal(frameFighters([at(-30), at(30)], view, WIDE, HEIGHT).w, CAMERA3D.minWidth);
  }
});

test('fighters far apart, high or low are all on screen, on both stages and any shape of screen', () => {
  for (const [name, stage] of Object.entries(STAGES)) {
    const box = stage.camera;
    const spreads = [
      [at(-160), at(160)],
      [at(box.left), at(box.right)],
      [at(0, box.top), at(0, 0)],
      [at(box.left, box.top), at(box.right, box.bottom)],
      [at(box.right - 40, box.bottom), at(box.right, 0)],
      [at(box.left, 0), at(-200, box.top), at(150, 0), at(box.right, box.bottom)],
    ];
    for (const aspect of ASPECTS) {
      const view = view3d(stage, aspect);
      for (const fighters of spreads) {
        const shot = frameFighters(fighters, view, aspect, HEIGHT);
        for (const f of fighters) {
          for (const y of [f.y, f.y - HEIGHT()]) {
            const p = project(shot, aspect, f.x, y);
            assert.ok(Math.abs(p.x) < 1 && Math.abs(p.y) < 1, `${name} ${aspect.toFixed(2)}: (${f.x}, ${y}) at ${p.x.toFixed(4)}, ${p.y.toFixed(4)}`);
          }
        }
      }
    }
  }
});

test('a shot never shows past its view, however far someone flies', () => {
  for (const stage of Object.values(STAGES)) {
    const view = view3d(stage, WIDE);
    assert.ok(inside(frameFighters([at(0), at(5000, -5000)], view, WIDE, HEIGHT), view, WIDE));
    assert.ok(inside(clampShot({ x: 5000, y: -5000, w: 300 }, view, WIDE), view, WIDE));
    // With nobody in, all there is to see.
    const all = frameFighters([{ ...at(0), out: true }], view, WIDE, HEIGHT);
    assert.ok(Math.abs(all.w - (view.right - view.left)) < 1e-6);
  }
});

test('the camera eases toward its shot, backing off faster than it closes in', () => {
  const view = view3d(STAGES['the Demolition Site'], WIDE);
  const a = { x: 0, y: -100, w: 600 };
  const b = { x: 0, y: -100, w: 1200 };
  const out = stepShot(a, b, view, WIDE).w - a.w;
  const back = b.w - stepShot(b, a, view, WIDE).w;
  assert.ok(out > 0 && back > 0 && out > back * 2);
  let shot = a;
  for (let i = 0; i < 60; i++) shot = stepShot(shot, b, view, WIDE);
  assert.ok(Math.abs(shot.w - b.w) < 1);
  assert.deepEqual(mixShot(a, b, 0.5), { x: 0, y: -100, w: 900 });
  // The punch-in closes the same share of the gap each step, faster than easing in.
  const snapped = stepShot(b, a, view, WIDE, 0.4);
  assert.ok(Math.abs(snapped.w - (b.w + (a.w - b.w) * 0.4)) < 1e-9);
  assert.ok(CAMERA3D.punchWidth < CAMERA3D.minWidth, 'the match-winning hit zooms closer than play does');
});

/** Chud's Haymaker on another Chud at `percent`; calls onHit(game) on the hit step. Returns whether it knocked him out. */
function haymaker(percent, onHit) {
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
    const ko = haymaker(p, (game, d) => (forecast = koForecast(game, d.id)));
    assert.equal(forecast, ko, `percent ${p}`);
    if (ko) sawKo = true;
    else sawSurvive = true;
  }
  assert.ok(sawKo && sawSurvive, 'the sweep crosses the KO percent');
});

test('koForecast reads the game and never changes it', () => {
  haymaker(180, (game, d) => {
    d.cooldowns = { sspecial: 170 }; // (once shared with the copy: every hard hit ran it down)
    const before = JSON.stringify(game);
    assert.equal(koForecast(game, d.id), true);
    assert.equal(JSON.stringify(game), before);
  });
});
