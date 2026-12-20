// The room's rules, without Cloudflare: who may join, what gets passed on, when the room closes.
// worker.js wraps this in a Durable Object (one per room code); tests/server.test.js drives it
// directly. Nothing here sees game traffic unless the two browsers can't connect directly.

export const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L: easy to read out
export const CODE_LENGTH = 6;
export const CODE_RE = new RegExp(`^[${ROOM_ALPHABET}]{${CODE_LENGTH}}$`);

export const ROOM = {
  idleMs: 15 * 60 * 1000, // a room nobody joins closes after this
  lifeMs: 6 * 60 * 60 * 1000, // and any room after this, even mid-match
  maxMessage: 64 * 1024, // bytes; bigger messages are dropped (a resync snapshot is ~36 KB)
};

/** A random room code from `bytes` (crypto.getRandomValues in the Worker). */
export function codeFrom(bytes) {
  let code = '';
  // 31 letters: reject bytes ≥ 248 (8 × 31) so every letter is equally likely.
  for (const b of bytes) {
    if (b >= 248) continue;
    code += ROOM_ALPHABET[b % ROOM_ALPHABET.length];
    if (code.length === CODE_LENGTH) break;
  }
  return code;
}

/**
 * One room's state: plain data, so the Durable Object can store it. `open(key, now)` once, by the
 * creating request; `join(role, key)` per WebSocket; `relay(from, text)` per message.
 * Each seat (host, guest) can be taken once; after both have been taken and both left, the room is
 * spent. The host must show the key from creation, so nobody can take the host's seat first.
 */
export class RoomCore {
  constructor(state = null) {
    this.s = state ?? { opened: null, key: '', taken: { host: false, guest: false }, spent: false };
  }

  get state() {
    return this.s;
  }

  open(key, now) {
    if (this.s.opened !== null) return false;
    this.s.opened = now;
    this.s.key = key;
    return true;
  }

  /** Can `role` take its seat now? Returns null if so, or the reason not. */
  check(role, key, now) {
    if (role !== 'host' && role !== 'guest') return 'bad-request';
    if (this.s.opened === null) return 'not-found';
    if (this.s.spent || now - this.s.opened > ROOM.lifeMs) return 'expired';
    if (this.s.taken[role]) return 'full';
    if (role === 'host' && key !== this.s.key) return 'full';
    return null;
  }

  take(role) {
    this.s.taken[role] = true;
  }

  /** After a seat empties: is the room finished (both seats used, nobody left)? */
  leave(connected) {
    if (this.s.taken.host && this.s.taken.guest && connected === 0) this.s.spent = true;
    return this.s.spent;
  }

  /**
   * A message from `from`'s socket. Returns the text to pass to the other seat, or null to drop
   * it. Only 'signal' (the WebRTC handshake) and 'relay' (the fallback route) are passed on.
   */
  route(text) {
    if (typeof text !== 'string' || text.length > ROOM.maxMessage) return null;
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return null;
    }
    if (!msg || (msg.t !== 'signal' && msg.t !== 'relay')) return null;
    return text;
  }
}
