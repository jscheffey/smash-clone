// How a duck looks and sounds on the 3D stages (the rules are in duck.test.js): on the real models, as low as the
// hurtbox says, there and back as fast as a thumb can tap it, feet where they were; and what is heard of it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { CHARACTERS } from '../js/config.js';
import { Fighters } from '../js/demolition/fighters.js';
import { QUIET, siteGame } from '../js/demolition/match.js';
import { scuffOf } from '../js/demolition/scuffs.js';
import { FighterSound } from '../js/fightersound.js';
import { NO_INPUT } from '../js/input.js';
import { readGlb } from '../js/model3d.js';
import { MODELS_3D } from '../js/models3d.js';
import * as THREE from '../js/vendor/three.module.js';
import { Ear } from '../tools/listen.js';

const FIVE = Object.keys(MODELS_3D);
const CLIPS = { brawler: 'chud-clips.json', slugger: 'slugger-clips.json' };
const read = (name) => readFileSync(new URL(`../assets/${name}`, import.meta.url));
const models = Object.fromEntries(FIVE.map((key) => {
  const b = read(MODELS_3D[key].url.pathname.split('/').pop());
  return [key, { spec: MODELS_3D[key], glb: readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), clips: CLIPS[key] ? JSON.parse(read(CLIPS[key])) : null }];
}));
const DOWN = { ...NO_INPUT, down: true, dirY: 1 };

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

/** `key` standing on the open deck on his model. `play(held, steps)`; `top()`: how high his skin goes; `at(bone)`. */
function onDeck(key, { facing = 1 } = {}) {
  const game = siteGame({ pace: 'slower', seed: 5, times: QUIET, countdownFrames: 0, squeezeStart: null, lineup: [key, 'brawler'].map((character) => ({ kind: 'player', character })) });
  const [f, other] = game.fighters;
  f.placeOnGround(-60, game.stage.byId.deck0);
  other.placeOnGround(-60 + 200 * facing, game.stage.byId.deck0);
  f.facing = facing;
  const scene = new THREE.Scene();
  const fighters = withCanvas(() => new Fighters(THREE, models, scene));
  const view = () => fighters.of(f, game);
  let was = false;
  const play = (held, n = 1, each = null) => {
    for (let i = 0; i < n; i++) {
      game.step([held ? { ...DOWN, downPressed: !was } : NO_INPUT, NO_INPUT]);
      was = held;
      fighters.step(game, game.events);
      for (const g of game.fighters) fighters.of(g, game).draw(g, game, 1, 0.5, { under: () => ({ x: 0, y: 0 }) });
      view().root.updateMatrixWorld(true);
      each?.();
    }
  };
  const p = new THREE.Vector3();
  const skin = () => {
    const { mesh } = view().model;
    const { position } = mesh.geometry.attributes;
    let [top, low] = [-Infinity, Infinity];
    for (let i = 0; i < position.count; i += 5) {
      const { y } = mesh.localToWorld(mesh.getVertexPosition(i, p));
      top = Math.max(top, y + f.y);
      low = Math.min(low, y + f.y);
    }
    return { top, low };
  };
  const at = (bone) => view().model.bones[bone].getWorldPosition(new THREE.Vector3());
  play(false, 60);
  return { game, f, view, play, skin, at };
}

for (const key of FIVE) {
  const { name } = MODELS_3D[key];

  test(`${name}: ducked, he is as low as what can hit him, on the floor and not through it`, () => {
    for (const facing of [1, -1]) {
      const s = onDeck(key, { facing });
      const tall = s.skin().top;
      s.play(true, 40);
      const { top, low } = s.skin();
      const box = -s.f.hurtboxRect().top;
      assert.ok(top < tall * 0.74, `${top} of ${tall}`);
      assert.ok(Math.abs(top - box) < 6, `drawn ${top.toFixed(0)} high, hit ${box.toFixed(0)}`);
      assert.ok(low > -4 && low < 3, `his lowest is ${low}`);
      s.play(false, 30);
      assert.ok(Math.abs(s.skin().top - tall) < 4, 'and as tall as he was');
    }
  });

  test(`${name}: down and up as fast as it can be tapped, his feet where they were`, () => {
    const s = onDeck(key);
    const tall = s.at('head').y;
    const feet = ['footR', 'footL'].map(s.at);
    s.play(true, 40);
    const all = tall - s.at('head').y;
    assert.ok(all > 15, `his head goes ${all} down`);
    s.play(false, 40);
    // Once: four fifths of the way in four steps, and back in as many.
    s.play(true, 4);
    assert.ok(tall - s.at('head').y > all * 0.8, `${tall - s.at('head').y} of ${all} on the way down`);
    s.play(true, 20);
    s.play(false, 4);
    assert.ok(tall - s.at('head').y < all * 0.3, `${tall - s.at('head').y} of ${all} left on the way up`);
    // Seven times a second: each one goes most of the way down and most of the way up again.
    let slid = 0;
    for (let n = 0; n < 8; n++) {
      const check = () => (slid = Math.max(slid, ...['footR', 'footL'].map((b, i) => Math.abs(s.at(b).x - feet[i].x))));
      s.play(true, 4, check);
      const low = tall - s.at('head').y;
      s.play(false, 4, check);
      const high = tall - s.at('head').y;
      assert.ok(low - high > all * 0.5, `tap ${n}: between ${low} and ${high} of ${all}`);
    }
    assert.ok(slid < 7, `and his feet shuffle ${slid}`); // (Chud's captured guard does as much by itself)
  });
}

test('the Slugger keeps his bat up for a tap, and trails it on the floor if he stays down', () => {
  const s = onDeck('slugger');
  const bat = () => s.view().model.extra.tip.getWorldPosition(new THREE.Vector3()).y + s.f.y;
  s.play(true, 6);
  assert.ok(bat() > s.skin().top, 'over his shoulder');
  s.play(true, 30);
  assert.ok(bat() < 12 && bat() > -3, `the end of it is ${bat()} off the floor`);
});

test('Napoleon holds on to his hat; the Professor covers his hair', () => {
  const one = onDeck('napoleon');
  one.play(true, 30);
  assert.ok(one.at('handL').y > one.at('head').y, 'a hand up there');
  const both = onDeck('professor');
  both.play(true, 30);
  for (const hand of ['handR', 'handL']) assert.ok(both.at(hand).y > both.at('head').y + 4, hand);
});

test('a winner who ducks over whoever lost is not made to dance in between', () => {
  const s = onDeck('brawler');
  Object.assign(s.game, { phase: 'over', winner: s.f.id, overFrame: s.game.frame });
  s.play(false, 30);
  assert.ok(s.view().cheer > 0, 'dancing');
  for (let n = 0; n < 10; n++) {
    s.play(true, 5);
    s.play(false, 8, () => assert.equal(s.view().cheer, null, 'not now'));
  }
  s.play(false, 60);
  assert.ok(s.view().cheer > 0, 'dancing again');
});

test('ducking out of a run digs its feet in', () => {
  const f = { p: CHARACTERS.brawler, state: 'duck', grounded: true, vx: 6, facing: 1 };
  const was = { state: 'run', grounded: true, vx: CHARACTERS.brawler.runSpeed, facing: 1 };
  assert.equal(scuffOf(was, f).kind, 'stop');
  assert.equal(scuffOf({ ...was, state: 'duck' }, f), null, 'once');
});

test('each one is heard in his shoes, and over and over he has something to say about it', () => {
  for (const key of FIVE) {
    const ear = new Ear();
    const fighters = new FighterSound(ear, () => 0);
    const game = siteGame({ pace: 'slower', seed: 5, times: QUIET, countdownFrames: 0, squeezeStart: null, lineup: [key, 'brawler'].map((character) => ({ kind: 'player', character })) });
    game.fighters[0].placeOnGround(-60, game.stage.byId.deck0);
    const { voice } = CHARACTERS[key];
    const count = (kind) => ear.heard.filter((h) => h.file === voice && h.kind === kind).length;
    const play = (held, n) => {
      for (let i = 0; i < n; i++) {
        game.step([held ? DOWN : NO_INPUT, NO_INPUT]);
        ear.ctx.currentTime += 1 / 60;
        fighters.step(game);
      }
    };
    play(false, 30);
    ear.heard.length = 0;
    play(true, 90);
    assert.equal(count('step'), 1, `${voice}: once, however long he stays down`);
    play(false, 60);
    for (let n = 0; n < 3; n++) {
      play(true, 5);
      play(false, 5);
    }
    assert.equal(count('step'), 4);
    assert.equal(count('cry-taunt'), 0, 'nothing to say about a few');
    for (let n = 0; n < 12; n++) {
      play(true, 5);
      play(false, 5);
    }
    assert.equal(count('cry-taunt'), 1, 'one taunt, not one for each');
  }
});
