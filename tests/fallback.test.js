// When ?render=3d gives up and the 2D view takes over (js/fallback.js, and main.js's switch).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FrameWatch, NOTICES, SLOW } from '../js/fallback.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

/** Draw frames `ms` apart for `seconds`; the time (s) at which the watch gives up, or null. */
function run(watch, ms, seconds, from = 0) {
  for (let t = 0; t <= seconds * 1000; t += ms) if (watch.frame(from + t)) return t / 1000;
  return null;
}

test('a match drawn at 60 or a battery saver\'s 30 frames a second stays 3D', () => {
  assert.equal(run(new FrameWatch(), 1000 / 60, 120), null);
  assert.equal(run(new FrameWatch(), 1000 / 30, 120), null);
});

test('a slideshow gives up after the warm-up and two slow windows', () => {
  const at = run(new FrameWatch(), 100, 60);
  const least = (SLOW.warmupMs + SLOW.windows * SLOW.windowMs) / 1000;
  assert.ok(at >= least && at < least + 1, `${at} s`);
});

test('a short slow patch, a stall and time outside a match do not count', () => {
  const watch = new FrameWatch();
  assert.equal(run(watch, 16, 5), null);
  assert.equal(run(watch, 100, 2.1, 5016), null, 'one slow window');
  assert.equal(run(watch, 16, 5, 7200), null);
  assert.equal(run(watch, 5000, 60, 13000), null, 'long gaps: a hidden tab or a stall');
  // Leaving the match starts over, warm-up and all.
  const again = new FrameWatch();
  assert.equal(run(again, 100, 6), null);
  again.frame(6100, false);
  assert.equal(run(again, 100, 6, 6200), null);
});

test('main.js can switch to 2D: a fresh canvas, the words for why, and ?fallback=0 to stop it', () => {
  const main = read('js/main.js');
  assert.match(main, /canvas\.replaceWith\(fresh\)/);
  assert.match(main, /flag\('fallback'\) !== false/);
  assert.match(main, /get renderer\(\)/);
  for (const reason of ['load', 'lost', 'slow']) assert.ok(NOTICES[reason], reason);
  assert.match(read('js/render3d.js'), /failIfMajorPerformanceCaveat: this\.fallback/);
  assert.match(read('style.css'), /#notice \{/);
});
