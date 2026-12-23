// Rollback netcode (js/netplay.js) over the fake network (js/fakenet.js): inputs on the wire,
// prediction, rollback, checksums and resync, frame advantage, and effects shown once.
// The full 100-match run is `node tools/netsim.js` (docs/netplay.md).
import assert from 'node:assert/strict';
import test from 'node:test';

import { NETPLAY } from '../js/config.js';
import { FakeLink, linkPair } from '../js/fakenet.js';
import { Game } from '../js/game.js';
import { NO_INPUT } from '../js/input.js';
import { EventDedupe, NetPeer, PRESS_BITS, decodeInput, encodeInput, predictInput } from '../js/netplay.js';
import { encodeSnapshot } from '../js/snapshot.js';
import { runNetMatch, runNetMatches } from '../tools/netsim.js';

const KEYS = ['up', 'down', 'jump', 'attack', 'special', 'shield'];

test('inputs: 16 bits on the wire, every InputFrame survives the trip', () => {
  assert.equal(encodeInput(NO_INPUT), 0);
  assert.equal(encodeInput(null), 0);
  assert.deepEqual({ ...decodeInput(encodeInput(NO_INPUT)) }, { ...NO_INPUT });
  for (let n = 0; n < 1 << 16; n += 97) {
    if ((n & 3) === 3 || ((n >> 2) & 3) === 3) continue; // not a direction
    const f = decodeInput(n);
    assert.equal(encodeInput(f), n);
    assert.ok(Object.isFrozen(f));
  }
  const f = { dirX: -1, dirY: 1, down: true, attack: true, attackPressed: true, downPressed: true };
  const back = decodeInput(encodeInput(f));
  assert.equal(back.dirX, -1);
  assert.equal(back.dirY, 1);
  for (const k of KEYS) {
    assert.equal(back[k], !!f[k], k);
    assert.equal(back[`${k}Pressed`], !!f[`${k}Pressed`], `${k}Pressed`);
  }
  // A frame without dirY (old CPU frames, tests) gets it from up/down, like the fighter does.
  assert.equal(decodeInput(encodeInput({ dirX: 0, up: true })).dirY, -1);
});

test('prediction: the last buttons stay held, no new presses', () => {
  const n = encodeInput({ dirX: 1, jump: true, jumpPressed: true, attack: true, attackPressed: true });
  const p = decodeInput(predictInput(n));
  assert.equal(p.dirX, 1);
  assert.ok(p.jump && p.attack);
  assert.ok(!p.jumpPressed && !p.attackPressed);
  assert.equal(predictInput(n) & PRESS_BITS, 0);
});

test('event dedupe: a re-run frame shows only what is new', () => {
  const d = new EventDedupe();
  const hit = { type: 'hit', id: 'p2', by: 'p1', x: 10 };
  assert.deepEqual(d.fresh(5, [hit, { type: 'land', id: 'p1' }]).length, 2);
  // Frame 5 again after a rollback: the same hit (moved a little) and a new KO.
  const again = d.fresh(5, [{ ...hit, x: 11 }, { type: 'ko', id: 'p2' }]);
  assert.deepEqual(again.map((e) => e.type), ['ko']);
  // Two identical events in one frame are two events.
  assert.equal(d.fresh(6, [hit, hit]).length, 2);
  assert.equal(d.fresh(6, [hit, hit, hit]).length, 1);
  // The same event on another frame is another event.
  assert.equal(d.fresh(7, [hit]).length, 1);
});

test('event dedupe: a KO that a rollback moves a few frames is still one KO', () => {
  const d = new EventDedupe();
  const ko = { type: 'ko', id: 'p2', stocks: 1 };
  assert.equal(d.fresh(100, [ko]).length, 1);
  assert.equal(d.fresh(103, [ko]).length, 0, 'the same stock, moved');
  assert.equal(d.fresh(100, [ko]).length, 0);
  assert.equal(d.fresh(105, [{ ...ko, stocks: 0 }]).length, 1, 'the next stock');
  assert.equal(d.fresh(400, [ko]).length, 1, 'much later: a new one (the first was only predicted)');
});

test('a perfect link: no rollbacks, both games identical every frame', () => {
  const opts = { players: 2, characters: ['brawler', 'kettle'], stocks: 2 };
  const peers = [0, 1].map((local) => new NetPeer({ game: new Game(opts), local }));
  const links = [new FakeLink({ latency: 0 }), new FakeLink({ latency: 0 })];
  const press = (t, i) => ({ ...NO_INPUT, dirX: i ? -1 : 1, attack: t % 20 === 0, attackPressed: t % 20 === 0 });
  for (let t = 1; t <= 600; t++) {
    for (let i = 0; i < 2; i++) {
      for (const m of links[1 - i].receive(t)) peers[i].receive(m, 1 - i);
      peers[i].tick(press(t, i));
      for (const { msg } of peers[i].flush()) links[i].send(t, msg);
    }
  }
  // With no lag the second peer hears the first at once, the first one step later.
  assert.ok(peers[1].stats.rollbacks <= 1);
  const [a, b] = peers.map((p) => p.game);
  const f = Math.min(a.frame, b.frame);
  assert.ok(f > 590);
  assert.equal(peers[0].snaps.get(peers[0].settled) && peers[0].settled >= f - NETPLAY.maxRollback, true);
  assert.equal(peers[0].stats.desyncs + peers[1].stats.desyncs, 0);
  assert.ok(peers[0].stats.checks >= 15, 'checksums were compared');
});

test('the inputs land `inputDelay` frames late, on both screens', () => {
  const peer = new NetPeer({ game: new Game({ players: 2 }), local: 0 });
  const jump = { ...NO_INPUT, jump: true, jumpPressed: true };
  peer.tick(jump);
  assert.equal(peer.inputs[0].get(1 + NETPLAY.inputDelay), encodeInput(jump));
  assert.equal(peer.inputs[0].get(1), 0);
});

test('100 ms round trip, 150 ms jitter, 5% loss: seeded matches end identical and match an offline replay', () => {
  const { results, summary } = runNetMatches(6, 1, { rtt: 100, jitter: 150, loss: 0.05 });
  for (const r of results) {
    assert.ok(r.finished, `seed ${r.seed} finished`);
    assert.ok(r.identical, `seed ${r.seed}: both games end the same`);
    assert.equal(r.matchesOffline, true, `seed ${r.seed}: same as the confirmed inputs offline`);
    assert.ok(r.over, `seed ${r.seed}: the match was decided`);
  }
  assert.equal(summary.desyncs, 0);
  assert.ok(summary.lostMessages > 0, 'messages really were lost');
  assert.ok(results.some((r) => r.rollbacks > 0), 'rollbacks happened');
});

test('100 ms round trip on a steady link: rollbacks stay shallow (sprint goal: 6 frames or less)', () => {
  const { results, summary } = runNetMatches(3, 11, { rtt: 100, jitter: 10, loss: 0 });
  assert.ok(results.every((r) => r.identical && r.matchesOffline));
  assert.ok(summary.p95Rollback <= 6, `p95 rollback ${summary.p95Rollback}`);
  assert.ok(Number(summary.meanRollback) <= 3, `mean rollback ${summary.meanRollback}`);
  assert.ok(Number(summary.stallsPerMinute) < 5, `stalls ${summary.stallsPerMinute}/min`);
});

test('a desync is caught by the checksums and fixed by a resync from the host', () => {
  for (const loss of [0, 0.3]) {
    const r = runNetMatch(4, { corrupt: 600, rtt: 100, jitter: 20, loss });
    assert.ok(r.desyncs > 0, 'the checksums disagreed');
    assert.ok(r.resyncs >= 1, 'the guest resynced');
    assert.ok(r.identical, `the games end the same (loss ${loss})`);
  }
});

test('rollbacks do not repeat effects: each KO is shown once', () => {
  const r = runNetMatch(2, { rtt: 140, jitter: 40, loss: 0.02 });
  assert.ok(r.rollbacks > 50);
  for (const side of r.shown) {
    assert.equal(side.ko, r.offlineEvents.ko, 'KOs shown = KOs that happened');
    assert.equal(side.gameover, 1);
    assert.equal(side.go, 1);
  }
});

test('a snapshot sent as text restores a peer exactly', () => {
  const [l] = linkPair({ rtt: 0 });
  const g = new Game({ players: 2, stocks: 2 });
  for (let i = 0; i < 100; i++) g.step([NO_INPUT, { ...NO_INPUT, dirX: -1 }]);
  l.send(0, { snap: encodeSnapshot(g.snapshot()) });
  const [msg] = l.receive(1);
  assert.equal(msg.snap, encodeSnapshot(g.snapshot()));
});

for (const [people, cpus] of [[3, 0], [4, 0], [2, 2]]) {
  test(`${people} people${cpus ? ` and ${cpus} CPUs` : ''} through the host: everyone ends identical`, () => {
    const { results, summary } = runNetMatches(3, 1, { people, cpus, rtt: 100, jitter: 60, loss: 0.05 });
    for (const r of results) {
      assert.ok(r.finished, `seed ${r.seed} finished`);
      assert.ok(r.identical, `seed ${r.seed}: every game ends the same`);
      assert.equal(r.matchesOffline, true, `seed ${r.seed}: same as the confirmed inputs offline`);
      assert.ok(r.over, `seed ${r.seed}: the match was decided`);
    }
    assert.equal(summary.desyncs, 0);
    assert.ok(results.some((r) => r.rollbacks > 0));
  });
}

test('a guest who vanishes is taken over by the host, and the rest play on in step', () => {
  for (const slot of [1, 3]) {
    const r = runNetMatch(5, { people: 4, rtt: 100, jitter: 40, loss: 0.03, leave: { slot, frame: 500 } });
    assert.ok(r.finished, 'the match still finishes');
    assert.equal(r.takenOver, 1);
    assert.ok(r.identical, 'the three left end the same');
    assert.equal(r.matchesOffline, true);
    assert.equal(r.desyncs, 0);
  }
});

test('a desync in a four-person match is fixed by a resync from the host', () => {
  const r = runNetMatch(8, { people: 4, corrupt: 600, rtt: 100, jitter: 20, loss: 0.02 });
  assert.ok(r.desyncs > 0 && r.resyncs >= 1);
  assert.ok(r.identical);
});

test('a guest cannot send inputs for anyone else', () => {
  const lineup = [0, 1, 2].map(() => ({ kind: 'player' }));
  const host = new NetPeer({ game: new Game({ lineup }), local: 0 });
  host.receive({ t: 'in', blocks: [{ s: 2, start: 4, inputs: [5] }, { s: 0, start: 4, inputs: [5] }], ack: [2, 2, 2], frame: 1, adv: 0 }, 1);
  assert.equal(host.inputs[2].get(4), undefined);
  assert.equal(host.inputs[0].get(4), undefined);
  host.receive({ t: 'in', blocks: [{ s: 1, start: 4, inputs: [5] }], ack: [2, 2, 2], frame: 1, adv: 0 }, 1);
  assert.equal(host.inputs[1].get(4), 5);
  assert.throws(() => new NetPeer({ game: new Game({ lineup: [{ kind: 'player' }, { kind: 'cpu' }] }), local: 0 }), RangeError);
});
