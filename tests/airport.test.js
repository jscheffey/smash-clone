// The Airport (js/airport/): the engine that swallows people, the runaway buggy, the take-off, and
// that all of it rolls back and plays over a network exactly.
import assert from 'node:assert/strict';
import test from 'node:test';

import { BUGGY } from '../js/airport/buggy.js';
import { ENGINE, blastAt, pullAt } from '../js/airport/engine.js';
import { GATE, TIMES } from '../js/airport/gate.js';
import { AIRPORT_BUILD, airportGame, onlineAirportGame } from '../js/airport/match.js';
import { GateFraming } from '../js/airport/framing.js';
import { morning, morningLight } from '../js/airport/morning.js';
import { ROLL, speedAt } from '../js/airport/roll.js';
import { SLIDE, bounced, slideY } from '../js/airport/slide.js';
import { view3d } from '../js/camera3d.js';
import { SITE_BUILD } from '../js/demolition/match.js';
import { createProp } from '../js/demolition/props.js';
import { CpuController } from '../js/cpu.js';
import { linkPair } from '../js/fakenet.js';
import { NO_INPUT } from '../js/input.js';
import { NetPeer } from '../js/netplay.js';
import { checksum, decodeSnapshot, encodeSnapshot } from '../js/snapshot.js';

const duel = (extra = {}) =>
  airportGame({ seed: 1, countdownFrames: 0, stocks: null, squeezeStart: null, lineup: [{ kind: 'player', character: 'brawler' }, { kind: 'player', character: 'kettle' }], ...extra });
const cpus = (seed, n = 4, extra = {}) =>
  airportGame({ seed, lineup: Array.from({ length: n }, (_, i) => ({ kind: 'cpu', character: ['brawler', 'kettle', 'slugger'][(seed + i) % 3], level: 'normal' })), ...extra });

/** Steps `n` frames, pressing `input`, and returns every event with its frame. */
function run(game, n, input = NO_INPUT, until = () => false) {
  const events = [];
  for (let i = 0; i < n && !until(game); i++) {
    game.step([input, NO_INPUT]);
    events.push(...game.events.map((e) => ({ ...e, frame: game.frame })));
  }
  return events;
}

/** Put `f` standing on the surface called `id` at `x`. */
const stand = (game, f, x, id = 'deck') => f.placeOnGround(x, game.stage.byId[id]);

/** Skip to `clock` frames of play. */
const at = (game, clock) => {
  game.clock = clock;
  game.site.lastEvent = -9999;
};

test('at the gate the pier, the bridge and the jet are one floor, with the ground under it all', () => {
  const { stage } = duel();
  const decks = stage.solids.filter((s) => s.kind === 'deck');
  assert.deepEqual(decks.map((s) => [s.left, s.right]), [[GATE.pier.left, GATE.jet.right]]);
  assert.equal(stage.solids.filter((s) => s.kind === 'glass').length, 2);
  for (const x of [-900, 0, 900]) assert.ok(stage.byId.apron.left < x && stage.byId.apron.right > x);
});

test('a launched body goes through the glass, and the panes above come down after it', () => {
  const game = duel();
  const f = game.fighters[0];
  stand(game, f, -260);
  f.applyHit({ vx: 13, vy: -2, hitstun: 60, facing: -1 });
  const events = run(game, 50);
  assert.ok(events.some((e) => e.type === 'crashthrough' && e.id === f.id));
  assert.deepEqual(game.site.glass[1], [0, 0, 0]);
  assert.ok(game.site.glass[0].every((hp) => hp > 0));
});

test('the engine warns, then swallows whoever stands in front of it and spits them out behind', () => {
  const game = duel();
  const [f, other] = game.fighters;
  stand(game, f, 260);
  stand(game, other, -420);
  at(game, TIMES.slower.engine);
  const events = run(game, ENGINE.warn + ENGINE.pull + 60);
  const when = (type) => events.find((e) => e.type === type)?.frame;
  assert.ok(when('enginepull') - when('enginewarn') >= ENGINE.warn);
  assert.equal(events.find((e) => e.type === 'swallow').id, f.id);
  assert.ok(when('spitout') - when('swallow') >= ENGINE.inside - 2);
  const hit = events.find((e) => e.type === 'hit' && e.item === 'engine');
  assert.equal(hit.dir, -1);
  assert.ok(hit.x < GATE.engine.left);
  assert.ok(events.some((e) => e.type === 'crashthrough' && e.id === f.id), 'through the lounge window');
  assert.ok(!f.swallowed && !events.some((e) => e.id === other.id && e.type === 'swallow'));
});

test('running away early gets clear of the engine; over the top of it there is no pull', () => {
  const game = duel();
  const [f, other] = game.fighters;
  stand(game, f, 330);
  stand(game, other, -420);
  at(game, TIMES.slower.engine);
  run(game, ENGINE.warn);
  const events = run(game, ENGINE.pull, { ...NO_INPUT, right: true, dirX: 1 });
  assert.ok(!events.some((e) => e.type === 'swallow'));
  game.site.engine = { mode: 'pull', t: 60, runs: 1, last: -1, choked: 0 };
  assert.equal(pullAt(game.site, 200, GATE.engine.top - 60), 0);
  assert.ok(pullAt(game.site, 200, 0) > pullAt(game.site, 400, 0));
});

test('its blast blows people back over the bridge, and a shield holds against it', () => {
  const blown = (input) => {
    const game = duel();
    const [f, other] = game.fighters;
    stand(game, f, -60);
    stand(game, other, 420);
    game.site.engine = { mode: 'pull', t: 40, runs: 1, last: -1, choked: 0 };
    run(game, 25, input);
    return -60 - f.x;
  };
  const stood = blown(NO_INPUT);
  assert.ok(stood > 60, `${stood}`);
  assert.ok(blown({ ...NO_INPUT, shield: true }) < stood * 0.6);
});

test('the glass shelters the lounge from the blast until it bursts, and then it blows through', () => {
  const game = duel();
  const [f, other] = game.fighters;
  stand(game, f, -300);
  stand(game, other, 420);
  at(game, TIMES.slower.engine);
  run(game, ENGINE.warn + 40);
  assert.equal(game.site.engine.mode, 'pull');
  assert.equal(f.x, -300);
  assert.equal(blastAt(game.site, -300, 0), 0);
  const events = run(game, ENGINE.pane);
  assert.ok(events.some((e) => e.type === 'break' && e.kind === 'glass' && e.cause === 'blast'));
  assert.deepEqual(game.site.glass[1], [0, 0, 0]);
  assert.ok(blastAt(game.site, -300, 0) > 0 && f.x < -300);
  assert.ok(blastAt(game.site, -60, 0) > blastAt(game.site, -300, 0));
  assert.equal(blastAt(game.site, -60, GATE.apron.top), 0, 'nothing of it down on the ground');
});

test('at the slower pace the engine gets two runs in before the jet leaves, and nothing overlaps', () => {
  const game = duel();
  game.fighters.forEach((f, i) => stand(game, f, -420 + i * 60, 'apron'));
  game.site.loose = [];
  const events = run(game, TIMES.slower.roll + 200);
  const when = (type) => events.filter((e) => e.type === type).map((e) => e.frame);
  assert.equal(when('enginewarn').length, 2);
  assert.equal(when('buggywarn').length, 1);
  const [first, second] = when('enginewarn');
  assert.ok(when('enginedown')[0] < when('buggywarn')[0] && when('buggyland')[0] < second && first < second);
  assert.ok(when('enginedown')[1] < when('rollwarn')[0]);
});

test('a suitcase in the engine chokes it', () => {
  const game = duel();
  game.fighters.forEach((f, i) => stand(game, f, -420 + i * 60));
  game.site.loose = [createProp('loose9', 'suitcase', 230, 0)];
  at(game, TIMES.slower.engine);
  const events = run(game, ENGINE.warn + 70);
  assert.ok(events.some((e) => e.type === 'choke'));
  assert.equal(game.site.engine.mode, 'down');
  assert.ok(!game.site.loose.some((q) => q.key === 'loose9'));
});

test('the suitcase on the roof does not choke the engine by itself', () => {
  const game = duel();
  game.fighters.forEach((f, i) => stand(game, f, -420 + i * 60));
  at(game, TIMES.slower.engine);
  const events = run(game, ENGINE.warn + ENGINE.pull + 10);
  assert.ok(!events.some((e) => e.type === 'choke'));
  assert.ok(events.some((e) => e.type === 'enginedown'));
});

test('the buggy smashes the glass, takes the bridge down and hits whoever is in the lane', () => {
  const game = duel();
  const [f, other] = game.fighters;
  stand(game, f, -260);
  stand(game, other, 400);
  at(game, TIMES.slower.buggy);
  game.site.engine.last = TIMES.slower.buggy; // (not the engine's turn)
  const events = run(game, BUGGY.warn + 200);
  assert.ok(events.some((e) => e.type === 'hit' && e.item === 'buggy' && e.id === f.id));
  assert.deepEqual(game.site.bridge, [0, 0]);
  assert.deepEqual(game.site.glass[1], [0, 0, 0]);
  assert.equal(game.site.buggy.mode, 'wreck');
  assert.equal(game.site.buggy.y, GATE.apron.top);
  assert.ok(!events.some((e) => e.id === other.id && e.type === 'hit'));
});

/** One at the box, swinging at it; the other at `x` on the ground past the nose. */
function atTheBox(x, extra = {}) {
  const game = duel(extra);
  const [f, other] = game.fighters;
  stand(game, f, SLIDE.box.left - 14, 'hood');
  f.facing = 1;
  stand(game, other, x, 'apron');
  game.site.engine.last = 1e6;
  at(game, SLIDE.from);
  return game;
}
const swing = (game, n) => {
  const events = [];
  for (let i = 0; i < n; i++) events.push(...run(game, 1, { ...NO_INPUT, attack: i % 30 === 0, attackPressed: i % 30 === 0 }));
  return events;
};

test('the box at the nose blows out the slide, into whoever is there, and the credit goes to who hit it', () => {
  const game = atTheBox(600);
  const [f, other] = game.fighters;
  run(game, 1);
  assert.ok(game.site.slide.ready);
  const events = swing(game, 60);
  assert.equal(events.filter((e) => e.type === 'slideblow').length, 1);
  const hit = events.find((e) => e.type === 'hit' && e.item === 'slide');
  assert.equal(hit.id, other.id);
  assert.equal(hit.by, f.id);
  assert.equal(other.lastHitBy, f.id);
  assert.equal(game.site.slide.mode, 'out');
});

test('the box is dead before its lamp is on, and while something else is going on', () => {
  assert.ok(swing(atTheBox(900), 40).some((e) => e.type === 'slideblow'), 'the same swing sets it off otherwise');
  const early = atTheBox(900);
  at(early, 100);
  assert.ok(!swing(early, 40).some((e) => e.type === 'slideblow'));
  const busy = atTheBox(900);
  busy.site.engine = { mode: 'warn', t: 0, runs: 1, last: -1, choked: 0 };
  assert.ok(!swing(busy, 40).some((e) => e.type === 'slideblow'));
});

test('the slide throws back what drops onto it, wears out, and is left behind by the jet', () => {
  const game = atTheBox(900);
  const [, other] = game.fighters;
  game.site.slide = { mode: 'out', t: 0, ready: false, by: null, hit: [], bounces: 0 };
  const drop = () => {
    Object.assign(other, { x: 580, prevX: 580, y: slideY(580) - 60, prevY: slideY(580) - 60, vx: 0, vy: 8, groundId: null });
    other.setState('air');
    return run(game, 20);
  };
  assert.ok(drop().some((e) => e.type === 'slidebounce' && e.id === other.id));
  assert.ok(other.y < slideY(580) - 30);
  for (let i = 1; i < SLIDE.bounces; i++) drop();
  assert.equal(game.site.slide.mode, 'flat');
  assert.ok(!drop().some((e) => e.type === 'slidebounce'));
  assert.equal(bounced(2, -9), null, 'nothing going up through it is stopped');
  const { vx, vy } = bounced(0, 40);
  assert.ok(Math.sqrt(vx * vx + vy * vy) <= SLIDE.most + 1e-9 && vy < 0);
  const off = rolling((g) => {
    g.fighters.forEach((f, i) => stand(g, f, 240 + i * 100));
    g.site.slide = { mode: 'out', t: 0, ready: false, by: null, hit: [], bounces: 0 };
  });
  run(off, 5);
  assert.equal(off.site.slide.mode, 'flat');
});

/** A game whose jet has just begun to move. */
function rolling(place) {
  const game = duel();
  place(game);
  game.site.engine.last = 1e6;
  game.site.buggy.mode = 'wreck';
  game.site.buggy.y = GATE.apron.top;
  at(game, TIMES.slower.roll);
  run(game, ROLL.warn + 2);
  assert.equal(game.site.roll.mode, 'roll');
  return game;
}

test('when the jet leaves, whoever is on it stays and whoever is in the lounge goes with the lounge', () => {
  const game = rolling((g) => {
    stand(g, g.fighters[0], 300);
    stand(g, g.fighters[1], -300);
  });
  const [on, off] = game.fighters;
  assert.deepEqual(game.site.bridge, [0, 0], 'the bridge tears off');
  run(game, 120);
  assert.ok(Math.abs(on.x - 300) < 8, `still there: ${on.x}`);
  assert.ok(Math.abs(off.x - (-300 - game.site.roll.gone)) < 2, 'carried along');
  assert.ok(off.grounded);
});

test('it speeds up without a jolt, lifts off, and the ground falls away', () => {
  for (let t = 1; t < ROLL.lift; t++) assert.ok(speedAt(t) >= speedAt(t - 1) && speedAt(t) - speedAt(t - 1) < 0.08);
  const game = rolling((g) => g.fighters.forEach((f, i) => stand(g, f, 240 + i * 100)));
  const events = run(game, ROLL.lift + 700, NO_INPUT);
  assert.ok(events.some((e) => e.type === 'liftoff'));
  assert.equal(game.stage.byId.apron, undefined);
  assert.equal(game.stage.byId.belt, undefined);
  assert.ok(game.stage.byId.deck && game.stage.byId.hood && game.stage.byId.pod);
});

test('the engine keeps out of it until the wheels are off the ground', () => {
  const game = rolling((g) => g.fighters.forEach((f, i) => stand(g, f, 240 + i * 100)));
  game.site.engine.last = -1; // (due long ago)
  const events = run(game, ROLL.quiet + 150, NO_INPUT);
  const when = (type) => events.find((e) => e.type === type)?.frame;
  assert.ok(when('enginewarn') > when('liftoff'));
});

test('feet on the runway at speed: over they go, back along it', () => {
  const game = rolling((g) => g.fighters.forEach((f, i) => stand(g, f, 240 + i * 100)));
  run(game, 520);
  const f = game.fighters[1];
  f.x = f.prevX = 760;
  f.y = f.prevY = 150;
  f.groundId = null;
  f.setState('air');
  const events = run(game, 60);
  assert.ok(events.some((e) => e.type === 'scrape' && e.id === f.id));
  assert.ok(f.x < 620, `x ${f.x}`);
});

test('CPU matches end, in about the time the slower pace means to give them, after the take-off', () => {
  const lengths = [];
  let flown = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const game = cpus(seed);
    while (game.phase !== 'over' && game.frame < 60 * 200) game.step([]);
    assert.equal(game.phase, 'over', `seed ${seed}`);
    for (const f of game.fighters) assert.ok(Number.isFinite(f.x) && Number.isFinite(f.y));
    lengths.push(game.clock / 60);
    if (game.site.roll.mode === 'air') flown++;
  }
  lengths.sort((a, b) => a - b);
  assert.ok(lengths[4] > 65 && lengths[4] < 100, `median ${lengths[4]}`);
  assert.ok(flown >= 5, `${flown} of 8 took off`);
});

test('a CPU with something in the way breaks the glass or jumps, instead of walking against it', () => {
  // Its rival is out of reach the other way, and stands still.
  for (const [x, id, rivalX, past] of [[-300, 'deck', 292, (f) => f.x > -180], [470, 'hood', 200, (f) => f.x < 425]]) {
    const g = airportGame({ seed: 3, countdownFrames: 0, stocks: null, squeezeStart: null, times: { engine: 1e9, buggy: 1e9, roll: 1e9 }, lineup: [{ kind: 'cpu', character: 'brawler', level: 'normal' }, { kind: 'player', character: 'kettle' }] });
    const [cpu, rival] = g.fighters;
    stand(g, rival, rivalX);
    stand(g, cpu, x, id);
    let steps = 0;
    while (!past(cpu) && steps++ < 1200) g.step([null, NO_INPUT]);
    assert.ok(past(cpu), `from ${x} it got to ${Math.round(cpu.x)}`);
  }
});

test('the buggy gets as far as the tail when the bridge is whole', () => {
  const game = duel();
  game.fighters.forEach((f) => Object.assign(f, { x: 330 + 40 * f.slot }));
  game.clock = TIMES.slower.buggy;
  game.site.engine.last = game.clock;
  const events = run(game, 400);
  const at = (type) => events.find((e) => e.type === type)?.frame;
  assert.ok(at('buggygo') < at('buggycrash'), 'it hits the tail');
  assert.ok(at('buggycrash') < at('buggyland'), 'and then goes down');
});

test('the light has no jumps in it, from before dawn to above the clouds', () => {
  let last = null;
  for (let i = 0; i <= 400; i++) {
    const light = morningLight(i / 400);
    const all = Object.values(light).flat();
    assert.ok(all.every(Number.isFinite));
    if (last) all.forEach((v, n) => assert.ok(Math.abs(v - last[n]) < 0.06, `value ${n} at ${i}`));
    last = all;
  }
  assert.equal(morning(0, 2820, 0), 0);
  assert.ok(Math.abs(morning(9000, 2820, 9000) - 1) < 1e-9);
});

test('the person playing stays in the picture through a whole match, and the camera only reads', () => {
  const game = cpus(4);
  const framing = new GateFraming();
  const view = view3d(game.stage, 16 / 9);
  const mine = [game.fighters[0].id];
  for (let i = 0; i < 5000 && game.phase !== 'over'; i++) {
    game.step();
    if (i % 5) continue;
    const before = i % 500 === 0 ? checksum(game.snapshot()) : null;
    const shot = framing.step(game, view, 16 / 9, mine);
    if (before !== null) assert.equal(checksum(game.snapshot()), before);
    const me = game.fighters[0];
    if (me.out || me.x < view.left || me.x > view.right) continue;
    assert.ok(Math.abs(me.x - shot.x) <= shot.w / 2, `frame ${game.frame}: x ${me.x}, shot ${JSON.stringify(shot)}`);
  }
});

test('a snapshot from any point plays on exactly the same', () => {
  const game = cpus(3);
  const other = cpus(3);
  for (const stop of [900, 1300, 2050, 2900, 3300, 3900]) {
    while (game.frame < stop && game.phase !== 'over') game.step([]);
    const snap = decodeSnapshot(encodeSnapshot(game.snapshot()));
    other.restore(snap);
    for (let i = 0; i < 90; i++) {
      game.step([]);
      other.step([]);
    }
    assert.equal(checksum(other.snapshot()), checksum(game.snapshot()), `from frame ${stop}`);
  }
});

test('online it builds the same match on both sides, and never pairs with the Demolition Site', () => {
  const spec = { seed: 5, pace: 'slower', level: 'normal', players: [{ seat: 0, character: 'brawler' }, { seat: null, character: 'kettle' }] };
  const [a, b] = [onlineAirportGame(spec), onlineAirportGame(spec)];
  for (let i = 0; i < 600; i++) {
    a.step([NO_INPUT]);
    b.step([NO_INPUT]);
  }
  assert.equal(checksum(a.snapshot()), checksum(b.snapshot()));
  assert.notEqual(AIRPORT_BUILD, SITE_BUILD);
});

test('an online match with lag and loss, through the take-off and with CPUs in, ends identical on both sides', () => {
  const spec = { seed: 8, pace: 'slower', level: 'normal', players: [{ seat: 0, character: 'brawler' }, { seat: 1, character: 'slugger' }, { seat: null, character: 'kettle' }, { seat: null, character: 'brawler' }] };
  const games = [onlineAirportGame(spec), onlineAirportGame(spec)];
  for (const game of games) for (const f of game.fighters) f.stocks = 9; // (so that it lasts)
  const peers = games.map((game, local) => new NetPeer({ game, local }));
  const brains = [0, 1].map((i) => new CpuController({ seed: i + 5 }));
  const links = linkPair({ rtt: 120, jitter: 80, loss: 0.05, seed: 3 });
  const seen = new Set();
  let now = 0;
  const stop = 4300;
  for (const p of peers) p.stopAt = stop;
  for (let guard = 0; guard < stop * 3 && !peers.every((p) => p.game.frame === stop && p.settled === stop && !p.syncWait); guard++) {
    now += 1000 / 60;
    peers.forEach((peer, i) => {
      for (const msg of links[1 - i].receive(now)) peer.receive(msg, 1 - i);
      const g = peer.game;
      peer.tick(brains[i].think(g.fighters[i], g.fighters[1 - i], g.stage, g));
      for (const e of g.events) seen.add(e.type);
      for (const { msg } of peer.flush()) links[i].send(now, msg);
    });
  }
  assert.equal(peers[0].stats.desyncs, 0);
  assert.equal(checksum(games[0].snapshot()), checksum(games[1].snapshot()));
  assert.ok(games[0].site.roll.up > 0, 'it took off');
  for (const type of ['enginepull', 'buggycrash', 'liftoff']) assert.ok(seen.has(type), type);
});

test('somebody out of the match who last stood on a floor that has gone does not stop it', () => {
  const game = airportGame({ seed: 77, lineup: ['kettle', 'slugger', 'brawler', 'brawler'].map((character) => ({ kind: 'cpu', character, level: 'hard' })) });
  while (game.phase !== 'play') game.step([]);
  const gone = game.fighters[3];
  Object.assign(gone, { out: true, state: 'idle', groundId: 'no such floor' });
  for (let i = 0; i < 900; i++) game.step([]);
  assert.ok(game.frame > 900);
});
