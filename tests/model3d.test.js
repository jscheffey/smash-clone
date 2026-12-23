// The 3D models: each file is game-sized and skinned to the joints model3d.js drives, the
// licence credit stays put, and every pose keeps his planted feet on the floor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FighterModel, readGlb } from '../js/model3d.js';
import { MODELS_3D } from '../js/models3d.js';
import { ChudClips, moveTime, MOVE_CLIPS } from '../js/chudclips.js';
import { Animator, elbowBend, kneeBend, gait, movePose, CHEER_RATE } from '../js/anim3d.js';
import { NO_INPUT } from '../js/input.js';
import { CHUD_MOVES } from '../js/chudmoves.js';
import { JUICE_MOVES } from '../js/juicemoves.js';
import { JuiceAnimator } from '../js/juiceanim.js';
import { jetOf, levelOf } from '../js/juicegauge.js';
import { SluggerAnimator, carry } from '../js/sluggeranim.js';
import { SLUGGER_MOVES } from '../js/sluggermoves.js';
import { RINGS, streamRings } from '../js/juiceliquid.js';
import { CHARACTERS } from '../js/config.js';
import { timingOf } from '../js/figure.js';
import * as THREE from '../js/vendor/three.module.js';
import { Game } from '../js/game.js';
import { layoutOf, poseFigure } from '../js/figure.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const path = (spec) => `assets/${spec.url.pathname.split('/').pop()}`;
const load = (key) => {
  const b = read(path(MODELS_3D[key]));
  return readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
/** A fighter of roster character `key`, standing on the stage, with its model. */
const stand = (key) => {
  const f = new Game({ characters: [key, 'brawler'] }).fighters[0];
  const L = layoutOf(f);
  return { f, L, m: new FighterModel(THREE, MODELS_3D[key], load(key), { height: L.height }) };
};
const chudAnimator = () => new Animator({ moves: CHUD_MOVES });
const at = (m, n) => new THREE.Vector3().setFromMatrixPosition(m.bones[n].matrixWorld);

for (const [key, spec] of Object.entries(MODELS_3D)) {
  test(`${spec.name}: the file is small enough to ship and fully skinned`, () => {
    const { json, accessor } = load(key);
    const prim = json.meshes[0].primitives[0];
    assert.ok(json.accessors[prim.indices].count / 3 < 30000, 'triangles');
    assert.ok(read(path(spec)).length < 1.5e6, 'bytes');
    const joints = json.skins[0].joints.length;
    const { array: w } = accessor(prim.attributes.WEIGHTS_0);
    const { array: j } = accessor(prim.attributes.JOINTS_0);
    for (let i = 0; i < w.length; i += 4) {
      assert.equal(w[i] + w[i + 1] + w[i + 2] + w[i + 3], 255, `weights of vertex ${i / 4}`);
      for (let k = 0; k < 4; k++) assert.ok(j[i + k] < joints);
    }
    for (const region of Object.keys(spec.alt)) assert.ok(json.extras.regions.includes(region), `no region ${region}`);
  });

  test(`${spec.name}: the Meshy credit its licence asks for is in the credits and the file`, () => {
    assert.match(read('CREDITS.md').toString(), new RegExp(`${spec.name}[^\n]*Meshy|Meshy[\\s\\S]*CC BY 4\\.0`));
    assert.ok(read('CREDITS.md').toString().includes(path(spec)), 'the file is credited by name');
    assert.match(load(key).json.asset.copyright, /Meshy.*CC BY 4\.0/);
    assert.match(spec.credit, /Meshy \(CC BY 4\.0\)/); // the on-screen line (render3d.js creditText)
  });

  test(`${spec.name}: posing gives finite bones, upright, with both feet on the floor`, () => {
    const { f, L, m } = stand(key);
    for (let t = 0; t < 40; t++) m.step(f, L, t, {});
    m.pose(f, L, 0.5);
    m.object.updateMatrixWorld(true);
    for (const b of Object.values(m.bones)) assert.ok(b.matrixWorld.elements.every(Number.isFinite), b.name);
    const y = (n) => at(m, n).y;
    assert.ok(y('head') > y('hips') && y('hips') > y('shinR') && y('shinR') > y('footR'));
    // The foot joint sits an ankle's height above the floor.
    for (const n of ['footR', 'footL']) assert.ok(Math.abs(y(n) - m.body.ankle * m.unit) < 1.2, `${n} at ${y(n)}`);
  });

  test(`${spec.name}: every move poses without a broken or stretched-out skeleton`, () => {
    const { f, L, m } = stand(key);
    for (const [id, move] of Object.entries(f.moves)) {
      Object.assign(f, { moveId: id, state: 'attack' });
      for (let fr = 0; fr < move.frames; fr++) {
        f.stateFrame = fr;
        m.step(f, L, fr, {});
        m.pose(f, L, 1);
      }
      m.object.updateMatrixWorld(true);
      for (const b of Object.values(m.bones)) {
        const p = at(m, b.name);
        assert.ok(Number.isFinite(p.x + p.y + p.z) && p.length() < L.height * 2, `${id}: ${b.name}`);
      }
    }
  });
}

test('the winner dances with both hands up, in either model', () => {
  for (const key of Object.keys(MODELS_3D)) {
    const { f, L, m } = stand(key);
    const beat = Math.round(Math.PI / 2 / CHEER_RATE); // top of a hop
    for (let t = 0; t <= 60; t++) m.step(f, L, t, { cheer: t });
    for (let t = 61; t <= 90 + beat; t++) m.step(f, L, t, { cheer: t });
    m.pose(f, L, 1);
    m.object.updateMatrixWorld(true);
    for (const side of ['R', 'L']) assert.ok(at(m, `hand${side}`).y > at(m, `upperArm${side}`).y, `${key} hand${side}`);
    for (const b of Object.values(m.bones)) assert.ok(b.matrixWorld.elements.every(Number.isFinite), b.name);
  }
});

test('limbs fold as the pose shortens them', () => {
  assert.ok(elbowBend(8, 15) > elbowBend(15, 15) && elbowBend(15, 15) > elbowBend(40, 15));
  assert.ok(kneeBend(4, 9) > kneeBend(9, 9));
});

test('the run plants each foot in turn and lifts it on the way forward', () => {
  assert.equal(gait(0.1, 0.4)[1], 0);
  assert.ok(gait(0.1, 0.4)[0] > gait(0.3, 0.4)[0], 'a planted foot travels back');
  assert.ok(gait(0.7, 0.4)[1] > 0.1, 'a swinging foot is off the floor');
});

test('movement flows: no joint channel jumps from idle into a run, a punch or a turn', () => {
  const animators = [['brawler', chudAnimator], ['kettle', () => new JuiceAnimator()], ['slugger', () => new SluggerAnimator()]];
  for (const [key, make] of animators) {
    const game = new Game({ characters: [key, 'brawler'] });
    const f = game.fighters[0];
    const L = layoutOf(f);
    const anim = make();
    const script = [[{}, 30], [{ dirX: 1 }, 30], [{ dirX: -1 }, 20], [{}, 20]];
    let last = null;
    for (const [input, n] of script) {
      for (let i = 0; i < n; i++) {
        game.step({ ...NO_INPUT, ...input });
        const before = f.facing;
        anim.step(f, L, game.frame);
        const now = anim.sample(1);
        for (const k in now) assert.ok(Number.isFinite(now[k]), k);
        if (last && last.facing === before) {
          for (const k of ['armN', 'armF', 'lean', 'hipY', 'twist']) {
            assert.ok(Math.abs(now[k] - last[k]) < 1, `${key}: ${k} jumped ${now[k] - last[k]} at frame ${game.frame}`);
          }
        }
        last = { ...now, facing: f.facing };
      }
    }
  }
});

test('hit-pause holds the pose', () => {
  const f = new Game().fighters[0];
  const L = layoutOf(f);
  const anim = chudAnimator();
  for (let t = 0; t < 30; t++) anim.step(f, L, t);
  f.state = 'air';
  anim.step(f, L, 30);
  const moving = Math.abs(anim.vel.armF);
  f.hitpause = 6;
  for (let t = 31; t < 37; t++) anim.step(f, L, t);
  assert.ok(Math.abs(anim.vel.armF) < moving / 4);
});

test('key poses belong to real moves and put the strike on the hit frame', () => {
  for (const [key, set] of [['brawler', CHUD_MOVES], ['kettle', JUICE_MOVES], ['slugger', SLUGGER_MOVES]]) {
    const { moves } = new Game({ characters: [key, 'brawler'] }).fighters[0];
    for (const id of Object.keys(set.tracks)) assert.ok(moves[id], `${key} has no move called ${id}`);
    for (const id of ['jab', 'side', 'up']) {
      const timing = timingOf(moves[id]);
      const bend = (fr) => movePose(set, id, timing, fr).bendN;
      assert.ok(bend(timing.startup) < 0.3, `${key} ${id}: arm out as the hitbox appears`);
      const end = timing.startup + timing.active + timing.recovery;
      assert.ok(bend(end) > (key === 'kettle' ? 0.7 : 1.5), `${key} ${id}: settled back to guard`);
    }
  }
});

test('a wind-up moves against the strike before driving through it', () => {
  for (const [key, set] of [['brawler', CHUD_MOVES], ['kettle', JUICE_MOVES], ['slugger', SLUGGER_MOVES]]) {
    const timing = timingOf(new Game({ characters: [key, 'brawler'] }).fighters[0].moves.side);
    const pose = (fr) => movePose(set, 'side', timing, fr);
    const coil = pose(Math.floor(timing.startup * 0.85));
    const hit = pose(timing.startup);
    assert.ok(coil.hipX < 0 && hit.hipX > 0.2, 'weight goes back, then forward');
    assert.ok(coil.twist < -0.8 && hit.twist > 0.4, 'shoulders coil, then unwind');
  }
});

test('Juice Boy has a key pose for every attack, and his flop lands flat', () => {
  const { moves } = new Game({ characters: ['kettle', 'brawler'] }).fighters[0];
  for (const [id, m] of Object.entries(moves)) {
    if (!m.hitboxes?.length) continue;
    assert.ok(JUICE_MOVES.tracks[id], `no key pose for ${id}`);
  }
  const flop = movePose(JUICE_MOVES, 'dspecial', timingOf(moves.dspecial), 40);
  assert.ok(Math.abs(flop.tip - Math.PI / 2) < 1e-9, 'belly down while falling');
  assert.equal(movePose(JUICE_MOVES, 'dspecialLand', timingOf(moves.dspecialLand), 0).flat, 1);
  const up = movePose(JUICE_MOVES, 'dspecialLand', timingOf(moves.dspecialLand), moves.dspecialLand.frames);
  assert.equal(up.tip, 0);
});

test('the juice strip reads the jug, and the jets reach as far as the hitboxes', () => {
  assert.ok(levelOf(0, 100) > 0 && levelOf(0, 100) < 0.1, 'a sliver when empty');
  assert.equal(levelOf(100, 100), 1);
  assert.equal(levelOf(150, 100), 1);
  assert.ok(levelOf(50, 100) > levelOf(25, 100));
  for (const id of ['nspecial', 'nspecialFull']) {
    const { hitboxes } = CHARACTERS.kettle.moves[id];
    const reach = Math.max(...hitboxes.map((h) => h.x + h.w / 2));
    const first = Math.min(...hitboxes.map((h) => h.frames[0]));
    const jet = jetOf(id, first + 3);
    assert.equal(jet.head, 1);
    assert.ok(Math.abs(jet.to[0] - reach) < 8, `${id} sprays to ${jet.to[0]}, hits to ${reach}`);
    assert.equal(jetOf(id, 0), null);
  }
  assert.equal(jetOf('jab', 7), null);
});

test('the gauge follows the jug, and the cap pops off when he overflows', () => {
  const { f, L, m } = stand('kettle');
  const gauge = m.extra;
  const top = () => {
    const p = gauge.juice.geometry.attributes.position;
    let y = -Infinity;
    for (let i = 0; i < p.count; i++) y = Math.max(y, p.getY(i));
    return y;
  };
  const run = (n) => {
    for (let t = 0; t < n; t++) m.step(f, L, t, {});
    m.pose(f, L, 1);
  };
  run(60);
  const empty = top();
  f.jug = f.p.jug.max;
  run(60);
  assert.ok(top() > empty + 0.3, 'juice rises up the strip');
  assert.ok(gauge.full);
  Object.assign(f, { jug: 0, state: 'hitstun', hitstunFrames: 34 });
  run(20);
  assert.ok(gauge.lid.position.y > gauge.lidRest.y + 0.3, 'the cap is in the air');
  f.state = 'idle';
  run(60);
  assert.ok(Math.abs(gauge.lid.position.y - gauge.lidRest.y) < 1e-6, 'and lands back');
});

test('a stream of juice is one rounded body from the nozzle to its head, and draws out as it breaks off', () => {
  const shape = { head: 1, r0: 6, r1: 15, length: 200, time: 12 };
  for (const tail of [0, 0.4]) {
    const rings = streamRings({ ...shape, tail });
    assert.equal(rings.length, RINGS);
    assert.equal(rings[0].u, tail);
    assert.equal(rings.at(-1).u, 1, 'it reaches its full length');
    assert.ok(rings.at(-1).r < 1e-6, 'the head rounds shut');
    assert.ok(rings.every((r) => Number.isFinite(r.r) && r.r >= 0 && r.r < shape.r1 * 2.2));
    assert.ok(rings.slice(1, -1).every((r) => r.r > 0), 'no gaps in it');
  }
  assert.ok(streamRings({ ...shape, tail: 0.4 })[0].r < 1e-6, 'broken off, the tail is a point');
  assert.ok(streamRings({ ...shape, tail: 0 })[0].r > 0, 'still pouring, it leaves him open-ended');
});

test('juice moves put a stream in the air that goes again, and does not flash when he is hit', () => {
  const { f, L, m } = stand('kettle');
  const gauge = m.extra;
  const flying = () => gauge.streams.filter((s) => s.mesh.visible).length;
  const show = (frame) => {
    f.stateFrame = frame;
    m.step(f, L, frame, {});
    m.pose(f, L, 1);
  };
  f.state = 'attack';
  f.moveId = 'nspecialFull';
  show(18);
  assert.equal(flying(), 3, 'the Gusher and its two ribbons');
  const p = gauge.streams[0].mesh.geometry.attributes.position;
  let reach = -Infinity;
  for (let i = 0; i < p.count; i++) reach = Math.max(reach, p.getX(i));
  assert.ok(Math.abs(reach - jetOf('nspecialFull', 18).to[0]) < 12, `the skin reaches ${reach}`);
  assert.ok([...p.array].every(Number.isFinite));
  const glow = gauge.streams[0].mesh.material.emissive.getHex();
  m.flash(true);
  assert.equal(gauge.streams[0].mesh.material.emissive.getHex(), glow);
  m.flash(false);
  f.state = 'idle';
  show(0);
  assert.equal(flying(), 0);
  assert.equal(gauge.drops.count, 0);
});

test('clips: the file covers his skeleton, the jab lands on the hit frame, clips leave slapstick to code', () => {
  const data = JSON.parse(readFileSync(new URL('../assets/chud-clips.json', import.meta.url)));
  for (const [name, c] of Object.entries(data.clips)) {
    assert.equal(c.q.length, c.frames * data.joints.length * 4, name);
    assert.equal(c.hips.length, c.frames * 3, name);
  }
  const { jab } = new Game().fighters[0].moves;
  const { startup } = timingOf(jab);
  assert.equal(moveTime(jab, startup, MOVE_CLIPS.jab.strike, data.clips.jab.frames), MOVE_CLIPS.jab.strike);
  const moves = new Game().fighters[0].moves;
  for (const [id, m] of Object.entries(MOVE_CLIPS)) {
    const { clip, strike, through } = m;
    const { frames } = data.clips[clip];
    assert.ok(strike < frames, id);
    assert.equal(moveTime(moves[id], timingOf(moves[id]).startup, strike, frames, through), strike, id);
  }

  const clips = new ChudClips(data);
  const fighter = { state: 'run', move: null, vx: 8, p: { runSpeed: 8 }, hitpause: 0 };
  for (let i = 0; i < 10; i++) clips.step(fighter, {});
  const pose = clips.sample(0.5);
  assert.equal(pose.weight, 1);
  for (let i = 0; i < pose.q.length; i += 4) {
    assert.ok(Math.abs(Math.sqrt(pose.q.slice(i, i + 4).reduce((s, x) => s + x * x, 0)) - 1) < 1e-6);
  }
  assert.equal(clips.choose(fighter, { rag: {} }), null); // launched: the ragdoll has him
  assert.equal(clips.choose({ ...fighter, state: 'idle', vx: 0 }, {}).name, 'guard');
});

test('hanging, Juice Boy reaches from his own high shoulders to the ledge corner, either way round', () => {
  const L = { height: 107.44 };
  const reach = (facing) => {
    const T = { yaw: Math.PI / 2 - 0.75, lean: 0 };
    new JuiceAnimator().hang(T, { facing }, L, [facing * 33.5, -97.5]);
    return T;
  };
  const T = reach(1);
  for (const S of ['N', 'F']) {
    assert.ok(T[`arm${S}`] < 0 && T[`arm${S}`] > -Math.PI / 2, 'up and toward the stage');
    assert.ok(T[`grow${S}`] >= 1 && T[`grow${S}`] <= 1.3);
    assert.equal(T[`bend${S}`], 0);
  }
  assert.deepEqual(reach(-1), T);
});

test('the Slugger has a key pose for every attack, and swings the bat through its hitboxes', () => {
  const { moves } = new Game({ characters: ['slugger', 'brawler'] }).fighters[0];
  for (const [id, m] of Object.entries(moves)) if (m.hitboxes?.length) assert.ok(SLUGGER_MOVES.tracks[id], `no key pose for ${id}`);
  // Not the shoulder charge (the bat is on his back) or the stomp (that one is his cleats).
  for (const id of ['jab', 'side', 'up', 'down', 'nair', 'fair', 'bair', 'uair', 'uspecial', 'ledgeAttack']) {
    const { f, L, m } = stand('slugger');
    let t = 0;
    for (; t < 30; t++) m.step(f, L, t, {});
    Object.assign(f, { moveId: id, state: 'attack' });
    let nearest = Infinity;
    for (let fr = 0; fr < moves[id].frames; fr++) {
      f.stateFrame = fr;
      m.step(f, L, t++, {});
      const out = moves[id].hitboxes.filter((h) => fr >= h.frames[0] && fr <= h.frames[1]);
      if (!out.length) continue;
      m.pose(f, L, 1);
      m.object.updateMatrixWorld(true);
      assert.ok(m.extra.bat.visible, `${id}: the bat is in his hand`);
      const grip = m.extra.bat.getWorldPosition(new THREE.Vector3());
      const tip = m.extra.tip.getWorldPosition(new THREE.Vector3());
      for (let k = 0; k <= 16; k++) {
        const p = grip.clone().lerp(tip, k / 16);
        for (const h of out) {
          const dx = Math.max(0, Math.abs(p.x - h.x) - h.w / 2);
          const dy = Math.max(0, Math.abs(-p.y - h.y) - h.h / 2);
          nearest = Math.min(nearest, Math.sqrt(dx * dx + dy * dy));
        }
      }
    }
    assert.ok(nearest < 8, `${id}: the bat misses by ${nearest.toFixed(1)}`);
  }
});

test('the Slugger slings his bat when his hands are busy, and gets the syringe out to juice', () => {
  const { f, L, m } = stand('slugger');
  let t = 0;
  const show = (over, frame = 0) => {
    Object.assign(f, { state: 'idle', moveId: null, holding: null }, over);
    for (let fr = 0; fr <= frame; fr++) {
      f.stateFrame = fr;
      m.step(f, L, t++, {});
    }
    m.pose(f, L, 1);
    return [m.extra.bat.visible, m.extra.slung.visible, m.extra.syringe.visible];
  };
  assert.deepEqual(show({}, 10), [true, false, false], 'on his shoulder');
  assert.deepEqual(show({ state: 'attack', moveId: 'grab' }, 6), [false, true, false], 'grabbing');
  assert.deepEqual(show({ state: 'ledge' }, 6), [false, true, false], 'on a ledge');
  assert.deepEqual(show({ state: 'attack', moveId: 'dspecial' }, f.moves.dspecial.juice), [false, true, true], 'juicing');
  // Batting Practice: he has let go of them, and swings.
  const bthrow = f.moves.bthrow;
  Object.assign(f, { state: 'attack', moveId: 'bthrow' });
  assert.equal(carry(Object.assign(f, { stateFrame: 0 })), 'back');
  assert.equal(carry(Object.assign(f, { stateFrame: bthrow.release })), 'hand');
});
