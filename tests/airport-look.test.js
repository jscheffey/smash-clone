import assert from 'node:assert/strict';
import test from 'node:test';
import { CLOUDS, inside } from '../js/airport/clouds.js';
import { GATE } from '../js/airport/gate.js';
import { softBox } from '../js/demolition/geo.js';
import * as THREE from '../js/vendor/three.module.js';

test('there are no clouds to draw before the jet is off the ground', () => {
  assert.ok(CLOUDS.from > GATE.apron.top, 'they cost the most of anything in the picture: not while it stands at the gate');
  assert.ok(CLOUDS.from < CLOUDS.low, 'they come in overhead, before it reaches them');
  assert.equal(inside(GATE.apron.top), 0);
});

test('the jet climbs into the clouds and out above them once, without a jolt', () => {
  let before = inside(0);
  let turns = 0;
  let rising = true;
  let most = 0;
  for (let up = 5; up < CLOUDS.high; up += 5) {
    const now = inside(up);
    assert.ok(now >= 0 && now <= 1);
    assert.ok(Math.abs(now - before) < 0.04, `a jump at ${up}`);
    if (rising && now < before) {
      rising = false;
      turns++;
    } else if (!rising && now > before) turns += 10;
    before = now;
    most = Math.max(most, now);
  }
  assert.equal(most, 1);
  assert.equal(turns, 1);
  assert.equal(before, 0, 'above them the sky is clear');
});

test('a rounded box is as big as it was asked for, and its faces and their light all look outward', () => {
  for (const [w, h, d, r] of [[100, 40, 20, 4], [6, 80, 6, 10], [30, 2, 50, 1]]) {
    const g = softBox(THREE, w, h, d, r);
    g.computeBoundingBox();
    const size = g.boundingBox.getSize(new THREE.Vector3());
    for (const [got, want] of [[size.x, w], [size.y, h], [size.z, d]]) assert.ok(Math.abs(got - want) < 1e-3, `${got} wide, not ${want}`);
    const { position, normal } = g.attributes;
    const at = (i) => new THREE.Vector3().fromBufferAttribute(position, g.index.getX(i));
    for (let i = 0; i < g.index.count; i += 3) {
      const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
      const face = b.clone().sub(a).cross(c.clone().sub(a));
      if (face.length() < 1e-6) continue;
      const middle = a.add(b).add(c).divideScalar(3);
      assert.ok(face.dot(middle) > 0, 'a face is inside out');
      for (let k = 0; k < 3; k++) assert.ok(face.dot(new THREE.Vector3().fromBufferAttribute(normal, g.index.getX(i + k))) > 0, 'lit from the wrong side');
    }
    for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(new THREE.Vector3().fromBufferAttribute(normal, i).length() - 1) < 1e-5);
  }
});
