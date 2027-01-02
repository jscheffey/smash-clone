// Napoleon: the hat that comes off and the tantrum until it is back on, the field cannon anyone can
// turn round, the stick horse, the aimed barrel, the counter, the repeated slap, and the CPU's use
// of them. Gadgets (js/gadgets.js) are plain data in game.gadgets, so rollback copies them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { CHARACTERS, COMBAT, GADGETS, ROSTER } from '../js/config.js';
import { layoutOf } from '../js/figure.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { FighterModel, readGlb } from '../js/model3d.js';
import { MODELS_3D } from '../js/models3d.js';
import { NAPOLEON_MOVES } from '../js/napoleonmoves.js';
import { checksum } from '../js/snapshot.js';
import * as THREE from '../js/vendor/three.module.js';

const N = CHARACTERS.napoleon;
const input = (fields = {}) => ({ ...NO_INPUT, ...fields });
const attack = input({ attack: true, attackPressed: true });
const special = input({ special: true, specialPressed: true });
const sideSpecial = input({ dirX: 1, right: true, special: true, specialPressed: true });
const upSpecial = input({ dirY: -1, up: true, upPressed: true, special: true, specialPressed: true });
const downSpecial = input({ dirY: 1, down: true, downPressed: true, special: true, specialPressed: true });

/** Napoleon (player 1) at 0 facing right, and another player `gap` away facing him. */
function setup({ gap = 300, victim = 'brawler', me = 'napoleon' } = {}) {
  const game = new Game({ characters: [me, victim] });
  const [n, o] = game.fighters;
  const main = game.stage.byId.main;
  n.placeOnGround(0, main);
  o.placeOnGround(gap, main);
  n.facing = 1;
  o.facing = gap > 0 ? -1 : 1;
  return { game, n, o, main };
}

/** Step with player 1's then player 2's input; returns every event seen. */
function run(game, frames, a = NO_INPUT, b = NO_INPUT) {
  const seen = [];
  for (let i = 0; i < frames; i++) {
    game.step([a, b]);
    seen.push(...game.events);
  }
  return seen;
}

/** Step until `done()`, at most `max` steps. */
function until(game, done, max = 400, a = NO_INPUT, b = NO_INPUT) {
  const seen = [];
  for (let i = 0; i < max && !done(); i++) seen.push(...run(game, 1, a, b));
  assert.ok(done(), 'got there');
  return seen;
}

const knock = (f, speed, dir = -1) => f.applyHit({ vx: dir * speed * 0.8, vy: -speed * 0.6, hitstun: 20, facing: -dir });

test('Napoleon is on the roster, and a match without him has no gadgets at all', () => {
  assert.ok(ROSTER.includes('napoleon'));
  assert.ok(Array.isArray(setup().game.gadgets));
  const plain = setup({ me: 'kettle' }).game;
  assert.equal('gadgets' in plain, false);
  assert.equal('gadgetCount' in plain, false);
});

test('only a big launch knocks his hat off; he puts it back on by reaching it', () => {
  const { game, n, main } = setup();
  knock(n, N.bicorne.minSpeed - 1);
  run(game, 1);
  assert.equal(n.tantrum, false);
  assert.equal(game.gadgets.length, 0);

  knock(n, 20);
  assert.equal(n.tantrum, true);
  run(game, 2);
  const [hat] = game.gadgets;
  assert.equal(hat.kind, 'hat');
  assert.equal(hat.owner, n.id);
  n.placeOnGround(-250, main); // away from under it
  n.vx = n.vy = 0;
  until(game, () => hat.groundId && n.grounded && n.state === 'idle');
  assert.equal(n.tantrum, true, 'still furious a while later');
  n.placeOnGround(hat.x, game.stage.byId[hat.groundId]);
  const seen = run(game, 2);
  assert.equal(n.tantrum, false);
  assert.equal(game.gadgets.length, 0);
  assert.ok(seen.some((e) => e.type === 'haton'));
});

test('the tantrum: faster, hits harder, launched further', () => {
  const { n } = setup();
  const speed = n.runSpeed;
  assert.equal(n.tantrumLaunchMul, 1);
  assert.equal(n.tantrumTakenMul, 1);
  n.hatOff = 1;
  assert.ok(Math.abs(n.runSpeed - speed * N.bicorne.runMul) < 1e-9);
  assert.equal(n.tantrumLaunchMul, N.bicorne.launchMul);
  assert.equal(n.tantrumTakenMul, N.bicorne.takenMul);

  const launchOf = (hatOff, who) => {
    const s = setup({ gap: 42 });
    s.n.hatOff = hatOff;
    s.n.percent = s.o.percent = 60;
    const [a, b] = who === 'his' ? [attack, NO_INPUT] : [NO_INPUT, attack];
    s.game.step([a, b]);
    return until(s.game, () => s.game.events.some((e) => e.type === 'hit'), 30).find((e) => e.type === 'hit').strength;
  };
  assert.ok(launchOf(1, 'his') > launchOf(0, 'his'));
  assert.ok(launchOf(1, 'theirs') > launchOf(0, 'theirs'));
});

test('a hat lost off the stage comes back ten seconds after it was knocked off', () => {
  const { game, n } = setup();
  n.hatOff = 5; // gone, and none lying about
  run(game, 1);
  assert.equal(game.gadgets.length, 0);
  const seen = run(game, N.bicorne.returnFrames);
  assert.ok(seen.some((e) => e.type === 'newhat'));
});

test('a KO gives him a fresh hat and leaves no old one behind', () => {
  const { game, n } = setup();
  knock(n, 20);
  run(game, 2);
  assert.equal(game.gadgets.length, 1);
  n.y = game.stage.blastZone.bottom + 200;
  until(game, () => n.hatOff === 0, 300);
  run(game, 2);
  assert.equal(game.gadgets.length, 0);
});

test('bareheaded, the stamp is three stamps and the hat butt a narrow headbutt', () => {
  const { game, n } = setup();
  n.hatOff = 1;
  game.step([input({ dirY: 1, down: true, attack: true, attackPressed: true }), NO_INPUT]);
  assert.equal(n.moveId, 'stamps');
  assert.ok(N.moves.headbutt.hitboxes[0].w < N.moves.uair.hitboxes[0].w);
});

test('the field cannon fires by itself after its fuse, and hurts the one it points at', () => {
  const { game, n, o } = setup({ gap: 260 });
  game.step([special, NO_INPUT]);
  const set = until(game, () => game.gadgets.length === 1, 60);
  assert.ok(set.some((e) => e.type === 'deploy'));
  const at = game.frame;
  const fired = until(game, () => game.projectiles.length === 1, 200);
  assert.ok(fired.some((e) => e.type === 'cannonfire'));
  assert.ok(Math.abs(game.frame - at - GADGETS.cannon.fuse) <= 1);
  assert.equal(game.projectiles[0].owner, n.id);
  until(game, () => o.percent > 0, 90);
  until(game, () => game.gadgets.length === 0, 90);
});

test('hit it and it turns round, and the shot is the hitter’s', () => {
  const { game, n, o } = setup({ gap: 82 });
  game.step([special, NO_INPUT]);
  until(game, () => game.gadgets.length === 1, 60);
  const cannon = game.gadgets[0];
  assert.equal(cannon.facing, 1);
  until(game, () => n.state === 'idle', 60);
  run(game, 1, NO_INPUT, attack);
  until(game, () => cannon.facing === -1, 30);
  assert.equal(cannon.aimedBy, o.id);
  const seen = until(game, () => n.percent > 0, 200);
  const shot = seen.find((e) => e.type === 'cannonfire');
  assert.equal(shot.by, o.id);
  assert.equal(shot.facing, -1);
  assert.equal(o.percent, 0);
});

test('only one cannon at a time', () => {
  const { game } = setup();
  let most = 0;
  for (let i = 0; i < 600; i++) {
    game.step([i % 2 ? special : NO_INPUT, NO_INPUT]);
    most = Math.max(most, game.gadgets.length);
  }
  assert.equal(most, 1);
});

test('the glove slap: again for every tap, five at most, one entry in the stale queue', () => {
  const { game, n, o } = setup({ gap: 40 });
  o.p = { ...o.p, weight: 1e6 }; // stays put
  const seen = [];
  for (let i = 0; i < 90; i++) seen.push(...run(game, 1, i < 60 && i % 3 === 0 ? attack : NO_INPUT));
  const first = seen.findIndex((e) => e.type === 'attack');
  const rest = seen.slice(first + 1);
  const next = rest.findIndex((e) => e.type === 'attack' && !e.repeat);
  const slaps = 1 + (next < 0 ? rest : rest.slice(0, next)).filter((e) => e.type === 'attack' && e.repeat).length;
  assert.equal(slaps, N.moves.jab.repeat.max);
  const single = setup({ gap: 40 });
  assert.equal(run(single.game, 40, NO_INPUT).concat(run(single.game, 1, attack), run(single.game, 40)).filter((e) => e.type === 'attack').length, 1);
  assert.equal(n.p.name, 'Napoleon');
});

test('the stick horse hits harder the longer he has ridden', () => {
  const damageFrom = (gap) => {
    const { game, o } = setup({ gap });
    game.fighters[0].placeOnGround(-250, game.stage.byId.main);
    game.step([sideSpecial, NO_INPUT]);
    until(game, () => o.percent > 0, 110);
    return o.percent;
  };
  const near = damageFrom(-170);
  const far = damageFrom(250);
  assert.ok(near >= 6 && near < 9, `${near}`);
  assert.ok(far > near + 3 && far <= 14.01, `${far}`);
});

test('a shield throws him off the horse', () => {
  const { game, n, o } = setup({ gap: 160 });
  const up = input({ shield: true });
  run(game, 5, NO_INPUT, up);
  run(game, 1, sideSpecial, up);
  const seen = until(game, () => n.state === 'hitstun', 100, NO_INPUT, up);
  assert.ok(seen.some((e) => e.type === 'bucked' && e.id === n.id));
  assert.equal(o.percent, 0);
});

test('the barrel fires him the way he points: up, up and across, or low across', () => {
  const launch = (held) => {
    const { game, n } = setup();
    game.step([upSpecial, NO_INPUT]);
    until(game, () => game.events.some((e) => e.type === 'cannonball'), 40, held);
    return [n.vx, n.vy];
  };
  const [ux, uy] = launch(NO_INPUT);
  const [hx, hy] = launch(input({ dirX: 1, dirY: -1, right: true, up: true }));
  const [lx, ly] = launch(input({ dirX: -1, left: true }));
  assert.ok(Math.abs(ux) < 0.5 && uy < -10);
  assert.ok(hx > 3 && hy < -8);
  assert.ok(lx < -7 && ly < -5 && ly > hy);
});

test('the portrait: a blow while he poses is answered; he takes nothing', () => {
  const { game, n, o } = setup({ gap: 45 });
  game.step([downSpecial, NO_INPUT]);
  run(game, 5);
  run(game, 1, NO_INPUT, attack);
  const seen = until(game, () => o.percent > 0, 60);
  assert.ok(seen.some((e) => e.type === 'counter' && e.id === n.id && e.by === o.id));
  assert.ok(seen.some((e) => e.type === 'countered'));
  assert.equal(n.percent, 0);
  assert.equal(n.moveId, 'riposte');
  assert.ok(COMBAT.counterFreeze > 0);
});

test('the portrait answers a harder blow harder, up to its limit', () => {
  const mulAfter = (damage) => {
    const { game, n, o } = setup();
    game.step([downSpecial, NO_INPUT]);
    run(game, 6);
    n.answerHit(damage, o);
    return n.chargeMul;
  };
  assert.equal(mulAfter(1), 1);
  assert.ok(mulAfter(14) > 1);
  assert.equal(mulAfter(1000), N.moves.dspecial.counter.maxMul);
});

test('a grab beats the portrait', () => {
  const { game, n, o } = setup({ gap: 40 });
  game.step([downSpecial, NO_INPUT]);
  run(game, 4);
  run(game, 1, NO_INPUT, input({ shield: true, shieldPressed: true, attack: true, attackPressed: true }));
  until(game, () => n.state === 'grabbed', 25);
  assert.equal(o.holding, n.id);
});

test('a CPU plays him with his hat, cannon, horse and portrait, and rollback repeats it exactly', () => {
  const lineup = ['napoleon', 'slugger', 'professor', 'napoleon'].map((character) => ({ kind: 'cpu', character }));
  const game = new Game({ lineup, stocks: 3, cpuSeed: 11 });
  const used = new Set();
  const events = new Set();
  let snap = null;
  let marks = null;
  for (let i = 0; i < 5400 && game.phase !== 'over'; i++) {
    game.step([]);
    for (const e of game.events) {
      events.add(e.type);
      if (e.type === 'attack' && game.fighters.find((f) => f.id === e.id)?.p.name === 'Napoleon') used.add(e.move);
    }
    // Rewind once with a hat and a cannon both out, and play the same 240 steps again.
    if (!snap && game.gadgets.length >= 2) {
      snap = game.snapshot();
      const play = () => {
        const sums = [];
        for (let k = 0; k < 240; k++) {
          game.step([]);
          sums.push(checksum(game.snapshot()));
        }
        return sums;
      };
      marks = play();
      game.restore(snap);
      assert.deepEqual(play(), marks);
    }
  }
  assert.ok(snap, 'two gadgets were out at once');
  for (const move of ['nspecial', 'uspecial', 'side', 'fair']) assert.ok(used.has(move), `used ${move}`);
  for (const type of ['hatoff', 'haton', 'cannonfire']) assert.ok(events.has(type), type);
});

test('a CPU rides the horse and answers blows with the portrait', () => {
  const used = new Set();
  for (let seed = 1; seed <= 20 && used.size < 2; seed++) {
    const game = new Game({ players: 0, characters: ['napoleon', 'brawler'], cpuSeed: seed });
    for (let i = 0; i < 3600 && game.phase !== 'over' && used.size < 2; i++) {
      game.step([]);
      for (const e of game.events) if (e.type === 'attack' && ['sspecial', 'dspecial'].includes(e.move) && e.id === game.fighters[0].id) used.add(e.move);
    }
  }
  assert.deepEqual([...used].sort(), ['dspecial', 'sspecial']);
});

// ---- the 3D model (js/napoleonprops.js, napoleonmoves.js) ------------------------------------------

/** Napoleon standing on the stage with his model, posed after `n` steps. */
function modelled() {
  const b = readFileSync(new URL('../assets/napoleon.glb', import.meta.url));
  const glb = readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const f = new Game({ characters: ['napoleon', 'brawler'] }).fighters[0];
  const L = layoutOf(f);
  const m = new FighterModel(THREE, MODELS_3D.napoleon, glb, { height: L.height });
  const pose = (n = 1) => {
    for (let t = 0; t < n; t++) m.step(f, L, t, {});
    m.pose(f, L, 1);
    m.object.updateMatrixWorld(true);
  };
  const at = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).divideScalar(m.unit);
  return { f, m, pose, at, glb };
}

test('3D: a key pose for every attack', () => {
  const { moves } = new Game({ characters: ['napoleon', 'brawler'] }).fighters[0];
  for (const [id, m] of Object.entries(moves)) if (m.hitboxes?.length || m.release) assert.ok(NAPOLEON_MOVES.tracks[id], `no key pose for ${id}`);
});

test('3D: his hand is in his waistcoat until his hat comes off, and then he shows the other face', () => {
  const { f, m, pose, at, glb } = modelled();
  const { calm, angry } = glb.json.extras.faces;
  const range = () => [m.mesh.geometry.drawRange.start, m.mesh.geometry.drawRange.count];
  pose(60);
  const near = () => at(m.bones.handR).distanceTo(at(m.bones.chest));
  const tucked = near();
  assert.ok(m.extra.hat.visible);
  assert.deepEqual(range(), calm);
  assert.ok(m.extra.puffs.every((p) => !p.visible));
  f.hatOff = 1;
  pose(60);
  assert.ok(!m.extra.hat.visible, 'it is on the floor');
  assert.deepEqual(range(), angry);
  assert.ok(near() > tucked + 0.05, 'and his fists are out');
  assert.equal(calm[0], 0);
  assert.equal(angry[0] + angry[1], glb.json.accessors[glb.json.meshes[0].primitives[0].indices].count, 'the two share everything between');
});

test('3D: the sabre is in his fist and out in front when the lunge lands', () => {
  const { f, m, pose, at } = modelled();
  Object.assign(f, { moveId: 'side', state: 'attack' });
  for (f.stateFrame = 0; f.stateFrame < 12; f.stateFrame++) pose();
  const { sabre } = m.extra.held;
  assert.ok(sabre.visible && !m.extra.held.glove.visible);
  assert.ok(at(sabre).distanceTo(at(m.bones.handR)) < 0.2, 'held');
  const tip = at(m.extra.tip).multiplyScalar(m.unit);
  const box = f.moves.side.hitboxes[0];
  assert.ok(Math.abs(tip.x - (box.x + box.w / 2)) < 12, `reaches as far as it hits (${tip.x} for ${box.x + box.w / 2})`);
});

test('3D: both arms show: the far one is not left behind his body', () => {
  const { f, m, pose, at } = modelled();
  const ahead = (bone) => at(m.bones[bone]).x - at(m.bones.chest).x;
  pose(60);
  assert.ok(ahead('foreArmL') > 0.3, `standing, that elbow is out past his chest (${ahead('foreArmL')})`);
  assert.ok(ahead('foreArmR') < 0.1, 'and the near one is not over there with it');
  Object.assign(f, { state: 'air', groundId: null });
  pose(40);
  assert.ok(ahead('handL') > 0.3, `in the air, that hand is out in front (${ahead('handL')})`);
});
