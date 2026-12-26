// How fighters on the Demolition Site take a hit (reeling.js), on the real models: the body gives
// where it is struck, stays with the fighter, and is back on its feet soon after they are in control.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NO_INPUT } from '../js/input.js';
import { layoutOf } from '../js/figure.js';
import { FighterModel, readGlb } from '../js/model3d.js';
import { MODELS_3D } from '../js/models3d.js';
import * as THREE from '../js/vendor/three.module.js';
import { siteGame } from '../js/demolition/match.js';
import { Fighters } from '../js/demolition/fighters.js';
import { composed, daze, REEL, Reeling, riseRate, rousing } from '../js/demolition/reeling.js';

const glb = (key) => {
  const b = readFileSync(new URL(`../assets/${MODELS_3D[key].url.pathname.split('/').pop()}`, import.meta.url));
  return readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};

/** Somebody standing on the open deck, drawn and stepped as fighters.js does it. */
function standing(key) {
  const game = siteGame({ pace: 'slower', seed: 1, countdownFrames: 0, lineup: [{ kind: 'player', character: key }, { kind: 'dummy', character: 'brawler' }] });
  const [f, other] = game.fighters;
  f.placeOnGround(-150, game.stage.byId.deck0);
  other.placeOnGround(300, game.stage.byId.deck0);
  const L = layoutOf(f);
  const root = new THREE.Group();
  const side = new THREE.Group();
  root.add(side);
  const model = new FighterModel(THREE, MODELS_3D[key], glb(key), { height: L.height });
  side.add(model.object);
  const reeling = new Reeling(THREE, model, key, root, side);
  const step = (events = null) => {
    if (!events) {
      game.step([NO_INPUT]);
      events = game.events;
    }
    model.step(composed(f), L, game.frame, {});
    reeling.step(f, game, events.filter((e) => e.id === f.id), (f.limp ?? 0) > 0);
    root.position.set(f.x, -f.y, 0);
    side.scale.x = f.facing;
    model.pose(f, L, 1);
    reeling.drawBody();
    root.updateWorldMatrix(true, true);
  };
  for (let i = 0; i < 20; i++) step();
  /** Struck at `height` (0 the feet, 1 the crown) and launched at (vx, vy). */
  const strike = (height, vx, vy, { stun = 26, limp = 0, freeze = 8 } = {}) => {
    f.applyHit({ vx, vy, hitstun: stun, facing: f.facing });
    f.hitpause = freeze;
    if (limp) [f.limp, f.limpDown] = [limp, false];
    const strength = Math.sqrt(vx * vx + vy * vy);
    step([{ type: 'hit', id: f.id, x: f.x, y: f.y - L.height * height, strength, dir: Math.sign(vx) }]);
  };
  const at = (bone) => model.bones[bone].getWorldPosition(new THREE.Vector3());
  return { game, f, L, model, reeling, step, strike, at };
}

for (const key of Object.keys(MODELS_3D)) {
  test(`${MODELS_3D[key].name}: the body gives where it is struck while the hit freezes`, () => {
    const moved = (height) => {
      const s = standing(key);
      const [head, foot] = [s.at('head'), s.at('footR')];
      s.strike(height, 6, -3);
      for (let i = 0; i < 6; i++) s.step();
      assert.ok(s.f.hitpause > 0, 'still frozen');
      return { head: s.at('head').x - head.x, foot: s.at('footR').x - foot.x };
    };
    const high = moved(0.85);
    assert.ok(high.head > 6, `struck in the face, it goes back (${high.head})`);
    assert.ok(high.head > high.foot * 2, 'further than the feet');
    const low = moved(0.1);
    assert.ok(low.foot > low.head * 0.6 && low.head < high.head * 0.7, `struck at the ankles, the head stays (${low.foot}, ${low.head})`);
  });

  test(`${MODELS_3D[key].name}: struck in the middle of a blow of their own, no other pose shows for a moment`, () => {
    for (const turned of [false, true]) {
      const s = standing(key);
      s.f.startMove('side');
      while (s.f.stateFrame < s.f.move.startup + 1) s.step();
      const joints = ['head', 'handR', 'handL', 'footR', 'footL'];
      const look = () => joints.map(s.at);
      let last = look();
      s.f.facing *= turned ? -1 : 1;
      s.strike(0.7, 6, -3);
      let most = 0;
      for (let i = 0; i < 6; i++) {
        const now = look();
        // (Turned by it, the mirrored model's left hand is where the right one was.)
        for (const [j, p] of now.entries()) most = Math.max(most, Math.min(p.distanceTo(last[j]), turned && i === 0 && j ? p.distanceTo(last[j % 2 ? j + 1 : j - 1]) : Infinity));
        last = now;
        s.step();
      }
      assert.ok(most < s.L.height * 0.14, `${turned ? 'turned' : 'as they were'}: ${most / s.L.height} of a height in a step`);
    }
  });

  test(`${MODELS_3D[key].name}: sent flying or knocked cold, the body stays with them and gets back up once`, () => {
    for (const [vx, vy, limp] of [[7, -8, 0], [-5, -9, 50], [10, 0, 0], [2, -1, 0]]) {
      const s = standing(key);
      s.strike(0.6, vx, vy, { stun: 30, limp });
      let free = null;
      let last = -1;
      for (let i = 0; i < 260; i++) {
        s.step();
        const { reeling, f } = s;
        if (reeling.body.active) {
          const { hips } = reeling.body.p;
          assert.ok(Math.abs(hips.x - f.x) < 40 && Math.abs(hips.y + f.y - 30) < 45, `hips at ${hips.x - f.x}, ${hips.y + f.y}`);
          for (const p of Object.values(reeling.body.p)) assert.ok(Number.isFinite(p.x + p.y + p.z));
          assert.ok(reeling.wake >= last, 'once it is coming round it does not start again');
          last = reeling.wake;
        }
        if (f.state !== 'hitstun') free ??= i;
        if (free !== null && i > free + 45) assert.ok(!reeling.body.active, `up by ${i - free} steps after`);
      }
      assert.ok(free !== null);
      assert.ok(s.at('head').y + s.f.y > s.L.height * 0.5, 'on its feet at the end');
    }
  });
}

test('a tap rocks them, a launch makes a rag of them', () => {
  assert.equal(daze(2), 0);
  assert.equal(daze(REEL.floppy), 1);
  assert.ok(daze(5) > 0 && daze(5) < 1);
});

test('they come round just before they are back in control, and faster with something to do', () => {
  const f = { state: 'hitstun', hitstunFrames: 40, stateFrame: 20, hitpause: 0, splat: 0, limp: 0, grounded: true, vx: 0 };
  assert.equal(rousing(f), false);
  assert.equal(rousing({ ...f, stateFrame: 35 }), true);
  assert.equal(rousing({ ...f, stateFrame: 35, limp: 60 }), false, 'out cold');
  assert.equal(rousing({ ...f, state: 'idle' }), true);
  assert.ok(riseRate({ ...f, state: 'attack', move: {} }, true) > riseRate(f, true));
  assert.equal(composed({ state: 'run' }).state, 'run');
  assert.equal(composed(f).state, 'idle');
});

test('a jump on the way out of it turns them round once, not twice', () => {
  const f = { state: 'air', doubleJumpTimer: 12 };
  assert.equal(composed(f).doubleJumpTimer, 12);
  assert.equal(composed(f, true).doubleJumpTimer, 0);
  assert.equal(composed(f, true).state, 'air');
});

test('knocked cold on the brink they lie over it, and do not slip off without the fighter', () => {
  const s = standing('brawler');
  const { stage } = s.game;
  const deck = stage.byId.deck0;
  stage.solids = stage.solids.filter((x) => !x.id.startsWith('wall'));
  s.strike(0.6, -6, -1, { stun: 90, limp: 80 });
  for (let i = 0; i < 80; i++) {
    // Slid to the edge, where the simulation stops them; the body slides a little further.
    if (s.f.hitpause === 0) s.f.placeOnGround(Math.max(deck.left + 1, s.f.x - 11), deck);
    Object.assign(s.f, { state: 'hitstun', hitstunFrames: 200, limp: 60, hitpause: Math.max(0, s.f.hitpause - 1) });
    s.step([]);
    const { body } = s.reeling;
    if (i === 45) {
      const over = deck.left - 14 - body.p.hips.x;
      for (const at of [body.p, body.prev]) for (const p of Object.values(at)) p.x += over;
    }
    if (i > 45) assert.ok(body.active && body.p.hips.y + s.f.y > 0, `hips ${body.p.hips.y + s.f.y} at ${i}`);
  }
});

for (const key of Object.keys(MODELS_3D)) {
  test(`${MODELS_3D[key].name}: shudders, as drawn, all through the freeze of a heavy blow`, () => {
    const game = siteGame({ pace: 'slower', seed: 1, countdownFrames: 0, lineup: [{ kind: 'player', character: key }, { kind: 'dummy', character: key }] });
    const f = game.fighters[0];
    f.placeOnGround(-150, game.stage.byId.deck0);
    game.fighters[1].placeOnGround(300, game.stage.byId.deck0);
    const spec = MODELS_3D[key];
    const fighters = new Fighters(THREE, { [key]: { spec, glb: glb(key) } }, new THREE.Scene());
    const hang = { under: () => ({ x: 0, y: 0 }) };
    const view = fighters.of(f, game);
    const draw = (events = []) => {
      fighters.step(game, events);
      view.draw(f, game, 1, game.frame, hang);
      view.root.updateWorldMatrix(true, true);
      return view.model.bones.hips.getWorldPosition(new THREE.Vector3()).x;
    };
    for (let i = 0; i < 20; i++) {
      game.step([NO_INPUT]);
      draw();
    }
    f.applyHit({ vx: 20, vy: -6, hitstun: 60, facing: -1 });
    f.freeze(16);
    const xs = [draw([{ type: 'hit', id: f.id, x: f.x, y: f.y - 45, strength: 21, damage: 16, dir: 1, angle: 20 }])];
    for (let i = 0; i < 13; i++) {
      game.step([NO_INPUT]);
      xs.push(draw());
    }
    assert.ok(f.hitpause > 0);
    // Every step it is on the other side of where it was, the floppy body too, and less as it goes on.
    const swing = xs.slice(2).map((x, i) => x - (xs[i] + xs[i + 1]) / 2);
    for (let i = 5; i < 9; i++) assert.ok(swing[i] * swing[i + 1] < 0 && Math.abs(swing[i]) > 1.5, `${xs.map((x) => x.toFixed(1))}`);
  });
}

for (const key of Object.keys(MODELS_3D)) {
  test(`${MODELS_3D[key].name}: the body leaves with its fighter the moment a blow lets go, and stops with them when hit on the way`, () => {
    const s = standing(key);
    const { f } = s;
    s.strike(0.6, 18, -14, { stun: 70 });
    f.snap = 4;
    while (f.hitpause > 0) s.step();
    // As far as the fighter goes, step by step, the doubled ones too.
    for (let i = 0; i < 8; i++) {
      const was = s.at('hips');
      s.step();
      const now = s.at('hips');
      const went = Math.hypot(now.x - was.x, now.y - was.y) / Math.hypot(f.x - f.prevX, f.y - f.prevY);
      assert.ok(went > 0.7 && went < 1.4, `step ${i}: ${went.toFixed(2)} of the way`);
    }
    // Another blow: it has them where that step took them, not where they were before it.
    const [was, x, y] = [s.at('hips'), f.x, f.y];
    s.game.step([NO_INPUT]);
    s.strike(0.6, -8, -8);
    const now = s.at('hips');
    const off = Math.hypot(now.x - was.x - (f.x - x), now.y - was.y - (y - f.y));
    assert.ok(Math.hypot(f.x - x, f.y - y) > 14 && off < 7, `${off.toFixed(1)} behind`);
  });
}
