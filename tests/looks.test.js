// The Looksmaxxer: the glass face (a hit on his face launches harder, adds hitstun and ends the
// glow-up), Ring Light's stun, Mog's shove and glow-up with its cooldown, the selfie stick's tip,
// snapshots and the CPU's use of his specials.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CHARACTERS, ROSTER } from '../js/config.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';

const LK = CHARACTERS.looks;
const input = (fields = {}) => ({ ...NO_INPUT, ...fields });
const special = input({ special: true, specialPressed: true });
const downSpecial = input({ dirY: 1, down: true, downPressed: true, special: true, specialPressed: true });
const steps = (game, n, frames = [NO_INPUT, NO_INPUT]) => {
  for (let i = 0; i < n; i++) game.step(frames);
};

/** `a` (player 1) at x 0 facing right and `b` (a dummy) standing `gap` in front of it. */
function setup(a, b, gap = 40) {
  const game = new Game({ characters: [a, b] });
  const [p, d] = game.fighters;
  const main = game.stage.byId.main;
  p.placeOnGround(0, main);
  d.placeOnGround(gap, main);
  p.facing = 1;
  d.facing = -1;
  return { game, p, d, main };
}

/** Start `moveId` on `p` and run until it hits `d`; returns that hit event (or undefined). */
function landHit(game, p, d, moveId, max = 80) {
  p.startMove(moveId);
  for (let i = 0; i < max; i++) {
    game.step([NO_INPUT, NO_INPUT]);
    const hit = game.events.find((e) => e.type === 'hit' && e.id === d.id);
    if (hit) return hit;
  }
  return undefined;
}

test('the Looksmaxxer is on the roster: light, quick, a face box, a glow-up and no projectile', () => {
  assert.ok(ROSTER.includes('looks'));
  assert.equal(LK.weight, 88);
  assert.ok(LK.runSpeed > CHARACTERS.brawler.runSpeed);
  assert.equal(LK.airJumps, 1);
  assert.ok(LK.face.y - LK.face.h / 2 <= LK.hurtbox.y - LK.hurtbox.h / 2, 'the face is at the top of the hurtbox');
  for (const m of Object.values(LK.moves)) assert.equal(m.spawn, undefined);
});

test('glass face: a hit on his face launches him harder and longer than the same hit on his body', () => {
  const launch = (y) => {
    const move = { damage: 5, baseKnockback: 5, knockbackGrowth: 0.05, angle: 45, launchDir: 'facing', hitboxes: [{ x: 30, y, w: 24, h: 10, frames: [2, 4] }], frames: 10, pose: 'punch' };
    const brawler = { ...CHARACTERS.brawler, moves: { ...CHARACTERS.brawler.moves, jab: move } };
    const { game, p, d } = setup(brawler, 'looks', 30);
    const hit = landHit(game, p, d, 'jab');
    return { hit, speed: Math.sqrt(d.vx * d.vx + d.vy * d.vy), stun: d.hitstunFrames };
  };
  const face = launch(-68);
  const body = launch(-30);
  assert.equal(face.hit.face, true);
  assert.equal(body.hit.face, undefined);
  assert.ok(Math.abs(face.speed / body.speed - LK.face.launchMul) < 1e-6, `${face.speed} vs ${body.speed}`);
  assert.equal(face.stun, body.stun + LK.face.hitstunAdd);
});

test('glass face: nobody else has one, and lying flat his face is not a target', () => {
  const { d } = setup('looks', 'brawler');
  assert.equal(d.faceRect(), null);
  const { d: lk } = setup('brawler', 'looks');
  assert.ok(lk.faceRect());
  lk.applyHit({ vx: 1, vy: 0, hitstun: 30, facing: 1 });
  assert.ok(lk.lying);
  assert.equal(lk.faceRect(), null);
});

test('Ring Light: 1%, almost no launch, a long stun he can follow with Jaw Check', () => {
  const { game, p, d } = setup('looks', 'brawler', 50);
  const hit = landHit(game, p, d, 'nspecial');
  assert.ok(hit, 'the flash connects');
  assert.equal(d.percent, 1);
  assert.ok(hit.strength < 1.5, `barely launches (${hit.strength})`);
  assert.ok(d.hitstunFrames >= 30 && d.hitstunFrames <= 50, `stun ${d.hitstunFrames}`);
  // He recovers before the stun ends: a Jaw Check started then connects.
  while (p.state === 'attack') game.step([NO_INPUT, NO_INPUT]);
  assert.equal(d.state, 'hitstun');
  const follow = landHit(game, p, d, 'side', 20);
  assert.ok(follow, 'Jaw Check lands on the stunned target');
});

test('Ring Light cools down for 90 frames', () => {
  const { game, p } = setup('looks', 'brawler', 300);
  game.step([special, NO_INPUT]);
  assert.equal(p.moveId, 'nspecial');
  while (p.state === 'attack') game.step([NO_INPUT, NO_INPUT]);
  game.step([special, NO_INPUT]);
  assert.notEqual(p.state, 'attack', 'still cooling down');
  steps(game, LK.moves.nspecial.cooldown);
  game.step([special, NO_INPUT]);
  assert.equal(p.moveId, 'nspecial');
});

test('Mog: shoves a close target away, then glows up: his hits launch × 1.1 for 4 s', () => {
  const { game, p, d } = setup('looks', 'brawler', 30);
  game.step([downSpecial, NO_INPUT]);
  assert.equal(p.moveId, 'dspecial');
  let glow;
  let shoved = false;
  for (let i = 0; i < 60 && p.state === 'attack'; i++) {
    game.step([NO_INPUT, NO_INPUT]);
    glow ??= game.events.find((e) => e.type === 'glowup' && e.id === p.id);
    shoved ||= game.events.some((e) => e.type === 'hit' && e.id === d.id);
  }
  assert.ok(shoved, 'the burst hits the close target');
  assert.ok(d.x > 30, 'pushed away from him');
  assert.ok(glow);
  assert.ok(p.glowFrames > 0 && p.glowFrames <= LK.glow.frames);
  assert.equal(p.glowLaunchMul, LK.glow.launchMul);
  // The glow-up runs out, and Mog can't be used again until its cooldown is over.
  steps(game, p.glowFrames);
  assert.equal(p.glowFrames, 0);
  assert.equal(p.glowLaunchMul, 1);
  assert.ok(p.cooldowns.dspecial > 0);
});

test('Mog: the glow-up launches harder, and a hit on his face ends it', () => {
  const speedWith = (glow) => {
    const { game, p, d } = setup('looks', 'brawler', 40);
    p.glowFrames = glow;
    landHit(game, p, d, 'jab');
    return Math.sqrt(d.vx * d.vx + d.vy * d.vy);
  };
  assert.ok(Math.abs(speedWith(200) / speedWith(0) - LK.glow.launchMul) < 1e-6);

  const move = { damage: 5, baseKnockback: 5, knockbackGrowth: 0.05, angle: 45, launchDir: 'facing', hitboxes: [{ x: 30, y: -68, w: 24, h: 10, frames: [2, 4] }], frames: 10, pose: 'punch' };
  const brawler = { ...CHARACTERS.brawler, moves: { ...CHARACTERS.brawler.moves, jab: move } };
  const { game, p, d } = setup(brawler, 'looks', 30);
  d.glowFrames = 200;
  landHit(game, p, d, 'jab');
  assert.equal(d.glowFrames, 0);
  assert.ok(game.events.some((e) => e.type === 'glowend' && e.id === d.id));
});

test('Selfie Stick: the phone at the tip is the sweet spot, out past 100 wu', () => {
  const hitAt = (gap) => {
    const { game, p, d } = setup('looks', 'brawler', gap);
    landHit(game, p, d, 'sspecial');
    return d.percent;
  };
  assert.equal(hitAt(105), 11);
  assert.equal(hitAt(55), 8);
});

test('glow-up and the face survive a snapshot round trip', () => {
  const { game, p } = setup('looks', 'brawler', 300);
  p.glowFrames = 77;
  const snap = game.snapshot();
  p.glowFrames = 0;
  game.restore(snap);
  assert.equal(p.glowFrames, 77);
  assert.doesNotThrow(() => JSON.stringify(game));
  p.respawn(0, -200);
  assert.equal(p.glowFrames, 0, 'respawn clears it');
});

test('the CPU Looksmaxxer flashes the Ring Light, pokes with the stick and Mogs', () => {
  const used = new Set();
  for (let seed = 1; seed <= 20 && used.size < 3; seed++) { // (he Mogs in one match in four)
    const game = new Game({ players: 0, cpuSeed: seed, characters: ['looks', 'brawler'], stocks: 2 });
    const lk = game.fighters[0];
    for (let i = 0; i < 60 * 90 && game.phase !== 'over'; i++) {
      game.step([]);
      if (lk.state === 'attack' && ['nspecial', 'sspecial', 'dspecial'].includes(lk.moveId)) used.add(lk.moveId);
    }
  }
  assert.deepEqual([...used].sort(), ['dspecial', 'nspecial', 'sspecial']);
});
