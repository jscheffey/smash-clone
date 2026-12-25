// How the 3D fighters roll, dodge in the air, hang on a ledge and climb it (js/evade.js), on their real models.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLIMB, DODGE, ROLL, armTo, climbing, dodging, hanging } from '../js/evade.js';
import { FighterModel, readGlb } from '../js/model3d.js';
import { MODELS_3D } from '../js/models3d.js';
import { layoutOf } from '../js/figure.js';
import { Game } from '../js/game.js';
import * as THREE from '../js/vendor/three.module.js';

const KEYS = Object.keys(MODELS_3D);
const TAU = Math.PI * 2;
const models = {};
/** A fighter stood on the stage with its model, at rest. */
function stand(key) {
  const f = new Game({ characters: [key, 'brawler'] }).fighters[0];
  const L = layoutOf(f);
  const m = (models[key] ??= () => {
    const b = readFileSync(new URL(`../assets/${MODELS_3D[key].url.pathname.split('/').pop()}`, import.meta.url));
    return new FighterModel(THREE, MODELS_3D[key], readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), { height: L.height });
  })();
  let t = 0;
  const step = (ctx = {}) => {
    m.step(f, L, t++, ctx);
    m.pose(f, L);
    m.object.updateMatrixWorld(true);
  };
  for (let i = 0; i < 30; i++) step();
  return { f, L, m, step };
}
const at = (m, n) => new THREE.Vector3().setFromMatrixPosition(m.bones[n].matrixWorld);
/** The lowest of the skin itself, height over the floor (world units). */
function lowest(m) {
  const p = m.mesh.geometry.attributes.position;
  const v = new THREE.Vector3();
  let low = Infinity;
  for (let i = 0; i < p.count; i += 7) low = Math.min(low, m.mesh.applyBoneTransform(i, v.fromBufferAttribute(p, i)).applyMatrix4(m.mesh.matrixWorld).y);
  return low;
}

test('every key pose has the same channels', () => {
  for (const keys of [...Object.values(ROLL), DODGE, CLIMB]) {
    for (const [, k] of keys) assert.deepEqual(Object.keys(k), Object.keys(keys[0][1]));
    assert.equal(keys[0][0], 0);
    assert.equal(keys.at(-1)[0], 1);
  }
});

for (const key of KEYS) {
  test(`${MODELS_3D[key].name} rolls on the floor: never through it nor over it`, () => {
    const { f, L, m, step } = stand(key);
    f.dodgeDir = 1;
    f.state = 'roll';
    let [head, gone] = [Infinity, 0];
    let last = null;
    for (let i = 0; i < f.p.rollFrames; i++) {
      f.stateFrame = i;
      step();
      const low = lowest(m);
      assert.ok(low > -0.05 * L.height && low < 0.05 * L.height, `step ${i}: ${(low / L.height).toFixed(3)} of his height`);
      head = Math.min(head, at(m, 'head').y / L.height);
      const now = at(m, 'handR').sub(at(m, 'hips'));
      if (last) gone += now.distanceTo(last) > 0.004 * L.height ? 1 : 0;
      last = now;
    }
    // Over his head, or down on his hip; Napoleon wouldn't dream of it.
    if (key === 'napoleon') assert.ok(head > 0.5, 'upright');
    else assert.ok(head < 0.5, `head at ${head.toFixed(2)}`);
    assert.ok(gone > f.p.rollFrames * 0.6, 'and he keeps moving');
    f.state = 'idle';
    f.stateFrame = 0;
    step();
    assert.ok(at(m, 'head').y > at(m, 'hips').y && Math.abs(lowest(m)) < 0.08 * L.height, 'up on his feet at the end of it');
  });

  test(`${MODELS_3D[key].name} hangs by both hands, and climbs with them on the corner and then a foot`, () => {
    const { f, L, m, step } = stand(key);
    const p = f.p;
    const side = p.ecbWidth / 2;
    const drop = Math.round(p.ledgeHang * p.ecbHeight);
    const hand = (up, over = 0) => ({ extra: { hand: [side - over + 10 * L.scale, up - 4 - drop] } }); // as fighters.js has it, `up` of the way up
    const off = (name, x, y) => at(m, name).sub(new THREE.Vector3(x, y, at(m, name).z)).length() / L.height;
    f.groundId = null;
    f.state = 'ledge';
    for (let i = 0; i < 60; i++) {
      f.stateFrame = i;
      step(hand(0));
      if (i > 3) for (const S of ['R', 'L']) assert.ok(off(`hand${S}`, side, drop) < 0.09, `hanging, step ${i}: ${S} ${off(`hand${S}`, side, drop).toFixed(3)}`);
    }
    f.state = 'ledgeclimb';
    const n = f.ledgeParam('ledgeClimbFrames');
    const rise = Math.ceil(n * 0.6);
    let foot = null;
    for (let i = 0; i < n; i++) {
      f.stateFrame = i;
      const up = drop * Math.min(1, i / rise);
      const over = i > rise ? ((p.ecbWidth + 4) * (i - rise)) / (n - rise) : 0;
      step(hand(up, over));
      const [x, y] = [side - over, drop - up];
      if (i > 1 && i < n * 0.5) for (const S of ['R', 'L']) assert.ok(off(`hand${S}`, x, y) < 0.09, `climbing, step ${i}: ${S} ${off(`hand${S}`, x, y).toFixed(3)}`);
      if (i > n * 0.55) {
        const now = at(m, 'footR').sub(new THREE.Vector3(x, y, 0));
        foot ??= now;
        assert.ok(now.distanceTo(foot) < 0.06 * L.height, `the foot he put up stays there, step ${i}: ${(now.distanceTo(foot) / L.height).toFixed(3)}`);
      }
    }
  });
}

test('rolling off an edge, he goes on as he was', () => {
  const heads = (edge) => {
    const { f, m, step } = stand('brawler');
    Object.assign(f, { dodgeDir: 1, state: 'roll' });
    return Array.from({ length: 16 }, (_, i) => {
      if (i === edge) f.groundId = null;
      f.stateFrame = i;
      step();
      return at(m, 'head').y;
    });
  };
  const [on, off] = [heads(-1), heads(9)];
  on.forEach((y, i) => assert.ok(Math.abs(y - off[i]) < 4, `step ${i}: ${y.toFixed(1)} and ${off[i].toFixed(1)}`));
});

test('a dodge in the air goes once round, the way he is going', () => {
  const { p } = stand('brawler').f;
  const f = { p, facing: 1, dodgeDir: 1 };
  assert.ok(Math.abs(dodging(f, p.airDodgeFrames).spin - TAU) < 1e-9);
  assert.ok(dodging({ ...f, dodgeDir: -1 }, p.airDodgeFrames).spin < -6);
  assert.ok(dodging(f, 8).turn > 0.3 && dodging({ ...f, facing: -1 }, 8).turn < -0.3, 'leaning into it');
  assert.equal(Math.abs(dodging({ ...f, dodgeDir: 0 }, 8).turn), 0);
  for (let i = 1; i < p.airDodgeFrames; i++) assert.notDeepEqual(dodging(f, i), dodging(f, i - 1));
});

test('an arm reaches what it is put on, and stretches only so far', () => {
  for (const [x, y] of [[0.3, -0.35], [0.1, 0.4], [-0.2, 0.3], [0.45, 0.2]]) {
    const { angle, bend, grow } = armTo(x, y, 0.32, 0.234);
    assert.equal(grow, 1);
    const [a, b] = [angle + bend / 2, angle - bend / 2];
    assert.ok(Math.abs(0.32 * Math.cos(a) + 0.234 * Math.cos(b) - x) < 1e-9 && Math.abs(0.32 * Math.sin(a) + 0.234 * Math.sin(b) - y) < 1e-9);
  }
  assert.equal(armTo(0, 3, 0.32, 0.234).grow, 1.4);
  assert.ok(hanging(0).above > 0.2 && Math.abs(hanging(60).above) < 0.001, 'he drops on to his arms');
  assert.equal(climbing(0.5).hold, 1);
  assert.equal(climbing(1).hold, 0);
});
