// Rollback netcode for an online match of two to four people. Pure: no DOM, timers, sockets or
// randomness. A transport (the fake network in fakenet.js, or WebRTC data channels in online.js)
// carries the messages that `flush()` hands out and gives received ones to `receive()`.
//
// How it works (everyone runs the same Game, built with the same options):
// - The network is a star: each guest talks only to the host, and the host passes everyone's inputs
//   on. A guest never connects to another guest.
// - Each step, a person's own input is scheduled `inputDelay` frames ahead and sent, with every
//   input the other side hasn't acknowledged yet (so a lost message costs nothing).
// - The game steps at once, guessing any input that hasn't arrived: that person's last known
//   buttons held, with no new presses.
// - When the real input arrives and differs from the guess, the game is put back to the snapshot
//   before that frame and re-run to the present with the real inputs (a rollback), all within one
//   step. It never runs more than `maxRollback` frames past the last frame whose inputs are all
//   known: it waits instead (a stall).
// - Every `checksumEvery` frames, once every input for a frame is known, each side hashes the
//   game; guests and the host swap hashes. If they differ (a desync), the guest asks the host for a
//   full snapshot and continues from it (a resync).
// - A side that runs ahead of the other skips a step now and then (frame advantage), so neither
//   has to stall or roll back more than the lag needs.
// - If a guest goes away mid-match, the host takes their slot over (takeOver): it makes their
//   inputs itself from then on, and the others never know the difference.
// Effects: a rollback re-runs frames, so the same hit happens again. `tick` returns each event
// once (EventDedupe), so a sound or effect doesn't play twice.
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

// Things that happen once: a rollback can move one by a few frames, and it must not show twice.
const ONCE = new Set(['ko', 'gameover', 'go', 'squeeze']);
const onceKey = (e) => `${e.type}|${e.id ?? ''}|${e.stocks ?? ''}`;
/** A once-only event seen again this many frames either side is the same one, moved by a rollback. */
const ONCE_WINDOW = 30;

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
    this.once = new Map(); // onceKey → the frame it was shown on
    this.newest = -Infinity;
  }

  fresh(frame, events) {
    let shown = this.seen.get(frame);
    if (!shown) this.seen.set(frame, (shown = new Map()));
    const counts = new Map();
    const out = [];
    for (const e of events) {
      if (ONCE.has(e.type)) {
        const k = onceKey(e);
        if (!(Math.abs(frame - this.once.get(k)) <= ONCE_WINDOW)) {
          this.once.set(k, frame);
          out.push(e);
        }
        continue;
      }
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
 * One side of an online match.
 *   game    a fresh Game built from the same options on every side.
 *   local   the fighter slot this person plays.
 *   slots   the fighter slots people play, over the network (default: every fighter that isn't a
 *           CPU). CPU fighters are part of the simulation, so they need no messages. The first is
 *           the host's.
 *   net     overrides NETPLAY's numbers.
 * Every step call `receive(msg, from)` for each message that arrived (`from`: the sender's slot),
 * then `tick(input)` with this person's InputFrame, then send what `flush()` returns:
 * [{ to: slot, msg }]. A guest only ever hears from and sends to the host.
 */
export class NetPeer {
  constructor({ game, local = 0, slots = null, net = {}, log = false }) {
    const people = slots ?? game.fighters.filter((f) => f.kind !== 'cpu').map((f) => f.slot);
    if (people.length < 2 || people.length > 4) throw new RangeError('online play is for two to four people');
    if (people.some((s) => !game.fighters[s] || game.cpus.has(game.fighters[s]))) throw new RangeError('a person can only play a fighter without a CPU');
    if (!people.includes(local)) throw new RangeError(`slot ${local} is not one of the players`);
    this.game = game;
    this.slots = [...people].sort((a, b) => a - b);
    this.local = local;
    this.hostSlot = this.slots[0];
    this.host = local === this.hostSlot;
    this.cfg = { ...NETPLAY, ...(people.length > 2 ? NETPLAY.group : null), ...net };
    const start = game.frame;
    const delay = this.cfg.inputDelay;
    // Per fighter slot: inputs by frame, as numbers (encodeInput). The first `delay` frames are
    // nothing, on every side.
    this.inputs = game.fighters.map(() => new Map());
    for (const s of this.slots) for (let f = start + 1; f <= start + delay; f++) this.inputs[s].set(f, 0);
    this.confirmed = game.fighters.map(() => start + delay); // that slot's input is known up to here
    this.predicted = game.fighters.map(() => new Map()); // frame → the guess it was simulated with
    this.takenOver = new Map(); // host: slot → (game) → InputFrame, for someone who has gone
    // Who this side talks to (a guest: only the host), and what each of them has.
    this.links = new Map();
    for (const s of this.host ? this.slots.filter((o) => o !== local) : [this.hostSlot]) {
      this.links.set(s, {
        ack: game.fighters.map(() => start + delay), // they have every input of each slot up to here
        frame: start, // their newest frame, as last heard
        adv: 0, // how far they said they were ahead of us
        advDiff: 0, // smoothed (our lead) − (their lead): over syncSlack, we skip a step
        sums: new Map(), // frame → their checksum
      });
    }
    this.snaps = new Map([[start, game.snapshot()]]); // frame → state after that frame
    this.rollbackFrom = Infinity; // earliest frame simulated with a wrong guess
    this.checked = start; // frames up to here have been checksummed (or skipped)
    this.sums = new Map(); // frame → our checksum
    this.ticks = 0;
    this.lastWait = -Infinity;
    this.syncWait = 0; // guest: steps until it asks for a resync again (0: not waiting)
    this.stopAt = Infinity; // never step past this frame (the harness ends matches with it)
    this.outbox = [];
    this.batch = []; // fresh events since the last tick returned
    this.dedupe = new EventDedupe(this.cfg.keepFrames);
    this.log = log ? [] : null; // [frame, input of slots[0], input of slots[1], …] of every settled frame
    this.stats = { steps: 0, rollbacks: 0, rolledFrames: 0, maxRollback: 0, depths: [], stalls: 0, waits: 0, checks: 0, desyncs: 0, resyncs: 0 };
  }

  /** The newest frame of this side's own input. */
  get lastLocal() {
    return this.confirmed[this.local];
  }

  /** Every player's input is known for every frame up to here. */
  get known() {
    let f = Infinity;
    for (const s of this.slots) if (s !== this.local) f = Math.min(f, this.confirmed[s]);
    return f;
  }

  /** Newest frame whose inputs are all known and that has been simulated with them. */
  get settled() {
    return Math.min(this.known, this.game.frame);
  }

  /** Messages to send, oldest first, as { to: slot, msg } (clears them). */
  flush() {
    const out = this.outbox;
    this.outbox = [];
    return out;
  }

  send(to, msg) {
    this.outbox.push({ to, msg });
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
      this.learn(this.local, this.lastLocal + 1, encodeInput(localInput));
    }
    // The host speaks for anyone who has gone, as far ahead as it has its own input.
    for (const [slot, source] of this.takenOver) {
      while (this.confirmed[slot] < this.lastLocal) this.learn(slot, this.confirmed[slot] + 1, encodeInput(source(g)));
    }
    let rolledBack = 0;
    if (this.rollbackFrom <= g.frame) rolledBack = this.rollback();
    this.rollbackFrom = Infinity;
    let stepped = false;
    if (g.frame >= this.stopAt) {
      // done
    } else if (g.frame + 1 - this.known > this.cfg.maxRollback) this.stats.stalls++;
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

  /** Slot `s`'s input for frame `f` is `v`. Ignored if already known. */
  learn(s, f, v) {
    const map = this.inputs[s];
    if (f <= this.confirmed[s] || map.has(f)) return;
    map.set(f, v);
    const guess = this.predicted[s].get(f);
    if (guess !== undefined) {
      if (guess !== v) this.rollbackFrom = Math.min(this.rollbackFrom, f);
      else this.predicted[s].delete(f);
    }
    while (map.has(this.confirmed[s] + 1)) this.confirmed[s]++;
  }

  /** Step frame `f` (the next one) with the inputs known or guessed for it, and keep its snapshot. */
  simulate(f) {
    const g = this.game;
    const frames = [];
    for (const s of this.slots) {
      let v = this.inputs[s].get(f);
      if (v === undefined) {
        v = predictInput(this.inputs[s].get(this.confirmed[s]) ?? 0);
        this.predicted[s].set(f, v);
      } else this.predicted[s].delete(f);
      frames[s] = decodeInput(v);
    }
    g.step(frames); // CPU fighters have no entry, so the Game asks their brains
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

  /** Frame advantage: this side is further ahead of someone than they are of us. */
  shouldWait() {
    // Each side's view of the other is late by the (jittery) lag, so the difference is smoothed.
    // The host takes the worst of its guests, so everyone ends up at the slowest one's pace.
    let lead = -Infinity;
    for (const link of this.links.values()) {
      const diff = this.game.frame - link.frame - link.adv;
      link.advDiff += (diff - link.advDiff) * this.cfg.syncSmoothing;
      lead = Math.max(lead, link.advDiff);
    }
    if (lead <= this.cfg.syncSlack || this.ticks - this.lastWait < this.cfg.syncEvery) return false;
    this.lastWait = this.ticks;
    return true;
  }

  /** Checksum every `checksumEvery`th settled frame, and log settled inputs. */
  check() {
    const upto = this.settled;
    while (this.checked < upto) {
      const f = ++this.checked;
      if (this.log) this.log.push([f, ...this.slots.map((s) => this.inputs[s].get(f) ?? 0)]);
      if (f % this.cfg.checksumEvery) continue;
      const snap = this.snaps.get(f);
      if (!snap) continue;
      const sum = checksum(snap);
      this.sums.set(f, sum);
      for (const to of this.links.keys()) this.send(to, { t: 'sum', f, sum });
      this.stats.checks++;
      for (const from of this.links.keys()) this.compare(from, f);
    }
  }

  compare(from, f) {
    const ours = this.sums.get(f);
    const theirs = this.links.get(from).sums.get(f);
    if (ours === undefined || theirs === undefined || ours === theirs) return;
    this.stats.desyncs++;
    if (!this.host && !this.syncWait) this.askResync();
  }

  askResync() {
    this.send(this.hostSlot, { t: 'resync' });
    this.syncWait = this.cfg.resyncRetry;
  }

  /** To each side, every input of the slots it hears from us that it hasn't acknowledged. */
  sendInputs() {
    const frame = this.game.frame;
    for (const [to, link] of this.links) {
      const blocks = [];
      for (const s of this.host ? this.slots : [this.local]) {
        if (s === to) continue;
        const start = link.ack[s] + 1;
        if (start > this.confirmed[s]) continue;
        const inputs = [];
        for (let f = start; f <= this.confirmed[s]; f++) inputs.push(this.inputs[s].get(f) ?? 0);
        blocks.push({ s, start, inputs });
      }
      this.send(to, { t: 'in', blocks, ack: [...this.confirmed], frame, adv: frame - link.frame });
    }
  }

  prune() {
    const settled = this.settled;
    dropBelow(this.snaps, settled);
    for (const map of this.predicted) dropBelow(map, settled + 1);
    let old = settled;
    for (const link of this.links.values()) for (const s of this.slots) old = Math.min(old, link.ack[s]);
    old -= this.cfg.keepFrames;
    for (const map of this.inputs) dropBelow(map, old);
    dropBelow(this.sums, old);
    for (const link of this.links.values()) dropBelow(link.sums, old);
  }

  /** A message from the side playing slot `from` (a guest may leave it out: it's the host). */
  receive(msg, from = this.host ? null : this.hostSlot) {
    const link = this.links.get(from);
    if (!link || !msg) return;
    if (msg.t === 'in') {
      if (!Array.isArray(msg.blocks) || !Array.isArray(msg.ack)) return;
      for (const b of msg.blocks) {
        // A guest may only speak for itself; the host speaks for everyone but the listener.
        if (!this.slots.includes(b?.s) || b.s === this.local || (this.host && b.s !== from) || !Array.isArray(b.inputs)) continue;
        b.inputs.forEach((v, i) => this.learn(b.s, b.start + i, v));
      }
      for (const s of this.slots) {
        const got = msg.ack[s];
        if (typeof got === 'number') link.ack[s] = Math.max(link.ack[s], Math.min(got, this.confirmed[s]));
      }
      if (msg.frame >= link.frame) {
        link.frame = msg.frame;
        link.adv = msg.adv;
      }
    } else if (msg.t === 'sum') {
      link.sums.set(msg.f, msg.sum);
      this.compare(from, msg.f);
    } else if (msg.t === 'resync') {
      if (!this.host) return;
      const f = this.settled;
      const snap = this.snaps.get(f);
      if (snap) this.send(from, { t: 'sync', f, snap: encodeSnapshot(snap) });
    } else if (msg.t === 'sync') {
      if (!this.host && this.syncWait) this.applySync(msg.f, decodeSnapshot(msg.snap));
    }
  }

  /**
   * Host: the person in `slot` has gone. From now on their inputs are `source(game)`'s (a CPU, or
   * nothing), sent on to everyone else like anyone's, so the match carries on in step.
   */
  takeOver(slot, source = () => null) {
    if (!this.host || slot === this.local || !this.links.has(slot)) return;
    this.links.delete(slot);
    this.takenOver.set(slot, source);
  }

  /** Guest: continue from the host's state at frame `f`, re-running to where we were. */
  applySync(f, snap) {
    const g = this.game;
    const to = Math.max(g.frame, f);
    g.restore(snap);
    for (const map of this.predicted) dropBelow(map, f + 1);
    for (const k of this.snaps.keys()) if (k > f) this.snaps.delete(k);
    this.snaps.set(f, snap);
    // Everything up to f is in that state already, whether or not those inputs reached us.
    for (const s of this.slots) {
      this.confirmed[s] = Math.max(this.confirmed[s], f);
      while (this.inputs[s].has(this.confirmed[s] + 1)) this.confirmed[s]++;
    }
    for (let k = f + 1; k <= to; k++) this.simulate(k);
    this.rollbackFrom = Infinity;
    for (const k of this.sums.keys()) if (k > f) this.sums.delete(k);
    this.checked = f;
    this.syncWait = 0;
    this.stats.resyncs++;
  }
}
