// The ?render=3d camera (camera3d.js): closer than the 2D one, but it never loses anyone who is
// inside the view it is allowed to show, and whatever is past that gets an edge marker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAMERA3D, cameraPose, edgeMarker, mixShot, shot3d, stepShot, view3d } from '../js/camera3d.js';
import { frameFighters, fullView } from '../js/render.js';
import { STAGES, createStage } from '../js/stage.js';

const WIDE = 16 / 9;
const ASPECTS = [WIDE, 4 / 3, 2.165]; // desktop, tablet, a phone on its side
const HEIGHT = () => 90;
const at = (x, y = 0) => ({ x, y, out: false });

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

test('the 3D camera sits much closer than the 2D one at the start of a match', () => {
  const stage = createStage('arena');
  const fighters = [at(-160), at(160)];
  const near = shot3d(fighters, view3d(stage, WIDE), WIDE, HEIGHT);
  const flat = frameFighters(fighters, fullView(stage.camera, 16, 9), WIDE, HEIGHT);
  assert.ok(near.w <= flat.w * 0.85, `${near.w} vs ${flat.w}`);
  const together = shot3d([at(-30), at(30)], view3d(stage, WIDE), WIDE, HEIGHT);
  assert.equal(together.w, CAMERA3D.minWidth);
});

test('fighters far apart, high or low are all on screen, on both stages and any shape of screen', () => {
  for (const key of Object.keys(STAGES)) {
    const stage = createStage(key);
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
        const shot = shot3d(fighters, view, aspect, HEIGHT);
        for (const f of fighters) {
          for (const y of [f.y, f.y - HEIGHT()]) {
            const p = project(shot, aspect, f.x, y);
            assert.ok(Math.abs(p.x) < 1 && Math.abs(p.y) < 1, `${key} ${aspect.toFixed(2)}: (${f.x}, ${y}) at ${p.x.toFixed(4)}, ${p.y.toFixed(4)}`);
          }
        }
      }
    }
  }
});

test('a shot never shows past its view, however far someone flies', () => {
  const stage = createStage('arena');
  const view = view3d(stage, WIDE);
  const shot = shot3d([at(0), at(5000, -5000)], view, WIDE, HEIGHT);
  const h = shot.w / WIDE;
  assert.ok(shot.x - shot.w / 2 >= view.left - 1e-9 && shot.x + shot.w / 2 <= view.right + 1e-9);
  assert.ok(shot.y - h / 2 >= view.top - 1e-9 && shot.y + h / 2 <= view.bottom + 1e-9);
});

test('?camera=0 shows the whole view', () => {
  const view = view3d(createStage('construction'), WIDE);
  const shot = shot3d([at(0)], view, WIDE, HEIGHT, false);
  assert.ok(Math.abs(shot.w - Math.min(view.right - view.left, (view.bottom - view.top) * WIDE)) < 1e-9);
});

test('the camera eases toward its shot, backing off faster than it closes in', () => {
  const view = view3d(createStage('arena'), WIDE);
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

test('edge markers point at what is off the screen, clear of the damage cards', () => {
  const box = (x, y) => ({ left: x - 10, right: x + 10, top: y - 40, bottom: y });
  assert.equal(edgeMarker(box(640, 360), 1280, 720), null);
  assert.equal(edgeMarker(box(1285, 360), 1280, 720), null, 'partly on screen');
  const right = edgeMarker(box(1500, 360), 1280, 720, 26, 110);
  assert.equal(right.x, 1280 - 26);
  assert.ok(Math.abs(right.angle) < 1e-9);
  assert.equal(edgeMarker(box(1500, -300), 1280, 720, 26, 110, 56).y, 56, 'below the corner banner');
  const below = edgeMarker(box(400, 900), 1280, 720, 26, 110);
  assert.equal(below.y, 720 - 110);
  assert.ok(Math.abs(below.angle - Math.PI / 2) < 1e-9);
});

test('the default page does not load the 3D camera', () => {
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.doesNotMatch(main, /camera3d/);
});
