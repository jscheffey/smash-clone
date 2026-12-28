// The supers from the outside: the keys, the pad and the touch button that set one off, the star's line on
// the fighter select, what is heard while one is wound up, what a pad does, and what the camera shows
// while Juice Boy is up out of the picture. (The moves themselves: supers.test.js.)
import assert from 'node:assert/strict';
import test from 'node:test';

import { view3d } from '../js/camera3d.js';
import { CHARACTERS, KEY_BINDINGS, KEY_BINDINGS_2P, ROSTER } from '../js/config.js';
import { Framing } from '../js/demolition/framing.js';
import { siteGame } from '../js/demolition/match.js';
import { NAMES, moveList } from '../js/demolition/practice.js';
import { Game } from '../js/game.js';
import { Gamepads, padActions } from '../js/gamepad.js';
import { ACTIONS, InputState, NO_INPUT } from '../js/input.js';
import { ALOFT, frameFighters, fullView } from '../js/render.js';
import { rumbleFor } from '../js/rumble.js';
import { Sound } from '../js/sound.js';
import { beats, heartbeat, SUPER_SOUNDS, SuperSound } from '../js/supersound.js';
import { attachTouchControls } from '../js/touch.js';

const HAVE_ONE = ['brawler', 'kettle', 'slugger', 'napoleon', 'professor'];
const BOTH = { ...NO_INPUT, attack: true, special: true };
const PRESS = { ...BOTH, attackPressed: true, specialPressed: true };

/** Puts `value` in place of the global `name` while `run` runs. */
function withGlobal(globals, run) {
  const kept = Object.keys(globals).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  try {
    return run();
  } finally {
    for (const [k, was] of kept) {
      if (was) Object.defineProperty(globalThis, k, was);
      else delete globalThis[k];
    }
  }
}

// ---- Setting one off ---------------------------------------------------------------------------

test('every key map has a key that is attack and special at once', () => {
  for (const map of [KEY_BINDINGS, ...KEY_BINDINGS_2P]) {
    const both = map.attack.filter((code) => map.special.includes(code));
    assert.ok(both.length >= 1, JSON.stringify(map.attack));
    for (const a of ACTIONS) if (a !== 'attack' && a !== 'special') for (const code of both) assert.ok(!map[a]?.includes(code), `${code} also is ${a}`);
  }
  // Two on one keyboard share none of them.
  const [one, two] = KEY_BINDINGS_2P.map((m) => new Set(Object.values(m).flat()));
  for (const code of one) assert.ok(!two.has(code), code);
});

test('the right stick pressed in is both buttons, and lets go of both', () => {
  const pad = (...pressed) => ({ axes: [0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })) });
  assert.ok(padActions(pad(11)).super && !padActions(pad(10)).super);
  let now = pad(11);
  withGlobal({ navigator: { getGamepads: () => [now] } }, () => {
    const input = new InputState();
    const pads = new Gamepads([input]);
    pads.poll();
    const f = input.sample();
    assert.ok(f.attackPressed && f.specialPressed);
    now = pad(11, 0); // and the attack button as well
    pads.poll();
    assert.ok(!input.sample().attackPressed, 'it was held already');
    now = pad(0);
    pads.poll();
    const g = input.sample();
    assert.ok(g.attack && !g.special, 'that one is still down');
    now = pad();
    pads.poll();
    assert.ok(!input.sample().attack);
  });
});

/** The page's touch layer, as far as touch.js goes into it: a button 40 wide at every (x, 100). */
function touchLayer(actions) {
  const on = {};
  const button = (action, i) => ({
    dataset: { action },
    offsetWidth: 40,
    offsetHeight: 40,
    getBoundingClientRect: () => ({ left: i * 80, top: 80, width: 40, height: 40 }),
    classList: { toggle() {} },
  });
  const buttons = actions.map(button);
  const root = {
    querySelectorAll: (q) => (q === '[data-action]' ? buttons : []),
    addEventListener: (type, fn) => (on[type] = fn),
    hidden: false,
  };
  const touch = (type, ...fingers) => {
    const list = fingers.map((i) => ({ identifier: i, clientX: i * 80 + 20, clientY: 100 }));
    on[type]({ type, changedTouches: type === 'touchend' ? [] : list, touches: list, cancelable: false });
  };
  return { root, touch };
}

test('the star button on a phone is both buttons, together with whatever else is held', () => {
  const quiet = { addEventListener() {}, body: { classList: { toggle() {} } } };
  withGlobal({ window: quiet, document: quiet }, () => {
    const input = new InputState();
    const { root, touch } = touchLayer(['left', 'attack', 'special', 'attack special']);
    attachTouchControls(root, input, { force: true });
    touch('touchstart', 3);
    const f = input.sample();
    assert.ok(f.attackPressed && f.specialPressed);
    touch('touchstart', 0, 3);
    assert.equal(input.sample().dirX, -1);
    touch('touchstart', 1); // the thumb goes over to attack
    const g = input.sample();
    assert.ok(g.attack && !g.special && !g.attackPressed);
    touch('touchend');
    assert.ok(!input.sample().attack);
  });
});

test('whoever has one says so on the fighter select, and it is on the practice list by name', () => {
  for (const key of ROSTER) assert.equal(!!CHARACTERS[key].superBlurb, HAVE_ONE.includes(key), key);
  for (const key of HAVE_ONE) {
    const row = moveList(key).flatMap((g) => g.rows).find((r) => r.id === 'super');
    assert.deepEqual(row.press, ['attack', 'special'], key);
    const name = NAMES[key].super.replace(/ \(.*/, '');
    assert.ok(CHARACTERS[key].superBlurb.startsWith(`${name}.`), `${key}: ${name}`);
  }
});

// ---- Hearing one coming ------------------------------------------------------------------------

/** A Sound that only counts what it is asked for; no recordings have arrived, unless `recorded`. */
function ear(recorded = false) {
  const heard = { made: 0, ducked: 0 };
  const make = () => heard.made++;
  const sample = () => (recorded ? make() || true : null);
  return { heard, ready: true, tone: make, noise: make, blow: make, sample, bank: { has: () => recorded }, once: () => true, music: { duck: () => heard.ducked++ } };
}

/** `key` going for it on the classic stage, with nobody near: { game, f, sound, superSound, step }. */
function going(key) {
  const game = new Game({ characters: [key, 'brawler'], stocks: 2, cpuSeed: 5 });
  while (game.phase === 'countdown') game.step([]);
  const sound = ear();
  const superSound = new SuperSound(sound);
  const step = (input = NO_INPUT) => {
    game.step([input, NO_INPUT]);
    superSound.step(game);
  };
  return { game, f: game.fighters[0], sound, superSound, step };
}

test('every wind-up is heard, the music steps back for it, and it all stops with a blow', () => {
  for (const key of HAVE_ONE) {
    const { game, f, sound, step } = going(key);
    let ticks = 0;
    for (let i = 0; i < (key === 'professor' ? 30 : 22); i++) {
      step(i ? BOTH : PRESS);
      ticks += game.events.filter((e) => e.type === 'boxtick').length;
    }
    assert.equal(f.moveId, 'super', key);
    assert.ok(sound.heard.made > 0 || ticks > 0, `${key} is heard`); // (the Professor's is the ticking: an event)
    assert.ok(sound.heard.ducked > 0, `${key}: the music makes room`);
    f.applyHit({ vx: 4, vy: -4, hitstun: 40, facing: 1 });
    const { made, ducked } = sound.heard;
    for (let i = 0; i < 20; i++) step();
    assert.deepEqual(sound.heard, { made, ducked }, `${key}: nothing more once he is stopped`);
  }
});

test('nothing is heard twice when online play goes over the same steps again', () => {
  const { game, sound, superSound, step } = going('brawler');
  for (let i = 0; i < 12; i++) step(i ? BOTH : PRESS);
  const { made } = sound.heard;
  for (let i = 0; i < 5; i++) superSound.step(game);
  assert.equal(sound.heard.made, made);
});

test('the Slugger\'s heart beats while he waits, quicker and quicker, on the pad as well', () => {
  const at = [...Array(200).keys()].filter(heartbeat);
  const gaps = at.slice(1).map((n, i) => n - at[i]);
  assert.ok(gaps.length > 5 && gaps.every((g, i) => !i || g <= gaps[i - 1]) && gaps.at(-1) < gaps[0]);
  const { game, step } = going('slugger');
  const felt = [];
  for (let i = 0; i < 90; i++) {
    step(i ? NO_INPUT : PRESS);
    felt.push(...beats(game));
  }
  assert.ok(felt.length >= 2);
  assert.ok(rumbleFor(felt, 'player') && !rumbleFor(felt, 'cpu'));
});

test('what goes off is heard however much else happens in that step, and one bang is enough for all of it', () => {
  const own = { ...ear(), once: Sound.prototype.once, played: new Set(), playedThisFrame: 0, lastFrame: -1 };
  const s = Object.create(Sound.prototype, Object.getOwnPropertyDescriptors(own));
  const hit = { type: 'hit', x: 0, y: 0, strength: 20, damage: 30, super: true };
  const made = (events, frame) => {
    const { made: before } = s.heard;
    s.playEvents(events, frame);
    return s.heard.made - before;
  };
  const one = made([hit], 1);
  const blow = made([{ ...hit, super: false }], 2);
  assert.ok(one > blow);
  assert.equal(made([hit, hit, hit], 3), one + 2 * blow, 'three of them at once: one bang');
  const jumps = Array.from({ length: 6 }, () => ({ type: 'jump', id: 'p1' }));
  assert.ok(made([...jumps, { type: 'splashdown', id: 'p1' }], 4) > made(jumps, 5), 'after a pile-up of other things too');
  for (const type of ['blastoff', 'plunge', 'splashdown', 'flop', 'siegewarn', 'boxtick', 'boxblast']) assert.ok(SUPER_SOUNDS[type], type);
});

test('a pad: the box rattles harder as it grows, whoever set something off feels it, and nobody else', () => {
  const tick = (grown) => rumbleFor([{ type: 'boxtick', id: 'p1', grown }], 'p1');
  assert.ok(tick(1).strong > tick(0.2).strong && tick(1).ms > tick(0.2).ms);
  const events = [
    { type: 'boxblast', id: 'proj4', owner: 'p1', grown: 0.5 },
    { type: 'cannonfire', id: 'g1', by: 'p1', siege: true },
    { type: 'blastoff', id: 'p1' },
    { type: 'splashdown', id: 'p1' },
    { type: 'flop', id: 'p1' },
  ];
  for (const e of events) {
    const r = rumbleFor([e], 'p1');
    for (const v of [r.strong, r.weak]) assert.ok(v >= 0 && v <= 1, e.type);
    assert.ok(r.ms <= 350);
    assert.equal(rumbleFor([e], 'p2'), null, e.type);
  }
  assert.equal(rumbleFor([{ type: 'cannonfire', id: 'g1', by: 'p1' }], 'p1'), null, 'his everyday cannon is no matter');
});

// ---- The camera --------------------------------------------------------------------------------

test('while Juice Boy is out of the picture it stays on the floor he is about to land on', () => {
  const lineup = ['kettle', 'brawler', 'slugger'].map((character) => ({ kind: 'human', character }));
  const game = siteGame({ lineup, seed: 3, pace: 'slower' });
  while (game.phase === 'countdown') game.step([]);
  const [f, ...rest] = game.fighters;
  const deck = game.stage.solids.find((s) => s.kind === 'deck');
  f.placeOnGround(-40, deck);
  game.step([PRESS]);
  const framing = new Framing();
  const shot = (g) => framing.step(g, view3d(g.stage, 16 / 9), 16 / 9, [f.id]);
  for (let i = 0; i < 70; i++) {
    game.step([]);
    shot(game);
  }
  assert.equal(f.aloft, 'hover');
  assert.ok(f.y < -700, 'far up');
  const s = shot(game);
  const [top, bottom] = [s.y - (s.w * 9) / 16 / 2, s.y + (s.w * 9) / 16 / 2];
  assert.ok(top < -80 && bottom > 0, `the floor is in it (${top.toFixed(0)} to ${bottom.toFixed(0)})`);
  for (const o of rest) assert.ok(Math.abs(o.x - s.x) < s.w / 2, 'and everybody on it');
  assert.ok(Math.abs(f.x - s.x) < s.w / 2, 'and where he comes down');

  // The Classic game's camera likewise: no higher than if he were jumping.
  const view = fullView(game.stage.camera, 16, 9);
  const up = frameFighters([f, ...rest], view, 16 / 9);
  const jumping = frameFighters([{ x: f.x, y: ALOFT }, ...rest], view, 16 / 9);
  assert.deepEqual(up, jumping);
});
