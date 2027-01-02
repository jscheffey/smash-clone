// What a fight leaves on the fighters (marks.js): soot, dust, blue and scuffs. Only the picture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROSTER } from '../js/config.js';
import { MARKS, Marks } from '../js/demolition/marks.js';
import { siteGame } from '../js/demolition/match.js';

const fighter = (more = {}) => ({ id: 'a', x: 0, y: 0, percent: 0, invincible: 0, respawnTimer: 0, p: { ecbHeight: 80 }, ...more });
const boom = { type: 'boom', x: 0, y: -40, radius: 160 };

test('a blast leaves soot by how close it was, none on somebody it cannot touch, and it wears off', () => {
  const at = (x, more) => {
    const m = new Marks();
    m.step(fighter({ x, ...more }), [boom]);
    return m;
  };
  assert.equal(at(20).soot, 1);
  assert.ok(at(150).soot > 0.2 && at(150).soot < 0.7);
  assert.equal(at(300).soot, 0);
  assert.equal(at(20, { invincible: 30 }).soot, 0);
  const m = at(20);
  for (let i = 0; i < 1 / MARKS.soot + 2; i++) m.step(fighter(), []);
  assert.equal(m.soot, 0);
});

test('going through a wall leaves brick dust on whoever did, and the next hit knocks some off', () => {
  const [m, other] = [new Marks(), new Marks()];
  const smash = { type: 'break', kind: 'wall', cause: 'smash', by: 'a' };
  m.step(fighter(), [smash]);
  other.step(fighter({ id: 'b' }), [smash]);
  assert.equal(m.dust, 1);
  assert.ok(m.tone[0] > m.tone[2] * 2, 'red');
  assert.equal(other.dust, 0);
  m.step(fighter(), [{ type: 'hit', id: 'a', by: 'b' }]);
  assert.ok(m.puff > 0.9 && m.dust < 0.7);
  m.step(fighter(), []);
  assert.equal(m.puff, 0);
});

test('scuffs go by damage, and a new life starts clean', () => {
  const m = new Marks();
  const scuffs = [0, 30, 80, 130, 200].map((percent) => {
    m.step(fighter({ percent }), []);
    return m.scuff;
  });
  assert.deepEqual(scuffs, [0, 0, 0.5, 1, 1]);
  m.wet = 1;
  m.step(fighter({ percent: 0, respawnTimer: 40 }), [boom]);
  assert.deepEqual([m.soot, m.dust, m.wet, m.scuff], [0, 0, 0, 0]);
});

test('in real matches everybody is clean most of the time, and somebody gets marked in most of them', () => {
  let [dirty, steps, marked] = [0, 0, 0];
  for (let seed = 1; seed <= 6; seed++) {
    const game = siteGame({ pace: 'slower', seed, lineup: [0, 1, 2, 0].map((k) => ({ kind: 'cpu', character: ROSTER[k], level: 'normal' })) });
    const marks = game.fighters.map(() => new Marks());
    let most = 0;
    while (game.phase !== 'over') {
      game.step([]);
      game.fighters.forEach((f, i) => {
        if (f.out) return;
        marks[i].step(f, game.events);
        const k = Math.max(marks[i].soot, marks[i].dust);
        most = Math.max(most, k);
        steps++;
        if (k > 0.25) dirty++;
      });
    }
    if (most > 0.8) marked++;
  }
  assert.ok(dirty / steps < 0.25, `${dirty / steps}`);
  assert.ok(marked >= 4, `${marked} of 6`);
});
