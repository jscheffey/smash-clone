// The floaty physics and the KO tuning, measured (tools/measure.js; `node tools/numbers.js`
// prints them all). The ranges are the design targets, so a retune that leaves them fails here.
import assert from 'node:assert/strict';
import test from 'node:test';

import { frameAdvantage, jumpStats, koPercent } from '../tools/measure.js';

const between = (v, lo, hi, what) => assert.ok(v >= lo && v <= hi, `${what}: ${v} not in [${lo}, ${hi}]`);

test('floaty jumps: full hop ~1.1 s and 200–220 wu, short hop under the side platforms, double jump 170–190', () => {
  const full = jumpStats('full');
  between(full.airtime, 62, 70, 'full hop airtime (frames)');
  between(full.height, 200, 220, 'full hop height');
  const short = jumpStats('short');
  between(short.height, 85, 95, 'short hop height');
  assert.ok(short.height < 140 && full.height > 140, 'only a full hop reaches the side platforms');
  between(jumpStats('double').height, 170, 190, 'double jump height');
  assert.ok(jumpStats('fastfall').airtime < full.airtime - 10, 'fast-fall lands much sooner');
});

test('KO percents from mid-stage: charged side strong 35–50%, uncharged 75–95%, jabs never before 150%', () => {
  between(koPercent('side', { charge: 80 }), 35, 50, 'fully charged side strong');
  const side = koPercent('side');
  between(side, 75, 95, 'uncharged side strong');
  const jab = koPercent('jab');
  assert.ok(jab === null || jab >= 150, `jab KOs at ${jab}%`);
  between(koPercent('up', { charge: 80 }), 40, 60, 'fully charged up strong');
  between(koPercent('bair'), 60, 85, 'back aerial');
});

test('combos: an up aerial at low percent leaves time to follow up', () => {
  assert.ok(frameAdvantage('uair', 0) > 0, 'uair at 0% is plus');
  assert.ok(frameAdvantage('uair', 30) > 5, 'uair at 30% is well plus');
});
