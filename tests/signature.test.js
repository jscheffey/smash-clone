// The signature moves of Juice Boy, the Slugger, Napoleon and the Professor as they look (Chud's is in chud-fair.test.js): what
// each of them has on his model for it, his face, what bursts out of a clean hit on the breakable stages, and how
// anybody who lands a blow there is drawn up against whoever it struck, so that no hit lands on thin air.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { CHARACTERS } from '../js/config.js';
import { PRESS, closing } from '../js/demolition/blows.js';
import { Bursts, SIGNATURES, signatureOf } from '../js/demolition/bursts.js';
import { Fighters } from '../js/demolition/fighters.js';
import { QUIET, siteGame } from '../js/demolition/match.js';
import { Particles } from '../js/demolition/particles.js';
import { Swings, TIPS, tipsFor } from '../js/demolition/swings.js';
import { layoutOf, timingOf } from '../js/figure.js';
import { NO_INPUT } from '../js/input.js';
import { FighterModel, readGlb } from '../js/model3d.js';
import { MODELS_3D } from '../js/models3d.js';
import { flipping, stretched } from '../js/sluggermoves.js';
import * as THREE from '../js/vendor/three.module.js';

const files = {};
const glb = (key) => (files[key] ??= (() => {
  const b = readFileSync(new URL(`../assets/${MODELS_3D[key].url.pathname.split('/').pop()}`, import.meta.url));
  return readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
})());
const CLIPS = { brawler: 'chud-clips.json', slugger: 'slugger-clips.json' };
const clips = (key) => (CLIPS[key] ? JSON.parse(readFileSync(new URL(`../assets/${CLIPS[key]}`, import.meta.url))) : null);
const MINE = { kettle: 'uair', slugger: 'bair', napoleon: 'bair', professor: 'bair' };
const quiet = () => [{ ...NO_INPUT }, { ...NO_INPUT }];

/** Two of them on the open deck, `gap` apart. */
function pair(key, foe = 'brawler', { gap = -500, facing = 1 } = {}) {
  const game = siteGame({ pace: 'slower', seed: 5, times: QUIET, countdownFrames: 0, squeezeStart: null, lineup: [key, foe].map((character) => ({ kind: 'player', character: CHARACTERS[character] })) });
  const [f, other] = game.fighters;
  f.placeOnGround(200, game.stage.byId.deck0);
  other.placeOnGround(200 + gap, game.stage.byId.deck0);
  f.facing = facing;
  other.facing = -Math.sign(gap);
  return { game, f, other };
}
const lift = (f, by, vy = -6) => Object.assign(f, { y: f.y - by, prevY: f.y - by, groundId: null, state: 'air', vy });

/** One of them alone in the air, on his model, about to do it: `step` plays a step and poses him. */
function alone(key, { facing = 1 } = {}) {
  const { game, f } = pair(key, 'brawler', { facing });
  lift(f, 260, -9);
  const root = new THREE.Group();
  const side = new THREE.Group();
  root.add(side);
  const L = layoutOf(f);
  const m = new FighterModel(THREE, MODELS_3D[key], glb(key), { height: L.height });
  side.add(m.object);
  const step = () => {
    game.step(quiet());
    m.step(f, L, game.frame, {});
    m.pose(f, L, 1);
    m.extra.draw(f, m.anim.now ?? null, 1);
    root.position.set(f.x, -f.y, 0);
    side.scale.x = f.facing;
    root.updateMatrixWorld(true);
  };
  /** Where a joint (or anything on him) is from the middle of his feet (wu): ahead of him, up, and to the camera. */
  const at = (o) => {
    const p = (typeof o === 'string' ? m.bones[o] : o).getWorldPosition(new THREE.Vector3());
    return { ahead: (p.x - f.x) * facing, up: p.y + f.y, near: p.z };
  };
  return { game, f, L, m, step, at };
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

// ---- Which they are ----

test('each of the five has one, off something they have, and it goes the way the blow does', () => {
  assert.deepEqual(Object.keys(SIGNATURES).sort(), Object.keys(MODELS_3D).sort());
  for (const [key, moves] of Object.entries(SIGNATURES)) {
    for (const [id, sign] of Object.entries(moves)) {
      const p = CHARACTERS[key];
      const { hitboxes } = pair(key).f.moves[id];
      assert.ok(TIPS[sign.tip] && tipsFor({ p, moveId: id }).includes(sign.tip), `${key} ${id} hits with his ${sign.tip}`);
      assert.ok(Particles.prototype[sign.burst] ?? Bursts.prototype[sign.burst], `${sign.burst} is drawn`);
      for (const facing of [1, -1]) {
        const by = { p, moveId: id, facing };
        const { dir } = signatureOf(by, { sweet: true });
        const [x, y] = [Math.cos(dir), Math.sin(dir)];
        const middle = hitboxes.reduce((sum, h) => sum + h.x + h.w / 2, 0) / hitboxes.length;
        if (sign.way === 'up') assert.ok(y > 0.99);
        else assert.equal(Math.sign(x), Math.sign(middle) * facing, `${key} ${id} facing ${facing}`);
        assert.equal(!!signatureOf(by, {}), !sign.sweet);
        for (const not of ['projectile', 'body', 'item']) assert.equal(signatureOf(by, { sweet: true, [not]: 1 }), null, `not for what comes of a ${not}`);
        assert.equal(signatureOf({ ...by, moveId: 'jab' }, { sweet: true }), null);
      }
    }
  }
});

for (const [key, id] of Object.entries(MINE)) {
  test(`${MODELS_3D[key].name}: what bursts out of it goes the way of the blow, and all of it goes out`, () => {
    const colours = { edge: new THREE.Color(1, 1, 0.8), body: new THREE.Color(1, 0.6, 0.1), tail: new THREE.Color(0.8, 0.3, 0) };
    for (const facing of [1, -1]) {
      const p = withCanvas(() => new Particles(THREE, new THREE.Scene(), { glow: new THREE.Texture(), burst: new THREE.Texture() }, new THREE.Texture(), { smoke: null, fire: null, heat: null }));
      const { burst, dir } = signatureOf({ p: CHARACTERS[key], moveId: id, facing }, { sweet: true });
      p.burstOff(burst, 100, 40, dir, 0.7, colours);
      const mine = p.bursts.all.flatMap((sheet) => sheet.list);
      assert.ok(mine.length > 0, 'something of its own');
      const [vx, vy] = mine.reduce(([a, b], s) => [a + (s.vx ?? 0), b + (s.vy ?? 0)], [0, 0]);
      if (burst !== 'bolts') assert.ok(vx * Math.cos(dir) + vy * Math.sin(dir) > 0, 'along with it'); // (lightning goes all round)
      for (let i = 0; i < 75; i++) {
        for (const sheet of p.bursts.all) {
          sheet.draw(1);
          for (let k = 0; k < sheet.list.length * 3; k++) assert.ok(Number.isFinite(sheet.at.iShape.array[k]));
          sheet.step();
        }
      }
      assert.equal(p.bursts.all.flatMap((sheet) => sheet.list).length, 0);
    }
  });
}

// ---- What each of them has on his model for it ----

/** The whole of the move, step by step: `look(frame, { m, f, at })`, and then `more` steps of whatever comes after it. */
function doing(key, look, { more = 30, facing = 1, before = () => {} } = {}) {
  const it = alone(key, { facing });
  for (let i = 0; i < 3; i++) it.step();
  before(it.f);
  it.f.startMove(MINE[key]);
  const { startup, active } = timingOf(it.f.move);
  for (let i = 0; it.f.state === 'attack' && i < 90; i++) {
    it.step();
    if (it.f.state === 'attack') look(it.f.stateFrame, { ...it, startup, active });
  }
  for (let i = 0; i < more; i++) it.step();
  return { ...it, startup, active };
}
const landing = ({ startup, active }, frame) => frame >= startup && frame < startup + active;

test("Juice Boy's cap goes up on his juice, is up there for as long as it hits, and comes back down on him", () => {
  let [top, running, before] = [0, 0, 0];
  const { m } = doing('kettle', (frame, it) => {
    const { cork } = it.m.extra;
    if (frame < it.startup - 2) before = Math.max(before, cork.now.y);
    if (!landing(it, frame)) return;
    assert.ok(cork.running && cork.now.y > 0.4, `${cork.now.y.toFixed(2)} up on frame ${frame}`);
    // In wu, that is about where the move hits.
    const [box] = it.f.activeHitboxes();
    const cap = it.f.y - it.at('head').up;
    assert.ok(cap > box.rect.top - 25 && cap < box.rect.bottom, `the cap at ${cap.toFixed(0)}, the box from ${box.rect.top} to ${box.rect.bottom}`);
    top = Math.max(top, cork.now.y);
    running++;
  });
  assert.ok(running > 2 && top < 0.8, `never further than ${top.toFixed(2)}`);
  assert.equal(before, 0, 'not before its time');
  const { cork } = m.extra;
  assert.ok(!cork.running && cork.now.y === 0 && Math.abs(cork.now.tilt) < 0.02, 'as if nothing had happened');
  assert.ok(m.bones.head.position.distanceTo(m.extra.lidRest) < 0.01);
});

test('and if he is struck in the middle of it, it is over: the cap drops back on by itself', () => {
  const { f, m, step } = alone('kettle');
  step();
  f.startMove('uair');
  while (f.stateFrame < timingOf(f.move).startup + 1) step();
  assert.ok(m.extra.cork.running);
  f.applyHit({ vx: 4, vy: -8, hitstun: 30, facing: 1 });
  for (let i = 0; i < 45; i++) {
    step();
    assert.ok(Number.isFinite(m.bones.head.position.y));
  }
  assert.ok(!m.extra.cork.running && m.extra.cork.now.y === 0);
});

test('the Slugger blows a bubble until just before the blow, and has it all over his face as it lands', () => {
  let [biggest, was, burst] = [0, 0, null];
  const { m, startup } = doing('slugger', (frame, it) => {
    const { gum } = it.m.extra;
    if (gum.bubble.visible) {
      assert.ok(frame < it.startup, 'gone by then');
      assert.ok(gum.now.size > was - 0.01, 'bigger and bigger');
      [was, biggest] = [gum.now.size, Math.max(biggest, gum.now.size)];
    }
    if (gum.splat.visible) burst ??= frame;
    if (landing(it, frame)) assert.ok(gum.splat.visible, `frame ${frame}`);
  });
  assert.ok(biggest > 0.8 && biggest <= 1.05, `${biggest}`);
  assert.ok(burst < startup && burst >= startup - 4, `it bursts on ${burst}, the blow is on ${startup}`);
  const { gum } = m.extra;
  assert.ok(!gum.splat.visible && !gum.bubble.visible && gum.bits.every((b) => !b.visible), 'and he has it back in');
});

test('no gum while he is on the Juice; and knocked out of it, he swallows it', () => {
  doing('slugger', (frame, { m }) => {
    assert.ok(!m.extra.gum.bubble.visible && !m.extra.gum.splat.visible, `frame ${frame}`);
  }, { before: (f) => (f.juiceFrames = 400) });
  const { f, m, step } = alone('slugger');
  step();
  f.startMove('bair');
  while (f.stateFrame < 6) step();
  assert.ok(m.extra.gum.bubble.visible);
  f.applyHit({ vx: 4, vy: -8, hitstun: 30, facing: 1 });
  for (let i = 0; i < 12; i++) {
    step();
    assert.ok(!m.extra.gum.splat.visible);
  }
  assert.ok(!m.extra.gum.bubble.visible);
});

test('then his bat goes up in the air, once round, and back into his hand without a jump', () => {
  let [flew, last, jump, high] = [0, null, 0, 0];
  const at = new THREE.Vector3();
  const { m } = doing('slugger', (frame, it) => {
    const { bat, plugs, tip } = it.m.extra;
    tip.getWorldPosition(at);
    at.x -= it.f.x;
    at.y += it.f.y;
    const flying = flipping(it.f, 1) !== null; // (as he is posed)
    assert.equal(bat.parent === it.m.mesh, flying, `frame ${frame}`);
    if (flying) {
      assert.ok(frame > it.startup + it.active, 'only once it has hit');
      assert.ok(plugs.R.visible && plugs.L.visible, 'both his fists are shut, on nothing');
      high = Math.max(high, bat.getWorldPosition(new THREE.Vector3()).y + it.f.y);
      flew++;
    }
    if (last && frame > it.startup + it.active) jump = Math.max(jump, last.distanceTo(at));
    last = at.clone();
  });
  assert.ok(flew > 8, `${flew} frames`);
  assert.ok(high > 100, `${high.toFixed(0)} up`);
  assert.ok(jump < 34, `the end of it goes ${jump.toFixed(1)} in one step at most`);
  assert.equal(m.extra.bat.parent, m.bones.handR);
});

test('his bat is longer than it is only about the blow', () => {
  const { f } = pair('slugger');
  for (const id of ['side', 'bair', 'uair', 'up', 'fair', 'jab', 'down']) {
    const { startup, active, frames } = f.moves[id];
    let most = 1;
    for (let frame = 0; frame <= frames; frame++) {
      const long = stretched({ move: f.moves[id], moveId: id, stateFrame: frame });
      if (frame < startup - 2 || frame > startup + active + 5) assert.equal(long, 1, `${id} on ${frame}`);
      most = Math.max(most, long);
    }
    assert.ok(most >= 1 && most < 1.3, `${id}: ${most}`);
  }
});

test("Napoleon's stick horse rears, then bucks: his boots go out behind him, his hat goes up and lands on him", () => {
  let [rears, hat] = [-1, 0];
  const nag = (m) => m.extra.mounts.horse.rotation.z;
  const { m, f } = doing('napoleon', (frame, it) => {
    assert.ok(it.m.extra.mounts.horse.visible, 'it is under him all through');
    if (frame < it.startup - 2) rears = Math.max(rears, nag(it.m));
    if (landing(it, frame)) {
      assert.ok(nag(it.m) < -0.2, 'its nose is down');
      const { rect } = it.f.activeHitboxes()[0];
      for (const foot of ['footR', 'footL']) {
        const { ahead, up } = it.at(foot);
        assert.ok(ahead < -28, `${foot} is ${ahead.toFixed(0)} ahead of him on ${frame}`);
        assert.ok(it.f.y - up > rect.top - 12 && it.f.y - up < rect.bottom + 12, `and about as high up as it hits: ${up.toFixed(0)}`);
      }
    }
    hat = Math.max(hat, it.m.extra.buck.now.y);
  }, { more: 50 });
  assert.ok(rears > 0.4, `its nose ${rears.toFixed(2)} up`);
  assert.ok(hat > 0.25, `his hat ${hat.toFixed(2)} off his head`);
  assert.ok(!m.extra.mounts.horse.visible && !f.move);
  assert.ok(m.extra.buck.now.y === 0 && m.extra.buck.now.tilt === 0, 'and on straight again');
});

test("the Professor's hair is on end behind him for as long as it hits, with current in it, and then it smokes", () => {
  let [full, bolts, smoke] = [0, 0, 0];
  const { m } = doing('professor', (frame, it) => {
    const { shock } = it.m.extra;
    if (landing(it, frame)) {
      assert.ok(shock.quills.visible && shock.live, `frame ${frame}`);
      const { ahead, up } = it.at(shock.ends);
      const { rect } = it.f.activeHitboxes()[0];
      const back = it.f.x - rect.left;
      assert.ok(-ahead > back * 0.62, `out to ${(-ahead).toFixed(0)} behind him: it hits as far as ${back.toFixed(0)}`);
      assert.ok(it.f.y - up > rect.top - 14 && it.f.y - up < rect.bottom + 14, 'and as high up');
      full = Math.max(full, it.m.bones.hair.scale.x);
      bolts += shock.bolts.filter((b) => b.mesh.visible).length;
    } else {
      assert.ok(shock.bolts.every((b) => !b.mesh.visible) || shock.live);
    }
    if (frame > it.startup + it.active) smoke += shock.puffs.filter((p) => p.visible).length;
  });
  assert.ok(full > 1.2 && full < 1.7, `${full.toFixed(2)} times its size`);
  assert.ok(bolts > 5 && smoke > 5);
  const { shock } = m.extra;
  assert.ok(!shock.quills.visible && !shock.live && shock.now.size === 0);
  assert.ok(Math.abs(m.bones.hair.scale.x - 1) < 0.02, 'as it was');
});

// ---- Their faces ----

const faceOf = { kettle: (m) => m.extra.cork.face, slugger: (m) => m.extra.gum.face, napoleon: (m) => m.extra.buck.face, professor: (m) => m.extra.shock.face };

for (const key of Object.keys(MINE)) {
  test(`${MODELS_3D[key].name}: his face changes for it, never comes apart, and is his own again afterwards`, () => {
    const file = glb(key);
    const seen = {};
    const { m } = doing(key, (frame, it) => {
      const face = faceOf[key](it.m);
      face.names.forEach((name, i) => (seen[name] = Math.max(seen[name] ?? 0, face.shown[i])));
    });
    const face = faceOf[key](m);
    for (const name of face.names) assert.ok(seen[name] > 0.75, `${name}: ${seen[name]}`);
    const as = file.accessor(file.json.meshes[0].primitives[0].attributes.POSITION).array;
    const now = face.position.array;
    assert.notEqual(now, as, 'the file is everybody else\'s too');
    let off = 0;
    for (let i = 0; i < as.length; i++) off = Math.max(off, Math.abs(now[i] - as[i]));
    assert.ok(off < 1e-6, `${off} from how it is modelled`);

    // Corners that are in one place (the colours meet there) go to one place, or there is a hole; and skin only stretches so far.
    const { index } = m.mesh.geometry;
    const place = (list, v) => [list[v * 3], list[v * 3 + 1], list[v * 3 + 2]];
    const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const spots = new Map();
    for (const { v } of face.corners) {
      const spot = place(as, v).map((x) => Math.round(x * 1e4)).join();
      if (!spots.has(spot)) spots.set(spot, []);
      spots.get(spot).push(v);
    }
    const moves = new Set(face.corners.map((c) => c.v));
    for (const name of face.names) {
      face.show({ [name]: 1 });
      let [torn, long] = [0, 0];
      for (const list of spots.values()) for (const v of list) torn = Math.max(torn, apart(place(now, v), place(now, list[0])));
      assert.ok(torn < 0.004, `${name}: a gap of ${torn.toFixed(4)}`);
      for (let i = 0; i < index.count; i += 3) {
        const c = [0, 1, 2].map((k) => index.getX(i + k));
        if (!c.some((v) => moves.has(v))) continue;
        for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) long = Math.max(long, apart(place(now, c[a]), place(now, c[b])) - apart(place(as, c[a]), place(as, c[b])));
      }
      assert.ok(long < 0.1, `${name}: an edge gets ${long.toFixed(3)} longer`);
      face.show({});
    }
  });
}

// ---- Up against whoever they hit ----

/** Two of them as the breakable stages draw them. `until`: play until the first one's blow lands on the second, as the page does. */
function fight(key, foe, how) {
  const { game, f, other } = pair(key, foe, how);
  const models = Object.fromEntries([key, foe].map((k) => [k, { spec: MODELS_3D[k], glb: glb(k), clips: clips(k) }]));
  const scene = new THREE.Scene();
  const [fighters, swings] = withCanvas(() => [new Fighters(THREE, models, scene), new Swings(THREE, scene)]);
  const still = { under: () => ({ x: 0, y: 0 }) };
  const me = fighters.of(f, game);
  const draw = () => {
    for (const o of game.fighters) fighters.of(o, game).draw(o, game, 1, 0.5, still); // (at 0.5 nobody is shaken)
    scene.updateMatrixWorld(true);
  };
  const step = () => {
    game.step(quiet());
    fighters.step(game, game.events);
    swings.step(f, me, () => {});
    draw();
    return game.events.find((e) => e.type === 'hit' && e.by === f.id && !e.item);
  };
  const lands = (id) => {
    f.startMove(id);
    let e = null;
    for (let i = 0; !e && f.state === 'attack' && i < 60; i++) e = step();
    if (!e) return null;
    const was = JSON.stringify(game.snapshot());
    const met = fighters.land(f, e.id, () => swings.strokes(f, me));
    swings.whip(f, me);
    draw();
    assert.equal(JSON.stringify(game.snapshot()), was, 'only in the picture');
    return { e, met };
  };
  return { game, f, other, me, them: () => fighters.of(other, game), fighters, swings, step, draw, lands };
}

/** The furthest off (wu, to the side) that `id` still lands. */
function reach(key, foe, id, side = 1, up = 0) {
  let far = 0;
  for (let gap = 24; gap < 150; gap += 3) {
    const { game, f, other } = pair(key, foe, { gap: gap * side });
    if (up) lift(f, up);
    f.startMove(id);
    let hit = false;
    for (let i = 0; !hit && f.state === 'attack' && i < 60; i++) {
      game.step(quiet());
      hit = game.events.some((e) => e.type === 'hit' && e.by === f.id && e.id === other.id && !e.projectile && !e.item);
    }
    if (hit) far = gap;
  }
  return far;
}

const AT_REACH = [
  ['brawler', 'jab', 'napoleon'], ['brawler', 'side', 'slugger'], ['kettle', 'side', 'professor'], ['kettle', 'down', 'napoleon', 20], ['slugger', 'side', 'kettle'],
  ['slugger', 'jab', 'brawler'], ['napoleon', 'side', 'brawler'], ['napoleon', 'jab', 'slugger'], ['professor', 'side', 'brawler'], ['professor', 'jab', 'kettle'],
];
for (const [key, id, foe, less = 2] of AT_REACH) {
  test(`only just within reach of it, ${MODELS_3D[key].name}'s ${id} touches ${MODELS_3D[foe].name} for as long as the hit freezes`, () => {
    const it = fight(key, foe, { gap: reach(key, foe, id) - less });
    const { met } = it.lands(id);
    assert.ok(met, 'they meet');
    const { me, f, other } = it;
    assert.ok(met.x > f.x + 8 && met.x < other.x + 40, `at ${(met.x - f.x).toFixed(0)}, ${(other.x - f.x).toFixed(0)} between them`);
    const most = PRESS.ground.across * 1.3;
    const stood = me.model.bones[me.off.x ? 'footL' : 'footR'];
    for (let i = 0; f.hitpause > 1 && i < 40; i++) {
      const left = closing(it.swings.strokes(f, me), it.them().grapple.trunk(), PRESS.air);
      assert.ok(left && Math.hypot(left.x, left.y) < 9, `${i} steps in: ${JSON.stringify(left)} of air`);
      assert.ok(Math.abs(me.off.x) <= most + 1e-9 && me.off.y >= 0, 'and no further than they may');
      assert.ok(stood.getWorldPosition(new THREE.Vector3()).y > -f.y - 2, 'nobody in the floor');
      it.step();
    }
    for (let i = 0; i < 30; i++) it.step();
    assert.ok(!me.off.x && !me.off.y && !me.round, 'and then they are drawn where they are');
  });
}

test('and a head is as tall for a blow as it is drawn: nothing that hits one passes over it', () => {
  const [p, top] = [new THREE.Vector3(), {}];
  for (const key of Object.keys(MODELS_3D)) {
    const it = fight(key === 'brawler' ? 'slugger' : 'brawler', key, { gap: 40 });
    assert.ok(it.lands('jab'));
    const { mesh } = it.them().model;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    let drawn = -Infinity;
    for (let i = 0; i < position.count; i++) {
      const most = [0, 1, 2, 3].reduce((a, k) => (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, a) ? k : a), 0);
      if (mesh.skeleton.bones[skinIndex.getComponent(i, most)].name === 'head') drawn = Math.max(drawn, mesh.localToWorld(mesh.getVertexPosition(i, p)).y);
    }
    const line = Math.max(...it.them().grapple.trunk().flatMap((c) => [c.ay + c.ar, c.by + c.br]));
    top[key] = +(line - drawn).toFixed(1);
  }
  assert.deepEqual(Object.entries(top).filter(([, over]) => over > 2.5 || over < -8), [], JSON.stringify(top));
});

/** The Slugger's side swing on Juice Boy, `gap` away: how far he goes for it, and where his feet are before and after. */
function lunging(gap) {
  const it = fight('slugger', 'kettle', { gap });
  const { f, me } = it;
  const feet = () => ['R', 'L'].map((S) => me.model.bones[`foot${S}`].getWorldPosition(new THREE.Vector3()));
  f.startMove('side');
  let e = null;
  for (let i = 0; !e && i < 60; i++) e = it.step();
  const before = feet();
  it.fighters.land(f, e.id, () => it.swings.strokes(f, me));
  it.draw();
  const back = before[0].x < before[1].x ? 0 : 1;
  return { ...it, feet, before, after: feet(), back, off: me.off.x };
}

test('on the ground that is a lunge: the foot in front goes along, and the one behind stays down', () => {
  const far = reach('slugger', 'kettle', 'side');
  const all = [];
  for (let gap = far - 2; gap > far - 34; gap -= 4) {
    const { f, me, off, before, after, back } = lunging(gap);
    if (!off) continue;
    assert.ok(me.leans);
    const [stood, stepped] = [back, 1 - back].map((i) => after[i].x - before[i].x);
    assert.ok(Math.abs(stepped - off) < 2, `${gap}: the one in front, ${stepped.toFixed(1)} of ${off.toFixed(1)}`);
    assert.ok(stood > -1 && stood < off, `the one behind, ${stood.toFixed(1)}, for want of leg`);
    assert.ok(Math.abs(after[back].y - before[back].y) < 1, 'along the floor');
    assert.ok(Math.abs(me.root.position.x - f.x) < 1e-9, 'and it is not all of him that slides');
    all.push([off, stood]);
  }
  assert.ok(all.some(([off]) => off > 25) && all.some(([off, stood]) => off > 4 && stood < off * 0.35), JSON.stringify(all));
});

test('and on the way back that foot is picked up', () => {
  const { f, me, feet, after, back, step } = lunging(reach('slugger', 'kettle', 'side') - 2);
  while (f.hitpause > 0) step();
  let lifted = 0;
  for (let i = 0; i < 5; i++) {
    step();
    lifted = Math.max(lifted, feet()[1 - back].y - after[1 - back].y);
  }
  assert.ok(lifted > 1, `${lifted.toFixed(1)} off the floor`);
  for (let i = 0; i < 25; i++) step();
  assert.ok(!me.off.x && !me.off.y && !me.on);
});

for (const [key, id, up, foe] of [['slugger', 'nair', 24, 'kettle'], ['kettle', 'nair', 24, 'slugger'], ['brawler', 'down', 0, 'professor']]) {
  for (const side of [1, -1]) {
    test(`going round, ${MODELS_3D[key].name} catches somebody ${side > 0 ? 'ahead of' : 'behind'} him with the end of it, and goes on round from there`, () => {
      const it = fight(key, foe, { gap: side * (reach(key, foe, id, side, up) - 6) });
      if (up) lift(it.f, up);
      const { met } = it.lands(id);
      const { f, me, swings } = it;
      const nearest = Math.max(...swings.strokes(f, me).filter((s) => s.end).map((s) => (s.x - f.x - me.adrift(1)[0]) * side));
      assert.ok(nearest > 20, `the end of it is ${nearest.toFixed(0)} out on that side`);
      assert.ok(met, 'and they meet');
      // Its trail has gone round with it: no gaps, and no part of it from another time.
      for (const t of swings.fighters.get(f.id).move.trails) {
        for (let i = 1; i < t.samples.length; i++) {
          const [a, b] = [t.samples[i - 1], t.samples[i]];
          assert.ok(b.t > a.t, 'in order');
          assert.ok(Math.hypot(b.rx - a.rx, b.ry - a.ry) < Math.max(26, t.reach * 0.6), `${t.name}: a gap of ${Math.hypot(b.rx - a.rx, b.ry - a.ry).toFixed(0)}`);
        }
      }
      while (f.hitpause > 1) it.step();
      let last = me.round;
      let steps = 0;
      while (me.round && steps < 40) {
        it.step();
        steps++;
        // (A whole turn is no turn at all.)
        const went = Math.abs(Math.atan2(Math.sin(me.round - last), Math.cos(me.round - last)));
        assert.ok(went < 0.8 && Math.abs(me.wasRound - me.round) < 0.8, `${went.toFixed(2)} in one step`);
        last = me.round;
      }
      assert.ok(steps < 25, `${steps} steps until he is as he was`);
    });
  }
}

test('a shock through the floor behind him touches nobody: it is drawn where they are, and he stays put', () => {
  const it = fight('slugger', 'brawler', { gap: 2 - reach('slugger', 'brawler', 'down', -1) });
  const { me } = it;
  assert.equal(it.lands('down').met, null);
  assert.ok(!me.off.x && !me.off.y && !me.round);
});
