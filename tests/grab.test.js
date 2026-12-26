// Grabs and throws: shield + attack grabs, grab beats shield, attacks beat grabs, hold time and
// mashing, pummels, the four throws, thrown bodies hitting a third fighter, releases on KO / hits /
// leaving the ground, CPU grabs, determinism and JSON.
import assert from 'node:assert/strict';
import test from 'node:test';

import { grabHoldOffset, launchSpeed, resolveGrabs, resolveHits, startGrabHold } from '../js/combat.js';
import { COMBAT, FIGHTER, makeCharacter, MOVES } from '../js/config.js';
import { Fighter } from '../js/fighter.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { createStage } from '../js/stage.js';
import { throwKoPercent, throwResult } from '../tools/measure.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });
const GRAB = input({ shield: true, shieldPressed: true, attack: true, attackPressed: true });
const ATTACK = input({ attack: true, attackPressed: true });
const RIGHT = input({ dirX: 1 });
const LEFT = input({ dirX: -1 });
const UP = input({ dirY: -1, up: true });
const DOWN = input({ dirY: 1, down: true });

/** Player `gap` wu left of the dummy (x 160), facing it. */
function duel(gap = 50, options = {}) {
  const game = new Game({ opponent: 'dummy', ...options });
  const p = game.fighter;
  const d = game.dummy;
  p.placeOnGround(d.x - gap, game.stage.byId.main);
  p.facing = 1;
  return { game, p, d };
}

function stepUntil(game, check, frames = [NO_INPUT, NO_INPUT], limit = 300) {
  for (let i = 0; i < limit; i++) {
    game.step(typeof frames === 'function' ? frames(i) : frames);
    const r = check();
    if (r) return r;
  }
  throw new Error(`condition not reached in ${limit} steps`);
}

const event = (game, type) => game.events.find((e) => e.type === type);

/** The player already holding the dummy (caught directly, no grab animation). */
function holding(percent = 0, gap = 50, options) {
  const s = duel(gap, options);
  s.d.percent = percent;
  startGrabHold(s.p, s.d, []);
  return s;
}

test('shield + attack on the ground grabs; the grab box catches and holds the victim in front', () => {
  const { game, p, d } = duel();
  game.step([GRAB, NO_INPUT]);
  assert.equal(p.state, 'attack');
  assert.equal(p.moveId, 'grab');
  const grab = stepUntil(game, () => event(game, 'grab'));
  assert.equal(grab.id, 'dummy');
  assert.equal(grab.by, 'player');
  assert.equal(p.state, 'grabbing');
  assert.equal(d.state, 'grabbed');
  assert.equal(p.holding, 'dummy');
  assert.equal(d.grabbedBy, 'player');
  // Hauled in over a few frames (no teleport), then held in front, facing the grabber.
  const gap = d.x - p.x;
  for (let i = 0, was = gap; i < 14; i++) {
    game.step([NO_INPUT, NO_INPUT]);
    assert.ok(Math.abs(d.x - p.x - was) <= Math.abs(gap) * 0.35, 'no jumps on the way in');
    was = d.x - p.x;
  }
  const reach = FIGHTER.hurtbox.w / 2 + FIGHTER.hurtbox.w / 2 - COMBAT.grabHoldOverlap;
  assert.equal(d.x, p.x + reach);
  assert.equal(d.y, p.y - (FIGHTER.grabHold?.lift ?? COMBAT.grabHoldLift));
  assert.equal(d.facing, -1);
  assert.equal(p.move, null);
  assert.equal(p.hitboxRect(), null);
});

test('a running grab slides in with its momentum', () => {
  const { game, p } = duel(200);
  for (let i = 0; i < 20; i++) game.step([RIGHT, NO_INPUT]);
  const x0 = p.x;
  game.step([input({ dirX: 1, shield: true, shieldPressed: true, attack: true, attackPressed: true }), NO_INPUT]);
  assert.equal(p.moveId, 'grab');
  for (let i = 0; i < 5; i++) game.step([NO_INPUT, NO_INPUT]);
  assert.ok(p.x - x0 > 20, `slid ${p.x - x0}`);
});

test('the hold offset follows the grabber hurtbox and the victim size', () => {
  const big = makeCharacter(FIGHTER, { hurtbox: { x: 0, y: -50, w: 80, h: 100 } });
  const g = new Fighter({ id: 'g', character: big });
  const small = new Fighter({ id: 's' });
  g.facing = -1;
  const off = grabHoldOffset(g, small);
  assert.equal(off.x, -(40 + 20 - COMBAT.grabHoldOverlap));
  const custom = new Fighter({ id: 'c', character: makeCharacter(FIGHTER, { grabHold: { x: 70, lift: 30 } }) });
  assert.deepEqual(grabHoldOffset(custom, small), { x: 70, y: -30 });
});

test('grab beats shield: a shielding target is caught, its shield untouched', () => {
  const { game, p, d } = duel();
  const SHIELD = input({ shield: true });
  game.step([NO_INPUT, input({ shield: true, shieldPressed: true })]);
  assert.equal(d.state, 'shield');
  game.step([GRAB, SHIELD]);
  stepUntil(game, () => event(game, 'grab') || event(game, 'shieldhit'), [NO_INPUT, SHIELD]);
  assert.ok(!event(game, 'shieldhit'));
  assert.equal(d.state, 'grabbed');
  assert.equal(p.state, 'grabbing');
});

test('grab out of shield: attack pressed while shielding grabs', () => {
  const { game, p } = duel();
  game.step([input({ shield: true, shieldPressed: true }), NO_INPUT]);
  assert.equal(p.state, 'shield');
  game.step([input({ shield: true, attack: true, attackPressed: true }), NO_INPUT]);
  assert.equal(p.moveId, 'grab');
  stepUntil(game, () => p.state === 'grabbing', [input({ shield: true }), NO_INPUT]);
});

test('in the air shield + attack is just the aerial', () => {
  const { game, p } = duel();
  p.respawn(0, -300);
  game.step([GRAB, NO_INPUT]);
  assert.equal(p.state, 'attack');
  assert.equal(p.moveId, 'nair');
});

test('a whiffed grab plays out its recovery, then the fighter is free', () => {
  const { game, p } = duel(200);
  game.step([GRAB, NO_INPUT]);
  let n = 1;
  while (p.state === 'attack') {
    game.step([NO_INPUT, NO_INPUT]);
    n++;
  }
  assert.equal(n - 1, MOVES.grab.frames); // n counts the step it handed over on
  assert.equal(p.state, 'idle');
  assert.equal(p.holding, null);
});

test('a character without a grab just shields on shield + attack', () => {
  const noGrab = { ...FIGHTER, moveset: { ...FIGHTER.moveset, grab: undefined } };
  const { game, p } = duel(50, { characters: [noGrab] });
  game.step([GRAB, NO_INPUT]);
  assert.equal(p.state, 'shield');
});

/** Two fighters at the Fighter level: g mid-grab (grab box out), v right in front. */
function grabFrame(vMove = null) {
  const stage = createStage();
  const g = new Fighter({ id: 'g' });
  const v = new Fighter({ id: 'v' });
  g.placeOnGround(0, stage.byId.main);
  v.placeOnGround(40, stage.byId.main);
  g.facing = 1;
  v.facing = -1;
  g.startMove('grab');
  g.stateFrame = MOVES.grab.grabbox.frames[0];
  if (vMove) {
    v.startMove(vMove);
    v.stateFrame = v.move.startup;
  }
  return { stage, g, v };
}

test('an attack that lands on the same frame as a grab wins', () => {
  const { g, v } = grabFrame('jab');
  assert.ok(g.grabboxRect() && v.hitboxRect(), 'both out');
  const events = [];
  resolveHits([g, v], events);
  assert.ok(events.some((e) => e.type === 'hit' && e.id === 'g'));
  assert.ok(!events.some((e) => e.type === 'grab'));
  assert.equal(g.state, 'hitstun');
  assert.equal(v.state, 'attack');
  assert.equal(g.holding, null);
});

test('a target launched by someone else on the grab frame is not caught', () => {
  const { stage, g, v } = grabFrame();
  const c = new Fighter({ id: 'c' });
  c.placeOnGround(80, stage.byId.main);
  c.facing = -1;
  c.startMove('jab');
  c.stateFrame = c.move.startup;
  const events = [];
  resolveHits([g, v, c], events);
  assert.equal(v.state, 'hitstun');
  assert.ok(!events.some((e) => e.type === 'grab'));
});

test('mutual grabs on the same frame both whiff', () => {
  const { g, v } = grabFrame('grab');
  v.stateFrame = MOVES.grab.grabbox.frames[0];
  const events = [];
  resolveHits([g, v], events);
  assert.ok(!events.some((e) => e.type === 'grab'));
  assert.equal(g.state, 'attack');
  assert.equal(v.state, 'attack');
});

test("can't grab an intangible, respawn-invincible or launched target; a frozen grabber can't grab", () => {
  for (const setup of [
    (g, v) => {
      v.setState('roll');
      v.stateFrame = FIGHTER.rollIntangible[0];
    },
    (g, v) => {
      v.invincible = 60;
    },
    (g, v) => {
      v.hitstunFrames = 30;
      v.setState('hitstun');
    },
    (g) => {
      g.frozen = true;
    },
  ]) {
    const { g, v } = grabFrame();
    setup(g, v);
    const events = [];
    resolveHits([g, v], events);
    assert.ok(!events.some((e) => e.type === 'grab'), setup.toString());
    assert.equal(g.holding, null);
  }
});

/** Frames until the dummy escapes, with `victimFrames(i)` as its input. */
function escapeTime(percent, victimFrames = () => NO_INPUT) {
  const { game, p, d } = holding(percent);
  let n = 0;
  while (!event(game, 'grabescape')) {
    game.step([NO_INPUT, victimFrames(n)]);
    n++;
    if (n > 1000) throw new Error('never escaped');
  }
  return { n, game, p, d };
}

test('hold time is grabHoldBase + percent × grabHoldPerPercent; then the victim escapes', () => {
  const at0 = escapeTime(0);
  assert.equal(at0.n, COMBAT.grabHoldBase);
  const at100 = escapeTime(100);
  assert.equal(at100.n, Math.floor(COMBAT.grabHoldBase + 100 * COMBAT.grabHoldPerPercent));
  // Escaped: pushed apart, the grabber stuck for a moment.
  const { p, d } = at100;
  assert.equal(d.state, 'air');
  assert.equal(d.grabbedBy, null);
  assert.ok(d.vx > 0 && d.vy < 0, 'hops away');
  assert.equal(p.state, 'landing');
  assert.equal(p.landingFrames, COMBAT.grabEscapeLag);
  assert.equal(p.holding, null);
});

test('mashing (fresh presses, new directions) shortens the hold', () => {
  const still = escapeTime(50).n;
  // Holding isn't mashing: only the first step's new direction counts.
  const held = escapeTime(50, () => input({ attack: true, dirX: 1 })).n;
  assert.equal(held, still - COMBAT.grabMashFrames);
  const mash = escapeTime(50, (i) => (i % 2 ? input({ attack: true, attackPressed: true }) : NO_INPUT)).n;
  const wiggle = escapeTime(50, (i) => input({ dirX: i % 2 ? 1 : -1 })).n;
  assert.ok(mash < still * 0.5, `mash ${mash} vs ${still}`);
  assert.ok(wiggle < mash, `wiggle ${wiggle} vs mash ${mash}`);
});

test('pummel: attack while holding deals small damage, no launch, and keeps holding', () => {
  const { game, p, d } = holding(10);
  game.step([ATTACK, NO_INPUT]);
  assert.equal(p.moveId, 'pummel');
  const e = stepUntil(game, () => event(game, 'pummel'));
  assert.equal(e.id, 'dummy');
  assert.equal(d.percent, 10 + MOVES.pummel.damage);
  assert.equal(d.state, 'grabbed');
  assert.ok(p.hitpause > 0 && d.hitpause > 0, 'both freeze briefly');
  assert.ok(!event(game, 'hit'));
  stepUntil(game, () => p.state === 'grabbing');
  assert.equal(p.holding, 'dummy');
  assert.equal(d.percent, 10 + MOVES.pummel.damage, 'one pummel, one hit');
});

/** Throw the dummy (at `percent`) with `dir`; returns the throw event and the fighters. */
function doThrow(dir, percent = 0) {
  const s = holding(percent);
  s.game.step([dir, NO_INPUT]);
  const e = stepUntil(s.game, () => event(s.game, 'throw'));
  return { ...s, e };
}

test('each direction throws with its own move: damage, launch through the hit pipeline', () => {
  for (const [dir, id] of [
    [RIGHT, 'fthrow'],
    [LEFT, 'bthrow'],
    [UP, 'uthrow'],
    [DOWN, 'dthrow'],
  ]) {
    const { p, d, e } = doThrow(dir, 40);
    const move = MOVES[id];
    assert.equal(e.move, id);
    assert.equal(e.by, 'player');
    assert.equal(d.percent, 40 + move.damage, id);
    assert.equal(d.state, 'hitstun');
    assert.equal(d.grabbedBy, null);
    assert.equal(p.holding, null);
    // A heave flows straight on (hitpause 0); a slam into the floor stops for a beat.
    assert.equal(p.hitpause > 0 && d.hitpause > 0, move.hitpause !== 0, id);
    const speed = launchSpeed(move, d.percent);
    assert.ok(Math.abs(e.strength - speed) < 1e-9, id);
    assert.ok(Math.abs(Math.hypot(d.vx, d.vy) - speed) < 1e-3, id);
  }
});

test('fthrow sends forward, bthrow turns and sends behind, uthrow straight up, dthrow bounces off the floor', () => {
  const f = doThrow(RIGHT, 50);
  assert.ok(f.d.vx > 0 && f.d.vy < 0);
  assert.equal(f.p.facing, 1);
  const b = doThrow(LEFT, 50);
  assert.equal(b.p.facing, -1, 'turned around');
  assert.ok(b.d.vx < 0 && b.d.x < b.p.x, 'thrown behind (the old back)');
  const u = doThrow(UP, 50);
  assert.ok(u.d.vy < 0 && Math.abs(u.d.vx) < Math.abs(u.d.vy) * 0.1);
  const { game, d } = doThrow(DOWN, 50);
  assert.ok(event(game, 'bounce'), 'slammed into the floor');
  assert.ok(d.vy < 0 && d.vx > 0, 'rebounds up and forward');
});

test('throw launches respect weight', () => {
  const heavy = makeCharacter(FIGHTER, { weight: 150 });
  const s = duel(50, { characters: [undefined, heavy] });
  s.d.percent = 50;
  startGrabHold(s.p, s.d, []);
  s.game.step([RIGHT, NO_INPUT]);
  const e = stepUntil(s.game, () => event(s.game, 'throw'));
  const light = doThrow(RIGHT, 50).e;
  assert.ok(Math.abs(e.strength - light.strength * 0.8) < 1e-9);
});

test('a direction already held when the grab caught does not throw until pressed again', () => {
  const { game, p } = duel();
  game.step([input({ dirX: 1, shield: true, shieldPressed: true, attack: true, attackPressed: true }), NO_INPUT]);
  stepUntil(game, () => p.state === 'grabbing', [RIGHT, NO_INPUT]);
  for (let i = 0; i < 10; i++) game.step([RIGHT, NO_INPUT]);
  assert.equal(p.state, 'grabbing');
  game.step([NO_INPUT, NO_INPUT]);
  game.step([RIGHT, NO_INPUT]);
  assert.equal(p.moveId, 'fthrow');
});

test('throw numbers stay in their design ranges', () => {
  const b = throwKoPercent('bthrow');
  assert.ok(b >= 115 && b <= 150, `bthrow KOs at ${b}%`);
  const f = throwKoPercent('fthrow');
  assert.ok(f === null || f > b + 40, `fthrow KOs at ${f}%`);
  assert.equal(throwKoPercent('uthrow'), null);
  assert.equal(throwKoPercent('dthrow'), null);
  // Combo throws: the thrower acts well before the victim at low percent.
  assert.ok(throwResult('uthrow', 0).advantage >= 8);
  assert.ok(throwResult('dthrow', 0).advantage >= 10);
});

/** A three-fighter scene at the Fighter level, stepped like Game.step (no blast zone). */
function trio() {
  const stage = createStage();
  const a = new Fighter({ id: 'a' });
  const b = new Fighter({ id: 'b' });
  const c = new Fighter({ id: 'c' });
  a.placeOnGround(-100, stage.byId.main);
  b.placeOnGround(-60, stage.byId.main);
  c.placeOnGround(60, stage.byId.main);
  a.facing = 1;
  b.facing = -1;
  c.facing = -1;
  const fighters = [a, b, c];
  const events = [];
  const step = (frames = []) => {
    events.length = 0;
    fighters.forEach((f, i) => f.step(frames[i] ?? NO_INPUT, stage));
    resolveGrabs(fighters, events);
    resolveHits(fighters, events);
    for (const f of fighters) events.push(...f.events);
  };
  return { stage, a, b, c, fighters, events, step };
}

test('a thrown body hits a third fighter (credited to the thrower), never the thrower, then stops being one', () => {
  const { a, b, c, events, step } = trio();
  b.percent = 50; // fast enough to be a body-hit, slow enough not to pass over c in one step
  startGrabHold(a, b, []);
  step([RIGHT]);
  let throwAt = null;
  let bodyHit = null;
  for (let i = 0; i < 120 && !bodyHit; i++) {
    step();
    if (events.some((e) => e.type === 'throw')) throwAt = i;
    if (throwAt !== null && b.bodyHit) assert.equal(b.bodyHit.owner, 'a');
    assert.ok(!events.some((e) => e.type === 'hit' && e.id === 'a'), 'never hits its thrower');
    assert.ok(!events.some((e) => e.type === 'hit' && e.id === 'b'), 'never hits itself');
    bodyHit = events.find((e) => e.type === 'hit' && e.id === 'c');
  }
  assert.ok(bodyHit, 'the body hit c');
  assert.equal(bodyHit.by, 'a');
  assert.equal(bodyHit.body, 'b');
  assert.ok(c.percent > 0 && c.state === 'hitstun' && c.vx > 0, 'c launched the way b flew');
  assert.equal(b.bodyHit, null, 'spent after one hit');
  assert.ok(b.hitpause > 0, 'the body bonks to a stop too');
});

test('a back throw keeps its front until the turn, and carries the victim over in one smooth path', () => {
  const { a, b, step } = trio();
  startGrabHold(a, b, []);
  step([LEFT]);
  const turn = a.move.turn;
  let was = b.x - a.x;
  let flipped = null;
  for (let i = 0; i < 80 && a.holding; i++) {
    step();
    if (flipped === null && a.facing === -1) flipped = a.stateFrame;
    assert.ok(Math.abs(b.x - a.x - was) < 16, `no jump (frame ${a.stateFrame})`);
    was = b.x - a.x;
  }
  assert.equal(flipped, turn);
  assert.ok(b.x < a.x && b.vx < 0, 'thrown out behind');
});

test("Juice Boy's giant swing clubs whoever is standing near with the victim", () => {
  const stage = createStage();
  const a = new Fighter({ id: 'a', character: 'kettle' });
  const b = new Fighter({ id: 'b' });
  const c = new Fighter({ id: 'c' });
  a.placeOnGround(-100, stage.byId.main);
  b.placeOnGround(-60, stage.byId.main);
  c.placeOnGround(-20, stage.byId.main);
  a.facing = 1;
  const fighters = [a, b, c];
  startGrabHold(a, b, []);
  const hits = [];
  for (let i = 0; i < 90 && (i < 2 || a.holding); i++) {
    const events = [];
    fighters.forEach((f, k) => f.step(k === 0 && i === 0 ? LEFT : NO_INPUT, stage));
    resolveGrabs(fighters, events);
    resolveHits(fighters, events);
    hits.push(...events.filter((e) => e.type === 'hit'));
  }
  assert.equal(hits.length, 1, 'once');
  assert.deepEqual([hits[0].id, hits[0].by, hits[0].body], ['c', 'a', 'b']);
  assert.ok(c.vx > 0, 'knocked away');
  assert.equal(b.state, 'hitstun', 'and the throw went through');
});

test('a body-projectile wears off after bodyHitFrames, or once it slows down', () => {
  const { a, b, step } = trio();
  b.percent = 150;
  startGrabHold(a, b, []);
  step([UP]);
  for (let i = 0; i < 40 && !b.bodyHit; i++) step();
  assert.ok(b.bodyHit);
  let n = 0;
  while (b.bodyHit && n < 200) {
    step();
    if (!b.frozen) n++;
  }
  assert.ok(n <= COMBAT.bodyHitFrames, `lasted ${n}`);
  // A slow body stops being dangerous at once.
  b.bodyHit = { owner: 'a', frames: 30, hitIds: [] };
  b.vx = b.vy = 1;
  b.setState('hitstun');
  b.hitstunFrames = 30;
  b.hitpause = 0;
  step();
  assert.equal(b.bodyHit, null);
});

test('a third party hitting the held victim breaks the grab', () => {
  const { a, b, c, events, step } = trio();
  startGrabHold(a, b, []);
  step();
  c.placeOnGround(b.x + 50, createStage().byId.main);
  c.startMove('jab');
  for (let i = 0; i < 20 && !events.some((e) => e.type === 'hit'); i++) step();
  assert.equal(b.state, 'hitstun');
  assert.equal(a.holding, null);
  assert.equal(a.state, 'idle');
});

test('a KO of either fighter while holding releases the other', () => {
  // The held victim is KO'd (teleported out by a test): the grabber lets go.
  {
    const { game, p, d } = holding(0);
    d.x = 5000; // placeHeld puts it back each step, so KO the grabber's view of it by force
    p.holding = 'dummy';
    game.step([NO_INPUT, NO_INPUT]);
    assert.equal(p.holding, 'dummy', 'still held: it was put back in front');
    d.respawn(0, -320); // what a KO does
    game.step([NO_INPUT, NO_INPUT]);
    assert.equal(p.holding, null);
    assert.equal(p.state, 'idle');
  }
  // The grabber is KO'd: the victim drops free.
  {
    const { game, p, d } = holding(0, 50, { stocks: 3 });
    p.x = 5000;
    p.y = -10;
    game.step([NO_INPUT, NO_INPUT]);
    assert.ok(game.events.some((e) => e.type === 'ko' && e.id === 'player'));
    assert.equal(d.grabbedBy, null);
    assert.notEqual(d.state, 'grabbed');
    assert.equal(p.holding, null);
  }
});

test('a grabber pushed off the ground lets go', () => {
  const { game, p, d } = holding(0);
  p.x = 400; // past the main platform's edge
  game.step([NO_INPUT, NO_INPUT]);
  assert.equal(p.holding, null);
  assert.equal(p.state, 'air');
  assert.equal(d.grabbedBy, null);
  assert.equal(d.state, 'air');
});

test('respawn clears grab state on both sides', () => {
  const { game, p, d } = holding(0);
  p.respawn(0, -320);
  assert.equal(p.holding, null);
  game.step([NO_INPUT, NO_INPUT]);
  assert.equal(d.grabbedBy, null);
  assert.equal(d.state, 'air');
});

test('hit-pause: a frozen victim does not count down its hold', () => {
  const { game, d } = holding(0);
  const t0 = d.grabTimer;
  d.freeze(10);
  for (let i = 0; i < 10; i++) game.step([NO_INPUT, NO_INPUT]);
  assert.equal(d.grabTimer, t0);
  game.step([NO_INPUT, NO_INPUT]);
  assert.equal(d.grabTimer, t0 - 1);
});

/** A scripted grab → pummel → throw sequence; returns the game. */
function script() {
  const { game, p } = duel();
  const frames = (i) => {
    if (i === 0) return [GRAB, NO_INPUT];
    if (p.state === 'grabbing' && i < 40) return [i % 2 ? ATTACK : NO_INPUT, i % 3 ? input({ dirX: 1 }) : NO_INPUT];
    if (p.state === 'grabbing') return [i % 2 ? LEFT : NO_INPUT, NO_INPUT];
    return [NO_INPUT, NO_INPUT];
  };
  for (let i = 0; i < 200; i++) game.step(frames(i));
  return game;
}

test('grabs are deterministic and the game still serialises with JSON (ids, not references)', () => {
  const { game, p } = holding(30);
  const json = JSON.stringify(game);
  const parsed = JSON.parse(json);
  assert.equal(parsed.fighters[0].holding, 'dummy');
  assert.equal(parsed.fighters[1].grabbedBy, 'player');
  game.step([RIGHT, NO_INPUT]);
  stepUntil(game, () => event(game, 'throw'));
  assert.equal(JSON.parse(JSON.stringify(game)).fighters[1].bodyHit.owner, p.id);
  assert.equal(JSON.stringify(script()), JSON.stringify(script()));
  assert.ok(script().events !== undefined);
});

test('CPU: grabs a shielding target, pummels and throws; mashes when grabbed', () => {
  const game = new Game({ opponent: 'cpu', cpuSeed: 3 });
  const seen = new Set();
  for (let i = 0; i < 600; i++) {
    game.step(input({ shield: true, shieldPressed: i === 0 }));
    for (const e of game.events) if (['grab', 'pummel', 'throw'].includes(e.type) && e.by === 'cpu') seen.add(e.type);
  }
  assert.deepEqual([...seen].sort(), ['grab', 'pummel', 'throw']);

  // Held by the player: the CPU mashes out sooner than a dummy would.
  const held = new Game({ opponent: 'cpu', cpuSeed: 5 });
  const [p, c] = held.fighters;
  p.placeOnGround(0, held.stage.byId.main);
  c.placeOnGround(40, held.stage.byId.main);
  c.percent = 100;
  startGrabHold(p, c, []);
  let n = 0;
  while (c.state === 'grabbed' && n < 500) {
    held.step(NO_INPUT);
    n++;
  }
  assert.ok(n < COMBAT.grabHoldBase + 100 * COMBAT.grabHoldPerPercent - 20, `escaped after ${n}`);
});

test('CPU throw choice: bthrow toward the near edge at high percent, uthrow or dthrow at low percent', () => {
  const pickFor = (x, facing, percent, cpuSeed = 1) => {
    const game = new Game({ opponent: 'cpu', cpuSeed });
    const [p, c] = game.fighters;
    c.placeOnGround(x, game.stage.byId.main);
    c.facing = facing;
    p.placeOnGround(x + facing * 40, game.stage.byId.main);
    p.percent = percent;
    startGrabHold(c, p, []);
    for (let i = 0; i < 80; i++) {
      game.step(NO_INPUT);
      const e = event(game, 'throw');
      if (e) return e.move;
    }
    return null;
  };
  assert.equal(pickFor(200, -1, 150), 'bthrow'); // right edge behind it
  assert.equal(pickFor(200, 1, 150), 'fthrow'); // right edge in front
  const low = new Set(Array.from({ length: 12 }, (_, i) => pickFor(0, 1, 10, i + 1)));
  assert.deepEqual([...low].sort(), ['dthrow', 'uthrow']); // both, by its seed
  assert.equal(pickFor(0, 1, 80), 'fthrow');
});
