# Simulation model

The fixed-step loop, units, players, stages, one step's order, fighter states, movement, ledges, collision and match rules (stocks, clock, overtime). Read before touching fighter.js, game.js, stage.js or loop.js.

- **Fixed 60 Hz.** `FixedStepper` converts rAF time into whole 1/60 s steps (gaps over 100 ms are
  clamped, and a 1 ms slop absorbs vsync jitter). The renderer interpolates each fighter from
  `prevX/prevY` to `x/y` by `alpha`. Gameplay never uses elapsed real time.
  - **Screens it follows.** By the clock alone a 60 Hz screen always shows the state *before* the newest
    one: the step runs as its time comes up, and `alpha` is then about 0. So while pictures come steadily at
    60, 120 or 240 Hz (`LOOP.rates`: one, two or four a step; how steady: `LOOP.steady`/`unsteady`) the stepper
    counts pictures instead (`rate`, `shown`): one step to every so many, and `alpha` is 1 at the last of
    them. A press is on screen a picture sooner. Every other screen (75, 144 Hz, or one that stutters) goes by
    the clock as before, with no jump on the way over. Online matches always do (`follow` is false while
    `whileHidden()` is true): they have to keep the same time as other people's.
- **Units:** distance in world units (wu), time in frames, speed in wu/frame. +y is down. The
  origin is the centre of the main platform's top. A fighter's `(x, y)` is its feet.
- **Players.** `new Game({ lineup: [{ kind: 'player' | 'cpu' | 'dummy', character?, level? }, …] })`: one to four
  places (`seats` for more: everybody standing behind the menu). The game's own matches are all made that way
  (js/demolition/match.js, js/airport/match.js). Ids are `p1…p4`, `cpu1…cpu4` or `dummy` by place, and `game.players`
  is how many of them are people. `fighter.slot` is the place, and the colour of the ring underfoot, the tag and the card
  (`SLOT_COLORS` in demolition/fighters.js, `COLOURS` in hud.js: red, blue, yellow, green); what they wear is the
  character's. A CPU fights the closest other fighter still in ([cpu.md](cpu.md)), and CPU number i has the seed
  `cpuSeed + i × 7919`. Tests and tools have a shorter way for one or two: `players` 1 (the default: a player and an
  `opponent`, `'dummy'` or `'cpu'`), 2 (`p1`, `p2`) or 0 (two CPUs).
- **Stages.** A stage is an object: `solids`, `platforms`, `byId`, `ledges`, where people start (`spawn`, `dummySpawn`,
  `duelSpawns`, `crowdSpawns` for three and four; `spawnsFor(stage, n)`) and come back (`respawn`), the `blastZone`, and the box
  the `camera` stays in. One on which things happen also has `inputs(game, frames)` (takes the presses meant for what can be
  picked up), `step(game, events)` and `adjustCpu(brain, self, target, want)`, and keeps its state in plain data on
  `game.site`. The two people play on are demolition/site.js ([demolition.md](demolition.md)) and airport/gate.js
  ([airport.md](airport.md)). `createStage()` in stage.js is a bare one, a floor of ±360 and two platforms 140 up: the
  default of `new Game()`, for tests and for the tools that work out numbers.
- **One step:** each player's `InputState.sample()` → `game.step(frames)` → the view reads `game.events` for what is seen and
  heard. Within `game.step`: every CPU makes up its mind, all from the same state → `stage.inputs` → fighters step (and whoever
  wriggled free shoves) → existing projectiles step → new projectiles from `fighter.spawns` → gadgets (js/gadgets.js: Napoleon's
  hat and cannon, only if someone has them; then js/spacetime.js: the Professor's holes, slow time, pulls and collapse) →
  supers (js/supers.js) → `resolveGrabs` (escapes, pummels, held fighters placed, throws released) → blast zone (`ko` event, then
  respawn, or out) → is it over → `resolveHits(fighters, events, combat, projectiles)` (then grab catches and `syncGrabs`) →
  dead projectiles removed → `stage.step`, which reads this step's events and breaks what they say.
- **Fighter states:** `idle`, `run`, `duck`, `jumpsquat`, `air`, `attack`, `landing`, `helpless`,
  `hitstun`, `shield`, `roll`, `airdodge`, `ledge`, `ledgeclimb`, `grabbing`, `grabbed` (see [grabs.md](grabs.md)). `stateFrame` counts frames in the current state. A timed
  state (`attack`, `landing`, `hitstun`, `roll`, `airdodge`) that ends hands over *before* that
  frame's state logic runs, so there are no dead frames. (A super that waits, holds or hovers stands still on its frame:
  `superHeld` counts meanwhile, `charging` says so; [supers.md](supers.md).) Physics constants and frame data are per
  character, in `CHARACTERS` in `config.js` (see [characters.md](characters.md)).
  - **Tight on the ground, floaty by choice** (John, 2026-12-25: "Movement should feel tight and responsive
    and natural"; he also asked for floaty jumps, 2026-12-19). All of it is `walk`, `updateAir` and `drift` in
    fighter.js, and numbers per character:
    - *Stopping* (nothing held): `stopFriction` (Chud 1.9, Juice Boy 1.15: the heavy take a moment longer).
      A full run stops in 4 or 5 frames and about 10 wu at the demolition site's slower pace; it was 7 to 9 frames
      and 15 to 25 wu. `groundFriction` is only for sliding: in a move, behind a shield, ducked, struck.
    - *Turning round at a run*: `turnAccel` (3.8), and the moment that has it standing, off the other way at
      `turnBurst` (0.6) × `runSpeed`: 90% of full speed after 4 or 5 frames, where it was 8 or 9.
    - *Letting go in the air*: `airStop` (0.45) pulls it up in about 10 frames. `airFriction` (0.1) is left for
      moves, for whoever has been sent flying (`launched`, until they land, jump or drop through), and above air speed.
    - *Coming down*: from a jump of its own, with jump let go and a floor under it, gravity is ×`dropGravity`
      (1.5) and the fall at most ×`dropSpeed` (1.1). **Holding jump floats** down as ever. Never over a hole, nor
      after a blow, so getting back to the stage is no harder (`comingDown`).
    - A plain landing (`landing` for up to `landFrames`) runs straight on or stops, as the way held says; only a
      move's landing lag, and a landing with ▼ held, skid.
    - Something that drags at a grounded fighter (the Professor's well) sets `pulled` for the step, and it
      can't dig in against that.
  - **Jumps** (brawler: gravity 0.42, maxFallSpeed 8, fastFallSpeed 13, airSpeed 6). Measured by
    `node tools/numbers.js`: full hop 208 wu, 66 frames airborne (1.1 s) with jump held, 62 let go at the top; short
    hop 88 wu, 37 frames; double jump 177 wu; a full hop fast-fallen at the peak lands after 47 frames.
    Side platforms are 140 wu up: a full hop reaches them, a short hop doesn't.
  - Jumpsquat is 3 frames (4 for the two heavy ones). Let go before it ends, or up to `tapFrames` (2) frames after
    leaving the ground (`fighter.tapFrames`: the rise is cut to what a short hop's would be), it is a short hop,
    otherwise a full one: a quick tap is one however late in the crouch it ends.
  - **Short-hop aerial:** attack pressed with jump (the same frame, or up to `jumpAttackWindow` (1)
    frame into jumpsquat) forces a short hop and starts the aerial on the takeoff frame, aimed by
    the direction held then (`fighter.hopAttack`): with ▲ it is the up aerial. Without a jump, ▲ + attack is the up strong.
    An attack pressed later in jumpsquat keeps the old behaviour (buffered; full hop if held).
  - **Coyote time:** walking, running or sliding off an edge (from `idle`, `run` or `landing`)
    gives `coyoteFrames` (4) frames (`fighter.coyote`) in which a jump press is still the ground
    jump: an instant full hop that keeps the double jump (event `jump` with `coyote: true`). Not
    after a jump, a drop-through, a roll or a launch.
  - **Run-start burst:** the first `run` frame from a standstill sets the speed to `runBurst`
    (0.7) × `runSpeed` toward the held direction, then `runAccel` takes it the rest of the way
    (full speed in 3–4 frames for every character).
  - Press to response (tests/response.test.js, through `InputState` like the page): attack,
    special and shield change state on the press step, the run moves on it, jump enters
    jumpsquat on it and leaves the ground `jumpsquatFrames` later; a move's first hitbox is out
    on its startup frame.
  - One air jump (the double jump), restored on landing. Walking off an edge keeps it.
  - Jump, attack, special and shield presses are buffered for `inputBufferFrames` (7). Buffers don't run down
    during hit-pause or `landing`, so a press made during landing lag comes out on the first free frame.
    An attack or special remembers the direction it was pressed with (`aimX`, `aimY`; `aim`): let go
    of before the move can start, it still counts, unless another one is held by then.
  - A *fresh* down press while standing on a pass-through platform drops through it. Holding down
    does not. A buffered attack beats the drop (down + attack is the down strong).
  - **Duck** (`duck`; `ducks`, `ducked` in fighter.js): ▼ held on the ground. John, 2027-01-02: "let make down be duck
    like in smash (also so you can t-bag)". So it is down on the press and up on the step it is let go, with nothing to wait for
    either way; the shortest tap stays down `duckLeast` (4) steps, or it would not be seen, unless a way is held.
    - After `duckFrames` (2) the hurtbox is `duckHeight` (0.65) of its height, feet where they were: as low as the fighters
      are drawn. What is thrown goes over it at some distances (Chud's ball, the Slugger's fungo, the Professor's note), and so do
      the wrecking ball higher up its swing and Juice Boy's jab and strongs over Napoleon. Low strongs and grabs never miss it.
    - Out of a run it slides to a stop on `groundFriction` (20 to 35 wu), facing the way it went. ◀ ▶ do nothing down there.
    - Jump, attack (the down strong), special, shield, grab and super come straight out of it, on the press.
    - On a drop-through platform a fresh press still drops; held through the landing, it ducks there.
    - Whoever has something, or somebody, over their head stands: ▼ + attack throws it down.
    - Left out on purpose: crouch cancelling (a ducked fighter is launched like any other) and crawling. CPUs don't duck ([cpu.md](cpu.md)).
  - **Fast-fall:** in `air`, an aerial `attack` or `helpless`, a fresh down press while `vy >= 0`
    sets `fastFalling`: vy becomes `fastFallSpeed`, which is also the fall cap. Pressed up to
    `inputBufferFrames` before the top of the jump it waits for it (`downBuffer`; a ▼ attack uses it up).
    Cleared by landing, a double jump or a hit. Event `fastfall`.
  - **Landing lag:** touching down from `air`/`airdodge` → `landing` for `landFrames` (2); during
    an aerial or air special → the move's `landingLag` (or `onLand` starts another move); from
    `helpless` → `helplessLandFrames` (12). `landing` takes no actions; `fighter.landingFrames` is
    its length.
  - **Helpless:** a move with `helpless: true` that ends in the air leaves the fighter `helpless`:
    drift and fast-fall only (no jump, attack, special or dodge) until it lands.
  - Attack and special pick a move by direction: see "Moveset" in [characters.md](characters.md).
  - **Hitstun** ignores all input except a held direction in the air, which flails (see
    "Signature mechanics" in [combat.md](combat.md)). The fighter falls under normal gravity and air friction, or
    slides to a stop under ground friction. Landing and skidding off an edge keep it in hitstun.
  - **Bounces.** A fighter in hitstun that hits a floor, platform top, wall or ceiling at
    `COMBAT.bounceMinSpeed` or faster (along the surface's normal) bounces: that speed reverses
    and is scaled by `bounceRestitution`, the speed along the surface by `bounceKeep`. It stays
    airborne and in hitstun, and emits a `bounce` event (`nx`, `ny`: the surface normal;
    `strength`). Slower impacts land (and skid) as normal. Each bounce is lower, so it settles.
    It ends after `hitstunFrames`, counted once the hit-pause is over. A jump or attack pressed
    near the end of hitstun is buffered as usual and acts on the first free frame.
  - **Snap:** the first steps of a hard launch (`applyHit({ snap })`, [combat.md](combat.md)) go by two at a time
    (`flyOn`): the same path and the same end, sooner. A bounce, a splat or the end of hitstun ends it.
  - **Hit-pause** (`hitpause > 0`) freezes a fighter completely: position, `stateFrame` and timers.
    Presses still fill the buffers, and the buffers don't run down while frozen. `frozen` records
    that the latest step was spent frozen. `resolveHits` checks it rather than `hitpause`, which
    is already 0 on the last frozen step.
- **Ledges** (`stage.ledges`: `{ id, x, y, side, surfaceId }`, the main solid's top corners;
  `side` points off stage). Numbers per character (`ledge*` in `CHARACTERS`, defaults in
  `LEDGE_DEFAULTS` in fighter.js):
  - **Auto grab** (`checkLedgeGrab`, after collision): in `air` or `helpless` (not hitstun,
    attacks or dodges), falling (`vy >= 0`), outside the stage, facing the ledge (helpless: either
    way), not in `ledgeRegrab`, and the ledge point inside the grab box. The grab box is in ECB units
    (`ledgeGrabScale` × ecbWidth/ecbHeight; brawler: centre (12, −84), 54 × 48, so the feet are
    60–108 below the edge) so other body sizes scale; an absolute `ledgeGrab` overrides it
    (`fighter.ledgeGrabBox`, `ledgeGrabRect()`). It snaps to `ledge` hanging just outside the wall
    with the feet `ledgeHang` × ecbHeight below the edge, facing in; restores the air jump and air
    dodge and clears helpless/fast-fall. Event `ledgegrab` (`ledge`, `side`, `fresh`).
  - **One fighter per ledge:** a ledge someone hangs on can't be grabbed; on the same step the
    lower slot wins. Game passes a `ledgesTaken` Set to `fighter.step(input, stage, ledgesTaken)`;
    a standalone Fighter ignores occupancy.
  - **Anti-stall:** a grab is intangible for `ledgeIntangible` (40) frames only if `ledgeFresh`
    (set by being grounded, being hit or respawning, cleared by a grab). Letting go, a ledge jump or
    the auto drop after `ledgeHangMax` (150) start `ledgeRegrab` (30 frames) with no grab.
  - **Options** after `ledgeActDelay` (6) frames (presses made earlier stay buffered): jump →
    ledge jump (straight up, `ledgeJumpVelocity`), attack →
    the `ledgeAttack` moveset slot from standing on the edge (brawler: a sweep, move-level
    `intangible: [0, 14]`; without one, attack climbs), ▼ or away → let go (`ledgedrop`), ▲ held or
    toward the stage → `ledgeclimb` (`ledgeClimbFrames` 20: up the wall, then in onto the edge,
    intangible for `ledgeClimbIntangible` 14; ends idle). Event `ledgeclimb` (`attack: true` for
    the getup attack). Special/shield presses are eaten. A hit knocks it off.
  - A move may have `intangible: [start, end)` (fighter.intangible covers it).
- **Collision:** one environment collision box (ECB; the brawler's is 30×80 wu, narrower than the ~40 wu drawn body)
  against axis-aligned solids (blocked from every side) and one-way platforms (landed on only when
  the feet cross the top while moving down). X is resolved before Y. A grounded fighter stays
  supported while its ECB overlaps the ground surface horizontally. Fighters pass through each
  other; attacks use the hurtbox, not the ECB. `land` events carry `surfaceId` and `speed` (vy at touchdown).
- **Match rules** (game.js options, all off in a bare `new Game()`, which is endless; the stages pass theirs, `RULES` in
  js/demolition/match.js and js/airport/match.js, which are `MATCH` from config.js but for how far the squeeze goes; practice turns them off):
  - `stocks`: lives each (`MATCH.stocks` 2). Leaving the blast zone on any side costs one (`ko` event carries
    `stocks`). At 0 the fighter is `out`: no longer stepped, drawn or hittable. When one fighter or
    none is left, `game.phase` becomes `'over'`, `game.winner` is its id (null = draw, both out on
    one step), `game.overFrame` is set and a `gameover` event goes out. The winner keeps playing.
  - They come back at `stage.respawn`, or 190 below the top edge if overtime has brought that lower: far enough in
    that a double jump (177 at most) doesn't cost the next life too.
  - `invincibleFrames`: respawn invincibility (`fighter.invincible`, 150 = 2.5 s). Hitboxes pass
    through; it counts down only on unfrozen steps and ends early when the fighter attacks.
  - `countdownFrames`: `phase` is `'countdown'` first and every fighter (CPUs too) gets `NO_INPUT`;
    a `go` event marks the start.
  - `game.clock`: frames of play since GO (not the countdown; stops when over). The HUD shows it
    as m:ss, on red and with OVERTIME beside it once the squeeze starts.
  - **Overtime squeeze** (`squeezeStart`, `squeezeFrames`, `squeezeMin`, `squeezeLaunch`; stock
    matches only, `game.squeeze` is null otherwise): from clock `squeezeStart` (2880 = 48 s) the
    current blast zone `game.blastZone` moves linearly from `stage.blastZone` (unchanged) to
    `squeezeMin` (±500, top −420, bottom 340 on the Demolition Site) over `squeezeFrames` (540 = 9 s; at the slower
    pace it starts at 66 s and takes 10, js/demolition/pace.js)
    (`Game.squeezedZone(orig, min, t)`, `game.squeezeT`, `game.squeezing`), and knockback growth
    rises to × `squeezeLaunch` (1.75; it was 5 and did nearly all the killing, see the CRO report)
    via `game.hitCombat()` (`game.launchBoost` is the multiplier now). Event `squeeze` when it starts. The
    picture goes darker and pulses slowly (js/demolition/view.js) and the music speeds up; the edges themselves aren't drawn.
  - js/demolition/main.js plays the first `MATCH.slowMoFrames` after the final KO at half speed (it skips every
    other step; the simulation itself is unchanged), then shows the results after
    `resultsDelayFrames`. A rematch is a new Game with the next CPU seed.
- `runPhase`, `landTimer`, `doubleJumpTimer` and `respawnTimer` on `Fighter` are cosmetic. Only
  the renderer reads them; gameplay logic must not.
