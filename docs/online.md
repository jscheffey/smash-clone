# Online play: rooms, links and the room server

Two people in different homes play a 1v1 from a link (Sprint 2 workstream C). The rollback
netcode itself is [netplay.md](netplay.md); this file is everything around it: the room server,
the connection, the session between two pages, and the screens. Read before touching
server/, js/online.js, js/session.js or the room screen in js/screens.js.

## How a match gets going

1. Title → **ONLINE** → **CREATE ROOM**. The page asks the room server for a room
   (`POST /rooms` → `{ code, key }`) and shows a 6-character code and a link,
   `…/smash-clone/?room=K7QX2M`. COPY LINK copies it (on a phone it opens the share sheet).
2. The friend opens the link, reads the IP notice and presses **JOIN ROOM**. (Nothing connects
   until they press it: joining shows them your IP address and you theirs.) A code can also be
   typed on the ONLINE screen.
3. Both pages open a WebSocket into the room. The host starts a WebRTC offer; the handshake goes
   through the room. Two data channels open straight between the browsers: `ctl` (reliable, in
   order) and `net` (unordered, no retransmits).
4. Both are on the character select. Each picks for their own slot (YOU / THEM badges show both
   cursors live); the host's STAGE / ITEMS / MUTATOR buttons set the rules, the guest sees them
   greyed. When both have confirmed, the host sends `start` and both build the same Game.
5. Winner screen: **REMATCH** (starts when both have pressed it; the button says when the other
   person wants one), **CHANGE FIGHTER** (both go back to the select), **MENU** (leaves).
6. Losing the other person (they left, closed the tab, or nothing heard for 5 s) shows
   "Your opponent left." or "Connection lost." with TRY AGAIN.

The top-left readout shows `PING 45 ms · DIRECT` (or `VIA TURN`, `VIA SERVER`); yellow over 150 ms.
With the debug overlay on (`), it adds rollbacks, stalls and desyncs.

## The pieces

| File | What | Pure? |
|---|---|---|
| server/worker.js | the Worker's routes and the `Room` Durable Object | no (Workers runtime) |
| server/room.js | `RoomCore`: a room's rules (seats, key, expiry, what is passed on); `codeFrom` | yes |
| js/online.js | `RoomLink`: WebSocket to the room, WebRTC, data channels, relay fallback; `createRoom`, `cleanCode` | no (browser) |
| js/session.js | `OnlineSession`: hello/version check, picks, rules, start, the NetPeer, rematch, back, ping, lost; `matchRules`, `onlineGameOptions`, `BUILD` | yes |
| js/screens.js | the room screen's parts (`#online [data-view]`), the select in mode `'online'`, the results' rematch state | no |
| js/main.js | glue: `connect`, `pump` (session ↔ link), `startOnlineMatch`, `leaveOnline`, the readout | no |

### The session (js/session.js)

`new OnlineSession({ role: 'host' | 'guest', character, rules })`. The host is slot 0 (P1).
Call `begin(now)` when the link opens, `receive(ch, msg, now)` for each message, `update(now)`
a few times a second (main.js: every 250 ms, also in a background tab), and `step(input)` every
real step while a match is on. Send what `drain()` returns; react to `takeNotes()`
(`pick`, `rules`, `start`, `again`, `back`, `lost`, `mismatch`).

Messages (all JSON):
- `ctl`: `hello { build, role }`, `pick { character, ready, rules? }` (rules from the host only),
  `start { n, seed, characters, stage, items, mutator }` (host only), `again`, `back`, `bye`,
  `ping { at }` / `pong { at }`.
- `net`: `{ t: 'net', m, d }`: a NetPeer message `d` for match `m`. Messages for another match
  number are dropped, so a late one from the last match can't reach the next.

`BUILD` is a hash of `ONLINE.protocol` and every tunable the simulation reads (CHARACTERS,
COMBAT, MECHANICS, MATCH, NETPLAY, PROJECTILES, items, mutators, hazards, stages). Pages with
different builds refuse to play ("different versions: both reload"). It does not see code
changes outside config.js: **bump `ONLINE.protocol` when a change to the simulation's code
(not its numbers) would make two versions disagree**, or when the messages change.

A guest trusts nothing: unknown characters, stages, items or mutators in `pick` / `start` are
replaced or ignored (tests/session.test.js).

### The transport (js/online.js)

- `RoomLink.connect({ code, role, key })` opens `wss://<server>/rooms/CODE?role=…`.
- ICE servers come from `GET /ice` (STUN, plus TURN credentials when the server has a TURN key);
  if that fails, Cloudflare's and Google's free STUN.
- If both data channels aren't open `ONLINE.rtcTimeout` (8 s) after both are in the room, or
  the direct route dies later, messages go through the room's WebSocket instead (`VIA SERVER`).
  `net` messages are then batched every `ONLINE.relayBatch` (3) steps, keeping only the newest
  input message (each carries every unacknowledged input), to save the server's request allowance.
- The WebSocket stays open the whole time (the room hibernates, so it costs nothing) and pings
  every 20 s; the server answers `pong` without waking.
- `?rtc=0` skips WebRTC and relays from the start (for testing the fallback).

## The room server (server/)

A Cloudflare Worker with one SQLite-backed Durable Object per room. **Not part of the Pages
site and not deployed by merging**: changes to server/ go live only when someone runs
`npx wrangler deploy` (below), which is outward-facing: ask John first.

| Route | Does |
|---|---|
| `POST /rooms` | new room: a 6-character code from `ROOM_ALPHABET` (31 characters, no 0/O/1/I/L; ~887 million codes) and a random host key |
| `GET /rooms/CODE?role=host&key=…` / `?role=guest` | WebSocket into the room |
| `GET /ice` | `{ iceServers }` |
| `GET /` | a one-line hello |

Rules (server/room.js, `ROOM`):
- Each room has two seats, each taken once; the host seat needs the key, so nobody can take it
  before its creator. A third person gets "That room is already full."
- Once both have joined and both have left, the room is spent. A room nobody joins closes after
  15 minutes; any room after 6 hours.
- Only `signal` (the handshake) and `relay` messages are passed on, up to 64 KB each.
- Only pages from `ALLOWED_ORIGINS` (wrangler.toml: the Pages site and localhost:8000) may call
  it. Per-IP rate limits (Workers rate-limiting binding, per Cloudflare location): 10 rooms a
  minute (`CREATE_LIMIT`) and 40 joins or ICE requests a minute (`JOIN_LIMIT`), so codes can't be
  guessed by brute force.
- Refusals arrive as `{ t: 'error', reason }` on an accepted-then-closed WebSocket (browsers
  hide the status of a refused upgrade): `not-found`, `full`, `expired`, `rate`, `origin`.

Cost: $0 on the free plan. A match uses a handful of Durable Object requests (create, two joins,
~12 handshake messages at 1/20 of a request each). Only the relay fallback sends game traffic
through it: ~20 messages a second per side, so 100,000 requests a day is ~14 hours of relayed
play a day. TURN (if set up) is free up to 1,000 GB a month; a match is well under 1 MB.

### Running it locally

```
cd server && npx wrangler dev --port 8787        # needs Node; wrangler is fetched by npx, not committed
python3 -m http.server 8000                       # in the repo root, another terminal
open "http://localhost:8000/?server=http://127.0.0.1:8787"
```
Open the room link in a second browser window (or a private one) to be the guest.

### Deploying (needs John's yes: it is outward-facing)

```
cd server
npx wrangler deploy          # prints https://platform-fighter-rooms.<subdomain>.workers.dev
# Optional TURN, for networks that block direct connections (Cloudflare dashboard → Realtime → TURN Server → create key):
npx wrangler secret put TURN_KEY_ID
npx wrangler secret put TURN_KEY_API_TOKEN
```
Then set `ONLINE.server` in js/config.js to the printed URL and merge (an empty `server` turns
the ONLINE screen into "isn't set up yet"). Deployed 2026-12-20 with John's yes, STUN only:
`https://platform-fighter-rooms.joscheffey.workers.dev`. A later `npx wrangler deploy` from
server/ updates it in place (rooms are per-code Durable Objects; no data to migrate).

## Tests

- tests/session.test.js: two sessions over fake links: hello, picks, host rules, a whole match
  at 100 ms / 120 ms jitter / 5% loss ending byte-identical, rematch, back to the pick, stale
  messages from the last match, version mismatch, leaving, going quiet, a guest rejecting bad data.
- tests/server.test.js: codes, RoomCore's seats and expiry, routing, the Worker's routes, Origin
  check, rate limits and TURN credentials, with fake bindings.
- By hand with `wrangler dev` and two Playwright Chromium pages (2026-12-20): create → link →
  join → pick → match over a real WebRTC data channel (`DIRECT`) and with `?rtc=0` (`VIA SERVER`),
  both 0 desyncs over 25 checksums; a full CPU-driven match, rematch, then the guest's tab closed
  ("Connection lost." after ~5 s); bad code, dead server; iPhone SE and 14 Pro landscape layouts.
  Not tested here: two real homes, TURN, Safari.
