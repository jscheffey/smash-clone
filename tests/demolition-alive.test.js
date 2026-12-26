// What fighters on the breakable stages notice (alive.js), and how it shows on the real models: they
// look at it, duck with their feet where they were, and nothing jumps or reaches the simulation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NO_INPUT } from '../js/input.js';
import { layoutOf } from '../js/figure.js';
import { FighterModel, readGlb } from '../js/model3d.js';
import { MODELS_3D } from '../js/models3d.js';
import * as THREE from '../js/vendor/three.module.js';
import { siteGame } from '../js/demolition/match.js';
import { ALIVE, Alive, eyeing, fearOf, landingIn, siteAlarms, teetering, thudOf, weariness } from '../js/demolition/alive.js';

const glb = (key) => {
  const b = readFileSync(new URL(`../assets/${MODELS_3D[key].url.pathname.split('/').pop()}`, import.meta.url));
  return readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};

const match = (a = 'brawler') => siteGame({ pace: 'slower', seed: 1, countdownFrames: 0, lineup: [{ kind: 'player', character: a }, { kind: 'dummy', character: 'brawler' }] });

/** Somebody standing on the open deck, facing right, the other fighter `apart` to their right. */
function standing(key, apart = 300) {
  const game = match(key);
  const [f, other] = game.fighters;
  f.placeOnGround(-150, game.stage.byId.deck0);
  other.placeOnGround(-150 + apart, game.stage.byId.deck0);
  f.facing = 1;
  const L = layoutOf(f);
  const root = new THREE.Group();
  const model = new FighterModel(THREE, MODELS_3D[key], glb(key), { height: L.height });
  root.add(model.object);
  const alive = new Alive(THREE, model, key);
  const step = ({ events = [], alarms = [], move = true, input = NO_INPUT } = {}) => {
    if (move) game.step([input]);
    model.step(f, L, game.frame, {});
    alive.step(f, game, events, alarms);
    model.pose(f, L, 1);
    root.updateWorldMatrix(true, true);
  };
  for (let i = 0; i < 40; i++) step();
  const at = (bone) => model.bones[bone].getWorldPosition(new THREE.Vector3());
  const looks = (bone) => new THREE.Vector3(0, 0, 1).applyQuaternion(model.bones[bone].getWorldQuaternion(new THREE.Quaternion()));
  return { game, f, other, L, model, alive, step, at, looks };
}

test('something about to go by frightens them; something slow, far off or gone past does not', () => {
  const ball = { x: 300, y: -60, vx: -12, vy: 0, r: 52 };
  assert.ok(fearOf(ball, 0, -45) > 0.9, 'coming straight at them');
  assert.equal(fearOf({ ...ball, vx: 12 }, 0, -45), 0, 'going away');
  assert.equal(fearOf({ ...ball, vx: -1 }, 0, -45), 0, 'barely moving');
  assert.equal(fearOf({ ...ball, y: -420 }, 0, -45), 0, 'passing well over them');
  assert.ok(fearOf({ ...ball, y: -160 }, 0, -45) > 0.4, 'passing just over them');
  assert.equal(fearOf({ ...ball, x: 900 }, 0, -45), 0, 'not for a while yet');
});

test('nobody ducks from what they threw themselves', () => {
  const { game, f, other } = standing('brawler');
  const drum = { id: 'barrel0', x: f.x + 120, y: f.y - 40, vx: -10, vy: 0, r: 20 };
  assert.equal(eyeing(f, game, [{ ...drum, by: other.id }]).id, 'barrel0');
  assert.equal(eyeing(f, game, [{ ...drum, by: f.id }]).id, other.id);
});

test('the site gives them the ball, a falling load and what has been thrown to watch', () => {
  const { game } = standing('brawler');
  const st = game.site;
  assert.deepEqual(siteAlarms(st).map((a) => a.id), ['ball']);
  st.load.state = 'falling';
  Object.assign(st.barrels[0], { state: 'thrown', owner: 'p2', vx: 9 });
  assert.deepEqual(siteAlarms(st).map((a) => a.id), ['ball', 'load', st.barrels[0].key]);
  assert.equal(siteAlarms(st)[2].by, 'p2');
});

test('they lose their balance at an open end of the floor, not where it carries on', () => {
  const { game, f } = standing('brawler');
  const deck = game.stage.byId.deck0;
  const stand = (x) => {
    f.placeOnGround(x, game.stage.byId.deck0);
    f.setState('idle');
    f.vx = 0;
    return teetering(f, game.stage);
  };
  assert.equal(stand(0).side, 0, 'in the middle');
  game.site.wallR.fill(0);
  game.stage.sync(game.site);
  const { side, k } = stand(deck.right - 4);
  assert.equal(side, 1);
  assert.ok(k > 0.8);
  assert.equal(stand(deck.right - ALIVE.edge - 2).side, 0, 'a step back from it');
  const next = { left: deck.right, right: deck.right + 80, top: deck.top + 4, bottom: deck.top + 40 };
  stand(deck.right - 4);
  assert.equal(teetering(f, { ...game.stage, platforms: [next] }).side, 0, 'nor where something carries on from it');
});

test('thuds, damage and the way down', () => {
  assert.equal(thudOf({ type: 'boom' }), 1);
  assert.equal(thudOf({ type: 'jump' }), 0);
  assert.equal(thudOf({ type: 'ballhit', what: 'fighter', strength: 15 }), 0);
  assert.equal(weariness(0), 0);
  assert.equal(weariness(200), 1);
  const { game, f } = standing('brawler');
  f.y = -100;
  f.vy = 10;
  assert.equal(landingIn(f, game.stage), 10);
  f.vy = -3;
  assert.equal(landingIn(f, game.stage), Infinity);
});

for (const key of Object.keys(MODELS_3D)) {
  const { name } = MODELS_3D[key];

  test(`${name}: ducks under something going over, feet where they were, and gets up again`, () => {
    const s = standing(key);
    const before = { head: s.at('head').y, foot: s.at('footR'), other: s.at('footL') };
    const over = { id: 'ball', x: s.f.x + 260, y: s.f.y - 130, vx: -9, vy: 0, r: 52 };
    let last = null;
    let jump = 0;
    let low = Infinity;
    for (let i = 0; i < 110; i++) {
      over.x += over.vx;
      s.step({ alarms: [{ ...over }] });
      low = Math.min(low, s.at('head').y);
      const now = ['head', 'handR', 'handL', 'footR', 'footL'].map(s.at);
      if (last) jump = Math.max(jump, ...now.map((p, j) => p.distanceTo(last[j])));
      last = now;
      if (i === 24) assert.ok(s.at('footR').distanceTo(before.foot) < 5 && s.at('footL').distanceTo(before.other) < 5, 'the feet stay put');
    }
    assert.ok(low < before.head - 8, `down out of the way (${before.head - low})`);
    assert.ok(jump < 10, `without a jump in it (${jump} in a step)`);
    assert.ok(Math.abs(s.at('head').y - before.head) < 4, 'and up again after');
  });

  test(`${name}: arms go round at an edge without ever jumping`, () => {
    const s = standing(key);
    s.game.site.wallR.fill(0);
    s.game.stage.sync(s.game.site);
    const deck = s.game.stage.byId.deck0;
    s.f.placeOnGround(deck.right - 3, deck);
    s.other.placeOnGround(deck.left + 80, deck);
    let last = null;
    let [jump, high, low] = [0, -Infinity, Infinity];
    for (let i = 0; i < 160; i++) {
      s.step();
      const now = ['handR', 'handL', 'head'].map(s.at);
      if (last && i > 2) jump = Math.max(jump, ...now.map((p, j) => p.distanceTo(last[j])));
      if (i > 30) [high, low] = [Math.max(high, now[0].y), Math.min(low, now[0].y)];
      last = now;
    }
    assert.ok(s.alive.now.teeter > 0.5 && high - low > 40 * Math.min(1, layoutOf(s.f).height / 78), `they go round (${low} to ${high})`);
    assert.ok(jump < 20, `the most in a step is ${jump}`);
  });

  test(`${name}: turns to look at somebody behind`, () => {
    const s = standing(key, 260);
    const bone = key === 'kettle' ? 'chest' : 'head';
    const ahead = s.looks(bone).x;
    s.other.placeOnGround(s.f.x - 260, s.game.stage.byId.deck0);
    for (let i = 0; i < 50; i++) s.step();
    assert.ok(s.looks(bone).x < ahead - 0.3, `round toward them (${ahead} to ${s.looks(bone).x})`);
    assert.ok(s.looks(bone).z > 0.2, 'his face still to the camera');
  });

  test(`${name}: leans into a start, back against a stop, and across a turn, without a jump`, () => {
    const s = standing(key, 700);
    const top = key === 'kettle' ? 'chest' : 'head';
    const right = { ...NO_INPUT, right: true, dirX: 1 };
    const lean = () => (s.at(top).x - (s.at('footR').x + s.at('footL').x) / 2) / layoutOf(s.f).height;
    let last = null;
    let jump = 0;
    const go = (input, n) => {
      const leans = [];
      for (let i = 0; i < n; i++) {
        s.step({ input });
        leans.push(lean());
        const now = s.at(top);
        if (last) jump = Math.max(jump, now.distanceTo(last));
        last = now;
      }
      return leans;
    };
    // They sway where they stand, Chud most: about two seconds of it, there and back.
    const mean = (xs) => xs.reduce((a, x) => a + x, 0) / xs.length;
    const still = mean(go(NO_INPUT, 110));
    const start = go(right, 24);
    assert.ok(Math.max(...start.slice(0, 5)) > still + 0.05, `into it (${still.toFixed(2)}, then ${start.slice(0, 5).map((v) => v.toFixed(2))})`);
    const pull = [];
    for (let i = 0; i < 6; i++) {
      go(NO_INPUT, 1);
      pull.push(s.alive.now.pull);
    }
    assert.ok(Math.min(...pull) < -0.25, `back against it (${pull.map((v) => v.toFixed(2))})`);
    go(NO_INPUT, 30);
    const after = mean(go(NO_INPUT, 110));
    assert.ok(Math.abs(after - still) < 0.02, `and then stands as before (${still.toFixed(3)}, ${after.toFixed(3)})`);
    assert.ok(jump < 12, `the most in a step is ${jump.toFixed(1)}`);
  });

  test(`${name}: slumps when badly hurt`, () => {
    const s = standing(key);
    const fresh = s.at('head').y;
    s.f.percent = 140;
    for (let i = 0; i < 150; i++) s.step();
    assert.ok(s.at('head').y < fresh - 5 * Math.min(1, layoutOf(s.f).height / 78), `${fresh} to ${s.at('head').y}`);
  });
}

test('it only looks: the match is the same with it as without', () => {
  const s = standing('slugger');
  const before = JSON.stringify(s.game);
  for (let i = 0; i < 20; i++) s.step({ move: false, events: [{ type: 'boom', x: s.f.x + 100, y: s.f.y }], alarms: siteAlarms(s.game.site) });
  assert.equal(JSON.stringify(s.game), before);
});
