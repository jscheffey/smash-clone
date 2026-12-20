// Online sessions (js/session.js) end to end over the fake network: hello, picks and the host's
// rules, a whole match with rollback, rematch, back to the pick, a version mismatch, leaving and
// going quiet. Two OnlineSessions talk through FakeLinks the way two pages would through
// js/online.js: 'ctl' reliable and in order, 'net' lossy and jittery.
import assert from 'node:assert/strict';
import test from 'node:test';

import { ONLINE, STEP_MS } from '../js/config.js';
import { CpuController } from '../js/cpu.js';
import { FakeLink } from '../js/fakenet.js';
import { NO_INPUT } from '../js/input.js';
import { BUILD, OnlineSession, onlineGameOptions } from '../js/session.js';
import { encodeSnapshot } from '../js/snapshot.js';

/** Two sessions joined by fake links; `run(ms, drive)` advances time in steps. */
function pair({ rtt = 80, jitter = 60, loss = 0.05, seed = 3, host = {}, guest = {} } = {}) {
  const s = [new OnlineSession({ role: 'host', ...host }), new OnlineSession({ role: 'guest', ...guest })];
  // links[i][ch] carries side i's messages on channel ch.
  const links = [0, 1].map((i) => ({
    ctl: new FakeLink({ latency: rtt / 2, seed: seed * 4 + i }),
    net: new FakeLink({ latency: rtt / 2, jitter, loss, seed: seed * 4 + 2 + i }),
  }));
  const brains = [new CpuController({ seed: seed * 7 + 1 }), new CpuController({ seed: seed * 7 + 2 })];
  const env = { s, links, now: 0, cut: false, notes: [[], []] };
  const flush = (i) => {
    for (const { ch, msg } of s[i].drain()) if (!env.cut) links[i][ch].send(env.now, msg);
  };
  env.stepSide = (i, drive) => {
    for (const ch of ['ctl', 'net']) for (const msg of links[1 - i][ch].receive(env.now)) s[i].receive(ch, msg, env.now);
    s[i].update(env.now);
    if (s[i].state === 'match' && drive) {
      const g = s[i].game;
      const input = drive === 'cpu' ? brains[i].think(g.fighters[i], g.fighters[1 - i], g.stage, g) : NO_INPUT;
      s[i].step(input);
    }
    flush(i);
    env.notes[i].push(...s[i].takeNotes());
  };
  env.run = (ms, drive = null, until = () => false) => {
    const end = env.now + ms;
    while (env.now < end && !until()) {
      env.now += STEP_MS;
      env.stepSide(0, drive);
      env.stepSide(1, drive);
    }
  };
  env.begin = () => {
    s[0].begin(env.now);
    s[1].begin(env.now);
    flush(0);
    flush(1);
  };
  return env;
}

/** Play the current match to its end with CPU inputs; both stop a second after it is decided. */
function playOut(env, cap = 60 * 120) {
  const { s } = env;
  let end = Infinity;
  env.run(cap * STEP_MS * 3, 'cpu', () => {
    for (const x of s) {
      const snap = x.peer.snaps.get(x.peer.settled);
      if (end === Infinity && ((snap && snap.game.phase === 'over') || x.peer.settled >= cap)) {
        end = x.peer.settled + 60;
        for (const y of s) y.peer.stopAt = end;
      }
    }
    return s.every((x) => x.game.frame === end && x.peer.settled === end && !x.peer.syncWait);
  });
  return end;
}

test('hello, picks and the host rules start the same match on both sides', () => {
  const env = pair({ host: { character: 'kettle' } });
  const [h, g] = env.s;
  assert.equal(h.local, 0);
  assert.equal(g.local, 1);
  env.begin();
  env.run(200);
  assert.equal(h.state, 'pick');
  assert.equal(g.state, 'pick');
  assert.equal(g.them.character, 'kettle', 'the guest sees the host hovering');

  h.setRules({ stage: 'construction', items: 'some', mutator: 'none' });
  g.setPick('pip', true);
  env.run(200);
  assert.deepEqual(g.rules, { stage: 'construction', items: 'some', mutator: 'none' });
  assert.equal(h.them.ready, true);
  assert.equal(h.state, 'pick', 'no match until the host confirms too');

  h.setPick('slugger', true);
  assert.equal(h.state, 'match', 'the host starts as soon as both are ready');
  env.run(200);
  assert.equal(g.state, 'match');
  assert.deepEqual(h.spec, g.spec);
  assert.deepEqual(g.spec.characters, ['slugger', 'pip']);
  assert.equal(g.spec.stage, 'construction');
  assert.equal(g.game.fighters[1].character ?? g.spec.characters[1], 'pip');
  assert.ok(env.notes[1].includes('start'));
});

test('a whole match over a lossy link ends identical on both sides, then a rematch', () => {
  const env = pair({ rtt: 100, jitter: 120, loss: 0.05, seed: 5 });
  const [h, g] = env.s;
  env.begin();
  env.run(200);
  g.setPick('brawler', true);
  h.setPick('pip', true);
  env.run(300);
  assert.equal(g.state, 'match');

  playOut(env);
  const a = encodeSnapshot(h.game.snapshot());
  const b = encodeSnapshot(g.game.snapshot());
  assert.equal(a, b, 'both games byte-identical');
  assert.equal(h.game.phase, 'over');
  assert.equal(h.stats.desyncs + g.stats.desyncs, 0);
  assert.ok(h.rtt > 60 && h.rtt < 250, `ping readout ${h.rtt}`);

  h.showResults();
  g.showResults();
  g.again();
  env.run(300);
  assert.equal(h.state, 'results', 'one rematch press is not enough');
  assert.ok(env.notes[0].includes('again'), 'the host is told the guest wants a rematch');
  h.again();
  env.run(300);
  assert.equal(h.state, 'match');
  assert.equal(g.state, 'match');
  assert.equal(g.n, 2);
  assert.equal(g.spec.seed, 2, 'a rematch plays out differently');
  assert.deepEqual(g.spec.characters, ['pip', 'brawler'], 'same fighters');
  env.run(2000, 'cpu');
  assert.equal(h.stats.desyncs + g.stats.desyncs, 0);
});

test('late messages from the last match are ignored in the next', () => {
  const env = pair({ loss: 0 });
  const [h, g] = env.s;
  env.begin();
  env.run(200);
  g.setPick('brawler', true);
  h.setPick('brawler', true);
  env.run(200);
  env.run(500, 'cpu');
  const stale = { t: 'net', m: 1, d: { t: 'sum', f: 30, sum: 'deadbeef' } };
  h.back();
  env.run(200);
  assert.equal(g.state, 'pick', 'back takes both to the pick');
  assert.equal(g.me.ready, false);
  g.setPick('kettle', true);
  h.setPick('pip', true);
  env.run(200);
  assert.equal(g.n, 2);
  g.receive('net', stale, env.now); // from match 1: dropped, not fed to match 2's peer
  env.run(1500, 'cpu');
  assert.equal(h.stats.desyncs + g.stats.desyncs, 0);
});

test('different builds refuse to play', () => {
  const env = pair({ guest: { build: 'other' } });
  env.begin();
  env.run(300);
  assert.equal(env.s[0].state, 'mismatch');
  assert.equal(env.s[0].reason, 'version');
  assert.equal(env.s[1].state, 'mismatch');
  assert.ok(env.notes[0].includes('mismatch'));
  assert.match(BUILD, /^[0-9a-f]{8}$/);
});

test('leaving tells the other side; silence counts as lost', () => {
  const env = pair();
  env.begin();
  env.run(200);
  env.s[1].leave();
  env.run(200);
  assert.equal(env.s[0].state, 'lost');
  assert.equal(env.s[0].reason, 'left');

  const quiet = pair();
  quiet.begin();
  quiet.run(500);
  quiet.cut = true; // the cable is pulled
  quiet.run(ONLINE.lostAfter - 1500);
  assert.equal(quiet.s[0].state, 'pick', 'a short silence is fine');
  quiet.run(2000);
  assert.equal(quiet.s[0].state, 'lost');
  assert.equal(quiet.s[0].reason, 'quiet');
  assert.ok(quiet.notes[1].includes('lost'));
});

test('a guest never trusts bad picks, rules or starts', () => {
  const g = new OnlineSession({ role: 'guest' });
  g.begin(0);
  g.receive('ctl', { t: 'hello', build: BUILD, role: 'host' }, 0);
  g.receive('ctl', { t: 'pick', character: '__proto__', ready: true, rules: { stage: 'moon', items: 'all', mutator: 'x' } }, 0);
  assert.equal(g.them.character, null);
  assert.equal(g.them.ready, false);
  assert.deepEqual(g.rules, { stage: 'arena', items: 'off', mutator: 'none' });
  g.receive('ctl', { t: 'start', n: 1, seed: 1, characters: ['brawler', 'nope'], stage: 'arena' }, 0);
  assert.equal(g.state, 'pick');
  g.receive('ctl', { t: 'start', n: 1, seed: 4, characters: ['brawler', 'pip'], stage: 'moon', items: 'lots', mutator: 'zzz' }, 0);
  assert.equal(g.state, 'match');
  assert.equal(g.spec.stage, 'arena');
  assert.equal(g.spec.mutator, null);
  assert.equal(g.me.character, 'pip', 'the guest plays slot 2');
  assert.equal(g.game.players, 2);
  // A host ignores starts; a second host means trouble.
  const h = new OnlineSession({ role: 'host' });
  h.begin(0);
  h.receive('ctl', { t: 'start', n: 9, characters: ['pip', 'pip'] }, 0);
  assert.equal(h.state, 'hello');
  h.receive('ctl', { t: 'hello', build: BUILD, role: 'host' }, 0);
  assert.equal(h.state, 'lost');
});

test('onlineGameOptions builds a stock match from a start message', () => {
  const o = onlineGameOptions({ n: 1, seed: 3, characters: ['pip', 'kettle'], stage: 'construction', items: 'lots', mutator: null });
  assert.equal(o.players, 2);
  assert.equal(o.stocks > 0, true);
  assert.deepEqual(o.items, { rate: 'lots' });
  assert.equal(o.cpuSeed, 3);
  assert.equal(o.itemSeed, 3);
});
