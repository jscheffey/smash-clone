// Game.snapshot / Game.restore: save → step → restore → step gives exactly the same states, for
// every character, both stages, items, hazards, mutators, CPUs and free-for-all; the text form is
// exact; checksums agree only when states do.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CHARACTERS, ITEM_KINDS, MUTATORS } from '../js/config.js';
import { Game } from '../js/game.js';
import { checksum, cloneData, decodeSnapshot, encodeSnapshot } from '../js/snapshot.js';
import { STAGE_KEYS } from '../js/stage.js';
import { matchOptions } from '../tools/matchlength.js';

const KEYS = Object.keys(CHARACTERS);
const text = (game) => encodeSnapshot(game.snapshot());

/**
 * Run `make()` for `before` steps, save, run `after` more steps (recording the state every
 * `every`), then restore the save into the same game and into a fresh one and check both replay
 * the same states. Returns what was seen, so callers can check the scenario was exercised.
 */
function roundTrip(make, { before = 400, after = 300, every = 25 } = {}) {
  const a = make();
  const seen = { projectiles: 0, items: 0, hazards: !!a.hazards, kos: 0 };
  for (let i = 0; i < before; i++) a.step([]);
  const snap = a.snapshot();
  const wire = encodeSnapshot(snap);
  const states = [];
  for (let i = 1; i <= after; i++) {
    a.step([]);
    seen.projectiles = Math.max(seen.projectiles, a.projectiles.length);
    seen.items = Math.max(seen.items, a.items?.list.length ?? 0);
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

test('round trip: every pair of characters on every stage', () => {
  for (const stage of STAGE_KEYS) {
    for (let i = 0; i < KEYS.length; i++) {
      for (let j = i; j < KEYS.length; j++) {
        roundTrip(cpuMatch({ stage, characters: [KEYS[i], KEYS[j]] }), { before: 300, after: 200, every: 50 });
      }
    }
  }
});

test('round trip: projectiles, hazards and KOs are covered', () => {
  const seen = roundTrip(cpuMatch({ stage: 'construction', characters: ['pip', 'kettle'] }), { before: 900, after: 900 });
  assert.ok(seen.hazards, 'the Construction Site has hazards');
  const pip = roundTrip(cpuMatch({ characters: ['pip', 'pip'] }), { before: 200, after: 1200 });
  assert.ok(pip.projectiles > 0, 'Pip threw something');
});

test('round trip: items (every kind) and every mutator', () => {
  const kinds = Object.keys(ITEM_KINDS);
  const seen = roundTrip(cpuMatch({ items: { rate: 'lots', kinds }, itemSeed: 9 }), { before: 600, after: 900 });
  assert.ok(seen.items > 0, 'items dropped');
  for (const mutator of Object.keys(MUTATORS)) {
    roundTrip(cpuMatch({ mutator, items: { rate: 'some' } }), { before: 300, after: 300, every: 50 });
  }
});

test('round trip: four-way free-for-all with CPUs, items and a dummy', () => {
  const lineup = [
    { kind: 'cpu', character: 'brawler', level: 'hard' },
    { kind: 'cpu', character: 'kettle', level: 'easy' },
    { kind: 'cpu', character: 'pip' },
    { kind: 'dummy' },
  ];
  roundTrip(() => new Game({ lineup, stage: 'construction', items: { rate: 'lots' }, ...matchOptions(), countdownFrames: 0 }), {
    before: 500,
    after: 600,
  });
});

test('round trip: across a KO, a respawn and the end of a match', () => {
  // Find the first KO of a seeded CPU match, then save just before it.
  const make = cpuMatch({ characters: ['kettle', 'pip'] });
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
