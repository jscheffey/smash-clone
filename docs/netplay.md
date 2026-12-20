# Online play: snapshots and rollback netcode

The simulation side of online 1v1 (Sprint 2 workstream A): saving and restoring a game, rollback
netcode, checksums and resync, a fake network, and the `?netsim` flag. There is no server and no
real network yet: the room link, signaling and the WebRTC data channel are workstream C. Read
before touching snapshot.js, netplay.js, fakenet.js or tools/netsim.js, or adding state to the
simulation.

## Snapshots (js/snapshot.js)

- `game.snapshot()` returns plain data: every field that changes during a match, for the game,
  each fighter, projectile, item, the item manager and each CPU. `game.restore(snap)` puts a game
  back to it (a game built with the same options: both online peers build theirs from the same
  options). The snapshot is not changed by restoring, so it can be restored again.
- The copy is generic: a field added to `Fighter`, `Projectile`, `Item`, `ItemManager` or
  `CpuController` later is saved and restored with no change here. Only fields holding shared,
  read-only data are skipped (`STATIC` in snapshot.js: a fighter's `p`, `moves`, `combat`, `mech`;
  an item's `def`; the CPU's params and what it last looked at). Add to `STATIC` only for such data.
  Restore deletes fields the snapshot doesn't have.
- **State has to be plain data:** numbers, strings, booleans, null, arrays, plain objects. No
  `Map`, `Set`, functions or references to other objects (links are ids, see CLAUDE.md).
  `cloneData` throws on a Map or Set, so the round-trip tests catch one.
- The stage is shared geometry, except the seesaw plank's slope, which hazards.js moves:
  `syncStage` re-applies it after a restore.
- `encodeSnapshot` / `decodeSnapshot`: exact text form (JSON, with Infinity, NaN and -0 kept) for
  sending a snapshot to the other peer. `checksum(snap)`: FNV-1a over that text, 8 hex digits.
  Numbers print the same way on every engine, so equal states give equal checksums.
- A snapshot is about 36 KB of text and takes ~0.1 ms; one is kept per frame while rolling back.

## Determinism across browsers

Both peers must compute exactly the same match. Besides the rules in CLAUDE.md (no
`Math.random`, no time, `round6` on trig):
- `Math.hypot` is banned in the simulation (engines may round it differently): use
  `Math.sqrt(x * x + y * y)`; `Math.sqrt` is exactly rounded everywhere. `**` is banned too
  (it is `Math.pow`): multiply.
- tests/determinism.test.js lints every pure module for these, and for `Math.sin`, `cos`, `tan`,
  `atan2`, `exp`, `log`, `pow` and friends outside `round6(...)`, `Date`, `performance`, timers and
  the DOM. A new pure module goes on its `PURE` list.
- Not yet shown: the same input log replayed in Chromium and in Safari giving the same checksum
  (a Sprint 2 goal; Safari has to be checked on an iPhone).

## Rollback netcode (js/netplay.js)

`new NetPeer({ game, local })`: one side of a 1v1. `game` is a fresh `new Game({ players: 2, ... })`
built from the same options on both sides; `local` is 0 (the host, player 1) or 1 (the guest).
Every real step (60 a second):

```js
for (const msg of arrived) peer.receive(msg);
const { stepped, rolledBack, events } = peer.tick(inputFrame); // this person's InputFrame
for (const msg of peer.flush()) send(msg);                     // JSON-safe objects
renderer.addEvents(events, peer.game.frame, peer.game);         // each event once
```

- **Inputs on the wire:** `encodeInput` packs an InputFrame into 16 bits (dirX, dirY, six held
  buttons, six presses; 0 is NO_INPUT). Both sides step with `decodeInput` of the same numbers.
- **Input delay:** this person's input is used `inputDelay` (2) frames later, on both screens.
  The first `inputDelay` frames are NO_INPUT on both sides.
- **Prediction:** a frame whose remote input hasn't arrived uses the last known one with its
  buttons still held and no new presses (`predictInput`).
- **Rollback:** a remote input that differs from the guess makes the next `tick` restore the
  snapshot before that frame and re-run to the present (one tick, no visible pause). The game
  never runs more than `maxRollback` (8) frames past the last confirmed remote input: it stalls.
- **Resending:** every `in` message carries all inputs the other side hasn't acknowledged, so a
  lost or late message costs nothing; messages may arrive in any order.
- **Checksums and resync:** every `checksumEvery` (30) frames, once both inputs are known for it
  (`settled`), each side hashes its snapshot and sends `{ t: 'sum' }`. On a mismatch the guest asks
  for a resync (`{ t: 'resync' }`, retried every `resyncRetry` steps until answered); the host
  sends its settled snapshot (`{ t: 'sync' }`), and the guest restores it and re-runs to the present.
- **Frame advantage:** each side reports how far ahead of the other it thinks it is; the one that
  is further ahead (smoothed, `syncSmoothing`) skips a step at most every `syncEvery` steps, so a
  late joiner or a clock hiccup doesn't leave one side rolling back the whole match.
- **Effects once:** a rollback re-runs frames and their events. `EventDedupe` hands each event
  out once per frame (keyed by type and ids, not position), so a hit's sound and effects play once.
  An event that a rollback undoes has already been shown; it can't be taken back. Ragdolls are
  renderer-side and may pop a little when a rollback moves a fighter.
- `peer.stats`: steps, rollbacks, rolledFrames, maxRollback, depths (histogram), stalls, waits,
  checks, desyncs, resyncs. `peer.log` (with `log: true`): every settled frame's inputs, for replays.
- Numbers live in `NETPLAY` in config.js.

The page side: the match-winning hit can't hold an online match (`renderer.allowHold = false`)
and its slow motion is skipped, because the other side won't wait. Stale-move queues and move
cooldowns are plain fighter fields, so snapshots carry them.

## Fake network and harness

- js/fakenet.js: `FakeLink` (one direction: latency + jitter × U[0,1) ms, loss, seeded, JSON text)
  and `linkPair({ rtt, jitter, loss, seed })`. Time is passed in, so it is pure.
- `node tools/netsim.js [n=100] [seed=1] [rttMs=100] [jitterMs=150] [loss=0.05]`: n seeded
  matches, each between two CPU-driven peers, with the guest joining up to 200 ms late and 2% of
  steps hiccuping (a missed or doubled step). Characters, stage, items (every 3rd) and mutators
  (every 4th) rotate with the seed. Each match must end with both games byte-identical and equal
  to an offline replay of the confirmed inputs. Prints rollbacks, depth, stalls, waits and traffic.
- Measured 2026-12-20 (100 matches each):

| Link | Identical | Desyncs | Rollbacks/s | Mean depth | p95 depth | Stalls/min |
|---|---|---|---|---|---|---|
| 100 ms RTT, 150 ms jitter, 5% loss | 100/100 | 0 | 10.6 | 4.6 | 8 | 128 |
| 100 ms RTT, 10 ms jitter, no loss | 100/100 | 0 | 14.5 | 2.1 | 3 | 0.7 |

  The deepest rollbacks (8) on a steady link are the first second, before frame advantage has
  evened out a late join. About 260–320 KB each way per match (JSON text; a binary format would be a tenth of that).
- tests/netplay.test.js runs a handful of these, plus input encoding, prediction, dedupe, a
  perfect link, a forced desync (fixed by a resync, also at 30% loss) and "each KO shown once".

## ?netsim in the page

`?netsim=120` (round trip in ms; add `&jitter=40&loss=0.05`) turns VS CPU into an online match
against a local copy: this page's Game is player 1's side, a second Game is the CPU's side (the
CPU decides on its own copy), and two fake links carry the messages. A readout at the top left
shows rollbacks (latest and deepest), stalls and desyncs. `__game.net` is `{ peers, links, brain,
now }`. Rollbacks show as small jumps in the opponent's motion, mostly when the CPU presses
something new.
