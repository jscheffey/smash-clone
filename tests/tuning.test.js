// The floaty physics and the KO tuning, measured (tools/measure.js; `node tools/numbers.js`
// prints them all). The ranges are the design targets, so a retune that leaves them fails here.
import assert from 'node:assert/strict';
import test from 'node:test';

import { frameAdvantage, jumpStats, koPercent, throwKoPercent } from '../tools/measure.js';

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

// Tuned for people playing (brawler vs brawler, mid-stage, no rally): an uncharged side strong
// ~72–85%, a full charge ~45–55%, the back aerial ~65–78%, the back throw ~120–135%. Sprint 1
// raised growthScale 1.15 → 1.4 so hits, not the overtime squeeze, decide most matches.
test('KO percents from mid-stage: side strong 72–85% (charged 45–55%), bair 65–78%, jabs never before 150%', () => {
  between(koPercent('side', { charge: 80 }), 45, 55, 'fully charged side strong');
  between(koPercent('side'), 72, 85, 'uncharged side strong');
  const jab = koPercent('jab');
  assert.ok(jab === null || jab >= 150, `jab KOs at ${jab}%`);
  between(koPercent('up', { charge: 80 }), 55, 70, 'fully charged up strong');
  between(koPercent('bair'), 65, 78, 'back aerial');
  between(throwKoPercent('bthrow'), 120, 135, 'back throw');
});

test('Pip’s finisher: the side strong’s toe KOs the brawler from mid-stage at about 110%', () => {
  between(koPercent('side', { character: 'pip' }), 100, 120, 'Pip side strong (toe)');
});

test('a rally x3 finisher KOs ~15–20% earlier than the same hit alone', () => {
  for (const move of ['side', 'bair']) {
    const alone = koPercent(move);
    const x3 = koPercent(move, { rally: 2 });
    const earlier = (alone - x3) / alone;
    between(earlier, 0.13, 0.22, `${move} rally x3 (${x3}% vs ${alone}%)`);
  }
});

test('weight classes: the heavy dies later and the small one earlier than the brawler', () => {
  for (const move of ['side', 'bair']) {
    const brawler = koPercent(move);
    const kettle = koPercent(move, { victim: 'kettle' });
    const pip = koPercent(move, { victim: 'pip' });
    assert.ok(kettle > brawler + 15 && pip < brawler - 8, `${move}: kettle ${kettle}%, brawler ${brawler}%, pip ${pip}%`);
  }
});

test('combos: an up aerial at low percent leaves time to follow up', () => {
  assert.ok(frameAdvantage('uair', 0) > 0, 'uair at 0% is plus');
  assert.ok(frameAdvantage('uair', 30) > 5, 'uair at 30% is well plus');
});
