// The evening on the Demolition Site (js/demolition/daylight.js): it follows from the match clock
// alone, runs one way from sunset to night, and the floodlights come on before it is dark.
import assert from 'node:assert/strict';
import test from 'node:test';
import { daylight, evening, EVENING, lampPower, lampsAt } from '../js/demolition/daylight.js';
import { paceOf } from '../js/demolition/pace.js';
import { edgeLight } from '../js/demolition/standout.js';
import { createSiteStage } from '../js/demolition/site.js';

const finales = ['slower', 'original'].map((pace) => createSiteStage(paceOf(pace)).times.jib);

test('a match starts at sunset and is dark before the finale, at either pace', () => {
  assert.ok(finales.every((f) => f > 1000));
  for (const finale of finales) {
    assert.equal(evening(0, finale), 0);
    assert.equal(evening(finale, finale), 1);
    let last = 0;
    for (let clock = 0; clock <= finale; clock += 10) {
      const k = evening(clock, finale);
      assert.ok(k >= last && k <= 1);
      last = k;
    }
  }
});

test('the light has no jumps in it, and every value stays a number', () => {
  let before = daylight(0);
  for (let i = 1; i <= 200; i++) {
    const now = daylight(i / 200);
    for (const [name, value] of Object.entries(now)) {
      for (const [n, v] of [value].flat().entries()) {
        assert.ok(Number.isFinite(v), name);
        assert.ok(Math.abs(v - [before[name]].flat()[n]) < 0.12, `${name} jumps at ${i / 200}`);
      }
    }
    before = now;
  }
});

test('the floodlights strike one after the other, stutter, then stay on', () => {
  for (const finale of finales) {
    const on = lampsAt(finale);
    assert.ok(evening(on, finale) < 0.75, 'on before it is dark');
    for (const bank of [0, 1]) {
      const from = on + bank * EVENING.apart;
      assert.equal(lampPower(from - 1, finale, bank), 0);
      assert.ok(lampPower(from, finale, bank) > 0.5);
      assert.ok(lampPower(from + 6, finale, bank) < 0.2, 'drops out once');
      for (let t = EVENING.strike; t < 3000; t += 50) assert.equal(lampPower(from + t, finale, bank), 1);
    }
  }
});

test('the light round the fighters turns from warm to cool and grows as night falls', () => {
  const sum = (c) => c[0] + c[1] + c[2];
  const [dusk, half, night] = [0, 0.5, 1].map(edgeLight);
  assert.ok(sum(dusk) < sum(half) && sum(half) < sum(night));
  assert.ok(dusk[0] > dusk[2] && night[2] > night[0]);
});
