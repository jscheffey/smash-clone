// The portable toilet the crane sets down on the Demolition Site (loo.js): when and where it comes, what
// it is to stand by, on and under, what breaks it, and the bowl it leaves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROSTER } from '../js/config.js';
import { NO_INPUT } from '../js/input.js';
import { checksum } from '../js/snapshot.js';
import { LOO, dodgeLoo, looRect, passLoo } from '../js/demolition/loo.js';
import { siteGame } from '../js/demolition/match.js';
import { PACES } from '../js/demolition/pace.js';
import { QUIET } from '../js/demolition/practice.js';

/** Two on the deck and nothing of the site's own going on but a toilet, due at once. */
function pair(ax = -60, bx = -300, { times = {}, step: wait = 0 } = {}) {
  const game = siteGame({ pace: 'slower', seed: 1, countdownFrames: 0, squeezeStart: null, times: { ...QUIET, loo: [1, 1e9], ...times }, lineup: [{ kind: 'player', character: 'brawler' }, { kind: 'dummy', character: 'brawler' }] });
  const [a, b] = game.fighters;
  a.placeOnGround(ax, game.stage.byId.deck0);
  b.placeOnGround(bx, game.stage.byId.deck0);
  a.facing = 1;
  const seen = [];
  const step = (input = NO_INPUT, n = 1) => {
    for (let i = 0; i < n; i++) {
      game.step([{ ...NO_INPUT, ...input }]);
      seen.push(...game.events);
    }
  };
  const st = game.site;
  const until = (state, most = 600) => {
    for (let i = 0; st.loo.state !== state; i++) {
      assert.ok(i < most, `never ${state}`);
      step();
    }
  };
  step(NO_INPUT, wait);
  const of = (type, more = {}) => seen.filter((e) => e.type === type && Object.entries(more).every(([k, v]) => e[k] === v));
  return { game, a, b, st, seen, step, until, of };
}
const RIGHT = { right: true, dirX: 1 };

test('it is lowered gently, stands, and is as solid as it looks', () => {
  const s = pair();
  s.until('stands');
  assert.equal(s.of('looarrive').length, 1);
  assert.equal(s.of('looland').length, 1);
  assert.deepEqual([s.st.loo.x, s.st.loo.y], [112, 0]);
  s.step(RIGHT, 90);
  const { left, top } = looRect(s.st.loo);
  assert.ok(Math.abs(s.a.x + s.a.p.ecbWidth / 2 - left) < 1, 'walked up against it');
  // And on top of it.
  Object.assign(s.a, { x: 112, y: top - 60, vx: 0, vy: 0, state: 'air', groundId: null });
  s.step(NO_INPUT, 60);
  assert.deepEqual([s.a.groundId, s.a.y], ['loo', top]);
  assert.equal(s.st.loo.state, 'stands');
});

test('the crane puts it where fewer people are, and next time on the other side if nobody is about', () => {
  assert.equal((() => { const s = pair(112, -300); s.until('lowering'); return s.st.loo.x; })(), -112);
  const s = pair(-20, 20, { times: { loo: [1, 60] } });
  s.until('lowering');
  const first = s.st.loo.x;
  s.until('stands');
  s.st.loo.state = 'gone';
  s.st.loo.timer = 60;
  s.until('lowering');
  assert.equal(s.st.loo.x, -first);
});

test('a body going fast enough goes through it; a slower one bounces off', () => {
  for (const [vx, breaks] of [[16, true], [5, false]]) {
    const s = pair(-300, -200);
    s.until('stands');
    s.b.placeOnGround(40, s.game.stage.byId.deck0);
    s.b.applyHit({ vx, vy: -3, hitstun: 60, facing: -1 });
    s.step(NO_INPUT, 30);
    const [e] = s.of('break', { kind: 'loo' });
    assert.equal(!!e, breaks, `at ${vx}`);
    if (breaks) {
      assert.equal(e.cause, 'smash');
      assert.ok(s.b.x > looRect(e).right || s.b.x > e.rect.right, 'out of the far side');
    } else assert.ok(s.b.x < 112 - LOO.w / 2);
  }
});

test('it takes several hits to break by hand', () => {
  const s = pair();
  s.until('stands');
  s.a.placeOnGround(112 - LOO.w / 2 - s.a.p.ecbWidth / 2 - 2, s.game.stage.byId.deck0);
  let hits = 0;
  for (let i = 0; i < 900 && s.st.loo.state === 'stands'; i++) {
    const press = i % 45 === 0;
    s.step({ ...RIGHT, attack: press, attackPressed: press });
  }
  hits = s.of('crack', { kind: 'loo' }).length;
  assert.equal(s.st.loo.state, 'gone');
  assert.ok(hits >= 1 && hits <= 6, `${hits} hits before the last`);
});

test('whoever is under it when it lands is knocked out from under, and nobody is left inside', () => {
  const s = pair(112, 104);
  s.st.loo.x = 112;
  Object.assign(s.st.loo, { state: 'lowering', hp: LOO.hp, y: -200, n: 1, hit: [] });
  s.until('stands');
  s.step();
  assert.equal(s.of('hit', { item: 'loo' }).length, 2);
  const box = looRect(s.st.loo);
  for (const f of [s.a, s.b]) assert.ok(f.x + f.p.ecbWidth / 2 <= box.left || f.x - f.p.ecbWidth / 2 >= box.right || f.y <= box.top, f.id);
});

test('its slab gone, it falls and bursts below', () => {
  const s = pair();
  s.until('stands');
  s.st.deck[4] = 0; // the slab it stands on
  s.until('gone', 200);
  const [e] = s.of('break', { kind: 'loo' });
  assert.equal(e.cause, 'land');
  assert.ok(e.rect.bottom > 200, 'on the level below');
});

test('the bowl it leaves can be picked up and thrown', () => {
  const s = pair(-300, -200);
  s.until('stands');
  s.st.loo.hp = 1;
  s.a.placeOnGround(112 - LOO.w / 2 - s.a.p.ecbWidth / 2 - 2, s.game.stage.byId.deck0);
  for (let i = 0; i < 60 && s.st.loo.state === 'stands'; i++) s.step({ ...RIGHT, attack: !i, attackPressed: !i });
  s.step(NO_INPUT, 90);
  const bowl = s.st.loose.find((q) => q.kind === 'bowl');
  assert.equal(bowl.state, 'idle');
  s.st.loose = [bowl]; // (nothing else in reach)
  s.a.placeOnGround(bowl.x - 36, s.game.stage.byId.deck0);
  s.a.facing = 1;
  s.step({ shield: true, shieldPressed: true, attack: true, attackPressed: true });
  s.step(NO_INPUT, 40);
  assert.equal(bowl.state, 'held');
  s.a.placeOnGround(-200, s.game.stage.byId.deck0); // (it may have slid to the far end)
  s.b.placeOnGround(s.a.x + 150, s.game.stage.byId.deck0);
  s.step({ ...RIGHT, attack: true, attackPressed: true });
  s.step(NO_INPUT, 60);
  assert.equal(s.of('hit', { item: 'bowl' }).length, 1);
  assert.ok(s.b.percent > 0);
});

test('it comes partway through a match, clear of the ball, the drums and the finale', () => {
  const { site } = PACES.slower;
  let came = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const game = siteGame({ pace: 'slower', seed, lineup: [0, 1, 2, 0].map((k) => ({ kind: 'cpu', character: ROSTER[k], level: 'normal' })) });
    while (game.phase !== 'over' && game.frame < 7200) {
      game.step([]);
      if (!game.events.some((e) => e.type === 'looarrive')) continue;
      came++;
      const st = game.site;
      assert.ok(game.clock >= site.loo[0] && game.clock <= site.jib - LOO.last);
      assert.equal(st.jib.mode, 'up');
      assert.ok(!['haul', 'swing'].includes(st.ball.mode));
      assert.ok(!st.barrels.some((b) => b.state === 'lowering' || b.state === 'fused'));
    }
  }
  assert.ok(came >= 6, `${came} in six matches`);
});

test('a CPU steps out from under it, and goes over it or through it', () => {
  const s = pair(100);
  s.until('lowering');
  s.st.loo.x = 112;
  s.st.loo.y = -200;
  const brain = { random: () => 0.5, tick: 0 };
  const want = { dirX: 1, attack: true };
  assert.equal(dodgeLoo(brain, s.a, s.st.loo, want), true);
  assert.deepEqual([want.dirX, want.attack], [-1, false]);
  assert.equal(dodgeLoo({ random: () => 0.95 }, s.a, s.st.loo, { dirX: 1 }), false, 'one in ten never looks up');
  s.until('stands');
  s.a.placeOnGround(looRect(s.st.loo).left - s.a.p.ecbWidth / 2 - 3, s.game.stage.byId.deck0);
  const go = (chance) => {
    const w = { dirX: 1 };
    passLoo({ random: () => chance, tick: 0 }, s.a, s.st.loo, w);
    return w;
  };
  assert.equal(go(0.9).jump, true);
  assert.equal(go(0.1).attack, true);
});

test('rolled back halfway through the drop, it all plays out the same', () => {
  const s = pair(100, 60);
  s.until('lowering');
  s.step(NO_INPUT, 40);
  const snap = s.game.snapshot();
  const play = () => {
    s.step(RIGHT, 160);
    return checksum(s.game.snapshot());
  };
  const first = play();
  s.game.restore(snap);
  assert.equal(play(), first);
});
