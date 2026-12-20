// Online play over a fake network, in Node: two peers (js/netplay.js), each with its own Game and a
// CPU playing its side, connected by seeded fake links (js/fakenet.js) with latency, jitter and
// loss. Each match runs to its end; then both games must be in exactly the same state, and that
// state must equal an offline replay of the confirmed inputs.
//
//   node tools/netsim.js [n=100] [seed=1] [rttMs=100] [jitterMs=150] [loss=0.05]
//
// Prints identical/desync counts, rollback depth, stalls and traffic.
import { pathToFileURL } from 'node:url';

import { MUTATORS, ROSTER, STEP_MS } from '../js/config.js';
import { CpuController } from '../js/cpu.js';
import { linkPair, rand } from '../js/fakenet.js';
import { Game } from '../js/game.js';
import { NetPeer, decodeInput } from '../js/netplay.js';
import { encodeSnapshot } from '../js/snapshot.js';
import { STAGE_KEYS } from '../js/stage.js';
import { matchOptions } from './matchlength.js';

/** The Game options of a netsim match for `seed`: characters and stage rotate with it. */
export function netMatchOptions(seed, extra = {}) {
  const characters = [ROSTER[seed % ROSTER.length], ROSTER[Math.floor(seed / ROSTER.length) % ROSTER.length]];
  // Every third match has items and every fourth a mutator, so those go online too.
  const mutators = Object.keys(MUTATORS);
  const rules = {
    items: seed % 3 === 0 ? { rate: 'lots' } : null,
    itemSeed: seed,
    mutator: seed % 4 === 0 ? mutators[(seed / 4) % mutators.length] : null,
  };
  return { players: 2, characters, stage: STAGE_KEYS[seed % STAGE_KEYS.length], ...matchOptions(), ...rules, ...extra };
}

/**
 * One online match between two CPU-driven peers. Network: `rtt` ms round trip, up to `jitter` ms
 * extra per message, `loss` (0–1) of messages lost. `wobble` (0–1): the share of real steps on
 * which a peer's clock hiccups (it misses a step or takes two). `capFrames` ends long matches.
 * `corrupt` (frame): poke the guest's state at that frame, to test desync recovery.
 */
export function runNetMatch(seed, { rtt = 100, jitter = 150, loss = 0.05, wobble = 0.02, capFrames = 60 * 150, corrupt = null, game: extra = {}, net = {} } = {}) {
  const opts = netMatchOptions(seed, extra);
  const games = [new Game(opts), new Game(opts)];
  const peers = games.map((game, i) => new NetPeer({ game, local: i, net, log: true }));
  const brains = [0, 1].map((i) => new CpuController({ seed: seed * 7 + i + 1 }));
  const links = linkPair({ rtt, jitter, loss, seed }); // links[i] carries peer i's messages
  const rng = { s: (seed * 0x2545f491) >>> 0 || 1 };
  const startAt = [0, Math.floor(rand(rng) * 200)]; // the guest joins up to 200 ms later
  let end = Infinity; // the frame both stop at: a second after the match is decided
  let now = 0;
  let corrupted = false;
  const shown = [{}, {}]; // events each side's tick handed out (to the renderer and sound), by type
  const tickPeer = (i) => {
    const peer = peers[i];
    for (const msg of links[1 - i].receive(now)) peer.receive(msg);
    const g = peer.game;
    const me = g.fighters[i];
    const input = brains[i].think(me, g.fighters[1 - i], g.stage, g);
    for (const e of peer.tick(input).events) shown[i][e.type] = (shown[i][e.type] ?? 0) + 1;
    for (const msg of peer.flush()) links[i].send(now, msg);
    if (corrupt !== null && i === 1 && !corrupted && g.frame >= corrupt) {
      // A bit flipped somewhere: the guest's game (and every state it could roll back to) is wrong.
      g.fighters[0].percent += 7;
      for (const s of peer.snaps.values()) s.fighters[0].percent += 7;
      corrupted = true;
    }
    // The match is decided once a settled (both inputs known) frame shows it over.
    const s = peer.snaps.get(peer.settled);
    if (end === Infinity && ((s && s.game.phase === 'over') || peer.settled >= capFrames)) {
      end = peer.settled + 60;
      for (const p of peers) p.stopAt = end;
    }
  };
  const done = () => peers.every((p) => p.game.frame === end && p.settled === end && !p.syncWait);
  let guard = 0;
  while (!done() && guard++ < capFrames * 3 + 6000) {
    now += STEP_MS;
    for (let i = 0; i < 2; i++) {
      if (now < startAt[i]) continue;
      const r = rand(rng);
      if (r < wobble / 2) continue; // a missed step
      tickPeer(i);
      if (r > 1 - wobble / 2) tickPeer(i); // a double step
    }
  }
  const finals = games.map((g) => encodeSnapshot(g.snapshot()));
  // The same inputs offline, frame by frame, must give the same game.
  const offline = new Game(opts);
  let replayable = !peers[1].stats.resyncs && !corrupted;
  const offlineEvents = {};
  if (replayable) {
    for (const [f, a, b] of peers[0].log) {
      if (f !== offline.frame + 1) replayable = false;
      offline.step([decodeInput(a), decodeInput(b)]);
      for (const e of offline.events) offlineEvents[e.type] = (offlineEvents[e.type] ?? 0) + 1;
    }
  }
  const sum = (k) => peers[0].stats[k] + peers[1].stats[k];
  return {
    seed,
    finished: done(),
    identical: finals[0] === finals[1],
    matchesOffline: replayable ? encodeSnapshot(offline.snapshot()) === finals[0] : null,
    frames: end,
    winner: games[0].winner,
    over: games[0].phase === 'over',
    desyncs: sum('desyncs'),
    resyncs: peers[1].stats.resyncs,
    rollbacks: sum('rollbacks'),
    rolledFrames: sum('rolledFrames'),
    maxRollback: Math.max(peers[0].stats.maxRollback, peers[1].stats.maxRollback),
    depths: [0, 1].reduce((d, i) => (peers[i].stats.depths.forEach((c, n) => (d[n] = (d[n] ?? 0) + (c ?? 0))), d), []),
    stalls: sum('stalls'),
    waits: sum('waits'),
    steps: sum('steps'),
    lost: links[0].lost + links[1].lost,
    kbPerSide: (links[0].bytes + links[1].bytes) / 2 / 1024,
    shown,
    offlineEvents,
  };
}

/** The value at fraction `p` of `list` (sorted ascending); 0 for an empty list. */
function percentile(list, p) {
  if (!list.length) return 0;
  const sorted = list.sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

/** `n` matches from seed `first`; per-match results and a summary. */
export function runNetMatches(n = 100, first = 1, opts = {}) {
  const results = [];
  for (let s = first; s < first + n; s++) results.push(runNetMatch(s, opts));
  const total = (k) => results.reduce((a, r) => a + r[k], 0);
  return {
    results,
    summary: {
      matches: n,
      finished: results.filter((r) => r.finished).length,
      identical: results.filter((r) => r.identical).length,
      matchesOffline: results.filter((r) => r.matchesOffline).length,
      decided: results.filter((r) => r.over).length,
      desyncs: total('desyncs'),
      rollbacksPerSecond: (total('rollbacks') / (total('steps') / 2 / 60)).toFixed(2),
      meanRollback: (total('rolledFrames') / Math.max(1, total('rollbacks'))).toFixed(2),
      maxRollback: Math.max(...results.map((r) => r.maxRollback)),
      p95Rollback: percentile(results.flatMap((r) => r.depths.flatMap((c, n) => Array(c ?? 0).fill(n))), 0.95),
      stallsPerMinute: (total('stalls') / (total('steps') / 2 / 3600)).toFixed(1),
      waitsPerMinute: (total('waits') / (total('steps') / 2 / 3600)).toFixed(1),
      lostMessages: total('lost'),
      kbPerSidePerMatch: (total('kbPerSide') / n).toFixed(1),
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [n = 100, seed = 1, rtt = 100, jitter = 150, loss = 0.05] = process.argv.slice(2).map(Number);
  const t0 = process.hrtime.bigint();
  const { results, summary } = runNetMatches(n, seed, { rtt, jitter, loss });
  const bad = results.filter((r) => !r.identical || !r.finished || r.matchesOffline === false);
  console.log(`netsim: ${n} matches from seed ${seed}, rtt ${rtt} ms, jitter ${jitter} ms, loss ${loss * 100}%`);
  console.log(summary);
  if (bad.length) console.log('PROBLEMS', bad);
  console.log(`${(Number(process.hrtime.bigint() - t0) / 1e9).toFixed(1)} s`);
  process.exitCode = bad.length ? 1 : 0;
}
