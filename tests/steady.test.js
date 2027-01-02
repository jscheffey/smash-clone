import assert from 'node:assert/strict';
import test from 'node:test';
import { STEPS, Steady, pixelRatio, stepNamed } from '../js/demolition/steady.js';

/** Run `steady` on a machine whose frames take `cost(level)` ms for `seconds`. Returns the steps it went to. */
function run(steady, cost, seconds) {
  const went = [];
  for (let t = 0; t < seconds * 1000;) {
    const ms = cost(steady.level, t);
    t += ms;
    const level = steady.frame(ms);
    if (level !== null) went.push(level);
  }
  return went;
}

test('a machine that keeps up is left alone', () => {
  const steady = new Steady(0);
  assert.deepEqual(run(steady, () => 1000 / 60, 60), []);
  assert.equal(steady.between(), null); // nothing better to try
});

test('now and then a late frame is no reason to turn it down', () => {
  const steady = new Steady(0);
  let n = 0;
  assert.deepEqual(run(steady, () => (++n % 25 ? 16.7 : 50), 60), []);
});

test('a slow one is turned down until it runs, and no further', () => {
  const steady = new Steady(0);
  const cost = (level) => [40, 30, 16.7, 16.7, 16.7, 16.7][level];
  assert.deepEqual(run(steady, cost, 30), [1, 2]);
});

test('a very slow one goes two steps at a time, and is quick about it', () => {
  const steady = new Steady(0);
  const cost = (level) => [300, 250, 150, 110, 40, 20][level];
  assert.deepEqual(run(steady, cost, 14), [2, 4, 5]);
});

test('even one that takes over a second a frame gets there', () => {
  const steady = new Steady(0);
  assert.deepEqual(run(steady, (level) => [1400, 1200, 700, 500, 200, 100][level], 25), [2, 4, 5]);
});

test('a little stutter that goes on turns it down one step', () => {
  const steady = new Steady(1);
  let n = 0;
  const cost = (level) => (level === 1 && ++n % 7 === 0 ? 33 : 16.7);
  assert.deepEqual(run(steady, cost, 30), [2]);
});

test('if turning it down makes no difference it goes back and stays', () => {
  const steady = new Steady(0);
  const went = run(steady, () => 1000 / 30, 60); // a screen that shows 30 a second
  assert.deepEqual(went, [1, 2, 3, 0]);
  assert.equal(steady.between(), null);
});

test('after a fight without a hitch the next one tries a step up; one that was too much is not tried twice', () => {
  const steady = new Steady(3);
  const cost = (level) => (level < 2 ? 34 : 16.7);
  assert.deepEqual(run(steady, cost, 20), []);
  assert.equal(steady.between(), 2);
  assert.deepEqual(run(steady, cost, 20), []);
  assert.equal(steady.between(), 1);
  assert.deepEqual(run(steady, cost, 20), [2]);
  assert.deepEqual(run(steady, cost, 20), []);
  assert.equal(steady.between(), null); // too short of clean: the first of it was slow
  run(steady, cost, 20);
  assert.equal(steady.between(), null);
});

test('with nothing left to turn down and still too slow to play, it says how many pictures a second there are', () => {
  const told = (cost, seconds, level = 0) => {
    const steady = new Steady(level);
    run(steady, cost, seconds);
    return steady.hopeless;
  };
  assert.equal(told((level) => [300, 250, 150, 110, 100, 100][level], 30), 10, 'at the plainest picture');
  assert.equal(told(() => 125, 30), 8, 'and where the picture makes no difference');
  assert.equal(told((level) => [300, 250, 150, 110, 40, 20][level], 30), null, 'it runs in the end');
  assert.equal(told(() => 1000 / 30, 60), null, 'a screen that shows 30 a second can be played on');
  assert.equal(told(() => 1400, 60), 1, 'never none at all');
  // One bad moment is not it; and if it runs again, it is taken back.
  const steady = new Steady(STEPS.length - 1);
  let n = 0;
  run(steady, () => (++n === 200 ? 900 : 16.7), 20);
  assert.equal(steady.hopeless, null);
  run(steady, () => 90, 20);
  assert.equal(steady.hopeless, 11);
  run(steady, () => 16.7, 20);
  assert.equal(steady.hopeless, null);
});

test('time in a hidden tab is not a slow frame', () => {
  const steady = new Steady(0);
  let n = 0;
  assert.deepEqual(run(steady, () => (++n % 90 ? 16.7 : 5000), 600), []);
});

test('each step down is less to draw, on a desktop, a sharp laptop and a phone', () => {
  for (const [w, h, dpr] of [[1920, 1080, 1], [1512, 860, 2], [2560, 1440, 1], [844, 390, 3], [667, 375, 2]]) {
    let last = Infinity;
    STEPS.forEach((s, i) => {
      const work = pixelRatio(i, w, h, dpr) ** 2 * w * h * (1 + s.samples * 0.15 + s.detail * 0.2);
      assert.ok(work < last * 0.95, `step ${i} at ${w}x${h}`);
      last = work;
    });
  }
  assert.equal(pixelRatio(0, 1280, 720, 1), 1);
  assert.equal(stepNamed('high'), 0);
  assert.equal(stepNamed('low'), 4);
  assert.equal(stepNamed('toString'), null);
});
