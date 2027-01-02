# Online play: rooms, links and the room server

Up to four people in different homes play one match from a link. The rollback netcode itself is
[netplay.md](netplay.md); this file is everything around it: the room server, the connections,
the session between the pages, and the screens. Read before touching server/, js/online.js,
js/session.js or js/demolition/online.js.

## Who connects to whom

A star round the host (the page that made the room). Each guest has one WebRTC connection, to the
host; guests never connect to each other, so a guest only ever sees the host's IP address, and the
host sees every guest's. The host keeps the list of who is in and what they picked, and passes
everyone's inputs on to everyone else.

A **seat** is a place in the room (0 = host, 1-3 = guests). A match's **fighter slots** are the
people in seat order, then the CPUs. CPUs are part of the Game on every page, so they need no
messages.

## How a match gets going

1. The front page's **PLAY WITH FRIENDS**, or **Play online** on a stage's own menu, then **Create a room**. The page asks
   the room server for one (`POST /rooms` → `{ code, key }`) and shows the room: its 6-character code and **Copy link**. The
   link is `…/smash-clone/demolition.html?room=K7QX2M` (or `airport.html`). Links to the front page with a `?room=`, from
   before 2027, are sent on to the Demolition Site's.
2. A friend opens the link, reads the IP notice and presses **Join room**. (Nothing connects
   until they press it.) A code can also be typed on the same screen. Each guest is in the room as
   soon as their channel opens; more can come while others are picking.
3. Everyone picks a fighter and presses **Ready**; the list shows who is here and all picks live. Only the host can change
   the stage, the pace, what the empty places get (CPUs or nobody) and the CPUs' level.
4. When everyone is ready, the host presses **Start**. Every page builds the same Game.
5. The results: **Again** (starts when the host and everyone else have pressed it),
   **Change stage or fighter** (the host takes everyone back to the room; a guest's **Change fighter** goes alone and is in
   the next match), **Leave**.

The line at the top left reads `Ping 45 ms · direct` (or `via relay`, `via server`); yellow over 150 ms.
The host's is its slowest guest, the worst route. Notes about people coming and going go under it, never
over the fight.

## An evening in one room

A room made on `demolition.html` or `airport.html` can move between the two with everyone in it.
The host picks **Stage** on the room screen (after a match: **Change stage or fighter**); every page
loads the other stage where it is, and guests press Ready again. The link stays the same: whoever
opens it lands on the page it names and is taken to the stage in use.

- js/demolition/venues.js lists the stages (`PLACES`), builds an online match for the one in the
  start message (`onlineGame`) and stamps all of them together (`ROOM_BUILD`).
- `rules.place` carries it. Changing it takes back everybody's Ready, the host's too.
- Loading can hold a page up for seconds, so each says so (`setLoading`) and is given
  `ONLINE.loadingFor` before it counts as lost.
- A name (up to `ONLINE.nameLength` characters, optional, remembered on that computer) shows in
  place of P2 on the room screen, over the fighter, on the cards and in the results. It goes only to
  the others in the room, and never into a match report.
- The host counts who has won each match (`wins`); the room screen and the results show it. It lasts
  as long as the room, and a person who leaves loses theirs.

## Leaving, joining late, stalling

| What happens | What the others see |
|---|---|
| A guest leaves mid-match (menu, closed tab) | A CPU takes their fighter ("P3 left. A CPU plays on.", tagged CPU) and the match goes on. A closed tab says `bye`; one that just vanishes is noticed `ONLINE.goneAfter` (1.5 s) after the room server says so, with the others frozen until then |
| Someone's tab is in the background | Nothing: startLoop's `whileHidden` keeps it stepping without drawing, off a worker's timer (a page's own slow to one a second there). Their fighter stands still |
| A guest's page stops sending inputs (frozen, asleep) | After `ONLINE.dropAfter` of the host's steps (5 s) the host drops them the same way. They stay in the room and are in the next match |
| The host's page stops | The guests' line says they are waiting (`heldUp`: 'others' after 2 s, 'host' after 7 s). It carries on when the host comes back |
| Someone doesn't press Ready or Again | The host can **Start without them** (`canSkip`, `startWithout`): they sit it out and are marked away, and nobody waits for them until they press something. A guest dropped for stalling is away too |
| The host presses **Remove** by a name | "The host took you out of the room." The link still lets them back in |
| Nothing at all heard for `ONLINE.lostAfter` (5 s) | As if they left. A page that has said it is loading a stage gets `ONLINE.loadingFor` (60 s) |
| Every guest leaves mid-match | The host goes back to the room, which is still open |
| The host leaves or vanishes | The room is over: "The host left, so the room has closed." |
| Someone opens the link mid-match | They wait in the room and are in the next one |
| A fifth person | "That room is already full." |
| A guest on a different version | Turned away ("reload"); the room carries on |

**An old room server** (one that seats two; it sends no `v` in `welcome`) still works for one
host and one guest: the room shows one open place, a third person is told the room is full,
and the room ends when the guest leaves.

## The pieces

| File | What | Pure? |
|---|---|---|
| server/worker.js | the Worker's routes and the `Room` Durable Object | no (Workers runtime) |
| server/room.js | `RoomCore`: a room's rules (seats, key, expiry, what is passed on); `codeFrom` | yes |
| js/online.js | `RoomLink`: WebSocket to the room, one WebRTC connection per peer, data channels, relay fallback; `createRoom`, `cleanCode` | no (browser) |
| js/session.js | `OnlineSession`: hello/version check, who is here, picks, rules, CPUs, start, the NetPeer, drops, rematch, back, ping, lost; `onlineGameOptions`, `BUILD` | yes |
| js/demolition/online.js | `Lobby`: the room screen (`#rooms [data-view]`), and between session and link; main.js steps and draws the match | no |
| js/demolition/venues.js, match.js, js/airport/match.js | the stages a room can be on, the game for a 'start' message, the build stamps | yes |

### The session (js/session.js)

`new OnlineSession({ role: 'host' | 'guest', character, rules, makeGame, build })`. `makeGame(spec)` builds the match
(without one: a plain match on the bare stage, for tests), `build` is the stamp both ends must share, and the rules carry a
`pace` and a `place`, plain words that go out with the start message. The host calls `open()` once
it is in the room and `join(seat, now)` when a guest's channel opens; a guest calls
`setSeat(seat, capacity)` and `begin(now)`. The two ends of a channel don't open at the same
moment, so a `hello` that arrives first does the same as `join` / `begin`. Then
`receive(seat, ch, msg, now)` for each message, `gone(seat)` when a channel closes,
`update(now)` a few times a second (every 250 ms, also in a background tab) and
`step(input)` every real step while a match is on. Send what `drain()` returns
(`{ to: seat, ch, msg }`); react to `takeNotes()` (`lobby`, `start`, `back`, `gone`, `dropped`,
`alone`, `kick`, `refused`, `lost`, `mismatch`).

Messages (all JSON):
- `ctl`, guest → host: `hello { build, role }`, `pick { character, name, ready }`, `again`, `back`, `bye`.
- `ctl`, host → guest: `hello { build, role, seat, capacity }`, `lobby { people, cpus, rules,
  playing }` (the whole list, after any change), `start { n, seed, players, level, pace, place }`,
  `gone { slot }`, `dropped`, `back`, `bye`.
- `ctl`, both ways: `ping { at }` / `pong { at }`, `loading { on }`.
- `net`: `{ t: 'net', m, d }`: a NetPeer message `d` for match `m`. Messages for another match
  number are dropped, so a late one from the last match can't reach the next.

`BUILD` is a hash of `ONLINE.protocol` and every tunable the simulation reads (CHARACTERS,
COMBAT, MECHANICS, MATCH, NETPLAY, PROJECTILES, GADGETS, CPU and CPU_LEVELS), to which the stages add their own
(`ROOM_BUILD`, js/demolition/venues.js). Pages with different builds refuse to play. It does not see code changes outside
config.js: **bump `ONLINE.protocol` when a change to the simulation's code (not its numbers)
would make two versions disagree**, or when the messages change.

A guest trusts nothing: unknown characters, stages, paces or levels in `lobby` / `start` are
replaced or ignored (tests/session.test.js). What a fighter is called on the screen ('You', a typed name, 'CPU' for a taken-over
one) goes to the HUD, never on the fighter: that is simulation state.

### The transport (js/online.js)

- `RoomLink.connect({ code, role, key })` opens `wss://<server>/rooms/CODE?role=…`.
- ICE servers come from `GET /ice` (STUN, plus TURN credentials when the server has a TURN key);
  if that fails, Cloudflare's and Google's free STUN.
- Each peer connection has its own two data channels, `ctl` (reliable, in order) and `net`
  (unordered, no retransmits), and its own fallback: if they aren't open `ONLINE.rtcTimeout`
  (8 s) after both are in the room, or the direct route dies later, that peer's messages go
  through the room's WebSocket instead (`via server`). `net` messages are then batched every
  `ONLINE.relayBatch` (3) steps, keeping only the newest input message.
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
- Each room has four seats. The host's (0) is taken once and needs the key, so nobody can take
  it before its creator. A guest's (1-3) is free again when its guest leaves (a reload, say).
- Once a host and a guest have been in and everyone has left, the room is spent. A room nobody
  joins closes after 15 minutes; any room after 6 hours.
- Only `signal` (the handshake), `relay` and the host's `kick` are acted on, up to 256 KB each. A
  guest's messages only ever go to the host; the host names the guest (`to`). The server sends
  `welcome { v: 2, role, seat, peers }` and `peer { on, seat }`.
- Only pages from `ALLOWED_ORIGINS` (wrangler.toml: the Pages site and localhost:8000) may call
  it. Per-IP rate limits (Workers rate-limiting binding, per Cloudflare location): 10 rooms a
  minute (`CREATE_LIMIT`) and 40 joins or ICE requests a minute (`JOIN_LIMIT`), so codes can't be
  guessed by brute force.
- Refusals arrive as `{ t: 'error', reason }` on an accepted-then-closed WebSocket (browsers
  hide the status of a refused upgrade): `not-found`, `full`, `expired`, `rate`, `origin`.

Cost: $0 on the free plan. A match on direct channels uses a handful of Durable Object requests
(create, the joins, the handshakes at 1/20 of a request a message). Only the relay fallback sends
game traffic through it: ~20 messages a second from each relayed guest and as many back, each 1/20
of a request incoming, so 100,000 requests a day is many hours of relayed play. TURN (if set up)
is free up to 1,000 GB a month; a four-player match is about 2-3 MB of the host's upload.

### Running it locally

```
cd server && npx wrangler dev --port 8787        # needs Node; wrangler is fetched by npx, not committed
python3 -m http.server 8000                       # in the repo root, another terminal
open "http://localhost:8000/demolition.html?online=1&server=http://127.0.0.1:8787"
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
Then set `ONLINE.server` in js/config.js to the printed URL and merge. Deployed 2026-12-20 with John's yes, STUN only:
`https://platform-fighter-rooms.joscheffey.workers.dev`. A later `npx wrangler deploy` from
server/ updates it in place (rooms are per-code Durable Objects; no data to migrate). The four-seat
server was deployed 2026-12-23 with John's yes (version `c44742a0`; `npx wrangler rollback
c4f364f7-c4ea-47a0-bb7b-2e511c1620da` puts the two-seat one back) and checked from four Chromium
pages on the live site: all four in one match, a fifth refused, a leaver taken over, 0 desyncs.

## Tests

- tests/session.test.js: sessions over fake links: hello (including one that beats the other
  end's "open"), picks, names, wins, a change of stage and slow loading, host rules, CPUs, a whole match at 100 ms / 120 ms jitter / 5% loss ending
  byte-identical, four people, rematch, a late joiner, a leaver and a frozen tab, everyone
  leaving, an old two-seat server, version mismatch, leaving, going quiet, a guest rejecting bad
  data.
- tests/server.test.js: codes, RoomCore's seats and expiry, routing, a fake Durable Object seating
  four, the Worker's routes, Origin check, rate limits and TURN credentials.
- By hand with `wrangler dev` and Playwright Chromium (2026-12-23): four pages from one link over
  real data channels, with 40 ms + 30 ms jitter and 3% loss added to every send: a whole match, 0
  desyncs, no stalls, rematch; a fifth refused; a guest vanishing and one closing the tab; the
  host leaving; `?rtc=0`; the new page against the old two-seat server. (That was the 2D game's page of then; the rooms of the
  two stages have been gone through the same way since.) Not tested: separate homes, TURN, Safari, a real phone.
  A slow machine slows everyone, since all simulate every frame.
