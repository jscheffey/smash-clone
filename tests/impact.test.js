// A blow as it is shown, heard and felt: the camera's give, the smoke behind a body in flight, dust off
// feet, the sound worked out sample by sample, and the pad in the player's hands.
import assert from 'node:assert/strict';
import test from 'node:test';

import { BURST, GIVE, GLARES, Give, Glares, PRESS, WAKE, Zoom, burstOf, closing, meeting, pressed, wakeOf } from '../js/demolition/blows.js';
import { footing, scuffOf } from '../js/demolition/scuffs.js';
import { Gamepads } from '../js/gamepad.js';
import { blow, heft } from '../js/impact.js';
import { InputState } from '../js/input.js';
import { rumbleFor } from '../js/rumble.js';
import { softly } from '../js/sound.js';

const JAB = { type: 'hit', damage: 3, strength: 4 };
const HIT = { type: 'hit', damage: 9, strength: 12 };
const HEAVY = { type: 'hit', damage: 20, strength: 30 };

test('a blow weighs by what it did and how hard it launches', () => {
  assert.equal(heft(JAB), 0);
  assert.ok(heft(HIT) > 0.2 && heft(HIT) < 0.45, `an ordinary one: ${heft(HIT)}`);
  assert.ok(heft(HEAVY) > 0.85);
  assert.equal(heft({ damage: 60, strength: 90 }), 1);
  assert.equal(heft({}), 0);
});

test('the camera goes along with a blow and is home again in a quarter of a second', () => {
  const give = new Give();
  give.knock(1, 0, 10);
  const xs = Array.from({ length: 24 }, () => (give.step(), give.x));
  assert.ok(Math.max(...xs) > 9.5 && Math.max(...xs) < 10.5, `as far as asked: ${Math.max(...xs)}`);
  assert.ok(xs.indexOf(Math.max(...xs)) < 4, 'at once');
  assert.ok(Math.min(...xs) > -1.5, 'and hardly past where it was');
  assert.ok(xs.slice(15).every((x) => Math.abs(x) < 0.5));
  assert.equal(give.y, 0);
  // Three blows in one step knock it as far as the hardest of them.
  const three = new Give();
  for (const by of [6, 10, 8]) three.knock(1, 0, by);
  assert.ok(Math.abs(Math.max(...Array.from({ length: 24 }, () => (three.step(), three.x))) - Math.max(...xs)) < 0.01);
  give.knock(0, 1, 4);
  give.step();
  assert.deepEqual(give.at(0), [give.wasX, give.wasY]);
  assert.deepEqual(give.at(1), [give.x, give.y]);
  give.reset();
  assert.deepEqual(give.at(1), [0, 0]);
  assert.ok(GIVE.heaviest <= 0.03, 'never enough of the picture to make anyone seasick');
});

test('knockouts one after the other do not strobe', () => {
  const glares = new Glares();
  // A super lands on three people, and they go one by one half a second later.
  const shown = [100, 131, 136, 144].map((clock) => glares.of(0.1, clock));
  assert.equal(shown[0], 0.1);
  assert.ok(shown.every((v, i) => !i || v < shown[i - 1]), `each less than the last: ${shown}`);
  // The picture is lit up 1 + 7 × that (post.js): under a tenth of full brightness, over a bright sky, it doesn't count.
  assert.ok(shown[2] * 7 * 0.35 < 0.1 && shown[3] * 7 * 0.35 < 0.06, `from the third on it is a glimmer: ${shown}`);
  assert.equal(glares.of(0.1, 144 + GLARES.within), 0.1, 'a second later it is as bright as ever');
  // Two in the same moment are one flash; lightning counts for what it is.
  const two = new Glares();
  assert.deepEqual([two.of(0.09, 10), two.of(0.08, 10), two.of(0.08, 12)], [0.09, 0.08, 0.08]);
  assert.ok(Math.abs(new Glares().of(0.1, 10, 2) - 0.036) < 1e-9);
});

test('the camera closes in on a blow quickly, without a jolt, from one blow to the next too', () => {
  const shot = { x: 0, y: -100 };
  const zoom = new Zoom();
  zoom.start(200, 0, 0.1, 40);
  const xs = [];
  const run = (n) => {
    for (let i = 0; i < n; i++) {
      zoom.step(shot);
      xs.push(zoom.now);
      assert.deepEqual(zoom.at(0), zoom.was);
      assert.deepEqual(zoom.at(1), zoom.now);
    }
  };
  run(7);
  assert.ok(xs.at(-1)[2] > 0.075 && xs.at(-1)[2] <= 0.1, `nearly all the way in (${xs.at(-1)})`);
  assert.ok(xs.at(-1)[0] > 24 && xs.at(-1)[0] <= 32 && xs.at(-1)[1] > 12, 'and toward it');
  zoom.start(-200, 0, 0.05, 40);
  assert.equal(zoom.on.x, 200, 'a lighter one waits for it');
  run(4);
  zoom.start(-200, 0, 0.12, 40);
  assert.equal(zoom.on.x, -200);
  run(80);
  for (let i = 1; i < xs.length; i++) assert.ok(Math.abs(xs[i][0] - xs[i - 1][0]) < 20 && Math.abs(xs[i][2] - xs[i - 1][2]) < 0.025, `step ${i}`);
  assert.equal(zoom.on, null);
  assert.ok(xs.at(-1).every((v) => Math.abs(v) < 0.01), 'and out again');
});

const body = (o) => ({ state: 'hitstun', hitpause: 0, frozen: false, prevX: 0, prevY: -50, x: 0, y: -50, p: { ecbHeight: 80, ecbWidth: 40, runSpeed: 8, weight: 100 }, ...o });

/** An upright body 24 across, its middle at `x`, from the floor to 100 up. */
const post = (x) => [{ ax: x, ay: 0, ar: 12, bx: x, by: 100, br: 12, shin: false }];
/** A fist 5 across at the end of an arm that comes from the left. */
const fist = (x, y, more) => [{ x, y, bx: -40, by: 0, r: 5, whole: false, torso: false, ...more }];

test('whoever lands a blow closes the air there is left to whoever it struck, and no more than that', () => {
  const to = closing(fist(50, 60), post(90), PRESS.air);
  assert.ok(Math.abs(to.x - (90 - 50 - 12 - 5 + PRESS.sink)) < 1e-9 && to.y === 0, `straight at them: ${JSON.stringify(to)}`);
  const met = meeting(fist(50 + to.x, 60), post(90));
  assert.ok(Math.abs(met.x - (50 + to.x + 5)) < 1e-9 && met.y === 60, 'and that is where it goes off: on the outside of the fist');
  assert.deepEqual(closing(fist(80, 60), post(90), PRESS.air), { x: 0, y: 0 }, 'touching already');
  assert.deepEqual(closing(fist(-50, 60, { bx: 40 }), post(-90), PRESS.air), { x: -to.x, y: 0 }, 'the other way round');
});

test('it goes no further than it may, and not at all if that is of no use', () => {
  const far = closing(fist(50, 60), post(50 + 17 + PRESS.air.across + 10), PRESS.air);
  assert.equal(far.x, PRESS.air.across, 'most of the way is better than none');
  assert.equal(closing(fist(50, 60), post(50 + 17 + PRESS.air.across + PRESS.left + 9), PRESS.air), null);
  assert.equal(meeting(fist(50, 60), post(50 + 17 + PRESS.near + 1)), null, 'and then it did not touch them');
  assert.equal(closing([], post(90), PRESS.air), null);
  assert.equal(closing(fist(50, 60), [], PRESS.air), null, 'nobody there');
  assert.equal(meeting(fist(50, 60), []), null);
});

test('with their feet on the ground they go along rather than up, and never down into it', () => {
  // Over the head of the body: 112 is as high as it goes.
  const over = closing(fist(88, 135), post(90), PRESS.ground);
  assert.ok(over === null || over.y >= 0);
  const under = closing(fist(60, -30), post(90), PRESS.ground);
  assert.ok(under.y >= 0 && under.y <= PRESS.ground.up, JSON.stringify(under));
  for (const y of [-20, 40, 118]) {
    const to = closing(fist(60, y), post(100), PRESS.ground);
    if (to) assert.ok(Math.abs(to.x) <= PRESS.ground.across && to.y >= -PRESS.ground.down && to.y <= PRESS.ground.up, `${y}: ${JSON.stringify(to)}`);
  }
  assert.ok(closing(fist(60, 60), post(137), PRESS.air) === null && closing(fist(60, 60), post(137), PRESS.air, 2).x > PRESS.air.across, 'a bigger one goes further');
});

test('a bat counts all the way down to the knob; a belt meets nobody by the shin', () => {
  const bat = { x: 120, y: 60, bx: -100, by: 0 };
  assert.equal(closing(fist(0, 0, { ...bat }), post(8), PRESS.air).x < 0, true, 'an arm: only the end of it');
  assert.deepEqual(closing(fist(0, 0, { ...bat, whole: true }), post(8), PRESS.air), { x: 0, y: 0 }, 'the bat: anywhere along it');
  const shin = [{ ...post(90)[0], shin: true }];
  assert.ok(closing(fist(50, 60), shin, PRESS.air));
  assert.equal(closing(fist(50, 60, { torso: true }), shin, PRESS.air), null);
});

test('who has struck somebody stays up against them, and is back where they are soon after', () => {
  assert.deepEqual(pressed({ x: 0, y: 0 }, { x: 18, y: 0 }), { x: 18, y: 0 }, 'there at once');
  assert.deepEqual(pressed({ x: 18, y: 0 }, { x: 24, y: 3 }), { x: 24, y: 3 }, 'and along as they give');
  assert.deepEqual(pressed({ x: 24, y: 3 }, { x: 20, y: 0 }), { x: 24, y: 3 }, 'but not back and forth with them');
  assert.deepEqual(pressed({ x: 0, y: 0 }, null), { x: 0, y: 0 });
  let [at, steps] = [{ x: PRESS.ground.across, y: PRESS.air.up }, 0];
  while (at.x || at.y) {
    const next = pressed(at, null);
    assert.ok(next.x < at.x && at.x - next.x < 8, 'without a jump');
    [at, steps] = [next, steps + 1];
  }
  assert.ok(steps <= 24, `${steps} steps`);
});

test('only somebody sent flying, and fast, trails smoke: thicker the faster, all along the way they went', () => {
  assert.equal(wakeOf(body({ x: WAKE.from - 1 })), null, 'too slow');
  assert.equal(wakeOf(body({ x: 30, hitpause: 4 })), null, 'still frozen');
  assert.equal(wakeOf(body({ x: 30, frozen: true })), null);
  assert.equal(wakeOf(body({ x: 30, state: 'air' })), null, 'in charge of themselves');
  assert.equal(wakeOf(body({ x: 30, out: true })), null);
  const slow = wakeOf(body({ x: 14 }));
  const fast = wakeOf(body({ x: 40, y: -90 }), true);
  assert.ok(slow.k < 0.2 && fast.k === 1);
  assert.ok(fast.puffs.length > slow.puffs.length);
  assert.ok(fast.off && !slow.off, 'only just let go');
  assert.ok(Math.abs(fast.dir - Math.PI / 4) < 1e-9);
  for (const [x, y] of fast.puffs) assert.ok(x >= 0 && x < 40 && y > 50 && y < 90 + 40, `${x} ${y}`);
});

test('feet kick up dust as they dig in, turn and set off; not in a move, nor off the ground', () => {
  const f = (o) => ({ vx: 0, facing: 1, state: 'idle', grounded: true, move: null, hitpause: 0, p: { runSpeed: 8, weight: 100 }, ...o });
  const running = footing(f({ vx: 8, state: 'run' }));
  assert.deepEqual([scuffOf(running, f({ vx: 6 })).kind, scuffOf(running, f({ vx: 6 })).dir], ['stop', 1], 'ahead of them');
  const turn = scuffOf(running, f({ vx: 4, facing: -1, state: 'run' }));
  assert.deepEqual([turn.kind, turn.dir], ['turn', 1]);
  assert.ok(turn.k > scuffOf(running, f({ vx: 6 })).k);
  const start = scuffOf(footing(f({})), f({ vx: 5.6, state: 'run' }));
  assert.deepEqual([start.kind, start.dir], ['start', -1], 'behind them');
  assert.ok(scuffOf(running, f({ vx: 6, p: { runSpeed: 8, weight: 160 } })).k > scuffOf(running, f({ vx: 6 })).k, 'the heavy more');
  assert.equal(scuffOf(footing(f({ vx: 3, state: 'run' })), f({ vx: 1 })), null, 'too slow to matter');
  assert.equal(scuffOf(running, f({ vx: 8, state: 'run' })), null, 'running on');
  assert.equal(scuffOf(running, f({ vx: 6, move: {} })), null);
  assert.equal(scuffOf(running, f({ vx: 6, grounded: false })), null);
  assert.equal(scuffOf(undefined, f({})), null);
});

// ---- Sound -----------------------------------------------------------------------------------------

const RATE = 32000;
const rms = (x, from = 0, to = x.length / RATE) => {
  const s = x.subarray(Math.round(from * RATE), Math.round(to * RATE));
  return Math.sqrt(s.reduce((a, v) => a + v * v, 0) / Math.max(1, s.length));
};
/** How loud `x` is about `f` Hz, over its first `seconds`. */
function about(x, f, seconds = 0.2) {
  const n = Math.min(x.length, Math.round(seconds * RATE));
  let [re, im] = [0, 0];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * f * i) / RATE;
    re += x[i] * Math.cos(a);
    im += x[i] * Math.sin(a);
  }
  return Math.sqrt(re * re + im * im) / n;
}
const low = (x) => [70, 85, 100, 120].reduce((s, f) => s + about(x, f), 0);

test('a blow sounds at once, never clips, dies away, and is never twice the same', () => {
  for (const w of [0, 0.3, 0.6, 1]) {
    const x = blow(w, RATE, 5);
    let most = 0;
    for (const v of x) most = Math.max(most, Math.abs(v));
    assert.ok(Number.isFinite(most) && most > 0.5 && most <= 1 + 1e-9, `${w}: ${most}`);
    assert.ok(x.subarray(0, Math.round(0.003 * RATE)).some((v) => Math.abs(v) > 0.3 * most), `${w}: no wait before the snap`);
    assert.ok(Math.abs(x.at(-1)) < 0.001, `${w}: no click at the end`);
    assert.ok(rms(x, x.length / RATE - 0.03) < 0.02 * rms(x, 0, 0.05), `${w}: gone by the end`);
    assert.deepEqual(blow(w, RATE, 5), x, 'the same seed is the same take');
    assert.notDeepEqual(blow(w, RATE, 6), x);
  }
});

test('the heavier the blow the longer and louder it is, and the more of it is low', () => {
  const [light, middle, heavy] = [0, 0.5, 1].map((w) => blow(w, RATE, 2));
  assert.ok(light.length < middle.length && middle.length < heavy.length);
  assert.ok(rms(light, 0, 0.1) < rms(middle, 0, 0.1) && rms(middle, 0, 0.1) < rms(heavy, 0, 0.1));
  assert.ok(low(heavy) > 2 * low(middle) && low(middle) > 2 * low(light), `${low(light)} ${low(middle)} ${low(heavy)}`);
});

// ---- Rumble ----------------------------------------------------------------------------------------

test('however many blows land at once, the sound never crackles, and one alone is played as it is', () => {
  for (const v of [0, 0.2, 0.6]) assert.equal(softly(v), v);
  let last = 0;
  for (let v = 0; v <= 4; v += 0.01) {
    assert.ok(softly(v) >= last && softly(v) <= 1, `${v} → ${softly(v)}`);
    assert.ok(softly(-v) === -softly(v));
    last = softly(v);
  }
});

test('the pad: harder for a heavier blow, harder taken than given, nothing for other people’s', () => {
  const given = (e) => rumbleFor([{ ...e, by: 'p1', id: 'cpu2' }], 'p1');
  const taken = (e) => rumbleFor([{ ...e, by: 'cpu2', id: 'p1' }], 'p1');
  for (const of of [given, taken]) {
    assert.ok(of(HEAVY).strong > of(JAB).strong && of(HEAVY).ms > of(JAB).ms);
    for (const e of [JAB, HIT, HEAVY]) for (const v of [of(e).strong, of(e).weak]) assert.ok(v >= 0 && v <= 1);
    assert.ok(of({ type: 'hit', damage: 99, strength: 99 }).ms <= 350, 'and over before it is in the way');
  }
  assert.ok(taken(HIT).strong > given(HIT).strong);
  assert.ok(given({ ...HIT, projectile: 3 }).weak < given(HIT).weak, 'less of a knock for a shot');
  assert.equal(rumbleFor([{ ...HEAVY, by: 'cpu2', id: 'cpu3' }], 'p1'), null);
  assert.equal(rumbleFor([{ type: 'jump', id: 'p1' }], 'p1'), null);
  const most = rumbleFor([{ ...JAB, id: 'p1' }, { type: 'ko', id: 'p1' }, { ...HIT, id: 'p1' }], 'p1');
  assert.equal(most.strong, 1, 'the hardest of them all');
});

test('only a pad in use shakes, only for its own player, and a light knock never cuts a hard one short', () => {
  const plays = [];
  const pad = (n, pressed = false) => ({
    axes: [0, 0],
    buttons: [{ pressed, value: 0 }],
    vibrationActuator: { playEffect: (type, o) => (plays.push([n, type, o]), Promise.reject(new Error('no motors'))) },
  });
  const pads = [pad(0), pad(1)];
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true, writable: true });
  try {
    const g = new Gamepads([new InputState(), new InputState()]);
    g.poll();
    g.feel([{ ...HEAVY, by: 'p1', id: 'p2' }], ['p1', 'p2']);
    assert.equal(plays.length, 0, 'lying on the table');
    pads[1] = pad(1, true);
    g.poll();
    g.feel([{ ...HEAVY, by: 'p1', id: 'p2' }], ['p1', 'p2']);
    assert.deepEqual(plays.map(([n, type]) => [n, type]), [[1, 'dual-rumble']]);
    assert.ok(plays[0][2].duration > 200 && plays[0][2].strongMagnitude > 0.8);
    g.feel([{ ...JAB, by: 'p2', id: 'p1' }], ['p1', 'p2']);
    assert.equal(plays.length, 1, 'the hard one runs on');
    g.feel([{ ...HIT, by: null, id: 'cpu3' }], [null, null]);
    assert.equal(plays.length, 1, 'nobody here plays them');
    g.shaking = [];
    pads[1] = { ...pad(1, true), vibrationActuator: undefined };
    g.feel([{ ...HIT, by: 'p2', id: 'p1' }], ['p1', 'p2']);
    assert.equal(plays.length, 1, 'a pad, or a browser, that cannot');
    pads[1] = pad(1, true);
    g.rumbles = false;
    g.feel([{ ...HIT, by: 'p2', id: 'p1' }], ['p1', 'p2']);
    assert.equal(plays.length, 1, 'turned off');
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  }
});

test('a knockout goes off where they left, or at the edge of the picture, and into it', () => {
  const shot = { x: 60, y: -40, w: 800 };
  const [w, h] = [shot.w, shot.w / 1.6];
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  // In the picture: right there, back the way they came.
  const here = burstOf({ x: 100, y: -100, vx: 12, vy: -12 }, shot, 1.6);
  assert.deepEqual([here.x, here.y], [100, 100]);
  near(here.dir, (-3 * Math.PI) / 4);
  // Out past each side of it, however they were moving: at that edge, pointing in.
  for (const [vx, vy] of [[20, 5], [-20, -5], [0, 0], [3, -18]]) {
    const cases = [
      [{ x: 1000, y: 0 }, (b) => (near(b.x, shot.x + w / 2), Math.cos(b.dir) < -0.3)],
      [{ x: -1000, y: 0 }, (b) => (near(b.x, shot.x - w / 2), Math.cos(b.dir) > 0.3)],
      [{ x: 0, y: -900 }, (b) => (near(b.y, -(shot.y - h / 2)), Math.sin(b.dir) < -0.3)],
      [{ x: 0, y: 600 }, (b) => (near(b.y, -(shot.y + h / 2)), Math.sin(b.dir) > 0.3)],
    ];
    for (const [at, right] of cases) assert.ok(right(burstOf({ ...at, vx, vy }, shot, 1.6)), JSON.stringify({ at, vx, vy }));
  }
  // From underneath: in front of the stage, and shorter.
  const under = burstOf({ x: 0, y: 600, vx: 0, vy: 9 }, shot, 1.6);
  const over = burstOf({ x: 0, y: -900, vx: 0, vy: -9 }, shot, 1.6);
  assert.ok(under.z > 0 && over.z === 0);
  assert.ok(under.size < over.size && over.size <= BURST.most);
});
