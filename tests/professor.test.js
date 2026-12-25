// The Professor: the hair three different attacks charge, Critical Mass, the gravity well, the
// wormhole anyone can use, the bubble of slow time, his odd throws, and the CPU's use of them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { CHARACTERS, GADGETS, PROJECTILES, ROSTER } from '../js/config.js';
import { warpVector } from '../js/fighter.js';
import { layoutOf } from '../js/figure.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { FighterModel, readGlb } from '../js/model3d.js';
import { MODELS_3D } from '../js/models3d.js';
import { PROFESSOR_MOVES } from '../js/professormoves.js';
import { Projectile } from '../js/projectile.js';
import { checksum } from '../js/snapshot.js';
import * as THREE from '../js/vendor/three.module.js';

const P = CHARACTERS.professor;
const input = (fields = {}) => ({ ...NO_INPUT, ...fields });
const attack = input({ attack: true, attackPressed: true });
const special = input({ special: true, specialPressed: true });
const downSpecial = input({ dirY: 1, down: true, downPressed: true, special: true, specialPressed: true });

/** The Professor (player 1) at 0 facing right, and another player `gap` away facing him. */
function setup({ gap = 300, victim = 'brawler', me = 'professor', ...rest } = {}) {
  const game = new Game({ characters: [me, victim], ...rest });
  const [n, o] = game.fighters;
  const main = game.stage.byId.main;
  n.placeOnGround(0, main);
  o.placeOnGround(gap, main);
  n.facing = 1;
  o.facing = gap > 0 ? -1 : 1;
  return { game, n, o, main };
}

function run(game, frames, a = NO_INPUT, b = NO_INPUT) {
  const seen = [];
  for (let i = 0; i < frames; i++) {
    game.step([a, b]);
    seen.push(...game.events);
  }
  return seen;
}

function until(game, done, max = 400, a = NO_INPUT, b = NO_INPUT) {
  const seen = [];
  for (let i = 0; i < max && !done(); i++) seen.push(...run(game, 1, a, b));
  assert.ok(done(), 'got there');
  return seen;
}

/** Player 1 uses `moveId` on a target put in front of him; the target stays unhurt after. */
function land(s, moveId, gap = 45) {
  s.n.placeOnGround(0, s.main);
  s.o.placeOnGround(gap, s.main);
  s.n.startMove(moveId);
  const seen = run(s.game, 60);
  assert.ok(seen.some((e) => (e.type === 'hit' && e.by === s.n.id) || e.type === 'throw'), `${moveId} landed`);
  return seen;
}

test('on the roster, with every slot of his own', () => {
  assert.ok(ROSTER.includes('professor'));
  assert.equal(P.name, 'The Professor');
  for (const id of Object.values(P.moveset)) assert.ok(P.moves[id], id);
});

test('three different attacks in a row charge the hair; a repeat starts the count again', () => {
  const s = setup();
  land(s, 'jab');
  assert.deepEqual(s.n.hair, ['jab'], 'the clap and its cloud are one use');
  land(s, 'side');
  assert.equal(s.n.hair.length, 2);
  land(s, 'jab');
  assert.deepEqual(s.n.hair, ['jab']);
  land(s, 'up', 20);
  const seen = land(s, 'side');
  assert.ok(s.n.hairFull);
  assert.ok(seen.some((e) => e.type === 'hairfull'));
  land(s, 'side');
  assert.ok(s.n.hairFull, 'once charged it stays');
  s.n.respawn(0, -200);
  assert.equal(s.n.hair.length, 0, 'gone with the stock');
});

test('charged, the neutral special is Critical Mass, which spends the charge and spares nobody', () => {
  const { game, n, o } = setup({ gap: 150 });
  game.step([special, NO_INPUT]);
  assert.equal(n.moveId, 'nspecial');
  const s = setup({ gap: 170 });
  s.n.hair = ['jab', 'side', 'up'];
  s.game.step([special, NO_INPUT]);
  assert.equal(s.n.moveId, 'nspecialFull');
  assert.equal(s.n.hair.length, 0);
  run(s.game, 30);
  s.n.x = 90; // he wandered after it
  const seen = until(s.game, () => s.o.percent > 0 && s.n.percent > 0, 90);
  assert.ok(seen.some((e) => e.type === 'collapse'));
  assert.equal(s.o.percent, PROJECTILES.flash.damage);
  assert.equal(s.n.percent, PROJECTILES.flash.damage, 'he stood there too');
  assert.equal(s.n.hair.length, 0, 'and it charges nothing');
  assert.equal(o.percent, 0);
});

test('the well draws in someone standing about, and not someone running away', () => {
  const still = setup({ gap: 230 });
  still.game.step([special, NO_INPUT]);
  run(still.game, 100);
  assert.ok(still.o.x < 215, `drawn in to ${still.o.x}`);
  const away = setup({ gap: 200 });
  away.game.step([special, NO_INPUT]);
  run(away.game, 60, NO_INPUT, input({ dirX: 1, right: true }));
  assert.ok(away.o.x > 330, `ran to ${away.o.x}`);
  assert.equal(still.n.x, 0, 'his own well leaves him alone');
});

test('a sour note stops a shot and carries on', () => {
  const { game, n, o } = setup({ gap: 330, victim: 'pip' });
  game.projectiles.push(new Projectile({ id: 'a', kind: 'note', owner: n.id, x: 60, y: -44, vx: 7 }));
  game.projectiles.push(new Projectile({ id: 'b', kind: 'seed', owner: o.id, x: 130, y: -44, vx: -9, facing: -1 }));
  const seen = run(game, 10);
  assert.ok(seen.some((e) => e.type === 'clank'));
  assert.deepEqual(game.projectiles.map((p) => p.id), ['a']);
  assert.equal(n.percent, 0);
});

test('the wormhole goes the way he points and leaves him helpless', () => {
  const by = (fields) => {
    const { game, n } = setup();
    n.x = -100;
    game.step([input({ special: true, specialPressed: true, dirY: -1, up: true, upPressed: true, ...fields }), NO_INPUT]);
    until(game, () => game.gadgets.length === 2, 40, input({ dirY: -1, up: true, ...fields }));
    return { game, n, x: n.x + 100, y: n.y };
  };
  const up = by({});
  assert.equal(up.x, 0);
  assert.ok(up.y < -200);
  until(up.game, () => up.n.state === 'helpless', 40);
  const across = by({ dirX: 1, right: true });
  assert.ok(across.x > 100 && across.y < -100);
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) {
    const [a, b] = warpVector(x, y);
    assert.ok(Math.abs(Math.sqrt(a * a + b * b) - 1) < 1e-5);
  }
});

test('he never comes out inside something solid', () => {
  const { game, n, main } = setup();
  for (const x of [main.left - 60, main.left + 10, 0]) {
    n.x = x;
    n.y = main.top + 100;
    n.groundId = null;
    n.startMove('uspecial');
    for (let i = 0; i < 12; i++) n.step(input({ dirX: 1, dirY: 1, down: true, right: true }), game.stage);
    assert.ok(!game.stage.solids.some((s) => n.overlaps(s)) || x !== main.left - 60, 'clear of the stage');
  }
});

test('anyone can go through the holes, once a while, at the speed they went in', () => {
  const { game, n, o } = setup({ gap: 200 });
  n.startMove('uspecial');
  until(game, () => game.gadgets.length === 2, 40);
  const [a, b] = game.gadgets;
  n.x = n.prevX = -300; // out of the way
  const right = input({ dirX: -1, left: true });
  const seen = until(game, () => o.y < -100, 60, NO_INPUT, right);
  const e = seen.find((x) => x.type === 'warp');
  assert.equal(e.id, o.id);
  assert.ok(Math.abs(o.x - b.x) < 12);
  assert.ok(o.vx < -3, 'still running');
  assert.ok(Math.abs(a.x) < 1);
  run(game, GADGETS.hole.life);
  assert.equal(game.gadgets.length, 0);
});

test('in the bubble everyone else runs at half speed, and he does not', () => {
  const free = setup({ gap: 60 });
  const { game, n, o } = setup({ gap: 60 });
  game.step([downSpecial, NO_INPUT]);
  until(game, () => game.gadgets.length === 1, 40);
  run(free.game, 20);
  run(game, 20);
  o.placeOnGround(40, game.stage.byId.main);
  free.o.placeOnGround(40, free.game.stage.byId.main);
  o.startMove('jab');
  free.o.startMove('jab');
  run(game, 10);
  run(free.game, 10);
  assert.ok(Math.abs(free.o.stateFrame / 2 - o.stateFrame) <= 1, `${free.o.stateFrame} and ${o.stateFrame}`);
  assert.equal(n.slowed, 0);
  run(game, GADGETS.bubble.life);
  assert.equal(o.slowed, 0);
});

test('the well and the bubble are never out together', () => {
  const { game, n } = setup();
  n.startMove('dspecial');
  until(game, () => game.gadgets.length === 1, 40);
  n.placeOnGround(0, game.stage.byId.main);
  n.startMove('nspecial');
  until(game, () => game.projectiles.length === 1, 40);
  run(game, 1);
  assert.equal(game.gadgets.length, 0);
  assert.equal(game.projectiles.length, 1);
});

test('the longer the static is held, the wider it goes', () => {
  const width = (charge) => {
    const { n } = setup();
    n.startMove('down');
    n.charge = charge;
    n.stateFrame = 9;
    return n.activeHitboxes()[0].rect;
  };
  const a = width(0);
  const b = width(60);
  assert.equal(b.left, a.left);
  assert.equal(b.right - a.right, P.moves.down.hitboxes[0].chargeW);
});

/** Hold the other one and use throw `id` until it has let go. */
function thrown(id) {
  const s = setup({ gap: 40 });
  s.n.startMove('grab');
  until(s.game, () => s.n.state === 'grabbing', 40);
  s.n.startMove(id);
  const seen = until(s.game, () => s.game.events.some((e) => e.type === 'throw'), 60);
  return { ...s, seen };
}

test('his throws: out of a hole up high, both flying apart, and floating off', () => {
  const short = thrown('fthrow');
  assert.ok(short.o.y < -120 && short.o.x > 100);
  assert.ok(short.o.vy > 0, 'falling');
  const equal = thrown('bthrow');
  run(equal.game, 40);
  assert.ok(equal.o.x < -40 && equal.n.x > 30, `${equal.o.x} and ${equal.n.x}`);
  const zero = thrown('uthrow');
  assert.ok(zero.o.floating > 0);
  assert.equal(zero.n.hair.length, 1, 'a throw counts for the hair');
});

test('rolled back in the middle of it all, it plays out the same', () => {
  const lineup = ['professor', 'brawler', 'professor', 'slugger'].map((character) => ({ kind: 'cpu', character }));
  const game = new Game({ lineup, cpuSeed: 5, stocks: 3 });
  let checked = 0;
  for (let i = 0; i < 2400; i++) {
    game.step([]);
    if (i % 240 !== 200) continue;
    const snap = game.snapshot();
    const play = () => {
      for (let k = 0; k < 60; k++) game.step([]);
      return checksum(game.snapshot());
    };
    const a = play();
    game.restore(snap);
    assert.equal(play(), a);
    game.restore(snap);
    checked++;
  }
  assert.ok(checked >= 9);
});

test('the CPU uses all of it', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 12; seed++) {
    const game = new Game({ players: 0, characters: ['professor', 'brawler'], cpuSeed: seed * 31, stocks: 2 });
    for (let i = 0; i < 3600 && game.phase !== 'over'; i++) {
      game.step([]);
      for (const e of game.events) seen.add(e.type === 'attack' && e.id === game.fighters[0].id ? e.move : e.type);
    }
  }
  for (const what of ['nspecial', 'nspecialFull', 'sspecial', 'uspecial', 'dspecial', 'grab', 'hairfull', 'collapse', 'holes']) assert.ok(seen.has(what), what);
});

// ---- the 3D model (js/professorprops.js, professormoves.js) -----------------------------------------

/** The Professor standing on the stage with his model, posed after `n` steps. */
function modelled() {
  const b = readFileSync(new URL('../assets/professor.glb', import.meta.url));
  const glb = readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const f = new Game({ characters: ['professor', 'brawler'] }).fighters[0];
  const L = layoutOf(f);
  const m = new FighterModel(THREE, MODELS_3D.professor, glb, { height: L.height });
  let t = 0;
  const pose = (n = 1) => {
    for (let i = 0; i < n; i++) m.step(f, L, t++, {});
    m.pose(f, L, 1);
    m.object.updateMatrixWorld(true);
  };
  const at = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).divideScalar(m.unit);
  /** Play move `id` up to `frame`. */
  const play = (id, frame) => {
    Object.assign(f, { moveId: id, state: 'attack' });
    for (f.stateFrame = 0; f.stateFrame < frame; f.stateFrame++) pose();
  };
  return { f, m, pose, at, play, glb };
}

test('3D: a key pose for every attack', () => {
  for (const id of Object.keys(setup().n.moves)) assert.ok(PROFESSOR_MOVES.tracks[id], `no key pose for ${id}`);
});

test('3D: his hair grows with the charge and crackles when it is full', () => {
  const { f, m, pose } = modelled();
  const size = [[], ['jab'], ['jab', 'side'], ['jab', 'side', 'up']].map((hair) => {
    f.hair = hair;
    pose(60);
    return m.bones.hair.scale.x;
  });
  for (let i = 1; i < 4; i++) assert.ok(size[i] > size[i - 1] + 0.05, `${size}`);
  assert.ok(m.extra.crackle.some((s) => s.mesh.visible));
  f.hair = [];
  pose(60);
  assert.ok(m.extra.crackle.every((s) => !s.mesh.visible));
});

test('3D: the bob and the bow reach as far as they hit', () => {
  const { f, m, at, play } = modelled();
  const reach = (o, id, i) => {
    const box = f.moves[id].hitboxes[i];
    const x = at(o).x * m.unit;
    const edge = box.x + (Math.sign(box.x) * box.w) / 2;
    assert.ok(Math.abs(x - edge) < 22, `${id}: ${x} for ${edge}`);
  };
  play('side', 13);
  reach(m.extra.bob, 'side', 0);
  play('side', 21);
  reach(m.extra.bob, 'side', 1);
  play('fair', 8);
  reach(m.extra.tip, 'fair', 0);
});

test('3D: both arms show: the far one is not left behind his body', () => {
  const { f, m, pose, at } = modelled();
  const ahead = (bone) => at(m.bones[bone]).x - at(m.bones.chest).x;
  pose(60);
  assert.ok(ahead('handL') > 0.3, `standing (${ahead('handL')})`);
  assert.ok(ahead('handR') < ahead('handL') - 0.15, 'and the near one is not over there with it');
  f.hair = ['jab', 'side', 'up'];
  pose(60);
  assert.ok(ahead('handL') > 0.3, `charged (${ahead('handL')})`);
  Object.assign(f, { state: 'air', groundId: null });
  pose(40);
  assert.ok(ahead('handL') > 0.3, `in the air (${ahead('handL')})`);
});

test('3D: nothing below his neck is tied to his head', () => {
  const { glb, m } = modelled();
  const g = m.mesh.geometry;
  const names = glb.json.skins[0].joints.map((n) => glb.json.nodes[n].name);
  const [pos, joint, weight] = ['position', 'skinIndex', 'skinWeight'].map((k) => g.getAttribute(k));
  const floor = Array.from({ length: pos.count }, (_, i) => pos.getY(i)).reduce((a, b) => Math.min(a, b));
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) - floor > 0.9) continue;
    for (let k = 0; k < 4; k++) assert.ok(!weight.getComponent(i, k) || !['head', 'hair'].includes(names[joint.getComponent(i, k)]), `vertex ${i}`);
  }
});
