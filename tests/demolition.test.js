// The Demolition Site (js/demolition/site.js): what breaks, what that does to whoever is on it, and
// that it all rolls back and plays over a network exactly, as the online work will need.
import assert from 'node:assert/strict';
import test from 'node:test';

import { MATCH } from '../js/config.js';
import { CpuController } from '../js/cpu.js';
import { BALL, ballSpeed } from '../js/demolition/ball.js';
import { canComeRound, stepLimp } from '../js/demolition/bodies.js';
import { JIB } from '../js/demolition/jib.js';
import { SITE, createSiteStage, createSiteState, syncSite } from '../js/demolition/site.js';
import { linkPair } from '../js/fakenet.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { NetPeer } from '../js/netplay.js';
import { checksum } from '../js/snapshot.js';

const options = (extra = {}) => ({ stage: createSiteStage(), players: 2, characters: ['brawler', 'kettle'], ...extra });
const makeGame = (extra) => new Game(options(extra));

/** Steps `n` frames with nobody pressing anything, collecting the events. */
function run(game, n, inputs = [NO_INPUT, NO_INPUT]) {
  const events = [];
  for (let i = 0; i < n; i++) {
    game.step(inputs);
    events.push(...game.events.map((e) => ({ ...e, frame: game.frame })));
  }
  return events;
}

/** Launch fighter `f` as a hit would. */
function launch(f, vx, vy, hitstun = 60) {
  f.applyHit({ vx, vy, hitstun, facing: -Math.sign(vx) || f.facing });
}

test('the fresh site: one seamless deck, a wall on each end, ledges only where no wall stands', () => {
  const stage = createSiteStage();
  const decks = stage.solids.filter((s) => s.kind === 'deck');
  assert.equal(decks.length, 1);
  assert.deepEqual([decks[0].left, decks[0].right], [-420, 420]);
  assert.equal(stage.solids.filter((s) => s.kind === 'wall').length, 2);
  const ledgeSurfaces = stage.ledges.map((l) => l.surfaceId).sort();
  assert.deepEqual(ledgeSurfaces, ['base', 'base', 'wallL:0', 'wallR:0']);
});

test('a broken slab leaves a hole with a ledge on each side of it', () => {
  const stage = createSiteStage();
  const st = createSiteState();
  st.deck[3] = 0;
  syncSite(stage, st);
  const decks = stage.solids.filter((s) => s.kind === 'deck');
  assert.deepEqual(decks.map((s) => [s.left, s.right]), [[-420, -60], [60, 420]]);
  assert.ok(stage.ledges.some((l) => l.x === -60 && l.side === 1));
  assert.ok(stage.ledges.some((l) => l.x === 60 && l.side === -1));
});

test('a fast launched fighter goes through the wall and keeps going; a slow one bounces off it', () => {
  const game = makeGame();
  const f = game.fighters[1];
  f.x = f.prevX = 330;
  launch(f, 16, -3, 90);
  const events = run(game, 12);
  assert.ok(events.some((e) => e.type === 'crashthrough' && e.id === f.id));
  assert.ok(events.some((e) => e.type === 'break' && e.kind === 'wall' && e.cause === 'smash'));
  assert.ok(f.x > SITE.wall.outer, `went through to x ${f.x}`);
  assert.ok(events.some((e) => e.type === 'limp' && e.id === f.id), 'and is knocked limp');

  const slow = makeGame();
  const g = slow.fighters[1];
  g.x = g.prevX = 340;
  launch(g, 7.5, -2, 60);
  const calm = run(slow, 20);
  assert.ok(!calm.some((e) => e.type === 'break'));
  assert.ok(g.x < SITE.wall.inner);
});

test('punching out the bottom of a wall brings the courses above down after it', () => {
  const game = makeGame();
  const f = game.fighters[1];
  f.x = f.prevX = 330;
  launch(f, 15, 0, 60);
  run(game, 80);
  assert.deepEqual(game.site.wallR, [0, 0, 0]);
  assert.ok(!game.stage.solids.some((s) => s.kind === 'wall' && s.side > 0));
  assert.ok(game.stage.ledges.some((l) => l.x === 420), 'the deck end has its ledge now');
});

test('a slab that goes takes whoever stood on it with it, down to the base', () => {
  const game = makeGame();
  const f = game.fighters[0];
  f.x = f.prevX = -120; // in the middle of slab 2
  assert.equal(f.y, 0);
  game.site.deck[2] = 0;
  run(game, 90);
  assert.equal(f.y, SITE.base.top);
  assert.equal(f.groundId, 'base');
});

test('walking from one slab to the next is seamless', () => {
  const game = makeGame();
  const f = game.fighters[0];
  const right = { ...NO_INPUT, dirX: 1 };
  const events = run(game, 30, [right, NO_INPUT]);
  assert.ok(f.x > -100);
  assert.ok(!events.some((e) => e.type === 'land' && e.id === f.id), 'no hop at a joint');
  assert.equal(f.y, 0);
});

test('a drum that is hit goes off, and throws whoever is near', () => {
  const game = makeGame();
  game.site.ball.wait = 1e9; // the wrecking ball would otherwise set off the new one
  const f = game.fighters[0];
  const spot = SITE.barrelSpots[0];
  f.x = f.prevX = spot.x + 70;
  game.site.barrels[0].hp = 0;
  game.site.barrels[0].state = 'fused';
  game.site.barrels[0].fuse = 3;
  const events = run(game, 6);
  assert.ok(events.some((e) => e.type === 'boom'));
  assert.ok(events.some((e) => e.type === 'hit' && e.id === f.id));
  assert.ok(f.percent >= SITE.boomHit.damage);
  assert.equal(game.site.barrels[0].state, 'gone');
  // The crane brings another later.
  const later = run(game, SITE.barrel.respawn + 400);
  assert.ok(later.some((e) => e.type === 'barreldrop'));
  assert.equal(game.site.barrels[0].state, 'idle');
});

test('the hung beams drop through the deck onto the base', () => {
  const game = makeGame();
  game.site.load.state = 'falling';
  const events = run(game, 120);
  assert.equal(game.site.load.state, 'rest');
  assert.equal(game.site.load.y + SITE.load.thick, SITE.base.top);
  assert.ok(events.some((e) => e.type === 'break' && e.kind === 'deck' && e.cause === 'load'));
  assert.ok(events.some((e) => e.type === 'loadland'));
});

test('a big hit knocks a fighter limp for a second or two; a small one does not', () => {
  const hit = (strength) => {
    const game = makeGame();
    const f = game.fighters[0];
    f.x = f.prevX = 112; // between the beams and a plank: nothing overhead to crash through
    launch(f, 0, -strength * 0.9, Math.round(strength * 2.8)); // straight up, clear of the drums
    game.events.length = 0;
    // The hit event is the step's own: hand it to the site as Game would.
    game.events.push({ type: 'hit', id: f.id, x: f.x, y: f.y, strength });
    game.stage.step(game, game.events);
    let frames = 0;
    let down = 0; // frames spent limp on the floor
    const events = [];
    while (f.state === 'hitstun' && frames < 400) {
      events.push(...run(game, 1));
      frames++;
      if (f.limp > 0 && f.grounded) down++;
    }
    return { frames, events, f, down };
  };
  const big = hit(19);
  assert.ok(big.frames >= 80 && big.frames <= 170, `out of action for ${big.frames} frames: the flight, then a moment down`);
  assert.ok(big.down >= SITE.limp.lie - 1, `lay on the floor for ${big.down} frames`);
  assert.ok(big.events.some((e) => e.type === 'getup'));
  assert.ok(big.f.invincible > 0, 'gets up with a moment to itself');
  const small = hit(9);
  assert.ok(small.frames < 45);
  assert.equal(small.f.limp, undefined);
});

test('limp on a long way down, a press of a button brings them round; before its time, or without one, nothing does', () => {
  const fall = (press) => {
    const game = makeGame();
    const f = game.fighters[0];
    f.x = f.prevX = 112;
    f.airJumpsLeft = 0;
    launch(f, 0, -24, 60);
    game.events.length = 0;
    game.events.push({ type: 'hit', id: f.id, x: f.x, y: f.y, strength: 17 });
    game.stage.step(game, game.events);
    let ready = 0; // frames it could have come round
    let early = 0; // presses that did nothing
    while (f.state === 'hitstun' && game.frame < 600) {
      const can = canComeRound(f);
      ready += can;
      const jump = press === 'mash' ? game.frame % 8 === 0 : press === 'ready' && ready === 3;
      if (jump && !can) early++;
      game.step([jump ? { ...NO_INPUT, jump: true, jumpPressed: true } : NO_INPUT, NO_INPUT]);
    }
    return { game, f, ready, early, round: game.events.some((e) => e.type === 'comeround') };
  };
  const idle = fall(null);
  assert.ok(idle.ready > 15, `${idle.ready} frames it could have`);
  assert.ok(!idle.round && idle.f.grounded, 'it lands, limp, and lies there');
  const ready = fall('ready');
  assert.ok(ready.round && !ready.f.grounded && !ready.f.limp && ready.f.y < -40);
  assert.ok(ready.f.airJumpsLeft > 0 && ready.f.invincible > 0);
  ready.game.step([NO_INPUT, NO_INPUT]);
  assert.ok(ready.f.vy > 0 && ready.f.vy < 4, 'caught: the press is spent on that, not on a jump');
  ready.game.step([{ ...NO_INPUT, jump: true, jumpPressed: true }, NO_INPUT]);
  assert.ok(ready.f.vy < 0, 'the next one is a jump');
  const mash = fall('mash');
  assert.ok(mash.round && mash.early > 3, 'nothing for pressing too soon');
});

test('hit again and again while limp, each counts for less', () => {
  const game = makeGame();
  const f = game.fighters[0];
  const limp = [];
  for (let i = 0; i < 4; i++) {
    launch(f, 0, -20, 60);
    if (f.limp) f.limp = 2;
    stepLimp(game, [{ type: 'hit', id: f.id, x: f.x, y: f.y, strength: 26 }], 1);
    limp.push(f.limp);
  }
  assert.ok(limp[0] > 100);
  for (let i = 1; i < 4; i++) assert.ok(limp[i] < limp[i - 1] * 0.7, limp.join());
  f.limp = 0;
  stepLimp(game, [{ type: 'hit', id: f.id, x: f.x, y: f.y, strength: 26 }], 1);
  assert.equal(f.limp, limp[0], 'a new spell counts in full');
});

test('no other stage gets any of it', () => {
  const game = new Game({ stage: 'construction', players: 2 });
  game.step([NO_INPUT, NO_INPUT]);
  assert.ok(!('site' in game));
  assert.ok(!('limp' in game.fighters[0]));
});

test('restoring a snapshot and replaying gives the same wreckage', () => {
  const game = new Game(options({ players: 0, cpuSeed: 5, ...MATCH, stocks: 3 }));
  for (let i = 0; i < 1500; i++) game.step([]);
  const snap = game.snapshot();
  const broken = game.site.broken;
  for (let i = 0; i < 1200; i++) game.step([]);
  const sum = checksum(game.snapshot());
  const surfaces = JSON.stringify([game.stage.solids, game.stage.platforms, game.stage.ledges]);
  assert.ok(game.site.broken > broken, 'something broke after the snapshot');
  game.restore(snap);
  assert.equal(game.site.broken, broken);
  for (let i = 0; i < 1200; i++) game.step([]);
  assert.equal(checksum(game.snapshot()), sum);
  assert.equal(JSON.stringify([game.stage.solids, game.stage.platforms, game.stage.ledges]), surfaces);
});

test('an online match on the site, with lag and loss, ends identical on both sides', () => {
  const opts = () => options({ ...MATCH, stocks: 3 }); // a stage of its own for each peer
  const games = [new Game(opts()), new Game(opts())];
  const peers = games.map((game, local) => new NetPeer({ game, local }));
  const brains = [0, 1].map((i) => new CpuController({ seed: i + 11 }));
  const links = linkPair({ rtt: 120, jitter: 80, loss: 0.05, seed: 3 });
  let now = 0;
  const stop = 3400; // past the finale
  for (const p of peers) p.stopAt = stop;
  for (let guard = 0; guard < stop * 3 && !peers.every((p) => p.game.frame === stop && p.settled === stop && !p.syncWait); guard++) {
    now += 1000 / 60;
    peers.forEach((peer, i) => {
      for (const msg of links[1 - i].receive(now)) peer.receive(msg, 1 - i);
      const g = peer.game;
      peer.tick(brains[i].think(g.fighters[i], g.fighters[1 - i], g.stage, g));
      for (const { msg } of peer.flush()) links[i].send(now, msg);
    });
  }
  assert.equal(peers[0].stats.desyncs, 0);
  assert.equal(checksum(games[0].snapshot()), checksum(games[1].snapshot()));
  assert.ok(games[0].site.broken > 5, `broke ${games[0].site.broken} pieces`);
});

// ---- The wrecking ball (ball.js) -----------------------------------------------------------------

/** Steps the game until `done` says so, keeping both fighters out of the way. */
function until(game, done, limit = 2000) {
  const events = [];
  for (let i = 0; i < limit && !done(); i++) {
    game.fighters.forEach((f, n) => {
      if (game.keepHere) return;
      f.x = f.prevX = n ? 60 : -60;
      f.invincible = 10;
    });
    game.step([NO_INPUT, NO_INPUT]);
    events.push(...game.events);
  }
  return events;
}

test('the ball hangs hoisted, is hauled out, then swings like a pendulum and loses height', () => {
  const game = makeGame();
  const ball = game.site.ball;
  assert.equal(ball.mode, 'hang');
  until(game, () => ball.mode === 'haul');
  until(game, () => ball.mode === 'swing');
  assert.ok(Math.abs(ball.x - ball.px) > 300, 'hauled well out');
  const reach = Math.abs(ball.x - ball.px);
  // Slow off the mark, fastest underneath: it accelerates rather than snapping across.
  const speeds = [];
  until(game, () => {
    speeds.push(ballSpeed(ball));
    return speeds.length > 1 && ball.passes >= 1;
  });
  assert.ok(speeds[5] < 3, `still gathering speed after 5 frames (${speeds[5]})`);
  assert.ok(Math.max(...speeds) > 8 && Math.max(...speeds) < 14);
  assert.ok(speeds.length > 45, 'a quarter swing takes most of a second or more');
  // It follows through to the other side, a little short of where it started.
  until(game, () => ball.vx * ball.side > 0);
  const far = Math.abs(ball.x - ball.px);
  assert.ok(far < reach && far > reach * 0.5, `follow-through ${far} of ${reach}`);
  // Then the operator catches it and takes it to the other side.
  until(game, () => ball.mode === 'hang');
  assert.equal(ball.side, -1);
  assert.equal(ball.px, -BALL.trolleyX);
});

test('the ball wrecks what it swings into, slowing each time, and its chain cuts the plank', () => {
  const game = makeGame();
  const ball = game.site.ball;
  const events = until(game, () => ball.mode === 'hoist');
  const hits = events.filter((e) => e.type === 'ballhit');
  assert.ok(events.some((e) => e.type === 'break' && e.kind === 'wall' && e.cause === 'ball'), 'the wall on its side');
  assert.ok(events.some((e) => e.type === 'break' && e.kind === 'plank' && e.cause === 'ball'), 'the plank in the way of the chain');
  assert.ok(hits.length >= 2);
  assert.equal(game.site.load.state, 'hung', 'the first swing stays clear of the beams');
  assert.ok(game.site.deck.every((hp) => hp > 0), 'and passes over the floor');
});

test('later releases pay out more chain and plough into the floor', () => {
  const game = makeGame();
  const ball = game.site.ball;
  // (A third swing only comes if the crane outlives the usual match, so hold the clock back.)
  until(game, () => ((game.clock = 0), ball.releases === 3 && ball.mode === 'hoist'), 4000);
  assert.equal(ball.releases, 3);
  assert.ok(game.site.deck.some((hp) => hp <= 0), 'a slab is gone');
});

test('the ball launches a fighter the way it is going and knocks them limp', () => {
  const game = makeGame();
  const ball = game.site.ball;
  until(game, () => ball.mode === 'swing');
  game.keepHere = true;
  const f = game.fighters[0];
  game.fighters[1].x = -300;
  f.x = f.prevX = 250;
  f.invincible = 0;
  const events = until(game, () => ball.x < 200, 200);
  const hit = events.find((e) => e.type === 'hit' && e.item === 'wreckingball');
  assert.ok(hit, 'hit');
  assert.equal(hit.dir, -1, 'it came from the right');
  assert.ok(events.some((e) => e.type === 'limp' && e.id === f.id));
  assert.ok(f.percent > 0);
});

// ---- The finale: the crane comes down (jib.js) ---------------------------------------------------

/** A match a step before the crane starts to groan, with the ball hanging quietly. */
function beforeTheFall() {
  const game = makeGame();
  run(game, 200);
  game.clock = JIB.at - 1;
  game.site.ball.wait = 1e9;
  return game;
}

test('the crane groans, then comes down slowly across the right of the site and stays off the left', () => {
  const game = beforeTheFall();
  game.fighters.forEach((f) => (f.invincible = 1e9));
  const events = run(game, JIB.warn + 200);
  const when = (type) => events.find((e) => e.type === type)?.frame;
  assert.ok(when('cranewarn') && when('cranefall') && when('cranecrash'));
  assert.equal(when('cranefall') - when('cranewarn'), JIB.warn);
  const falling = when('cranecrash') - when('cranefall');
  assert.ok(falling > 60 && falling < 160, `${falling} frames to come down`);
  assert.equal(game.site.jib.mode, 'down');
  const st = game.site;
  assert.ok(st.deck.slice(0, 2).every((hp) => hp > 0), 'the left of the deck stands');
  assert.ok(st.deck.slice(3).every((hp) => hp <= 0), 'the right of it is gone');
  assert.equal(st.wallR[2], 0, 'so is the top of the right wall');
  assert.ok(st.wallL.every((hp) => hp > 0), 'it passes over the left wall');
  assert.notEqual(st.load.state, 'hung', 'it brought the beams down');
  assert.ok(['drop', 'gone'].includes(st.ball.mode), 'the ball came off');
});

test('whoever is under the crane is flung clear and limp; the far left is safe', () => {
  const game = beforeTheFall();
  const [safe, under] = game.fighters;
  run(game, JIB.warn);
  safe.x = safe.prevX = -340;
  under.x = under.prevX = 180;
  const events = run(game, 200);
  const hits = events.filter((e) => e.type === 'hit' && e.item === 'crane');
  assert.deepEqual(hits.map((e) => e.id), [under.id]);
  assert.equal(hits[0].dir, -1);
  assert.ok(events.some((e) => e.type === 'limp' && e.id === under.id));
  assert.equal(safe.percent, 0);
});

test('the dropped ball lands on the foundation or goes down the pit, and no new swing starts', () => {
  const game = beforeTheFall();
  const ball = game.site.ball;
  ball.wait = 40; // would haul during the warning
  game.fighters.forEach((f) => (f.invincible = 1e9));
  const events = run(game, JIB.warn + 600);
  assert.ok(!events.some((e) => e.type === 'ballwarn'), 'the operator has other things to think about');
  assert.ok(ball.mode === 'gone' || ball.y + BALL.radius <= SITE.base.top + 1, `${ball.mode} at ${ball.x | 0}, ${ball.y | 0}`);
});

test('the CPU gets out from under the crane, even with its opponent still under it', () => {
  const game = makeGame({ players: 1, opponent: 'cpu', dummy: false, cpuSeed: 4 });
  const [player, cpu] = game.fighters;
  game.step([NO_INPUT]);
  game.cpus.get(cpu).craneHeeds = true; // three in four do
  for (let i = 0; i < 200; i++) game.step([NO_INPUT]);
  game.clock = JIB.at - 1;
  game.site.ball.wait = 1e9;
  cpu.x = cpu.prevX = 120;
  for (let i = 0; i < JIB.warn; i++) {
    player.x = player.prevX = 300;
    player.invincible = 10;
    game.step([NO_INPUT]);
  }
  assert.ok(cpu.x < JIB.safeX + 40, `${cpu.x | 0}, ${cpu.y | 0}`);
  assert.ok(!cpu.out);
});

test('the finale rolls back: restoring mid-fall replays the same wreckage', () => {
  const game = new Game(options({ players: 0, cpuSeed: 9, ...MATCH, stocks: 9 }));
  for (let i = 0; i < 400; i++) game.step([]);
  game.clock = JIB.at - 1;
  for (let i = 0; i < JIB.warn + 40; i++) game.step([]);
  assert.equal(game.site.jib.mode, 'fall');
  const snap = game.snapshot();
  for (let i = 0; i < 300; i++) game.step([]);
  const sum = checksum(game.snapshot());
  game.restore(snap);
  assert.equal(game.site.jib.mode, 'fall');
  for (let i = 0; i < 300; i++) game.step([]);
  assert.equal(checksum(game.snapshot()), sum);
});

// ---- Three or four fighters --------------------------------------------------------------------

const crowd = (n, extra = {}) => ({
  stage: createSiteStage(),
  lineup: Array.from({ length: n }, (_, i) => ({ kind: 'cpu', character: i % 2 ? 'kettle' : 'brawler' })),
  characters: Array.from({ length: n }, (_, i) => (i % 2 ? 'kettle' : 'brawler')),
  cpuSeed: 5,
  ...extra,
});

test('with four fighting, each swing wears the site half as hard as in a duel', () => {
  const jab = (n) => {
    const game = new Game(n === 2 ? options({ players: 2 }) : crowd(n));
    game.cpus.clear();
    const f = game.fighters[0];
    f.x = f.prevX = 368; // at the right wall, facing it
    f.facing = 1;
    game.fighters.slice(1).forEach((o, i) => (o.x = o.prevX = -300 + i * 60));
    const frame = game.fighters.map((_, i) => (i ? NO_INPUT : { ...NO_INPUT, attack: true, attackPressed: true }));
    game.step(frame);
    for (let i = 0; i < 40; i++) game.step(game.fighters.map(() => NO_INPUT));
    return SITE.wall.hp - game.site.wallR[0];
  };
  const duel = jab(2);
  assert.ok(duel > 0, 'the jab marks the wall');
  assert.ok(Math.abs(jab(4) - duel / 2) < 1e-9, `${jab(4)} against ${duel}`);
});

test('a four-way fight keeps its floor past the half-minute, rolls back, and finds a winner', () => {
  const rules = { ...MATCH, stocks: 2, countdownFrames: MATCH.countdownFrames, squeezeMin: { left: -500, right: 500, top: -420, bottom: 340 } };
  const fights = Array.from({ length: 10 }, (_, i) => new Game(crowd(4, { ...rules, cpuSeed: i + 1 })));
  for (const fight of fights) for (let i = 0; i < 1800; i++) fight.step([]);
  // (Over 150 of them, one in five has lost most of it by then: so no single one is asked.)
  const standing = fights.map((fight) => fight.site.deck.filter((hp) => hp > 0).length);
  assert.ok(standing.filter((n) => n >= 4).length >= 5, `most of the deck still stands at 30 s: ${standing.join(' ')} slabs`);
  const game = fights[4];
  const snap = game.snapshot();
  for (let i = 0; i < 600; i++) game.step([]);
  const sum = checksum(game.snapshot());
  game.restore(snap);
  for (let i = 0; i < 600; i++) game.step([]);
  assert.equal(checksum(game.snapshot()), sum);
  for (let i = 0; i < 12000 && game.phase !== 'over'; i++) game.step([]);
  assert.equal(game.phase, 'over');
  assert.ok(game.winner);
});

// ---- Down below ---------------------------------------------------------------------------------

/** A player stood on the deck and a CPU down on the base, with `broken` slabs already gone. */
function fallenCpu(broken = []) {
  const game = new Game({ stage: createSiteStage(), lineup: [{ kind: 'player', character: 'brawler' }, { kind: 'cpu', character: 'kettle' }], countdownFrames: 0, cpuSeed: 3 });
  for (const i of broken) game.site.deck[i] = 0;
  game.stage.sync(game.site);
  const [me, cpu] = game.fighters;
  me.x = me.prevX = 200;
  cpu.x = cpu.prevX = -60;
  cpu.y = cpu.prevY = SITE.base.top;
  cpu.groundId = 'base';
  return { game, cpu };
}

const backUp = (cpu) => cpu.grounded && cpu.y <= SITE.deck.top;

test('a CPU that has fallen below jumps back up through a hole', () => {
  const { game, cpu } = fallenCpu([2]);
  let frames = 0;
  while (!backUp(cpu) && frames < 360) {
    game.step([NO_INPUT]);
    frames++;
  }
  assert.ok(backUp(cpu), `still at y ${Math.round(cpu.y)} after ${frames} frames`);
});

test('with no hole to jump through, it punches one out from underneath', () => {
  const { game, cpu } = fallenCpu();
  let broke = null;
  let frames = 0;
  while (!backUp(cpu) && frames < 1500) {
    game.step([NO_INPUT]);
    broke ??= game.events.find((e) => e.type === 'break' && e.kind === 'deck' && e.by === cpu.id) ?? null;
    frames++;
  }
  assert.ok(broke, 'broke a slab');
  assert.ok(broke.vy < 0, 'and the pieces fly up');
  assert.ok(backUp(cpu), `still at y ${Math.round(cpu.y)} after ${frames} frames`);
});

test('a slam that quakes cracks the floor on both sides of it, like a ground pound', () => {
  const game = new Game({ stage: createSiteStage(), players: 2, characters: ['slugger', 'kettle'], countdownFrames: 0 });
  const [f, other] = game.fighters;
  f.x = f.prevX = 0;
  f.facing = 1;
  other.x = other.prevX = 330;
  const press = { ...NO_INPUT, dirY: 1, down: true, downPressed: true, attack: true, attackPressed: true };
  game.step([press, NO_INPUT]);
  assert.equal(f.moveId, 'down');
  run(game, 40);
  const lost = game.site.deck.map((hp) => SITE.deck.hp - hp);
  // Twice the slam's damage at least, where a swing that didn't quake would do under half of it.
  assert.ok(lost.filter((d) => d > 12).length >= 2, `${lost.map((d) => d.toFixed(1))}`);
});
