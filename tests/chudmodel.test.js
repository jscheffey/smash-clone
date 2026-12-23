// Chud's 3D model: the file is game-sized and skinned to the joints chudmodel.js drives, the
// licence credit stays put, and every pose keeps his planted feet on the floor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ChudModel, readGlb } from '../js/chudmodel.js';
import { ChudClips, moveTime, MOVE_CLIPS } from '../js/chudclips.js';
import { ChudAnimator, elbowBend, kneeBend, gait } from '../js/chudanim.js';
import { NO_INPUT } from '../js/input.js';
import { movePose, TRACKS } from '../js/chudmoves.js';
import { timingOf } from '../js/figure.js';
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

const at = (m, n) => new THREE.Vector3().setFromMatrixPosition(m.bones[n].matrixWorld);

test('posing gives finite bones and stands him upright with both feet on the floor', () => {
  const f = new Game().fighters[0];
  const L = layoutOf(f);
  const m = new ChudModel(THREE, load(), { height: L.height });
  for (let t = 0; t < 40; t++) m.step(f, L, t, {});
  m.pose(f, L, 0.5);
  m.object.updateMatrixWorld(true);
  for (const b of Object.values(m.bones)) assert.ok(b.matrixWorld.elements.every(Number.isFinite), b.name);
  const y = (n) => at(m, n).y;
  assert.ok(y('head') > y('hips') && y('hips') > y('shinR') && y('shinR') > y('footR'));
  // The foot joint sits an ankle's height (0.2 model units) above the floor.
  for (const n of ['footR', 'footL']) assert.ok(Math.abs(y(n) - 0.2 * m.unit) < 1, `${n} at ${y(n)}`);
});

test('the run plants each foot in turn and lifts it on the way forward', () => {
  assert.equal(gait(0.1, 0.4)[1], 0);
  assert.ok(gait(0.1, 0.4)[0] > gait(0.3, 0.4)[0], 'a planted foot travels back');
  assert.ok(gait(0.7, 0.4)[1] > 0.1, 'a swinging foot is off the floor');
});

test('movement flows: no joint channel jumps from idle into a run, a punch or a turn', () => {
  const game = new Game();
  const f = game.fighters[0];
  const L = layoutOf(f);
  const anim = new ChudAnimator();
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
          assert.ok(Math.abs(now[k] - last[k]) < 1, `${k} jumped ${now[k] - last[k]} at frame ${game.frame}`);
        }
      }
      last = { ...now, facing: f.facing };
    }
  }
});

test('hit-pause holds the pose', () => {
  const f = new Game().fighters[0];
  const L = layoutOf(f);
  const anim = new ChudAnimator();
  for (let t = 0; t < 30; t++) anim.step(f, L, t);
  f.state = 'air';
  anim.step(f, L, 30);
  const moving = Math.abs(anim.vel.armF);
  f.hitpause = 6;
  for (let t = 31; t < 37; t++) anim.step(f, L, t);
  assert.ok(Math.abs(anim.vel.armF) < moving / 4);
});

test("Chud's key poses belong to real moves and put the strike on the hit frame", () => {
  const { moves } = new Game().fighters[0];
  for (const id of Object.keys(TRACKS)) assert.ok(moves[id], `no move called ${id}`);
  for (const id of ['jab', 'side', 'up']) {
    const timing = timingOf(moves[id]);
    const bend = (fr) => movePose(id, timing, fr).bendN;
    assert.ok(bend(timing.startup) < 0.3, `${id}: arm out as the hitbox appears`);
    assert.ok(bend(Math.floor(timing.startup * 0.6)) > 1, `${id}: arm cocked during the wind-up`);
    const end = timing.startup + timing.active + timing.recovery;
    assert.ok(bend(end) > 1.5, `${id}: settled back to guard`);
  }
});

test('a wind-up moves against the strike before driving through it', () => {
  const timing = timingOf(new Game().fighters[0].moves.side);
  const at = (fr) => movePose('side', timing, fr);
  const coil = at(Math.floor(timing.startup * 0.8));
  const hit = at(timing.startup);
  assert.ok(coil.hipX < 0 && hit.hipX > 0.2, 'weight goes back, then forward');
  assert.ok(coil.twist < -0.8 && hit.twist > 0.4, 'shoulders coil, then unwind');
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
