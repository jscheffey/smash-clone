// The crane's controls on the Demolition Site (controls.js): who can press them and with what, when they
// answer, which way the ball comes, and that the CPUs put them to use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROSTER } from '../js/config.js';
import { NO_INPUT } from '../js/input.js';
import { checksum } from '../js/snapshot.js';
import { BALL } from '../js/demolition/ball.js';
import { CONTROLS, callCpu, controlsRect } from '../js/demolition/controls.js';
import { siteGame } from '../js/demolition/match.js';
import { PACES } from '../js/demolition/pace.js';
import { QUIET } from '../js/demolition/practice.js';

/** Two standing on the deck, nothing of the site's own going on: the first at `x`, the other well clear. */
function pair(x = 0, { character = 'brawler', other = 'dummy', times = QUIET, wait = 80 } = {}) {
  const game = siteGame({ pace: 'slower', seed: 1, countdownFrames: 0, squeezeStart: null, times, lineup: [{ kind: 'player', character }, { kind: other, character: 'brawler', level: 'normal' }] });
  const [a, b] = game.fighters;
  a.placeOnGround(x, game.stage.byId.deck0);
  b.placeOnGround(-300, game.stage.byId.deck0);
  a.facing = 1;
  const seen = [];
  const step = (input = NO_INPUT, n = 1) => {
    for (let i = 0; i < n; i++) {
      game.step([i ? NO_INPUT : { ...NO_INPUT, ...input }]);
      seen.push(...game.events);
    }
  };
  step(NO_INPUT, wait);
  const count = (type) => seen.filter((e) => e.type === type).length;
  return { game, a, b, step, seen, count, st: game.site };
}
const UP = { attack: true, attackPressed: true, up: true, dirY: -1 };
const JAB = { attack: true, attackPressed: true };

for (const character of ROSTER) {
  test(`${character}: an up attack from under the box calls the ball; a jab goes under it`, () => {
    const s = pair(0, { character });
    assert.equal(s.st.controls.ready, true);
    s.step(JAB, 60);
    assert.equal(s.count('ballcall') + s.count('bonk'), 0, 'the jab');
    s.step(UP, 60);
    assert.equal(s.count('ballcall'), 1);
    const call = s.seen.find((e) => e.type === 'ballcall');
    assert.deepEqual([call.id, call.side], [s.a.id, 1]);
    assert.equal(s.st.controls.ready, false);
    assert.ok(['haul', 'swing'].includes(s.st.ball.mode));
  });
}

test('called, the ball comes sooner than by the clock, from the side it hangs on, and then from the other', () => {
  const s = pair();
  s.step(UP, 30);
  const at = s.game.frame;
  while (s.st.ball.mode !== 'swing') s.step();
  assert.ok(s.game.frame - at < BALL.haul, 'sooner');
  assert.ok(s.st.ball.x > CONTROLS.x, 'from the right');
  assert.ok(!s.st.controls.ready);
  while (s.st.ball.mode !== 'hang') s.step();
  assert.equal(s.st.ball.side, -1);
  while (!s.st.controls.ready) s.step();
  s.step(UP, 30);
  assert.equal(s.count('ballcall'), 2);
  assert.equal(s.seen.findLast((e) => e.type === 'ballcall').side, -1);
});

test('while the lamp is off, hitting the box does nothing but rattle it, once per blow', () => {
  const s = pair(0, { wait: 5 });
  assert.equal(s.st.controls.ready, false);
  s.step(UP, 40);
  assert.equal(s.count('ballcall'), 0);
  assert.equal(s.count('bonk'), 1);
  assert.equal(s.st.ball.mode, 'hang');
});

test('somebody knocked into it, or a block thrown at it, presses it too', () => {
  const s = pair();
  s.b.placeOnGround(-120, s.game.stage.byId.deck0);
  s.b.y = s.b.prevY = -110;
  s.b.lastHitBy = s.a.id;
  s.a.placeOnGround(300, s.game.stage.byId.deck0);
  s.b.applyHit({ vx: 13, vy: -3, hitstun: 40, facing: -1 });
  s.step(NO_INPUT, 20);
  assert.equal(s.count('ballcall'), 1, 'a body');
  assert.equal(s.seen.find((e) => e.type === 'ballcall').id, s.a.id, 'whoever sent them');

  const t = pair(300);
  const q = t.st.loose[0];
  Object.assign(q, { state: 'thrown', owner: t.a.id, n: 1, free: 0, hit: [], x: -90, y: -110, vx: 12, vy: -3 });
  t.step(NO_INPUT, 14);
  assert.equal(t.count('ballcall'), 1, 'a block');
});

test('at the slower pace they work after a quiet start, never with something else going on, and not into the finale', () => {
  const { site } = PACES.slower;
  let lit = 0;
  for (const seed of [2, 9, 14]) {
    const game = siteGame({ seed, pace: 'slower', lineup: [0, 1, 2, 3].map((i) => ({ kind: 'cpu', character: ROSTER[(i + seed) % ROSTER.length], level: 'normal' })) });
    while (game.phase !== 'over' && game.frame < 60 * 150) {
      // (A drum lit on this very step puts the lamp out on the next.)
      const burning = game.site.barrels.some((b) => b.state === 'fused' || b.state === 'thrown');
      game.step([]);
      const st = game.site;
      if (!st.controls.ready) continue;
      lit++;
      assert.ok(game.clock >= site.ready[0]);
      assert.ok(game.clock + CONTROLS.haul + BALL.maxSwing <= site.jib + 1);
      assert.equal(st.jib.mode, 'up');
      assert.ok(!burning);
    }
  }
  assert.ok(lit > 200, `${lit} frames with the lamp on`);
});

test('nobody at the controls: the ball comes by itself in the end', () => {
  const { site } = PACES.slower;
  const s = pair(-330, { times: { drums: [1e9, 1e9, 1e9], loo: [1e9, 1e9], jib: 1e9 }, wait: site.firstWait - 5 });
  assert.equal(s.count('ballwarn'), 0);
  s.step(NO_INPUT, 20);
  assert.equal(s.count('ballwarn'), 1);
  assert.equal(s.count('ballcall'), 0);
  assert.equal(s.st.ball.haul, BALL.haul);
});

test('a CPU goes for them when somebody stands where the ball will come through, and not otherwise', () => {
  const ask = (x, self = -160) => {
    const s = pair(x, { other: 'cpu' });
    s.b.placeOnGround(self, s.game.stage.byId.deck0);
    s.a.placeOnGround(x, s.game.stage.byId.deck0);
    s.b.vx = 0;
    assert.ok(s.st.controls.ready);
    // One that always means to, and at once.
    const brain = { world: s.game, random: () => 0 };
    const want = { dirX: 0, dirY: 0, attack: false, special: true };
    let did = false;
    for (let i = 0; i <= CONTROLS.after[0]; i++) did = callCpu(brain, s.b, want, s.game.stage.byId.deck0);
    return { did, want };
  };
  const there = ask(330);
  assert.ok(there.did);
  assert.deepEqual([there.want.dirX, there.want.special, there.want.attack], [1, false, false], 'over to it');
  const under = ask(330, 4);
  assert.deepEqual([under.want.dirX, under.want.dirY, under.want.attack], [0, -1, true], 'and up at it');
  assert.equal(ask(-330).did, false, 'nobody on that side');
  assert.equal(ask(60, 4).did, false, 'somebody too close to turn its back on');
});

test('the box takes no part in a rollback: the same steps give the same match', () => {
  const game = siteGame({ pace: 'slower', seed: 5, lineup: ['napoleon', 'professor', 'slugger'].map((character) => ({ kind: 'cpu', character, level: 'hard' })) });
  for (let i = 0; i < 700; i++) game.step([]);
  const snap = game.snapshot();
  const run = () => {
    for (let i = 0; i < 700; i++) game.step([]);
    return checksum(game.snapshot());
  };
  const sum = run();
  game.restore(snap);
  assert.equal(run(), sum);
  assert.ok(game.site.controls.calls > 0 || game.site.ball.releases > 0);
});

test('it hangs over everybody but Juice Boy, clear of the planks and under the hung beams', () => {
  const box = controlsRect();
  const game = siteGame({ pace: 'slower', seed: 1, seats: ROSTER.length, lineup: ROSTER.map((character) => ({ kind: 'cpu', character, level: 'easy' })) });
  for (const f of game.fighters) if (f.p.key !== 'kettle' && f.p.art !== 'kettle') assert.ok(-f.p.ecbHeight > box.bottom, f.p.name);
  for (const s of game.stage.platforms) assert.ok(s.right <= box.left || s.left >= box.right || s.bottom < box.top, s.id);
});
