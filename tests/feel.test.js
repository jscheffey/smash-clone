// How moving and hitting feel, as rules: stops and turns are short, letting go in the air stops you,
// a landing keeps a run going, a tapped jump is a short hop, ▼ is remembered; and a hit freezes both by
// how heavy it was, and a hard launch starts with a snap along the same path.
import assert from 'node:assert/strict';
import test from 'node:test';

import { hitpauseFrames, shotpauseFrames, snapSteps } from '../js/combat.js';
import { CHARACTERS, COMBAT, ROSTER } from '../js/config.js';
import { SITE_ROSTER } from '../js/demolition/match.js';
import { pacedCharacter, paceOf } from '../js/demolition/pace.js';
import { Fighter } from '../js/fighter.js';
import { Game } from '../js/game.js';
import { InputState, NO_INPUT } from '../js/input.js';
import { createStage } from '../js/stage.js';

/** Everybody as the 2D game has them, and as the breakable stages do at their default pace. */
const EVERYBODY = [
  ...ROSTER.map((key) => [key, CHARACTERS[key]]),
  ...SITE_ROSTER.map((key) => [`${key} (slower)`, pacedCharacter(CHARACTERS[key], paceOf('slower'))]),
];

/** One fighter on the main platform, played through an InputState like the page does. */
function playing(params, x = -200) {
  const stage = createStage();
  const f = new Fighter({ character: params });
  f.placeOnGround(x, stage.byId.main);
  f.facing = 1;
  const input = new InputState();
  /** `n` steps with exactly these keys held; `each` sees the fighter after every one. */
  const hold = (keys, n, each = () => {}) => {
    for (const a of ['left', 'right', 'up', 'down', 'jump', 'attack', 'special', 'shield']) input.set('kb', a, keys.includes(a));
    for (let i = 1; i <= n; i++) {
      f.step(input.sample(), stage);
      if (each(f, i) === false) return i;
    }
    return n;
  };
  return { f, stage, hold };
}

test('letting go of a run stops it: within 7 steps, and about half a body', () => {
  for (const [name, params] of EVERYBODY) {
    const { f, hold } = playing(params);
    hold(['right'], 24);
    assert.ok(f.vx > params.runSpeed * 0.95, name);
    const from = f.x;
    const steps = hold([], 20, () => f.vx !== 0);
    assert.ok(steps <= 7, `${name} took ${steps} steps`);
    assert.ok(f.x - from <= params.hurtbox.w * 0.55, `${name} slid ${(f.x - from).toFixed(1)} wu`);
  }
});

test('turning round at a run: going the other way within 3 steps, at speed within 8', () => {
  for (const [name, params] of EVERYBODY) {
    const { f, hold } = playing(params, 0);
    hold(['right'], 24);
    const turned = hold(['left'], 20, () => !(f.vx < 0));
    assert.ok(turned <= 4, `${name} turned after ${turned}`);
    const quick = turned + hold(['left'], 20, () => !(f.vx < -0.9 * params.runSpeed));
    assert.ok(quick <= 9, `${name} at speed after ${quick}`);
  }
});

test('in the air, letting go of the direction pulls up; sent flying, or in the middle of a move, it does not', () => {
  for (const [name, params] of EVERYBODY) {
    const { f, hold } = playing(params);
    hold(['right'], 20);
    hold(['right', 'jump'], 12);
    const fast = f.vx;
    assert.ok(!f.grounded && fast > 0, name);
    const steps = hold(['jump'], 40, () => f.vx > fast / 2);
    assert.ok(steps <= 13, `${name} took ${steps} steps to lose half its speed`);
  }
  // Launched: the flight is the blow's, whatever is held or let go.
  const { f, hold } = playing(CHARACTERS.brawler, 0);
  f.applyHit({ vx: 8, vy: -9, hitstun: 6, facing: -1 });
  hold([], 6);
  assert.equal(f.state, 'air', 'back in control');
  const vx = f.vx;
  hold([], 5);
  assert.ok(f.vx > vx - 5 * CHARACTERS.brawler.airFriction - 1e-9, 'still flying');
  // An aerial keeps its drift, so that it still lands where it was aimed.
  const other = playing(CHARACTERS.brawler);
  other.hold(['right'], 20);
  other.hold(['right', 'jump'], 12);
  other.hold(['attack', 'jump'], 1);
  assert.equal(other.f.state, 'attack');
  const going = other.f.vx;
  other.hold(['jump'], 6);
  assert.ok(other.f.vx > going - 6 * CHARACTERS.brawler.airFriction - 1e-9);
});

test('a jump at a run lands running, and lands standing if the direction is let go', () => {
  for (const [name, params] of EVERYBODY) {
    for (const held of [['right'], []]) {
      const { f, hold } = playing(params, -300);
      hold(['right'], 8);
      hold(['right', 'jump'], 6);
      hold(['right'], 80, () => !f.grounded);
      assert.equal(f.state, 'landing', name);
      hold(held, 3);
      if (held.length) assert.ok(f.vx > 0.85 * params.runSpeed, `${name} came down to ${f.vx.toFixed(1)}`);
      else assert.ok(f.vx < 0.65 * params.runSpeed, `${name} still doing ${f.vx.toFixed(1)}`);
    }
  }
});

/** How high and how long a jump is with the button held `n` steps; `down` presses ▼ on that step. */
function jump(params, n, down = Infinity) {
  const { f, hold } = playing(params, 0);
  let top = 0;
  const steps = hold(['jump'], 1) + hold(['jump'], n - 1);
  const more = hold([], 200, (_, i) => {
    top = Math.min(top, f.y);
    if (i + steps === down) return false;
    return !f.grounded || i < 8;
  });
  if (more + steps < down) return { height: -top, steps: steps + more };
  const rest = hold(['down'], 1) + hold([], 200, () => ((top = Math.min(top, f.y)), !f.grounded));
  return { height: -top, steps: down + rest };
}

test('a quick tap is a short hop even if it is let go a little late, and holding jump floats', () => {
  for (const [name, params] of EVERYBODY) {
    const squat = params.jumpsquatFrames;
    const hop = jump(params, 1).height;
    const late = jump(params, squat + params.tapFrames).height;
    const full = jump(params, squat + 6).height;
    assert.ok(Math.abs(late - hop) < 0.1 * full, `${name}: tapped ${hop.toFixed(0)}, a little late ${late.toFixed(0)}, full ${full.toFixed(0)}`);
    assert.ok(full > 1.8 * hop, name);
    assert.ok(jump(params, 90).steps >= jump(params, squat + 6).steps + 2, `${name}: held, it comes down slower`);
  }
});

test('letting go of jump never cuts a double jump or an aerial short', () => {
  const p = CHARACTERS.brawler;
  const { f, hold } = playing(p, 0);
  hold(['jump'], p.jumpsquatFrames + 1);
  hold([], 8);
  hold(['jump'], 1);
  assert.equal(f.airJumpsLeft, 0, 'the double jump');
  const vy = f.vy;
  hold([], 1);
  assert.ok(Math.abs(f.vy - (vy + p.gravity)) < 1e-9, 'let go at once, it still goes all the way');
});

test('a ▼ pressed on the way up is a fast fall from the top', () => {
  for (const [name, params] of EVERYBODY) {
    const { f, hold } = playing(params, 0);
    hold(['jump'], params.jumpsquatFrames + 8);
    hold([], 60, () => f.vy < -3 * params.gravity); // almost at the top
    assert.ok(f.vy < 0, name);
    hold(['down'], 1);
    assert.equal(f.fastFalling, false, `${name}: not before the top`);
    hold([], 5);
    assert.ok(f.fastFalling, `${name}: from the top`);
  }
});

test('falling with no floor below, or sent flying, is no quicker than it was: getting back is as easy', () => {
  const p = CHARACTERS.brawler;
  const after = (set) => {
    const { f, hold } = playing(p, 0);
    set(f);
    hold([], 10);
    return f.vy;
  };
  const plain = 10 * p.gravity;
  assert.ok(Math.abs(after((f) => f.respawn(2000, -400)) - plain) < 1e-6, 'off the stage');
  assert.ok(after((f) => f.respawn(0, -400)) > plain + 1, 'over the stage');
  const launched = after((f) => {
    f.respawn(0, -400);
    f.launched = true;
  });
  assert.ok(Math.abs(launched - plain) < 1e-6, 'sent flying');
});

// ---- Hits ------------------------------------------------------------------------------------------

test('a hit freezes both by what it did and how hard it launches; a jab a blink, never more than hitpauseMax', () => {
  assert.ok(hitpauseFrames(4, COMBAT, 3) <= 6, 'a jab');
  assert.ok(hitpauseFrames(12, COMBAT, 9) >= 8 && hitpauseFrames(12, COMBAT, 9) <= 10, 'an ordinary one');
  assert.equal(hitpauseFrames(40, COMBAT, 25), COMBAT.hitpauseMax);
  assert.ok(COMBAT.hitpauseMax <= 18, 'nobody should sit and wait');
  for (let d = 1; d < 25; d++) assert.ok(hitpauseFrames(10, COMBAT, d) >= hitpauseFrames(10, COMBAT, d - 1));

  const game = new Game({ opponent: 'dummy' });
  const [p, d] = [game.fighter, game.dummy];
  p.placeOnGround(d.x - 50, game.stage.byId.main);
  p.facing = 1;
  let hit = null;
  for (let i = 0; i < 40 && !hit; i++) {
    game.step(i ? NO_INPUT : { ...NO_INPUT, attack: true, attackPressed: true, dirX: 1, right: true });
    hit = game.events.find((e) => e.type === 'hit');
  }
  assert.ok(hit.damage > 0);
  assert.equal(hit.pause, hitpauseFrames(hit.strength, COMBAT, hit.damage));
  assert.equal(p.hitpause, hit.pause);
  assert.equal(d.hitpause, hit.pause, 'the same for both, so neither gains time by it');
});

test('a shot freezes whoever it hits for no longer than it did: it gives nobody time', () => {
  for (const speed of [3, 6, 10, 18]) assert.equal(shotpauseFrames(speed), Math.min(COMBAT.hitpauseMax, Math.floor(2 + speed * 0.4)));
});

/** Where a launch at `speed` has got to after each step, from the main platform's middle, up and to the right. */
function flight(speed, snap, steps = 60) {
  const stage = createStage('arena');
  const f = new Fighter({ character: 'brawler' });
  f.placeOnGround(-100, stage.byId.main);
  f.applyHit({ vx: speed * 0.7, vy: -speed * 0.7, hitstun: 90, facing: -1, snap });
  return Array.from({ length: steps }, () => {
    f.step(NO_INPUT, stage);
    return [f.x, f.y];
  });
}

test('a hard launch starts with a snap: twice as far at first, along the same path', () => {
  const speed = 22;
  const n = snapSteps(speed);
  assert.equal(n, 5);
  assert.equal(snapSteps(12), 0, 'an ordinary one does not');
  assert.equal(snapSteps(99), COMBAT.snapMax);
  const [plain, snapped] = [flight(speed, 0), flight(speed, n)];
  for (let i = 0; i < 40; i++) {
    const at = i < n ? 2 * i + 1 : i + n;
    assert.deepEqual(snapped[i], plain[at], `step ${i}`);
  }
});

test('a snap ends where the body does: at a bounce, a splat, or back in control', () => {
  const stage = createStage('arena');
  const f = new Fighter({ character: 'brawler' });
  f.respawn(0, -30);
  f.applyHit({ vx: 0, vy: 20, hitstun: 60, facing: 1, snap: 6 });
  f.step(NO_INPUT, stage);
  f.step(NO_INPUT, stage);
  assert.ok(f.vy < 0, 'off the floor again');
  assert.equal(f.snap, 0);
  const g = new Fighter({ character: 'brawler' });
  g.respawn(0, -300);
  g.applyHit({ vx: 5, vy: -5, hitstun: 4, facing: 1, snap: 6 });
  for (let i = 0; i < 4; i++) g.step(NO_INPUT, stage);
  assert.equal(g.state, 'air');
  assert.equal(g.snap, 0);
});
