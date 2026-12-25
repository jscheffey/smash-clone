// Napoleon and the Professor on the breakable stages (js/demolition/, js/airport/): the hat, the cannon,
// the holes and slow time among breaking floors, the engine and the take-off, and online.
import assert from 'node:assert/strict';
import test from 'node:test';

import { GATE } from '../js/airport/gate.js';
import { airportGame, onlineAirportGame } from '../js/airport/match.js';
import { normaliseMove } from '../js/combat.js';
import { CpuController } from '../js/cpu.js';
import { CHARACTERS } from '../js/config.js';
import { heaveTracks } from '../js/demolition/heaves.js';
import { onlineSiteGame, siteGame } from '../js/demolition/match.js';
import { SITE } from '../js/demolition/site.js';
import { PACES, pacedCharacter } from '../js/demolition/pace.js';
import { linkPair } from '../js/fakenet.js';
import { addGadget } from '../js/gadgets.js';
import { NO_INPUT } from '../js/input.js';
import { TRACKS as NAPOLEON } from '../js/napoleonmoves.js';
import { NetPeer } from '../js/netplay.js';
import { checksum } from '../js/snapshot.js';

const STILL = { seed: 1, pace: 'slower', countdownFrames: 0, stocks: null, squeezeStart: null };
const pair = (make, a, b, extra = {}) => make({ ...STILL, lineup: [{ kind: 'player', character: a }, { kind: 'player', character: b }], ...extra });
const steps = (game, n, input = NO_INPUT, each = () => {}) => {
  for (let i = 0; i < n; i++) {
    game.step([i ? { ...input, attackPressed: false, specialPressed: false } : input, NO_INPUT]);
    each(game);
  }
};
const special = (more = {}) => ({ ...NO_INPUT, special: true, specialPressed: true, ...more });

test('at the slower pace what they set down, and the Portrait, move with the longer wind-up', () => {
  const [nap, prof] = ['napoleon', 'professor'].map((k) => pacedCharacter(k, PACES.slower).moves);
  const was = CHARACTERS.napoleon.moves;
  assert.equal(nap.nspecial.deploy.frame, Math.round(was.nspecial.deploy.frame * 1.35));
  assert.ok(nap.nspecial.frames > was.nspecial.frames);
  assert.ok(prof.dspecial.deploy.frame > CHARACTERS.professor.moves.dspecial.deploy.frame);
  const [from, to] = nap.dspecial.counter.frames;
  assert.ok(from > was.dspecial.counter.frames[0]);
  assert.equal(to - from, 25, 'up for as long as it was');
  assert.ok(nap.dspecial.frames - to >= was.dspecial.frames - was.dspecial.counter.frames[1], 'and he is open after it');
  assert.equal(nap.sspecial.ride.frames[0], normaliseMove(nap.sspecial).startup, 'in the saddle when the hit starts');
  assert.ok(normaliseMove(nap.stamps).startup >= 14);
});

test('a cannon is left standing on the site, goes off, and falls with the slab under it', () => {
  const game = pair(siteGame, 'napoleon', 'brawler');
  game.fighters[0].placeOnGround(-200, game.stage.byId.deck0);
  game.fighters[1].placeOnGround(300, game.stage.byId.deck0);
  let fired = 0;
  steps(game, 200, special(), () => (fired += game.events.filter((e) => e.type === 'cannonfire').length));
  assert.equal(fired, 1);
  const g = addGadget(game, 'cannon', { owner: 'p1', aimedBy: 'p1', x: -160, y: -40, facing: 1, move: 'nspecial', stale: 1, fuse: 999 });
  steps(game, 60);
  assert.ok(g.groundId, 'standing');
  const top = g.y;
  for (const f of game.fighters) f.placeOnGround(400, game.stage.byId.deck0);
  game.site.deck.forEach((hp, i) => (game.site.deck[i] = SITE.deck.left + (i + 1) * SITE.deck.width < 200 ? 0 : hp));
  game.stage.sync(game.site);
  for (const f of game.fighters) f.groundId = game.stage.solids.find((s) => s.kind === 'deck').id;
  steps(game, 60);
  assert.ok(g.y > top + 100, 'down it goes with the floor');
});

test('the engine takes his hat in at the front and blows it out of the back', () => {
  const game = pair(airportGame, 'napoleon', 'brawler');
  for (const f of game.fighters) f.placeOnGround(400, game.stage.byId.deck);
  game.fighters[0].hatOff = 5;
  Object.assign(game.site.engine, { mode: 'pull', t: 30, runs: 1 });
  const hat = addGadget(game, 'hat', { owner: 'p1', x: GATE.engine.right + 60, y: -20 });
  let within = false;
  steps(game, 90, NO_INPUT, () => (within ||= hat.x > GATE.engine.left && hat.x < GATE.engine.right));
  assert.ok(within, 'through it');
  assert.ok(hat.x < GATE.engine.left, `and out (${hat.x})`);
});

test('what stands in the lounge leaves with the lounge; a hole in the air stays', () => {
  const game = pair(airportGame, 'napoleon', 'professor');
  for (const f of game.fighters) f.placeOnGround(300, game.stage.byId.deck);
  const cannon = addGadget(game, 'cannon', { owner: 'p1', aimedBy: 'p1', x: -350, y: -30, facing: -1, move: 'nspecial', stale: 1, fuse: 9999 });
  const hole = addGadget(game, 'hole', { owner: 'p2', x: -350, y: -200, to: null });
  steps(game, 20);
  const [x, gone] = [cannon.x, game.site.roll.gone];
  Object.assign(game.site.roll, { mode: 'roll', t: 200 });
  steps(game, 40);
  assert.ok(game.site.roll.gone - gone > 50);
  assert.ok(Math.abs(x - cannon.x - (game.site.roll.gone - gone)) < 4, `the cannon rides along (${x} to ${cannon.x}, ${game.site.roll.gone - gone})`);
  assert.equal(hole.x, -350);
});

test('nobody inside the engine is taken by a wormhole', () => {
  const game = pair(airportGame, 'professor', 'brawler');
  const f = game.fighters[1];
  f.placeOnGround(GATE.engine.right + 200, game.stage.byId.deck);
  f.swallowed = 30;
  const a = addGadget(game, 'hole', { owner: 'p1', x: 90, y: -40, w: 200, h: 200, to: null });
  const b = addGadget(game, 'hole', { owner: 'p1', x: 350, y: -300, to: a.id });
  a.to = b.id;
  let warps = 0;
  steps(game, 25, NO_INPUT, () => (warps += game.events.filter((e) => e.type === 'warp' && e.id === f.id).length));
  assert.equal(warps, 0);
});

for (const [name, make] of [['the Demolition Site', onlineSiteGame], ['the Airport', onlineAirportGame]]) {
  test(`${name}: an online match with both of them, two CPUs, lag and loss ends identical on both sides`, () => {
    const players = [{ seat: 0, character: 'napoleon' }, { seat: 1, character: 'professor' }, { seat: null, character: 'professor' }, { seat: null, character: 'napoleon' }];
    // (A match in which nobody happens to lose a hat, say, is followed by another.)
    const seen = new Set();
    const wanted = ['deploy', 'cannonfire', 'holes', 'newhat'];
    for (let seed = 7; seed < 12 && !wanted.every((type) => seen.has(type)); seed++) playOut(seed, players, seen);
    for (const type of wanted) assert.ok(seen.has(type), `${type} happened`);
  });

  function playOut(seed, players, seen) {
    const spec = { n: 1, seed, players, level: 'hard', pace: 'slower' };
    const games = [make(spec), make(spec)];
    for (const game of games) for (const f of game.fighters) f.stocks = 9; // (so that it lasts)
    const peers = games.map((game, local) => new NetPeer({ game, local }));
    const brains = [0, 1].map((i) => new CpuController({ seed: i + 5 }));
    const links = linkPair({ rtt: 120, jitter: 80, loss: 0.05, seed: 3 });
    let now = 0;
    const stop = 4300;
    for (const p of peers) p.stopAt = stop;
    for (let guard = 0; guard < stop * 3 && !peers.every((p) => p.game.frame === stop && p.settled === stop && !p.syncWait); guard++) {
      now += 1000 / 60;
      peers.forEach((peer, i) => {
        for (const msg of links[1 - i].receive(now)) peer.receive(msg, 1 - i);
        const g = peer.game;
        const { events } = peer.tick(brains[i].think(g.fighters[i], g.fighters[1 - i], g.stage, g));
        for (const e of events) seen.add(e.type);
        for (const { msg } of peer.flush()) links[i].send(now, msg);
      });
    }
    assert.equal(peers[0].stats.desyncs, 0);
    assert.ok(peers[1].stats.rollbacks > 0);
    assert.equal(checksum(games[0].snapshot()), checksum(games[1].snapshot()));
  }
}

test('a match with all of their things in it rolls back exactly on both stages', () => {
  for (const make of [siteGame, airportGame]) {
    const game = make({ seed: 6, pace: 'slower', lineup: ['napoleon', 'professor', 'napoleon', 'professor'].map((character) => ({ kind: 'cpu', character, level: 'hard' })) });
    for (let i = 0; i < 2300; i++) game.step([]);
    const snap = game.snapshot();
    for (let i = 0; i < 1500; i++) game.step([]);
    const sum = checksum(game.snapshot());
    game.restore(snap);
    for (let i = 0; i < 1500; i++) game.step([]);
    assert.equal(checksum(game.snapshot()), sum);
  }
});

test('nobody hides his face: Napoleon’s spin and everybody’s lifting keep them turned to the camera', () => {
  for (const [, , c] of NAPOLEON.nair) if ('yaw' in c) assert.ok(Math.cos(c.yaw) > 0.5, `turned ${c.yaw}`);
  for (const farLeads of [false, true]) {
    const { lift, hurl, setdown } = heaveTracks({ yaw: 0.7 }, 0.8, farLeads);
    assert.ok(lift.at(-1)[2].yaw < 0.4, 'front on, with it overhead');
    for (const track of [hurl, setdown]) {
      assert.ok(track[0][2].yaw < 0.4);
      assert.equal(track.at(-1)[2].yaw, 0.7, 'and back to his stance');
    }
  }
});
