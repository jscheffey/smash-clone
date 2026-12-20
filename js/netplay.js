// Rollback netcode for a two-person online match. Pure: no DOM, timers, sockets or randomness.
// A transport (the fake network in fakenet.js today, a WebRTC data channel later) carries the
// messages that `flush()` hands out and gives received ones to `receive()`.
//
// How it works (both people run the same Game, built with the same options):
// - Each step, a person's own input is scheduled `inputDelay` frames ahead and sent, with every
//   input the other side hasn't acknowledged yet (so a lost message costs nothing).
// - The game steps at once, guessing the other person's input when it hasn't arrived: their
//   last known buttons held, with no new presses.
// - When the real input arrives and differs from the guess, the game is put back to the snapshot
//   before that frame and re-run to the present with the real inputs (a rollback), all within one
//   step. It never runs more than `maxRollback` frames past the other side's last known input:
//   it waits instead (a stall).
// - Every `checksumEvery` frames, once both inputs for a frame are known, each side hashes the
//   game and sends the hash. If they differ (a desync), the guest asks the host for a full
//   snapshot and continues from it (a resync).
// - A side that runs ahead of the other skips a step now and then (frame advantage), so neither
//   has to stall or roll back more than the lag needs.
// Effects: a rollback re-runs frames, so the same hit happens again. `tick` returns each event
// once (EventDedupe), so a sound or comic word doesn't play twice.
import { NETPLAY } from './config.js';
import { checksum, decodeSnapshot, encodeSnapshot } from './snapshot.js';

// ---- Inputs on the wire -----------------------------------------------------------------------

const BUTTONS = ['up', 'down', 'jump', 'attack', 'special', 'shield'];
/** The bits of an encoded input that are presses (one-step edges), not held buttons. */
export const PRESS_BITS = 0b111111 << 10;

// A direction in 2 bits: 0 none, 1 negative (left/up), 2 positive (right/down).
const DIR = (d) => (d < 0 ? 1 : d > 0 ? 2 : 0);
const UNDIR = [0, -1, 1, 0];

/**
 * An InputFrame as a 16-bit number: dirX (bits 0–1), dirY (bits 2–3), the six held buttons
 * (bits 4–9) and their six *Pressed edges (bits 10–15). 0 is nothing held (NO_INPUT, or null).
 */
export function encodeInput(frame) {
  if (!frame) return 0;
  const dirY = frame.dirY ?? (frame.up ? -1 : frame.down ? 1 : 0);
  let n = DIR(frame.dirX ?? 0) | (DIR(dirY) << 2);
  BUTTONS.forEach((b, i) => {
    if (frame[b]) n |= 1 << (4 + i);
    if (frame[`${b}Pressed`]) n |= 1 << (10 + i);
  });
  return n;
}

const decoded = new Map();
/** The InputFrame for an encoded input (frozen and shared: the simulation only reads inputs). */
export function decodeInput(n) {
  let frame = decoded.get(n);
  if (frame) return frame;
  frame = { dirX: UNDIR[n & 3], dirY: UNDIR[(n >> 2) & 3] };
  BUTTONS.forEach((b, i) => {
    frame[b] = !!(n & (1 << (4 + i)));
    frame[`${b}Pressed`] = !!(n & (1 << (10 + i)));
  });
  decoded.set(n, Object.freeze(frame));
  return frame;
}

/** The guess for a frame whose input hasn't arrived: the last known buttons still held, no new presses. */
export const predictInput = (last) => last & ~PRESS_BITS;

// ---- Effects once per event ---------------------------------------------------------------------

/** What makes two events "the same event" when a rollback re-runs a frame (positions may differ). */
export const eventKey = (e) => `${e.type}|${e.id ?? ''}|${e.by ?? ''}|${e.owner ?? ''}|${e.kind ?? ''}|${e.item ?? ''}|${e.winner ?? ''}`;

/**
 * Remembers which events of each frame have been shown. `fresh(frame, events)` returns only the
 * ones not shown before: a re-run frame's repeats are dropped, a new outcome (a hit that only
 * happened with the real input) comes through. Two identical events in one frame both count.
 * An event that a rollback undoes has already been shown; that can't be taken back.
 */
export class EventDedupe {
  constructor(keep = NETPLAY.keepFrames) {
    this.keep = keep;
    this.seen = new Map(); // frame → Map(eventKey → how many shown)
    this.newest = -Infinity;
  }

  fresh(frame, events) {
    let shown = this.seen.get(frame);
    if (!shown) this.seen.set(frame, (shown = new Map()));
    const counts = new Map();
    const out = [];
    for (const e of events) {
      const k = eventKey(e);
      const n = (counts.get(k) ?? 0) + 1;
      counts.set(k, n);
      if (n > (shown.get(k) ?? 0)) {
        shown.set(k, n);
        out.push(e);
      }
    }
    if (frame > this.newest) {
      this.newest = frame;
      for (const f of this.seen.keys()) if (f < frame - this.keep) this.seen.delete(f);
    }
    return out;
  }
}

// ---- The peer -------------------------------------------------------------------------------------

/** Drop every key of `map` (frame numbers) below `floor`. */
function dropBelow(map, floor) {
  for (const f of map.keys()) if (f < floor) map.delete(f);
}

/**
 * One side of an online match. `game` is a fresh two-player Game (players: 2); `local` is this
 * side's slot (0: the host, player 1; 1: the guest, player 2). Every step call `receive(msg)` for
 * each message that arrived, then `tick(input)` with this person's InputFrame, then send what
 * `flush()` returns. `net` overrides NETPLAY's numbers.
 */
export class NetPeer {
  constructor({ game, local = 0, net = {}, log = false }) {
    if (game.fighters.length !== 2) throw new RangeError('online play is one against one');
    this.game = game;
    this.local = local;
    this.remote = 1 - local;
    this.host = local === 0;
    this.cfg = { ...NETPLAY, ...net };
    const start = game.frame;
    const delay = this.cfg.inputDelay;
    // Inputs by frame, as numbers (encodeInput). The first `delay` frames are nothing, on both sides.
    this.inputs = [new Map(), new Map()];
    for (let f = start + 1; f <= start + delay; f++) for (const m of this.inputs) m.set(f, 0);
    this.lastLocal = start + delay; // newest frame with this side's input
    this.confirmed = start + delay; // the other side's input is known for every frame up to here
    this.remoteAck = start + delay; // the other side has every input of ours up to here
    this.predicted = new Map(); // frame → the guess it was simulated with
    this.snaps = new Map([[start, game.snapshot()]]); // frame → state after that frame
    this.rollbackFrom = Infinity; // earliest frame simulated with a wrong guess
    this.checked = start; // frames up to here have been checksummed (or skipped)
    this.sums = new Map(); // frame → our checksum
    this.remoteSums = new Map(); // frame → theirs
    this.remoteFrame = start; // the other side's newest frame, as last heard
    this.remoteAdv = 0; // how far it said it was ahead of us
    this.advDiff = 0; // smoothed (our lead) − (its lead): over syncSlack, we skip a step
    this.ticks = 0;
    this.lastWait = -Infinity;
    this.syncWait = 0; // guest: steps until it asks for a resync again (0: not waiting)
    this.stopAt = Infinity; // never step past this frame (the harness ends matches with it)
    this.outbox = [];
    this.batch = []; // fresh events since the last tick returned
    this.dedupe = new EventDedupe(this.cfg.keepFrames);
    this.log = log ? [] : null; // [frame, input0, input1] of every settled frame, in order
    this.stats = { steps: 0, rollbacks: 0, rolledFrames: 0, maxRollback: 0, depths: [], stalls: 0, waits: 0, checks: 0, desyncs: 0, resyncs: 0 };
  }

  /** Newest frame whose inputs are all known and that has been simulated with them. */
  get settled() {
    return Math.min(this.confirmed, this.game.frame);
  }

  /** Messages to send to the other side, oldest first (clears them). */
  flush() {
    const out = this.outbox;
    this.outbox = [];
    return out;
  }

  /**
   * One real step (call it 60 times a second). Returns { stepped, rolledBack, events }: whether the
   * game advanced, how many frames a rollback re-ran, and the events to show (each once).
   */
  tick(localInput) {
    const g = this.game;
    this.ticks++;
    // This person's input, `inputDelay` frames ahead (none while the game waits: it can't queue up).
    if (this.lastLocal < Math.min(g.frame + 1 + this.cfg.inputDelay, this.stopAt)) {
      this.lastLocal++;
      this.inputs[this.local].set(this.lastLocal, encodeInput(localInput));
    }
    let rolledBack = 0;
    if (this.rollbackFrom <= g.frame) rolledBack = this.rollback();
    this.rollbackFrom = Infinity;
    let stepped = false;
    if (g.frame >= this.stopAt) {
      // done
    } else if (g.frame + 1 - this.confirmed > this.cfg.maxRollback) this.stats.stalls++;
    else if (this.shouldWait()) this.stats.waits++;
    else {
      this.simulate(g.frame + 1);
      this.stats.steps++;
      stepped = true;
    }
    this.check();
    if (this.syncWait > 0 && --this.syncWait === 0) this.askResync();
    this.sendInputs();
    this.prune();
    const events = this.batch;
    this.batch = [];
    return { stepped, rolledBack, events };
  }

  /** Step frame `f` (the next one) with the inputs known or guessed for it, and keep its snapshot. */
  simulate(f) {
    const g = this.game;
    const theirs = this.inputs[this.remote];
    const known = theirs.get(f);
    const remote = known ?? predictInput(theirs.get(this.confirmed) ?? 0);
    if (known === undefined) this.predicted.set(f, remote);
    else this.predicted.delete(f);
    const frames = [];
    frames[this.local] = decodeInput(this.inputs[this.local].get(f) ?? 0);
    frames[this.remote] = decodeInput(remote);
    g.step(frames);
    this.snaps.set(f, g.snapshot());
    for (const e of this.dedupe.fresh(f, g.events)) this.batch.push(e);
  }

  /** Re-run from the first wrongly guessed frame to the present. Returns how many frames. */
  rollback() {
    const g = this.game;
    const from = this.rollbackFrom;
    const to = g.frame;
    const snap = this.snaps.get(from - 1);
    if (!snap) throw new Error(`no snapshot for frame ${from - 1} to roll back to`);
    g.restore(snap);
    for (let f = from; f <= to; f++) this.simulate(f);
    const n = to - from + 1;
    this.stats.rollbacks++;
    this.stats.rolledFrames += n;
    this.stats.maxRollback = Math.max(this.stats.maxRollback, n);
    this.stats.depths[n] = (this.stats.depths[n] ?? 0) + 1; // how many rollbacks re-ran n frames
    return n;
  }

  /** Frame advantage: this side is further ahead of the other than it is of us. */
  shouldWait() {
    // Each side's view of the other is late by the (jittery) lag, so the difference is smoothed.
    const diff = this.game.frame - this.remoteFrame - this.remoteAdv;
    this.advDiff += (diff - this.advDiff) * this.cfg.syncSmoothing;
    if (this.advDiff <= this.cfg.syncSlack || this.ticks - this.lastWait < this.cfg.syncEvery) return false;
    this.lastWait = this.ticks;
    return true;
  }

  /** Checksum every `checksumEvery`th settled frame, and log settled inputs. */
  check() {
    const upto = this.settled;
    while (this.checked < upto) {
      const f = ++this.checked;
      if (this.log) this.log.push([f, this.inputs[0].get(f) ?? 0, this.inputs[1].get(f) ?? 0]);
      if (f % this.cfg.checksumEvery) continue;
      const snap = this.snaps.get(f);
      if (!snap) continue;
      const sum = checksum(snap);
      this.sums.set(f, sum);
      this.outbox.push({ t: 'sum', f, sum });
      this.stats.checks++;
      this.compare(f);
    }
  }

  compare(f) {
    const ours = this.sums.get(f);
    const theirs = this.remoteSums.get(f);
    if (ours === undefined || theirs === undefined || ours === theirs) return;
    this.stats.desyncs++;
    if (!this.host && !this.syncWait) this.askResync();
  }

  askResync() {
    this.outbox.push({ t: 'resync' });
    this.syncWait = this.cfg.resyncRetry;
  }

  sendInputs() {
    const start = this.remoteAck + 1;
    const list = [];
    for (let f = start; f <= this.lastLocal; f++) list.push(this.inputs[this.local].get(f) ?? 0);
    const frame = this.game.frame;
    this.outbox.push({ t: 'in', start, inputs: list, ack: this.confirmed, frame, adv: frame - this.remoteFrame });
  }

  prune() {
    const settled = this.settled;
    dropBelow(this.snaps, settled);
    dropBelow(this.predicted, settled + 1);
    const old = Math.min(settled, this.remoteAck) - this.cfg.keepFrames;
    for (const m of this.inputs) dropBelow(m, old);
    dropBelow(this.sums, old);
    dropBelow(this.remoteSums, old);
  }

  /** A message from the other side. */
  receive(msg) {
    if (msg.t === 'in') {
      const theirs = this.inputs[this.remote];
      msg.inputs.forEach((v, i) => {
        const f = msg.start + i;
        if (f <= this.confirmed || theirs.has(f)) return;
        theirs.set(f, v);
        const guess = this.predicted.get(f);
        if (guess !== undefined) {
          if (guess !== v) this.rollbackFrom = Math.min(this.rollbackFrom, f);
          else this.predicted.delete(f);
        }
      });
      while (theirs.has(this.confirmed + 1)) this.confirmed++;
      this.remoteAck = Math.max(this.remoteAck, Math.min(msg.ack, this.lastLocal));
      if (msg.frame >= this.remoteFrame) {
        this.remoteFrame = msg.frame;
        this.remoteAdv = msg.adv;
      }
    } else if (msg.t === 'sum') {
      this.remoteSums.set(msg.f, msg.sum);
      this.compare(msg.f);
    } else if (msg.t === 'resync') {
      if (!this.host) return;
      const f = this.settled;
      const snap = this.snaps.get(f);
      if (snap) this.outbox.push({ t: 'sync', f, snap: encodeSnapshot(snap) });
    } else if (msg.t === 'sync') {
      if (!this.host && this.syncWait) this.applySync(msg.f, decodeSnapshot(msg.snap));
    }
  }

  /** Guest: continue from the host's state at frame `f`, re-running to where we were. */
  applySync(f, snap) {
    const g = this.game;
    const to = Math.max(g.frame, f);
    g.restore(snap);
    dropBelow(this.predicted, f + 1);
    for (const k of this.snaps.keys()) if (k > f) this.snaps.delete(k);
    this.snaps.set(f, snap);
    for (let k = f + 1; k <= to; k++) this.simulate(k);
    this.rollbackFrom = Infinity;
    for (const k of this.sums.keys()) if (k > f) this.sums.delete(k);
    this.checked = f;
    this.syncWait = 0;
    this.stats.resyncs++;
  }
}
