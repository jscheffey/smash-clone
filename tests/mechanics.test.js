// Headless tests for the signature mechanics: momentum hits, rally (combo heat), wall splat, flail.
import assert from 'node:assert/strict';
import test from 'node:test';

import { hitstunFrames, launchSpeed, momentumBonus, rallyMultiplier, resolveHits } from '../js/combat.js';
import { FIGHTER, MECHANICS as M, MOVES } from '../js/config.js';
import { CpuController } from '../js/cpu.js';
import { Fighter } from '../js/fighter.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });
const near = (a, b, msg, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${msg}: ${a} ≈ ${b}`);
const hw = FIGHTER.ecbWidth / 2;

function stepUntil(game, check, frames = NO_INPUT, limit = 600) {
  for (let i = 0; i < limit; i++) {
    game.step(typeof frames === 'function' ? frames(i) : frames);
    const r = check();
    if (r) return r;
  }
  throw new Error(`condition not reached in ${limit} steps`);
}
const eventOf = (game, type) => () => game.events.find((e) => e.type === type);

/** The dummy airborne at (x, y), launched at (vx, vy) with a long hitstun. */
function launchedDummy({ x = 0, y = -300, vx = 0, vy = 0, hitstun = 300 } = {}) {
  const game = new Game();
  const d = game.dummy;
  d.respawn(x, y);
  d.applyHit({ vx, vy, hitstun, facing: -1 });
  return { game, p: game.fighter, d };
}

/** Put `a`'s move `id` on the frame its first hitbox comes out, without stepping. */
function swing(a, id) {
  a.startMove(id);
  a.stateFrame = a.moves[id].hitboxes[0].frames[0];
}

// --- Momentum -------------------------------------------------------------------------------

test('momentum: the attacker velocity along the launch adds speed, capped; moving away adds nothing', () => {
  const a = new Fighter();
  const flat = { angle: 0 };
  a.vx = 10;
  near(momentumBonus(a, flat, 1), M.momentumGain * 10, 'running into a flat launch');
  near(momentumBonus(a, flat, -1), 0, 'running away from the launch: no penalty, no bonus');
  a.vx = 0;
  a.vy = 13; // fast-falling
  near(momentumBonus(a, { angle: 0 }, 1), 0, 'perpendicular to the launch: nothing');
  const spike = { angle: -70 };
  near(momentumBonus(a, spike, 1), Math.min(M.momentumMax, M.momentumGain * 13 * 0.939693), 'fast-fall into a spike');
  a.vy = 100;
  assert.equal(momentumBonus(a, spike, 1), M.momentumMax, 'capped');
  a.vy = -13; // rising into a spike
  assert.equal(momentumBonus(a, spike, 1), 0);
  assert.equal(momentumBonus(null, spike, 1), 0, 'projectiles (no attacker) get none');
});

/** Side strong on the dummy, starting with the attacker moving at `vx0`: the hit event. */
function sideStrongHit(vx0) {
  // Where the attacker's hitbox is on its first active frame, measured without a victim.
  const solo = new Game({ opponent: null });
  const s = solo.fighter;
  s.facing = 1;
  s.startMove('side');
  s.vx = vx0;
  while (s.stateFrame < MOVES.side.hitboxes[0].frames[0]) solo.step(NO_INPUT);
  const reach = s.x + MOVES.side.hitboxes[0].x;
  const game = new Game();
  const { fighter: a, dummy: d } = game;
  d.placeOnGround(reach, game.stage.byId.main);
  a.facing = 1;
  d.percent = 60;
  a.startMove('side');
  a.vx = vx0;
  const hit = stepUntil(game, eventOf(game, 'hit'));
  return { hit, d, game };
}

test('momentum: a running side strong slides in and launches harder; hitstun is the same', () => {
  const stand = sideStrongHit(0);
  const run = sideStrongHit(FIGHTER.runSpeed);
  assert.ok(stand.hit.momentum > 0, 'the lunge itself carries a little momentum');
  assert.ok(run.hit.momentum > stand.hit.momentum + 1, `running ${run.hit.momentum} vs standing ${stand.hit.momentum}`);
  assert.ok(run.hit.strength > stand.hit.strength + 1);
  // The bonus is exactly added on top of the move's own launch, which alone sets the hitstun.
  const base = launchSpeed(MOVES.side, 60 + MOVES.side.damage, { weight: FIGHTER.weight });
  near(run.hit.strength, base + run.hit.momentum, 'speed = base + momentum');
  assert.equal(run.d.hitstunFrames, hitstunFrames(base));
  assert.equal(stand.d.hitstunFrames, run.d.hitstunFrames);
});

test('momentum: off for moves with momentumMul 0 (the rising up special links)', () => {
  const game = new Game();
  const { fighter: a, dummy: d } = game;
  a.respawn(0, -300);
  d.respawn(0, -300);
  swing(a, 'uspecial');
  a.vy = -12;
  const events = [];
  resolveHits(game.fighters, events);
  const hit = events.find((e) => e.type === 'hit');
  assert.equal(hit.momentum, 0);
});

// --- Rally ----------------------------------------------------------------------------------

test('rally: each new attack in a combo multiplies the launch, up to the cap; hitstun does not scale', () => {
  const game = new Game();
  const { fighter: a, dummy: d } = game;
  a.respawn(0, -300);
  d.respawn(34, -300 + 11); // the jab's hitbox on the dummy's hurtbox
  const strengths = [];
  for (let n = 1; n <= 8; n++) {
    a.staleMoves.length = 0; // fresh every time: stale moves are tested on their own
    swing(a, 'jab');
    a.vx = a.vy = 0;
    const before = d.percent;
    const events = [];
    resolveHits(game.fighters, events);
    const hit = events.find((e) => e.type === 'hit');
    assert.ok(hit, `hit ${n} landed`);
    const base = launchSpeed(MOVES.jab, before + MOVES.jab.damage, { weight: FIGHTER.weight });
    const mul = Math.min(M.rallyMax, 1 + M.rallyStep * (n - 1));
    assert.equal(d.rally, n);
    assert.equal(hit.rally, n);
    near(hit.rallyMul, mul, `multiplier at x${n}`);
    near(hit.strength, base * mul, `launch at x${n}`);
    assert.equal(d.hitstunFrames, hitstunFrames(base), `hitstun at x${n} ignores the rally`);
    strengths.push(hit.strength);
    a.hitpause = d.hitpause = 0;
  }
  assert.equal(rallyMultiplier(100, M), M.rallyMax, 'capped');
  near(rallyMultiplier(3, M), 1 + 2 * M.rallyStep, 'x3');
});

test('rally: a multi-hit move counts once, and a projectile counts as its own attack', () => {
  const multi = {
    damage: 1,
    baseKnockback: 2,
    knockbackGrowth: 0,
    angle: 45,
    hitboxes: [
      { x: 30, y: -40, w: 40, h: 40, frames: [1, 2] },
      { x: 30, y: -40, w: 40, h: 40, frames: [2, 3], group: 1 },
    ],
    frames: 10,
    pose: 'punch',
  };
  const game = new Game({ moves: { ...MOVES, multi } });
  const { fighter: a, dummy: d } = game;
  a.respawn(0, -300);
  d.respawn(30, -300);
  a.startMove('multi');
  for (const f of [1, 2]) {
    a.stateFrame = f;
    resolveHits(game.fighters, []);
    a.hitpause = d.hitpause = 0;
  }
  assert.equal(d.rally, 1, 'both hits of one use: rally 1');
  a.startMove('multi');
  a.stateFrame = 1;
  resolveHits(game.fighters, []);
  assert.equal(d.rally, 2, 'a new use of the same move counts');
});

test('rally: resets once the fighter is back in control for rallyGraceFrames, and on respawn', () => {
  const { game, d } = launchedDummy({ y: -2, vy: 1, hitstun: 20 });
  d.rally = 3;
  d.rallyLast = 'x';
  // Still in hitstun: kept.
  for (let i = 0; i < 15; i++) game.step(NO_INPUT);
  assert.equal(d.state, 'hitstun');
  assert.equal(d.rally, 3);
  stepUntil(game, () => d.state !== 'hitstun');
  // A hit within the grace still joins the combo...
  for (let i = 1; i < M.rallyGraceFrames - 1; i++) game.step(NO_INPUT);
  assert.equal(d.rally, 3, 'kept through the grace');
  // ...and past it the combo is over.
  game.step(NO_INPUT);
  game.step(NO_INPUT);
  assert.equal(d.rally, 0, 'reset after the grace');
  d.rally = 4;
  d.respawn(0, -300);
  assert.equal(d.rally, 0, 'respawn resets');
});

// --- Splat ----------------------------------------------------------------------------------

/** The dummy launched into the main platform's left wall at `vx`. */
function intoWall(vx) {
  const main = new Game().stage.byId.main;
  return { ...launchedDummy({ x: main.left - hw - 2, y: 40, vx, hitstun: 60 }), main };
}

test('splat: a fast wall hit sticks, slides down slowly, then peels off tumbling', () => {
  const { game, d, main } = intoWall(12);
  const e = stepUntil(game, eventOf(game, 'splat'));
  assert.deepEqual([e.nx, e.ny], [-1, 0]);
  assert.ok(e.strength >= M.splatMinSpeed);
  assert.equal(d.x, main.left - hw, 'against the wall');
  assert.equal(d.splat, M.splatFrames);
  assert.equal(d.state, 'hitstun');
  const y0 = d.y;
  const frame0 = d.stateFrame;
  for (let i = 0; i < M.splatFrames - 1; i++) {
    game.step(NO_INPUT);
    assert.equal(d.x, main.left - hw, 'stuck');
    assert.equal(d.stateFrame, frame0, 'the hitstun clock waits');
    assert.ok(!game.events.some((ev) => ev.type === 'unsplat'));
  }
  near(d.y - y0, (M.splatFrames - 1) * M.splatSlide, 'slides down the wall slowly');
  game.step(NO_INPUT);
  assert.ok(game.events.some((ev) => ev.type === 'unsplat'), 'peels off');
  assert.equal(d.splat, 0);
  assert.equal(d.vx, -M.splatPeelSpeed, 'away from the wall');
  assert.equal(d.state, 'hitstun');
  assert.ok(d.hitstunFrames - d.stateFrame >= M.splatPeelStun, 'tumbles for a while longer');
});

test('splat: slower wall hits bounce as before, and only one splat per rally (then pinball)', () => {
  const slow = intoWall(M.splatMinSpeed - 1.5);
  stepUntil(slow.game, eventOf(slow.game, 'bounce'));
  assert.equal(slow.d.splat, 0);
  assert.ok(slow.d.vx < 0, 'bounced back');

  const { game, d } = intoWall(12);
  stepUntil(game, eventOf(game, 'unsplat'));
  d.vx = 12; // thrown back into the wall in the same combo
  const b = stepUntil(game, () => game.events.find((e) => e.type === 'bounce' || e.type === 'splat'));
  assert.equal(b.type, 'bounce', 'second wall hit of the rally bounces');
});

test('splat: a ceiling (the platform underside) splats too, and drops away after', () => {
  const main = new Game().stage.byId.main;
  const { game, d } = launchedDummy({ x: 0, y: main.bottom + FIGHTER.ecbHeight + 4, vy: -12 });
  const e = stepUntil(game, eventOf(game, 'splat'));
  assert.deepEqual([e.nx, e.ny], [0, 1]);
  const y = d.y;
  for (let i = 0; i < M.splatFrames - 1; i++) game.step(NO_INPUT);
  assert.equal(d.y, y, 'a ceiling splat does not slide');
  game.step(NO_INPUT);
  assert.ok(d.vy > 0, 'drops off');
});

test('splat: the stuck fighter is hittable, and the hit gets the splat bonus and knocks it off', () => {
  const { game, d, p } = intoWall(12);
  stepUntil(game, eventOf(game, 'splat'));
  game.step(NO_INPUT);
  // The player in the air beside it, jabbing (the jab pushes it back into the wall: it bounces).
  p.respawn(d.x - 34, d.y + 11);
  p.facing = 1;
  swing(p, 'jab');
  const percent = d.percent;
  const events = [];
  resolveHits(game.fighters, events);
  const hit = events.find((e) => e.type === 'hit');
  assert.ok(hit?.splatted, 'hit while splatted');
  const base = launchSpeed(MOVES.jab, percent + MOVES.jab.damage, { weight: FIGHTER.weight });
  near(hit.strength, base * M.splatHitMul * hit.rallyMul + hit.momentum, 'splat bonus');
  assert.equal(d.hitstunFrames, hitstunFrames(base), 'hitstun unaffected');
  assert.equal(d.splat, 0, 'knocked off the wall');
});

// --- Flail ----------------------------------------------------------------------------------

test('flail: a held direction bends a launch visibly, capped, without shortening hitstun', () => {
  const run = (frame) => {
    const { game, d } = launchedDummy({ x: 0, y: -600, vx: 6, vy: -10, hitstun: 50 });
    d.freeze(5);
    const xs = [];
    let ended = null;
    for (let i = 0; i < 80; i++) {
      game.step([NO_INPUT, frame]);
      xs.push({ x: d.x, vx: d.vx, vy: d.vy, frozen: d.frozen, flail: { ...d.flailDir } });
      if (ended === null && d.state !== 'hitstun') ended = i;
    }
    return { xs, ended, d };
  };
  const still = run(NO_INPUT);
  const back = run(input({ dirX: -1, dirY: -1 }));
  assert.equal(back.ended, still.ended, 'hitstun ends on the same step');
  for (let i = 0; i < 5; i++) assert.equal(back.xs[i].x, still.xs[i].x, 'nothing during hit-pause');
  let maxDev = 0;
  for (let i = 0; i < still.ended; i++) {
    maxDev = Math.max(maxDev, Math.abs(back.xs[i].vx - still.xs[i].vx), Math.abs(back.xs[i].vy - still.xs[i].vy));
  }
  assert.ok(maxDev > 0.5, `it does bend the launch (${maxDev})`);
  assert.ok(maxDev <= M.flailMax + 1e-9, `velocity deviation ${maxDev} within flailMax`);
  const posDev = Math.abs(back.xs[still.ended - 1].x - still.xs[still.ended - 1].x);
  assert.ok(posDev > 40 && posDev < 220, `position bent by ${posDev} wu`);
  assert.deepEqual(back.xs[10].flail, { x: -1, y: -1 }, 'flailDir recorded');
  assert.deepEqual(still.xs[10].flail, { x: 0, y: 0 });
});

test('flail: the CPU flails toward the stage centre on some decisions, and never presses buttons', () => {
  const brain = new CpuController({ seed: 3 });
  const { d, game } = launchedDummy({ x: 500, y: 100, vx: 5, hitstun: 300 });
  const frames = [];
  for (let i = 0; i < 80; i++) frames.push(brain.think(d, game.fighter, game.stage));
  assert.ok(frames.some((f) => f.dirX === -1), 'flails toward the centre');
  assert.ok(frames.some((f) => f.dirY === -1), 'and up when below the stage');
  assert.ok(frames.every((f) => f.dirX !== 1));
  assert.ok(frames.every((f) => !f.attack && !f.jump && !f.shield && !f.special));
});

// --- Determinism ----------------------------------------------------------------------------

test('determinism: a fight with momentum, rallies, splats and flails replays exactly and survives JSON', () => {
  const play = () => {
    const game = new Game({ opponent: 'cpu', cpuSeed: 7 });
    const log = [];
    for (let i = 0; i < 1500; i++) {
      const t = i % 50;
      const frame = input({
        dirX: t < 20 ? 1 : t < 30 ? -1 : 0,
        dirY: t > 40 ? 1 : 0,
        down: t > 40,
        downPressed: t === 41,
        attack: t % 7 === 0,
        attackPressed: t % 7 === 0,
        jump: t === 12,
        jumpPressed: t === 12,
      });
      game.step(frame);
      for (const e of game.events) if (['hit', 'splat', 'ko'].includes(e.type)) log.push(`${game.frame}:${e.type}:${e.rally ?? ''}:${e.momentum ?? ''}`);
    }
    return { game, log };
  };
  const a = play();
  const b = play();
  assert.ok(a.log.some((l) => l.includes(':hit:')), 'hits happened');
  assert.deepEqual(a.log, b.log);
  assert.equal(JSON.stringify(a.game), JSON.stringify(b.game));
  const copy = JSON.parse(JSON.stringify(a.game.fighters[1]));
  for (const key of ['rally', 'rallyLast', 'rallyFree', 'splat', 'splats', 'attackSeq']) assert.ok(key in copy, key);
  assert.deepEqual(Object.keys(copy.flailDir), ['x', 'y']);
});

test('a throw joins the rally (multiplier, no momentum) and its thrown body counts as that throw', async () => {
  const { startGrabHold } = await import('../js/combat.js');
  const game = new Game({ players: 2 });
  const [a, b] = game.fighters;
  const main = game.stage.byId.main;
  a.placeOnGround(-100, main);
  a.facing = 1;
  b.placeOnGround(-60, main);
  b.percent = 50;
  startGrabHold(a, b, []);
  // A rally already running on b (as if it never got control back).
  b.rally = 2;
  b.rallyLast = 'earlier';
  b.rallyFree = -1e9;
  a.vx = 9; // a running thrower gets no momentum bonus
  game.step([input({ dirX: 1 }), NO_INPUT]);
  const thrown = stepUntil(game, eventOf(game, 'throw'), [NO_INPUT, NO_INPUT], 80);
  assert.equal(thrown.rally, 3);
  near(thrown.rallyMul, rallyMultiplier(3, M), 'rally multiplier');
  assert.equal(thrown.momentum, 0);
  near(thrown.strength, launchSpeed(MOVES.fthrow, b.percent) * rallyMultiplier(3, M), 'launch × rally');
  assert.equal(b.rally, 3);
  assert.equal(b.bodyHit.key, b.rallyLast, 'the body carries the throw as its attack');
  // Hitstun still comes from the throw's own launch.
  assert.equal(b.hitstunFrames, hitstunFrames(launchSpeed(MOVES.fthrow, b.percent), undefined, MOVES.fthrow.hitstunMul ?? 1));
});
