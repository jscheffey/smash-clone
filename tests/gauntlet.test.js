// The Gauntlet: teams (2-v-1), the double-size Kettle boss, the run's continues and score, and
// the clear rate of a hard CPU flying the run.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CHARACTERS, GAUNTLET, MUTATORS, ROSTER, scaleCharacter } from '../js/config.js';
import { CpuController } from '../js/cpu.js';
import { Game } from '../js/game.js';
import { FightTracker, GauntletRun, betterBest, moveName } from '../js/gauntlet.js';
import { NO_INPUT } from '../js/input.js';
import { measureRuns, playRun } from '../tools/gauntlet.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });

// ---- Teams --------------------------------------------------------------------

test('teammates do not hit each other; a foe in the same spot is hit', () => {
  const lineup = [
    { kind: 'player', team: 'a' },
    { kind: 'player', team: 'a' },
    { kind: 'player', team: 'b' },
  ];
  const game = new Game({ lineup });
  const [p1, p2, p3] = game.fighters;
  for (const f of [p2, p3]) f.placeOnGround(p1.x + 40, game.stage.byId.main);
  p1.facing = 1;
  const hits = [];
  for (let i = 0; i < 30; i++) {
    game.step([i === 0 ? input({ attack: true, attackPressed: true }) : NO_INPUT, NO_INPUT, NO_INPUT]);
    hits.push(...game.events.filter((e) => e.type === 'hit'));
  }
  assert.ok(hits.some((e) => e.id === p3.id && e.by === p1.id), 'the foe is hit');
  assert.ok(!hits.some((e) => e.id === p2.id), 'the teammate is not');
});

test('a CPU never targets its teammate', () => {
  const game = new Game({ lineup: [{ kind: 'player', team: 'hero' }, { kind: 'cpu', team: 'foes' }, { kind: 'cpu', team: 'foes' }] });
  const [hero, c1, c2] = game.fighters;
  c2.x = c1.x + 5; // the teammate is far closer than the hero
  const brain = new CpuController({ seed: 1 });
  assert.equal(brain.pickTarget(c1, game.fighters), hero);
});

test('2-v-1: the match ends when the lone fighter is out, and the foes win it', () => {
  const opts = { stocks: 1, lineup: [{ kind: 'player', team: 'hero' }, { kind: 'cpu', team: 'foes' }, { kind: 'cpu', team: 'foes' }] };
  const game = new Game(opts);
  game.fighters[0].y = 5000; // under the blast zone
  game.step([NO_INPUT]);
  assert.equal(game.phase, 'over');
  assert.ok(game.winner === 'cpu2' || game.winner === 'cpu3');
  // One foe out, the other still in: play on.
  const g2 = new Game(opts);
  g2.fighters[1].y = 5000;
  g2.step([NO_INPUT]);
  assert.equal(g2.phase, 'play');
  g2.fighters[2].y = 5000;
  g2.step([NO_INPUT]);
  assert.equal(g2.phase, 'over');
  assert.equal(g2.winner, 'p1');
});

// ---- The boss -------------------------------------------------------------------

test('Big Kettle is Kettle at twice the size: body, boxes and reach', () => {
  const k = CHARACTERS.kettle;
  const b = CHARACTERS.bigKettle;
  assert.ok(!ROSTER.includes('bigKettle'), 'not on the select screen');
  assert.equal(b.body.scale, k.body.scale * 2);
  assert.ok(Math.abs(b.hurtbox.h - 2 * k.hurtbox.h) <= 1 && Math.abs(b.hurtbox.w - 2 * k.hurtbox.w) <= 1);
  assert.ok(b.ecbHeight > 1.9 * k.ecbHeight);
  const kb = k.moves.side.hitboxes[0];
  const bb = b.moves.side.hitboxes[0];
  assert.deepEqual([bb.x, bb.y, bb.w, bb.h], [kb.x * 2, kb.y * 2, kb.w * 2, kb.h * 2]);
  assert.equal(b.moves.grab.grabbox.w, k.moves.grab.grabbox.w * 2);
  assert.equal(b.moves.side.frames, k.moves.side.frames, 'frame data unchanged');
  assert.ok(b.weight > k.weight);
  // A plain scale keeps everything else, and the base is untouched.
  const twin = scaleCharacter(k, 1);
  assert.deepEqual(twin.moves.jab.hitboxes, k.moves.jab.hitboxes);
  assert.equal(CHARACTERS.kettle.body.scale, 1.36);
});

test('Big Kettle stands on the Construction Site and its fight runs', () => {
  const run = new GauntletRun({ seed: 3, pilot: 'normal' });
  run.index = GAUNTLET.fights.length - 1;
  const game = new Game(run.gameOptions());
  assert.equal(game.stage.key, 'construction');
  assert.equal(game.fighters[1].p.name, 'Big Juice Boy');
  for (let i = 0; i < 600; i++) game.step([]);
  assert.ok(game.fighters.every((f) => Number.isFinite(f.x) && Number.isFinite(f.y)));
});

// ---- The run ---------------------------------------------------------------------

test('a run: six fights in the planned order, the same matchup on a retry', () => {
  const run = new GauntletRun({ character: 'pip', seed: 7 });
  assert.equal(GAUNTLET.fights.length, 6);
  const levels = GAUNTLET.fights.map((f) => f.foes.map((x) => x.level).join('+'));
  assert.deepEqual(levels, ['easy', 'normal', 'easy+easy', 'normal', 'hard', 'hard']);
  assert.ok(GAUNTLET.fights[5].boss && GAUNTLET.fights[5].stage === 'construction');
  assert.ok(MUTATORS[run.mutators[3]], 'the mutator round has a mutator');
  assert.ok(run.mutators.every((m, i) => (i === 3 ? m : m === null)));
  const opts = run.gameOptions();
  assert.equal(opts.lineup[0].kind, 'player');
  assert.equal(opts.lineup[0].character, 'pip');
  assert.equal(opts.stocks, 2);
  run.index = 2;
  assert.equal(run.gameOptions().lineup.length, 3, '2-v-1');
  assert.deepEqual(new GauntletRun({ seed: 7 }).lineups, run.lineups, 'the seed fixes the foes');
});

/** A finished game: the hero (slot 0) won or lost after `seconds`. */
function finished(run, heroWon, seconds = 40) {
  const game = new Game(run.gameOptions());
  game.phase = 'over';
  game.clock = seconds * 60;
  game.winner = heroWon ? game.fighters[0].id : game.fighters[1].id;
  return game;
}

test('winning scores the fight and moves on; losing costs a continue and a share of the score', () => {
  const run = new GauntletRun({ seed: 2 });
  const g = finished(run, true, 40);
  const t = new FightTracker(g);
  t.taken = 50;
  const r = run.finish(g, t);
  const s = GAUNTLET.score;
  assert.ok(r.won);
  assert.equal(r.parts.clear, s.clear);
  assert.equal(r.parts.time, (s.timePar - 40) * s.perSecond);
  assert.equal(r.parts.damage, s.noDamage - 50 * s.perDamage);
  assert.equal(r.parts.perfect, s.perfect);
  assert.equal(run.score, r.points);
  assert.equal(run.index, 1);
  const before = run.score;
  const firstSeed = run.gameOptions().cpuSeed;
  const lost = run.finish(finished(run, false), new FightTracker(finished(run, false)));
  assert.ok(!lost.won);
  assert.equal(run.index, 1, 'the same fight again');
  assert.equal(run.attempt, 1);
  assert.equal(run.continues, GAUNTLET.continues - 1);
  assert.equal(run.score, before - Math.round(before * s.losePenalty));
  // A retry gets fresh CPU seeds.
  assert.notEqual(run.gameOptions().cpuSeed, firstSeed);
  // Out of continues: the next loss ends the run.
  run.continues = 0;
  run.finish(finished(run, false), new FightTracker(finished(run, false)));
  assert.equal(run.state, 'over');
  assert.throws(() => run.finish(finished(run, true), new FightTracker(finished(run, true))));
});

test('clearing the sixth fight clears the run; the boss pays double', () => {
  const run = new GauntletRun({ seed: 5 });
  for (let i = 0; i < 6; i++) {
    const g = finished(run, true);
    const r = run.finish(g, new FightTracker(g));
    if (i === 5) assert.equal(r.parts.clear, GAUNTLET.score.clear * 6 * GAUNTLET.score.bossMul);
  }
  assert.equal(run.state, 'cleared');
  assert.ok(run.done);
});

test('the tracker counts damage taken, the hero KOs with their move, and juiced KOs', () => {
  const run = new GauntletRun({ seed: 1 });
  const game = new Game(run.gameOptions());
  const t = new FightTracker(game);
  const [hero, foe] = game.fighters;
  hero.percent = 30;
  foe.percent = 90;
  hero.moveId = 'side';
  t.step(game, [{ type: 'hit', id: foe.id, by: hero.id, strength: 22, splatted: true, rally: 2 }]);
  assert.equal(t.taken, 30);
  assert.equal(t.splats, 1);
  assert.equal(t.rallies, 1);
  t.step(game, [{ type: 'ko', id: foe.id, asterisk: true, by: hero.id }]);
  assert.equal(t.kos.length, 1);
  assert.deepEqual(t.kos[0], { victim: foe.p.name, move: 'side', strength: 22, percent: 90 });
  assert.equal(t.juiceKos, 1);
  // A KO the hero didn't cause (no hit of theirs last) doesn't count.
  t.step(game, [{ type: 'ko', id: foe.id }]);
  assert.equal(t.kos.length, 1);
  assert.equal(GauntletRun.describeKo({ ...t.kos[0] }), `Side strong on ${foe.p.name} at 90%`);
  assert.equal(moveName('bthrow'), 'back throw');
});

test('the best of two bests is the higher score', () => {
  assert.equal(betterBest(null, { score: 5 }).score, 5);
  assert.equal(betterBest({ score: 9 }, { score: 5 }).score, 9);
  assert.equal(betterBest({ score: 9 }, { score: 12 }).score, 12);
});

// ---- Balance ----------------------------------------------------------------------

test('runs are deterministic for a seed', () => {
  const a = playRun(11);
  const b = playRun(11);
  assert.equal(a.run.score, b.run.score);
  assert.deepEqual(a.run.results, b.run.results);
});

test('a hard CPU clears 20-50% of runs, and a run takes 6-10 minutes', () => {
  const m = measureRuns(20, 21);
  assert.ok(m.clearRate >= 0.2 && m.clearRate <= 0.5, `clear rate ${m.clearRate}`);
  assert.ok(m.minutes.mean >= 6 && m.minutes.mean <= 10, `mean run ${m.minutes.mean.toFixed(1)} min`);
});
