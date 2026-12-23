// The room's rules, without Cloudflare: who may join, what gets passed on, when the room closes.
// worker.js wraps this in a Durable Object (one per room code); tests/server.test.js drives it
// directly. Nothing here sees game traffic unless the two browsers can't connect directly.

export const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L: easy to read out
export const CODE_LENGTH = 6;
export const CODE_RE = new RegExp(`^[${ROOM_ALPHABET}]{${CODE_LENGTH}}$`);

export const ROOM = {
  seats: 4, // the host (seat 0) and up to three guests
  idleMs: 15 * 60 * 1000, // a room nobody joins closes after this
  lifeMs: 6 * 60 * 60 * 1000, // and any room after this, even mid-match
  maxMessage: 256 * 1024, // bytes; bigger messages are dropped (a four-player resync is ~45 KB)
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
 * creating request; `join(role, key, now, used)` then `take(role)` per WebSocket; `route(text,
 * from)` per message. The host's seat (0) is taken once and needs the key from creation, so nobody
 * can take it first. A guest seat (1–3) is free again when its guest leaves (a reload, say). After
 * a host and a guest have been in and everyone has left, the room is spent.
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

  /**
   * The seat `role` may take now, with the seats in `used` taken: { seat }, or { why } with the
   * reason it may not.
   */
  join(role, key, now, used = []) {
    if (role !== 'host' && role !== 'guest') return { why: 'bad-request' };
    if (this.s.opened === null) return { why: 'not-found' };
    if (this.s.spent || now - this.s.opened > ROOM.lifeMs) return { why: 'expired' };
    if (role === 'host') return this.s.taken.host || key !== this.s.key ? { why: 'full' } : { seat: 0 };
    for (let seat = 1; seat < ROOM.seats; seat++) if (!used.includes(seat)) return { seat };
    return { why: 'full' };
  }

  take(role) {
    this.s.taken[role] = true;
  }

  /** After a seat empties: is the room finished (it was used, and nobody is left)? */
  leave(connected) {
    if (this.s.taken.host && this.s.taken.guest && connected === 0) this.s.spent = true;
    return this.s.spent;
  }

  /**
   * A message from seat `from`'s socket. Only 'signal' (the WebRTC handshake), 'relay' (the
   * fallback route) and the host's 'kick' are acted on: returns { to, text } to pass on, { kick }
   * (a guest seat to close), or null to drop it. A guest can only talk to the host; the host names
   * the guest in `to`. The text passed on says who it is `from`.
   */
  route(text, from) {
    if (typeof text !== 'string' || text.length > ROOM.maxMessage) return null;
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return null;
    }
    const guest = (n) => Number.isInteger(n) && n >= 1 && n < ROOM.seats;
    if (msg?.t === 'kick') return from === 0 && guest(msg.seat) ? { kick: msg.seat } : null;
    if (!msg || (msg.t !== 'signal' && msg.t !== 'relay')) return null;
    // (A page from before four-player rooms names nobody: its one friend is seat 1.)
    const to = from === 0 ? (guest(msg.to) ? msg.to : 1) : 0;
    return { to, text: JSON.stringify({ ...msg, from }) };
  }
}
