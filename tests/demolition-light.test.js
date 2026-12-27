// The light on the breakable stages: the lamps that blasts and blows go to (js/demolition/particles.js),
// what the haze and the smoke are given to work with, and the fighters' own front light (standout.js).
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../js/vendor/three.module.js';
import { morningLight } from '../js/airport/morning.js';
import { LAMPS, haze } from '../js/demolition/air.js';
import { daylight } from '../js/demolition/daylight.js';
import { Lamps } from '../js/demolition/particles.js';
import { REACH } from '../js/demolition/smoke.js';
import { ownLight } from '../js/demolition/standout.js';

const orange = new THREE.Color(4, 2, 0.4);

test('there are always as many lamps in the scene, and never a hidden one', () => {
  const scene = new THREE.Scene();
  const lamps = new Lamps(THREE, scene);
  const count = () => scene.children.filter((o) => o.isPointLight && o.visible).length;
  assert.equal(count(), REACH);
  for (let i = 0; i < 12; i++) lamps.at(i * 10, 0, 100 + i, { color: orange });
  for (let i = 0; i < 200; i++) lamps.step();
  lamps.draw();
  assert.equal(count(), REACH);
  assert.ok(lamps.lamps.every((l) => l.light.intensity === 0), 'they go out, but stay');
});

test('a lamp goes to whatever is brightest, and its colour never makes it brighter', () => {
  const lamps = new Lamps(THREE, new THREE.Scene());
  for (const power of [300, 1500, 900]) lamps.at(power, 0, power, { color: orange });
  lamps.at(1, 0, 50, { color: orange }); // a tap while three blasts are going
  assert.deepEqual(lamps.lamps.map((l) => l.power).sort((a, b) => a - b), [300, 900, 1500]);
  lamps.at(2, 0, 400, { color: orange });
  assert.deepEqual(lamps.lamps.map((l) => l.power).sort((a, b) => a - b), [400, 900, 1500]);
  for (const { light } of lamps.lamps) assert.ok(Math.abs(Math.max(light.color.r, light.color.g, light.color.b) - 1) < 1e-9);
});

test('a fire keeps the lamp it has', () => {
  const lamps = new Lamps(THREE, new THREE.Scene());
  const fire = {};
  for (let i = 0; i < 30; i++) {
    lamps.at(5, 5, 150 + (i % 3) * 20, { color: orange, of: fire });
    lamps.step();
  }
  assert.equal(lamps.lamps.filter((l) => l.power > 0).length, 1);
});

test('both stages say how thick their haze is, at every moment', () => {
  for (const at of [daylight, morningLight]) {
    for (let k = 0; k <= 1.0001; k += 0.05) {
      const { thick, misty, backPower, keyPower } = at(Math.min(1, k));
      assert.ok(thick > 0 && thick < 0.0002 && misty > 0 && misty < 2);
      assert.ok(keyPower > 0 && backPower > 0);
    }
  }
  assert.ok(LAMPS >= REACH + 4, 'room for the lamps that stand there as well');
  assert.match(haze(''), new RegExp(`lampAt\\[${LAMPS}\\]`));
});

test("the fighters' own light is warm at sunset and cool at night", () => {
  const [dusk, night] = [ownLight(0), ownLight(1)];
  assert.ok(dusk[0] > dusk[2] && night[2] > night[0]);
  assert.ok([...dusk, ...night].every((v) => v > 1 && v < 3));
});
