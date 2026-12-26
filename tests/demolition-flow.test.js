// Smooth motion on the breakable stages (flow.js, stride.js), on the real models: turning round and
// going from one thing to another jump nothing, a strike still lands where it should, and a planted
// foot goes back about as fast as its fighter goes forward.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NO_INPUT } from '../js/input.js';
import { shudder } from '../js/grapple3d.js';
import { layoutOf } from '../js/figure.js';
import { FighterModel, readGlb } from '../js/model3d.js';
import { MODELS_3D } from '../js/models3d.js';
import * as THREE from '../js/vendor/three.module.js';
import { siteGame } from '../js/demolition/match.js';
import { FLOW, Flow, leftOver, mirrorTurn, otherSide, spinLeft } from '../js/flow.js';
import { Alive } from '../js/demolition/alive.js';
import { FOOT_SPEED, STRIDE, Stride, strideOf } from '../js/stride.js';

const glb = (key) => {
  const b = readFileSync(new URL(`../assets/${MODELS_3D[key].url.pathname.split('/').pop()}`, import.meta.url));
  return readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
const clipsOf = (key) => {
  const { clips } = MODELS_3D[key];
  return clips ? JSON.parse(readFileSync(new URL(`../assets/${clips.pathname.split('/').pop()}`, import.meta.url))) : null;
};

/** One of them alone on the deck, drawn as the stage draws them; `flow` and `stride` can be left out. */
function mover(key, { flow = true, stride = true } = {}) {
  const game = siteGame({ pace: 'slower', seed: 1, countdownFrames: 0, lineup: [{ kind: 'player', character: key }, { kind: 'dummy', character: 'brawler' }] });
  const [f, other] = game.fighters;
  f.placeOnGround(-250, game.stage.byId.deck0);
  other.placeOnGround(420, game.stage.byId.deck0);
  f.facing = 1;
  const L = layoutOf(f);
  const facing = new THREE.Group();
  const model = new FighterModel(THREE, MODELS_3D[key], glb(key), { height: L.height, clips: clipsOf(key) });
  facing.add(model.object);
  const alive = new Alive(THREE, model, key);
  const steps = new Stride(model, key, alive);
  const { mood } = model;
  model.mood = (world, hips, ...rest) => {
    if (stride) steps.pose(world, hips, rest[2]);
    mood(world, hips, ...rest);
  };
  const flowing = flow ? new Flow(THREE, model, { held: key === 'slugger' }) : null;
  const step = (input = NO_INPUT) => {
    game.step([input]);
    model.step(f, L, game.frame, {});
    if (stride) steps.step(f);
    alive.step(f, game, [], []);
    flowing?.step(f, false);
    facing.scale.x = f.facing;
    model.pose(f, L, 1);
    facing.updateWorldMatrix(true, true);
    return ['head', 'handR', 'handL', 'footR', 'footL'].map((b) => model.bones[b].getWorldPosition(new THREE.Vector3()).divideScalar(L.height));
  };
  for (let i = 0; i < 40; i++) step();
  return { game, f, model, step };
}

/** The furthest anything on screen went in one step. (After a turn left and right have swapped, but not on screen.) */
const jump = (a, b) => {
  const swapped = [b[0], b[2], b[1], b[4], b[3]];
  const far = (to) => Math.max(...a.map((p, i) => p.distanceTo(to[i])));
  return Math.min(far(b), far(swapped));
};

test('left and right swap in a mirror, and twice is as before', () => {
  assert.equal(otherSide('handR'), 'handL');
  assert.equal(otherSide('thighL'), 'thighR');
  assert.equal(otherSide('hips'), 'hips');
  // Turned a little to the left, in a mirror, is turned a little to the right.
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0.5, 0.2));
  const v = new THREE.Vector3(0.2, 0.7, -0.4);
  const seen = v.clone().applyQuaternion(q).multiply(new THREE.Vector3(-1, 1, 1));
  const m = mirrorTurn(q.clone());
  assert.ok(v.clone().multiply(new THREE.Vector3(-1, 1, 1)).applyQuaternion(m).distanceTo(seen) < 1e-6);
  assert.ok(mirrorTurn(m).angleTo(q) < 1e-6);
});

test('the old pose goes gently, at first and at the end', () => {
  assert.equal(leftOver(0), 1);
  assert.equal(leftOver(1), 0);
  assert.ok(leftOver(0.5) <= 0.5);
  assert.ok(1 - leftOver(0.05) < 0.02 && leftOver(0.95) < 0.02);
  for (let u = 0.1; u <= 1; u += 0.1) assert.ok(leftOver(u) < leftOver(u - 0.1));
});

test('a somersault cut short goes on round, not back', () => {
  assert.ok(Math.abs(spinLeft(0.2, 0, 0) - 0.2) < 1e-9);
  assert.ok(Math.abs(spinLeft(Math.PI * 2 + 0.2, 0, 0.3) - 0.2) < 1e-9, 'a whole turn is nowhere');
  // Two radians round and going on: four more and a bit, the way it was going.
  assert.ok(Math.abs(spinLeft(2, 0, 0.3) - (2 - Math.PI * 2)) < 1e-9);
  assert.ok(Math.abs(spinLeft(2, 0, -0.3) - 2) < 1e-9, 'on its way back already');
});

for (const key of ['brawler', 'kettle', 'slugger', 'napoleon', 'professor']) {
  test(`turning round jumps nothing: ${key}`, () => {
    const worst = (options) => {
      const m = mover(key, options);
      let was = m.step();
      let most = 0;
      for (const x of [1, -1, 1]) for (let i = 0; i < 24; i++) {
        const now = m.step({ ...NO_INPUT, dirX: x });
        most = Math.max(most, jump(was, now));
        was = now;
      }
      return most;
    };
    const [before, after] = [worst({ flow: false }), worst()];
    assert.ok(after < 0.24, `${after.toFixed(2)} of a body's height in one step (${before.toFixed(2)} without)`);
    assert.ok(after < before);
  });

  test(`a blow is where it was when it lands: ${key}`, () => {
    const at = (options) => {
      const m = mover(key, options);
      for (let i = 0; i < 12; i++) m.step({ ...NO_INPUT, dirX: 1 });
      m.step({ ...NO_INPUT, attackPressed: true, attack: true });
      for (let i = 0; i < 60; i++) {
        const pose = m.step();
        if (m.f.move && m.f.stateFrame >= m.f.move.startup + 1) return [m.f.moveId, pose];
      }
      return null;
    };
    const [a, b] = [at({ flow: false, stride: false }), at({ stride: false })];
    assert.ok(a && b);
    assert.equal(a[0], b[0]);
    for (const i of [1, 2]) assert.ok(a[1][i].distanceTo(b[1][i]) < 0.12, `${a[0]} ${i}: ${a[1][i].distanceTo(b[1][i]).toFixed(3)}`);
  });
}

test('quicker legs and longer steps make up what the run cycle lacks, up to a point', () => {
  assert.deepEqual(strideOf('professor', 6, 6), [1, 1], 'his is right already');
  assert.deepEqual(strideOf('slugger', 0, 6), [1, 1], 'standing');
  for (const key of Object.keys(FOOT_SPEED)) {
    const [quicker, longer] = strideOf(key, 6, 6);
    assert.ok(quicker >= 1 && quicker <= STRIDE.most[0] && longer >= 1 && longer <= STRIDE.most[1]);
    assert.ok(FOOT_SPEED[key] * quicker * longer > 5.4, key);
    assert.deepEqual(strideOf(key, -6, 6), [quicker, longer]);
  }
});

test('a landed blow shakes whoever took it, less and less, and not who dealt it', () => {
  const most = (f) => Math.max(...Array.from({ length: 40 }, (_, t) => Math.hypot(...shudder({ vx: 6, vy: -8, ...f }, t))));
  assert.equal(most({ hitpause: 8, state: 'attack' }), 0);
  assert.equal(most({ hitpause: 0, state: 'hitstun' }), 0);
  const [long, short] = [most({ hitpause: 14, state: 'hitstun' }), most({ hitpause: 1, state: 'hitstun' })];
  assert.ok(long > 2 * short && short > 0 && long < 6);
  const at = (t) => shudder({ hitpause: 8, state: 'hitstun', vx: 6, vy: -8 }, t);
  assert.ok(Math.abs(at(4)[1] / at(4)[0] - 8 / 6) < 1e-9 && at(4)[0] > 0, 'along the way they are about to fly');
  assert.ok(at(5)[0] < 0, 'and back again, every step');
});

test("a runner's planted foot stays about where it is", () => {
  const slip = (key, options) => {
    const m = mover(key, options);
    for (let i = 0; i < 20; i++) m.step({ ...NO_INPUT, dirX: 1 });
    const poses = Array.from({ length: 60 }, () => m.step({ ...NO_INPUT, dirX: 1 }));
    // Planted: as low as that foot gets.
    const speeds = [3, 4].flatMap((foot) => {
      const floor = Math.min(...poses.map((p) => p[foot].y)) + 0.012;
      return poses.slice(1).flatMap((p, i) => (p[foot].y < floor && poses[i][foot].y < floor ? [poses[i][foot].x - p[foot].x] : []));
    });
    return (speeds.reduce((a, b) => a + b, 0) / speeds.length) * layoutOf(m.f).height / Math.abs(m.f.vx);
  };
  const [before, after] = [slip('slugger', { stride: false }), slip('slugger')];
  assert.ok(before < 0.5, `it did skate (${before.toFixed(2)})`);
  assert.ok(after > 0.7 && after < 1.35, `${after.toFixed(2)} of how fast he goes`);
  for (const key of ['brawler', 'kettle', 'napoleon', 'professor']) {
    const each = slip(key);
    assert.ok(each > 0.85 && each < 1.35, `${key}: ${each.toFixed(2)}`);
  }
});

for (const key of Object.keys(MODELS_3D)) {
  test(`spinning in the air, the head goes round with the body: ${key}`, () => {
    const { f, model, step } = mover(key);
    const jump = { ...NO_INPUT, jump: true, jumpPressed: true };
    step(jump);
    for (let i = 0; i < 22; i++) step();
    step(jump);
    assert.ok(f.doubleJumpTimer > 0, 'the second jump');
    const [now, was] = [new THREE.Quaternion(), new THREE.Quaternion()];
    model.bones.head.getWorldQuaternion(was);
    let most = 0;
    for (let i = 0; i < 40 && !f.grounded; i++) {
      step();
      most = Math.max(most, model.bones.head.getWorldQuaternion(now).angleTo(was));
      was.copy(now);
    }
    assert.ok(most < 1.1, `${most} radians in a step`);
  });
}

for (const [key, move] of [['slugger', 'side'], ['napoleon', 'side'], ['professor', 'jab'], ['professor', 'side']]) {
  test(`a fist does not flip over on what it holds: ${key}'s ${move}`, () => {
    const { f, model, step } = mover(key);
    const hands = ['handR', 'handL'];
    const was = {};
    let most = 0;
    f.startMove(move);
    for (let i = 0; i < 60; i++) {
      step();
      for (const h of hands) {
        const q = model.world[h].clone();
        if (was[h]) most = Math.max(most, q.angleTo(was[h]));
        was[h] = q;
      }
    }
    assert.ok(most < 1.5, `${most} radians in a step`);
  });
}

test('folded thin for the Wormhole, the Professor is never inside out', () => {
  const { f, model, step } = mover('professor');
  f.startMove('uspecial');
  let thin = 1;
  for (let i = 0; i < 40; i++) {
    step();
    thin = Math.min(thin, model.object.scale.x);
  }
  assert.ok(thin > 0 && thin < 0.1, `${thin}`);
});
