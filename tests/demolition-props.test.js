import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_INPUT } from '../js/input.js';
import { NetPeer } from '../js/netplay.js';
import { linkPair } from '../js/fakenet.js';
import { checksum } from '../js/snapshot.js';
import { onlineSiteGame, siteGame } from '../js/demolition/match.js';
import { CARRY, PROPS, createProp, heldBy, holdPoint } from '../js/demolition/props.js';
import { SITE } from '../js/demolition/site.js';

const input = (o = {}) => ({ ...NO_INPUT, ...o });
const GRAB = input({ shield: true, shieldPressed: true, attack: true, attackPressed: true });
const ATTACK = input({ attack: true, attackPressed: true });

/** Two people on the site, `kind` lying next to the first (at x) and the second at `foe`. */
function setup(kind = 'block', { x = 0, foe = 300, characters = ['brawler', 'kettle'] } = {}) {
  const game = siteGame({ lineup: characters.map((character) => ({ kind: 'player', character })), seed: 5, countdownFrames: 0 });
  const [a, b] = game.fighters;
  for (const d of game.site.barrels) Object.assign(d, { state: 'gone', timer: 1e9 });
  game.site.loose = [];
  game.site.ball.wait = 1e9;
  let prop;
  if (kind === 'drum') prop = Object.assign(game.site.barrels[0], { state: 'idle', x: x + 34, y: 0 });
  else if (kind) game.site.loose.push((prop = createProp('loose50', kind, x + 34, 0)));
  a.placeOnGround(x, game.stage.byId.deck0);
  b.placeOnGround(foe, game.stage.byId.deck0);
  a.facing = 1;
  b.facing = -1;
  const step = (mine = NO_INPUT, theirs = NO_INPUT) => game.step([mine, theirs]);
  const run = (n, mine, theirs) => {
    const seen = [];
    for (let i = 0; i < n; i++) {
      step(mine, theirs);
      seen.push(...game.events.map((e) => ({ ...e })));
    }
    return seen;
  };
  /** Pick it up and stand there with it. */
  const lift = () => {
    step(GRAB);
    run(CARRY.moves.lift.frames + 4);
    assert.equal(a.carry, prop.key);
  };
  return { game, a, b, prop, step, run, lift };
}

test('shield + attack beside a prop lifts it over his head', () => {
  const { a, prop, step, run } = setup();
  step(GRAB);
  assert.equal(a.moveId, 'lift');
  assert.equal(prop.state, 'held');
  run(6);
  assert.equal(prop.y, 0, 'it stays on the floor while he gets under it');
  run(CARRY.moves.lift.frames);
  assert.equal(a.state, 'idle');
  assert.equal(prop.by, a.id);
  assert.ok(Math.abs(prop.x - a.x) < 1 && prop.y < a.y - a.p.ecbHeight, 'over his head');
});

test('a rival in front of him is grabbed instead', () => {
  const { a, prop, step } = setup('block', { foe: 44 });
  step(GRAB);
  assert.equal(a.moveId, 'grab');
  assert.equal(prop.state, 'idle');
});

test('with nothing in reach the press is an ordinary grab', () => {
  const { a, step } = setup(null);
  step(GRAB);
  assert.equal(a.moveId, 'grab');
});

test('carrying slows him down, a heavy fighter less', () => {
  const speed = (character) => {
    const { a, lift, run } = setup('beam', { x: -200, characters: [character, 'kettle'] });
    lift();
    run(30, input({ dirX: 1 }));
    return a.vx / a.p.runSpeed;
  };
  const chud = speed('brawler');
  const juice = speed('kettle');
  assert.ok(chud < 0.8 && chud > 0.5, `Chud at ${chud}`);
  assert.ok(juice > chud, `Juice Boy at ${juice}`);
});

test('attack throws it at somebody, who is hit and launched', () => {
  const { a, b, prop, lift, run } = setup('block', { foe: 230 });
  lift();
  run(1, ATTACK);
  assert.equal(a.moveId, 'hurl');
  const seen = run(60);
  const hit = seen.find((e) => e.type === 'hit');
  assert.ok(hit && hit.id === b.id && hit.by === a.id, 'it hit the other one');
  assert.equal(b.percent, PROPS.block.hit.damage);
  assert.equal(prop.lives, PROPS.block.lives - 1);
  assert.equal(a.carry, null);
  assert.equal(a.burden, 1);
});

test('nobody standing in the way of a forward throw is flown over', () => {
  for (const thrower of ['brawler', 'kettle', 'slugger']) {
    for (const foe of [80, 140, 200, 260]) {
      const { b, lift, run } = setup('block', { foe, characters: [thrower, 'brawler'] });
      lift();
      run(1, ATTACK);
      run(50);
      assert.ok(b.percent > 0, `${thrower} at ${foe}`);
    }
  }
});

test('a direction aims it: up lobs, down slams, back turns him round', () => {
  const thrown = (dir) => {
    const s = setup('block', { foe: 400 });
    s.lift();
    s.run(1, input({ ...dir, attack: true, attackPressed: true }));
    return { a: s.a, ...s.run(16).find((e) => e.type === 'hurl') };
  };
  const up = thrown({ dirY: -1, up: true });
  assert.ok(up.vy < -10 && up.a.grounded);
  assert.ok(thrown({ dirY: 1, down: true }).vy > 10);
  const back = thrown({ dirX: -1 });
  assert.ok(back.vx < -10 && back.a.facing === -1);
});

test('a thrown drum goes off on what it hits', () => {
  const { b, lift, run, prop } = setup('drum', { x: -150, foe: 110 });
  lift();
  run(1, ATTACK);
  const seen = run(60);
  assert.ok(seen.some((e) => e.type === 'boom'));
  assert.ok(b.percent >= SITE.boomHit.damage);
  assert.equal(prop.state, 'gone');
});

test('hit while he carries one, he drops it', () => {
  const { a, prop, lift, run } = setup('block');
  lift();
  a.applyHit({ vx: -4, vy: -4, hitstun: 20, facing: 1 });
  run(1);
  assert.equal(prop.state, 'falling');
  assert.equal(a.carry, null);
  run(60);
  assert.equal(prop.state, 'idle');
  assert.equal(prop.y, 0);
});

test('a drum struck over his head is lit, and goes off there', () => {
  const { game, a, b, prop, lift, run } = setup('drum', { foe: 62 });
  lift();
  b.y = b.prevY = -60; // up level with it
  b.groundId = null;
  b.setState('air');
  b.startMove('fair');
  const seen = run(30);
  assert.ok(seen.some((e) => e.type === 'fuse'), 'lit');
  if (prop.state === 'held') assert.equal(heldBy(game.site, a), prop);
  const later = run(SITE.barrel.fuse + 4);
  assert.ok([...seen, ...later].some((e) => e.type === 'boom'));
  assert.ok(a.percent > 0);
});

test('a grab timed to a throw catches it', () => {
  const { game, a, b, step } = setup(null, { foe: 200 });
  const q = Object.assign(createProp('loose60', 'block', 80, -40, 'thrown'), { vx: 14, owner: a.id, n: 9 });
  game.site.loose.push(q);
  for (let i = 0; i < 12 && q.state === 'thrown'; i++) step(NO_INPUT, b.x - q.x < 95 ? GRAB : input({ shield: true }));
  assert.equal(q.state, 'held');
  assert.equal(q.by, b.id);
  assert.equal(b.percent, 0);
});

test('shield sets it down again, whole', () => {
  const { a, prop, lift, run } = setup('drum');
  lift();
  run(1, input({ shield: true, shieldPressed: true }));
  assert.equal(a.moveId, 'setdown');
  const seen = run(40);
  assert.equal(prop.state, 'idle');
  assert.equal(prop.y, 0);
  assert.ok(prop.x > a.x);
  assert.ok(!seen.some((e) => e.type === 'fuse' || e.type === 'boom'));
});

test('broken walls and floor leave something to throw', () => {
  const { game, run } = setup(null, { x: 0 });
  game.site.wallL[0] = 0.01;
  game.fighters[0].placeOnGround(-350, game.stage.byId.deck0);
  game.fighters[0].facing = -1;
  run(1, ATTACK);
  run(200);
  assert.ok(game.site.loose.length >= 1);
  assert.ok(game.site.loose.every((q) => q.kind === 'brick' && q.x > SITE.deck.left && q.state === 'idle'));
  assert.ok(game.site.loose.length <= CARRY.most);
});

test('a held prop follows the same path after a snapshot', () => {
  const { game, a, lift, step } = setup('slab', { foe: 260 });
  lift();
  step(ATTACK);
  for (let i = 0; i < 5; i++) step();
  const snap = game.snapshot();
  const play = () => {
    for (let i = 0; i < 60; i++) step(i % 9 === 0 ? input({ dirX: 1 }) : NO_INPUT);
    return JSON.stringify([game.site, game.fighters.map((f) => [f.x, f.y, f.percent, f.state])]);
  };
  const first = play();
  game.restore(snap);
  assert.equal(play(), first);
  assert.ok(Array.isArray(holdPoint(a, createProp('x', 'block', 0, 0))));
});

test('CPUs pick things up and throw them, now and then', () => {
  let lifts = 0;
  let throws = 0;
  for (let seed = 1; seed <= 4; seed++) {
    const game = siteGame({ pace: 'slower', seed, lineup: ['brawler', 'kettle', 'slugger', 'brawler'].map((character) => ({ kind: 'cpu', character, level: 'normal' })) });
    while (game.phase !== 'over' && game.frame < 60 * 150) {
      game.step([]);
      for (const e of game.events) {
        if (e.type === 'lift') lifts++;
        if (e.type === 'hurl') throws++;
      }
    }
  }
  assert.ok(throws >= 4 && throws <= 48, `${throws} throws in four matches`);
  assert.ok(lifts >= throws);
});

test('online with lag and loss, both screens end with the same props in the same places', () => {
  const start = {
    n: 1, seed: 1, pace: 'slower', level: 'normal',
    players: [{ seat: 0, character: 'brawler' }, { seat: 1, character: 'kettle' }, { seat: null, character: 'slugger' }, { seat: null, character: 'brawler' }],
  };
  const games = [onlineSiteGame(start), onlineSiteGame(start)];
  const peers = games.map((game, local) => new NetPeer({ game, local }));
  const links = linkPair({ rtt: 120, jitter: 60, loss: 0.05, seed: 8 });
  // The two people lift and throw whenever they can.
  const play = (f, n) => (heldBy(f.game.site, f.me) ? input({ dirX: f.me.facing, attack: n % 30 === 0, attackPressed: n % 30 === 0 })
    : n % 50 < 6 ? GRAB : input({ dirX: n % 400 < 200 ? 1 : -1 }));
  const seen = { hurl: 0 };
  let now = 0;
  const stop = 1500;
  for (const p of peers) p.stopAt = stop;
  for (let n = 0; n < stop * 3 && !peers.every((p) => p.game.frame === stop && p.settled === stop && !p.syncWait); n++) {
    now += 1000 / 60;
    peers.forEach((peer, i) => {
      for (const msg of links[1 - i].receive(now)) peer.receive(msg, 1 - i);
      const was = peer.game.site.throws;
      peer.tick(play({ game: peer.game, me: peer.game.fighters[i] }, n));
      if (!i) seen.hurl += Math.max(0, peer.game.site.throws - was);
      for (const { msg } of peer.flush()) links[i].send(now, msg);
    });
  }
  assert.ok(seen.hurl >= 2, `${seen.hurl} throws`);
  assert.ok(peers[0].stats.rollbacks > 0);
  assert.equal(peers[0].stats.desyncs, 0);
  assert.equal(checksum(games[0].snapshot()), checksum(games[1].snapshot()));
});
