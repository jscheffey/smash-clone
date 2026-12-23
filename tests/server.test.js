// The room server (server/): room codes, seats, what gets passed on, and the Worker's routes,
// rate limits and Origin check, with fake Cloudflare bindings. The Durable Object's WebSocket side
// needs the Workers runtime; it is checked by hand with `wrangler dev` (docs/online.md).
import assert from 'node:assert/strict';
import test from 'node:test';

import { ONLINE, ROOM_ALPHABET } from '../js/config.js';
import { cleanCode } from '../js/online.js';
import { CODE_LENGTH, CODE_RE, ROOM, ROOM_ALPHABET as SERVER_ALPHABET, RoomCore, codeFrom } from '../server/room.js';
import worker, { Room } from '../server/worker.js';

test('the page and the server agree on room codes', () => {
  assert.equal(SERVER_ALPHABET, ROOM_ALPHABET);
  assert.equal(CODE_LENGTH, ONLINE.roomCodeLength);
  for (const c of '01OIL') assert.ok(!ROOM_ALPHABET.includes(c), `${c} is easy to misread`);
});

test('codes are 6 unbiased characters; typed codes are cleaned up', () => {
  const code = codeFrom(Uint8Array.from([0, 30, 31, 248, 255, 61, 100, 200]));
  assert.equal(code.length, 6);
  assert.ok(CODE_RE.test(code));
  assert.equal(code[2], ROOM_ALPHABET[0], '31 wraps to the first letter');
  assert.equal(code[3], ROOM_ALPHABET[61 % 31], 'bytes ≥ 248 are skipped');
  assert.equal(cleanCode(' k7qx-2m '), 'K7QX2M');
  assert.equal(cleanCode('K7QX2'), null);
  assert.equal(cleanCode('K7QX0M'), null, 'no zeros in codes');
  // 31^6 ≈ 887 million codes: guessing one takes ~10^7 tries at the join limit.
  assert.ok(ROOM_ALPHABET.length ** 6 > 8e8);
});

test('a room: the host needs the key, three guest seats, then it is spent', () => {
  const r = new RoomCore();
  assert.equal(r.join('guest', '', 0).why, 'not-found');
  assert.ok(r.open('secret', 1000));
  assert.ok(!r.open('other', 1000), 'a code is opened once');
  assert.equal(r.join('host', 'wrong', 1000).why, 'full', 'nobody else takes the host seat');
  assert.equal(r.join('admin', '', 1000).why, 'bad-request');
  assert.equal(r.join('host', 'secret', 1000).seat, 0);
  r.take('host');
  assert.equal(r.join('host', 'secret', 1000).why, 'full');
  assert.equal(r.join('guest', '', 1000, [0]).seat, 1);
  r.take('guest');
  assert.equal(r.join('guest', '', 1000, [0, 1]).seat, 2);
  assert.equal(r.join('guest', '', 1000, [0, 1, 2]).seat, 3);
  assert.equal(r.join('guest', '', 1000, [0, 1, 2, 3]).why, 'full', 'a fifth person is turned away');
  assert.equal(r.join('guest', '', 1000, [0, 1, 3]).seat, 2, 'a seat someone left is free again');
  assert.equal(r.leave(1), false);
  assert.equal(r.leave(0), true, 'all came and went: spent');
  assert.equal(r.join('guest', '', 1000).why, 'expired');
  const old = new RoomCore();
  old.open('k', 0);
  assert.equal(old.join('guest', '', ROOM.lifeMs + 1).why, 'expired');
  assert.deepEqual(JSON.parse(JSON.stringify(old.state)), old.state, 'state is plain data to store');
});

test('only handshake, relay and kick messages are acted on; guests talk only to the host', () => {
  const r = new RoomCore();
  const sent = (text, from) => {
    const out = r.route(text, from);
    return out && { ...JSON.parse(out.text), to: out.to };
  };
  assert.deepEqual(sent('{"t":"signal","d":{"sdp":1},"to":2}', 0), { t: 'signal', d: { sdp: 1 }, to: 2, from: 0 });
  assert.equal(sent('{"t":"signal","d":1}', 0).to, 1, 'an old page names nobody: its friend is seat 1');
  assert.equal(sent('{"t":"relay","ch":"net","to":3,"from":0}', 2).to, 0, 'a guest reaches only the host');
  assert.equal(sent('{"t":"relay","ch":"net","from":0}', 2).from, 2, 'and cannot say it is someone else');
  assert.deepEqual(r.route('{"t":"kick","seat":2}', 0), { kick: 2 });
  assert.equal(r.route('{"t":"kick","seat":0}', 0), null);
  assert.equal(r.route('{"t":"kick","seat":2}', 1), null, 'only the host kicks');
  assert.equal(r.route('{"t":"welcome"}', 0), null, 'no faking server messages');
  assert.equal(r.route('not json', 0), null);
  assert.equal(r.route(null, 0), null);
  assert.equal(r.route(JSON.stringify({ t: 'relay', d: 'x'.repeat(ROOM.maxMessage) }), 1), null);
});

test('the Durable Object seats four, tells the right people and frees a seat', async () => {
  const room = fakeRoom();
  await room.object.fetch(new Request('https://room/open', { method: 'POST', body: JSON.stringify({ key: 'k' }) }));
  const host = await room.connect('host', 'k');
  const a = await room.connect('guest');
  const b = await room.connect('guest');
  const c = await room.connect('guest');
  assert.deepEqual([host, a, b, c].map((w) => w.got[0].seat), [0, 1, 2, 3]);
  assert.deepEqual(c.got[0].peers, [0], 'a guest hears only of the host');
  assert.deepEqual(host.got.slice(1).map((m) => m.seat), [1, 2, 3]);
  assert.equal(a.got.length, 1);
  assert.equal((await room.connect('guest')).got[0].reason, 'full');

  await room.object.webSocketMessage(host, JSON.stringify({ t: 'signal', to: 2, d: 'offer' }));
  assert.deepEqual(b.got.at(-1), { t: 'signal', to: 2, d: 'offer', from: 0 });
  await room.object.webSocketMessage(b, JSON.stringify({ t: 'signal', d: 'answer' }));
  assert.deepEqual(host.got.at(-1), { t: 'signal', d: 'answer', from: 2 });

  await room.object.webSocketMessage(host, JSON.stringify({ t: 'kick', seat: 1 }));
  assert.equal(a.readyState, 3);
  await room.object.webSocketClose(a);
  assert.deepEqual(host.got.at(-1), { t: 'peer', on: false, seat: 1 });
  assert.equal((await room.connect('guest')).got[0].seat, 1, 'the seat is free again');
});

/** The Durable Object with just enough of the Workers runtime around it. */
function fakeRoom() {
  const store = new Map();
  const sockets = [];
  const socket = () => ({
    readyState: 1,
    got: [],
    send(text) {
      this.got.push(JSON.parse(text));
    },
    close() {
      this.readyState = 3;
    },
  });
  let pair = null;
  globalThis.WebSocketPair = class {
    constructor() {
      pair = this;
      this[0] = socket(); // the browser's end
      this[1] = socket(); // the room's end
      this[1].accept = () => {};
    }
  };
  const RealResponse = globalThis.Response;
  const object = new Room({
    storage: { get: async (k) => store.get(k), put: async (k, v) => store.set(k, v), setAlarm: async () => {}, deleteAll: async () => store.clear() },
    acceptWebSocket: (ws, tags) => sockets.push({ ws, tags }),
    getWebSockets: () => sockets.map((s) => s.ws),
    getTags: (ws) => sockets.find((s) => s.ws === ws).tags,
  });
  return {
    object,
    /** Join as `role`; returns the room's end of the socket (what it was sent is in `got`). */
    async connect(role, key = '') {
      // Node's Response can't be a 101 upgrade, so stand in for it while the room answers.
      globalThis.Response = class {
        constructor(body, init) {
          this.status = init?.status;
        }
      };
      try {
        await object.fetch({ url: `https://room/rooms/X?role=${role}&key=${key}`, headers: new Headers({ Upgrade: 'websocket' }) });
      } finally {
        globalThis.Response = RealResponse;
      }
      return pair[1];
    },
  };
}

/** Fake bindings: rooms that answer /open, and rate limiters that allow `allow` calls. */
function fakeEnv({ allow = Infinity, taken = 0 } = {}) {
  const opened = [];
  let busy = taken;
  const limiter = () => {
    let n = 0;
    return { limit: async ({ key }) => ({ success: (n++ < allow) && typeof key === 'string' }) };
  };
  return {
    opened,
    ALLOWED_ORIGINS: 'https://jscheffey.github.io,http://localhost:8000',
    CREATE_LIMIT: limiter(),
    JOIN_LIMIT: limiter(),
    ROOMS: {
      idFromName: (name) => ({ name }),
      get: (id) => ({
        async fetch(url, init) {
          if (String(url).endsWith('/open')) {
            if (busy-- > 0) return new Response('taken', { status: 409 });
            opened.push({ code: id.name, key: JSON.parse(init.body).key });
            return new Response('ok', { status: 201 });
          }
          return new Response('room', { status: 200 });
        },
      }),
    },
  };
}
const req = (path, { method = 'GET', origin = 'http://localhost:8000', headers = {} } = {}) =>
  new Request(`https://rooms.example${path}`, { method, headers: { ...(origin ? { Origin: origin } : {}), 'CF-Connecting-IP': '203.0.113.9', ...headers } });

test('POST /rooms makes a room with a code and a host key', async () => {
  const env = fakeEnv({ taken: 1 });
  const res = await worker.fetch(req('/rooms', { method: 'POST' }), env);
  assert.equal(res.status, 201);
  assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:8000');
  const body = await res.json();
  assert.ok(CODE_RE.test(body.code));
  assert.match(body.key, /^[0-9a-f]{32}$/);
  assert.deepEqual(env.opened, [{ code: body.code, key: body.key }], 'a taken code is skipped');
});

test('the Worker refuses other sites, and rate-limits by IP', async () => {
  const env = fakeEnv({ allow: 2 });
  assert.equal((await worker.fetch(req('/rooms', { method: 'POST', origin: 'https://evil.example' }), env)).status, 403);
  assert.equal((await worker.fetch(req('/rooms', { method: 'POST', origin: null }), env)).status, 403);
  assert.equal((await worker.fetch(req('/rooms', { method: 'POST' }), env)).status, 201);
  assert.equal((await worker.fetch(req('/rooms', { method: 'POST' }), env)).status, 201);
  assert.equal((await worker.fetch(req('/rooms', { method: 'POST' }), env)).status, 429);
  const pre = await worker.fetch(req('/rooms', { method: 'OPTIONS' }), env);
  assert.equal(pre.status, 204);
  assert.equal((await worker.fetch(req('/'), env)).status, 200);
  assert.equal((await worker.fetch(req('/nope'), env)).status, 404);
  assert.equal((await worker.fetch(req('/rooms/ABCDEF'), env)).status, 426, 'rooms are WebSockets');
});

test('GET /ice gives STUN, or TURN credentials when the key is set', async () => {
  const stun = await (await worker.fetch(req('/ice'), fakeEnv())).json();
  assert.ok(stun.iceServers[0].urls.some((u) => u.startsWith('stun:')));
  const realFetch = globalThis.fetch;
  let asked = null;
  globalThis.fetch = async (url, init) => {
    asked = { url: String(url), auth: init.headers.authorization, body: JSON.parse(init.body) };
    return Response.json({ iceServers: [{ urls: ['turn:turn.cloudflare.com:3478'], username: 'u', credential: 'c' }] });
  };
  try {
    const env = { ...fakeEnv(), TURN_KEY_ID: 'kid', TURN_KEY_API_TOKEN: 'tok' };
    const turn = await (await worker.fetch(req('/ice'), env)).json();
    assert.equal(turn.iceServers[0].username, 'u');
    assert.equal(asked.url, 'https://rtc.live.cloudflare.com/v1/turn/keys/kid/credentials/generate-ice-servers');
    assert.equal(asked.auth, 'Bearer tok');
    assert.ok(asked.body.ttl >= 3600);
  } finally {
    globalThis.fetch = realFetch;
  }
});
