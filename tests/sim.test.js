// Headless tests for the pure simulation modules. Run with `npm test` (or `node --test`).
import assert from 'node:assert/strict';
import test from 'node:test';

import { moveFrames } from '../js/combat.js';
import { FIGHTER, LOOP, MOVES, STEP_MS } from '../js/config.js';
import { Game } from '../js/game.js';
import { InputState } from '../js/input.js';
import { FixedStepper } from '../js/loop.js';

const NONE = Object.freeze({
  dirX: 0,
  down: false,
  jump: false,
  attack: false,
  downPressed: false,
  jumpPressed: false,
  attackPressed: false,
});
const input = (fields = {}) => ({ ...NONE, ...fields });
const PRESS_JUMP = input({ jump: true, jumpPressed: true });
const HOLD_JUMP = input({ jump: true });

const inputAt = (inp, i) => (typeof inp === 'function' ? inp(i) : inp);

function run(game, frames, inp = NONE) {
  for (let i = 0; i < frames; i++) game.step(inputAt(inp, i));
}

/** Step until pred(fighter) holds; returns the number of steps taken. */
function runUntil(game, pred, inp = NONE, limit = 600) {
  for (let i = 1; i <= limit; i++) {
    game.step(inputAt(inp, i));
    if (pred(game.fighter)) return i;
  }
  throw new Error(`condition not reached in ${limit} steps`);
}

const landedAfterJump = (f) => f.grounded && f.state !== 'jumpsquat';

/** Jump from the ground and return the apex height (wu above the starting feet position). */
function jumpHeight(firstInput, thenInput) {
  const game = new Game();
  const f = game.fighter;
  const startY = f.y;
  let minY = startY;
  game.step(firstInput);
  runUntil(
    game,
    (fi) => {
      minY = Math.min(minY, fi.y);
      return landedAfterJump(fi);
    },
    thenInput,
  );
  return startY - minY;
}

test('starts idle on the main platform and stays put with no input; so does the dummy', () => {
  const game = new Game();
  const f = game.fighter;
  const d = game.dummy;
  assert.equal(f.state, 'idle');
  assert.equal(f.groundId, 'main');
  assert.equal(d.groundId, 'main');
  run(game, 120);
  assert.equal(f.state, 'idle');
  assert.deepEqual([f.x, f.y, f.vx, f.vy], [0, 0, 0, 0]);
  assert.equal(d.state, 'idle');
  assert.deepEqual([d.x, d.y, d.facing, d.percent], [game.stage.dummySpawn.x, 0, -1, 0]);
});

test('running accelerates to run speed, turns around, and stops under friction', () => {
  const game = new Game();
  const f = game.fighter;
  game.step(input({ dirX: 1 }));
  assert.equal(f.state, 'run');
  assert.ok(Math.abs(f.vx - FIGHTER.runSpeed * FIGHTER.runBurst) < 1e-9, `run-start burst (vx ${f.vx})`);
  game.step(input({ dirX: 1 }));
  assert.ok(f.vx > FIGHTER.runSpeed * FIGHTER.runBurst && f.vx < FIGHTER.runSpeed, `still accelerating (vx ${f.vx})`);
  run(game, 10, input({ dirX: 1 }));
  assert.equal(f.vx, FIGHTER.runSpeed);
  assert.equal(f.facing, 1);
  game.step(input({ dirX: -1 }));
  assert.equal(f.facing, -1);
  assert.equal(f.vx, FIGHTER.runSpeed - FIGHTER.turnAccel);
  run(game, 30);
  assert.equal(f.vx, 0);
  assert.equal(f.state, 'idle');
});

test('jumpsquat lasts 4 grounded frames before takeoff', () => {
  const game = new Game();
  const f = game.fighter;
  game.step(PRESS_JUMP);
  assert.equal(f.state, 'jumpsquat');
  for (let i = 1; i < FIGHTER.jumpsquatFrames; i++) {
    game.step(HOLD_JUMP);
    assert.equal(f.state, 'jumpsquat', `crouching on frame ${i}`);
    assert.ok(f.grounded);
  }
  game.step(HOLD_JUMP);
  assert.equal(f.state, 'air');
  assert.equal(f.y, -FIGHTER.fullHopVelocity);
});

test('holding jump gives a full hop over the side platforms; a tap gives a short hop', () => {
  const sidePlatform = -new Game().stage.byId.left.top; // 140 wu up
  const full = jumpHeight(PRESS_JUMP, HOLD_JUMP);
  const tap = jumpHeight(input({ jumpPressed: true }), NONE); // released before the first step
  const releasedEarly = jumpHeight(PRESS_JUMP, (i) => (i === 1 ? HOLD_JUMP : NONE));
  assert.ok(full > sidePlatform + 20, `full hop ${full} clears ${sidePlatform}`);
  assert.ok(full > 200 && full < 220, `full hop ${full} ≈ 208`);
  assert.ok(tap < sidePlatform - 40, `short hop ${tap} stays well under ${sidePlatform}`);
  assert.equal(releasedEarly, tap);
});

test('exactly one double jump, restored on landing', () => {
  const game = new Game();
  const f = game.fighter;
  game.step(PRESS_JUMP);
  runUntil(game, (fi) => fi.state === 'air', HOLD_JUMP);
  run(game, 5, HOLD_JUMP);
  game.step(input({ jump: true, jumpPressed: true, dirX: -1 }));
  assert.equal(f.vy, -FIGHTER.doubleJumpVelocity);
  assert.equal(f.vx, -FIGHTER.doubleJumpDriftSpeed, 'double jump redirects toward the held side');
  assert.equal(f.airJumpsLeft, 0);
  run(game, 3);
  const vyBefore = f.vy;
  game.step(PRESS_JUMP);
  assert.equal(f.vy, vyBefore + FIGHTER.gravity, 'no third jump');
  runUntil(game, (fi) => fi.grounded);
  assert.equal(f.airJumpsLeft, FIGHTER.airJumps);
});

test('jumps up through a pass-through platform and lands on top of it', () => {
  const game = new Game();
  const f = game.fighter;
  f.placeOnGround(180, game.stage.byId.main);
  game.step(PRESS_JUMP);
  runUntil(game, landedAfterJump, HOLD_JUMP);
  assert.equal(f.groundId, 'right');
  assert.equal(f.y, game.stage.byId.right.top);
});

test('a down press drops through a pass-through platform; just holding down does not', () => {
  const game = new Game();
  const f = game.fighter;
  f.placeOnGround(180, game.stage.byId.right);
  run(game, 30, input({ down: true }));
  assert.equal(f.groundId, 'right');
  game.step(input({ down: true, downPressed: true }));
  assert.equal(f.state, 'air');
  runUntil(game, (fi) => fi.grounded);
  assert.equal(f.groundId, 'main');
});

test('down on the solid main platform does nothing', () => {
  const game = new Game();
  const f = game.fighter;
  game.step(input({ down: true, downPressed: true }));
  run(game, 10, input({ down: true }));
  assert.equal(f.groundId, 'main');
  assert.equal(f.y, 0);
});

test('the main platform is solid from the side and from below', () => {
  const game = new Game();
  const f = game.fighter;
  const main = game.stage.byId.main;
  const hw = FIGHTER.ecbWidth / 2;

  // Beside the left wall, below its top, moving right into it.
  f.respawn(main.left - hw - 5, 30);
  f.vx = 5;
  run(game, 6, input({ dirX: 1 }));
  assert.equal(f.x, main.left - hw);
  assert.equal(f.vx, 0);

  // Underneath, moving up into it.
  f.respawn(0, 200);
  f.vy = -16;
  let highestHead = Infinity;
  for (let i = 0; i < 20; i++) {
    game.step(NONE);
    highestHead = Math.min(highestHead, f.y - FIGHTER.ecbHeight);
  }
  assert.equal(highestHead, main.bottom, 'head stops at the underside');
});

test('walking off the edge keeps the air jump; falling out of the blast zone respawns', () => {
  const game = new Game();
  const f = game.fighter;
  const main = game.stage.byId.main;
  runUntil(game, (fi) => !fi.grounded, input({ dirX: 1 }));
  assert.equal(f.state, 'air');
  assert.equal(f.airJumpsLeft, FIGHTER.airJumps);
  assert.ok(f.x - FIGHTER.ecbWidth / 2 >= main.right, 'leaves the ground only once past the edge');

  runUntil(game, () => game.events.some((e) => e.type === 'respawn'), input({ dirX: 1 }));
  assert.deepEqual([f.x, f.y, f.prevX, f.prevY], [0, -320, 0, -320]);
  runUntil(game, (fi) => fi.grounded);
  assert.equal(f.groundId, 'main');
});

test('jab: hitbox in front on exactly its active frames, no running during it', () => {
  const game = new Game();
  const f = game.fighter;
  const { startup, active } = MOVES.jab;
  const activeFrames = [];
  game.step(input({ attack: true, attackPressed: true }));
  assert.equal(f.moveId, FIGHTER.moveset.jab);
  for (let i = 0; i < moveFrames(MOVES.jab); i++) {
    if (i > 0) game.step(input({ dirX: 1 }));
    assert.equal(f.state, 'attack', `attack frame ${i}`);
    const box = f.hitboxRect();
    if (box) {
      activeFrames.push(i);
      assert.ok(box.left > f.x, 'hitbox is in front of a right-facing fighter');
    }
  }
  assert.deepEqual(
    activeFrames,
    Array.from({ length: active }, (_, i) => startup + i),
  );
  assert.equal(f.x, 0);
  game.step(input({ dirX: 1 }));
  assert.equal(f.state, 'run');
});

test('attack in the air is the neutral aerial; it keeps falling and landing cancels it', () => {
  const game = new Game();
  const f = game.fighter;
  game.step(PRESS_JUMP);
  runUntil(game, (fi) => fi.state === 'air' && fi.vy > 0); // short hop, now descending
  game.step(input({ attack: true, attackPressed: true }));
  assert.equal(f.state, 'attack');
  assert.equal(f.moveId, FIGHTER.moveset.nair);
  assert.ok(f.attackAerial);
  const steps = runUntil(game, (fi) => fi.grounded);
  assert.ok(steps < moveFrames(MOVES.nair) - 1, 'landed before the aerial would have ended');
  assert.equal(f.state, 'landing', 'landing cancels it into its landing lag');
  assert.equal(f.landingFrames, MOVES.nair.landingLag);
  run(game, MOVES.nair.landingLag);
  assert.equal(f.state, 'idle');
});

test('a jump pressed a few frames before landing comes out on landing', () => {
  // Full hop, double jump on frame 10, then fall with no air jumps left.
  const script = (i, extraPressAt) => {
    if (i === 0 || i === 10) return PRESS_JUMP;
    if (i < 10) return HOLD_JUMP;
    return i === extraPressAt ? input({ jumpPressed: true }) : NONE;
  };
  const landingStep = (extraPressAt) => {
    const game = new Game();
    for (let i = 0; i < 300; i++) {
      game.step(script(i, extraPressAt));
      if (i > FIGHTER.jumpsquatFrames && game.fighter.grounded) return { game, i };
    }
    throw new Error('never landed');
  };
  const { i: land } = landingStep(-1);

  // Landing from a fall has a short landing lag; the press waits it out.
  const buffered = landingStep(land - 3).game;
  assert.equal(buffered.fighter.state, 'landing');
  run(buffered, FIGHTER.landFrames);
  assert.equal(buffered.fighter.state, 'jumpsquat');

  const tooEarly = landingStep(land - 8).game;
  run(tooEarly, FIGHTER.landFrames);
  assert.equal(tooEarly.fighter.state, 'idle');
});

test('InputState: a press shorter than one step is still seen, exactly once', () => {
  const s = new InputState();
  s.set('keyboard', 'jump', true);
  s.set('keyboard', 'jump', false);
  const first = s.sample();
  assert.equal(first.jumpPressed, true);
  assert.equal(first.jump, false);
  assert.equal(s.sample().jumpPressed, false);
});

test('InputState: held is one press, sources merge, last-pressed direction wins', () => {
  const s = new InputState();
  s.set('keyboard', 'jump', true);
  assert.equal(s.sample().jumpPressed, true);
  assert.equal(s.sample().jumpPressed, false);
  s.set('touch', 'jump', true); // already held by the keyboard: not a new press
  s.set('keyboard', 'jump', false);
  let frame = s.sample();
  assert.equal(frame.jump, true);
  assert.equal(frame.jumpPressed, false);

  s.set('touch', 'left', true);
  s.set('keyboard', 'right', true);
  assert.equal(s.sample().dirX, 1);
  s.set('keyboard', 'right', false);
  assert.equal(s.sample().dirX, -1);

  s.releaseSource('touch');
  frame = s.sample();
  assert.equal(frame.dirX, 0);
  assert.equal(frame.jump, false);
});

test('random play is deterministic and never ends up inside the solid platform', () => {
  const play = () => {
    const game = new Game();
    const main = game.stage.byId.main;
    let seed = 12345;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 5000; i++) {
      const r = rand();
      game.step({
        dirX: r < 0.35 ? -1 : r < 0.7 ? 1 : 0,
        down: false,
        jump: rand() < 0.4,
        attack: false,
        downPressed: rand() < 0.03,
        jumpPressed: rand() < 0.08,
        attackPressed: rand() < 0.04,
      });
      for (const f of game.fighters) {
        assert.ok(!f.overlaps(main), `${f.id} inside the main platform at step ${i}`);
      }
    }
    return JSON.stringify(game);
  };
  assert.equal(play(), play());
});

test('FixedStepper: 60 Hz with jitter runs exactly one step per frame', () => {
  const s = new FixedStepper();
  for (let i = 0; i < 600; i++) {
    assert.equal(s.advance(1000 / 60 + (i % 2 ? 0.6 : -0.6)), 1, `frame ${i}`);
  }
});

test('FixedStepper: 30 Hz runs two steps per frame, 120 Hz one every other frame', () => {
  const s30 = new FixedStepper();
  for (let i = 0; i < 60; i++) assert.equal(s30.advance(1000 / 30), 2);

  const s120 = new FixedStepper();
  const pattern = [];
  for (let i = 0; i < 240; i++) pattern.push(s120.advance(1000 / 120));
  assert.equal(pattern.reduce((a, b) => a + b), 120);
  assert.ok(pattern.every((n) => n <= 1));
  assert.equal(new FixedStepper().advance(1000 / 120), 0);
});

/** Feed it pictures `ms(i)` apart; per picture: the steps run, and the time (in steps) the picture shows. */
function pictures(stepper, ms, n = 400) {
  const out = [];
  let ran = 0;
  for (let i = 0; i < n; i++) {
    const steps = stepper.advance(ms(i));
    ran += steps;
    out.push({ steps, shows: ran - 1 + stepper.alpha, newest: ran, alpha: stepper.alpha });
  }
  return out;
}

test('FixedStepper: on a 60 Hz screen every picture shows the newest state', () => {
  const clocks = {
    'even': () => 1000 / 60,
    'jittery': (i) => 1000 / 60 + (i % 2 ? 0.6 : -0.6),
    '59.94 Hz': () => 1000 / 59.94,
    'whole milliseconds (Safari)': (i) => Math.round(((i + 1) * 1000) / 60) - Math.round((i * 1000) / 60),
  };
  for (const [name, ms] of Object.entries(clocks)) {
    for (const p of pictures(new FixedStepper(), ms).slice(30)) {
      assert.equal(p.steps, 1, name);
      assert.equal(p.shows, p.newest, name);
    }
  }
});

test('FixedStepper: at 120 and 240 Hz the pictures of a step are even, and the last shows the newest state', () => {
  for (const [hz, each] of [[120, 2], [240, 4]]) {
    const all = pictures(new FixedStepper(), () => 1000 / hz).slice(40);
    all.slice(1).forEach((p, i) => assert.ok(Math.abs(p.shows - all[i].shows - 1 / each) < 1e-9));
    for (const p of all) if (p.steps) assert.ok(Math.abs(p.alpha - 1 / each) < 1e-9, 'a step is on its way to the screen at once');
  }
});

test('FixedStepper: a picture the machine missed is made up for', () => {
  const all = pictures(new FixedStepper(), (i) => (i % 10 ? 1 : 2) * (1000 / 60)).slice(40);
  assert.ok(all.every((p) => p.shows === p.newest));
  assert.ok(all.some((p) => p.steps === 2));
});

test('FixedStepper: other screens, and online matches, go by the clock', () => {
  const clocks = { 144: () => 1000 / 144, 75: () => 1000 / 75, 50: () => 20, 'anyhow': (i) => 10 + 20 * (((i * 7919) % 101) / 101) };
  for (const [name, ms] of Object.entries(clocks)) {
    const s = new FixedStepper();
    const all = pictures(s, ms, 600);
    assert.equal(s.rate, 0, name);
    const real = all.reduce((sum, _, i) => sum + ms(i), 0) / STEP_MS;
    assert.ok(Math.abs(all.at(-1).newest - real) < 1.1, `${name}: ${all.at(-1).newest} steps in ${real} steps' time`);
  }
  // 59.94 Hz: an online match runs the step a 60 Hz one would have, now and then two at once.
  const online = new FixedStepper({ follow: false });
  const steps = pictures(online, () => 1000 / 59.94, 6000).reduce((n, p) => n + p.steps, 0);
  assert.ok(Math.abs(steps - 6006) <= 1, `${steps}`);
});

test('FixedStepper: from following the screen to the clock nothing jumps', () => {
  const s = new FixedStepper();
  const before = pictures(s, () => 1000 / 60, 60).at(-1);
  assert.equal(s.rate, 1);
  s.follow = false; // an online match begins
  const after = pictures(s, () => 1000 / 60, 3);
  assert.equal(s.rate, 0);
  assert.ok(Math.abs(after[0].shows + before.newest - before.shows - 1) < 0.1, 'on by one step');
});

test('FixedStepper: alpha tracks the partial step; long stalls are clamped', () => {
  const s = new FixedStepper();
  s.advance(STEP_MS / 2);
  assert.ok(Math.abs(s.alpha - 0.5) < 1e-9);
  const steps = s.advance(5000);
  assert.ok(steps <= Math.ceil(LOOP.maxFrameMs / STEP_MS), `${steps} steps after a 5 s stall`);
  assert.ok(s.alpha >= 0 && s.alpha <= 1);
  assert.equal(s.advance(-3), 0);
  assert.equal(s.advance(Number.NaN), 0);
});
