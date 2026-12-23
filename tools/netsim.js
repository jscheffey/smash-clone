// Online play over a fake network, in Node: two to four peers (js/netplay.js), each with its own
// Game and a CPU playing its person's side, joined in a star to the host (slot 0) by seeded fake
// links (js/fakenet.js) with latency, jitter and loss. Each match runs to its end; then every game
// must be in exactly the same state, and that state must equal an offline replay of the confirmed
// inputs.
//
//   node tools/netsim.js [n=100] [seed=1] [rttMs=100] [jitterMs=150] [loss=0.05] [people=2]
//
// The round trip is each guest's to the host; guest to guest goes through the host, so it is the
// same again. Prints identical/desync counts, rollback depth, stalls and traffic.
import { pathToFileURL } from 'node:url';

import { MUTATORS, ROSTER, STEP_MS } from '../js/config.js';
import { CpuController } from '../js/cpu.js';
import { linkPair, rand } from '../js/fakenet.js';
import { Game } from '../js/game.js';
import { NetPeer, decodeInput } from '../js/netplay.js';
import { encodeSnapshot } from '../js/snapshot.js';
import { STAGE_KEYS } from '../js/stage.js';
import { matchOptions } from './matchlength.js';

/**
 * The Game options of a netsim match for `seed`: characters and stage rotate with it. `people`
 * (2–4) play over the network and `cpus` more are the Game's own CPUs.
 */
export function netMatchOptions(seed, extra = {}, { people = 2, cpus = 0 } = {}) {
  const characters = Array.from({ length: people + cpus }, (_, i) => ROSTER[Math.floor(seed / ROSTER.length ** i) % ROSTER.length]);
  // Every third match has items and every fourth a mutator, so those go online too.
  const mutators = Object.keys(MUTATORS);
  const rules = {
    items: seed % 3 === 0 ? { rate: 'lots' } : null,
    itemSeed: seed,
    mutator: seed % 4 === 0 ? mutators[(seed / 4) % mutators.length] : null,
  };
  const who = people === 2 && !cpus
    ? { players: 2, characters }
    : { lineup: characters.map((character, i) => ({ kind: i < people ? 'player' : 'cpu', character })), cpuSeed: seed };
  return { ...who, stage: STAGE_KEYS[seed % STAGE_KEYS.length], ...matchOptions(), ...rules, ...extra };
}

/**
 * One online match between CPU-driven peers. Network: `rtt` ms round trip to the host, up to
 * `jitter` ms extra per message, `loss` (0–1) of messages lost. `wobble` (0–1): the share of real
 * steps on which a peer's clock hiccups (it misses a step or takes two). `capFrames` ends long
 * matches. `corrupt` (frame): poke the last guest's state at that frame, to test desync recovery.
 * `leave` ({ slot, frame }): that guest vanishes at that frame, and a second later the host takes
 * its slot over with a CPU.
 */
export function runNetMatch(seed, { people = 2, cpus = 0, rtt = 100, jitter = 150, loss = 0.05, wobble = 0.02, capFrames = 60 * 150, corrupt = null, leave = null, game: extra = {}, net = {} } = {}) {
  const opts = netMatchOptions(seed, extra, { people, cpus });
  const slots = Array.from({ length: people }, (_, i) => i);
  const games = slots.map(() => new Game(opts));
  const peers = games.map((game, i) => new NetPeer({ game, local: i, net, log: true }));
  const brains = slots.map((i) => new CpuController({ seed: seed * 7 + i + 1 }));
  const think = (brain, g, i) => {
    const me = g.fighters[i];
    const target = g.fighters.length === 2 ? g.fighters[1 - i] : brain.pickTarget(me, g.fighters);
    return brain.think(me, target, g.stage, g);
  };
  // One link each way between the host and each guest: up[i] carries guest i's messages, down[i]
  // the host's messages to it.
  // (With two people the pair's first link is the host's, as it always has been here.)
  const pairs = slots.map((i) => (i ? linkPair({ rtt, jitter, loss, seed: people === 2 ? seed : seed * 8 + i }) : null));
  const up = pairs.map((p) => p?.[people === 2 ? 1 : 0]);
  const down = pairs.map((p) => p?.[people === 2 ? 0 : 1]);
  const rng = { s: (seed * 0x2545f491) >>> 0 || 1 };
  const startAt = slots.map((i) => (i ? Math.floor(rand(rng) * 200) : 0)); // guests join up to 200 ms later
  let end = Infinity; // the frame all stop at: a second after the match is decided
  let now = 0;
  let corrupted = false;
  let goneAt = null; // when the leaving guest went
  const gone = new Set();
  const shown = slots.map(() => ({})); // events each side's tick handed out (to the renderer and sound), by type
  const tickPeer = (i) => {
    const peer = peers[i];
    if (i) for (const msg of down[i].receive(now)) peer.receive(msg);
    else for (let k = 1; k < people; k++) for (const msg of up[k].receive(now)) peer.receive(msg, k);
    const g = peer.game;
    for (const e of peer.tick(think(brains[i], g, i)).events) shown[i][e.type] = (shown[i][e.type] ?? 0) + 1;
    for (const { to, msg } of peer.flush()) (i ? up[i] : down[to]).send(now, msg);
    if (corrupt !== null && i === people - 1 && !corrupted && g.frame >= corrupt) {
      // A bit flipped somewhere: that guest's game (and every state it could roll back to) is wrong.
      g.fighters[0].percent += 7;
      for (const s of peer.snaps.values()) s.fighters[0].percent += 7;
      corrupted = true;
    }
    if (leave && i === leave.slot && g.frame >= leave.frame) {
      gone.add(i);
      goneAt = now;
    }
    // The match is decided once a settled (every input known) frame shows it over.
    const s = peer.snaps.get(peer.settled);
    if (end === Infinity && ((s && s.game.phase === 'over') || peer.settled >= capFrames)) {
      end = peer.settled + 60;
      for (const p of peers) p.stopAt = end;
    }
  };
  const here = () => peers.filter((_, i) => !gone.has(i));
  const done = () => here().every((p) => p.game.frame === end && p.settled === end && !p.syncWait);
  let guard = 0;
  while (!done() && guard++ < capFrames * 3 + 6000) {
    now += STEP_MS;
    if (goneAt !== null && now - goneAt > 1000 && peers[0].links.has(leave.slot)) {
      const brain = new CpuController({ seed: seed + 99 });
      peers[0].takeOver(leave.slot, (g) => think(brain, g, leave.slot));
    }
    for (let i = 0; i < people; i++) {
      if (now < startAt[i] || gone.has(i)) continue;
      const r = rand(rng);
      if (r < wobble / 2) continue; // a missed step
      tickPeer(i);
      if (r > 1 - wobble / 2 && !gone.has(i)) tickPeer(i); // a double step
    }
  }
  const finals = games.filter((_, i) => !gone.has(i)).map((g) => encodeSnapshot(g.snapshot()));
  // The same inputs offline, frame by frame, must give the same game.
  const offline = new Game(opts);
  let replayable = !peers.some((p) => p.stats.resyncs) && !corrupted;
  const offlineEvents = {};
  if (replayable) {
    for (const [f, ...inputs] of peers[0].log) {
      if (f !== offline.frame + 1) replayable = false;
      offline.step(inputs.map(decodeInput));
      for (const e of offline.events) offlineEvents[e.type] = (offlineEvents[e.type] ?? 0) + 1;
    }
  }
  const sum = (k) => peers.reduce((a, p) => a + p.stats[k], 0);
  const links = pairs.filter(Boolean).flat();
  return {
    seed,
    finished: done(),
    identical: finals.every((f) => f === finals[0]),
    matchesOffline: replayable ? encodeSnapshot(offline.snapshot()) === finals[0] : null,
    frames: end,
    winner: games[0].winner,
    over: games[0].phase === 'over',
    takenOver: peers[0].takenOver.size,
    desyncs: sum('desyncs'),
    resyncs: sum('resyncs'),
    rollbacks: sum('rollbacks'),
    rolledFrames: sum('rolledFrames'),
    maxRollback: Math.max(...peers.map((p) => p.stats.maxRollback)),
    depths: peers.reduce((d, p) => (p.stats.depths.forEach((c, n) => (d[n] = (d[n] ?? 0) + (c ?? 0))), d), []),
    stalls: sum('stalls'),
    waits: sum('waits'),
    steps: sum('steps'),
    people,
    lost: links.reduce((a, l) => a + l.lost, 0),
    kbPerSide: links.reduce((a, l) => a + l.bytes, 0) / people / 1024,
    hostKb: down.reduce((a, l) => a + (l?.bytes ?? 0), 0) / 1024, // what the host uploads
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
  const people = results[0].people;
  return {
    results,
    summary: {
      matches: n,
      finished: results.filter((r) => r.finished).length,
      identical: results.filter((r) => r.identical).length,
      matchesOffline: results.filter((r) => r.matchesOffline).length,
      decided: results.filter((r) => r.over).length,
      desyncs: total('desyncs'),
      rollbacksPerSecond: (total('rollbacks') / (total('steps') / people / 60)).toFixed(2),
      meanRollback: (total('rolledFrames') / Math.max(1, total('rollbacks'))).toFixed(2),
      maxRollback: Math.max(...results.map((r) => r.maxRollback)),
      p95Rollback: percentile(results.flatMap((r) => r.depths.flatMap((c, n) => Array(c ?? 0).fill(n))), 0.95),
      stallsPerMinute: (total('stalls') / (total('steps') / people / 3600)).toFixed(1),
      waitsPerMinute: (total('waits') / (total('steps') / people / 3600)).toFixed(1),
      lostMessages: total('lost'),
      kbPerSidePerMatch: (total('kbPerSide') / n).toFixed(1),
      hostUploadKbPerMatch: (total('hostKb') / n).toFixed(1),
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [n = 100, seed = 1, rtt = 100, jitter = 150, loss = 0.05, people = 2] = process.argv.slice(2).map(Number);
  const t0 = process.hrtime.bigint();
  const { results, summary } = runNetMatches(n, seed, { rtt, jitter, loss, people });
  const bad = results.filter((r) => !r.identical || !r.finished || r.matchesOffline === false);
  console.log(`netsim: ${n} ${people}-person matches from seed ${seed}, rtt ${rtt} ms, jitter ${jitter} ms, loss ${loss * 100}%`);
  console.log(summary);
  if (bad.length) console.log('PROBLEMS', bad);
  console.log(`${(Number(process.hrtime.bigint() - t0) / 1e9).toFixed(1)} s`);
  process.exitCode = bad.length ? 1 : 0;
}
