// The 3D models: each file is game-sized and skinned to the joints model3d.js drives, the
// licence credit stays put, and every pose keeps his planted feet on the floor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FighterModel, readGlb } from '../js/model3d.js';
import { MODELS_3D } from '../js/models3d.js';
import { ChudClips, moveTime, MOVE_CLIPS } from '../js/chudclips.js';
import { Animator, elbowBend, kneeBend, gait, giving, movePose, CHEER_RATE } from '../js/anim3d.js';
import { NO_INPUT } from '../js/input.js';
import { CHUD_MOVES } from '../js/chudmoves.js';
import { JUICE_MOVES } from '../js/juicemoves.js';
import { JuiceAnimator } from '../js/juiceanim.js';
import { jetOf, levelOf } from '../js/juicegauge.js';
import { SluggerAnimator, carry } from '../js/sluggeranim.js';
import { SLUGGER_MOVES } from '../js/sluggermoves.js';
import { NAPOLEON_MOVES } from '../js/napoleonmoves.js';
import { PROFESSOR_MOVES } from '../js/professormoves.js';
import { CLIP_MOVES, SluggerClips, clipTime } from '../js/sluggerclips.js';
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

test('both stages say on screen who made the models, as their licence asks', () => {
  for (const page of ['demolition.html', 'airport.html']) assert.match(read(page).toString(), /<p class="d-credit">Models made with Meshy \(CC BY 4\.0\), modified/, page);
});

for (const [key, spec] of Object.entries(MODELS_3D)) {
  test(`${spec.name}: the file is small enough to ship and fully skinned`, () => {
    const { json, accessor } = load(key);
    const prim = json.meshes[0].primitives[0];
    assert.ok(json.accessors[prim.indices].count / 3 < 40000, 'triangles');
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
  // Nothing about it sets off or stops with a jerk, round the whole cycle.
  for (const stance of [0.33, 0.4]) {
    const at = (p) => gait(((p % 1) + 1) % 1, 0.4, stance);
    for (let p = 0; p < 1; p += 0.01) {
      for (const k of [0, 1]) {
        const jerk = at(p + 0.01)[k] - 2 * at(p)[k] + at(p - 0.01)[k];
        assert.ok(Math.abs(jerk) < 0.018, `${stance} ${p.toFixed(2)}: ${jerk.toFixed(3)}`);
      }
    }
  }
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
      const end = timing.startup + timing.active + timing.recovery;
      if (key === 'slugger') {
        // Both hands are on the bat, so it is the bat that goes out and comes home.
        const gx = (fr) => movePose(set, id, timing, fr).gx;
        assert.ok(gx(timing.startup) > set.guard.gx + 0.4, `${key} ${id}: bat out as the hitbox appears`);
        assert.ok(Math.abs(gx(end) - set.guard.gx) < 0.05, `${key} ${id}: settled back to guard`);
        continue;
      }
      const bend = (fr) => movePose(set, id, timing, fr).bendN;
      assert.ok(bend(timing.startup) < 0.3, `${key} ${id}: arm out as the hitbox appears`);
      assert.ok(bend(end) > (key === 'kettle' ? 0.7 : 1.5), `${key} ${id}: settled back to guard`);
    }
  }
});

test('nobody stands like a statue after a blow: the body gives with it until it takes itself back', () => {
  const held = giving({ armN: 2, bendN: 1, lean: 0, hipY: 0.6, fist: 1 }, { armN: 0, bendN: 0.05, lean: 0.4, hipY: 0.7, fist: 1.2 }, 1);
  assert.ok(held.armN < 0 && held.armN >= -0.2 && held.lean > 0.4 && held.hipY > 0.7, 'on the way it was going');
  assert.ok(held.bendN >= 0.02 && held.fist === 1.2, 'no elbow the wrong way, a fist as it was');
  const sets = { brawler: CHUD_MOVES, kettle: JUICE_MOVES, slugger: SLUGGER_MOVES, napoleon: NAPOLEON_MOVES, professor: PROFESSOR_MOVES };
  for (const [key, set] of Object.entries(sets)) {
    const { moves } = new Game({ characters: [key, 'brawler'] }).fighters[0];
    for (const id in set.tracks) {
      if (!moves[id]) continue;
      const timing = timingOf(moves[id]);
      if (timing.active > 25 || id === 'dspecial' && key === 'napoleon') continue; // a fall, a ride, or sitting for a portrait
      const end = timing.startup + timing.active + timing.recovery;
      let still = 0;
      for (let fr = Math.ceil(timing.startup) + 1; fr <= end - 2; fr++) {
        const [a, b] = [movePose(set, id, timing, fr - 1), movePose(set, id, timing, fr)];
        still = Object.keys(b).some((c) => Math.abs(a[c] - b[c]) >= 0.002) ? 0 : still + 1;
        assert.ok(still < 8, `${key} ${id}: not moving at ${fr} of ${end}`);
      }
    }
  }
});

test('a wind-up moves against the strike before driving through it', () => {
  for (const [key, set] of [['brawler', CHUD_MOVES], ['kettle', JUICE_MOVES], ['slugger', SLUGGER_MOVES]]) {
    const timing = timingOf(new Game({ characters: [key, 'brawler'] }).fighters[0].moves.side);
    const pose = (fr) => movePose(set, 'side', timing, fr);
    const coil = pose(Math.floor(timing.startup * 0.85));
    const hit = pose(timing.startup);
    // (The Slugger stays balanced over his bat: less of a lunge.)
    assert.ok(coil.hipX < 0 && hit.hipX > (key === 'slugger' ? 0.1 : 0.2), 'weight goes back, then forward');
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
  assert.equal(clips.choose({ ...fighter, state: 'hitstun' }, {}), null); // launched: the floppy body has him
  assert.equal(clips.choose({ ...fighter, state: 'idle', vx: 0 }, {}).name, 'guard');
  // Out of the air he takes it in his knees before he stands as captured; running on, he just runs.
  clips.step({ ...fighter, state: 'air', vx: 0, vy: 8, grounded: false }, {});
  const down = { ...fighter, state: 'idle', vx: 0, vy: 0, grounded: true };
  clips.step(down, {});
  assert.equal(clips.choose(down, {}), null);
  assert.equal(clips.choose({ ...down, state: 'run', vx: 8 }, {}).name, 'run');
  for (let i = 0; i < 16; i++) clips.step(down, {});
  assert.equal(clips.choose(down, {}).name, 'guard');
});

test('the Slugger has a key pose for every attack, and swings the bat through its hitboxes', () => {
  const { moves } = new Game({ characters: ['slugger', 'brawler'] }).fighters[0];
  for (const [id, m] of Object.entries(moves)) if (m.hitboxes?.length) assert.ok(SLUGGER_MOVES.tracks[id], `no key pose for ${id}`);
  for (const id of ['jab', 'side', 'up', 'down', 'nair', 'fair', 'bair', 'uair', 'dair', 'sspecial', 'uspecial', 'ledgeAttack']) {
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
  assert.deepEqual(show({ state: 'attack', moveId: 'grab' }, 6), [true, false, false], 'grabbing with it');
  assert.deepEqual(show({ state: 'ledge' }, 6), [false, true, false], 'on a ledge');
  assert.deepEqual(show({ state: 'attack', moveId: 'dspecial' }, f.moves.dspecial.juice), [false, true, true], 'juicing');
  // Once it is in, the bat is back in his hands for the roar.
  assert.deepEqual(show({ state: 'attack', moveId: 'dspecial' }, f.moves.dspecial.roar), [true, false, false], 'roaring');
  assert.equal(carry(Object.assign(f, { state: 'idle', moveId: null })), 'hand');
});

test('the Slugger stands, runs and waits with both hands on the bat', () => {
  const data = JSON.parse(readFileSync(new URL('../assets/slugger-clips.json', import.meta.url)));
  for (const clips of [null, data]) {
    const f = new Game({ characters: ['slugger', 'brawler'] }).fighters[0];
    const L = layoutOf(f);
    const m = new FighterModel(THREE, MODELS_3D.slugger, load('slugger'), { height: L.height, clips });
    for (const [state, vx] of [['idle', 0], ['run', f.p.runSpeed], ['shield', 0], ['air', 0]]) {
      Object.assign(f, { state, vx, groundId: state === 'air' ? null : 'main' });
      for (let t = 0; t < 40; t++) m.step(f, L, t, {});
      m.pose(f, L, 1);
      m.object.updateMatrixWorld(true);
      const { bat, hands } = m.extra;
      const name = `${clips ? 'clip' : 'keys'} ${state}`;
      const where = {};
      for (const side of ['R', 'L']) {
        // The middle of the fist, in the bat's own space: it runs along +x.
        const p = bat.worldToLocal(m.bones[`hand${side}`].localToWorld(hands[side].grip.clone()));
        assert.ok(Math.sqrt(p.y * p.y + p.z * p.z) < 0.03, `${name}: the handle misses fist ${side} by ${Math.sqrt(p.y * p.y + p.z * p.z).toFixed(3)}`);
        // And it goes through it thumb first, not across it.
        const [q, b] = [m.bones[`hand${side}`], bat].map((o) => o.getWorldQuaternion(new THREE.Quaternion()));
        const along = hands[side].barrel.clone().applyQuaternion(q).dot(new THREE.Vector3(1, 0, 0).applyQuaternion(b));
        assert.ok(along > 0.98, `${name}: fist ${side} is turned ${along.toFixed(2)} on the handle`);
        where[side] = p.x;
      }
      assert.ok(where.R - where.L > 0.13 && where.R - where.L < 0.19, `${name}: his right fist sits on his left (${(where.R - where.L).toFixed(2)} apart)`);
    }
  }
});

test('the Slugger waits like a batter: hands by his back shoulder, bat up, feet wide', () => {
  const data = JSON.parse(readFileSync(new URL('../assets/slugger-clips.json', import.meta.url)));
  const f = new Game({ characters: ['slugger', 'brawler'] }).fighters[0];
  const L = layoutOf(f);
  const m = new FighterModel(THREE, MODELS_3D.slugger, load('slugger'), { height: L.height, clips: data });
  for (let t = 0; t < 130; t++) {
    m.step(f, L, t, {});
    if (t < 30 || t % 10) continue; // all the way round the loop
    m.pose(f, L, 1);
    m.object.updateMatrixWorld(true);
    const p = (n) => at(m, n).divideScalar(m.unit);
    for (const side of ['R', 'L']) {
      const hand = p(`hand${side}`);
      assert.ok(hand.x < p('head').x - 0.15, `step ${t}: hand ${side} is behind his chin`);
      assert.ok(hand.y > p('upperArmL').y - 0.08, `step ${t}: and up at his shoulder`);
      assert.ok(hand.z > p('chest').z, `step ${t}: on the camera's side`);
    }
    const tip = m.extra.tip.getWorldPosition(new THREE.Vector3()).divideScalar(m.unit);
    assert.ok(tip.y > p('head').y + 0.6 && tip.x > p('handR').x, `step ${t}: the bat stands up and tips forward`);
    assert.ok(p('footL').x - p('footR').x > 0.65, `step ${t}: feet apart`);
    assert.ok(Math.abs(p('footL').y - p('footR').y) < 0.02, `step ${t}: and planted`);
  }
});

test("the Slugger's mesh is closed: no seam opens where two colours meet", () => {
  const { json, accessor } = load('slugger');
  const prim = json.meshes[0].primitives[0];
  const get = (n) => accessor(prim.attributes[n]).array;
  const [pos, joints, weights, region] = ['POSITION', 'JOINTS_0', 'WEIGHTS_0', '_REGION'].map(get);
  const index = accessor(prim.indices).array;
  const names = json.extras.regions;
  // The eyes are laid on top, and the forearms end open inside the cuffs of his gloves.
  const laidOn = (i) => ['eye', 'iris', 'pupil'].includes(names[region[i * 4]]);
  const place = (i) => [0, 1, 2].map((k) => pos[i * 3 + k].toFixed(6)).join();
  const skin = new Map();
  for (let i = 0; i < pos.length / 3; i++) {
    if (laidOn(i)) continue;
    const s = [...joints.subarray(i * 4, i * 4 + 4), ...weights.subarray(i * 4, i * 4 + 4)].join();
    assert.equal(skin.get(place(i)) ?? s, s, `vertex ${i} (${names[region[i * 4]]}) moves differently from its twin`);
    skin.set(place(i), s);
  }
  const edges = new Map();
  for (let t = 0; t < index.length; t += 3) {
    if (laidOn(index[t])) continue;
    for (let k = 0; k < 3; k++) {
      const [a, b] = [index[t + k], index[t + ((k + 1) % 3)]];
      const key = [place(a), place(b)].sort().join('|');
      edges.set(key, [...(edges.get(key) ?? []), a]);
    }
  }
  const open = [...edges.values()].filter((e) => e.length === 1).map(([i]) => i);
  for (const i of open) {
    const r = names[region[i * 4]];
    const inCuff = r === 'skin' && Math.abs(pos[i * 3]) > 0.45 && pos[i * 3 + 1] < 0;
    assert.ok(inCuff || r === 'brow', `an open edge in the ${r} at ${place(i)}`);
  }
});

test('Slugger clips: the file covers his skeleton, and each is picked for its state', () => {
  const data = JSON.parse(readFileSync(new URL('../assets/slugger-clips.json', import.meta.url)));
  const joints = load('slugger').json.skins[0].joints.length;
  assert.equal(data.joints.length, joints);
  for (const [name, c] of Object.entries(data.clips)) {
    assert.equal(c.q.length, c.frames * joints * 4, name);
    for (const [field, n] of [['hips', 3], ['grip', 3], ['bat', 3], ['pole', 6]]) assert.equal(c[field].length, c.frames * n, `${name} ${field}`);
    assert.ok(c.q.every(Number.isFinite), name);
  }
  assert.match(readFileSync(new URL('../CREDITS.md', import.meta.url)).toString(), /slugger-clips\.json[\s\S]*Mixamo|Mixamo[\s\S]*slugger-clips\.json/);
  const { moves } = new Game({ characters: ['slugger', 'brawler'] }).fighters[0];
  for (const [id, m] of Object.entries(CLIP_MOVES)) {
    assert.ok(moves[id], id);
    assert.ok(m.keys.every(([fr, to]) => fr <= moves[id].frames && to < data.clips[m.clip].frames), id);
  }
  assert.equal(clipTime(CLIP_MOVES.side.keys, 16), 68, 'the swing meets the ball as the hitbox does');
  assert.equal(clipTime(CLIP_MOVES.side.keys, 30), null, 'then the key poses take over');
  assert.equal(clipTime([[0, 0], [10, 40], [20, 60]], 5), 20, 'steadily in between, not a jump at each key');
  assert.equal(clipTime([[0, 0], [10, 40], [20, 60]], 15), 50);

  const clips = new SluggerClips(data);
  const f = { state: 'idle', move: null, moveId: null, vx: 0, p: { runSpeed: 7 }, hitpause: 0, juiceFrames: 0, crashFrames: 0, stateFrame: 0 };
  assert.equal(clips.choose(f, {}).name, 'idle');
  assert.equal(clips.choose({ ...f, state: 'run', vx: 7 }, {}).name, 'run');
  assert.equal(clips.choose({ ...f, juiceFrames: 100 }, {}), null, 'raging, he heaves instead');
  assert.equal(clips.choose({ ...f, crashFrames: 100 }, {}), null);
  assert.equal(clips.choose({ ...f, state: 'hitstun' }, {}), null, 'launched: the floppy body has him');
  assert.equal(clips.choose(f, { cheer: 0 }).name, 'slam');
  for (let i = 0; i < 12; i++) clips.step(f, {});
  const bat = clips.batAt(0.5);
  assert.equal(bat.weight, 1);
  assert.ok(Math.abs(Math.sqrt(bat.dir.reduce((sum, v) => sum + v * v, 0)) - 1) < 0.01);
});

test('on the Juice he swells, glows and snarls, and comes back down after', () => {
  const { f, L, m } = stand('slugger');
  const { rage } = m.extra;
  let t = 0;
  const run = (juiceFrames) => {
    f.juiceFrames = juiceFrames;
    for (let i = 0; i < 60; i++) {
      m.step(f, L, t++, {});
      m.pose(f, L, 1);
    }
    return [m.mesh.morphTargetInfluences[0], rage.glow.visible, rage.face.visible, rage.vein.visible];
  };
  const [swell, ...on] = run(400);
  assert.ok(Math.abs(swell - 1) < 0.02, `swell ${swell}`);
  assert.deepEqual(on, [true, true, true]);
  assert.ok(rage.puffs.some((p) => p.mesh.visible), 'steam off his head');
  const [after, ...off] = run(0);
  assert.ok(Math.abs(after) < 0.02);
  assert.deepEqual(off, [false, false, false]);
  assert.ok(rage.puffs.every((p) => !p.mesh.visible));
});
