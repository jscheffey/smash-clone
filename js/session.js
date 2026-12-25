// An online room as one page sees it, from "the channel is open" to rematches: hello and version
// check, everyone's picks and the host's rules, the match itself (a NetPeer, netplay.js), results
// and rematch, pings, and noticing that someone has gone. Up to four people, in a star: the host
// (seat 0) talks to every guest (seats 1–3) and guests talk only to the host, who keeps the list of
// who is in and what they have picked. It sends and receives plain messages on two channels: 'ctl'
// (reliable, in order: picks, starts, pings) and 'net' (may lose or reorder: the rollback messages,
// which resend themselves). Time is passed in (ms), so it is pure and runs in Node against the fake
// network (tests/session.test.js). The transport (WebRTC or the server relay) is js/online.js; the
// screens are js/screens.js.
//
// Seats are places in the room; a match's fighter slots are the people in seat order, then the
// CPUs. CPUs are part of the Game, so they need no messages.
import { CHARACTERS, COMBAT, CPU, CPU_LEVELS, GADGETS, HAZARDS, ITEM_KINDS, ITEM_RATES, MATCH, MECHANICS, MUTATORS, NETPLAY, ONLINE, PROJECTILES, ROSTER, cpuParams } from './config.js';
import { CpuController } from './cpu.js';
import { Game } from './game.js';
import { pickMutator } from './mutators.js';
import { NetPeer } from './netplay.js';
import { checksum } from './snapshot.js';
import { STAGES, STAGE_KEYS } from './stage.js';

/**
 * This build's fingerprint: the protocol number and a hash of every tunable the simulation reads.
 * Two pages only play if theirs match (a page left open from an older version would desync).
 */
export const BUILD = checksum({
  protocol: ONLINE.protocol,
  CHARACTERS,
  COMBAT,
  MECHANICS,
  MATCH,
  NETPLAY,
  PROJECTILES,
  GADGETS,
  ITEM_KINDS,
  ITEM_RATES,
  MUTATORS,
  HAZARDS,
  STAGES,
  CPU,
  CPU_LEVELS,
});

/** A match's rules as Game options: MATCH's stocks, countdown, overtime, plus items and a mutator. */
export function matchRules({ items = 'off', mutator = null } = {}) {
  return {
    stocks: MATCH.stocks,
    invincibleFrames: MATCH.respawnInvincibleFrames,
    countdownFrames: MATCH.countdownFrames,
    squeezeStart: MATCH.squeezeStart,
    squeezeFrames: MATCH.squeezeFrames,
    squeezeMin: MATCH.squeezeMin,
    squeezeLaunch: MATCH.squeezeLaunch,
    items: items && items !== 'off' ? { rate: items } : null,
    mutator,
  };
}

/**
 * The Game options for a 'start' message: every page builds its game from exactly these.
 * `spec.players` lists the fighter slots, { seat, character }, people first; a CPU's seat is null.
 */
export function onlineGameOptions(spec) {
  return {
    ...matchRules({ items: spec.items, mutator: spec.mutator }),
    lineup: spec.players.map((p) =>
      p.seat === null ? { kind: 'cpu', character: p.character, level: spec.level } : { kind: 'player', character: p.character },
    ),
    stage: spec.stage,
    cpuSeed: spec.seed,
    itemSeed: spec.seed,
  };
}

const SEATS = ONLINE.maxPlayers;
const ITEM_CHOICES = ['off', 'some', 'lots'];
/** Rules as the host picked them, made safe (a guest never trusts them blindly). */
function cleanRules(r = {}) {
  const cpus = Math.trunc(Number(r.cpus) || 0);
  const level = r.level ?? r.cpuLevel;
  return {
    stage: Object.hasOwn(STAGES, r.stage) || r.stage === 'random' ? r.stage : 'arena',
    items: ITEM_CHOICES.includes(r.items) ? r.items : 'off',
    mutator: Object.hasOwn(MUTATORS, r.mutator) || r.mutator === 'random' ? r.mutator : 'none',
    cpus: Math.min(SEATS - 1, Math.max(0, cpus)),
    level: Object.hasOwn(CPU_LEVELS, level) ? level : 'normal',
    ...paceRule(r.pace),
    ...placeRule(r.place),
  };
}
/** A page with more than one pace (demolition.html) names it here; its makeGame knows what it means. */
const paceRule = (pace) => (typeof pace === 'string' && /^[a-z]{1,16}$/.test(pace) ? { pace } : {});
/** And one with more than one stage of its own (demolition/venues.js) names which. */
const placeRule = (place) => (typeof place === 'string' && /^[a-z]{1,16}$/.test(place) ? { place } : {});
/** What somebody typed as their name: one short line, or nothing. */
export const cleanName = (name) => (typeof name === 'string' ? name.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, ONLINE.nameLength).trim() : '');
const isSeat = (n) => Number.isInteger(n) && n >= 0 && n < SEATS;

/**
 * One page's side. `role` is 'host' (made the room, seat 0) or 'guest' (opened the link).
 * The host calls `open(now)` once it is in the room and `join(seat, now)` when the channel to a
 * guest opens; a guest calls `begin(now)` when its channel to the host opens. Both call
 * `receive(from, ch, msg, now)` for every message, `gone(seat)` when a channel closes,
 * `update(now)` a few times a second, and `step(input)` every real step while a match is on.
 * Send what `drain()` returns ({ to: seat, ch, msg }). `takeNotes()` says what the page should
 * react to.
 *
 * A page with its own stage (demolition.html) passes `makeGame(spec)` to build the match its way,
 * `roster` for the characters it can show, and its own `build` so it only meets its own kind.
 */
export class OnlineSession {
  constructor({ role, character, name = '', rules = {}, build = BUILD, net = {}, roster = ROSTER, makeGame = (spec) => new Game(onlineGameOptions(spec)) }) {
    if (role !== 'host' && role !== 'guest') throw new RangeError(`role must be host or guest, got ${role}`);
    this.role = role;
    this.host = role === 'host';
    this.seat = this.host ? 0 : 1; // the room server names a guest's (setSeat)
    this.capacity = SEATS; // people the room takes: 2 on an old room server
    this.build = build;
    this.net = net; // NETPLAY overrides for the NetPeer
    this.roster = roster;
    this.makeGame = makeGame;
    // 'hello' (waiting to be in the room) → 'pick' → 'match' → 'results' → 'match' (rematch) or
    // 'pick'. Ends in 'lost' (gone quiet or left) or 'mismatch' (different versions).
    this.state = 'hello';
    this.reason = null; // why it ended: 'quiet', 'left', 'removed' (by the host), 'closed', 'version'
    this.me = { character: this.clean(character) ?? roster[0], name: cleanName(name), ready: false, again: false };
    this.rules = cleanRules(rules); // the host's; a guest's copy follows the host's messages
    // Host: everyone who has said hello, by seat: { character, ready, in (wants the next match),
    // away (a match started without them: nobody waits for them until they press something), name
    // (as typed, or ''), wins (matches won in this room) }.
    this.members = new Map();
    this.cpuPicks = Array.from({ length: SEATS - 1 }, (_, i) => roster[(i + 1) % roster.length]); // host's CPUs
    // Guest: the host's latest list.
    this.others = []; // [{ seat, character, ready, in }] including this seat
    this.lobbyCpus = [];
    this.playing = false; // guest: a match is on that this page isn't in
    this.dropped = false; // guest: ... because this page was left out of it
    this.loading = false; // this page is busy getting a stage ready (a link's own `loading`: that page is)
    this.names = {}; // seat → the last name given there, for whoever has just left
    this.links = new Map(); // seat → { heard, pinged, rtt, loading } for each open channel
    this.n = 0; // match number: 'net' messages carry it, so a late one from the last match is dropped
    this.spec = null; // the current match's 'start' message
    this.game = null;
    this.peer = null;
    this.stalled = { frame: -1, steps: 0 }; // host: how long one guest has held the match up
    this.outbox = [];
    this.notes = [];
  }

  /** A character key this page can play, or null. */
  clean(c) {
    return this.roster.includes(c) && CHARACTERS[c] ? c : null;
  }

  // ---- Who is here ----------------------------------------------------------------

  /** Everyone in the room, by seat: [{ seat, character, ready, in, me }]. */
  get people() {
    const list = this.host
      ? [...this.members].map(([seat, m]) => ({ seat, character: m.character, name: m.name ?? '', wins: m.wins ?? 0, ready: m.ready, in: m.in, away: !!m.away }))
      : this.others.slice();
    const own = { seat: this.seat, character: this.me.character, name: this.me.name, ready: this.me.ready, in: this.wantsNext };
    const i = list.findIndex((p) => p.seat === this.seat);
    if (i < 0) list.push({ wins: 0, ...own, me: true });
    else list[i] = { wins: list[i].wins, ...own, me: true };
    return list.sort((a, b) => a.seat - b.seat).map((p) => ({ me: false, ...p }));
  }

  /** What the person in `seat` calls themselves, or '' (also just after they have left). */
  nameOf(seat) {
    return (seat === this.seat ? this.me.name : this.names[seat]) ?? '';
  }

  /** Does this person want the next match: confirmed on the pick, or asked on the results? */
  get wantsNext() {
    return this.state === 'pick' || this.state === 'hello' ? this.me.ready : this.me.again;
  }

  /** The next match's fighter slots: the people, then the CPUs (seat null). */
  lineup() {
    const people = this.people;
    const cpus = this.host ? this.cpuPicks.slice(0, Math.min(this.rules.cpus, SEATS - people.length)) : this.lobbyCpus;
    return [...people, ...cpus.map((character) => ({ seat: null, character, ready: true, in: true, me: false }))].slice(0, SEATS);
  }

  /** This page's fighter slot in the current match (or in the next, by the lineup). */
  get local() {
    const list = this.state === 'match' || this.state === 'results' ? this.spec.players : this.lineup();
    return Math.max(0, list.findIndex((p) => p.seat === this.seat));
  }

  /** Host: can a match start now? (Someone else wants it, and so does everyone who isn't away.) */
  get canStart() {
    if (!this.host || this.over || this.state === 'hello') return false;
    const others = [...this.members].filter(([seat]) => seat !== this.seat);
    return others.some(([, m]) => m.in) && others.every(([, m]) => m.in || m.away);
  }

  /** Host: could a match start if whoever hasn't answered sat it out? */
  get canSkip() {
    if (!this.host || this.over || (this.state !== 'pick' && this.state !== 'results') || this.canStart) return false;
    return [...this.members].some(([seat, m]) => seat !== this.seat && m.in);
  }

  /** Guest: how the match is being held up: null, 'others' (a moment ago) or 'host' (for a while). */
  get heldUp() {
    if (this.host || this.state !== 'match' || this.game.phase === 'over') return null;
    if (this.stalled.steps < ONLINE.heldAfter) return null;
    return this.stalled.steps < ONLINE.heldAfter + ONLINE.dropAfter ? 'others' : 'host';
  }

  /** Smoothed round trip in ms: to the host, or (for the host) the slowest guest's. */
  get rtt() {
    let worst = null;
    for (const link of this.links.values()) if (link.rtt !== null) worst = Math.max(worst ?? 0, link.rtt);
    return worst;
  }

  get over() {
    return this.state === 'lost' || this.state === 'mismatch';
  }

  /** For the readout: rollbacks, stalls, desyncs. */
  get stats() {
    return this.peer ? this.peer.stats : null;
  }

  // ---- Messages -------------------------------------------------------------------

  send(to, ch, msg) {
    this.outbox.push({ to, ch, msg });
  }

  /** To the host, or (from the host) to everyone in the room. */
  broadcast(msg) {
    if (!this.host) return this.send(0, 'ctl', msg);
    for (const seat of this.members.keys()) if (seat !== this.seat) this.send(seat, 'ctl', msg);
  }

  /** Messages to send, oldest first (clears them). */
  drain() {
    const out = this.outbox;
    this.outbox = [];
    return out;
  }

  /**
   * What changed since last asked, as { type }: 'lobby' (who's here, picks, rules), 'start', 'back'
   * (to the pick), 'gone' ({ slot }: a CPU took over someone's fighter), 'dropped' (this page was
   * left out of the match), 'alone' (everyone else left the match), 'kick' ({ seat }: close that
   * channel), 'refused' (someone with another version), 'lost', 'mismatch'. Clears them.
   */
  takeNotes() {
    const out = this.notes;
    this.notes = [];
    return out;
  }

  note(type, more = {}) {
    this.notes.push({ type, ...more });
  }

  /** Host: tell everyone who is here and what they've picked. */
  tellLobby() {
    if (!this.host || this.over) return;
    const cpus = this.lineup().filter((p) => p.seat === null).map((p) => p.character);
    const people = this.people.map(({ me, ...p }) => p);
    this.broadcast({ t: 'lobby', people, cpus, rules: this.rules, playing: this.state === 'match' });
    this.note('lobby');
  }

  // ---- Coming and going -------------------------------------------------------------

  /** Host: the room is made and this page is in it. */
  open() {
    if (!this.host || this.state !== 'hello') return;
    this.state = 'pick';
    this.members.set(this.seat, { character: this.me.character, name: this.me.name, wins: 0, ready: this.me.ready, in: this.me.ready });
    this.note('lobby');
  }

  /** The room server's word on this page's seat and how many the room takes. */
  setSeat(seat, capacity = SEATS) {
    if (!this.host && isSeat(seat) && seat > 0) this.seat = seat;
    this.capacity = capacity;
  }

  /** Host: the channel to the guest in `seat` is open. */
  join(seat, now) {
    if (!this.host || this.over || !isSeat(seat) || seat === this.seat) return;
    if (this.links.has(seat)) return;
    this.links.set(seat, { heard: now, pinged: -Infinity, rtt: null });
    this.send(seat, 'ctl', { t: 'hello', build: this.build, role: this.role, seat, capacity: this.capacity });
    if (this.loading) this.send(seat, 'ctl', { t: 'loading', on: true });
  }

  /** Guest: the channel to the host is open: say hello (with this build) and this side's pick. */
  begin(now) {
    if (this.host || this.links.has(0)) return;
    this.links.set(0, { heard: now, pinged: -Infinity, rtt: null });
    this.send(0, 'ctl', { t: 'hello', build: this.build, role: this.role });
    this.sendPick();
  }

  /**
   * The channel to `seat` is gone ('left' or 'quiet'). A guest has then lost the host. The host
   * carries on without them: a CPU takes their fighter if a match is on.
   */
  gone(seat, reason = 'left') {
    if (this.over) return;
    if (!this.host) {
      if (seat === 0) this.end(reason);
      return;
    }
    if (!this.links.delete(seat)) return;
    const member = this.members.delete(seat);
    if (!member) return;
    // A two-person room server can't seat anyone else: the room is over.
    if (this.capacity <= 2) return this.end(reason);
    if (this.state === 'match') this.leaveOut(seat);
    this.tellLobby();
    this.maybeRematch();
  }

  /** This person leaves: tell the others (best effort) and stop. */
  leave() {
    if (this.over) return;
    this.broadcast({ t: 'bye' });
    this.end('left', 'lost');
  }

  end(reason, state = 'lost') {
    if (this.over) return;
    this.state = state;
    this.reason = reason;
    this.note(state);
  }

  /** The transport closed under us (server gone, data channel and relay both down). */
  closed() {
    this.end('closed');
  }

  // ---- The pick ---------------------------------------------------------------------

  sendPick() {
    if (this.host) {
      const mine = this.members.get(this.seat);
      if (mine) Object.assign(mine, { character: this.me.character, name: this.me.name, ready: this.me.ready, in: this.wantsNext });
      this.tellLobby();
    } else if (this.links.has(0)) this.send(0, 'ctl', { t: 'pick', character: this.me.character, name: this.me.name, ready: this.me.ready });
  }

  /** This person types what to be called ('' for nothing). */
  setName(name) {
    if (this.over || this.state === 'match') return;
    this.me.name = cleanName(name);
    if (this.state !== 'hello') this.sendPick();
  }

  /**
   * This page is about to load a stage (or is done): it may not answer for a while, and neither side
   * should take that for a lost connection.
   */
  setLoading(loading, now) {
    this.loading = loading;
    for (const link of this.links.values()) link.heard = now;
    this.broadcast({ t: 'loading', on: loading });
  }

  /** This person hovers or confirms a character (ready: confirmed). */
  setPick(character, ready) {
    if (this.over || this.state === 'match') return;
    const c = this.clean(character);
    if (!c) return;
    if (c === this.me.character && !!ready === this.me.ready) return;
    this.me.character = c;
    this.me.ready = !!ready;
    this.sendPick();
  }

  /** The host changes the stage, items, mutator, how many CPUs or their level. */
  setRules(rules) {
    if (!this.host || this.over) return;
    const { place } = this.rules;
    this.rules = cleanRules({ ...this.rules, ...rules });
    // Somewhere else: everyone gets it loaded, and says again that they are ready.
    if (this.rules.place !== place) {
      this.me.ready = false;
      for (const m of this.members.values()) Object.assign(m, { ready: false, in: false });
    }
    this.tellLobby();
  }

  /** Host: CPU number `i` (0–2) plays `character`. */
  setCpu(i, character) {
    const c = this.clean(character);
    if (!this.host || this.over || !c || !(i >= 0 && i < this.cpuPicks.length)) return;
    this.cpuPicks[i] = c;
    this.tellLobby();
  }

  /** Host: start the next match with whoever is ready; the others are in the one after, if they answer. */
  startWithout() {
    if (!this.canSkip) return false;
    if (this.state === 'pick') this.me.ready = true;
    else this.me.again = true;
    this.startNext();
    return true;
  }

  /** Host: put the person in `seat` out of the room. */
  remove(seat) {
    if (!this.host || this.over || seat === this.seat || !this.members.has(seat)) return;
    this.send(seat, 'ctl', { t: 'removed' });
    this.note('kick', { seat });
    this.gone(seat, 'left');
  }

  /** Host: START, from the pick. */
  start() {
    if (this.state !== 'pick' || !this.me.ready || !this.canStart) return false;
    this.startNext();
    return true;
  }

  // ---- Results ----------------------------------------------------------------------

  /** The match on screen has finished and the winner is showing. */
  showResults() {
    if (this.state !== 'match') return;
    this.state = 'results';
    if (this.host) {
      const seat = this.spec.players[this.game.fighters.findIndex((f) => f.id === this.game.winner)]?.seat;
      const winner = this.members.get(seat ?? -1);
      if (winner) winner.wins = (winner.wins ?? 0) + 1;
      this.tellLobby();
    }
    this.maybeRematch();
  }

  /** On the results screen: play again (starts when the host and everyone else have asked). */
  again() {
    if (this.state !== 'results' && this.state !== 'match') return;
    this.me.again = true;
    if (this.host) {
      this.sendPick();
      this.maybeRematch();
    } else this.send(0, 'ctl', { t: 'again' });
  }

  maybeRematch() {
    if (this.state === 'results' && this.me.again && this.canStart) this.startNext();
  }

  /** Back to the character pick. The host takes everyone; a guest goes alone. */
  back() {
    if (this.over || this.state === 'hello') return;
    this.broadcast({ t: 'back' });
    this.toPick();
    if (this.host) this.tellLobby();
  }

  toPick() {
    this.state = 'pick';
    this.me.ready = false;
    this.me.again = false;
    this.game = null;
    this.peer = null;
    if (this.host) for (const m of this.members.values()) Object.assign(m, { ready: false, in: false });
    this.note('back');
  }

  // ---- The match --------------------------------------------------------------------

  /** The next match's slots: the host and everyone who asked for it, then CPUs in what is left. */
  nextPlayers() {
    const people = this.people.filter((p) => p.me || p.in);
    const cpus = this.cpuPicks.slice(0, Math.min(this.rules.cpus, SEATS - people.length)).map((character) => ({ seat: null, character }));
    return [...people, ...cpus].map(({ seat, character }) => ({ seat, character }));
  }

  startNext() {
    const n = this.n + 1;
    const stage = this.rules.stage === 'random' ? STAGE_KEYS[n % STAGE_KEYS.length] : this.rules.stage;
    const spec = {
      t: 'start',
      n,
      seed: n,
      players: this.nextPlayers(),
      stage,
      items: this.rules.items,
      mutator: pickMutator(this.rules.mutator, n),
      level: this.rules.level,
      ...paceRule(this.rules.pace),
      ...placeRule(this.rules.place),
    };
    for (const [seat, m] of this.members) {
      m.away = seat !== this.seat && !m.in;
      m.in = false;
    }
    this.broadcast(spec);
    this.startMatch(spec);
    this.tellLobby();
  }

  startMatch(spec) {
    this.n = spec.n;
    this.spec = spec;
    this.game = this.makeGame(spec);
    const slot = spec.players.findIndex((p) => p.seat === this.seat);
    this.peer = new NetPeer({ game: this.game, local: slot, net: this.net });
    this.state = 'match';
    this.playing = this.dropped = false;
    this.me.again = false;
    this.stalled = { frame: -1, steps: 0 };
    this.note('start');
  }

  /** The fighter slot of the person in `seat` in this match, or -1. */
  slotOf(seat) {
    return this.spec ? this.spec.players.findIndex((p) => p.seat === seat) : -1;
  }

  /** Host: carry the match on without the person in `seat`: a CPU plays their fighter. */
  leaveOut(seat) {
    const slot = this.slotOf(seat);
    if (!this.peer || slot < 0 || !this.peer.links.has(slot)) return;
    const brain = new CpuController({ params: cpuParams(this.spec.level), seed: this.spec.seed * 31 + slot });
    this.peer.takeOver(slot, (g) => {
      const me = g.fighters[slot];
      const target = !me.out && g.phase === 'play' ? brain.pickTarget(me, g.fighters) : null;
      return target ? brain.think(me, target, g.stage, g) : null;
    });
    this.stalled = { frame: -1, steps: 0 };
    // With nobody else left playing, there is no online match to carry on.
    if (!this.peer.links.size && this.game.phase !== 'over') {
      this.broadcast({ t: 'back' });
      this.toPick();
      this.note('alone');
      return;
    }
    this.broadcast({ t: 'gone', slot });
    this.note('gone', { slot });
  }

  /**
   * Host: someone whose inputs have held everyone up for `ONLINE.dropAfter` of this page's steps
   * (a frozen tab, a dead connection) is left out of the match. They stay in the room.
   */
  watchStall() {
    const peer = this.peer;
    if (this.game.phase === 'over' || !peer.links.size) return;
    let slot = null;
    for (const s of peer.links.keys()) if (slot === null || peer.confirmed[s] < peer.confirmed[slot]) slot = s;
    const frame = peer.confirmed[slot];
    if (frame !== this.stalled.frame) this.stalled = { frame, steps: 0 };
    else if (++this.stalled.steps >= ONLINE.dropAfter) {
      const seat = this.spec.players[slot].seat;
      this.send(seat, 'ctl', { t: 'dropped' });
      const m = this.members.get(seat);
      if (m) Object.assign(m, { ready: false, in: false, away: true });
      this.leaveOut(seat);
      this.tellLobby();
    }
  }

  /** Guest: count the steps since the host's inputs last moved on (heldUp). */
  watchHost() {
    const frame = this.peer.confirmed[0];
    if (frame !== this.stalled.frame) this.stalled = { frame, steps: 0 };
    else this.stalled.steps++;
  }

  /** One real step of the match: this person's InputFrame in, { stepped, rolledBack, events } out. */
  step(input) {
    if ((this.state !== 'match' && this.state !== 'results') || !this.peer) return { stepped: false, rolledBack: 0, events: [] };
    const out = this.peer.tick(input);
    for (const { to, msg } of this.peer.flush()) {
      const seat = this.spec.players[to].seat;
      if (this.links.has(seat)) this.send(seat, 'net', { t: 'net', m: this.n, d: msg });
    }
    if (this.host && this.state === 'match') this.watchStall();
    else if (!this.host) this.watchHost();
    return out;
  }

  /** Pings, and noticing silence. Call a few times a second, also between matches. */
  update(now) {
    if (this.over) return;
    for (const [seat, link] of this.links) {
      if (now - link.heard > (this.loading || link.loading ? ONLINE.loadingFor : ONLINE.lostAfter)) {
        this.note('kick', { seat });
        this.gone(seat, 'quiet');
      } else if (now - link.pinged >= ONLINE.pingEvery) {
        link.pinged = now;
        this.send(seat, 'ctl', { t: 'ping', at: now });
      }
    }
  }

  /** A message from the page in seat `from`. */
  receive(from, ch, msg, now) {
    if (this.over || !msg || typeof msg !== 'object') return;
    // The two ends of a channel don't open at the same moment, so their hello can beat our own
    // 'open'. It is proof enough that the channel is up.
    if (msg.t === 'hello' && !this.links.has(from)) {
      if (this.host) this.join(from, now);
      else if (from === 0) this.begin(now);
    }
    const link = this.links.get(from);
    if (!link) return;
    link.heard = now;
    switch (msg.t) {
      case 'net': {
        const slot = this.slotOf(from);
        if (msg.m === this.n && this.peer && msg.d && slot >= 0) this.peer.receive(msg.d, slot);
        return;
      }
      case 'ping':
        this.send(from, 'ctl', { t: 'pong', at: msg.at });
        return;
      case 'pong':
        if (typeof msg.at === 'number' && now >= msg.at) {
          const sample = now - msg.at;
          link.rtt = link.rtt === null ? sample : link.rtt * 0.75 + sample * 0.25;
        }
        return;
      case 'loading':
        link.loading = !!msg.on;
        return;
      default:
    }
    if (this.host) this.fromGuest(from, msg);
    else this.fromHost(msg);
  }

  fromGuest(seat, msg) {
    if (msg.t === 'hello') {
      if (msg.build !== this.build) return this.note('refused'); // their page says why, and leaves
      if (msg.role !== 'guest') return this.end('closed'); // two hosts: something is badly wrong
      if (!this.members.has(seat)) this.members.set(seat, { character: this.roster[0], name: '', wins: 0, ready: false, in: false });
      this.names[seat] = '';
      this.tellLobby();
      return;
    }
    const m = this.members.get(seat);
    if (!m) return;
    switch (msg.t) {
      case 'pick': {
        const c = this.clean(msg.character);
        if (c) m.character = c;
        m.name = this.names[seat] = cleanName(msg.name);
        m.ready = !!msg.ready && !!c;
        m.in = m.ready;
        m.away = false;
        this.tellLobby();
        this.maybeRematch();
        return;
      }
      case 'again':
        m.in = true;
        m.away = false;
        this.tellLobby();
        this.maybeRematch();
        return;
      case 'back':
        Object.assign(m, { ready: false, in: false });
        this.tellLobby();
        return;
      case 'bye':
        this.note('kick', { seat });
        this.gone(seat, 'left');
        return;
      default:
    }
  }

  fromHost(msg) {
    switch (msg.t) {
      case 'hello':
        if (msg.build !== this.build) return this.end('version', 'mismatch');
        if (msg.role !== 'host') return this.end('closed');
        if (isSeat(msg.seat) && msg.seat > 0) this.seat = msg.seat;
        if (msg.capacity === 2 || msg.capacity === SEATS) this.capacity = msg.capacity;
        if (this.state === 'hello') {
          this.state = 'pick';
          this.note('lobby');
        }
        return;
      case 'lobby': {
        const people = Array.isArray(msg.people) ? msg.people : [];
        this.others = people
          .filter((p) => p && isSeat(p.seat))
          .map((p) => ({ seat: p.seat, character: this.clean(p.character) ?? this.roster[0], name: cleanName(p.name), wins: Math.max(0, Math.trunc(Number(p.wins)) || 0), ready: !!p.ready, in: !!p.in, away: !!p.away }));
        for (const p of this.others) this.names[p.seat] = p.name;
        this.lobbyCpus = (Array.isArray(msg.cpus) ? msg.cpus : []).map((c) => this.clean(c)).filter(Boolean).slice(0, SEATS - 2);
        const { place } = this.rules;
        this.rules = cleanRules(msg.rules ?? {});
        if (this.rules.place !== place && this.me.ready) {
          // Their word on this side may have crossed with ours: not ready, whatever was said.
          this.me.ready = false;
          this.sendPick();
        }
        this.playing = !!msg.playing && this.state === 'pick';
        this.dropped &&= this.playing;
        this.note('lobby');
        return;
      }
      case 'start': {
        const list = Array.isArray(msg.players) ? msg.players : [];
        if (!(msg.n > this.n) || list.length < 2 || list.length > SEATS) return;
        const players = list.map((p) => ({ seat: p?.seat ?? null, character: this.clean(p?.character) }));
        const seats = players.filter((p) => p.seat !== null).map((p) => p.seat);
        // People first, the host in slot 0, no seat twice.
        if (!players.every((p) => p.character) || seats.length < 2 || seats[0] !== 0 || new Set(seats).size !== seats.length) return;
        if (!seats.every(isSeat) || players.slice(0, seats.length).some((p) => p.seat === null)) return;
        const mine = players.find((p) => p.seat === this.seat);
        if (!mine) {
          if (this.state !== 'pick') this.toPick(); // (still on the last one's results)
          this.me.ready = false;
          this.playing = true; // it started without us: we're in the next one
          this.note('lobby');
          return;
        }
        this.me.character = mine.character;
        this.startMatch({
          t: 'start',
          n: msg.n,
          seed: Number(msg.seed) || 1,
          players,
          stage: Object.hasOwn(STAGES, msg.stage) ? msg.stage : 'arena',
          items: ITEM_CHOICES.includes(msg.items) ? msg.items : 'off',
          mutator: Object.hasOwn(MUTATORS, msg.mutator) ? msg.mutator : null,
          level: Object.hasOwn(CPU_LEVELS, msg.level) ? msg.level : 'normal',
          ...paceRule(msg.pace),
          ...placeRule(msg.place),
        });
        return;
      }
      case 'back':
        if (this.state !== 'pick') this.toPick();
        return;
      case 'gone':
        if (this.state === 'match' && Number.isInteger(msg.slot)) this.note('gone', { slot: msg.slot });
        return;
      case 'dropped':
        if (this.state !== 'match' && this.state !== 'results') return;
        this.toPick();
        this.playing = this.dropped = true;
        this.note('dropped');
        return;
      case 'removed':
        this.end('removed');
        return;
      case 'bye':
        this.end('left');
        return;
      default:
    }
  }
}
