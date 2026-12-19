// Headless tests for defence: shield, shield break, roll, air dodge, and the lying-flat hurtbox.
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMBAT, FIGHTER, MOVES } from '../js/config.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';

const input = (fields = {}) => ({ ...NO_INPUT, ...fields });
const ATTACK = input({ attack: true, attackPressed: true });
const SHIELD = input({ shield: true, shieldPressed: true });
const HOLD_SHIELD = input({ shield: true });

/** Player `gap` wu left of the dummy, facing it. */
function duel(gap = 50) {
  const game = new Game({ opponent: 'dummy' });
  const p = game.fighter;
  const d = game.dummy;
  p.placeOnGround(d.x - gap, game.stage.byId.main);
  p.facing = 1;
  return { game, p, d };
}

/** Step with [player frame, dummy frame] until check() is truthy; returns it. */
function stepUntil(game, check, frames, limit = 300) {
  for (let i = 0; i < limit; i++) {
    game.step(typeof frames === 'function' ? frames(i) : frames);
    const r = check();
    if (r) return r;
  }
  throw new Error(`condition not reached in ${limit} steps`);
}

test('holding shield on the ground puts the shield up; letting go drops it', () => {
  const { game, d } = duel();
  game.step([NO_INPUT, SHIELD]);
  assert.equal(d.state, 'shield');
  for (let i = 0; i < 10; i++) game.step([NO_INPUT, HOLD_SHIELD]);
  assert.equal(d.state, 'shield');
  assert.ok(d.shieldHp < FIGHTER.shieldMax, 'holding should wear the shield down');
  game.step([NO_INPUT, NO_INPUT]);
  assert.equal(d.state, 'idle');
});

test('a shielded hit does no damage and no launch, wears the shield and pushes back', () => {
  const { game, p, d } = duel();
  game.step([ATTACK, SHIELD]);
  const ev = stepUntil(game, () => game.events.find((e) => e.type === 'shieldhit' || e.type === 'hit'), [NO_INPUT, HOLD_SHIELD]);
  assert.equal(ev.type, 'shieldhit');
  assert.equal(d.percent, 0);
  assert.equal(d.state, 'shield');
  const expectedHp = FIGHTER.shieldMax - MOVES.jab.damage * COMBAT.shieldDamage;
  assert.ok(d.shieldHp <= expectedHp && d.shieldHp > expectedHp - 1, `shield ${d.shieldHp}`);
  assert.ok(d.vx > 0, 'pushed away from the attacker');
  assert.ok(d.hitpause > 0 && p.hitpause > 0, 'both freeze briefly');
});

test('a worn-out shield breaks: popped up, dizzy, shield refilled', () => {
  const { game, d } = duel();
  game.step([NO_INPUT, SHIELD]);
  stepUntil(game, () => game.events.some((e) => e.type === 'shieldbreak'), [NO_INPUT, HOLD_SHIELD], 1000);
  assert.equal(d.state, 'hitstun');
  assert.equal(d.hitstunFrames, FIGHTER.shieldBreakStun);
  assert.ok(d.vy < 0 && !d.grounded, 'pops up into the air');
  assert.equal(d.shieldHp, FIGHTER.shieldMax);
  // Dizzy means no control: shield and jump do nothing until the stun is over.
  for (let i = 0; i < 20; i++) game.step([NO_INPUT, input({ shield: true, jump: true, jumpPressed: i === 0 })]);
  assert.equal(d.state, 'hitstun');
});

test('the shield grows back while it is down', () => {
  const { game, d } = duel();
  d.shieldHp = 10;
  for (let i = 0; i < 20; i++) game.step();
  assert.ok(Math.abs(d.shieldHp - (10 + 20 * FIGHTER.shieldRegen)) < 1e-9);
});

test('shield plus a direction rolls that way, untouchable for a while, then faces back', () => {
  const { game, p } = duel();
  const x0 = p.x;
  game.step(input({ shield: true, shieldPressed: true, dirX: 1 }));
  assert.equal(p.state, 'roll');
  assert.equal(p.facing, 1);
  const [from, to] = FIGHTER.rollIntangible;
  game.step(); // stateFrame 1
  for (let f = 2; f < FIGHTER.rollFrames; f++) {
    game.step();
    assert.equal(p.intangible, f >= from && f < to, `frame ${f}`);
  }
  game.step();
  assert.equal(p.state, 'idle');
  assert.equal(p.facing, -1, 'rolled past: faces back');
  assert.ok(p.x - x0 > 100, `rolled ${p.x - x0} wu`);
});

test('a rolling fighter is not hit while intangible, and is hit after', () => {
  const { game, p, d } = duel(40);
  // The dummy rolls toward the player as the jab comes out: the jab passes through.
  game.step([ATTACK, input({ shield: true, shieldPressed: true, dirX: -1 })]);
  for (let i = 0; i < 10; i++) game.step();
  assert.equal(d.percent, 0);
  assert.equal(p.hitIds.length, 0, 'an intangible target is not marked as hit');
});

test('air dodge: once per airtime, intangible, restored on landing', () => {
  const { game, p } = duel();
  p.respawn(-200, -300);
  game.step(input({ shield: true, shieldPressed: true, dirX: 1 }));
  assert.equal(p.state, 'airdodge');
  assert.ok(p.vx > 0);
  for (let i = 0; i < 3; i++) game.step();
  assert.ok(p.intangible);
  stepUntil(game, () => p.state === 'air', NO_INPUT, 60);
  game.step(SHIELD);
  assert.equal(p.state, 'air', 'second air dodge in one airtime');
  stepUntil(game, () => p.grounded, NO_INPUT);
  assert.equal(p.airDodgeUsed, false);
});

test('landing during an air dodge ends it', () => {
  const { game, p } = duel();
  p.respawn(-200, -20);
  game.step(SHIELD);
  assert.equal(p.state, 'airdodge');
  stepUntil(game, () => p.grounded, NO_INPUT, 60);
  assert.equal(p.state, 'landing', 'a short landing lag');
  for (let i = 0; i < p.p.landFrames; i++) game.step(NO_INPUT);
  assert.equal(p.state, 'idle');
});

test('a fighter skidding on the ground in hitstun has a low, wide hurtbox', () => {
  const { p, game } = duel();
  const standing = p.hurtboxRect();
  p.applyHit({ vx: 6, vy: 0, hitstun: 30, facing: -1 });
  assert.ok(p.lying);
  const lying = p.hurtboxRect();
  assert.equal(lying.bottom, standing.bottom, 'still on the floor');
  assert.ok(lying.top > standing.top + 30, 'much lower');
  assert.ok(lying.right - lying.left > standing.right - standing.left, 'wider');
  // A high jab sails over a lying fighter.
  const high = { left: p.x - 20, right: p.x + 20, top: p.y - 70, bottom: p.y - 45 };
  assert.ok(high.bottom < lying.top);
  game.step();
  // In the air it is upright again.
  p.respawn(0, -300);
  p.applyHit({ vx: 0, vy: -5, hitstun: 30, facing: 1 });
  assert.equal(p.lying, false);
  assert.deepEqual(p.hurtboxRect().top, p.y - FIGHTER.hurtbox.h);
});

test('stays deterministic with shields, rolls and dodges mashed', () => {
  const run = () => {
    const game = new Game({ players: 2 });
    let seed = 99;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const frame = () => {
      const shield = rand() < 0.3;
      return input({
        dirX: [-1, 0, 1][Math.floor(rand() * 3)],
        shield,
        shieldPressed: shield && rand() < 0.5,
        jumpPressed: rand() < 0.05,
        jump: rand() < 0.5,
        attack: rand() < 0.1,
        attackPressed: rand() < 0.1,
      });
    };
    for (let i = 0; i < 1500; i++) game.step([frame(), frame()]);
    return JSON.stringify(game.fighters);
  };
  assert.equal(run(), run());
});
