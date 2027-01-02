// What lies about on the breakable stages behaves like things with weight (js/demolition/props.js),
// and heavy fighters hit and throw harder than light ones (bodies.js, lug.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { airportGame } from '../js/airport/match.js';
import { GATE } from '../js/airport/gate.js';
import { ROLL } from '../js/airport/roll.js';
import { ENGINE, blastAt, stepEngine } from '../js/airport/engine.js';
import { resolveHits } from '../js/combat.js';
import { ROSTER } from '../js/config.js';
import { BALL, createBall, dropBall } from '../js/demolition/ball.js';
import { BOWL } from '../js/demolition/bodies.js';
import { heftOf } from '../js/demolition/lug.js';
import { siteGame } from '../js/demolition/match.js';
import { PROPS, createProp, propRect, sweepProps } from '../js/demolition/props.js';
import { surfaceUnder } from '../js/demolition/bodies.js';

const cpus = (seed) => ({ lineup: [0, 1, 2, 3].map((i) => ({ kind: 'cpu', character: ROSTER[(seed + i) % 5], level: 'normal' })), seed, pace: 'slower' });
const pair = (characters = ['brawler', 'kettle']) => siteGame({ lineup: characters.map((character) => ({ kind: 'player', character })), seed: 2, countdownFrames: 0 });

test('nothing hangs past the end of a floor, and nothing drops through one', () => {
  for (const [make, seed] of [[siteGame, 5], [siteGame, 7], [airportGame, 3]]) {
    const game = make(cpus(seed));
    const hung = {};
    let was = new Map();
    while (game.phase !== 'over' && game.frame < 6000) {
      game.step([]);
      const floors = [...game.stage.solids, ...game.stage.platforms];
      for (const q of game.site.loose) {
        const half = PROPS[q.kind].w / 2;
        const on = (share) => floors.some((s) => Math.abs(s.top - q.y) < 1.3 && q.x + half * share > s.left && q.x - half * share < s.right);
        const tipping = (q.state === 'idle' || q.state === 'falling') && Math.abs(q.vy) < 1.3 && on(1) && !on(0.6);
        hung[q.key] = tipping ? (hung[q.key] ?? 0) + 1 : 0;
        assert.ok(hung[q.key] < 20, `${q.kind} hangs at ${q.x} (seed ${seed}, frame ${game.frame})`);
        const o = was.get(q.key);
        if (o && o.state !== 'held' && q.state !== 'held') assert.ok(q.y - o.y <= Math.max(Math.abs(q.vy), Math.abs(o.vy)) + 15, `${q.kind} went through a floor (seed ${seed}, frame ${game.frame})`);
      }
      was = new Map(game.site.loose.map((q) => [q.key, { y: q.y, vy: q.vy, state: q.state }]));
    }
  }
});

test('two things in one place ease apart, and something sliding slows to a stop', () => {
  const game = pair();
  const { deck0 } = game.stage.byId;
  const [a, b, c] = [createProp('a', 'block', -200, deck0.top), createProp('b', 'block', -200, deck0.top), createProp('c', 'brick', 40, deck0.top - 1)];
  Object.assign(c, { state: 'falling', vx: -5, vy: 1 });
  game.fighters.forEach((f, i) => f.placeOnGround(-330 + 40 * i, deck0));
  game.site.loose = [a, b, c];
  const speeds = [];
  for (let i = 0; i < 90; i++) {
    game.step([]);
    if (c.state === 'falling') speeds.push(-c.vx);
  }
  assert.ok(b.x - a.x >= PROPS.block.w * 0.75);
  assert.equal(c.state, 'idle');
  assert.ok(speeds.length > 6 && speeds.every((v, i) => !i || v <= speeds[i - 1]));
  assert.ok(surfaceUnder(game.stage, c.x, c.y - 1));
});

test('the wrecking ball and the buggy send what lies in their way ahead of them', () => {
  const q = createProp('a', 'suitcase', 0, 0);
  const events = [];
  sweepProps({ loose: [q] }, 9, () => false, events);
  assert.equal(q.state, 'idle');
  sweepProps({ loose: [q] }, 9, (r) => r.left === propRect(q).left, events);
  assert.equal(q.state, 'falling');
  assert.ok(q.vx > 6 && q.vy < -3);
  assert.equal(events[0].type, 'propshove');
});

test('a ball hanging still when its crane falls is swung in over the site', () => {
  for (const x of [-420, 420]) {
    const ball = Object.assign(createBall(), { x, vx: 0, mode: 'wait' });
    dropBall(ball);
    assert.equal(Math.sign(ball.vx), -Math.sign(x));
    assert.equal(Math.abs(ball.vx), BALL.dropSwing);
  }
});

test('a heavy body goes on through a light one; a light one bounces off a heavy one', () => {
  const kept = {};
  for (const [flier, stood] of [['kettle', 'professor'], ['professor', 'kettle']]) {
    const game = pair([flier, stood]);
    const [f, v] = game.fighters;
    f.placeOnGround(-20, game.stage.byId.deck0);
    v.placeOnGround(0, game.stage.byId.deck0);
    f.applyHit({ vx: 18, vy: -2, hitstun: 60, facing: 1 });
    f.bodyHit = { owner: null, key: 'k', frames: 40, hitIds: [], soft: { ...BOWL, weight: f.p.weight ?? 100 } };
    f.invincible = v.invincible = 0;
    resolveHits(game.fighters, []);
    kept[flier] = f.vx / 18;
  }
  assert.ok(kept.kettle > 0.9 && kept.professor < 0.75, JSON.stringify(kept));
  const [heavy, light] = pair(['kettle', 'slugger']).fighters;
  assert.ok(heftOf(heavy) > 1.15 && heftOf(light) < heftOf(heavy));
});

test("the Airport's engine doesn't pull anyone off its own roof, and blows softer once the jet has left", () => {
  const game = airportGame({ lineup: [{ kind: 'player', character: 'brawler' }, { kind: 'player', character: 'kettle' }], seed: 1, countdownFrames: 0 });
  const [a, b] = game.fighters;
  const st = game.site;
  Object.assign(st.engine, { mode: 'pull', t: 60 });
  a.placeOnGround(GATE.engine.right - 8, game.stage.byId.pod);
  b.placeOnGround(GATE.engine.right + 90, game.stage.byId.deck);
  a.invincible = b.invincible = 0;
  const [ax, bx] = [a.x, b.x];
  stepEngine(game, st, game.fighters, [], {});
  assert.equal(a.x, ax);
  assert.ok(b.x < bx);
  const x = GATE.engine.left - 60;
  st.glass = st.glass.map((panes) => panes.map(() => 0));
  const before = blastAt(st, x, -40);
  st.roll.mode = 'air';
  st.roll.gone = 5000;
  const after = blastAt(st, x, -40);
  // Whoever is thrown off behind the tail can outfly the blast and the wind together.
  assert.ok(after < before);
  const wind = ROLL.speed.at(-1)[1] * ROLL.dragAir;
  for (const character of ROSTER) {
    const [f] = pair([character, 'brawler']).fighters;
    assert.ok(ENGINE.blast * ENGINE.away * ENGINE.aloft + wind < f.p.airSpeed, `${character} ${f.p.airSpeed}`);
  }
});

test('nobody loses a life once the match is decided', () => {
  const game = pair();
  const [a, b] = game.fighters;
  a.stocks = b.stocks = 1;
  b.y = game.stage.blastZone.bottom + 50;
  b.groundId = null;
  game.step([]);
  assert.equal(game.phase, 'over');
  assert.equal(game.winner, a.id);
  a.y = game.stage.blastZone.bottom + 50;
  a.groundId = null;
  game.step([]);
  assert.equal(a.stocks, 1);
  assert.ok(!a.out && a.y < 0);
  assert.ok(!game.events.some((e) => e.type === 'ko'));
});
