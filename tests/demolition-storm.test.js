// The storm on the Demolition Site (js/demolition/storm.js): it follows from the match clock alone, builds
// up one way, holds off until the sunset is over, and its lightning can't flicker fast enough to do harm.
import assert from 'node:assert/strict';
import test from 'node:test';
import { evening } from '../js/demolition/daylight.js';
import { paceOf } from '../js/demolition/pace.js';
import { createSiteStage } from '../js/demolition/site.js';
import { STORM, glare, gust, lastStrike, thunderAfter, weather } from '../js/demolition/storm.js';

const finales = ['slower', 'original'].map((pace) => createSiteStage(paceOf(pace)).times.jib);

test('a match starts dry and clear, and the storm is at its height before the finale', () => {
  for (const finale of finales) {
    const start = weather(0, finale);
    assert.deepEqual([start.cover, start.rain, start.soak], [0, 0, 0]);
    const end = weather(finale, finale);
    for (const [name, v] of Object.entries(end)) assert.ok(Math.abs(v - 1) < 1e-9, name);
    let last = start;
    for (let clock = 0; clock <= finale; clock += 10) {
      const now = weather(clock, finale);
      for (const name of Object.keys(now)) {
        assert.ok(now[name] >= last[name] && now[name] <= 1, name);
        assert.ok(now[name] - last[name] < 0.05, `${name} jumps at ${clock}`);
      }
      assert.ok(now.rain === 0 || now.cover > 0.5, 'no rain out of a clear sky');
      last = now;
    }
  }
});

test('lightning waits for the dark, then comes every few seconds, the same for everybody', () => {
  for (const finale of finales) {
    const seen = new Map();
    for (let clock = 0; clock < finale + 3000; clock++) {
      const s = lastStrike(clock, finale);
      if (!s) {
        assert.ok(evening(clock, finale) < STORM.strikes + 0.1);
        continue;
      }
      assert.ok(s.at <= clock && s.side >= -1 && s.side <= 1 && s.far >= 0 && s.far <= 1);
      if (seen.has(s.n)) assert.equal(seen.get(s.n), s.at);
      seen.set(s.n, s.at);
    }
    const times = [...seen.values()];
    assert.ok(times.length >= 5);
    for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= STORM.gap[0] && times[i] - times[i - 1] <= STORM.gap[1]);
  }
});

test('a flash has two peaks at most and is over in a second; the calm one never flickers', () => {
  const peaks = (calm) => {
    let n = 0;
    for (let age = 0; age < 200; age++) if (glare(age, calm) > glare(age - 1, calm) + 1e-9 && glare(age, calm) >= glare(age + 1, calm)) n++;
    return n;
  };
  assert.ok(peaks(false) <= 2);
  assert.equal(peaks(true), 1);
  assert.ok(glare(60) < 0.01 && glare(60, true) === 0 && glare(-1) === 0);
  for (let age = 0; age < 60; age++) assert.ok(glare(age, true) <= 0.22);
  assert.ok(thunderAfter(0) < thunderAfter(1) && thunderAfter(1) < STORM.gap[0]);
  for (let t = 0; t < 4000; t += 7) assert.ok(gust(t) > 0.35 && gust(t) < 1.45);
});
