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
- The page opens on the title screen (VS CPU, PARTY, 2 PLAYERS, TRAINING, TUTORIAL); each mode
  but the tutorial then goes through the character select. These flags skip both: `?menu=0`
  starts a match vs the CPU, `?cpu=0` starts training against the dummy, `?players=2` starts a
  two-player match, `?ffa=3` / `?ffa=4` a party free-for-all (P1 vs CPUs; plugged-in gamepads
  join as people), `?tutorial` the lesson. `?p1=<key>&p2=…&p3=…&p4=…` (keys of `CHARACTERS`:
  `brawler`, `kettle`, `pip`) pick the characters and skip the select; in VS CPU `p2` is the
  CPU's. Rules (also set on the select screen, remembered in `localStorage`):
  `?level=easy|normal|hard`, `?items=off|some|lots`, `?mutator=moon|bouncy|bighits|ice|random|none`.
- In a match the 2 key switches between one and two players (restarting the match); on the title
  screen it starts two players. Esc (on touch, the top-left ☰ button) goes back to the title.
  `__game.startMatch('cpu' | 'party' | '2p' | 'training' | 'tutorial')` (with the current
  `__game.picks`, `__game.slots` and `__game.settings`),
  `__game.showSelect(mode)`, `__game.showMenu()`; `__game.setPlayers(n)` still works.
- `?art=classic` draws the fighters with the original rig art instead of the bobbleheads (`setArt` in figure.js).
- `?mute` starts with sound off; M (or the speaker toggle on touch) mutes and unmutes, remembered in
  `localStorage`.
- `window.__game` is `{ game, input, inputs, renderer, sound, loop, debug, gamepads, settings, setBoxes, setPlayers, setMuted, startMatch, showMenu, showSelect, picks, lesson, slots }` (`input`
  is player 1's `InputState`, `inputs` has one per slot, 4). `__game.loop.stop()` freezes
  the loop so you can call `game.step(frame)` by hand and then `renderer.draw(game, 1)`, which is
  handy for frame-exact screenshots. `game.step(frame)` drives player 1 only. For scripted
  fights, pass one InputFrame per fighter in slot order: `game.step([p1Frame, p2Frame])` (`NO_INPUT` from
  input.js is "nothing pressed").

## Layout

```
index.html            canvas, touch-control DOM, title, character select and winner screens, keyboard hint, debug readout, rotate prompt
style.css             full-screen layout, touch buttons (sizes/positions), safe-area insets
manifest.webmanifest  Add to Home Screen: fullscreen, landscape
js/main.js     entry point: screens (title → character select → match → winner → rematch), resize/DPR, URL flags, view keys, window.__game
js/loop.js     FixedStepper (pure accumulator) + startLoop (requestAnimationFrame driver)
js/config.js   every tunable: physics, moves, combat rules, key bindings, loop and render settings
js/input.js    InputState (pure), NO_INPUT, keyboard listeners
js/touch.js    on-screen buttons and tap toggles
js/stage.js    stage geometry, spawn points, respawn, blast zone, camera box (pure)
js/fighter.js  Fighter: state machine, move selection (attackSlot/specialSlot), movement, stage collision, hurtbox/hitboxes, hit reactions (pure)
js/combat.js   normaliseMove, hit resolution: hitboxes and projectiles vs hurtboxes, damage, launch, weight, armor, hitstun, hit-pause, clanks; grabs, pummels, throws, thrown-body hits (pure)
js/projectile.js  Projectile: flight, gravity, bounces off the stage, lifetime, boomerang return/catch, hit data (pure)
js/body.js     body rigs: BASE_BODY, bodyLayout (where everything sits), deriveBoxes / withBodyBoxes (pure)
js/cpu.js      CpuController: rule-based CPU that outputs an InputFrame per step (pure)
js/game.js     Game: stage + fighters (player + CPU or dummy, or 2 players), step, stocks/KO/respawn, countdown, winner, hits, events (pure)
js/render.js   Renderer: camera fit, screen shake, background, stage, fighters (upright or ragdoll),
               effects (sparks, comic words, bounce puffs, KO flare, rally flames, splats, speed
               lines), box view, name tags, HUD cards, match clock, overtime frame,
               countdown/GAME! banner, respawn bubble, off-screen marker; reset() per match
js/figure.js   drawing a fighter from its rig: poseFigure (every pose as limb angles, incl. ledge hang/climb and
               grab/hold/pummel/throw via its `extra` { hand, grip }), drawFigure, drawRagdollFigure
js/bobble.js   bobblehead art: every roster character (and the planned Slugger) as a caricature bobblehead, drawn from figure.js's pose
js/ragdoll.js  Ragdoll: cosmetic tumbling torso + floppy limbs and scarf for launched fighters, sized by ragdollRig(body)
js/sound.js    Sound: Web Audio sound effects synthesised from oscillators and noise, one per event type
js/debug.js    DebugOverlay
js/items.js    ItemManager + Item: drops, physics and effects of the bomb, soap, spring, anvil and glove; itemHit (pure)
js/mutators.js mutateCharacter / mutateCombat / mutateMechanics / pickMutator: one silly rule per match (pure)
js/gamepad.js  Gamepads: Gamepad API polling, standard mapping (padActions), pad n → InputState n, menu edges
js/tutorial.js Lesson + LESSON: the 60-second tutorial's steps and their completion checks (pure)
tests/sim.test.js      movement, collision, buffers, determinism
tests/cpu.test.js      CPU movement, attacks, grabs, specials (projectiles, dash, armored moves), Kettle/Pip recovery, determinism
tests/combat.test.js   hits, knockback, hitstun, hit-pause, trades, the dummy, bounces, KO events
tests/ragdoll.test.js  ragdoll start, spin, limb lengths, lying flat, standing up, determinism
tests/players.test.js  two-player mode: spawns, per-player input, hits between players, key bindings
tests/characters.test.js  data-driven characters, self-hits, same-frame hits on one victim
tests/match.test.js    stocks, four-sided blast zone, respawn invincibility, countdown, winner, draw
tests/defense.test.js  shield, shield hits and breaks, roll, air dodge, intangibility, lying-flat hurtbox
tests/moves.test.js    move slots, tap-jump, charge, several hitboxes/groups, motion, landing lag, helpless, onLand, armor, fast-fall, weight
tests/projectile.test.js  spawning, bounces, fizzles, hits, shields, clanks, blast zone
tests/mechanics.test.js  momentum hits, rally, wall/ceiling splat, flail, CPU flail, determinism
tests/tuning.test.js   jump heights/airtimes, KO percents (strongs, bair, bthrow, rally x3, weight classes) and combo advantage stay in their design ranges
tests/roster.test.js   every move of every character vs every character, deriveBoxes, sizes on the stage, seed shot, leaf-a-rang, pair fights,
                       grab/pummel/four throws for every pair, ledge grab + getup attack for every character
tests/ledge.test.js    ledge grab/hang/climb/getup attack/ledge jump/let go, regrab rules, one per ledge, grab box scaling
tests/pace.test.js     2 stocks, match clock, overtime squeeze (zone + launch), CPU vs CPU, CPU ledge recovery
tests/escape.test.js   wriggle free (escape), flail that never speeds a rise
tests/cpulevels.test.js  CPU levels, shielding, spacing, finishers, CPU wriggling, free-for-all targeting
tests/party.test.js    free-for-all lineups, items (each kind, drops, determinism), mutators
tests/gamepad.test.js  standard mapping, pad → player, menu edges
tests/tutorial.test.js the lesson played through step by step
tests/bobble.test.js   bobblehead art draws every frame of a CPU brawl (upright and ragdoll) without touching the game
tests/grab.test.js     grabs, grab vs shield/attack, hold time and mashing, pummels, the four throws, thrown-body hits, releases, CPU grabs
tools/measure.js       measurement helpers (jumpStats, kos/koPercent, frameAdvantage, throwResult/throwKoPercent); not loaded by the page
tools/numbers.js       `node tools/numbers.js` prints every physics/KO number, and an attacker × victim table for the roster
tools/matchlength.js   `node tools/matchlength.js [n] [seed] [p1 p2 | roster]`: n CPU-vs-CPU matches under MATCH; length and KO-percent stats
                       (tools/ is served by Pages too; harmless: the page never loads it)
```

**Pure modules** (stage, fighter, combat, projectile, game, input's `InputState`, loop's `FixedStepper`, config)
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
  at `stage.duelSpawns` (x ∓160, facing each other), both `kind: 'player'`. 0 is CPU vs CPU
  (`cpu1`/`cpu2` at the duel spawns, seeds `cpuSeed` and `cpuSeed + 7919`; used by
  tools/matchlength.js). A CPU targets the first other fighter still in. `fighter.slot` is its
  index in `game.fighters`. The body colours are the character's; the slot shows as a rim around
  the silhouette, the name tag and the HUD card (`SLOT_COLORS` in render.js: P1 red, P2 blue, CPU
  violet).
- **One step:** each player's `InputState.sample()` → `game.step(frames)` → every `fighter.step(input, stage)` →
  blast-zone check (`ko` event, then respawn) → `resolveHits` (combat.js) → `game.events` →
  `renderer.addEvents(events, frame, game)` for effects, screen shake and one ragdoll step.
  Within `game.step`: fighters step → existing projectiles step → new projectiles from
  `fighter.spawns` → `resolveGrabs` (escapes, pummels, held fighters placed, throws released) →
  blast zone → `resolveHits(fighters, events, combat, projectiles)` (then grab catches and
  `syncGrabs`) → dead projectiles removed.
- **Fighter states:** `idle`, `run`, `jumpsquat`, `air`, `attack`, `landing`, `helpless`,
  `hitstun`, `shield`, `roll`, `airdodge`, `ledge`, `ledgeclimb`, `grabbing`, `grabbed` (see "Grabs and throws"). `stateFrame` counts frames in the current state. A timed
  state (`attack`, `landing`, `hitstun`, `roll`, `airdodge`) that ends hands over *before* that
  frame's state logic runs, so there are no dead frames. Physics constants and frame data are per
  character, in `CHARACTERS` in `config.js` (see "Characters" under Combat).
  - **Floaty physics** (brawler: gravity 0.42, maxFallSpeed 8, fastFallSpeed 13, airSpeed 6).
    Measured by `node tools/numbers.js`: full hop 208 wu, 66 frames airborne (1.1 s); short hop
    88 wu, 41 frames; double jump 177 wu; a full hop fast-fallen at the peak lands after 47 frames.
    Side platforms are 140 wu up: a full hop reaches them, a short hop doesn't.
  - Jumpsquat is 4 frames. If jump is still held when it ends, the fighter does a full hop,
    otherwise a short hop.
  - One air jump (the double jump), restored on landing. Walking off an edge keeps it.
  - Jump, attack, special and shield presses are buffered for 5 frames. Buffers don't run down
    during hit-pause or `landing`, so a press made during landing lag comes out on the first free frame.
  - A *fresh* down press while standing on a pass-through platform drops through it. Holding down
    does not. A buffered attack beats the drop (down + attack is the down strong).
  - **Fast-fall:** in `air`, an aerial `attack` or `helpless`, a fresh down press while `vy >= 0`
    sets `fastFalling`: vy becomes `fastFallSpeed`, which is also the fall cap. Cleared by landing,
    a double jump or a hit. Event `fastfall`.
  - **Landing lag:** touching down from `air`/`airdodge` → `landing` for `landFrames` (2); during
    an aerial or air special → the move's `landingLag` (or `onLand` starts another move); from
    `helpless` → `helplessLandFrames` (12). `landing` takes no actions; `fighter.landingFrames` is
    its length.
  - **Helpless:** a move with `helpless: true` that ends in the air leaves the fighter `helpless`:
    drift and fast-fall only (no jump, attack, special or dodge) until it lands.
  - Attack and special pick a move by direction: see "Moveset" under Combat.
  - **Hitstun** ignores all input except a held direction in the air, which flails (see
    "Signature mechanics"). The fighter falls under normal gravity and air friction, or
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
    ledge jump (straight up, `ledgeJumpVelocity`; the up key is tap-jump, so it jumps), attack →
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
  other; attacks use the hurtbox, not the ECB.
- **Match rules** (game.js options, all off in a bare `new Game()`, which is endless training; the
  page passes `MATCH` from config.js for VS CPU and 2 players, not for training):
  - `stocks`: lives each (`MATCH.stocks` 2). Leaving the blast zone on any side costs one (`ko` event carries
    `stocks`). At 0 the fighter is `out`: no longer stepped, drawn or hittable. When one fighter or
    none is left, `game.phase` becomes `'over'`, `game.winner` is its id (null = draw, both out on
    one step), `game.overFrame` is set and a `gameover` event goes out. The winner keeps playing.
  - `invincibleFrames`: respawn invincibility (`fighter.invincible`, 150 = 2.5 s). Hitboxes pass
    through; it counts down only on unfrozen steps and ends early when the fighter attacks.
  - `countdownFrames`: `phase` is `'countdown'` first and every fighter (CPUs too) gets `NO_INPUT`;
    a `go` event marks the start.
  - `game.clock`: frames of play since GO (not the countdown; stops when over). The HUD shows it
    as m:ss under the cards, red with "OVERTIME" once the squeeze starts.
  - **Overtime squeeze** (`squeezeStart`, `squeezeFrames`, `squeezeMin`, `squeezeLaunch`; stock
    matches only, `game.squeeze` is null otherwise): from clock `squeezeStart` (2400 = 40 s) the
    current blast zone `game.blastZone` moves linearly from `stage.blastZone` (unchanged) to
    `squeezeMin` (±470, top −380, bottom 280) over `squeezeFrames` (720 = 12 s)
    (`Game.squeezedZone(orig, min, t)`, `game.squeezeT`, `game.squeezing`), and knockback growth
    rises to × `squeezeLaunch` (1.75; it was 5 and did nearly all the killing, see the CRO report)
    via `game.hitCombat()` (`game.launchBoost` is the multiplier now; the clock shows it as
    "LAUNCH ×1.4"). Event `squeeze` when it starts. The
    renderer tints outside the zone red and runs crawling hazard stripes along its edges (a faint
    band at the screen edge while an edge is still off screen), with an "OVERTIME!" banner.
  - main.js plays the last `MATCH.slowMoFrames` after the final KO at half speed (it skips every
    other step; the simulation itself is unchanged), then shows the winner screen after
    `resultsDelayFrames`. Rematch builds a new Game with the next CPU seed.
- `runPhase`, `landTimer`, `doubleJumpTimer` and `respawnTimer` on `Fighter` are cosmetic. Only
  the renderer reads them; gameplay logic must not.

## Combat

Tuning is editing numbers in `config.js`; combat.js holds only the rules.

- **Characters.** `CHARACTERS` in config.js holds one entry per character, and the entry is all
  that makes it play and look different: physics stats, `body` (the rig, below), `hurtbox`,
  `moveset`, `moves`, plus `stats` (1–5 select-screen bars: weight, speed, power) and `blurb`.
  `ROSTER` is the select order. `FIGHTER` and `MOVES` are aliases for `brawler`
  (`DEFAULT_CHARACTER`). `makeCharacter(base, changes)` copies a character and changes only the
  listed stats and move fields (`{ moves: { jab: { damage: 5 } } }`). `new Game({ characters:
  ['brawler', heavy] })` picks each slot's character by name or object; `new Fighter({ character })`
  does the same for one fighter. `fighter.p` is its character (shared, read-only), `fighter.moves`
  its moves. New characters start from the brawler's physics/defence stats (`BASE_STATS`) and
  give their own look, boxes and full 13-slot moveset, so slots added to the brawler later don't
  leak into them (a slot they lack falls back as under Moveset, or is empty).
  - **Brawler** (weight 100): the all-rounder, documented throughout.
  - **Kettle** (heavy): a copper pot with a lid, 1.37× the brawler's height and much wider
    (hurtbox 63×107), weight 145, run 6.2, gravity 0.5 / fast-fall 14.5, full hop 165 wu. Slow,
    huge hits; `armor` on the side/up strongs, steam burst and belly barge. Specials: `nspecial`
    steam burst (a short-range palm blast, armored wind-up, no projectile), `sspecial` belly
    barge (armored charge), `uspecial` kettle rocket (rise ~150 wu, helpless), `dspecial` belly
    flop (hop, flop, big `dspecialLand` shockwave).
  - **Pip** (small): a big-headed sprout, 0.74× height (hurtbox 27×58), weight 78, run 10,
    2 air jumps, air speed 7. Weak, fast, combo-friendly hits. Specials: `nspecial` seed shot
    (projectile `seed`: straight, no gravity, fizzles after ~260 wu), `sspecial` leaf-a-rang
    (projectile `leafrang`: flies out, curves back and is caught; one out at a time),
    `uspecial` sprout copter (rise ~160 wu, 3 hits, helpless), `dspecial` acorn drop (dive +
    small shockwave).
- **Body rig** (js/body.js; config `body`): `scale` (world units per body unit; brawler 1) and
  proportions in body units: `torsoW/torsoH/torsoR`, `headR` (0 = bean body; > 0 a round head on
  top), `legLen/legW`, `armLen/armW/fistR`, `shoulderX`; features `eye` ('visor' | 'dots' | 'big'),
  `hat` (null | 'lid' | 'sprout'), `scarf`, `belt`, `belly`, `cheeks`, `feet`; `palette` { body,
  shade, accent, outline, eye, legs?, fist? } and `altPalette` (the second of two identical
  characters uses it). `bodyLayout(body)` gives every anchor (hips, shoulders, neck, face, head)
  plus world `height`, `width`, `centreY`, `drawnHeight` (with the hat), cached per body.
  `deriveBoxes(body)` gives `hurtbox` (the drawn body), `lyingHurtbox`, `ecbWidth`, `ecbHeight`;
  for the brawler's body it is exactly its hand-tuned 40×78 / 80×36 / 30×80. `withBodyBoxes(c)`
  fills whichever of those a character leaves out; explicit values win. Nothing in render.js,
  figure.js or ragdoll.js assumes the brawler's size: shadows, shield and respawn bubbles, tags,
  bounce puffs, trails, dizzy stars and the ragdoll (`ragdollRig(body)`) all scale with the rig.
- **Moves**, one object per move in a character's `moves`:
  - `damage`: percent added to the victim.
  - `baseKnockback`, `knockbackGrowth`: launch speed in wu/frame.
  - `angle`: degrees above horizontal; 90 is straight up, negative is down.
  - `launchDir`: `'facing'` sends the victim the way the attacker faces, `'back'` the other way
    (back aerials). `'away'` sends it away from the attacker, for hitboxes that cover both sides.
    Projectiles: `'velocity'`, the way they travel.
  - `hitstunMul`: × the hitstun (default 1).
  - `hitboxes`: `[{ x, y, w, h, frames: [start, end), group?, ...any of the hit fields above }]`:
    centre relative to the feet (x mirrored by facing), size, and the stateFrames it's out. Entries
    override the move-level hit fields. Earlier entries win when several overlap one victim on the
    same frame (list sweet spots first). Each `group` (default 0) hits a target once per use, so a
    multi-hit move gives each hit its own group.
  - `frames`: total length (default: last hitbox end + `recovery`).
  - Old form, still accepted: `startup`, `active`, `recovery` and one `hitbox`.
  - `charge: { at, max, mul }`: on stateFrame `at` the move pauses while the button that started
    it (attack, or special) is held, up to `max` frames (`fighter.charge`, `fighter.charging`,
    event `chargestart`). Damage and launch × `1 + (mul − 1) × charge / max` (`fighter.chargeMul`).
  - `motion: [{ frame, vx?, vy?, add? }]`: sets (or adds to) the speed on that stateFrame, vx
    mirrored by facing; a negative vy lifts a grounded fighter off (the move becomes aerial).
    `noDrift` (no air control, air friction only), `noGravity: [start, end)`.
  - `landingLag`, `onLand` (a move key started on touchdown), `helpless`, `armor: [start, end)` +
    `armorMax` (hits launching at ≤ armorMax deal damage and hit-pause but don't launch; the `hit`
    event has `armored: true`).
  - `spawn: [{ frame, projectile, x, y, vx, vy }]`: fires a projectile (x, vx mirrored by facing).
  - `pose`: how figure.js draws it, timed from the frame data (wind-up over the startup, full
    reach on the active frames, easing back over the recovery) and aimed at the hitbox out now
    (between two hitboxes it swings from one toward the next; hitless moves aim at the spawn
    point): `'punch'` (fist cocks back, snaps out), `'kick'` (a leg snaps out; the back leg for a
    kick behind), `'uppercut'` (arm swings from low behind up through the front), `'sweep'`
    (crouched, a leg sweeping round along the floor), `'stomp'` (air: tuck then both feet driven
    down; ground: squat with shock arcs), `'spin'` (limbs flung out, body spinning), `'shoot'`
    (both palms thrust; steam puffs fill its hitboxes, or a muzzle flash), `'dash'` (shoulder
    first, limbs trailing, speed lines), `'rise'` (corkscrew, arms overhead), `'slam'` (curl and
    flip, then plunge), `'grab'` (a two-handed lunge, palms open, at the grab box), `'pummel'`
    and `'throw'` (both hands stay on the held fighter wherever the throw swings it; a pummel
    headbutts, a throw leans into the heave). Unknown poses draw as `'punch'`.
  - **`normaliseMove(raw)`** (combat.js) turns either form into one shape: complete `hitboxes`
    entries (defaults filled in) plus derived `startup`, `active`, `recovery`, `frames`. Cached per
    raw object; config objects are never mutated. `new Fighter` normalises its moves table
    (`normaliseMoves`), so `fighter.moves` / `fighter.move` are always normalised while
    `CHARACTERS[...].moves` stay raw (tests can spread and tweak them).
- **Moveset** (`character.moveset`, slot → move key). Selection is in fighter.js
  (`attackSlot`, `specialSlot`; `fighter.moveIdFor(slot)` applies fallbacks):
  - Ground attack: ▲ → `up`, ▼ → `down`, ◀/▶ → `side` (turns to face it), else `jab`.
  - Air attack: ▲ `uair`, ▼ `dair`, toward facing `fair`, away `bair` (doesn't turn), else `nair`.
  - Special: ▲ `uspecial`, ▼ `dspecial`, ◀/▶ `sspecial` (turns), else `nspecial`; in the air
    `nspecialAir` etc. if given. Up/down beat left/right.
  - Fallbacks: side/up/down → jab, every aerial → nair, jab/nair → legacy `ground`/`air` keys, a
    missing special does nothing (the press is eaten).
  - **Tap-jump:** the up key is also jump. Up + attack/special on the ground (same frame, or during
    jumpsquat while up is held) starts the up move instead of jumping; in the air it's the uair /
    uspecial instead of the double jump.
  - `fighter.startMove(id)` starts any move by key regardless of input (onLand, tests, tools).
- **Brawler moves:** jab; `side` (lunging haymaker, chargeable), `up` (uppercut, chargeable),
  `down` (sweep front then back, chargeable); `nair` (spin), `fair` (kick, sweet foot / sour knee),
  `bair` (strong back kick), `uair` (fast juggler), `dair` (stomp: spike −70° at the feet, weak
  legs); `nspecial` (lobbed bouncing ball), `sspecial` (shoulder dash), `uspecial` (rising
  corkscrew, ~180 wu, 4 hits whose link hits carry the target up, then helpless), `dspecial`
  (ground pound; `onLand` → `dspecialLand` shockwave).
- **Weight:** character `weight` (brawler 100). Launch speed × `2·weightRef / (weightRef + weight)`
  (`COMBAT.weightRef` 100): 150 → ×0.8, 70 → ×1.18. `weightFactor` in combat.js.
- **`FIGHTER.hurtbox`** is one box matching the drawn body (40×78), so it's a little wider than
  the ECB.
- **Hits.** A hitbox exists only on its frames (and not while charging). Each hitbox group of one
  use of a move hits a given target at most once: `hitIds` holds `hitKey(victimId, group)` strings
  (the bare id for group 0; not references, so `JSON.stringify(game)` works) and is cleared when a
  move starts. `fighter.activeHitboxes()` returns `[{ rect, data }]`; `hitboxRect()` is the first
  one's rect. `resolveHits` finds every overlap first and then applies them,
  so two fighters that hit each other on the same frame both get hit (a trade). A fighter never
  hits itself, although its hitbox usually overlaps its own hurtbox. A fighter frozen in hit-pause
  hits nothing. A victim hit by several attackers on one frame takes all the damage first, then the
  strongest launch (at the percent after all of it) wins, so slot order doesn't change the result.
- **On hit:**
  1. `percent += damage × chargeMul`.
  2. `speed = (baseKnockback + percent × knockbackGrowth × COMBAT.growthScale) × chargeMul ×
     weightFactor`, using the percent after this hit (`launchSpeed(hit, percent, { weight, mul, c })`).
     `growthScale` (1.15) is the one knob for how early things KO (tuned for people playing; see below).
  3. The victim's velocity becomes `(dir × speed × cos angle, −speed × sin angle)`. From there its
     normal gravity and air friction take over. An upward launch lifts a grounded victim off the
     ground; a flat or downward one makes it skid.
  4. Hitstun is `floor(speed × hitstunPerSpeed × hitstunMul)` frames (hitstunPerSpeed 2.8).
  5. Both fighters freeze for `min(hitpauseMax, floor(hitpauseBase + speed × hitpausePerSpeed))`
     frames.
  6. A `hit` event goes out at the centre of the overlap, with `strength` = speed, `by` (attacker
     or projectile owner id) and `projectile` (its id, for projectile hits).

  The knobs in steps 4 and 5 are in `COMBAT`.
- **What the defaults give** (`node tools/numbers.js`; victim at mid-stage, no DI, KO = leaves the
  blast zone while still in hitstun; `tests/tuning.test.js` keeps these in range):
  - Brawler vs brawler: side strong KOs at 98% uncharged, 64% fully charged (charge × 1.25; 44% /
    73% near the edge). Up strong 117% / 79%, down strong 106% / 71%. Bair 90% (67% near the edge),
    fair 123%, nair 235%, sspecial 128%. Jab and uair never before ~300%. Back throw 155% (118%
    near the edge), forward throw 260%; up and down throws never KO.
  - Combos: uair is +6 frames on hit at 0%, +12 at 30%; fair/bair/nair turn plus from ~30%; up
    and down throws are +10 / +13 at 0%.
  - Every character (attacker → victim, mid-stage KO %; `full` = fully charged side strong,
    `x3` = the side strong as a rally x3 finisher):

    | attacker → victim | side | full | up | down | fair | bair | bthrow | x3 side |
    |---|---|---|---|---|---|---|---|---|
    | brawler → brawler | 98 | 64 | 117 | 106 | 123 | 90 | 155 | 80 |
    | brawler → kettle | 133 | 92 | 176 | 142 | 162 | 122 | 203 | 110 |
    | brawler → pip | 82 | 51 | 95 | 88 | 104 | 75 | 132 | 65 |
    | kettle → brawler | 71 | 46 | 104 | 84 | 102 | 81 | 115 | 56 |
    | kettle → kettle | 101 | 70 | 159 | 117 | 138 | 113 | 154 | 82 |
    | kettle → pip | 57 | 34 | 78 | 68 | 84 | 65 | 95 | 43 |
    | pip → brawler | 157 | 113 | 188 | 181 | 210 | 134 | >300 | 132 |
    | pip → kettle | 204 | 151 | 273 | 236 | 270 | 176 | >300 | 173 |
    | pip → pip | 134 | 95 | 149 | 155 | 181 | 114 | 259 | 112 |

    The heavy dies ~35% later and the small one ~16% earlier than the brawler; Kettle hits ~25%
    harder, Pip far softer (it wins on rally chains, projectiles and its two air jumps).
  - **Match length** (`node tools/matchlength.js 30 1 roster`, normal CPU vs normal CPU, 2 stocks,
    every pairing, overtime capped at ×1.75): mean ~66 s, p90 ~94 s, max ~134 s (Pip mirror, the
    longest: mean ~93 s; Kettle mirror the shortest, ~48 s). The normal CPU deals only ~2 %/s,
    so 85–100% of CPU-vs-CPU KOs still come in overtime, now from the closing zone rather than
    a ×5 launch; hard CPUs (~2.8 %/s) give ~58 s. People deal damage faster.
- **Projectiles** (js/projectile.js, kinds in `PROJECTILES` in config.js, data only: `w, h, gravity,
  maxFall, lifetime, bounces, restitution, bounceKeep, pierce`, hit data, `radius`, `color`).
  `game.projectiles` holds live ones; ids are `proj0, proj1…` from `game.projectileCount`. A move's
  `spawn` pushes a request to `fighter.spawns`; Game creates it (event `projectile`), steps it
  after the fighters, and removes it when `dead`. It bounces off solid tops/sides and platform tops
  (`projbounce`), and fizzles (`fizzle`) when out of bounces or lifetime; leaving the blast zone
  removes it silently. In `resolveHits` it hits like a hitbox: never its owner, skips intangible /
  invincible fighters, gone after one hit unless `pierce` (then each target once); the victim
  freezes but the owner doesn't. A shield blocks and destroys it. Two projectiles of different
  owners that touch both vanish (`clank`). Extra kind fields: `solid: false` (flies through the
  stage), `drag`, `limit` (per owner; a throw over it makes nothing), and the boomerang trio
  `returnAfter`, `returnAccel`, `returnMaxSpeed`: from that age it accelerates toward its owner's
  hurtbox centre (sqrt-only maths, deterministic), and touching the owner's hurtbox while
  returning catches it (`catch` event, gone); with no owner it fizzles. Game passes `fighters` to
  `step` and calls `checkCatch` after hits. render.js draws by `look`: 'ball' (default, trail and
  shadow), 'seed', 'leaf'.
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
    below the grabber's feet. A held fighter skips stage collision. Hold time `grabTimer` =
    `grabHoldBase + percent × grabHoldPerPercent` (60 + 0.6×%), counted on unfrozen steps; every
    mash (a fresh attack/jump/special/shield press or a new direction) takes `grabMashFrames` (5)
    off. At 0 it escapes (not mid-throw): `grabescape`, the victim hops away, the grabber is in
    `landing` for `grabEscapeLag`.
  - **While holding:** attack → `pummel` (`pummelAt` frame: `damage`, `pummelHitpause`, no launch,
    event `pummel`; back to `grabbing` after). A *new* direction throws (▲ `uthrow`, ▼ `dthrow`,
    toward facing `fthrow`, away `bthrow`); a direction already held when the grab caught counts
    only once re-pressed. Throws: `release` frame, `swing: [[frame, xMul, dy]]` keyframes for the
    victim before it, `turn` (bthrow turns first), `floorBounce` (dthrow: a `bounce` event, `angle`
    is the rebound). Release = `applyThrow`: damage, `launchSpeed` with weight, angle, hitstun,
    hit-pause for both, event `throw` (shaped like `hit`, plus `move`).
  - **Thrown bodies:** a thrown fighter gets `bodyHit = { owner, frames, hitIds }` for
    `bodyHitFrames` (30) while flying ≥ `bodyHitMinSpeed` (7): its hurtbox hits other fighters
    (never itself or its thrower) once, damage `round(speed × 0.6)`, launch the way it flies,
    credited `by` the thrower (`hit` event has `body`). Then it bonks (keeps `bodyHitRecoil` of
    its vx) and stops being one. Shields block it. Generic: any code may set `fighter.bodyHit`.
  - **Releases:** any hit on either fighter, a KO, respawn, `out`, or the grabber leaving the
    ground drops the link; `syncGrabs` frees the other (victim → `air`, grabber → `idle`/`air`).
    Links are ids, so `JSON.stringify(game)` works.
  - **Brawler numbers** (`node tools/numbers.js`): grab box 6–8, 32 frames. Pummel 2%. fthrow 8%,
    KOs 260% (192% near the edge). bthrow 11%, the KO throw: 155% mid-stage, 118% near the edge.
    uthrow 6%, straight up, +10 frames at 0% (uair juggles). dthrow 7%, floor bounce up and forward,
    +13 at 0%, +17 at 30% (combo starter). Neither up nor down throw KOs.
  - **Kettle**: a slow, wide hug (grab box 9–12, reaching 92 wu, 44 frames: very punishable),
    belly-bonk pummel 3%, heavy throws (fthrow 11%, bthrow 13% KOs a brawler at ~115%, uthrow
    10%, dthrow 10% squash-and-bounce). **Pip**: a quick snatch (4–5, reaching 41 wu, 22 frames),
    1% nibble, weak throws (4–6%) with ×1.15–1.4 hitstun: combo starters, never KOs a brawler.
  - **Rally:** a throw counts as an attack in the victim's rally (`${thrower}:${attackSeq}`; launch
    × rallyMul, no momentum bonus: the thrower is standing still); the thrown body's hit on a third
    fighter counts as that same throw (`bodyHit.key`). Being held isn't hitstun, so a rally usually
    resets during a grab and a throw starts a fresh one; the follow-ups count.
- **Angles.** With gravity 0.42 and air friction, upward launches carry much further than
  sideways ones, and launches under ~35° are flat skids.
- **Determinism.** `angleVector` rounds cos and sin to 1e-6 so V8 and JavaScriptCore agree. Round
  any new trig in the simulation the same way.
- **Adding a move:**
  1. Add an entry to the character's `moves` (the `hitboxes` form), with a `pose`.
  2. Point a slot of the character's `moveset` at it (slots listed under Moveset). A brand-new
     slot also needs selection logic in fighter.js (`attackSlot`/`specialSlot`, `SLOT_FALLBACK`).
  3. Add tests; run `node tools/numbers.js` if it's meant to KO.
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
  A normal `Fighter` with `kind: 'cpu'` (its character's colours with a violet rim and tag).
  - `CpuController.think(self, target, stage)` returns an ordinary InputFrame, so the fighter
    can't tell it from a person. `Game.step` asks it for any CPU fighter that wasn't given a frame,
    before anyone moves; passing a frame for that slot overrides it (handy in tests).
  - Rules, in order: no input during hitstun, an attack or landing lag (but an aerial or up
    special off stage keeps drifting back); on a ledge, wait a seeded `ledgeWaitMin..Max` steps
    then climb / ledge jump / getup attack (`ledgeClimbChance`, `ledgeJumpChance`); off stage,
    recover to the nearer ledge (`recover`: drift out from under the stage, aim the feet
    `ledgeAim` outside the ledge, double jump once falling near ledge height or when further out
    than `recoverFar`, then with the double jump spent the up special once `recoverUpSpecialBelow`
    below; helpless grabs either way); no aerials past the edge without a double jump, and the
    down aerial only well over the stage at a target not below it; attack when a move reaches the target's hurtbox (`chooseAttack`: on the ground
    the jab, or the side strong to turn around, and with chance `moveMixChance` an up/down/side
    strong that also reaches; in the air any aerial by direction); otherwise
    walk toward the target without walking off the main platform, full hop onto a platform the
    target stands on, drop through a platform to reach a target below.
  - It sees the target `CPU.reactionFrames` (12) steps late. Every `thinkEvery` steps a seeded
    coin flip may make it hold back for a moment or short hop in with the aerial. The seed is
    `new Game({ cpuSeed })`; no `Math.random`, so it stays deterministic.
  - Grabs: grabs a shielding target in grab reach, and a standing one with `grabChance` per
    decision; when holding, pummels `grabPummels` times, then bthrow toward the nearer edge from
    `bthrowPercent` (fthrow if that edge is in front), uthrow under `uthrowPercent`, else fthrow;
    when held, mashes with `mashChance` per step. Its grab/mash coin flips use their own seeded
    stream, so they don't shift the other decisions.
  - Specials (`chooseSpecial`, after no attack reaches, on think steps, from a third seeded
    stream): a projectile special (nspecial/sspecial that has a `spawn`: Pip's seed shot and
    leaf-a-rang, the brawler's ball) at a roughly level target `projectileMin..projectileMax` away
    (`projectileChance`), then no special for `projectileCooldown` steps; an armored burst that
    reaches (Kettle's steam burst); a dashing side special from `dashMin..dashMax` with room before
    the edge (`dashChance`); rarely the down special at a close target well inside the stage
    (`slamChance`). Armored ground moves (Kettle's strongs) are swung as soon as they reach on
    `armorChance`. Recovery works for every character (Pip uses both air jumps; Kettle's short
    rise is its weak spot: from deep below the stage with no jump left it doesn't make it).
  - **Defence and spacing**: it shields (from idle/run) an attack it sees coming (a target hitbox
    not yet over that would reach it, grown by `shieldSlack`; decided once per attack with
    `shieldChance`) and other fighters' projectiles flying at it, holds `shieldMin..shieldMax`
    steps (never below `shieldLowHp`), then lets go, grabbing out of shield if the target whiffed
    in reach. With `spacingChance` per decision it hangs `spaceDistance` away waiting for a whiff
    (`whiffed`), runs in on one (`punishRange`), and walks in anyway when the spacing ends.
    Finisher: at `finisherPercent` it swings a strong that reaches over the jab. Mistakes:
    `whiffChance` swings at a close target out of reach. Launched mid-combo it wriggles free with
    `escapeChance` (rally 3+ or within `escapeEdge` of a blast zone). These use their own seeded
    stream (`defRngState`), so older decisions for a seed are unchanged.
  - **Levels**: `CPU_LEVELS` (`easy`, `normal` = CPU as is, `hard`) are changes to `CPU`;
    `cpuParams(level)`, `new Game({ cpuLevel })`, a lineup entry's `level`, `cpuLevels: [a, b]`
    for CPU vs CPU. Measured (30 CPU-vs-CPU matches each): hard beats easy 29–1 and normal 26–4,
    normal beats easy 27–3. The research's "wait and side-strong" bot beat the old CPU 22/30; it
    beats normal 14/30 and hard 2/30. Easy never shields or wriggles.
  - **Free-for-all**: `pickTarget(self, fighters, hunted)` fights the closest fighter still in
    (respawn-invincible and held ones count as further), sticks with it unless another is under
    70% of the distance, and counts `gangPenalty` per other CPU already after a fighter, so CPUs
    spread out instead of all mobbing P1.
  - All its tunables are `CPU` in config.js.

## Signature mechanics

Tunables: `MECHANICS` in config.js (the fighter keeps it as `fighter.mech`). All three bonuses add
launch speed only; **hitstun always comes from the move's own launch** (`baseSpeed`: knockback,
percent, charge, weight), so combos and frame advantage don't change with them. In combat.js:
`speed = baseSpeed × rallyMul × (splatted ? splatHitMul : 1) + momentum` (`bonusLaunch`); armor,
the strongest-hit choice, hit-pause and the `hit` event's `strength` use the final speed.
- **Momentum hits** (`momentumBonus`): `momentum = min(momentumMax, momentumGain × max(0, v·u)) ×
  move.momentumMul`, v the attacker's velocity on the hit step, u the launch unit vector
  `(dir·cos a, −sin a)` (+y down). Bonus only; none for projectiles. `momentumMul: 0` turns it off
  (the up special's carrying links). Moves can keep a run's speed with `slideFriction` (the side
  strong: 0.25, and its lunge `add`s to the run). Event field `hit.momentum`. Gain 0.5, cap 5: a
  fast-falling dair spike gets +5, a falling one +3.8; a running side strong +~3.4 vs +~1.6.
- **Rally** (combo heat): `fighter.rally` counts distinct attacks (`${attackerId}:${attackSeq}`, or
  a projectile id; a multi-hit move counts once) that hit it before it regains control. Launch ×
  `rallyMul = min(rallyMax 1.6, 1 + rallyStep 0.12 × (rally − 1))`. Resets after `rallyGraceFrames`
  (10) unfrozen steps out of hitstun (`fighter.rallyFree`), and on respawn. Fields `rally`,
  `rallyLast`, `rallyFree`; event fields `hit.rally`, `hit.rallyMul`.
- **Wall splat**: a fighter in hitstun hitting a solid's side or underside at ≥ `splatMinSpeed` (9)
  along the normal sticks (`fighter.splat` frames left, `splatNx/splatNy`, event `splat` with
  `nx, ny, strength`) instead of bouncing. It stays in `hitstun` (the hitstun clock waits), slides
  down a wall at `splatSlide`, then peels off (`unsplat`) at `splatPeelSpeed` with at least
  `splatPeelStun` hitstun left; landing ends it early. It stays hittable; a hit on it gets
  × `splatHitMul` (1.3) and `hit.splatted`. One splat per rally (`splatsPerRally`,
  `fighter.splats`); further wall hits bounce (pinball). Slower hits bounce as before. Walls today
  are the main platform's sides and underside: edge-guarding territory.
- **Flail** (deliberately replaces DI): in the air in hitstun, after hit-pause, a held
  direction adds `flailAccel` (0.15) per frame to the velocity, at most `flailMax` (3.6) per axis
  in total per hit (`fighter.flailSum`, reset by each hit). Holding up never adds speed to a rise
  (it would only carry the fighter toward the top blast zone). It never changes hitstun, so it
  bends a launch (up to ~200 wu) but doesn't escape a combo. `fighter.flailDir {x, y}` records the
  held direction: ragdoll.js thrashes the limbs that way and render.js draws green chevrons. The
  CPU flails toward the stage centre (and up when below the stage top) on `CPU.flailChance` of
  its decisions.
- **Wriggle free** (the victim's shared escape): in hitstun with `rally ≥ escapeMinRally` (2: a
  combo, not one big hit; flail is the answer to those), a shield press (buffered through
  hit-pause, also while splatted) breaks out, `escapesPerStock` (1) times per stock
  (`fighter.escapes`, back on respawn; `fighter.canEscape`). The launch keeps `escapeKeep` (0.15)
  of its speed, the fighter hops up at `escapeHop`, gets its double jump and air dodge back, is
  intangible for `escapeIntangible` (24) frames (`fighter.escapeInvuln`) and its rally ends.
  Event `wriggle`; Game shoves everyone within `escapePushRadius` away (no damage,
  `escapePushStun` hitstun, event `shoved`). The HUD card shows a green dot while it's available;
  a human in a combo with one left gets a blinking "SHIELD: BREAK FREE!" prompt.
- **Renderer** (cosmetic): momentum ≥ `momentumBig` → speed lines and a bigger `MOMENTUM_WORDS`
  word; rally ≥ 2 → flames behind the fighter and an "xN RALLY!" counter that pops and heats up
  (yellow → orange → red → pink → violet); splat → flattened body against the surface, "SPLAT!",
  a crack decal, a peel puff. Sounds: `splat`, `unsplat`, a rising ping per rally hit, a whoosh
  on momentum hits.
- **Numbers** (`node tools/numbers.js`, mid-stage, brawler vs brawler): side strong standing 98%,
  running 91%, as a rally x3 finisher 80% (~18% earlier), running + x3 75%; bair x3 74% (90%
  alone); on a splatted victim fair 98% (123%), side 78%, side + x3 63%. `kos()` in
  tools/measure.js takes `vx`, `rally`, `splat`.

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

## Bobblehead art (js/bobble.js; cosmetic)

John picked this look (2026-12-19, desktop first) from five style explorations
(/mnt/project-files/art-styles/ in the project, not in the repo). Huge caricature heads on small
springy bodies: Brawler a cocky quiffed smirker, Kettle a grumpy old walrus whose spout is his nose
(the lid flies off when hit), Pip a buck-toothed eager sprout.
- figure.js still computes every pose (`poseFigure`); `drawFigure` / `drawRagdollFigure` hand any
  fighter whose character has art (`bobbleKey`: `character.art` or its lower-cased name) to
  `drawBobble` / `drawBobbleRagdoll`. Characters without art keep the rig drawing.
- The game's single-segment limbs become two-bone limbs (`ik`): the hand or foot goes the same
  way at the same share of its reach, and as far past it as the game's arm stretches, so a punch
  still lands on its hitbox. On the ground the hips drop until the lower foot touches the floor.
- Faces come from `pose.eye` (`FACES`: open/blink/narrow/wide/x/dizzy). The head lags the body's
  velocity on its spring. Per-character proportions and both palettes are `CHARS` in bobble.js
  (`pal[1]` is the mirror-match palette, chosen by `look.alt` from render.js `lookOf`).
- The slot colour is a halo: a first pass strokes every outlined shape wider in the rim colour,
  then the figure draws on top (skipped when see-through). The hit flash paints the fills white.
- Hurtboxes, ECBs and the simulation are unchanged. About +0.5 ms per fighter per frame on desktop.

## Game feel (render.js, sound.js; cosmetic)

- **Particles** (`PARTICLES` in render.js): debris flung along a hit's launch, a smoke trail behind a
  launched fighter from launch speed 7 (sparks from 12), dust from running, bounces and rolls,
  confetti from a KO, shards from a shield break. They advance once per step in `addEvents` and
  use a seeded scatter. Puffs draw behind the fighters, the rest in front.
- **Grab feel**: the grab reaches with both arms; the grabber's hands (`poseFigure`'s `extra.grip`) follow the held fighter
  through a throw's swing; the held fighter dangles, wobbles and flails with wide eyes; small
  words for a catch (`GRAB_WORDS`), each pummel, a throw (`THROW_WORDS`, plus shake, debris and
  ragdoll like a hit) and an escape; hot sparks stream off a thrown body while it can still hit.
  Sounds `grab`, `pummel`, `throw`, `grabescape`.
- **Poses** (js/figure.js, `poseFigure` → `drawFigure`): every pose is limb angles/lengths on
  one rig, so every character gets all of them: idle breathes and blinks, running swings arms and
  legs and leans in, rising tucks a knee, falling flails, landing squats, helpless wobbles with
  spiral eyes, attacking narrows the eye, hitstun shows X eyes (and the ragdoll), shield crouches
  behind a bubble sized to the body that shrinks with `shieldHp`, a roll is a cartwheel, a dodge
  is see-through with afterimages, a charge trembles inside a glow ring.

## Party: free-for-all, items, mutators

- **Lineups**: `new Game({ lineup: [{ kind: 'player' | 'cpu' | 'dummy', character?, level? }, …] })`,
  1–4 slots, overriding `players`/`opponent`. Ids are `p1…p4` / `cpu1…cpu4` by slot; spawns from
  `spawnsFor(stage, n)` (stage.js; 3: x −220/0/220, 4: ±250/±85, facing the centre);
  `game.players` is the number of human slots. Stocks, the squeeze and the winner work as before
  (last one with stocks wins). Slot colours: P1 red, P2 blue, P3 yellow, P4 green; the lone CPU
  of VS CPU stays violet, FFA CPUs take their slot's colour and a "CPU n" tag (`nameOf`, `slotColor`).
  The party select shows a panel per slot: P2–P4 cycle CPU → player → empty (empties gather at
  the end), CPUs' characters change with arrows; a gamepad's A (or the right-hand keyboard
  player's attack) joins its slot as a person.
- **Items** (js/items.js, numbers in `ITEM_KINDS` and `ITEM_RATES` in config.js):
  `new Game({ items: { rate: 'some' | 'lots' | { every, max, first }, kinds? }, itemSeed })`.
  `game.items` (an `ItemManager`, null without items) drops one every `every` frames of play while
  fewer than `max` are out, kind by `weight`, x seeded (an anvil aims near a random fighter); ids
  `item0…`. Stepped after projectiles, before grabs and hits. Items land on platform tops and fall
  off edges. Their hits go through `itemHit` (damage, `launchSpeed` with weight and this step's
  combat rules, hitstun, hit-pause; shields block; no rally), `hit` events carry `item`.
  - **bomb**: lands (`itemland`), fuse `fuse` frames, then a blast (`boom`) launching everyone
    within `radius` away from it. An attack whacks it (`itemwhack`; hitboxes reach it a little
    generously): it flies along the move's angle, its fuse cut to `whackedFuse`, and blows up on
    touching anyone (its whacker only after 30 frames) or the floor.
  - **soap**: a grounded fighter moving faster than `slipSpeed` over it slips (`slip`: hitstun
    `slipStun`, popped up, no damage) and it squirts the other way. Attacks knock it sliding.
  - **spring**: feet coming down through its top fling the fighter up at `launch` (`stunLaunch`
    if launched); walking across it does nothing. Event `spring`.
  - **anvil**: `itemwarn`, a shadow and a blinking "!" for `warn` frames, then it drops
    (`anvildrop`) at `fallSpeed`, hitting each fighter under it once (`clang` when it lands;
    shields take `shieldDamage`).
  - **glove**: touching it sets `fighter.powerFrames`/`powerMul`: that fighter's own hits launch
    × `mul` (combat.js `bonusLaunch`) for `frames`. Event `powerup`; a red ring while it lasts.
- **Mutators** (`MUTATORS` in config.js, js/mutators.js): `new Game({ mutator })` copies every
  character with `stats` factors (`makeCharacter`), multiplies `COMBAT` by `combat` factors and
  sets `MECHANICS` values: `moon` (gravity × 0.5), `bouncy` (bounces from lower speeds, more
  restitution, no splats), `bighits` (growth × 1.4), `ice` (ground friction × 0.12). `'random'`
  picks one per match (`pickMutator(name, matchNumber)`). The clock shows its name.

## Tutorial

TUTORIAL on the title (`?tutorial`; highlighted "NEW? START HERE" until finished once,
`localStorage`). A training game (brawler vs the dummy) with one prompt at a time in `#lesson`
(main.js fills it from js/tutorial.js; wording for keys, touch or gamepad by what was used last):
run, double jump, hit the dummy, a strong, a special, grab + throw, knock it off (it is set to
150%), and wriggle free (it fakes a combo on the player every few seconds until the player
wriggles; the sub-line explains flail). Each step is done when the game's events show it; the
last offers VS CPU or the menu. tests/tutorial.test.js plays it through.

## Character select

After VS CPU / party / 2 players / training on the title screen (`#select` in index.html, built and
driven by main.js): one card per `ROSTER` character with a portrait canvas (the same
`drawFigure`, one shared scale so sizes compare), the name, `stats` bars and the blurb (hidden
on short screens). Each player moves with their own left/right, confirms with attack (Enter
confirms for the next player), shield un-confirms or (P1) goes back; a click/tap on a card picks
for the next unconfirmed player. When everyone is ready the match starts. VS CPU shows the CPU's
pick, which rotates through the roster each select; training keeps the dummy. Picks stay for
rematches and the 2-key switch.
- **Sound** (js/sound.js): one synthesised sound per event type (`SOUNDS`): jump blips, landing
  thuds, whooshes, a bonk that deepens with hit strength plus a slide whistle on big launches,
  boings on bounces, a KO boom, shield tinks and a glassy shield break. No audio files. The
  AudioContext starts on the first key, click or touch (browser rule); the iPhone silent switch
  also mutes it. At most 4 sounds per step.

## Input

- **Gamepads** (js/gamepad.js): main.js polls `navigator.getGamepads()` once per step; the n-th
  connected pad drives `inputs[n]` (pad 1 → P1 …) through `input.set('pad', …)`, beside the
  keyboard and touch. Standard mapping: stick/d-pad move (stick up is also jump, a firm push),
  A attack, B special, X/Y jump, LB/RB/LT/RT shield; Start confirms and Back leaves in menus. Pads
  also drive the title (d-pad + A), the select (their own slot) and the winner screen.
- Devices only report held actions: `input.set(source, action, held)`. Actions: `left, right, up,
  down, jump, attack, special, shield`. `InputState.sample()` is called once per step and returns
  `{ dirX, dirY, up, down, jump, attack, special, shield, upPressed, downPressed, jumpPressed,
  attackPressed, specialPressed, shieldPressed }` (also `NO_INPUT`). Each `*Pressed` is true
  for exactly one step per press, even when the press was shorter than a step. `dirX`/`dirY` are
  -1/0/1; when both of a pair are held, the one pressed last wins. The fighter reads `dirY` (frames
  without it fall back to `up`/`down`).
- One player uses `KEY_BINDINGS` (arrows or WASD, J/X attack, L/C special, K/Z shield; ArrowUp/W
  are both `up` and `jump` = tap-jump, Space only jumps). Two players use `KEY_BINDINGS_2P`, one
  map each: P1 WASD/Space + F/C attack + E/B special + G/V shield, P2 arrows + `/` `.` Numpad0
  attack + `;` `'` Numpad2 special + `,` Right Shift Numpad1 shield; no key is in both maps or in
  `UI_KEYS`. One key may drive several actions (`attachKeyboard` maps code → actions) and
  returns `setBindings(map)` for the switch. Touch always drives P1, so on a phone P2 stands
  still. Touch ▲ is `up` only (no tap-jump): JUMP is its own button.
- The keyboard binds by `KeyboardEvent.code` (physical keys), ignores keys
  pressed with Ctrl/Cmd/Alt, and releases everything on blur or when the tab is hidden.
- Attack (J or X, the ATTACK button) and special (L or C) are one action each. The fighter picks
  the move from its state and the held direction. Shield + attack on the ground grabs (touch:
  hold SHIELD and tap ATTACK); while holding, attack pummels and a direction throws.
- View toggles and the mode switch are not actions. `UI_KEYS` (backquote for debug, H for boxes,
  2 for players, M for sound) are handled by
  main.js's own keydown listener, so they never reach `InputState` or the simulation.
- To add an action: add it to `ACTIONS` and the frame built in `sample()` (input.js), bind keys in
  `KEY_BINDINGS` and both maps of `KEY_BINDINGS_2P`, add a `data-action` button in index.html if touch needs it, then use it in
  fighter.js. Add tests.

## Touch and iPhone

- Controls:
  - Bottom-left, a d-pad cross: ▲ and ▼ (smaller) stacked in the middle, ◀ and ▶ either side at
    mid height, so it is only two small buttons tall. ▲ is the up direction (up attacks, up
    special, up throw, ledge climb), not jump.
  - Bottom-right: JUMP (big) in the corner and SHIELD, ATTACK, SPECIAL on an arc around it along
    the thumb's sweep (left, up-left, up: θ 186°, 142°, 88° from Jump's centre, radii from the
    `--btn*` sizes, so the arc keeps its shape on every phone). Shield + ◀/▶ rolls; **grab = hold
    SHIELD and tap ATTACK**, then a direction (◀ ▶ ▲ ▼) throws and ATTACK pummels.
  - Small sound and hitbox/hurtbox toggles top-right, and a ☰ button top-left that goes back to the
    title screen.
  - Checked on iPhone SE landscape (568×320 CSS viewport in Playwright; buttons 46–71 px) and
    iPhone 14 Pro landscape: no buttons overlap, and they cover less of the main platform's ends
    than the old three-button rows did.

  They show when `(pointer: coarse)` matches, or on the first touch.
- touch.js uses Touch Events for fingers (cancelling them stops iOS scrolling, zoom and the
  magnifier) and Pointer Events for mouse/pen. After every event, every finger is re-hit-tested
  against padded button rects (nearest centre wins), so multi-touch and sliding between buttons
  work. ▲ and ▼ only count for a finger that started on them (and hasn't left them), so sliding
  ◀ ↔ ▶ across the middle of the cross keeps steering (left of the centre = ◀) instead of dropping
  through a platform or turning an attack into an up attack.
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

**Match loop (done):** 3 stocks (now 2), blast zones on all four sides, respawn invincibility (bubble),
HUD cards with percent and stocks along the top centre, a name tag over each fighter, title screen
(VS CPU, 2 players, training), 3-2-1-GO countdown, slow-motion GAME! finish, winner screen,
rematch.

**Feel and polish (done):** launch particles, shield (with breaks), roll, air dodge, a lying-flat
hurtbox, synthesised sound effects, idle/run/fall/attack/hurt poses; tests.

**Mechanics v2 (merged to main as PR #9):** everything below, built
on `claude/project-thread-mo5s0m` and retuned together.
- Foundation: up/special inputs with tap-jump, full movesets with fallbacks, multi-hitbox moves
  (sweet spots, hit groups), charge, motion, landing lag, helpless, armor, onLand, weight,
  fast-fall, projectiles, floaty physics (full hop ~1.1 s).
- Characters of different sizes: body rigs (`body`, `deriveBoxes`), the rig-driven renderer
  (figure.js), scaled ragdolls and effects, slot rims, Kettle (heavy) and Pip (small, seed shot and
  leaf-a-rang), the character select, `?p1`/`?p2`.
- Match pace and recovery: ledges (auto grab, hang, climb, getup attack, ledge jump, anti-stall),
  2 stocks, match clock, overtime squeeze, CPU vs CPU games and tools/matchlength.js, CPU ledge
  recovery.
- Grabs and throws for every character: grab, pummel, four throws, thrown-body hits, CPU grabs;
  Kettle's slow wide grab and heavy throws, Pip's quick grab and combo throws; ledge attacks for
  all.
- Signature mechanics: momentum hits, rally (throws and thrown bodies count), wall splat, flail.
- Balance for people (growthScale 1.15, charge × 1.25, overtime to × 5 in 12 s): see "What the
  defaults give". CPU specials (projectiles from range, dashes, armored swings, rare slams).
- Touch: a ◀ ▲ ▼ ▶ cross and SHIELD / ATTACK / SPECIAL / JUMP on the right; grab = SHIELD + ATTACK.
- Needs a human playtest: feel of the floatiness, whether KOs at ~100% feel right, Kettle's and
  Pip's balance, overtime pressure, and the touch layout on a real iPhone.

**Party brawler (on `claude/project-thread-t6n70e`, from the CRO research):**
- The four fixes: overtime launch growth capped at × 1.75 and shown on the clock; the victim's
  wriggle-free escape and a 3× stronger, visible flail; CPU levels (easy/normal/hard) with
  shielding, spacing, finishers and mistakes; the 60-second tutorial and the "Two lives" tagline.
- Party: 3–4 fighter free-for-all (people and CPUs), gamepads, items (bomb, soap, spring, anvil,
  glove) and mutators (moon, bouncy castle, big hits, ice rink), rules on the select screen.
- Needs a human playtest: whether KOs now come from fighting before overtime, the wriggle's
  strength, item frequency, 4-player readability on a phone.

**Bobblehead art (on `claude/project-thread-nno29q`):** the fighters' new look, see "Bobblehead
art". `?art=classic` keeps the old one for comparison.

**Not built yet (deliberately):**
- Directional influence (DI; flail replaces it); knockdowns and techs; air grabs.
- Ledge trumping, ledge rolls; a respawn platform.
- Crouch.
- A moving camera; more stages.
- Music; teams; holding and throwing items (items act on touch or when hit).
