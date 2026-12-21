// Chud's 3D model: the file is game-sized and skinned to the joints chudmodel.js drives, the
// licence credit stays put, and every pose keeps his planted feet on the floor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ChudModel, readGlb, elbowBend, kneeBend } from '../js/chudmodel.js';
import * as THREE from '../js/vendor/three.module.js';
import { Game } from '../js/game.js';
import { layoutOf, poseFigure } from '../js/figure.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const load = () => {
  const b = read('assets/chud.glb');
  return readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};

test('chud.glb is small enough to ship and fully skinned', () => {
  const { json, accessor } = load();
  const prim = json.meshes[0].primitives[0];
  assert.ok(json.accessors[prim.indices].count / 3 < 30000, 'triangles');
  assert.ok(read('assets/chud.glb').length < 1.5e6, 'bytes');
  const joints = json.skins[0].joints.length;
  const { array: w } = accessor(prim.attributes.WEIGHTS_0);
  const { array: j } = accessor(prim.attributes.JOINTS_0);
  for (let i = 0; i < w.length; i += 4) {
    assert.equal(w[i] + w[i + 1] + w[i + 2] + w[i + 3], 255, `weights of vertex ${i / 4}`);
    for (let k = 0; k < 4; k++) assert.ok(j[i + k] < joints);
  }
});

test('the Meshy credit its licence asks for is in the credits, the file and on screen', () => {
  assert.match(read('CREDITS.md').toString(), /Meshy[\s\S]*CC BY 4\.0/);
  assert.match(load().json.asset.copyright, /Meshy.*CC BY 4\.0/);
  assert.match(read('js/render3d.js').toString(), /Meshy \(CC BY 4\.0\)/);
});

test('limbs fold as the pose shortens them', () => {
  assert.ok(elbowBend(8, 15) > elbowBend(15, 15) && elbowBend(15, 15) > elbowBend(40, 15));
  assert.ok(kneeBend(4, 9) > kneeBend(9, 9));
});

test('posing gives finite bones and puts a standing Chud on the floor', () => {
  const f = new Game().fighters[0];
  const L = layoutOf(f);
  const m = new ChudModel(THREE, load(), { height: L.height });
  m.pose(f, L, poseFigure(f, L, 10), 10);
  m.object.updateMatrixWorld(true);
  for (const b of Object.values(m.bones)) assert.ok(b.matrixWorld.elements.every(Number.isFinite), b.name);
  assert.ok(Math.abs(m.lowestSole()) < 1e-6);
  const y = (n) => new THREE.Vector3().setFromMatrixPosition(m.bones[n].matrixWorld).y;
  assert.ok(y('head') > y('hips') && y('hips') > y('shinR') && y('shinR') > y('footR') && y('footR') > 0);
});
