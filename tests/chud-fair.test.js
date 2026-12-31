// How Chud's forward air, the flying hip thrust, looks: the pose, the wink, the star that swells out of
// his belt buckle, and what comes off that star on the breakable stages. (What it does to whoever it
// hits is in tests/chud-juiceboy.test.js.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normaliseMoves } from '../js/combat.js';
import { CHARACTERS } from '../js/config.js';
import { starring, winking } from '../js/chudmoves.js';
import { winked } from '../js/chudprops.js';
import { layoutOf, timingOf } from '../js/figure.js';
import { NO_INPUT } from '../js/input.js';
import { FighterModel, readGlb } from '../js/model3d.js';
import { MODELS_3D } from '../js/models3d.js';
import { Fighters } from '../js/demolition/fighters.js';
import { QUIET, siteGame } from '../js/demolition/match.js';
import { Particles } from '../js/demolition/particles.js';
import { Swings } from '../js/demolition/swings.js';
import * as THREE from '../js/vendor/three.module.js';

const glb = (key) => {
  const b = readFileSync(new URL(`../assets/${MODELS_3D[key].url.pathname.split('/').pop()}`, import.meta.url));
  return readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
const file = glb('brawler');

/** Two Chuds on the open deck, the first in the air and about to thrust; `step` plays one step and poses him. */
function flying({ facing = 1, pace = 'slower' } = {}) {
  const game = siteGame({ pace, seed: 5, times: QUIET, countdownFrames: 0, squeezeStart: null, lineup: ['brawler', 'brawler'].map((character) => ({ kind: 'player', character: CHARACTERS[character] })) });
  const [f, other] = game.fighters;
  f.placeOnGround(0, game.stage.byId.deck0);
  other.placeOnGround(facing * 330, game.stage.byId.deck0);
  Object.assign(f, { facing, y: f.y - 150, prevY: f.y - 150, groundId: null, state: 'air', vy: -6 });
  const L = layoutOf(f);
  const root = new THREE.Group();
  const side = new THREE.Group();
  root.add(side);
  const m = new FighterModel(THREE, MODELS_3D.brawler, file, { height: L.height });
  side.add(m.object);
  const step = () => {
    game.step([{ ...NO_INPUT }, { ...NO_INPUT }]);
    m.step(f, L, game.frame, {});
    m.pose(f, L, 1);
    m.extra.draw(f, null, 1);
    root.position.set(f.x, -f.y, 0);
    side.scale.x = f.facing;
    root.updateMatrixWorld(true);
  };
  /** Where a joint (or anything on him) is from the middle of his feet: ahead of him, up, and to the camera. */
  const at = (o) => {
    const p = (typeof o === 'string' ? m.bones[o] : o).getWorldPosition(new THREE.Vector3());
    return { ahead: (p.x - f.x) * facing, up: p.y + f.y, near: p.z };
  };
  return { game, f, L, m, root, side, step, at };
}

/** Canvases that take whatever is drawn on them: the textures are never looked at here. */
function withCanvas(run) {
  const was = globalThis.document;
  const ctx = new Proxy({}, { get: (t, k) => t[k] ?? (() => ({ addColorStop() {}, data: new Uint8ClampedArray(4 * 512 * 512) })), set: (t, k, v) => ((t[k] = v), true) });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  try {
    return run();
  } finally {
    globalThis.document = was;
  }
}

for (const facing of [1, -1]) {
  test(`the hip thrust: hips drawn back, then thrown out ahead of an arched back, facing ${facing > 0 ? 'right' : 'left'}`, () => {
    const { f, step, at } = flying({ facing });
    f.startMove('fair');
    const { startup, active } = timingOf(f.move);
    let back = 0;
    while (f.stateFrame < startup) {
      step();
      back = Math.min(back, at('hips').ahead);
    }
    assert.ok(back < -5, `coiled: hips ${back.toFixed(1)} back`);
    while (f.stateFrame < startup + active - 1) step();
    const [hips, head] = [at('hips'), at('head')];
    assert.ok(hips.ahead > 16, `hips ${hips.ahead.toFixed(1)} ahead`);
    assert.ok(hips.ahead - head.ahead > 15, `a deep arch: head ${(hips.ahead - head.ahead).toFixed(1)} behind them`);
    for (const n of ['handR', 'handL', 'footR', 'footL']) assert.ok(hips.ahead - at(n).ahead > 22, `${n} is left behind`);
    assert.ok(at('handR').near > 5 && at('handL').near < -5, 'arms flung wide');
  });
}

test('his chin comes up as his back arches', () => {
  const { f, m, step } = flying();
  const chin = () => new THREE.Vector3(0, 0, 1).transformDirection(m.bones.head.matrixWorld).y;
  for (let i = 0; i < 6; i++) step();
  const before = chin();
  f.startMove('fair');
  while (f.stateFrame < timingOf(f.move).startup + 3) step();
  assert.ok(chin() > before + 0.25, `${before.toFixed(2)} to ${chin().toFixed(2)}`);
});

test('the wink and the star belong to the hip thrust alone, and are there when it lands', () => {
  const moves = normaliseMoves(CHARACTERS.brawler.moves);
  const show = (moveId, stateFrame) => [winking, starring].map((is) => is({ moveId, move: moves[moveId], stateFrame }));
  for (const [id, move] of Object.entries(moves)) {
    if (id === 'fair') continue;
    for (let i = 0; i < move.frames; i++) assert.deepEqual(show(id, i), [0, 0], `${id} at ${i}`);
  }
  const { startup, active } = timingOf(moves.fair);
  assert.deepEqual(show('fair', 0), [0, 0]);
  for (let i = startup; i < startup + active; i++) assert.deepEqual(show('fair', i), [1, 1], `at ${i}`);
  assert.deepEqual(show('fair', moves.fair.frames - 1), [0, 0]);
  assert.deepEqual([winking, starring].map((is) => is({ moveId: null, move: null, stateFrame: 0 })), [0, 0]);
});

test('the wink shuts the eye the camera sees, lifts the other brow, and gives him his own face back', () => {
  const make = () => new FighterModel(THREE, MODELS_3D.brawler, file, { height: 78 });
  const [m, twin] = [make(), make()];
  const now = () => m.mesh.geometry.attributes.position.array;
  const open = Float32Array.from(now());
  const { extras, meshes } = file.json;
  const region = file.accessor(meshes[0].primitives[0].attributes._REGION).array;
  const span = (name, side) => {
    let [lo, hi] = [Infinity, -Infinity];
    for (let v = 0; v < open.length / 3; v++) {
      if (extras.regions[region[v * 4]] !== name || Math.sign(open[v * 3]) !== side || open[v * 3 + 1] < 0.8) continue;
      [lo, hi] = [Math.min(lo, now()[v * 3 + 1]), Math.max(hi, now()[v * 3 + 1])];
    }
    return { lo, hi, tall: hi - lo };
  };
  const was = { near: span('eye', -1), far: span('eye', 1), brow: span('brow', 1).hi };
  m.extra.shut(1);
  assert.ok(span('eye', -1).tall < was.near.tall * 0.35, 'the near eye shuts');
  assert.deepEqual(span('eye', 1), was.far, 'the far one stays open');
  assert.ok(span('brow', 1).hi > was.brow + 0.01, 'and its brow goes up');
  let moved = 0;
  for (let i = 0; i < open.length; i++) moved = Math.max(moved, Math.abs(now()[i] - open[i]));
  assert.ok(moved < 0.05 && now().every(Number.isFinite), `nothing goes far (${moved.toFixed(3)})`);
  assert.deepEqual(twin.mesh.geometry.attributes.position.array, open, 'another Chud keeps a straight face');
  m.extra.shut(0);
  assert.deepEqual(now(), open);
  // The brow over the wink slants: down at his nose, up at the temple.
  assert.ok(winked('near', -0.023, 0.9)[1] < 0.9 && winked('near', -0.1, 0.9)[1] > 0.9);
  // Shut, the lashes make one thin line.
  const line = [0.852, 0.8563, 0.859].map((y) => winked('lash', -0.0572, y)[1]);
  assert.ok(line[0] < line[1] && line[1] < line[2] && line[2] - line[0] < 0.01);
});

for (const pace of ['slower', 'original']) {
  test(`the clean hit ends where the star does, so that what it hits, the star touches (${pace})`, () => {
    for (const facing of [1, -1]) {
      const { f, m, step } = flying({ facing, pace });
      f.startMove('fair');
      const seen = [];
      while (f.moveId === 'fair' && seen.length < 60) {
        step();
        const out = f.activeHitboxes();
        const [belt, thighs] = [out.find((h) => h.data.sweet), out.find((h) => !h.data.sweet)];
        const reach = (h) => (facing > 0 ? h.rect.right - f.x : f.x - h.rect.left);
        if (belt) {
          const star = (frontOf(m, facing).x - f.x) * facing;
          assert.ok(Math.abs(reach(belt) - star) < 1.5, `at ${f.stateFrame}: the box ends ${reach(belt)} ahead, the star ${star.toFixed(1)}`);
          assert.ok(reach(thighs) < reach(belt), 'and what is behind it never lands first');
        }
        seen.push(!!belt);
      }
      assert.ok(seen.includes(true) && !seen.at(-1));
    }
  });
}

/** The front of the star, as it is drawn: the foremost of its corners the way he faces (scene). */
function frontOf(m, facing) {
  const corners = m.extra.badge.geometry.attributes.position;
  const p = new THREE.Vector3();
  let best = null;
  for (let i = 0; i < corners.count; i++) {
    m.extra.badge.localToWorld(p.fromBufferAttribute(corners, i));
    if (!best || (p.x - best.x) * facing > 0) best = p.clone();
  }
  return best;
}

/** How far the nearest of a model's skin, arms left out, is from `at`, the way `facing` goes, about as high up as that. */
function airTo(model, at, facing) {
  const { mesh } = model;
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const arm = mesh.skeleton.bones.map((bone) => {
    for (let b = bone; b; b = b.parent) if (/arm|hand|finger|shoulder/i.test(b.name)) return true;
    return false;
  });
  const p = new THREE.Vector3();
  let air = Infinity;
  for (let i = 0; i < position.count; i++) {
    let most = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, most)) most = k;
    if (arm[skinIndex.getComponent(i, most)]) continue;
    mesh.localToWorld(mesh.getVertexPosition(i, p));
    if (Math.abs(p.y - at.y) < 4) air = Math.min(air, (p.x - at.x) * facing);
  }
  return air;
}

for (const [key, facing] of [['kettle', 1], ['slugger', -1], ['napoleon', 1], ['professor', -1], ['brawler', 1]]) {
  test(`only just within reach of it, ${MODELS_3D[key].name} has the star on them for as long as the hit freezes`, () => {
    const hit = (gap) => {
      const game = siteGame({ pace: 'slower', seed: 5, times: QUIET, countdownFrames: 0, squeezeStart: null, lineup: ['brawler', key].map((character) => ({ kind: 'player', character: CHARACTERS[character] })) });
      const [f, other] = game.fighters;
      f.placeOnGround(0, game.stage.byId.deck0);
      other.placeOnGround(facing * gap, game.stage.byId.deck0);
      Object.assign(f, { facing, y: f.y - 4, prevY: f.y - 4, groundId: null, state: 'air', vx: facing * 5, vy: -4 });
      other.facing = -facing;
      f.startMove('fair');
      const step = () => {
        game.step([{ ...NO_INPUT }, { ...NO_INPUT }]);
        return game.events.find((e) => e.type === 'hit' && e.by === f.id);
      };
      return { game, f, other, step };
    };
    const lands = (gap) => {
      const { f, step } = hit(gap);
      let e = null;
      while (!e && f.moveId === 'fair') e = step();
      return !!e?.sweet;
    };
    let far = 40;
    while (lands(far + 1)) far++;

    const { game, f, other, step } = hit(far);
    const models = { brawler: { spec: MODELS_3D.brawler, glb: file } };
    models[key] ??= { spec: MODELS_3D[key], glb: glb(key) };
    const scene = new THREE.Scene();
    const [fighters, swings] = withCanvas(() => [new Fighters(THREE, models, scene), new Swings(THREE, scene)]);
    const still = { under: () => ({ x: 0, y: 0 }) };
    const draw = () => {
      for (const o of game.fighters) fighters.of(o, game).draw(o, game, 1, 0.5, still); // (at 0.5 nobody is shaken)
      scene.updateMatrixWorld(true);
    };
    const him = fighters.of(f, game);
    let e = null;
    while (!e) {
      e = step();
      fighters.step(game, game.events);
      if (!e) draw();
    }
    const was = JSON.stringify(game.snapshot());
    fighters.land(f, e.id, () => swings.strokes(f, him));
    assert.equal(JSON.stringify(game.snapshot()), was, 'only in the picture');
    let frozen = 0;
    do {
      draw();
      if (frozen === 0 || frozen === 5) {
        const air = airTo(fighters.of(other, game).model, frontOf(him.model, facing), facing);
        assert.ok(Math.abs(air) < 6, `${frozen} steps in: ${air.toFixed(1)} between them`);
        if (frozen) assert.ok(air + Math.abs(him.off.x) > 14, `${(air + Math.abs(him.off.x)).toFixed(1)} without it`);
      }
      step();
      fighters.step(game, game.events);
      frozen++;
    } while (f.hitpause > 0);
    assert.ok(frozen > 5);
    for (let i = 0; i < 20; i++) {
      step();
      fighters.step(game, game.events);
    }
    draw();
    assert.ok(him.off.x === 0 && him.off.y === 0 && him.root.position.x === f.x, 'and then he is drawn where he is');
  });
}

test('the star swells out past its size, holds, and shrinks away, also when he is struck', () => {
  const { f, m, step } = flying();
  step();
  assert.equal(m.extra.badge.visible, false);
  f.startMove('fair');
  const { startup, active } = timingOf(f.move);
  const sizes = [];
  while (f.stateFrame < startup + active - 1) {
    step();
    sizes.push(m.extra.star);
  }
  assert.ok(Math.max(...sizes) > 1.05 && Math.max(...sizes) < 1.4, `at most ${Math.max(...sizes).toFixed(2)}`);
  assert.ok(sizes[startup - 1] > 0.8 && m.extra.badge.visible, 'out by the time it lands');
  f.applyHit({ vx: -9, vy: -6, hitstun: 40, facing: f.facing });
  let last = m.extra.star;
  for (let i = 0; i < 10; i++) {
    step();
    assert.ok(m.extra.star >= 0 && m.extra.star < last + 0.05, 'smaller and smaller');
    last = m.extra.star;
  }
  assert.equal(m.extra.badge.visible, false);
  assert.ok(m.extra.wink < 0.05);
});

test('his belt leaves a trail of its own gold, over his hip and behind the star', () => {
  const { f, m, side, root, step } = flying();
  const [swings, scene] = withCanvas(() => {
    const scene = new THREE.Scene();
    return [new Swings(THREE, scene), scene];
  });
  assert.ok(scene.children.length);
  const rig = { model: m, facing: side, root, scale: 1, alt: false };
  f.vx = 6;
  f.startMove('fair');
  const { startup } = timingOf(f.move);
  while (f.stateFrame < startup + 3) {
    step();
    swings.step(f, rig, () => {});
  }
  const [trail] = swings.fighters.get(f.id).trails;
  assert.equal(trail.name, 'belt');
  assert.equal(trail.look, swings.looks.star);
  assert.notEqual(swings.lookOf(f, rig), swings.looks.star, 'his other moves keep their colours');
  swings.follow(f, rig, 1);
  swings.draw();
  assert.ok(swings.mesh.visible);
  const n = swings.geo.drawRange.count;
  const { position } = swings.at;
  const star = m.extra.buckle.getWorldPosition(new THREE.Vector3());
  for (let i = 0; i < n; i++) {
    const v = swings.geo.index.getX(i);
    assert.ok(position.getX(v) < star.x + 1, 'none of it goes ahead of him');
    assert.ok(position.getZ(v) > 10, 'and it is on his near side');
  }
});

for (const dir of [0, Math.PI]) {
  test(`a clean one bursts off the buckle: a hoop, a spear and stars, ${dir ? 'leftward' : 'rightward'}, and all of it goes out`, () => {
    const p = withCanvas(() => new Particles(THREE, new THREE.Scene(), { glow: new THREE.Texture(), burst: new THREE.Texture() }, new THREE.Texture(), { smoke: null, fire: null, heat: null }));
    p.buckle(100, 40, dir, 0.7);
    const way = Math.cos(dir);
    assert.equal(p.hoops.list.length, 1);
    assert.equal(p.spear.list.length, 1);
    assert.ok(p.stars.list.length >= 9);
    const [hoop] = p.hoops.list;
    for (const s of [hoop, ...p.stars.list]) assert.ok(s.vx * way > 0, 'the way the blow goes');
    // The three big ones fan out: one up, one down.
    const big = p.stars.list.slice(0, 3);
    assert.ok(big.some((s) => s.vy > 3) && big.some((s) => s.vy < -2));
    for (const sheet of [p.hoops, p.spear, p.stars]) {
      sheet.draw(1);
      assert.ok(sheet.mesh.visible);
      for (let i = 0; i < sheet.list.length; i++) assert.ok([...Array(3)].every((_, k) => Number.isFinite(sheet.at.iShape.array[i * 3 + k])));
      for (let i = 0; i < 60; i++) sheet.step();
      assert.equal(sheet.list.length, 0);
    }
  });
}
