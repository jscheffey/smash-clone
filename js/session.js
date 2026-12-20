// An online 1v1 between two pages, from "both connected" to rematches: hello and version check,
// both character picks and the host's rules, the match itself (a NetPeer, netplay.js), the
// results and rematch, pings, and noticing that the other side has gone. It sends and receives
// plain messages on two channels: 'ctl' (reliable, in order: picks, starts, pings) and 'net'
// (may lose or reorder: the rollback messages, which resend themselves). Time is passed in (ms),
// so it is pure and runs in Node against the fake network (tests/session.test.js).
// The transport (WebRTC or the server relay) is js/online.js; the screens are js/screens.js.
import { CHARACTERS, COMBAT, HAZARDS, ITEM_KINDS, ITEM_RATES, MATCH, MECHANICS, MUTATORS, NETPLAY, ONLINE, PROJECTILES, ROSTER } from './config.js';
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
  ITEM_KINDS,
  ITEM_RATES,
  MUTATORS,
  HAZARDS,
  STAGES,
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

/** The Game options for a 'start' message: both pages build their game from exactly these. */
export function onlineGameOptions(spec) {
  return {
    ...matchRules({ items: spec.items, mutator: spec.mutator }),
    players: 2,
    characters: spec.characters,
    stage: spec.stage,
    cpuSeed: spec.seed,
    itemSeed: spec.seed,
  };
}

const ITEM_CHOICES = ['off', 'some', 'lots'];
/** Rules as the host picked them, made safe (a guest never trusts them blindly). */
function cleanRules(r = {}) {
  return {
    stage: STAGES[r.stage] || r.stage === 'random' ? r.stage : 'arena',
    items: ITEM_CHOICES.includes(r.items) ? r.items : 'off',
    mutator: MUTATORS[r.mutator] || r.mutator === 'random' ? r.mutator : 'none',
  };
}
const cleanCharacter = (c) => (CHARACTERS[c] && ROSTER.includes(c) ? c : null);

/**
 * One side. `role` is 'host' (made the room, player 1) or 'guest' (opened the link, player 2).
 * Call `begin(now)` once the channel is open, `receive(ch, msg, now)` for every message,
 * `update(now)` a few times a second, and `step(input)` every real step while `state` is 'match'.
 * Send what `drain()` returns ({ ch, msg }). `notes` collects what the screens should react to.
 */
export class OnlineSession {
  constructor({ role, character = ROSTER[0], rules = {}, build = BUILD, net = {} }) {
    if (role !== 'host' && role !== 'guest') throw new RangeError(`role must be host or guest, got ${role}`);
    this.role = role;
    this.host = role === 'host';
    this.local = this.host ? 0 : 1; // this side's slot
    this.remote = 1 - this.local;
    this.build = build;
    this.net = net; // NETPLAY overrides for the NetPeer
    // 'hello' (waiting for theirs) → 'pick' → 'match' → 'results' → 'match' (rematch) or 'pick'.
    // Ends in 'lost' (gone quiet or left) or 'mismatch' (different versions).
    this.state = 'hello';
    this.reason = null; // why it ended: 'quiet', 'left', 'closed', 'version'
    this.me = { character: cleanCharacter(character) ?? ROSTER[0], ready: false, again: false };
    this.them = { character: null, ready: false, again: false };
    this.rules = cleanRules(rules); // the host's; a guest's copy follows the host's messages
    this.n = 0; // match number: 'net' messages carry it, so a late one from the last match is dropped
    this.spec = null; // the current match's 'start' message
    this.game = null;
    this.peer = null;
    this.rtt = null; // smoothed round trip, ms
    this.heard = 0; // when the other side was last heard from
    this.pinged = -Infinity;
    this.started = false;
    this.outbox = [];
    this.notes = [];
  }

  send(ch, msg) {
    this.outbox.push({ ch, msg });
  }

  /** Messages to send, oldest first (clears them). */
  drain() {
    const out = this.outbox;
    this.outbox = [];
    return out;
  }

  /** What changed since last asked: 'pick', 'rules', 'start', 'again', 'back', 'lost', 'mismatch' (clears them). */
  takeNotes() {
    const out = this.notes;
    this.notes = [];
    return out;
  }

  note(type) {
    this.notes.push(type);
  }

  get over() {
    return this.state === 'lost' || this.state === 'mismatch';
  }

  /** The channel is open: say hello (with this build) and this side's pick. */
  begin(now) {
    if (this.started) return;
    this.started = true;
    this.heard = now;
    this.send('ctl', { t: 'hello', build: this.build, role: this.role });
    this.sendPick();
  }

  sendPick() {
    const msg = { t: 'pick', character: this.me.character, ready: this.me.ready };
    if (this.host) msg.rules = this.rules;
    this.send('ctl', msg);
  }

  /** This person hovers or confirms a character (ready: confirmed). */
  setPick(character, ready) {
    if (this.over || this.state === 'match') return;
    const c = cleanCharacter(character);
    if (!c) return;
    if (c === this.me.character && ready === this.me.ready) return;
    this.me.character = c;
    this.me.ready = !!ready;
    this.sendPick();
    this.maybeStart();
  }

  /** The host changes the stage, items or mutator. */
  setRules(rules) {
    if (!this.host || this.over) return;
    this.rules = cleanRules({ ...this.rules, ...rules });
    this.sendPick();
  }

  /** On the results screen: play again with the same picks (starts when both have asked). */
  again() {
    if (this.state !== 'results' && this.state !== 'match') return;
    this.me.again = true;
    this.send('ctl', { t: 'again' });
    this.maybeStart();
  }

  /** Back to the character pick (both sides go). */
  back() {
    if (this.over) return;
    this.toPick();
    this.send('ctl', { t: 'back' });
  }

  toPick() {
    this.state = 'pick';
    this.me.ready = false;
    this.them.ready = false;
    this.me.again = false;
    this.them.again = false;
    this.game = null;
    this.peer = null;
    this.note('back');
  }

  /** This person leaves: tell the other side (best effort) and stop. */
  leave() {
    if (this.over) return;
    this.send('ctl', { t: 'bye' });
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

  /** The match on screen has finished and the winner is showing. */
  showResults() {
    if (this.state === 'match') this.state = 'results';
  }

  /** Host: start a match once both have confirmed (from the pick) or asked for a rematch. */
  maybeStart() {
    if (!this.host || this.over) return;
    const fromPick = this.state === 'pick' && this.me.ready && this.them.ready && this.them.character;
    const rematch = (this.state === 'results' || this.state === 'match') && this.me.again && this.them.again;
    if (!fromPick && !rematch) return;
    const n = this.n + 1;
    const stage = this.rules.stage === 'random' ? STAGE_KEYS[n % STAGE_KEYS.length] : this.rules.stage;
    const spec = {
      t: 'start',
      n,
      seed: n,
      characters: [this.me.character, this.them.character],
      stage,
      items: this.rules.items,
      mutator: pickMutator(this.rules.mutator, n),
    };
    this.send('ctl', spec);
    this.startMatch(spec);
  }

  startMatch(spec) {
    this.n = spec.n;
    this.spec = spec;
    this.game = new Game(onlineGameOptions(spec));
    this.peer = new NetPeer({ game: this.game, local: this.local, net: this.net });
    this.state = 'match';
    this.me.again = false;
    this.them.again = false;
    this.note('start');
  }

  /** One real step of the match: this person's InputFrame in, { stepped, rolledBack, events } out. */
  step(input) {
    if (this.state !== 'match' && this.state !== 'results') return { stepped: false, rolledBack: 0, events: [] };
    const out = this.peer.tick(input);
    for (const d of this.peer.flush()) this.send('net', { t: 'net', m: this.n, d });
    return out;
  }

  /** Pings, and noticing silence. Call a few times a second, also between matches. */
  update(now) {
    if (!this.started || this.over) return;
    if (now - this.heard > ONLINE.lostAfter) return this.end('quiet');
    if (now - this.pinged >= ONLINE.pingEvery) {
      this.pinged = now;
      this.send('ctl', { t: 'ping', at: now });
    }
  }

  receive(ch, msg, now) {
    if (this.over || !msg || typeof msg !== 'object') return;
    this.heard = now;
    switch (msg.t) {
      case 'net':
        if (msg.m === this.n && this.peer && msg.d) this.peer.receive(msg.d);
        return;
      case 'ping':
        this.send('ctl', { t: 'pong', at: msg.at });
        return;
      case 'pong':
        if (typeof msg.at === 'number' && now >= msg.at) {
          const sample = now - msg.at;
          this.rtt = this.rtt === null ? sample : this.rtt * 0.75 + sample * 0.25;
        }
        return;
      case 'hello':
        if (msg.build !== this.build) return this.end('version', 'mismatch');
        if (msg.role === this.role) return this.end('closed'); // two hosts: something is badly wrong
        if (this.state === 'hello') {
          this.state = 'pick';
          this.note('pick');
        }
        return;
      case 'pick': {
        const c = cleanCharacter(msg.character);
        if (c) this.them.character = c;
        this.them.ready = !!msg.ready && !!c;
        if (!this.host && msg.rules) {
          this.rules = cleanRules(msg.rules);
          this.note('rules');
        }
        this.note('pick');
        this.maybeStart();
        return;
      }
      case 'start': {
        if (this.host) return;
        const characters = Array.isArray(msg.characters) ? msg.characters.map(cleanCharacter) : [];
        if (characters.length !== 2 || !characters.every(Boolean) || !(msg.n > this.n)) return;
        const spec = {
          t: 'start',
          n: msg.n,
          seed: Number(msg.seed) || 1,
          characters,
          stage: STAGES[msg.stage] ? msg.stage : 'arena',
          items: ITEM_CHOICES.includes(msg.items) ? msg.items : 'off',
          mutator: MUTATORS[msg.mutator] ? msg.mutator : null,
        };
        this.me.character = characters[this.local];
        this.them.character = characters[this.remote];
        this.startMatch(spec);
        return;
      }
      case 'again':
        this.them.again = true;
        this.note('again');
        this.maybeStart();
        return;
      case 'back':
        if (this.state !== 'pick') this.toPick();
        return;
      case 'bye':
        this.end('left');
        return;
      default:
    }
  }

  /** For the readout: round trip, rollbacks, how the match is going. */
  get stats() {
    return this.peer ? this.peer.stats : null;
  }
}
