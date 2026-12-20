// The room server (server/): room codes, seats, what gets passed on, and the Worker's routes,
// rate limits and Origin check, with fake Cloudflare bindings. The Durable Object's WebSocket side
// needs the Workers runtime; it is checked by hand with `wrangler dev` (docs/online.md).
import assert from 'node:assert/strict';
import test from 'node:test';

import { ONLINE, ROOM_ALPHABET } from '../js/config.js';
import { cleanCode } from '../js/online.js';
import { CODE_LENGTH, CODE_RE, ROOM, ROOM_ALPHABET as SERVER_ALPHABET, RoomCore, codeFrom } from '../server/room.js';
import worker from '../server/worker.js';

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

test('a room: the host needs the key, each seat is taken once, then it is spent', () => {
  const r = new RoomCore();
  assert.equal(r.check('guest', '', 0), 'not-found');
  assert.ok(r.open('secret', 1000));
  assert.ok(!r.open('other', 1000), 'a code is opened once');
  assert.equal(r.check('host', 'wrong', 1000), 'full', 'nobody else takes the host seat');
  assert.equal(r.check('admin', '', 1000), 'bad-request');
  assert.equal(r.check('host', 'secret', 1000), null);
  r.take('host');
  assert.equal(r.check('host', 'secret', 1000), 'full');
  assert.equal(r.check('guest', '', 1000), null);
  r.take('guest');
  assert.equal(r.check('guest', '', 1000), 'full', 'a third person is turned away');
  assert.equal(r.leave(1), false);
  assert.equal(r.leave(0), true, 'both came and went: spent');
  assert.equal(r.check('guest', '', 1000), 'expired');
  const old = new RoomCore();
  old.open('k', 0);
  assert.equal(old.check('guest', '', ROOM.lifeMs + 1), 'expired');
  assert.deepEqual(JSON.parse(JSON.stringify(old.state)), old.state, 'state is plain data to store');
});

test('only handshake and relay messages are passed on, and not huge ones', () => {
  const r = new RoomCore();
  assert.equal(r.route('{"t":"signal","d":{"sdp":1}}'), '{"t":"signal","d":{"sdp":1}}');
  assert.ok(r.route(JSON.stringify({ t: 'relay', ch: 'net', d: [] })));
  assert.equal(r.route('{"t":"welcome"}'), null, 'no faking server messages');
  assert.equal(r.route('not json'), null);
  assert.equal(r.route(null), null);
  assert.equal(r.route(JSON.stringify({ t: 'relay', d: 'x'.repeat(ROOM.maxMessage) })), null);
});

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
