// The online transport: a room on the room server (server/, a Cloudflare Worker), the WebRTC
// handshake through it, then two data channels straight between the host's browser and each
// guest's. 'ctl' is reliable and in order (picks, starts, pings); 'net' is unordered with no
// retransmits (rollback inputs, which netplay.js resends until acknowledged). Guests never connect
// to each other. If a direct connection can't be made in ONLINE.rtcTimeout (some networks block it
// even with TURN), that guest goes through the server's WebSocket instead, with 'net' messages
// batched to save the server's request allowance.
// Browser only (WebSocket, RTCPeerConnection, fetch); js/session.js is the pure side.
//
// A server from before four-player rooms (no `v` in its welcome) still works for two.
import { ONLINE, ROOM_ALPHABET } from './config.js';

/** Free STUN, used when the server can't be asked for its list (TURN needs the server's key). */
const FALLBACK_ICE = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];

const CODE_RE = new RegExp(`^[${ROOM_ALPHABET}]{${ONLINE.roomCodeLength}}$`);
/** A room code from what someone typed or a link's ?room=: upper case, no spaces; null if invalid. */
export function cleanCode(text) {
  const code = String(text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return CODE_RE.test(code) ? code : null;
}

/** The server's base URL with no trailing slash, or '' when online play is off. */
export function serverUrl(params) {
  const s = params.get('server') ?? ONLINE.server;
  return s ? s.replace(/\/+$/, '') : '';
}

/** Ask the server for a new room: { code, key } (key proves this page made it), or throws. */
export async function createRoom(server) {
  const res = await fetch(`${server}/rooms`, { method: 'POST' });
  if (res.status === 429) throw new Error('rate');
  if (!res.ok) throw new Error('server');
  const body = await res.json();
  if (!cleanCode(body.code) || typeof body.key !== 'string') throw new Error('server');
  return body;
}

const directOpen = (p) => p.channels.ctl?.readyState === 'open' && p.channels.net?.readyState === 'open';

/**
 * One page's connections: a guest's to the host, or the host's to every guest. `onMessage(seat, ch,
 * msg)` gets every message from the page in `seat`; `onState(state, detail, seat)` gets 'joined'
 * (in the room; detail = { seat, capacity }), 'connecting' (someone is here), 'open' (messages
 * flow; detail = path), 'path' (the path changed), 'gone' (that seat's page left), 'error' (detail:
 * 'not-found', 'full', 'expired', 'rate', 'server') and 'closed' (nothing left to talk over).
 */
export class RoomLink {
  constructor({ server, onMessage, onState, rtc = true }) {
    this.server = server;
    this.onMessage = onMessage;
    this.onState = onState;
    this.rtcAllowed = rtc && typeof RTCPeerConnection !== 'undefined';
    this.ws = null;
    this.seat = null;
    this.peers = new Map(); // seat → the connection to that page
    this.closedDown = false;
    this.timers = [];
    this.ice = null; // a promise of the ICE server list, asked for once
  }

  /** Is anyone reachable? */
  get isOpen() {
    return [...this.peers.values()].some((p) => p.isOpen);
  }

  /** The worst route in use: 'relay', 'turn' or 'direct' (null before anything opens). */
  get path() {
    const paths = [...this.peers.values()].filter((p) => p.isOpen).map((p) => p.path);
    return ['relay', 'turn', 'direct'].find((w) => paths.includes(w)) ?? null;
  }

  /** Join room `code` as 'host' (with the key from createRoom) or 'guest'. */
  connect({ code, role, key = '' }) {
    this.role = role;
    const url = `${this.server.replace(/^http/, 'ws')}/rooms/${code}?role=${role}${key ? `&key=${encodeURIComponent(key)}` : ''}`;
    const ws = (this.ws = new WebSocket(url));
    ws.onmessage = (e) => {
      if (e.data === 'pong') return;
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      this.fromServer(msg);
    };
    ws.onclose = (e) => {
      if (this.closedDown) return;
      // Before anything opened, a closed socket is an error the server named (or a dead server).
      if (!this.isOpen) return this.fail(e.reason || 'server');
      // Those on a direct channel carry on; anyone who needed the server is gone.
      for (const p of [...this.peers.values()]) if (!directOpen(p)) this.lose(p);
      if (!this.peers.size) this.shut();
    };
    // Keep the socket (and any home router's mapping) alive; the server answers without waking up.
    const id = setInterval(() => ws.readyState === 1 && ws.send('ping'), 20000);
    this.timers.push(() => clearInterval(id));
  }

  /** (A server from before four-player rooms names no seats: the other page is the other one.) */
  otherSeat() {
    return this.role === 'host' ? 1 : 0;
  }

  fromServer(msg) {
    switch (msg.t) {
      case 'welcome': {
        this.seat = msg.seat ?? (this.role === 'host' ? 0 : 1);
        const capacity = msg.v >= 2 ? ONLINE.maxPlayers : 2;
        const here = Array.isArray(msg.peers) ? msg.peers : msg.peer ? [this.otherSeat()] : [];
        this.onState('joined', { seat: this.seat, capacity });
        for (const seat of here) this.arrived(seat);
        return;
      }
      case 'peer': {
        const seat = msg.seat ?? this.otherSeat();
        const p = this.peers.get(seat);
        if (msg.on) {
          if (p?.here) return;
          if (p) this.lose(p); // someone new in a seat we still had a connection to
          this.arrived(seat);
        } else if (p) {
          p.here = false;
          if (directOpen(p)) this.watchGone(p);
          else this.lose(p);
        }
        return;
      }
      case 'signal': {
        const p = this.peers.get(msg.from ?? this.otherSeat());
        if (p) this.onSignal(p, msg.d);
        return;
      }
      case 'relay': {
        const seat = msg.from ?? this.otherSeat();
        if (!this.peers.has(seat)) return;
        if (msg.ch === 'net' && Array.isArray(msg.d)) for (const m of msg.d) this.onMessage(seat, 'net', m);
        else if (msg.ch === 'ctl') this.onMessage(seat, 'ctl', msg.d);
        return;
      }
      case 'error':
        this.fail(msg.reason || 'server');
        return;
      default:
    }
  }

  /** The page in `seat` is in the room: the host starts the WebRTC offer; both start the relay timer. */
  arrived(seat) {
    const p = { seat, here: true, heard: 0, pc: null, channels: {}, path: null, isOpen: false, dead: false, pendingIce: [], relayNet: [], relaySteps: 0, timer: null };
    this.peers.set(seat, p);
    this.onState('connecting', null, seat);
    p.timer = setTimeout(() => {
      if (!p.isOpen && p.here) this.opened(p, 'relay');
    }, ONLINE.rtcTimeout);
    if (!this.rtcAllowed) return this.opened(p, 'relay');
    if (this.role === 'host') this.startRtc(p).catch(() => this.opened(p, 'relay'));
  }

  iceServers() {
    this.ice ??= (async () => {
      try {
        const res = await fetch(`${this.server}/ice`);
        if (res.ok) {
          const { iceServers } = await res.json();
          if (Array.isArray(iceServers) && iceServers.length) return iceServers;
        }
      } catch {
        // fall through
      }
      return FALLBACK_ICE;
    })();
    return this.ice;
  }

  /**
   * The server says their page has left, but the channels still look open: a closed tab can take
   * a while to show there, and everyone would freeze until it did. If nothing more comes over them
   * either (a match sends every step, the pick pings every second), they're gone.
   */
  watchGone(p) {
    const heard = p.heard;
    const id = setTimeout(() => {
      if (!p.dead && !p.here && p.heard === heard) this.lose(p);
    }, ONLINE.goneAfter);
    this.timers.push(() => clearTimeout(id));
  }

  /** One RTCPeerConnection per page, however many callers ask at once. */
  makePc(p) {
    p.making ??= (async () => {
      const iceServers = await this.iceServers();
      if (p.dead) throw new Error('gone');
      const pc = (p.pc = new RTCPeerConnection({ iceServers }));
      pc.onicecandidate = (e) => e.candidate && this.signal(p, { ice: e.candidate.toJSON() });
      pc.ondatachannel = (e) => this.useChannel(p, e.channel);
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.directLost(p);
      };
      return pc;
    })();
    return p.making;
  }

  async startRtc(p) {
    const pc = await this.makePc(p);
    this.useChannel(p, pc.createDataChannel('ctl', { ordered: true }));
    this.useChannel(p, pc.createDataChannel('net', { ordered: false, maxRetransmits: 0 }));
    await pc.setLocalDescription(await pc.createOffer());
    this.signal(p, { sdp: pc.localDescription.toJSON() });
  }

  async onSignal(p, d) {
    if (!d || !this.rtcAllowed) return;
    try {
      if (d.sdp) {
        const pc = await this.makePc(p);
        await pc.setRemoteDescription(d.sdp);
        for (const c of p.pendingIce.splice(0)) await pc.addIceCandidate(c);
        if (d.sdp.type === 'offer') {
          await pc.setLocalDescription(await pc.createAnswer());
          this.signal(p, { sdp: pc.localDescription.toJSON() });
        }
      } else if (d.ice) {
        if (p.pc?.remoteDescription) await p.pc.addIceCandidate(d.ice);
        else p.pendingIce.push(d.ice);
      }
    } catch {
      // A broken handshake: the relay timer takes over.
    }
  }

  signal(p, d) {
    if (!p.dead && this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: 'signal', to: p.seat, d }));
  }

  useChannel(p, ch) {
    p.channels[ch.label] = ch;
    ch.onmessage = (e) => {
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      p.heard++;
      this.onMessage(p.seat, ch.label, msg);
    };
    ch.onopen = () => {
      if (directOpen(p)) this.directUp(p);
    };
    ch.onclose = () => this.directLost(p);
  }

  /** Both data channels are open: direct, or through TURN if the chosen route is a relay. */
  async directUp(p) {
    let path = 'direct';
    try {
      const stats = await p.pc.getStats();
      let pair = null;
      stats.forEach((s) => {
        if (s.type === 'transport' && s.selectedCandidatePairId) pair = stats.get(s.selectedCandidatePairId);
      });
      if (!pair) stats.forEach((s) => s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded' && (pair = s));
      const local = pair && stats.get(pair.localCandidateId);
      const remote = pair && stats.get(pair.remoteCandidateId);
      if (local?.candidateType === 'relay' || remote?.candidateType === 'relay') path = 'turn';
    } catch {
      // keep 'direct'
    }
    if (p.dead) return;
    if (p.isOpen) {
      p.path = path;
      this.onState('path', path, p.seat);
    } else this.opened(p, path);
  }

  /** The data channels died: carry on through the server if both are still there. */
  directLost(p) {
    if (this.closedDown || p.dead || !p.isOpen || p.path === 'relay') return;
    if (this.ws?.readyState === 1 && p.here) {
      p.path = 'relay';
      this.onState('path', 'relay', p.seat);
    } else this.lose(p);
  }

  opened(p, path) {
    if (p.isOpen || p.dead || this.closedDown) return;
    p.isOpen = true;
    p.path = path;
    this.onState('open', path, p.seat);
  }

  /** Forget the connection to a page (no callbacks from it after this). */
  forget(p) {
    p.dead = true;
    clearTimeout(p.timer);
    for (const ch of Object.values(p.channels)) ch.onclose = ch.onmessage = ch.onopen = null;
    try {
      p.pc?.close();
    } catch {
      /* already closed */
    }
    if (this.peers.get(p.seat) === p) this.peers.delete(p.seat);
  }

  /** That page is gone: forget it and say so. */
  lose(p) {
    if (p.dead) return;
    this.forget(p);
    this.onState('gone', null, p.seat);
  }

  /** Host: close the connection to `seat` and free the seat on the server. */
  kick(seat) {
    const p = this.peers.get(seat);
    // A last 'ctl' message (that they were left out, say) gets a moment to leave first.
    const id = setTimeout(() => {
      if (p && this.peers.get(seat) !== p) return; // gone already, or someone new is in the seat
      if (p) this.forget(p);
      if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: 'kick', seat }));
    }, 300);
    this.timers.push(() => clearTimeout(id));
  }

  /** Send one message to `seat` on 'ctl' or 'net', by whichever route is up. */
  send(seat, ch, msg) {
    const p = this.peers.get(seat);
    if (this.closedDown || !p) return;
    // (The other end may hear from us before both our channels are open: each goes as it opens,
    // so that 'ctl' never starts on the relay and finishes on the channel, out of order.)
    if (p.path !== 'relay' && p.channels[ch]?.readyState === 'open') {
      try {
        p.channels[ch].send(JSON.stringify(msg));
        return;
      } catch {
        // the channel just closed: relay below
      }
    }
    if (this.ws?.readyState !== 1) return;
    if (ch === 'net') p.relayNet.push(msg);
    else this.ws.send(JSON.stringify({ t: 'relay', to: seat, ch, d: msg }));
  }

  /** Call once per real step: relayed 'net' messages go out every ONLINE.relayBatch steps. */
  tick() {
    if (this.ws?.readyState !== 1) return;
    for (const p of this.peers.values()) {
      if (!p.relayNet.length || ++p.relaySteps % ONLINE.relayBatch) continue;
      // Only the newest input message matters (each carries every unacknowledged input).
      const latestIn = p.relayNet.findLastIndex((m) => m?.d?.t === 'in');
      const batch = p.relayNet.filter((m, i) => m?.d?.t !== 'in' || i === latestIn);
      p.relayNet = [];
      this.ws.send(JSON.stringify({ t: 'relay', to: p.seat, ch: 'net', d: batch }));
    }
  }

  fail(reason) {
    if (this.closedDown) return;
    this.close();
    this.onState('error', reason);
  }

  shut() {
    if (this.closedDown) return;
    this.close();
    this.onState('closed');
  }

  /** Hang up everything (no more callbacks). */
  close() {
    this.closedDown = true;
    for (const stop of this.timers) stop();
    this.timers = [];
    for (const p of [...this.peers.values()]) this.forget(p);
    if (this.ws) {
      this.ws.onclose = this.ws.onmessage = null;
      try {
        this.ws.close(1000, 'bye');
      } catch {
        /* already closed */
      }
    }
  }
}
