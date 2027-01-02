// Game.snapshot / Game.restore: save → step → restore → step gives exactly the same states, for
// every character, both stages, CPUs and free-for-all; the text form is exact; checksums agree only
// when states do.
import assert from 'node:assert/strict';
import test from 'node:test';

import { airportGame } from '../js/airport/match.js';
import { ROSTER } from '../js/config.js';
import { siteGame } from '../js/demolition/match.js';
import { Game } from '../js/game.js';
import { checksum, cloneData, decodeSnapshot, encodeSnapshot } from '../js/snapshot.js';
import { matchOptions } from '../tools/matchlength.js';

const text = (game) => encodeSnapshot(game.snapshot());

/**
 * Run `make()` for `before` steps, save, run `after` more steps (recording the state every
 * `every`), then restore the save into the same game and into a fresh one and check both replay
 * the same states. Returns what was seen, so callers can check the scenario was exercised.
 */
function roundTrip(make, { before = 400, after = 300, every = 25 } = {}) {
  const a = make();
  const seen = { projectiles: 0, broken: 0, kos: 0 };
  for (let i = 0; i < before; i++) a.step([]);
  const snap = a.snapshot();
  const wire = encodeSnapshot(snap);
  const states = [];
  for (let i = 1; i <= after; i++) {
    a.step([]);
    seen.projectiles = Math.max(seen.projectiles, a.projectiles.length);
    seen.broken += a.events.filter((e) => e.type === 'break').length;
    seen.kos += a.events.filter((e) => e.type === 'ko').length;
    if (i % every === 0) states.push(text(a));
  }
  // Same game, rewound.
  a.restore(snap);
  assert.equal(text(a), wire, 'restore gives back the saved state');
  for (let i = 1; i <= after; i++) {
    a.step([]);
    if (i % every === 0) assert.equal(text(a), states[i / every - 1], `same game, step ${before + i}`);
  }
  // A fresh game built with the same options, restored from the text form (what a resync sends).
  const b = make();
  b.restore(decodeSnapshot(wire));
  assert.equal(text(b), wire);
  for (let i = 1; i <= after; i++) {
    b.step([]);
    if (i % every === 0) assert.equal(text(b), states[i / every - 1], `fresh game, step ${before + i}`);
  }
  assert.equal(snap.game.frame, before, 'the save itself is untouched by restoring');
  return seen;
}

const cpuMatch = (extra) => () => new Game({ players: 0, cpuSeed: 3, ...matchOptions(), countdownFrames: 0, ...extra });

test('round trip: every pair of characters', () => {
  for (let i = 0; i < ROSTER.length; i++) {
    for (let j = i; j < ROSTER.length; j++) {
      roundTrip(cpuMatch({ characters: [ROSTER[i], ROSTER[j]] }), { before: 300, after: 200, every: 50 });
    }
  }
});

test('round trip: shots in the air', () => {
  const seen = roundTrip(cpuMatch({ characters: ['slugger', 'professor'] }), { before: 200, after: 1200 });
  assert.ok(seen.projectiles > 0, 'somebody threw something');
});

test('round trip: four CPUs on both stages, with things breaking', () => {
  for (const make of [siteGame, airportGame]) {
    const lineup = ROSTER.slice(0, 4).map((character, i) => ({ kind: 'cpu', character, level: ['hard', 'easy', 'normal', 'normal'][i] }));
    const seen = roundTrip(() => make({ lineup, seed: 4, pace: 'slower', countdownFrames: 0 }), { before: 900, after: 900, every: 50 });
    assert.ok(seen.broken > 0, 'something broke');
  }
});

test('round trip: a free-for-all with a dummy in it', () => {
  const lineup = [
    { kind: 'cpu', character: 'brawler', level: 'hard' },
    { kind: 'cpu', character: 'kettle', level: 'easy' },
    { kind: 'cpu', character: 'napoleon' },
    { kind: 'dummy' },
  ];
  roundTrip(() => new Game({ lineup, ...matchOptions(), countdownFrames: 0 }), { before: 500, after: 600 });
});

test('round trip: across a KO, a respawn and the end of a match', () => {
  // Find the first KO of a seeded CPU match, then save just before it.
  const make = cpuMatch({ characters: ['kettle', 'napoleon'] });
  const probe = make();
  let ko = null;
  while (probe.phase !== 'over' && probe.frame < 60 * 200) {
    probe.step([]);
    if (!ko && probe.events.some((e) => e.type === 'ko')) ko = probe.frame;
  }
  assert.ok(ko, 'someone was KO\'d');
  assert.equal(probe.phase, 'over');
  const seen = roundTrip(make, { before: ko - 30, after: probe.frame - ko + 60 });
  assert.ok(seen.kos > 0);
});

test('restore deletes fields added after the save and keeps shared data shared', () => {
  const game = cpuMatch({})();
  for (let i = 0; i < 50; i++) game.step([]);
  const snap = game.snapshot();
  const p = game.fighters[0].p;
  game.fighters[0].scratch = 1;
  game.restore(snap);
  assert.ok(!('scratch' in game.fighters[0]));
  assert.equal(game.fighters[0].p, p, 'character data is not copied');
  assert.ok(game.cpus.get(game.fighters[0]), 'the CPU stays attached to its fighter');
  JSON.stringify(game); // still serialises
});

test('the text form keeps Infinity, NaN and -0', () => {
  const v = { a: Infinity, b: -Infinity, c: NaN, d: -0, e: [1, { f: 0.1 }], g: null, h: 'x' };
  const back = decodeSnapshot(encodeSnapshot(v));
  assert.equal(back.a, Infinity);
  assert.equal(back.b, -Infinity);
  assert.ok(Number.isNaN(back.c));
  assert.ok(Object.is(back.d, -0));
  assert.deepEqual(back.e, [1, { f: 0.1 }]);
  assert.equal(back.g, null);
  assert.ok(Object.is(cloneData(v).d, -0));
  assert.throws(() => cloneData({ m: new Map() }));
});

test('checksums: equal states agree, any difference changes it', () => {
  const a = cpuMatch({})();
  const b = cpuMatch({})();
  for (let i = 0; i < 120; i++) {
    a.step([]);
    b.step([]);
  }
  assert.equal(checksum(a.snapshot()), checksum(b.snapshot()));
  assert.match(checksum(a.snapshot()), /^[0-9a-f]{8}$/);
  b.fighters[1].percent += 1e-9;
  assert.notEqual(checksum(a.snapshot()), checksum(b.snapshot()));
});
