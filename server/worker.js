// The room server for online play: a Cloudflare Worker plus one Durable Object per room.
// It hands out room codes, passes the WebRTC handshake between the two browsers, and relays game
// messages only when they can't reach each other directly. Deployed separately from the game
// (the game is static files on GitHub Pages): see server/README.md. No dependencies.
//
//   POST /rooms               → { code, key }: a new room (the key lets the creator take the host seat)
//   GET  /rooms/CODE?role=…   → WebSocket into the room ('host' with &key=…, or 'guest')
//   GET  /ice                 → { iceServers }: STUN, plus short-lived TURN credentials if set up
//
// Abuse limits: per-IP rate limits on creating rooms and on joining (so codes can't be guessed by
// brute force), only the game's own pages may call it (Origin), 4 seats per room (the host's used
// once), rooms close after 15 minutes unused or 6 hours in all, messages over 256 KB are dropped.
import { CODE_RE, ROOM, RoomCore, codeFrom } from './room.js';

const DEFAULT_ORIGINS = 'https://jscheffey.github.io,http://localhost:8000,http://127.0.0.1:8000';
const STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:53'] }];

function allowedOrigin(origin, env) {
  if (!origin) return null;
  const list = (env.ALLOWED_ORIGINS ?? DEFAULT_ORIGINS).split(',').map((s) => s.trim());
  return list.includes(origin) || list.includes('*') ? origin : null;
}

function json(body, status, origin) {
  const headers = { 'content-type': 'application/json', 'cache-control': 'no-store' };
  if (origin) Object.assign(headers, { 'access-control-allow-origin': origin, vary: 'Origin' });
  return new Response(JSON.stringify(body), { status, headers });
}

/** true if `ip` is under the limit (no binding configured, e.g. in tests: always true). */
async function underLimit(limiter, ip) {
  if (!limiter) return true;
  const { success } = await limiter.limit({ key: ip });
  return success;
}

/**
 * Refuse a WebSocket with a reason the page can read: browsers hide the status of a refused
 * upgrade, so accept it, say why, and close.
 */
function refuseSocket(reason) {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  server.send(JSON.stringify({ t: 'error', reason }));
  server.close(4000, reason);
  return new Response(null, { status: 101, webSocket: client });
}

function randomHex(n) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

async function iceServers(env) {
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return STUN;
  try {
    const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ttl: 4 * 60 * 60 }),
    });
    if (!res.ok) return STUN;
    const { iceServers: list } = await res.json();
    return Array.isArray(list) && list.length ? list : STUN;
  } catch {
    return STUN;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = allowedOrigin(request.headers.get('Origin'), env);
    const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
    const isSocket = request.headers.get('Upgrade') === 'websocket';

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: origin ? 204 : 403,
        headers: origin ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, POST', 'access-control-max-age': '86400', vary: 'Origin' } : {},
      });
    }
    if (url.pathname === '/') return new Response('Platform Fighter room server\n', { headers: { 'content-type': 'text/plain' } });
    // Only the game's pages (browsers always send Origin on these calls).
    if (!origin) return isSocket ? refuseSocket('origin') : json({ error: 'origin' }, 403, null);

    if (url.pathname === '/rooms' && request.method === 'POST') {
      if (!(await underLimit(env.CREATE_LIMIT, ip))) return json({ error: 'rate' }, 429, origin);
      for (let tries = 0; tries < 4; tries++) {
        const code = codeFrom(crypto.getRandomValues(new Uint8Array(16)));
        if (!CODE_RE.test(code)) continue;
        const key = randomHex(16);
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        const res = await stub.fetch('https://room/open', { method: 'POST', body: JSON.stringify({ key }) });
        if (res.status === 201) return json({ code, key }, 201, origin);
      }
      return json({ error: 'busy' }, 503, origin);
    }

    const room = url.pathname.match(/^\/rooms\/([A-Za-z0-9]+)$/);
    if (room && request.method === 'GET') {
      if (!isSocket) return json({ error: 'websocket' }, 426, origin);
      const code = room[1].toUpperCase();
      if (!CODE_RE.test(code)) return refuseSocket('not-found');
      if (!(await underLimit(env.JOIN_LIMIT, ip))) return refuseSocket('rate');
      return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
    }

    if (url.pathname === '/ice' && request.method === 'GET') {
      if (!(await underLimit(env.JOIN_LIMIT, ip))) return json({ error: 'rate' }, 429, origin);
      return json({ iceServers: await iceServers(env) }, 200, origin);
    }
    return json({ error: 'not-found' }, 404, origin);
  },
};

/**
 * One room (named by its code). Uses WebSocket hibernation: while both browsers talk directly the
 * room sleeps and costs nothing; the server's 'pong' to keep-alive 'ping's is automatic.
 */
export class Room {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.core = null;
    if (typeof WebSocketRequestResponsePair !== 'undefined') ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async load() {
    if (!this.core) this.core = new RoomCore((await this.ctx.storage.get('room')) ?? null);
    return this.core;
  }

  save() {
    return this.ctx.storage.put('room', this.core.state);
  }

  /** A socket's seat number (its tag). */
  seatOf(ws) {
    return Number(this.ctx.getTags(ws)[0]);
  }

  /** The open sockets, but not `without`. */
  sockets(without = null) {
    return this.ctx.getWebSockets().filter((ws) => ws !== without && ws.readyState === 1);
  }

  seat(n, without = null) {
    return this.sockets(without).find((ws) => this.seatOf(ws) === n) ?? null;
  }

  /** Who hears that seat `n` came or went: the host about each guest, the guests about the host. */
  tell(n, msg, without = null) {
    const text = JSON.stringify(msg);
    for (const ws of this.sockets(without)) {
      const other = this.seatOf(ws);
      if (other !== n && (n === 0 || other === 0)) ws.send(text);
    }
  }

  async fetch(request) {
    const core = await this.load();
    const url = new URL(request.url);
    const now = Date.now();
    if (url.pathname === '/open') {
      const { key } = await request.json();
      if (!core.open(String(key), now)) return new Response('taken', { status: 409 });
      await this.save();
      await this.ctx.storage.setAlarm(now + ROOM.idleMs);
      return new Response('ok', { status: 201 });
    }
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    const role = url.searchParams.get('role');
    const used = this.sockets().map((ws) => this.seatOf(ws));
    const { seat, why } = core.join(role, url.searchParams.get('key') ?? '', now, used);
    if (why) return refuseSocket(why);
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [String(seat)]); // no await since `join`: the seat is ours
    core.take(role);
    await this.save();
    await this.ctx.storage.setAlarm(core.state.opened + ROOM.lifeMs);
    const peers = used.filter((n) => seat === 0 || n === 0);
    server.send(JSON.stringify({ t: 'welcome', v: 2, role, seat, peers, peer: peers.length > 0 }));
    this.tell(seat, { t: 'peer', on: true, seat }, server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, text) {
    const core = await this.load();
    const out = core.route(typeof text === 'string' ? text : null, this.seatOf(ws));
    if (!out) return;
    if (out.kick) this.seat(out.kick)?.close(4001, 'closed');
    else this.seat(out.to)?.send(out.text);
  }

  async webSocketClose(ws) {
    const core = await this.load();
    const seat = this.seatOf(ws);
    try {
      ws.close(1000, 'bye');
    } catch {
      // already closed
    }
    // (Unless someone new is already in that seat.)
    if (!this.seat(seat, ws)) this.tell(seat, { t: 'peer', on: false, seat }, ws);
    if (core.leave(this.sockets(ws).length)) {
      await this.save();
      await this.ctx.storage.setAlarm(Date.now() + 60 * 1000); // tidy up in a minute
    }
  }

  webSocketError(ws) {
    return this.webSocketClose(ws);
  }

  /** The room's time is up: say so to anyone still in it and forget it. */
  async alarm() {
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(JSON.stringify({ t: 'error', reason: 'expired' }));
        ws.close(4000, 'expired');
      } catch {
        // gone
      }
    }
    this.core = null;
    await this.ctx.storage.deleteAll();
  }
}
