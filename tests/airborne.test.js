// How the 3D fighters look in the air between moves (js/airborne.js): one flowing jump, not still poses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Airborne, along } from '../js/airborne.js';
import { CHARACTERS } from '../js/config.js';

const DOWN = Math.PI / 2;
const TAU = Math.PI * 2;

/** A full hop and the fall after it, from the character's own numbers; `double`: jumps again on that step. */
function jump(key, { style = {}, vx = 0, double = null, ahead = null } = {}) {
  const p = CHARACTERS[key];
  const f = { p, vx, vy: -p.fullHopVelocity, facing: 1, doubleJumpTimer: 0 };
  const air = new Airborne(style);
  const out = [];
  for (let i = 0; i < 70; i++) {
    if (i === double) [f.vy, f.doubleJumpTimer] = [-p.fullHopVelocity, p.doubleJumpSpinFrames];
    out.push({ ...air.step(f, i ? null : ahead), lead: air.lead });
    f.vy = Math.min(p.maxFallSpeed, f.vy + p.gravity);
    if (f.doubleJumpTimer > 0) f.doubleJumpTimer--;
  }
  return out;
}

test('a jump runs from the push off to the reach for the floor', () => {
  const p = CHARACTERS.brawler;
  assert.equal(along({ p, vy: -p.fullHopVelocity }), 0);
  assert.equal(along({ p, vy: 0 }), 0.5);
  assert.equal(along({ p, vy: p.maxFallSpeed }), 1);
  const poses = jump('brawler');
  const top = poses.reduce((a, b) => (Math.abs(b.along - 0.5) < Math.abs(a.along - 0.5) ? b : a));
  const last = poses.at(-1);
  assert.ok(poses[0].legs.N[1] < 0.3 && last.legs.N[1] < 0.6, 'legs long at both ends');
  assert.ok(top.legs.N[1] > 1.4 && top.legs.F[1] > 1.4, 'knees gathered at the top');
});

test('nobody hangs in the air in one pose', () => {
  for (const [key, style] of [['brawler', {}], ['slugger', { lead: 'F' }], ['napoleon', { raise: -0.9, tread: 0.05 }]]) {
    for (const vx of [0, 5]) {
      const poses = jump(key, { style, vx });
      const parts = (q) => [q.armN, q.armF, ...q.legs.N, ...q.legs.F];
      for (let i = 8; i < 44; i++) {
        const moved = parts(poses[i]).reduce((sum, v, k) => sum + Math.abs(v - parts(poses[i - 1])[k]), 0);
        assert.ok(moved > 0.02, `${key} at ${i}: ${moved}`);
        assert.ok(moved < 0.8, `${key} jumps at ${i}: ${moved}`);
      }
    }
  }
});

test('off a run it is a leap, off whichever foot was ahead', () => {
  const [up] = jump('brawler');
  for (const lead of ['N', 'F']) {
    const poses = jump('brawler', { vx: 6, ahead: lead });
    const trail = lead === 'N' ? 'F' : 'N';
    assert.equal(poses[0].lead, lead);
    assert.ok(poses[12].legs[lead][0] < DOWN - 0.8 && poses[12].legs[trail][0] > DOWN + 0.5, 'one leg out in front, one behind');
    assert.ok(poses[0].lean > up.lean + 0.1);
  }
  const back = jump('brawler', { vx: -5 });
  assert.ok(back[30].lean < jump('brawler')[30].lean, 'sat back into it, drifting backwards');
});

test('the second jump goes round once, curled up in the middle of it', () => {
  const n = CHARACTERS.brawler.doubleJumpSpinFrames;
  const poses = jump('brawler', { double: 20 });
  const round = poses.slice(20, 20 + n);
  for (let i = 1; i < n; i++) assert.ok(round[i].turn >= round[i - 1].turn);
  assert.ok(round.at(-1).turn > TAU * 0.95 && poses[20 + n].turn === 0, 'and ends upright');
  assert.ok(round[Math.floor(n / 3)].legs.N[1] > 1.9, 'knees to his chest');
  assert.notEqual(poses[19].lead, poses[21].lead);
  // Upright instead, on one leg.
  const twirl = jump('napoleon', { style: { twirl: true }, double: 20 })[24].legs;
  assert.ok(Math.min(twirl.N[1], twirl.F[1]) < 0.4 && Math.max(twirl.N[1], twirl.F[1]) > 1.5);
});

test('off an edge there is nothing to gather for, and a fast drop is heel first', () => {
  const p = CHARACTERS.brawler;
  const f = { p, vx: 0, vy: 0.5, facing: 1, doubleJumpTimer: 0 };
  const air = new Airborne();
  assert.ok(air.step(f).legs.N[1] < 1.3);
  const fall = air.step({ ...f, vy: p.maxFallSpeed });
  const dart = air.step({ ...f, vy: p.fastFallSpeed });
  assert.ok(Math.abs(dart.legs.N[1] - dart.legs.F[1]) > 0.6 && Math.abs(fall.legs.N[1] - fall.legs.F[1]) < 0.6, 'one knee up, one leg straight');
  air.land();
  assert.equal(air.off, false);
});
