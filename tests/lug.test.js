// Picking up, carrying and throwing a knocked-out fighter on the breakable stages (js/demolition/lug.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemHit } from '../js/combat.js';
import { NO_INPUT } from '../js/input.js';
import { NetPeer } from '../js/netplay.js';
import { linkPair } from '../js/fakenet.js';
import { checksum } from '../js/snapshot.js';
import { onlineSiteGame, siteGame } from '../js/demolition/match.js';
import { airportGame } from '../js/airport/match.js';
import { LUG } from '../js/demolition/lug.js';
import { CARRY, createProp } from '../js/demolition/props.js';

const input = (o = {}) => ({ ...NO_INPUT, ...o });
const GRAB = input({ shield: true, shieldPressed: true, attack: true, attackPressed: true });
const ATTACK = input({ attack: true, attackPressed: true });

/** `a` standing, `v` out cold on the floor next to him, and `other` further off. */
function setup({ characters = ['brawler', 'kettle', 'slugger'], gap = 50, other = 300, percent = 30 } = {}) {
  const game = siteGame({ lineup: characters.map((character) => ({ kind: 'player', character })), seed: 5, countdownFrames: 0 });
  const [a, v, o] = game.fighters;
  for (const d of game.site.barrels) Object.assign(d, { state: 'gone', timer: 1e9 });
  game.site.loose = [];
  game.site.ball.wait = 1e9;
  const { deck0 } = game.stage.byId;
  a.placeOnGround(0, deck0);
  v.placeOnGround(gap, deck0);
  o.placeOnGround(other, deck0);
  a.facing = 1;
  const seen = [];
  const step = (mine = NO_INPUT, theirs = NO_INPUT, third = NO_INPUT) => {
    game.step([mine, theirs, third]);
    seen.push(...game.events.map((e) => ({ ...e })));
  };
  const run = (n, mine, theirs) => {
    for (let i = 0; i < n; i++) step(mine, theirs);
  };
  // Down and out where they are.
  const knockOut = (f = v) => {
    const at = f.x;
    itemHit(game, f, { damage: 1, baseKnockback: 17, knockbackGrowth: 0, angle: 90 }, 1, { x: f.x, y: f.y - 30, item: 'crane' }, []);
    Object.assign(f, { vx: 0, vy: 0, hitpause: 0, limp: 70, limpDown: true, percent });
    f.placeOnGround(at, deck0);
    f.state = 'hitstun';
    f.hitstunFrames = 90;
  };
  knockOut();
  const lift = () => {
    step(GRAB);
    assert.equal(a.lugs, v.id);
    run(CARRY.moves.lift.frames + 1);
    assert.equal(a.state, 'idle');
  };
  return { game, a, v, o, step, run, seen, lift, knockOut };
}

test('shield + attack beside someone knocked out heaves them overhead', () => {
  const { a, v, lift } = setup();
  lift();
  assert.equal(v.state, 'grabbed');
  assert.equal(v.limp ?? 0, 0);
  assert.ok(Math.abs(v.x - a.x) < 1);
  assert.ok(v.y < a.y - 40, `held high: ${v.y}`);
});

test('he can walk about with them, slower', () => {
  const { a, v, run, lift } = setup();
  lift();
  run(25, input({ dirX: -1 }));
  assert.ok(a.x < -40, `walked to ${a.x}`);
  assert.ok(Math.abs(v.x - a.x) < 12, 'they came along');
  assert.ok(Math.abs(a.vx) < a.p.runSpeed * 0.9);
});

test('somebody on their feet is grabbed as ever, not picked up', () => {
  const { a, v, step } = setup();
  Object.assign(v, { limp: 0, hitstunFrames: 0 });
  v.setState('idle');
  step(GRAB);
  assert.equal(a.lugs, null);
  assert.equal(a.moveId, 'grab');
});

test('attack throws them the way that is held, and they hit whoever they meet', () => {
  const { game, a, v, o, step, run, seen, lift } = setup({ other: 170 });
  lift();
  step({ ...ATTACK, dirX: 1 });
  run(CARRY.moves.hurl.release + 40);
  const thrown = seen.find((e) => e.type === 'throw');
  assert.equal(thrown.id, v.id);
  assert.equal(thrown.by, a.id);
  assert.equal(thrown.dir, 1);
  assert.equal(a.lugs, null);
  assert.equal(v.percent, 30 + LUG.throws.hurl.damage);
  assert.ok(o.percent > 0, 'the third one was in the way');
  assert.ok(seen.some((e) => e.type === 'hit' && e.id === o.id && e.body && e.by === a.id));
  assert.ok(game.phase === 'play');
});

test('every fighter can carry and throw every other, three ways', () => {
  const all = ['brawler', 'kettle', 'slugger', 'napoleon', 'professor'];
  for (const one of all) {
    for (const two of all) {
      for (const dir of [{ dirX: -1 }, { dirY: -1, up: true }, { dirY: 1, down: true }]) {
        const { a, v, step, run, seen, lift } = setup({ characters: [one, two, 'brawler'], other: 390 });
        lift();
        step({ ...ATTACK, ...dir });
        run(20);
        const e = seen.find((x) => x.type === 'throw');
        assert.ok(e, `${one} threw ${two} ${JSON.stringify(dir)}`);
        assert.equal(v.state, 'hitstun');
        assert.equal(a.lugs, null);
      }
    }
  }
});

test('they get loose in the end, sooner if they mash, and can not be picked straight up again', () => {
  const loose = (theirs) => {
    const s = setup();
    s.step(GRAB);
    let n = 0;
    while (s.v.state === 'grabbed' && n < 300) s.step(NO_INPUT, theirs(n++));
    assert.ok(s.seen.some((e) => e.type === 'grabescape' && e.id === s.v.id));
    assert.ok(s.v.grabGuard > 0);
    assert.equal(s.a.lugs, null);
    return n;
  };
  const still = loose(() => NO_INPUT);
  const mashing = loose((n) => (n % 6 === 0 ? ATTACK : NO_INPUT));
  assert.ok(Math.abs(still - LUG.frames) < 4, `${still}`);
  assert.ok(mashing > CARRY.moves.lift.frames + 20 && mashing < still - 25, `${mashing} of ${still}`);
});

test('shield drops them; being hit makes him drop them', () => {
  for (const how of ['shield', 'hit', 'out']) {
    const { game, a, v, step, run, lift } = setup();
    lift();
    if (how === 'shield') step(input({ shield: true, shieldPressed: true }));
    else if (how === 'hit') itemHit(game, a, { damage: 10, baseKnockback: 9, knockbackGrowth: 0, angle: 40 }, -1, { x: a.x, y: -40, item: 'block' }, []);
    else a.y = 2000;
    run(3);
    assert.equal(a.lugs, null, how);
    assert.equal(v.grabbedBy, null, how);
    assert.notEqual(v.state, 'grabbed', how);
    run(60);
    assert.ok(v.grounded && Math.abs(v.x - 0) < 60, `${how}: put down where they were (${v.x})`);
  }
});

test('a knocked-out fighter goes before a block, and a fighter in between before either', () => {
  const near = setup();
  near.game.site.loose.push(createProp('loose50', 'block', 40, 0));
  near.step(GRAB);
  assert.equal(near.a.lugs, near.v.id);
  const between = setup({ gap: 60, other: 40 });
  between.step(GRAB);
  assert.equal(between.a.lugs, null);
  assert.equal(between.a.moveId, 'grab');
});

test('one coming down is caught out of the air', () => {
  const { a, v, step, run } = setup({ gap: 10 });
  v.y = v.prevY = -90;
  v.groundId = null;
  v.vy = 3;
  v.limpDown = false;
  step(GRAB);
  assert.equal(a.lugs, v.id);
  assert.ok(a.stateFrame >= CARRY.moves.lift.release, 'no need to bend down for them');
  run(16);
  assert.equal(a.state, 'idle');
  assert.equal(v.state, 'grabbed');
});

test('CPUs do it now and then, on both stages, and nobody is left hanging', () => {
  const all = { lifts: 0, throws: 0 };
  for (const make of [siteGame, airportGame]) {
    let lifts = 0;
    let throws = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const game = make({ pace: 'slower', seed, lineup: ['brawler', 'kettle', 'napoleon', 'professor'].map((character) => ({ kind: 'cpu', character, level: 'normal' })) });
      let held = 0;
      let lost = 0;
      while (game.phase !== 'over' && game.frame < 60 * 150) {
        game.step([]);
        for (const e of game.events) {
          if (e.kind === 'body') lifts++;
          if (e.type === 'throw' && CARRY.moves[e.move]) throws++;
        }
        const up = game.fighters.filter((f) => f.lugs);
        held = up.length ? held + 1 : 0;
        assert.ok(held < 400);
        // (Whoever is knocked out of his hands is off his books a step later.)
        lost = up.some((f) => game.fighters.find((o) => o.id === f.lugs).grabbedBy !== f.id) ? lost + 1 : 0;
        assert.ok(lost < 2, `${game.frame}`);
      }
    }
    assert.ok(lifts >= 1 && lifts <= 40, `${lifts} picked up in four matches`);
    assert.ok(throws <= lifts);
    all.lifts += lifts;
    all.throws += throws;
  }
  assert.ok(all.lifts >= 5 && all.throws >= 3, `${all.lifts} picked up in all, ${all.throws} thrown`);
});

test('online with lag and loss, both screens end the same', () => {
  const start = {
    n: 1, seed: 24, pace: 'slower', level: 'normal',
    players: [{ seat: 0, character: 'brawler' }, { seat: 1, character: 'kettle' }, { seat: null, character: 'slugger' }, { seat: null, character: 'napoleon' }],
  };
  const games = [onlineSiteGame(start), onlineSiteGame(start)];
  const peers = games.map((game, local) => new NetPeer({ game, local }));
  const links = linkPair({ rtt: 120, jitter: 60, loss: 0.05, seed: 8 });
  // The two people walk up to whoever is knocked out and pick them up.
  const play = (game, me, n) => {
    if (me.lugs) return input({ dirX: me.facing, attack: n % 30 === 0, attackPressed: n % 30 === 0 });
    const down = game.fighters.find((o) => o !== me && o.limp > 0 && Math.abs(o.x) < 380);
    if (down && Math.abs(down.x - me.x) < 60 && down.y > me.y - 110) return n % 8 < 4 ? GRAB : NO_INPUT;
    const to = down ?? game.fighters.find((o) => o !== me && !o.out);
    return input({ dirX: Math.sign(to.x - me.x), attack: n % 40 === 0, attackPressed: n % 40 === 0 });
  };
  let lugged = 0;
  let now = 0;
  const stop = 2400;
  for (const p of peers) p.stopAt = stop;
  for (let n = 0; n < stop * 3 && !peers.every((p) => p.game.frame === stop && p.settled === stop && !p.syncWait); n++) {
    now += 1000 / 60;
    peers.forEach((peer, i) => {
      for (const msg of links[1 - i].receive(now)) peer.receive(msg, 1 - i);
      peer.tick(play(peer.game, peer.game.fighters[i], n));
      if (peer.game.fighters.some((f) => f.lugs)) lugged++;
      for (const { msg } of peer.flush()) links[i].send(now, msg);
    });
  }
  assert.ok(lugged > 20, `${lugged} steps with somebody overhead`);
  assert.ok(peers[0].stats.rollbacks > 0);
  assert.equal(peers[0].stats.desyncs, 0);
  assert.equal(checksum(games[0].snapshot()), checksum(games[1].snapshot()));
});
