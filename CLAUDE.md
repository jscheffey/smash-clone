# CLAUDE.md

## What this is

A browser platform fighter (working title "Platform Fighter"). Vanilla JavaScript ES modules and
Canvas 2D, served as static files from the repo root by GitHub Pages:
https://jscheffey.github.io/smash-clone/ (Pages deploys the `main` branch, root folder).

Hard rules:
- **No build step.** No bundler, transpiler, npm dependencies or CDN scripts. The files in the repo
  are exactly what ships. `package.json` exists only for `"type": "module"` and `npm test`.
- **Relative URLs only** (`./js/main.js`, never `/js/main.js`): the site is served under `/smash-clone/`.
- **Keep `.nojekyll`**: it makes Pages serve the files as-is.
- **Original content only.** Characters, stages, names, art and sound must be our own. Don't copy or
  imitate another game's characters, stages, logos, music or look. All art is currently drawn
  from canvas primitives; there are no image assets.

**Design direction:** fun, arcade-like play with ragdoll, slapstick physics. It is not trying to
copy Smash or be realistic. Prefer big launches, bounces, floppy bodies and comic hit effects over
competitive-fighter systems (DI, techs, frame-perfect options are low priority).

## Run, test, debug

- Serve: `python3 -m http.server 8000` and open http://localhost:8000. ES modules don't load from `file://`.
- Test: `npm test` (runs `node --test`, Node 20+). Tests live in `tests/` and cover the pure modules.
- `?debug` or the backquote key opens the debug overlay: render fps, sim steps/s (should read 60),
  each fighter's state, percent, hit-pause, position and velocity, the player's buffers, and the
  collision boxes, surfaces and camera box drawn over the game.
- `?boxes` or the H key (on touch, the small top-right button) shows hitboxes (red) and hurtboxes
  (blue). It's a view setting, `renderer.showBoxes`, set with `__game.setBoxes(on)`. It isn't
  simulation state.
- `?touch=1` shows the on-screen controls on desktop (the mouse can press them); `?touch=0` hides them.
- The page opens on the title screen. These flags skip it: `?menu=0` starts a match vs the CPU,
  `?cpu=0` starts training against the dummy, `?players=2` starts a two-player match.
- In a match the 2 key switches between one and two players (restarting the match); on the title
  screen it starts two players. Esc (on touch, the top-left ☰ button) goes back to the title.
  `__game.startMatch('cpu' | '2p' | 'training')`, `__game.showMenu()`; `__game.setPlayers(n)` still works.
- `?mute` starts with sound off; M (or the speaker toggle on touch) mutes and unmutes, remembered in
  `localStorage`.
- `window.__game` is `{ game, input, inputs, renderer, sound, loop, debug, setBoxes, setPlayers, setMuted, startMatch, showMenu }` (`input`
  is player 1's `InputState`, `inputs` has one per player). `__game.loop.stop()` freezes
  the loop so you can call `game.step(frame)` by hand and then `renderer.draw(game, 1)`, which is
  handy for frame-exact screenshots. `game.step(frame)` drives player 1 only. For scripted
  fights, pass one InputFrame per fighter in slot order: `game.step([p1Frame, p2Frame])` (`NO_INPUT` from
  input.js is "nothing pressed").

## Layout

```
index.html            canvas, touch-control DOM, title and winner screens, keyboard hint, debug readout, rotate prompt
style.css             full-screen layout, touch buttons (sizes/positions), safe-area insets
manifest.webmanifest  Add to Home Screen: fullscreen, landscape
js/main.js     entry point: screens (title → match → winner → rematch), resize/DPR, URL flags, view keys, window.__game
js/loop.js     FixedStepper (pure accumulator) + startLoop (requestAnimationFrame driver)
js/config.js   every tunable: physics, moves, combat rules, key bindings, loop and render settings
js/input.js    InputState (pure), NO_INPUT, keyboard listeners
js/touch.js    on-screen buttons and tap toggles
js/stage.js    stage geometry, spawn points, respawn, blast zone, camera box (pure)
js/fighter.js  Fighter: state machine, movement, stage collision, hurtbox/hitbox, hit reactions (pure)
js/combat.js   hit resolution: hitboxes vs hurtboxes, damage, launch, hitstun, hit-pause (pure)
js/cpu.js      CpuController: rule-based CPU that outputs an InputFrame per step (pure)
js/game.js     Game: stage + fighters (player + CPU or dummy, or 2 players), step, stocks/KO/respawn, countdown, winner, hits, events (pure)
js/render.js   Renderer: camera fit, screen shake, background, stage, fighters (upright or ragdoll),
               effects (sparks, comic words, bounce puffs, KO flare), box view, name tags, HUD
               cards, countdown/GAME! banner, respawn bubble, off-screen marker
js/ragdoll.js  Ragdoll: cosmetic tumbling torso + floppy limbs and scarf for launched fighters
js/sound.js    Sound: Web Audio sound effects synthesised from oscillators and noise, one per event type
js/debug.js    DebugOverlay
tests/sim.test.js      movement, collision, buffers, determinism
tests/cpu.test.js      CPU movement, attacks, recovery, determinism
tests/combat.test.js   hits, knockback, hitstun, hit-pause, trades, the dummy, bounces, KO events
tests/ragdoll.test.js  ragdoll start, spin, limb lengths, lying flat, standing up, determinism
tests/players.test.js  two-player mode: spawns, per-player input, hits between players, key bindings
tests/characters.test.js  data-driven characters, self-hits, same-frame hits on one victim
tests/match.test.js    stocks, four-sided blast zone, respawn invincibility, countdown, winner, draw
tests/defense.test.js  shield, shield hits and breaks, roll, air dodge, intangibility, lying-flat hurtbox
```

**Pure modules** (stage, fighter, combat, game, input's `InputState`, loop's `FixedStepper`, config)
must not touch the DOM, timers, `Date`, `performance` or `Math.random`. They run in Node tests and
must stay deterministic: the same inputs always give the same state, which keeps replays and
rollback netcode possible later. Rendering reads simulation state and never writes it.

## Simulation model

- **Fixed 60 Hz.** `FixedStepper` converts rAF time into whole 1/60 s steps (gaps over 100 ms are
  clamped, and a 1 ms slop absorbs vsync jitter). The renderer interpolates each fighter from
  `prevX/prevY` to `x/y` by `alpha`. Gameplay never uses elapsed real time.
- **Units:** distance in world units (wu), time in frames, speed in wu/frame. +y is down. The
  origin is the centre of the main platform's top. A fighter's `(x, y)` is its feet.
- **Players.** `new Game({ players })`: 1 (default) is player + an `opponent` (`'dummy'` by default,
  `'cpu'` in the page, see "CPU opponent" below), 2 is ids `p1`/`p2`
  at `stage.duelSpawns` (x ∓160, facing each other), both `kind: 'player'`. `fighter.slot` is its
  index in `game.fighters`; the renderer picks colours by it (P2 is light blue) and by kind (the CPU
  is mint).
- **One step:** each player's `InputState.sample()` → `game.step(frames)` → every `fighter.step(input, stage)` →
  blast-zone check (`ko` event, then respawn) → `resolveHits` (combat.js) → `game.events` →
  `renderer.addEvents(events, frame, game)` for effects, screen shake and one ragdoll step.
- **Fighter states:** `idle`, `run`, `jumpsquat`, `air`, `attack`, `hitstun`, `shield`, `roll`,
  `airdodge`. `stateFrame` counts frames in the current state. A timed state (`attack`, `hitstun`,
  `roll`, `airdodge`) that ends hands over *before* that frame's state logic runs, so there are no
  dead frames. Physics constants and frame data are per character, in `CHARACTERS` in `config.js`
  (see "Characters" under Combat).
  - Jumpsquat is 4 frames. If jump is still held when it ends, the fighter does a full hop
    (~168 wu); otherwise a short hop (~74 wu). Side platforms are 140 wu up.
  - One air jump (the double jump), restored on landing. Walking off an edge keeps it.
  - Jump and attack presses are buffered for 5 frames.
  - A *fresh* down press while standing on a pass-through platform drops through it. Holding down
    does not.
  - Attack does the moveset's ground move (the jab) on the ground and its air move (the neutral
    aerial) in the air. Landing cancels an aerial; there is no landing lag yet.
  - **Hitstun** ignores all input. The fighter falls under normal gravity and air friction, or
    slides to a stop under ground friction. Landing and skidding off an edge keep it in hitstun.
  - **Bounces.** A fighter in hitstun that hits a floor, platform top, wall or ceiling at
    `COMBAT.bounceMinSpeed` or faster (along the surface's normal) bounces: that speed reverses
    and is scaled by `bounceRestitution`, the speed along the surface by `bounceKeep`. It stays
    airborne and in hitstun, and emits a `bounce` event (`nx`, `ny`: the surface normal;
    `strength`). Slower impacts land (and skid) as normal. Each bounce is lower, so it settles.
    It ends after `hitstunFrames`, counted once the hit-pause is over. A jump or attack pressed
    near the end of hitstun is buffered as usual and acts on the first free frame.
  - **Hit-pause** (`hitpause > 0`) freezes a fighter completely: position, `stateFrame` and timers.
    Presses still fill the buffers, and the buffers don't run down while frozen. `frozen` records
    that the latest step was spent frozen. `resolveHits` checks it rather than `hitpause`, which
    is already 0 on the last frozen step.
- **Collision:** one environment collision box (ECB, 30×80 wu, narrower than the ~40 wu drawn body)
  against axis-aligned solids (blocked from every side) and one-way platforms (landed on only when
  the feet cross the top while moving down). X is resolved before Y. A grounded fighter stays
  supported while its ECB overlaps the ground surface horizontally. Fighters pass through each
  other; attacks use the hurtbox, not the ECB.
- **Match rules** (game.js options, all off in a bare `new Game()`, which is endless training; the
  page passes `MATCH` from config.js for VS CPU and 2 players, not for training):
  - `stocks`: lives each (3). Leaving the blast zone on any side costs one (`ko` event carries
    `stocks`). At 0 the fighter is `out`: no longer stepped, drawn or hittable. When one fighter or
    none is left, `game.phase` becomes `'over'`, `game.winner` is its id (null = draw, both out on
    one step), `game.overFrame` is set and a `gameover` event goes out. The winner keeps playing.
  - `invincibleFrames`: respawn invincibility (`fighter.invincible`, 150 = 2.5 s). Hitboxes pass
    through; it counts down only on unfrozen steps and ends early when the fighter attacks.
  - `countdownFrames`: `phase` is `'countdown'` first and every fighter (CPUs too) gets `NO_INPUT`;
    a `go` event marks the start.
  - main.js plays the last `MATCH.slowMoFrames` after the final KO at half speed (it skips every
    other step; the simulation itself is unchanged), then shows the winner screen after
    `resultsDelayFrames`. Rematch builds a new Game with the next CPU seed.
- `runPhase`, `landTimer`, `doubleJumpTimer` and `respawnTimer` on `Fighter` are cosmetic. Only
  the renderer reads them; gameplay logic must not.

## Combat

Tuning is editing numbers in `config.js`; combat.js holds only the rules.

- **Characters.** `CHARACTERS` in config.js holds one entry per character, and the entry is all
  that makes it play differently: physics stats, `hurtbox`, `moveset` and `moves`. There is one so
  far, `brawler` (`DEFAULT_CHARACTER`). `FIGHTER` and `MOVES` are aliases for its entry and its
  moves. A new character is mostly new numbers: `makeCharacter(base, changes)` copies a character
  and changes only the listed stats and move fields (`{ moves: { jab: { damage: 5 } } }`).
  `new Game({ characters: ['brawler', heavy] })` picks each slot's character by name or object;
  `new Fighter({ character })` does the same for one fighter. `fighter.p` is its character
  (shared, read-only), `fighter.moves` its moves. There is no character select or per-character
  look yet: the renderer still colours by slot and kind.
- **Moves**, one object per move in a character's `moves`:
  - `damage`: percent added to the victim.
  - `baseKnockback`, `knockbackGrowth`: launch speed in wu/frame.
  - `angle`: degrees above horizontal; 90 is straight up, negative is down.
  - `launchDir`: `'facing'` sends the victim the way the attacker faces. `'away'` sends it away
    from the attacker, for hitboxes that cover both sides.
  - `startup`, `active`, `recovery`: frames.
  - `hitbox`: `{ x, y, w, h }`, its centre relative to the feet (x mirrored by facing) and its size.
  - `pose`: how render.js draws it, `'punch'` (an arm reaching out, timed from the frame data) or
    `'spin'` (limbs spread).
- **`FIGHTER.moveset`** maps the attack button to moves: `{ ground: 'jab', air: 'nair' }`.
  **`FIGHTER.hurtbox`** is one box matching the drawn body (40×78), so it's a little wider than
  the ECB.
- **Hits.** A hitbox exists only on its move's active frames. One use of a move hits a given target
  at most once: `hitIds` holds victim ids (not references, so `JSON.stringify(game)` works) and
  is cleared when a move starts. `resolveHits` finds every overlap first and then applies them,
  so two fighters that hit each other on the same frame both get hit (a trade). A fighter never
  hits itself, although its hitbox usually overlaps its own hurtbox. A fighter frozen in hit-pause
  hits nothing. A victim hit by several attackers on one frame takes all the damage first, then the
  strongest launch (at the percent after all of it) wins, so slot order doesn't change the result.
- **On hit:**
  1. `percent += damage`.
  2. `speed = baseKnockback + percent × knockbackGrowth`, using the percent after this hit.
  3. The victim's velocity becomes `(dir × speed × cos angle, −speed × sin angle)`. From there its
     normal gravity and air friction take over. An upward launch lifts a grounded victim off the
     ground; a flat or downward one makes it skid.
  4. Hitstun is `floor(speed × hitstunPerSpeed)` frames.
  5. Both fighters freeze for `min(hitpauseMax, floor(hitpauseBase + speed × hitpausePerSpeed))`
     frames.
  6. A `hit` event goes out at the centre of the overlap, with `strength` = speed.

  The knobs in steps 4 and 5 are in `COMBAT`.
- **What the defaults give** (tuned for arcade pace: KOs come early):
  - A jab on 0% launches at 4.2 wu/frame, with 10 frames of hitstun and 3 of hit-pause.
  - A neutral aerial on 100% launches at 17.4, with 43 frames of hitstun and 8 of hit-pause.
  - From the dummy's spawn, a neutral aerial KOs from about 78% and a jab from about 144%.
- **Angles.** With gravity 0.8, a launch arc's height is about tan(angle)/4 of its length
  (ignoring air friction). Launches under ~40° are therefore flat skids, which is why the jab uses
  30° and the neutral aerial 60°.
- **Determinism.** `angleVector` rounds cos and sin to 1e-6 so V8 and JavaScriptCore agree. Round
  any new trig in the simulation the same way.
- **Adding a move:**
  1. Add an entry to the character's `moves`, with a `pose`.
  2. Point a slot of the character's `moveset` at it. There are only two slots so far, `ground` and `air`; a
     new slot, such as a direction plus attack, also needs a `startAttack(slot)` call in fighter.js.
  3. Add tests.
- **Slapstick presentation** (render.js and ragdoll.js; cosmetic, the simulation never reads it):
  - **Ragdoll.** A hit starts a `Ragdoll` for the victim. Its torso follows the fighter's position
    exactly and spins (kicked by the hit's strength and direction, reversed and kicked again by each
    bounce). Limbs and the scarf are verlet points with their own gravity and inertia, so they trail
    a launch and flop. While skidding in hitstun it lies flat; when hitstun ends it springs upright
    and hands back to the normal drawing. It freezes during hit-pause. The hurtbox and ECB stay
    upright whatever the drawing shows. The player gets dizzy eyes and circling stars; the dummy
    tumbles as a rigid post. Tunables: `RAGDOLL` in ragdoll.js.
  - **Comic words** (`HIT_WORDS`, `BOUNCE_WORDS`) pop over hits from launch speed 7 and bounces from
    8, picked by frame so a replay shows the same ones. One per fighter at a time.
  - **Screen shake** on hits, bounces and KOs (`SHAKE`), world only, skipped with
    `prefers-reduced-motion`.
  - **KO flare**: a beam and a "KO!" at the screen edge where the fighter left.
- **Training dummy.** A normal `Fighter` (`{ id: 'dummy', kind: 'dummy' }`) that always gets
  `NO_INPUT`, so it has the same physics, hurtbox, hitstun and hit-pause as the player.
  - It starts at `stage.dummySpawn` (x 160, facing the player), out of jab range from the player's
    spawn.
  - For every fighter, leaving the blast zone is a KO: the fighter respawns at `stage.respawn`, above
    the centre, with 0%.
  - `new Game({ opponent: 'dummy' })` (the Game default; `?cpu=0` in the page) picks it;
    `new Game({ dummy: false })` or `opponent: null` leaves the opponent out.
  - Its percent is in the HUD like everyone's.

- **CPU opponent** (js/cpu.js). The page's default opponent: `new Game({ opponent: 'cpu' })`.
  A normal `Fighter` with `kind: 'cpu'` (mint body, violet scarf, percent pill like the dummy's).
  - `CpuController.think(self, target, stage)` returns an ordinary InputFrame, so the fighter
    can't tell it from a person. `Game.step` asks it for any CPU fighter that wasn't given a frame,
    before anyone moves; passing a frame for that slot overrides it (handy in tests).
  - Rules, in order: no input during hitstun or an attack; off stage, drift back and double jump;
    attack when the move it would get (ground or air slot) reaches the target's hurtbox; otherwise
    walk toward the target without walking off the main platform, full hop onto a platform the
    target stands on, drop through a platform to reach a target below.
  - It sees the target `CPU.reactionFrames` (12) steps late. Every `thinkEvery` steps a seeded
    coin flip may make it hold back for a moment or short hop in with the aerial. The seed is
    `new Game({ cpuSeed })`; no `Math.random`, so it stays deterministic.
  - All its tunables are `CPU` in config.js. For an easier CPU raise `reactionFrames` and
    `attackCooldown`.

## Defence: shield, roll, air dodge

All numbers are per character (shield*, roll*, airDodge*, `lyingHurtbox` in `CHARACTERS`) and in `COMBAT` (shield*) in config.js.
- **Shield**: hold shield on the ground (from idle or run). A bubble that blocks every hit: no damage,
  no launch; the shield loses `damage × shieldDamage`, the defender slides back, both freeze briefly,
  and a `shieldhit` event goes out. Holding it also wears it down (`shieldDecay`); it grows back
  while down. At 0 it breaks (`shieldbreak` event): the fighter pops straight up and is dizzy
  (`shieldBreakStun` frames of hitstun, so it can bounce), with a full shield for later. Jump
  works out of shield. The CPU doesn't shield yet.
- **Roll**: shield + a direction on the ground (pressing either first). Fast and intangible for
  `rollIntangible` frames, then skids; it ends facing back the way it came.
- **Air dodge**: a shield press in the air (buffered like jump/attack). A burst in the held
  direction, intangible for `airDodgeIntangible` frames. One per airtime, restored on landing or
  when hit. Landing ends it.
- **Intangible** (`fighter.intangible`): `resolveHits` skips the fighter entirely, and doesn't mark it
  as hit, so a move can still catch it once intangibility ends.
- **Lying flat**: a fighter skidding on the ground in hitstun (`fighter.lying`, when the ragdoll is
  drawn on its back) uses its character's `lyingHurtbox`, low and wide, so high attacks sail over it.

## Game feel (render.js, sound.js; cosmetic)

- **Particles** (`PARTICLES` in render.js): debris flung along a hit's launch, a smoke trail behind a
  launched fighter from launch speed 7 (sparks from 12), dust from running, bounces and rolls,
  confetti from a KO, shards from a shield break. They advance once per step in `addEvents` and
  use a seeded scatter. Puffs draw behind the fighters, the rest in front.
- **Poses**: idle breathes and blinks, running leans in and kicks up dust, falling flails its
  arms, attacking narrows the eye, hitstun shows X eyes (and the ragdoll), shield crouches behind
  a bubble that shrinks with `shieldHp`, a roll is a cartwheel, a dodge is see-through with
  afterimages.
- **Sound** (js/sound.js): one synthesised sound per event type (`SOUNDS`): jump blips, landing
  thuds, whooshes, a bonk that deepens with hit strength plus a slide whistle on big launches,
  boings on bounces, a KO boom, shield tinks and a glassy shield break. No audio files. The
  AudioContext starts on the first key, click or touch (browser rule); the iPhone silent switch
  also mutes it. At most 4 sounds per step.

## Input

- Devices only report held actions: `input.set(source, action, held)`. `InputState.sample()` is
  called once per step and returns
  `{ dirX, down, jump, attack, shield, downPressed, jumpPressed, attackPressed, shieldPressed }`. Each `*Pressed` is true
  for exactly one step per press, even when the press was shorter than a step. When left and right
  are both held, the one pressed last wins.
- One player uses `KEY_BINDINGS` (arrows or WASD, J/X attack, K/Z shield). Two players use
  `KEY_BINDINGS_2P`, one map each: P1 WASD/Space + F/C attack + G/V shield, P2 arrows + `/` `.`
  Numpad0 attack + `,` Right Shift Numpad1 shield; no key is in both. `attachKeyboard`
  returns `setBindings(map)` for the switch. Touch always drives P1, so on a phone P2 stands still.
- The keyboard binds by `KeyboardEvent.code` (physical keys), ignores keys
  pressed with Ctrl/Cmd/Alt, and releases everything on blur or when the tab is hidden.
- Attack (J or X, the ATTACK button) is one action. The fighter picks the move: ground or air.
- View toggles and the mode switch are not actions. `UI_KEYS` (backquote for debug, H for boxes,
  2 for players, M for sound) are handled by
  main.js's own keydown listener, so they never reach `InputState` or the simulation.
- To add an action: add it to `ACTIONS` and the frame built in `sample()` (input.js), bind keys in
  `KEY_BINDINGS` and both maps of `KEY_BINDINGS_2P`, add a `data-action` button in index.html if touch needs it, then use it in
  fighter.js. Add tests.

## Touch and iPhone

- Controls:
  - ◀ ▼ ▶ bottom-left.
  - Shield, Attack and Jump bottom-right, along the thumb's arc. Shield + ◀/▶ rolls.
  - Small sound and hitbox/hurtbox toggles top-right, and a ☰ button top-left that goes back to the
    title screen.

  They show when `(pointer: coarse)` matches, or on the first touch.
- touch.js uses Touch Events for fingers (cancelling them stops iOS scrolling, zoom and the
  magnifier) and Pointer Events for mouse/pen. After every event, every finger is re-hit-tested
  against padded button rects (nearest centre wins), so multi-touch and sliding between buttons
  work. ▼ only counts for a finger that started on it, so sliding ◀ ↔ ▶ never drops you through a
  platform.
- Tap toggles are `[data-toggle]` elements. A contact that *starts* on one calls
  `onToggle(name)` once, and that contact is then ignored. A finger sliding from the toggle onto
  ATTACK doesn't attack, and holding ◀ with one finger while tapping the toggle with another keeps
  running.
- Button size and placement are CSS only (`--btn*` variables, `env(safe-area-inset-*)` with
  `viewport-fit=cover`). touch.js re-measures the buttons after a resize.
- iOS Safari can't lock orientation or go fullscreen from a tab. Portrait shows a rotate prompt;
  Add to Home Screen runs full screen (manifest + `apple-mobile-web-app-capable`).
- In Low Power Mode, iOS caps rAF at 30 Hz. The game then runs 2 steps per frame at the same speed.
- The canvas backing store is capped at DPR 2 (`RENDER.maxDpr`).
- The camera is a fixed box per stage (`stage.camera`), fitted to the screen. Wider screens show
  more background. The main platform's top sits about 70% down the screen, so the corner buttons stay
  below the play area. An arrow at the screen edge, in the fighter's colour, points to a fighter
  that has left the view.

## Verifying changes

- `npm test` for simulation, combat, input and loop logic. Add or update a test for every gameplay
  change.
- For anything visible or touch-related, serve locally and drive the page with Playwright
  (Chromium is enough). Use `devices['iPhone 14 Pro landscape']` and `devices['iPhone SE landscape']`
  for phones. For multi-touch, use the CDP command `Input.dispatchTouchEvent`: `touchStart` with
  every finger that is down, and `touchEnd` listing only the finger that lifts. Look at the screenshots.
- `?boxes` makes hitboxes and hurtboxes visible in screenshots. To stage a hit, stop the loop, place
  the fighters (`placeOnGround(x, stage.byId.main)`, `respawn(x, y)`) and step.
- Safe-area insets and iOS system gestures only behave for real on an actual iPhone.

## Status

**Milestone 1 (done):** one fighter; a stage with a solid main platform and two pass-through
platforms; run, short and full hop, double jump, drop-through, placeholder jab; fixed 60 Hz
simulation; keyboard and touch controls; debug overlay; tests.

**Milestone 2 (done):** combat core.
- Data-driven moves: a jab and a neutral aerial.
- Hitboxes and hurtboxes; each use of a move hits a given target once.
- Damage percent, knockback that grows with percent, hitstun, and hit-pause scaled to the hit.
- A stationary training dummy with its percent above its head. It respawns at the centre after
  a KO.
- A hitbox/hurtbox view (H key, touch toggle, `?boxes`).
- Tests.

**Slapstick pass (done):** bouncing launches off floors, platforms, walls and ceilings; faster KO
tuning; cosmetic ragdoll tumbling with floppy limbs; comic hit and bounce words; screen shake; KO
flare and `ko` event; tests.

**Local two players (done):** P1 and P2 on one keyboard (2 key or `?players=2`), per-player
input frames, spawns and colours, P1/P2 percent tags.

**CPU opponent (done):** a rule-based CPU, the default one-player opponent (`?cpu=0` brings back the dummy).

**Data-driven characters (done):** stats and moves per character in `CHARACTERS`,
`makeCharacter`, per-slot characters in `Game`; self-hit and same-frame hit rules tested.

**Match loop (done):** 3 stocks, blast zones on all four sides, respawn invincibility (bubble),
HUD cards with percent and stocks along the top centre, a name tag over each fighter, title screen
(VS CPU, 2 players, training), 3-2-1-GO countdown, slow-motion GAME! finish, winner screen,
rematch.

**Feel and polish (done):** launch particles, shield (with breaks), roll, air dodge, a lying-flat
hurtbox, synthesised sound effects, idle/run/fall/attack/hurt poses; tests.

**Not built yet (deliberately):**
- Landing lag; directional influence (DI); knockdowns and techs; grabs; CPU shielding.
- Ledges; a respawn platform.
- Fast-fall; crouch.
- A moving camera.
- Music; character select; gamepad support.
