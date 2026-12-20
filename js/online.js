// The online transport: a room on the room server (server/, a Cloudflare Worker), the WebRTC
// handshake through it, then two data channels straight between the two browsers. 'ctl' is
// reliable and in order (picks, starts, pings); 'net' is unordered with no retransmits (rollback
// inputs, which netplay.js resends until acknowledged). If the direct connection can't be made in
// ONLINE.rtcTimeout (some networks block it even with TURN), everything goes through the server's
// WebSocket instead, with 'net' messages batched to save the server's request allowance.
// Browser only (WebSocket, RTCPeerConnection, fetch); js/session.js is the pure side.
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

/**
 * One page's connection to the other. `onMessage(ch, msg)` gets every message from the other
 * page; `onState(state, detail)` gets 'waiting' (in the room, alone), 'connecting' (the other is
 * here), 'open' (messages flow; detail = path), 'path' (the path changed), 'error' (detail:
 * 'not-found', 'full', 'expired', 'rate', 'server') and 'closed'.
 */
export class RoomLink {
  constructor({ server, onMessage, onState, rtc = true }) {
    this.server = server;
    this.onMessage = onMessage;
    this.onState = onState;
    this.rtcAllowed = rtc && typeof RTCPeerConnection !== 'undefined';
    this.ws = null;
    this.pc = null;
    this.channels = {}; // ctl, net
    this.path = null; // 'direct', 'turn' or 'relay' once open
    this.isOpen = false;
    this.peerHere = false;
    this.closedDown = false;
    this.pendingIce = [];
    this.relayNet = []; // 'net' messages waiting for the next relay batch
    this.timers = [];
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
      if (!this.directOpen()) this.shut();
    };
    // Keep the socket (and any home router's mapping) alive; the server answers without waking up.
    this.every(20000, () => ws.readyState === 1 && ws.send('ping'));
  }

  every(ms, fn) {
    const id = setInterval(fn, ms);
    this.timers.push(() => clearInterval(id));
  }

  after(ms, fn) {
    const id = setTimeout(fn, ms);
    this.timers.push(() => clearTimeout(id));
  }

  fromServer(msg) {
    switch (msg.t) {
      case 'welcome':
        this.peerHere = !!msg.peer;
        this.onState(this.peerHere ? 'connecting' : 'waiting');
        if (this.peerHere) this.peerArrived();
        return;
      case 'peer':
        if (msg.on && !this.peerHere) {
          this.peerHere = true;
          this.onState('connecting');
          this.peerArrived();
        } else if (!msg.on) {
          this.peerHere = false;
          if (!this.directOpen()) this.shut();
        }
        return;
      case 'signal':
        this.onSignal(msg.d);
        return;
      case 'relay':
        if (msg.ch === 'net' && Array.isArray(msg.d)) for (const m of msg.d) this.onMessage('net', m);
        else if (msg.ch === 'ctl') this.onMessage('ctl', msg.d);
        return;
      case 'error':
        this.fail(msg.reason || 'server');
        return;
      default:
    }
  }

  /** Both are in the room: the host starts the WebRTC offer; both start the relay timer. */
  peerArrived() {
    this.after(ONLINE.rtcTimeout, () => {
      if (!this.isOpen && this.peerHere) this.opened('relay');
    });
    if (!this.rtcAllowed) return this.opened('relay');
    if (this.role === 'host') this.startRtc().catch(() => this.opened('relay'));
  }

  async iceServers() {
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
  }

  async makePc() {
    const pc = (this.pc = new RTCPeerConnection({ iceServers: await this.iceServers() }));
    pc.onicecandidate = (e) => e.candidate && this.signal({ ice: e.candidate.toJSON() });
    pc.ondatachannel = (e) => this.useChannel(e.channel);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.directLost();
    };
    return pc;
  }

  async startRtc() {
    const pc = await this.makePc();
    this.useChannel(pc.createDataChannel('ctl', { ordered: true }));
    this.useChannel(pc.createDataChannel('net', { ordered: false, maxRetransmits: 0 }));
    await pc.setLocalDescription(await pc.createOffer());
    this.signal({ sdp: pc.localDescription.toJSON() });
  }

  async onSignal(d) {
    if (!d || !this.rtcAllowed) return;
    try {
      if (d.sdp) {
        if (!this.pc) await this.makePc();
        await this.pc.setRemoteDescription(d.sdp);
        for (const c of this.pendingIce.splice(0)) await this.pc.addIceCandidate(c);
        if (d.sdp.type === 'offer') {
          await this.pc.setLocalDescription(await this.pc.createAnswer());
          this.signal({ sdp: this.pc.localDescription.toJSON() });
        }
      } else if (d.ice) {
        if (this.pc?.remoteDescription) await this.pc.addIceCandidate(d.ice);
        else this.pendingIce.push(d.ice);
      }
    } catch {
      // A broken handshake: the relay timer takes over.
    }
  }

  signal(d) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: 'signal', d }));
  }

  useChannel(ch) {
    this.channels[ch.label] = ch;
    ch.onmessage = (e) => {
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      this.onMessage(ch.label, msg);
    };
    ch.onopen = () => {
      if (this.directOpen()) this.directUp();
    };
    ch.onclose = () => this.directLost();
  }

  directOpen() {
    return this.channels.ctl?.readyState === 'open' && this.channels.net?.readyState === 'open';
  }

  /** Both data channels are open: direct, or through TURN if the chosen route is a relay. */
  async directUp() {
    let path = 'direct';
    try {
      const stats = await this.pc.getStats();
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
    if (this.isOpen) {
      this.path = path;
      this.onState('path', path);
    } else this.opened(path);
  }

  /** The data channels died: carry on through the server if it is still there. */
  directLost() {
    if (this.closedDown || !this.isOpen || this.path === 'relay') return;
    if (this.ws?.readyState === 1 && this.peerHere) {
      this.path = 'relay';
      this.onState('path', 'relay');
    } else this.shut();
  }

  opened(path) {
    if (this.isOpen || this.closedDown) return;
    this.isOpen = true;
    this.path = path;
    this.onState('open', path);
  }

  /** Send one message on 'ctl' or 'net', by whichever route is up. */
  send(ch, msg) {
    if (this.closedDown) return;
    if (this.path !== 'relay' && this.directOpen()) {
      try {
        this.channels[ch].send(JSON.stringify(msg));
        return;
      } catch {
        // the channel just closed: relay below
      }
    }
    if (this.ws?.readyState !== 1) return;
    if (ch === 'net') this.relayNet.push(msg);
    else this.ws.send(JSON.stringify({ t: 'relay', ch, d: msg }));
  }

  /** Call once per real step: relayed 'net' messages go out every ONLINE.relayBatch steps. */
  tick() {
    if (!this.relayNet.length || this.ws?.readyState !== 1) return;
    this.relaySteps = (this.relaySteps ?? 0) + 1;
    if (this.relaySteps % ONLINE.relayBatch) return;
    // Only the newest input message matters (each carries every unacknowledged input).
    const latestIn = this.relayNet.findLastIndex((m) => m?.d?.t === 'in');
    const batch = this.relayNet.filter((m, i) => m?.d?.t !== 'in' || i === latestIn);
    this.relayNet = [];
    this.ws.send(JSON.stringify({ t: 'relay', ch: 'net', d: batch }));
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
    for (const ch of Object.values(this.channels)) ch.onclose = ch.onmessage = ch.onopen = null;
    try {
      this.pc?.close();
    } catch {
      /* already closed */
    }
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
