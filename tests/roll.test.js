// Which way round a limb lies about its own length, from one picture to the next (js/roll.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mirrored, rolled } from '../js/roll.js';
import * as THREE from '../js/vendor/three.module.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
const near = (a, b) => assert.ok(a.distanceTo(b) < 1e-6, `${a.toArray()} is not ${b.toArray()}`);

test('the first time it lies as it is told; after that it rolls no faster than it may', () => {
  const x = v(1, 0, 0);
  const first = v(0, 1, 0);
  let was = rolled(THREE, null, first, x, 0.4);
  near(first, v(0, 1, 0));
  const way = v(0, -1, 0.1); // all but half a turn round
  was = rolled(THREE, was, way, x, 0.4);
  assert.ok(Math.abs(way.angleTo(v(0, 1, 0)) - 0.4) < 1e-6);
  assert.ok(Math.abs(way.dot(x)) < 1e-9, 'still square to the limb');
  for (let i = 0; i < 12; i++) was = rolled(THREE, was, way.set(0, -1, 0.1).normalize(), x, 0.4);
  near(way, v(0, -1, 0.1));
});

test('it is carried along when the limb swings', () => {
  const was = rolled(THREE, null, v(0, 1, 0), v(1, 0, 0), 0.4);
  const way = v(-1, 0, 0); // the limb now points up: what was above it is behind
  rolled(THREE, was, way, v(0, 1, 0), 0);
  near(way, v(-1, 0, 0));
});

test('half way round it goes on, not back', () => {
  const x = v(1, 0, 0);
  const at = (a) => new THREE.Vector3(0, Math.cos(a), Math.sin(a));
  let was = rolled(THREE, null, at(0), x, 0.3);
  // What it is told passes the far side as it follows: the short way is the other way then.
  for (const goal of [3, 3.05, 3.3, 3.5, 3.6]) was = rolled(THREE, was, at(goal), x, 0.3);
  assert.ok(Math.abs(was.way.angleTo(at(1.5))) < 1e-6, `at ${Math.atan2(was.way.z, was.way.y)}`);
});

test('drawn again at the same moment nothing moves, and a mirror shows the same thing', () => {
  const was = rolled(THREE, null, v(0, 1, 0), v(1, 0, 0), 0.4);
  const way = v(0, 0, 1);
  rolled(THREE, was, way, v(1, 0, 0), 0);
  near(way, v(0, 1, 0));
  const m = mirrored(rolled(THREE, null, v(-1, 1, 0), v(1, 1, 0), 0.4));
  near(m.way, v(1, 1, 0));
  near(m.axis, v(-1, 1, 0));
});
