// Online sessions (js/session.js) end to end over the fake network: hello, picks and the host's
// rules, matches of two to four with rollback, CPUs, rematch, back to the pick, late joiners, a
// guest leaving or freezing mid-match, a version mismatch and going quiet. The OnlineSessions talk
// through FakeLinks the way pages would through js/online.js: a star round the host, 'ctl' reliable
// and in order, 'net' lossy and jittery.
import assert from 'node:assert/strict';
import test from 'node:test';

import { AIRPORT_BUILD } from '../js/airport/match.js';
import { ONLINE, ROSTER, STEP_MS } from '../js/config.js';
import { CpuController } from '../js/cpu.js';
import { SITE_BUILD, onlineSiteGame } from '../js/demolition/match.js';
import { ROOM_BUILD, onlineGame } from '../js/demolition/venues.js';
import { FakeLink } from '../js/fakenet.js';
import { NO_INPUT } from '../js/input.js';
import { BUILD, OnlineSession, onlineGameOptions } from '../js/session.js';
import { encodeSnapshot } from '../js/snapshot.js';

/**
 * A host and `guests` guests (seats 1, 2, …) joined by fake links; `run(ms, drive)` advances time
 * in steps. `opts[seat]` are that session's options.
 */
function room({ guests = 1, rtt = 80, jitter = 40, loss = 0.03, seed = 3, opts = [] } = {}) {
  const env = { s: [], links: [], now: 0, cut: new Set(), frozen: new Set(), notes: [], brains: [], present: new Set() };
  const session = (seat) => {
    env.s[seat] = new OnlineSession({ role: seat ? 'guest' : 'host', ...opts[seat] });
    env.notes[seat] = [];
    env.brains[seat] = new CpuController({ seed: seed * 7 + seat + 1 });
    // links[seat] carries the messages between the host and that guest: up to it, down from it.
    if (seat) {
      const link = (i, extra) => new FakeLink({ latency: rtt / 2, seed: seed * 40 + seat * 4 + i, ...extra });
      env.links[seat] = { up: { ctl: link(0), net: link(1, { jitter, loss }) }, down: { ctl: link(2), net: link(3, { jitter, loss }) } };
    }
    return env.s[seat];
  };
  const flush = (i) => {
    for (const { to, ch, msg } of env.s[i].drain()) {
      const seat = i || to;
      if (env.cut.has(seat) || !env.links[seat]) continue;
      env.links[seat][i ? 'up' : 'down'][ch].send(env.now, msg);
    }
  };
  env.stepSide = (i, drive) => {
    const s = env.s[i];
    for (const ch of ['ctl', 'net']) {
      if (i) for (const msg of env.links[i].down[ch].receive(env.now)) s.receive(0, ch, msg, env.now);
      else for (const seat of env.present) if (seat) for (const msg of env.links[seat].up[ch].receive(env.now)) s.receive(seat, ch, msg, env.now);
    }
    s.update(env.now);
    if (s.peer && (s.state === 'match' || s.state === 'results') && !env.frozen.has(i)) {
      const g = s.game;
      let input = NO_INPUT;
      if (drive === 'cpu' && s.state === 'match') {
        const me = g.fighters[s.local];
        const target = env.brains[i].pickTarget(me, g.fighters);
        if (target) input = env.brains[i].think(me, target, g.stage, g);
      }
      if (drive) s.step(input);
    }
    flush(i);
    env.notes[i].push(...s.takeNotes().map((n) => n.type));
  };
  env.run = (ms, drive = null, until = () => false) => {
    const end = env.now + ms;
    while (env.now < end && !until()) {
      env.now += STEP_MS;
      for (const i of env.present) env.stepSide(i, drive);
    }
  };
  /** A guest opens the link. */
  env.join = (seat) => {
    const g = session(seat);
    env.present.add(seat);
    g.setSeat(seat);
    env.s[0].join(seat, env.now);
    g.begin(env.now);
    flush(0);
    flush(seat);
    return g;
  };
  env.host = session(0);
  env.present.add(0);
  env.host.open(env.now);
  for (let i = 1; i <= guests; i++) env.join(i);
  env.run(300);
  return env;
}

/** Everyone confirms a fighter and the host presses START. */
function begin(env, picks = ['napoleon', 'brawler', 'kettle', 'slugger']) {
  for (const i of env.present) env.s[i].setPick(picks[i], true);
  env.run(300);
  assert.equal(env.host.start(), true);
  env.run(300);
  for (const i of env.present) assert.equal(env.s[i].state, 'match', `seat ${i} is in the match`);
}

/** Play the current match to its end with CPU inputs; all stop a second after it is decided. */
function playOut(env, who = [...env.present], cap = 60 * 120) {
  let end = Infinity;
  env.run(cap * STEP_MS * 3, 'cpu', () => {
    const peers = who.map((i) => env.s[i].peer);
    for (const peer of peers) {
      const snap = peer.snaps.get(peer.settled);
      if (end === Infinity && ((snap && snap.game.phase === 'over') || peer.settled >= cap)) {
        end = peer.settled + 60;
        for (const p of peers) p.stopAt = end;
      }
    }
    return peers.every((p) => p.game.frame === end && p.settled === end && !p.syncWait);
  });
  assert.notEqual(end, Infinity, 'the match ended');
  const finals = who.map((i) => encodeSnapshot(env.s[i].game.snapshot()));
  for (const f of finals) assert.ok(f === finals[0], 'every game byte-identical');
  assert.equal(env.host.game.phase, 'over');
  assert.equal(who.reduce((a, i) => a + env.s[i].stats.desyncs, 0), 0);
}

test('hello, picks and the host rules: START begins the same match on both sides', () => {
  const env = room({ opts: [{ character: 'kettle' }] });
  const [h, g] = env.s;
  assert.equal(g.local, 1);
  assert.equal(h.state, 'pick');
  assert.equal(g.state, 'pick');
  assert.equal(g.people[0].character, 'kettle', 'the guest sees the host hovering');

  h.setRules({ level: 'hard', place: 'airport' });
  env.run(200);
  g.setPick('napoleon', true);
  env.run(200);
  assert.equal(g.rules.level, 'hard');
  assert.equal(g.rules.place, 'airport');
  assert.equal(h.people[1].ready, true);
  assert.equal(h.start(), false, 'the host has not confirmed yet');

  h.setPick('slugger', true);
  env.run(200);
  assert.equal(h.state, 'pick', 'nothing starts until the host says');
  assert.equal(h.start(), true);
  env.run(200);
  assert.equal(g.state, 'match');
  assert.deepEqual(h.spec, g.spec);
  assert.deepEqual(g.spec.players, [{ seat: 0, character: 'slugger' }, { seat: 1, character: 'napoleon' }]);
  assert.equal(g.spec.place, 'airport');
  assert.equal(g.local, 1);
  assert.ok(env.notes[1].includes('start'));
});

test("a page's own pace travels with the rules, and only as a plain word", () => {
  const env = room({ opts: [{ character: 'kettle', rules: { pace: 'slower' } }] });
  const [h, g] = env.s;
  assert.equal(g.rules.pace, 'slower');
  h.setRules({ pace: 'original' });
  g.setPick('napoleon', true);
  h.setPick('kettle', true);
  env.run(200);
  h.start();
  env.run(200);
  assert.equal(g.spec.pace, 'original');
  assert.deepEqual(h.spec, g.spec);
  for (const pace of [7, {}, '<b>', 'x'.repeat(40)]) assert.equal('pace' in new OnlineSession({ role: 'host', rules: { pace } }).rules, false);
  assert.equal('pace' in new OnlineSession({ role: 'host' }).rules, false, 'nor one that nobody asked for');
});

test('a whole match over a lossy link ends identical, then a rematch once all have asked', () => {
  const env = room({ rtt: 100, jitter: 120, loss: 0.05, seed: 5 });
  const [h, g] = env.s;
  begin(env);
  playOut(env);
  assert.ok(h.rtt > 60 && h.rtt < 250, `ping readout ${h.rtt}`);

  h.showResults();
  g.showResults();
  g.again();
  env.run(300);
  assert.equal(h.state, 'results', 'one rematch press is not enough');
  assert.equal(h.people[1].in, true, 'the host sees the guest wants a rematch');
  h.again();
  env.run(300);
  assert.equal(h.state, 'match');
  assert.equal(g.state, 'match');
  assert.equal(g.n, 2);
  assert.equal(g.spec.seed, 2, 'a rematch plays out differently');
  assert.deepEqual(g.spec.players.map((p) => p.character), ['napoleon', 'brawler'], 'same fighters');
  env.run(2000, 'cpu');
  assert.equal(h.stats.desyncs + g.stats.desyncs, 0);
});

test('four people: everyone sees everyone, and the match ends identical on all four', () => {
  const env = room({ guests: 3, rtt: 100, jitter: 40, loss: 0.03, seed: 7 });
  for (const i of env.present) {
    assert.equal(env.s[i].people.length, 4, `seat ${i} sees four`);
    assert.equal(env.s[i].local, i);
  }
  const [h, a, b, c] = env.s;
  h.setPick('napoleon', true);
  a.setPick('kettle', true);
  b.setPick('professor', true);
  env.run(200);
  assert.equal(h.canStart, false, 'the fourth is still choosing');
  assert.equal(h.start(), false);
  c.setPick('slugger', true);
  env.run(200);
  assert.equal(h.start(), true);
  env.run(300);
  assert.deepEqual(c.spec, h.spec);
  assert.equal(c.game.fighters.length, 4);
  assert.equal(c.local, 3);
  playOut(env);

  for (const i of env.present) env.s[i].showResults();
  a.again();
  b.again();
  h.again();
  env.run(300);
  assert.equal(h.state, 'results', 'the last one has not asked');
  assert.equal(c.people.filter((p) => p.in).length, 3, 'and can see the other three have');
  c.again();
  env.run(300);
  assert.equal(c.state, 'match');
});

test('a hello that beats the other end\u2019s own "open" still connects both', () => {
  for (const early of ['guest', 'host']) {
    const env = room({ guests: 0 });
    const host = env.host;
    const guest = new OnlineSession({ role: 'guest' });
    guest.setSeat(1);
    // Only one end has noticed its channel is open; the other hears from it first.
    if (early === 'guest') guest.begin(0);
    else host.join(1, 0);
    const carry = () => {
      for (const m of guest.drain()) host.receive(1, m.ch, m.msg, 0);
      for (const m of host.drain()) if (m.to === 1) guest.receive(0, m.ch, m.msg, 0);
    };
    for (let i = 0; i < 4; i++) carry();
    // The late 'open' changes nothing.
    if (early === 'guest') host.join(1, 0);
    else guest.begin(0);
    for (let i = 0; i < 4; i++) carry();
    assert.equal(guest.state, 'pick', `${early} first`);
    guest.setPick('kettle', true);
    carry();
    carry();
    assert.deepEqual(host.people.map((p) => [p.seat, p.ready]), [[0, false], [1, true]], `${early} first`);
    assert.equal(guest.people.length, 2, `${early} first`);
  }
});

test('the host fills empty places with CPUs, which need no messages', () => {
  const env = room({ guests: 1, seed: 2 });
  const [h, g] = env.s;
  h.setRules({ cpus: 3, level: 'hard' });
  env.run(200);
  const line = g.lineup();
  assert.deepEqual(line.map((p) => p.seat), [0, 1, null, null], 'two CPUs: only room for two');
  assert.deepEqual(line.slice(2).map((p) => p.character), ['kettle', 'slugger'], 'the guest hears who they play');
  begin(env);
  assert.deepEqual(g.spec, h.spec);
  assert.equal(g.spec.level, 'hard');
  assert.equal(g.game.fighters.length, 4);
  assert.equal(g.game.fighters[2].kind, 'cpu');
  playOut(env);
});

test('someone who opens the link mid-match waits, and is in the next one', () => {
  const env = room({ guests: 1, seed: 4 });
  const h = env.host;
  begin(env);
  env.run(1000, 'cpu');
  const late = env.join(2);
  env.run(500, 'cpu');
  assert.equal(late.state, 'pick');
  assert.equal(late.playing, true, 'told a match is on');
  playOut(env, [0, 1]);
  h.showResults();
  env.s[1].showResults();
  env.run(200);
  assert.equal(late.playing, false);
  h.again();
  env.s[1].again();
  env.run(300);
  assert.equal(h.state, 'results', 'the newcomer has to choose first');
  late.setPick('kettle', true);
  env.run(300);
  assert.equal(late.state, 'match');
  assert.equal(late.game.fighters.length, 3);
  assert.equal(late.local, 2);
});

test('a guest who leaves mid-match: a CPU takes over and the others play on in step', () => {
  const env = room({ guests: 3, seed: 9 });
  begin(env);
  env.run(4000, 'cpu');
  env.s[2].leave();
  env.run(100, 'cpu');
  env.present.delete(2);
  env.cut.add(2);
  env.run(500, 'cpu');
  assert.ok(env.notes[0].includes('gone'));
  assert.ok(env.notes[1].includes('gone'), 'the others are told');
  assert.equal(env.host.people.length, 3);
  playOut(env);
});

test('a guest whose tab freezes is left out after a few seconds; the rest carry on', () => {
  const env = room({ guests: 2, seed: 11 });
  begin(env);
  env.run(3000, 'cpu');
  env.frozen.add(2);
  env.run((ONLINE.dropAfter - 60) * STEP_MS, 'cpu');
  assert.ok(!env.notes[2].includes('dropped'), 'a short freeze is waited for');
  env.run(2000, 'cpu');
  assert.ok(env.notes[2].includes('dropped'));
  assert.equal(env.s[2].state, 'pick');
  assert.equal(env.s[2].playing, true);
  assert.equal(env.host.state, 'match');
  assert.ok(env.notes[0].includes('gone'));
  assert.equal(env.host.people.length, 3, 'still in the room');
  playOut(env, [0, 1]);
});

test('if everyone else leaves mid-match the host goes back to the pick, and the room stays open', () => {
  const env = room();
  begin(env);
  env.s[1].leave();
  env.run(300, 'cpu');
  env.present.delete(1);
  assert.equal(env.host.state, 'pick');
  assert.ok(env.notes[0].includes('alone'));
  env.join(1);
  env.run(300);
  assert.equal(env.host.people.length, 2);
});

test('a room server that only seats two ends the room when the friend leaves', () => {
  const env = room();
  env.host.setSeat(0, 2);
  env.s[1].leave();
  env.run(200);
  assert.equal(env.host.state, 'lost');
  assert.equal(env.host.reason, 'left');
});

test('a guest with another version is turned away without ending the room', () => {
  const env = room({ opts: [{}, { build: 'other' }] });
  const [h, g] = env.s;
  assert.equal(g.state, 'mismatch');
  assert.equal(g.reason, 'version');
  assert.equal(h.state, 'pick');
  assert.equal(h.people.length, 1);
  assert.ok(env.notes[0].includes('refused'));
  assert.match(BUILD, /^[0-9a-f]{8}$/);
});

test('leaving tells the others; silence counts as lost', () => {
  const env = room({ guests: 2 });
  env.host.leave();
  env.run(300);
  assert.equal(env.s[1].state, 'lost');
  assert.equal(env.s[1].reason, 'left');
  assert.equal(env.s[2].state, 'lost');

  const quiet = room({ guests: 2 });
  quiet.cut.add(2); // one cable is pulled
  quiet.run(ONLINE.lostAfter - 1500);
  assert.equal(quiet.s[2].state, 'pick', 'a short silence is fine');
  quiet.run(2500);
  assert.equal(quiet.s[2].state, 'lost');
  assert.equal(quiet.s[2].reason, 'quiet');
  assert.ok(quiet.notes[0].includes('kick'), 'the host frees the seat');
  assert.equal(quiet.host.people.length, 2);
  assert.equal(quiet.s[1].state, 'pick', 'the others are fine');
});

test('a guest never trusts bad lists or starts', () => {
  const g = new OnlineSession({ role: 'guest' });
  g.begin(0);
  g.receive(0, 'ctl', { t: 'hello', build: BUILD, role: 'host', seat: 2 }, 0);
  g.receive(0, 'ctl', { t: 'lobby', people: [{ seat: 0, character: '__proto__', ready: 1 }, { seat: 9 }, null], cpus: ['nope', 'napoleon'], rules: { place: '<b>', pace: 7, stage: 'moon', cpus: 99, level: '__proto__' } }, 0);
  assert.deepEqual(g.people.map((p) => p.seat), [0, 2]);
  assert.equal(g.people[0].character, 'brawler');
  assert.deepEqual(g.rules, { cpus: 3, level: 'normal' });
  assert.deepEqual(g.lobbyCpus, ['napoleon']);
  const start = (players, more = {}) => g.receive(0, 'ctl', { t: 'start', n: 1, seed: 4, players, ...more }, 0);
  start([{ seat: 0, character: 'brawler' }, { seat: 2, character: 'nope' }]);
  start([{ seat: 2, character: 'napoleon' }, { seat: 0, character: 'napoleon' }]);
  start([{ seat: 0, character: 'napoleon' }, { seat: 0, character: 'napoleon' }]);
  start([{ seat: null, character: 'napoleon' }, { seat: 2, character: 'napoleon' }]);
  assert.equal(g.state, 'pick');
  start([{ seat: 0, character: 'brawler' }, { seat: 2, character: 'napoleon' }], { stage: 'moon', place: '../x', level: 'zz' });
  assert.equal(g.state, 'match');
  assert.ok(!('place' in g.spec) && !('stage' in g.spec));
  assert.equal(g.spec.level, 'normal');
  assert.equal(g.me.character, 'napoleon');
  assert.equal(g.local, 1);
  // A host ignores a guest's starts; a second host means trouble.
  const h = new OnlineSession({ role: 'host' });
  h.open(0);
  h.join(1, 0);
  h.receive(1, 'ctl', { t: 'start', n: 9, players: [] }, 0);
  assert.equal(h.state, 'pick');
  h.receive(1, 'ctl', { t: 'hello', build: BUILD, role: 'host' }, 0);
  assert.equal(h.state, 'lost');
});

test('onlineGameOptions builds a stock match from a start message', () => {
  const players = [{ seat: 0, character: 'napoleon' }, { seat: 3, character: 'kettle' }, { seat: null, character: 'professor' }];
  const o = onlineGameOptions({ n: 1, seed: 3, players, level: 'easy' });
  assert.deepEqual(o.lineup, [{ kind: 'player', character: 'napoleon' }, { kind: 'player', character: 'kettle' }, { kind: 'cpu', character: 'professor', level: 'easy' }]);
  assert.equal(o.stocks > 0, true);
  assert.equal(o.cpuSeed, 3);
});

// The pages play through the same sessions with their own stages and build stamp.
const SITE = { build: SITE_BUILD, makeGame: onlineSiteGame };

test('the Demolition Site online: two people and two CPUs end identical as the site comes apart', () => {
  const env = room({ rtt: 100, jitter: 60, loss: 0.04, seed: 11, opts: [SITE, SITE] });
  env.host.setRules({ cpus: 3 });
  env.s[1].setPick('pip', true); // somebody there is no such fighter as, any more
  env.run(200);
  assert.equal(env.host.people[1].ready, false);
  begin(env, ['slugger', 'kettle']);
  for (const i of env.present) {
    const g = env.s[i].game;
    assert.equal(g.fighters.length, 4);
    assert.equal(g.stage.key, 'demolition');
    assert.ok(g.fighters.every((f) => ROSTER.includes(env.s[i].spec.players[f.slot].character)));
  }
  playOut(env);
  const broken = env.host.game.site.broken;
  assert.ok(broken > 0, 'something broke');
  assert.equal(env.s[1].game.site.broken, broken);
  assert.ok(env.s[1].stats.rollbacks > 0, 'and it was rolled back on the way');
});

test('the Demolition Site online: when a guest of three leaves, a CPU takes over and the rest stay in step', () => {
  const env = room({ guests: 2, rtt: 80, seed: 13, opts: [SITE, SITE, SITE] });
  env.host.setRules({ cpus: 3, pace: 'slower' });
  begin(env, ['kettle', 'brawler', 'kettle']);
  for (const i of env.present) assert.ok(env.s[i].game.stage.turns, 'at the slower pace the host picked');
  env.run(6000, 'cpu');
  env.s[2].leave();
  for (const { msg, ch } of env.s[2].drain()) env.links[2].up[ch].send(env.now, msg);
  env.run(500, 'cpu');
  env.present.delete(2);
  assert.ok(env.notes[1].includes('gone'));
  playOut(env);
});

test('the stages add their own numbers to the build stamp, so a page with another stage is turned away', () => {
  assert.equal(new Set([BUILD, SITE_BUILD, AIRPORT_BUILD, ROOM_BUILD]).size, 4);
  const env = room({ opts: [SITE, {}] });
  assert.equal(env.s[1].state, 'mismatch');
  assert.equal(env.host.state, 'pick', 'the room stays open for another guest');
  assert.equal(env.host.people.length, 1);
});

test('nobody waits for someone who has wandered off: the host starts without them, now and for the rematch', () => {
  const env = room({ guests: 2 });
  env.host.setRules({ cpus: 3 });
  env.host.setPick('napoleon', true);
  env.s[1].setPick('brawler', true);
  env.run(300);
  assert.equal(env.host.start(), false, 'seat 2 has not answered');
  assert.equal(env.host.canSkip, true);
  assert.equal(env.host.startWithout(), true);
  env.run(300);
  assert.deepEqual(env.host.spec.players.map((p) => p.seat), [0, 1, null, null], 'a CPU has their place');
  assert.equal(env.s[1].state, 'match');
  assert.equal(env.s[2].state, 'pick');
  assert.equal(env.s[2].playing, true);
  playOut(env, [0, 1]);
  for (const i of [0, 1]) env.s[i].showResults();
  env.host.again();
  env.s[1].again();
  env.run(300);
  assert.equal(env.host.state, 'match', 'the rematch does not wait for them either');
  // Back from the kitchen: ready again, they are in the next one, and waited for again.
  env.s[2].setPick('kettle', true);
  env.run(300);
  assert.equal(env.host.people[2].away, false);
  playOut(env, [0, 1]);
  for (const i of [0, 1]) env.s[i].showResults();
  env.host.again();
  env.s[1].again();
  env.run(300);
  assert.deepEqual(env.host.spec.players.map((p) => p.seat), [0, 1, 2, null]);
  assert.equal(env.s[2].state, 'match');
});

test('someone still on the results when the others start again goes back to the pick', () => {
  const env = room({ guests: 2 });
  begin(env);
  playOut(env);
  for (const i of env.present) env.s[i].showResults();
  env.host.again();
  env.s[1].again();
  env.run(300);
  assert.equal(env.host.state, 'results');
  assert.equal(env.host.startWithout(), true);
  env.run(300);
  assert.equal(env.s[1].state, 'match');
  assert.equal(env.s[2].state, 'pick');
  assert.equal(env.s[2].playing, true);
});

test('the host can put someone out of the room, even mid-match', () => {
  const env = room({ guests: 2 });
  begin(env);
  env.run(1000, 'cpu');
  env.s[1].remove(2);
  assert.equal(env.s[1].people.length, 3, 'a guest cannot');
  env.host.remove(2);
  env.run(500, 'cpu');
  assert.equal(env.s[2].state, 'lost');
  assert.equal(env.s[2].reason, 'removed');
  assert.ok(env.notes[0].includes('kick'));
  assert.equal(env.host.state, 'match');
  env.present.delete(2);
  playOut(env);
});

test('guests are told when the host has gone quiet, and play goes on when they are back', () => {
  const env = room({ guests: 2, jitter: 0, loss: 0 });
  begin(env);
  env.run(1000, 'cpu');
  assert.equal(env.s[1].heldUp, null);
  env.frozen.add(0);
  env.run(3000, 'cpu');
  assert.equal(env.s[1].heldUp, 'others');
  env.run(6000, 'cpu');
  assert.equal(env.s[1].heldUp, 'host');
  assert.equal(env.s[1].state, 'match');
  env.frozen.delete(0);
  env.run(1000, 'cpu');
  assert.equal(env.s[1].heldUp, null);
  playOut(env);
});

const ROOMS = { build: ROOM_BUILD, makeGame: onlineGame };

test('a room moves from one breakable stage to the other: everyone says Ready again, and both stay in step', () => {
  const env = room({ guests: 1, seed: 6, opts: [{ ...ROOMS, rules: { cpus: 0, place: 'site' } }, ROOMS] });
  begin(env, ['brawler', 'kettle']);
  assert.equal(env.s[1].spec.place, 'site');
  assert.ok(env.s[1].game.site.ball, 'the Demolition Site');
  playOut(env);
  for (const s of env.s) s.showResults();
  env.run(300);
  const wins = env.s.map((s) => s.people.map((p) => p.wins));
  assert.deepEqual(wins[0], wins[1], 'everyone sees the same count');
  assert.equal(wins[0].reduce((a, n) => a + n, 0), 1, 'one win for the one who won');
  assert.equal(wins[0][env.host.game.fighters.findIndex((f) => f.id === env.host.game.winner)], 1);

  env.host.back();
  env.run(300);
  for (const [i, s] of env.s.entries()) s.setPick(['brawler', 'kettle'][i], true);
  env.run(300);
  assert.equal(env.host.canStart, true);
  env.host.setRules({ place: 'airport' });
  assert.equal(env.host.canStart, false);
  env.run(300);
  assert.equal(env.s[1].rules.place, 'airport');
  assert.ok(env.s.every((s) => !s.me.ready), 'Ready is taken back');
  env.host.setRules({ level: 'hard' });
  begin(env, ['brawler', 'kettle']);
  assert.equal(env.s[1].spec.place, 'airport');
  assert.ok(env.s[1].game.site.roll, 'the Airport');
  playOut(env);
  for (const s of env.s) s.showResults();
  env.run(300);
  assert.equal(env.host.people.reduce((a, p) => a + p.wins, 0), 2, 'the count goes on from stage to stage');
});

test('names: shown to the others, tidied up, and free to change on the pick', () => {
  const env = room({ guests: 2, opts: [{ name: '  Ann \n\u0007 Marie  ' }, { name: 'Bo' }, { name: { toString: 7 } }] });
  env.run(300);
  assert.deepEqual(env.s[2].people.map((p) => p.name), ['Ann Marie', 'Bo', '']);
  env.s[1].setName('Bo the very long-winded');
  env.run(300);
  assert.equal(env.host.nameOf(1), 'Bo the very');
  assert.equal(env.s[2].nameOf(1), env.host.nameOf(1));
  begin(env);
  env.host.gone(1);
  env.run(300);
  assert.equal(env.host.nameOf(1), 'Bo the very', 'still known when saying who left');
});

test('a page loading a stage is waited for, even when the other end was done first', () => {
  const env = room({ guests: 1 });
  env.run(300);
  env.host.setLoading(true, env.now);
  env.s[1].setLoading(true, env.now);
  env.run(300);
  env.host.setLoading(false, env.now);
  env.present.delete(1); // the guest's page hears and says nothing for a good while
  env.run(ONLINE.lostAfter * 3);
  assert.equal(env.host.people.length, 2, 'still in the room');
  env.present.add(1);
  env.s[1].setLoading(false, env.now);
  env.run(300);
  assert.equal(env.s[1].state, 'pick');
  env.present.delete(1);
  env.run(ONLINE.lostAfter + 500);
  assert.equal(env.host.people.length, 1, 'once done, silence counts again');
});
