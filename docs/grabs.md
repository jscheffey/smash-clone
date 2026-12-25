# Grabs and throws

Grab input, grab boxes, holding, mashing, pummels, the four throws, thrown-body hits, releases and per-character grab numbers. Read before touching grabs in combat.js or a character's grab/throw moves.

- **Grabs and throws** (rules in combat.js: `resolveGrabs`, `startGrabHold`, `applyThrow`,
  `syncGrabs`, `grabHoldOffset`; numbers in `COMBAT.grab*`/`pummelHitpause`/`bodyHit*` and the
  moves). Moveset slots `grab`, `pummel`, `fthrow`, `bthrow`, `uthrow`, `dthrow` (bthrow/uthrow/
  dthrow fall back to fthrow; no `grab` → shield + attack just shields).
  - **Input:** shield + attack on the ground (attack pressed while shield is held, or both on one
    step; from idle, run, shield) → the `grab` move. A running grab slides in on its momentum. In
    the air shield + attack is just the aerial.
  - **Grab move:** `grabbox: { x, y, w, h, frames }` instead of hitboxes (purple in the boxes
    view). After this frame's hits are applied, an active grab box overlapping a hurtbox catches:
    not intangible, invincible, in hitstun or already held; shields don't stop it. An attack that
    lands on the same frame wins (the grabber, or a victim launched by someone else, is in
    hitstun). A frozen grabber can't catch. Mutual grabs, or two grabbers equally close to one
    target, both whiff. A whiff plays out the move's `frames`.
  - **Holding:** grabber `grabbing` (`holding` = victim id), victim `grabbed` (`grabbedBy`),
    held at `grabHoldOffset` (front of the grabber's hurtbox + half the victim's hurtbox −
    `grabHoldOverlap`, lifted `grabHoldLift`; `character.grabHold: { x, lift }` overrides), never
    below the grabber's feet. A held fighter skips stage collision. The catch hauls it in rather
    than snapping it there (`pullX`/`pullY`, shrunk by `grabPull` a step), and the grabber keeps
    `grabSlide` of its speed. Juice Boy lifts whoever he holds off the floor (a bear hug). Hold time `grabTimer` =
    `grabHoldBase + percent × grabHoldPerPercent` (60 + 0.6×%), counted on unfrozen steps; every
    mash (a fresh attack/jump/special/shield press or a new direction) takes `grabMashFrames` (5)
    off. At 0 it escapes (not mid-throw): `grabescape`, the victim hops away, the grabber is in
    `landing` for `grabEscapeLag`.
  - **No regrabs:** thrown or wriggled free, nobody can catch a fighter again until `grabGuard` (45) frames after
    its hitstun ends. Before this, a well-timed down throw could be regrabbed until the KO (Pip on Juice Boy, 9 to 60 times).
    CPUs never down-throw, so no bot match showed it; tests/regrab.test.js tries every pairing.
  - **While holding:** attack → `pummel` (`pummelAt` frame: `damage`, `pummelHitpause`, no launch,
    event `pummel`; back to `grabbing` after). A *new* direction throws (▲ `uthrow`, ▼ `dthrow`,
    toward facing `fthrow`, away `bthrow`); a direction already held when the grab caught counts
    only once re-pressed. Throws: `release` frame, `swing: [[frame, xMul, dy]]` keyframes for the
    victim before it (a smooth path through them, js/curve.js, that arrives at full speed; xMul counts
    from where the thrower first faced, so −1 is behind), `turn` (the frame the thrower turns round),
    `sweep: { frames, speed }` (the swung body clubs bystanders: Juice Boy's giant swing), `hitpause`
    (0: the heave flows straight on into the flight), `floorBounce` (dthrow: a `bounce` event, `angle`
    is the rebound). Release = `applyThrow`: damage, `launchSpeed` with weight, angle, hitstun,
    hit-pause for both, event `throw` (shaped like `hit`, plus `move`).
  - **Thrown bodies:** a thrown fighter gets `bodyHit = { owner, frames, hitIds }` for
    `bodyHitFrames` (30) while flying ≥ `bodyHitMinSpeed` (7): its hurtbox hits other fighters
    (never itself or its thrower) once, damage `round(speed × 0.6)`, launch the way it flies,
    credited `by` the thrower (`hit` event has `body`). Then it bonks (keeps `bodyHitRecoil` of
    its vx) and stops being one. Shields block it. Generic: any code may set `fighter.bodyHit`,
    with `soft` numbers of its own (the breakable stages do, for launched fighters: [demolition.md](demolition.md), Bowling).
  - **Releases:** any hit on either fighter, a KO, respawn, `out`, or the grabber leaving the
    ground drops the link; `syncGrabs` frees the other (victim → `air`, grabber → `idle`/`air`).
    Links are ids, so `JSON.stringify(game)` works.
  - **Brawler numbers** (`node tools/numbers.js`): grab box 6–8, 32 frames. Pummel 2%. fthrow 8%,
    KOs 205% (151% near the edge). bthrow 11%, the KO throw: 121% mid-stage, 91% near the edge.
    uthrow 6%, straight up, +10 frames at 0% (uair juggles). dthrow 7%, floor bounce up and forward,
    +13 at 0%, +17 at 30% (combo starter). Neither up nor down throw KOs.
  - **Wind-ups:** a throw is a real heave, 18–40 frames to the release for Chud, Juice Boy and the
    Slugger, 10–18 for Pip and the Looksmaxxer. The frames after the release are what they were when
    throws were quicker, so what follows up from a throw is unchanged. Chud: shoulder throw, suplex,
    overhead toss, body slam. Juice Boy: overhead press, giant swing, belly pop, slam. The Slugger
    shoves or tosses them up one-handed and hits them with the bat.
  - **How it looks in 3D:** [presentation.md](presentation.md), "Grabs in 3D".
  - **Kettle**: a slow, wide hug (grab box 9–12, reaching 92 wu, 44 frames: very punishable),
    belly-bonk pummel 3%, heavy throws (fthrow 12%, bthrow 14% KOs a brawler at ~87%, uthrow
    10%, dthrow 10% squash-and-bounce). **Pip**: a quick snatch (4–5, reaching 41 wu, 22 frames),
    1% nibble, weak throws (4–6%) with ×1.15–1.4 hitstun: combo starters, never KOs a brawler.
  - **Rally:** a throw counts as an attack in the victim's rally (`${thrower}:${attackSeq}`; launch
    × rallyMul, no momentum bonus: the thrower is standing still); the thrown body's hit on a third
    fighter counts as that same throw (`bodyHit.key`). Being held isn't hitstun, so a rally usually
    resets during a grab and a throw starts a fresh one; the follow-ups count.
