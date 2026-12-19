// Ledges: auto grab, hang, climb, getup attack, ledge jump, let go, regrab rules, one per ledge.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CHARACTERS, FIGHTER, makeCharacter } from '../js/config.js';
import { Fighter } from '../js/fighter.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });
const LEFT = input({ dirX: -1 });
const RIGHT = input({ dirX: 1 });
const DOWN = input({ dirY: 1, down: true, downPressed: true });
const JUMP = input({ jump: true, jumpPressed: true });
const ATTACK = input({ attack: true, attackPressed: true });

/** A lone fighter dropped beside the right ledge (x 360, y 0), facing it, falling. */
function nearRightLedge({ x = 390, y = -60, facing = -1, character } = {}) {
  const game = new Game({ opponent: null, ...(character && { characters: [character] }) });
  const f = game.fighter;
  f.respawn(x, y);
  f.facing = facing;
  return { game, f, ledge: game.stage.ledges.find((l) => l.id === 'mainRight') };
}

/** Step with `frame` until pred() or n steps; returns the steps taken or -1. */
function stepUntil(game, pred, frame = NO_INPUT, n = 200) {
  for (let i = 1; i <= n; i++) {
    game.step(frame);
    if (pred()) return i;
  }
  return -1;
}

const grabbed = (f) => () => f.state === 'ledge';
const events = (game, type) => game.events.filter((e) => e.type === type);

test('the stage has a ledge at each top corner of the main platform', () => {
  const { game } = nearRightLedge();
  const main = game.stage.byId.main;
  assert.deepEqual(
    game.stage.ledges.map((l) => [l.x, l.y, l.side, l.surfaceId]),
    [
      [main.left, main.top, -1, 'main'],
      [main.right, main.top, 1, 'main'],
    ],
  );
});

test('falling past a ledge while facing it grabs it: hanging below the edge, intangible, jumps back', () => {
  const { game, f, ledge } = nearRightLedge();
  f.airJumpsLeft = 0;
  f.airDodgeUsed = true;
  let grab = null;
  stepUntil(game, () => (grab = events(game, 'ledgegrab')[0]));
  assert.ok(grab, 'never grabbed');
  assert.equal(grab.ledge, 'mainRight');
  assert.equal(grab.fresh, true);
  assert.equal(f.state, 'ledge');
  assert.equal(f.ledgeId, 'mainRight');
  assert.equal(f.facing, -1, 'faces the stage');
  assert.equal(f.x, ledge.x + FIGHTER.ecbWidth / 2, 'just outside the wall');
  assert.equal(f.y, ledge.y + Math.round(FIGHTER.ledgeHang * FIGHTER.ecbHeight), 'hanging below the edge');
  assert.equal(f.airJumpsLeft, FIGHTER.airJumps);
  assert.equal(f.airDodgeUsed, false);
  assert.ok(f.intangible);
  // Holds still, intangible for ledgeIntangible frames from the grab.
  for (let i = 1; i < FIGHTER.ledgeIntangible; i++) {
    game.step(NO_INPUT);
    assert.ok(f.intangible, `intangible on hang frame ${i}`);
  }
  game.step(NO_INPUT);
  assert.equal(f.intangible, false);
  assert.equal(f.state, 'ledge');
  assert.equal(f.vy, 0);
});

test('no grab facing away (unless helpless), while rising, or in hitstun', () => {
  {
    const { game, f } = nearRightLedge({ facing: 1 });
    assert.equal(stepUntil(game, grabbed(f), NO_INPUT, 60), -1, 'grabbed facing away');
  }
  {
    const { game, f } = nearRightLedge({ facing: 1 });
    f.setState('helpless');
    assert.ok(stepUntil(game, grabbed(f), NO_INPUT, 60) > 0, 'helpless grabs facing either way');
    assert.equal(f.facing, -1, 'and turns to face the stage');
  }
  {
    // Rising past the ledge.
    const { game, f } = nearRightLedge({ y: 120 });
    f.vy = -14;
    let grabbedRising = false;
    for (let i = 0; i < 12; i++) {
      game.step(NO_INPUT);
      if (f.state === 'ledge' && f.vy < 0) grabbedRising = true;
      if (f.vy >= 0) break;
    }
    assert.equal(grabbedRising, false);
  }
  {
    const { game, f } = nearRightLedge();
    f.applyHit({ vx: 0, vy: 0, hitstun: 200, facing: -1 });
    assert.equal(stepUntil(game, grabbed(f), NO_INPUT, 60), -1, 'grabbed in hitstun');
  }
});

test('the grab box scales with the collision box: a big character grabs and hangs to match', () => {
  const big = makeCharacter(CHARACTERS.brawler, { ecbWidth: 44, ecbHeight: 120 });
  const f = new Fighter({ character: big });
  const box = f.ledgeGrabBox;
  assert.equal(box.y, FIGHTER.ledgeGrabScale.y * 120);
  assert.equal(box.w, FIGHTER.ledgeGrabScale.w * 44);
  const { game, f: g, ledge } = nearRightLedge({ x: 410, y: -100, character: big });
  assert.ok(stepUntil(game, grabbed(g)) > 0, 'never grabbed');
  assert.equal(g.x, ledge.x + 22);
  assert.equal(g.y, ledge.y + Math.round(FIGHTER.ledgeHang * 120));
  // The hands (the grab box) cover the ledge point while hanging.
  const r = g.ledgeGrabRect();
  assert.ok(ledge.x >= r.left && ledge.x <= r.right && ledge.y >= r.top && ledge.y <= r.bottom);
  // An absolute ledgeGrab box overrides the scale.
  const custom = new Fighter({ character: makeCharacter(CHARACTERS.brawler, { ledgeGrab: { x: 1, y: -2, w: 3, h: 4 } }) });
  assert.deepEqual(custom.ledgeGrabBox, { x: 1, y: -2, w: 3, h: 4 });
});

test('climb: toward the stage climbs up (intangible at first) and ends standing on the edge', () => {
  const { game, f, ledge } = nearRightLedge();
  stepUntil(game, grabbed(f));
  // Input is ignored for ledgeActDelay frames.
  for (let i = 1; i < FIGHTER.ledgeActDelay; i++) game.step(LEFT);
  assert.equal(f.state, 'ledge');
  game.step(LEFT);
  assert.equal(f.state, 'ledgeclimb');
  assert.equal(events(game, 'ledgeclimb').length, 1);
  assert.ok(f.intangible);
  let frames = 1;
  while (f.state === 'ledgeclimb' && frames < 100) {
    game.step(NO_INPUT);
    frames++;
    if (frames === FIGHTER.ledgeClimbIntangible + 1) assert.equal(f.intangible, false, 'intangibility ends');
  }
  // Standing (grounded) on climb frame ledgeClimbFrames, idle on the next.
  assert.equal(frames, FIGHTER.ledgeClimbFrames + 2, 'climb length (then hands over to idle)');
  assert.equal(f.state, 'idle');
  assert.equal(f.groundId, 'main');
  assert.equal(f.y, ledge.y);
  assert.ok(f.x < ledge.x - FIGHTER.ecbWidth / 2, 'standing on the stage');
});

test('up (without a jump press) also climbs; jump is a ledge jump with a regrab cooldown', () => {
  {
    const { game, f } = nearRightLedge();
    stepUntil(game, grabbed(f));
    stepUntil(game, () => f.state === 'ledgeclimb', input({ dirY: -1, up: true }), 20);
    assert.equal(f.state, 'ledgeclimb');
  }
  const { game, f } = nearRightLedge();
  stepUntil(game, grabbed(f));
  for (let i = 0; i < FIGHTER.ledgeActDelay; i++) game.step(NO_INPUT);
  game.step(JUMP);
  assert.equal(f.state, 'air');
  assert.ok(f.vy < -10, 'jumps up');
  assert.equal(f.airJumpsLeft, FIGHTER.airJumps, 'the double jump is still there');
  assert.ok(f.ledgeRegrab > 0);
  // It rises past the edge and, drifting in, lands on the stage.
  assert.ok(stepUntil(game, () => f.grounded, LEFT, 120) > 0);
  assert.equal(f.groundId, 'main');
});

test('a press during the grab delay is kept and comes out once the fighter can act', () => {
  const { game, f } = nearRightLedge();
  stepUntil(game, grabbed(f));
  game.step(JUMP);
  stepUntil(game, () => f.state !== 'ledge', NO_INPUT, FIGHTER.ledgeActDelay + 2);
  assert.equal(f.state, 'air');
  assert.ok(f.vy < 0, 'the buffered jump came out');
});

test('attack: the getup attack from standing on the edge, intangible while it gets up', () => {
  const { game, f, ledge } = nearRightLedge();
  stepUntil(game, grabbed(f));
  for (let i = 0; i < FIGHTER.ledgeActDelay; i++) game.step(NO_INPUT);
  game.step(ATTACK);
  assert.equal(f.state, 'attack');
  assert.equal(f.moveId, 'ledgeAttack');
  assert.equal(f.groundId, 'main');
  assert.ok(f.x < ledge.x, 'on the stage');
  assert.ok(events(game, 'ledgeclimb').some((e) => e.attack));
  assert.ok(f.intangible);
  const move = f.moves.ledgeAttack;
  stepUntil(game, () => f.stateFrame >= move.intangible[1], NO_INPUT, 60);
  assert.equal(f.intangible, false);
  // Its hitbox reaches someone standing in front of the edge.
  stepUntil(game, () => f.activeHitboxes().length > 0, NO_INPUT, 60);
  const hb = f.hitboxRect();
  assert.ok(hb.right < ledge.x, 'swings in over the stage');
});

test('attack without a ledgeAttack move climbs instead', () => {
  const plain = makeCharacter(CHARACTERS.brawler, { moveset: { ledgeAttack: undefined } });
  const { game, f } = nearRightLedge({ character: plain });
  stepUntil(game, grabbed(f));
  for (let i = 0; i < FIGHTER.ledgeActDelay; i++) game.step(NO_INPUT);
  game.step(ATTACK);
  assert.equal(f.state, 'ledgeclimb');
});

test('down or away lets go; no regrab for a while, and a regrab without landing is not intangible', () => {
  for (const letGo of [DOWN, RIGHT]) {
    const { game, f } = nearRightLedge();
    stepUntil(game, grabbed(f));
    for (let i = 0; i < FIGHTER.ledgeActDelay; i++) game.step(NO_INPUT);
    game.step(letGo);
    assert.equal(f.state, 'air');
    assert.equal(events(game, 'ledgedrop').length, 1);
    assert.equal(f.ledgeRegrab, FIGHTER.ledgeRegrabFrames - 1);
  }
  // Let go, get back up beside the ledge (a double jump), regrab: no intangibility this time.
  const { game, f } = nearRightLedge();
  stepUntil(game, grabbed(f));
  for (let i = 0; i < FIGHTER.ledgeActDelay; i++) game.step(NO_INPUT);
  game.step(DOWN);
  f.respawn(390, -60); // respawn resets everything, so put the state back by hand
  f.facing = -1;
  f.ledgeFresh = false;
  f.ledgeRegrab = 10;
  let grab;
  const steps = stepUntil(game, () => (grab = events(game, 'ledgegrab')[0]));
  assert.ok(steps >= 10, 'waits out the regrab cooldown');
  assert.equal(grab.fresh, false);
  assert.equal(f.intangible, false, 'a stalling regrab is not intangible');
});

test('landing or being hit makes the next grab fresh (intangible) again', () => {
  const f = new Fighter();
  f.ledgeFresh = false;
  f.applyHit({ vx: 0, vy: -5, hitstun: 10, facing: 1 });
  assert.equal(f.ledgeFresh, true);
  const { game, f: g } = nearRightLedge();
  stepUntil(game, grabbed(g));
  assert.equal(g.ledgeFresh, false);
  stepUntil(game, () => g.state === 'idle', LEFT, 60); // climb up, stand
  assert.equal(g.ledgeFresh, true);
});

test('hanging too long lets go by itself', () => {
  const { game, f } = nearRightLedge();
  stepUntil(game, grabbed(f));
  const hang = stepUntil(game, () => f.state !== 'ledge', NO_INPUT, 400);
  assert.equal(hang, FIGHTER.ledgeHangMax);
  assert.equal(f.state, 'air');
  assert.ok(f.ledgeRegrab > 0);
});

test('a hit knocks a fighter off the ledge once it is no longer intangible', () => {
  const { game, f } = nearRightLedge();
  stepUntil(game, grabbed(f));
  for (let i = 0; i < FIGHTER.ledgeIntangible; i++) game.step(NO_INPUT);
  f.applyHit({ vx: 5, vy: -5, hitstun: 30, facing: -1 });
  assert.equal(f.state, 'hitstun');
  assert.equal(f.ledgeId, null);
  game.step(NO_INPUT);
  assert.ok(f.x > 375, 'flies off');
});

test('one fighter per ledge: the second one falls past a held ledge', () => {
  const game = new Game({ players: 2 });
  const [a, b] = game.fighters;
  a.respawn(390, -60);
  b.respawn(390, -200);
  a.facing = b.facing = -1;
  stepUntil(game, grabbed(a));
  let bGrabbed = false;
  for (let i = 0; i < 60; i++) {
    game.step([NO_INPUT, NO_INPUT]);
    if (b.state === 'ledge') bGrabbed = true;
  }
  assert.equal(a.state, 'ledge');
  assert.equal(bGrabbed, false);
  // Both arriving on the same step: the lower slot gets it.
  const g2 = new Game({ players: 2 });
  const [c, d] = g2.fighters;
  c.respawn(390, -60);
  d.respawn(392, -60);
  c.facing = d.facing = -1;
  stepUntil(g2, () => c.state === 'ledge' || d.state === 'ledge');
  assert.equal(c.state, 'ledge');
  assert.equal(d.state, 'air');
});

test('ledge play is deterministic', () => {
  const run = () => {
    const { game, f } = nearRightLedge();
    const script = [NO_INPUT, LEFT, JUMP, DOWN, ATTACK];
    for (let i = 0; i < 240; i++) game.step(script[Math.floor(i / 23) % script.length]);
    return JSON.stringify([f.x, f.y, f.state, f.ledgeRegrab, f.ledgeFresh]);
  };
  assert.equal(run(), run());
});
