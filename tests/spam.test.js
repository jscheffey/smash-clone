// Anti-spam: stale moves (COMBAT.stale*), move cooldowns (cooldown / groundCooldown), how many of a shot
// may be out at once (limit), and the proof that a one-move spam bot loses to the normal CPU (tools/spambot.js).
import assert from 'node:assert/strict';
import test from 'node:test';

import { recordStale, resolveHits, staleMultiplier } from '../js/combat.js';
import { CHARACTERS, COMBAT, MOVES, PROJECTILES, ROSTER } from '../js/config.js';
import { Fighter } from '../js/fighter.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { restoreGame, snapshotGame } from '../js/snapshot.js';
import { SPAM_KINDS, spamRecord } from '../tools/spambot.js';

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} ≈ ${b}`);
const SPECIAL = { ...NO_INPUT, special: true, specialPressed: true };
const UP_SPECIAL = { ...SPECIAL, dirY: -1, up: true, upPressed: true };

test('stale multiplier: × max(floor, 1 − step × uses in the queue), fresh moves × 1', () => {
  const c = COMBAT;
  assert.equal(staleMultiplier([], 'jab'), 1);
  assert.equal(staleMultiplier(['side', 'up'], 'jab'), 1, 'other moves leave it fresh');
  near(staleMultiplier(['jab'], 'jab'), 1 - c.staleStep, 'once');
  near(staleMultiplier(['jab', 'side', 'jab', 'jab'], 'jab'), 1 - 3 * c.staleStep, 'three times');
  assert.equal(staleMultiplier(Array(c.staleQueue).fill('jab'), 'jab'), Math.max(c.staleFloor, 1 - c.staleQueue * c.staleStep));
  assert.ok(staleMultiplier(Array(c.staleQueue).fill('jab'), 'jab') >= c.staleFloor);
  // The queue keeps only the last staleQueue landed moves.
  const f = new Fighter();
  for (let i = 0; i < c.staleQueue + 3; i++) recordStale(f, i < 3 ? 'side' : 'jab');
  assert.equal(f.staleMoves.length, c.staleQueue);
  assert.ok(!f.staleMoves.includes('side'), 'the oldest fell off');
});

test('a jab spammed on the same victim deals less damage and launches slower each time, down to the floor', () => {
  const game = new Game();
  const { fighter: a, dummy: d } = game;
  a.respawn(0, -300);
  d.respawn(34, -300 + 11); // the jab's hitbox on the dummy's hurtbox
  const dealt = [];
  const strengths = [];
  for (let n = 0; n < COMBAT.staleQueue + 2; n++) {
    a.startMove('jab');
    a.stateFrame = a.moves.jab.hitboxes[0].frames[0];
    d.percent = 0;
    d.rally = 0;
    d.rallyLast = null;
    const events = [];
    resolveHits(game.fighters, events);
    const hit = events.find((e) => e.type === 'hit');
    assert.ok(hit, `jab ${n + 1} landed`);
    dealt.push(d.percent);
    strengths.push(hit.strength);
    a.hitpause = d.hitpause = 0;
  }
  assert.equal(dealt[0], MOVES.jab.damage, 'the first jab is fresh');
  for (let i = 1; i < dealt.length; i++) assert.ok(dealt[i] <= dealt[i - 1] && strengths[i] <= strengths[i - 1], `jab ${i + 1} no stronger`);
  near(dealt[1], MOVES.jab.damage * (1 - COMBAT.staleStep), 'second');
  near(dealt.at(-1), MOVES.jab.damage * COMBAT.staleFloor, 'floored');
  // Another move is fresh, and the jab recovers as other moves push it out of the queue.
  assert.equal(staleMultiplier(a.staleMoves, 'side'), 1);
  for (let i = 0; i < COMBAT.staleQueue; i++) recordStale(a, 'side');
  assert.equal(staleMultiplier(a.staleMoves, 'jab'), 1);
});

test('a multi-hit move joins the queue once per use, and its later hits are not staled by its own first hit', () => {
  const game = new Game();
  const { fighter: a, dummy: d } = game;
  a.respawn(0, -300);
  d.respawn(0, -340);
  a.startMove('uspecial');
  const hits = [];
  for (let i = 0; i < 30 && a.state === 'attack'; i++) {
    a.stateFrame = i;
    d.x = a.x;
    d.y = a.y - 40;
    const events = [];
    resolveHits(game.fighters, events);
    hits.push(...events.filter((e) => e.type === 'hit'));
    a.hitpause = d.hitpause = 0;
  }
  assert.ok(hits.length >= 2, `${hits.length} hits`);
  assert.ok(hits.every((h) => h.stale === undefined), 'every hit of the first use is fresh');
  assert.deepEqual(a.staleMoves, ['uspecial']);
});

test('a projectile carries its move\'s staleness and joins its owner\'s queue when it lands', () => {
  const game = new Game({ characters: ['brawler'] });
  const { fighter: chud, dummy: d } = game;
  chud.staleMoves = ['nspecial', 'nspecial'];
  chud.facing = 1;
  d.placeOnGround(chud.x + 90, game.stage.byId.main);
  game.step(SPECIAL);
  let hit = null;
  for (let i = 0; i < 60 && !hit; i++) {
    game.step(NO_INPUT);
    hit = game.events.find((e) => e.type === 'hit' && e.projectile);
  }
  assert.ok(hit, 'the ball hit');
  near(hit.stale, 1 - 2 * COMBAT.staleStep, 'stale × on the event');
  near(d.percent, PROJECTILES.ball.damage * (1 - 2 * COMBAT.staleStep), 'damage');
  assert.deepEqual(chud.staleMoves, ['nspecial', 'nspecial', 'nspecial']);
});

/** Mashes `input` with `character` for `steps`: when it threw and when a press did nothing, and the most of `kind` out at once. */
function mash(character, input, kind, steps) {
  const game = new Game({ characters: [character], opponent: null });
  const seen = { fired: [], duds: [], most: 0 };
  for (let i = 0; i < steps; i++) {
    game.step(i % 2 ? NO_INPUT : input);
    for (const e of game.events) {
      if (e.type === 'projectile') seen.fired.push(game.frame);
      if (e.type === 'cooldown') seen.duds.push(game.frame);
    }
    seen.most = Math.max(seen.most, game.projectiles.filter((p) => p.kind === kind).length);
  }
  return seen;
}

test('the sour note: one every `cooldown` frames, and a press during it is a dud', () => {
  const { cooldown, frames } = CHARACTERS.professor.moves.sspecial;
  assert.ok(cooldown > frames, 'the cooldown outlasts the move');
  const { fired, duds } = mash('professor', { ...SPECIAL, dirX: 1 }, 'note', 200);
  assert.ok(duds.length > 0, 'mashing hits the cooldown');
  assert.ok(fired.length >= 2);
  for (let i = 1; i < fired.length; i++) assert.ok(fired[i] - fired[i - 1] >= cooldown, `note ${i + 1} waited`);
  assert.ok(fired.length <= Math.ceil(200 / cooldown), `${fired.length} notes in 200 frames`);
});

test('the fungo ball: at most `limit` out at once, however fast it is mashed', () => {
  const { limit } = PROJECTILES.baseball;
  const { fired, most } = mash('slugger', SPECIAL, 'baseball', 400);
  assert.ok(fired.length > limit, `${fired.length} of them`);
  assert.equal(most, limit);
});

test('up specials: a ground start blocks another ground start for groundCooldown, but never the air one', () => {
  for (const key of ROSTER) {
    const us = CHARACTERS[key].moves.uspecial;
    assert.ok(us.groundCooldown > 0, `${key} has a ground cooldown`);
    const game = new Game({ characters: [key], opponent: null });
    const f = game.fighter;
    game.step(UP_SPECIAL);
    assert.equal(f.moveId, 'uspecial', `${key}: the first one comes out`);
    assert.ok(f.cooldowns['ground:uspecial'] > 0);
    // Land, then try again from the ground: eaten, with a dud event, until the cooldown is over.
    let landedAt = null;
    for (let i = 0; i < 300 && landedAt === null; i++) {
      game.step(NO_INPUT);
      if (f.grounded && f.state === 'idle') landedAt = game.frame;
    }
    assert.ok(landedAt !== null && landedAt < us.groundCooldown, `${key} landed (step ${landedAt}) before the cooldown ended`);
    game.step(UP_SPECIAL);
    assert.notEqual(f.state, 'attack', `${key}: a second ground start is eaten`);
    assert.ok(game.events.some((e) => e.type === 'cooldown'), 'with a dud event');
    for (let i = 0; i < us.groundCooldown; i++) game.step(NO_INPUT);
    game.step(UP_SPECIAL);
    assert.equal(f.moveId, 'uspecial', `${key}: after the cooldown it works again`);
    assert.equal(f.state, 'attack');
    // In the air it always works (recovery).
    f.respawn(0, -200);
    f.cooldowns['ground:uspecial'] = 50;
    game.step(UP_SPECIAL);
    assert.equal(f.state, 'attack', `${key}: the air one is never blocked`);
    // Cooldowns run out, and a respawn clears them.
    f.respawn(0, -200);
    assert.deepEqual(f.cooldowns, {});
  }
});

test('stale queue and cooldowns survive a snapshot and restore (rollback)', () => {
  const game = new Game({ characters: ['professor'] });
  const f = game.fighter;
  f.staleMoves = ['nspecial', 'jab'];
  game.step(SPECIAL);
  const snap = snapshotGame(game);
  const json = JSON.stringify(snap);
  for (let i = 0; i < 10; i++) game.step(NO_INPUT);
  restoreGame(game, JSON.parse(json));
  assert.deepEqual(f.staleMoves, ['nspecial', 'jab']);
  assert.ok(f.cooldowns.nspecial > 0);
  near(f.moveStale, 1 - COMBAT.staleStep, 'the move started stale');
});

// The proof: a bot that only spams one move loses to the normal CPU. Before the anti-spam rules,
// up-special spam (Kettle's rocket) won 6 of 20.
for (const kind of Object.keys(SPAM_KINDS)) {
  test(`a ${kind}-spam bot (${SPAM_KINDS[kind].character}) loses clearly to the normal CPU`, () => {
    const r = spamRecord(kind, 10, 1);
    assert.ok(r.cpu >= 9, `CPU won ${r.cpu} of 10 (bot ${r.bot}, unfinished ${r.none})`);
  });
}
