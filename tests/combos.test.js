// Combos (tools/combos.js): everybody has a second hit that is real on everybody else, and nobody has one
// that goes on for ever. The victim does nothing and the attacker's timing is perfect.
// (`node tools/combos.js chains` looks longer and at any percent.)
import assert from 'node:assert/strict';
import test from 'node:test';

import { ROSTER } from '../js/config.js';
import { longest, pairs } from '../tools/combos.js';

for (const pace of ['slower', 'original']) {
  test(`${pace}: every fighter has a two-hit combo on every rival, even fresh`, () => {
    for (const attacker of ROSTER) {
      for (const victim of ROSTER) {
        assert.ok(pairs({ pace, attacker, victim, percent: 0 }).length > 0, `${attacker} on ${victim}`);
      }
    }
  });

  test(`${pace}: no string of hits goes on and on`, () => {
    for (const attacker of ROSTER) {
      for (const victim of ROSTER) {
        const { chain } = longest({ pace, attacker, victim, percent: 40 }, { tries: 1, most: 9 });
        assert.ok(chain.length < 9, `${attacker} on ${victim}: ${chain.join(' > ')}`);
      }
    }
  });
}
