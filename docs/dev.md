# Running, debugging, testing

URL flags, debug views, `window.__game`, the test files and tools, and how to verify visible or touch changes with Playwright. Read before driving the page, writing tests, or taking screenshots.

## Run, test, debug

- Serve: `python3 -m http.server 8000` and open http://localhost:8000. ES modules don't load from `file://`.
- Test: `npm test` (runs `node --test`, Node 20+). Tests live in `tests/` and cover the pure modules.
  GitHub runs them on every pull request and on main (.github/workflows/test.yml).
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
  join as people), `?tutorial` the lesson, `?gauntlet` the Gauntlet (`?gauntlet=6` from fight 6). `?p1=<key>&p2=…&p3=…&p4=…` (keys of `CHARACTERS`:
  `brawler`, `kettle`, `pip`) pick the characters and skip the select; in VS CPU `p2` is the
  CPU's. Rules (also set on the select screen, remembered in `localStorage`):
  `?level=easy|normal|hard`, `?items=off|some|lots`, `?mutator=moon|bouncy|bighits|ice|random|none`,
  `?stage=arena|construction|random` (see [stages.md](stages.md)).
- In a match the 2 key switches between one and two players (restarting the match); on the title
  screen it starts two players. Esc (on touch, the top-left ☰ button) goes back to the title.
  `__game.startMatch('cpu' | 'party' | '2p' | 'training' | 'tutorial')` (with the current
  `__game.picks`, `__game.slots` and `__game.settings`),
  `__game.showSelect(mode)`, `__game.showMenu()`; `__game.setPlayers(n)` still works.
- `?art=classic` draws the fighters with the original rig art instead of the bobbleheads (`setArt` in figure.js).
- `?camera=0` keeps the whole camera box in view instead of framing the fighters.
- `?render=3d` draws with the experimental Three.js renderer (js/render3d.js); see docs/presentation.md.
  It hands over to 2D if it can't load or runs slowly; `?fallback=0` stops that (use it for
  headless Chromium, whose software graphics would otherwise be too slow).
  Headless Chromium needs `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader` for
  WebGL; wait for `__game.renderer.ready` (Three.js loads asynchronously) before stepping or drawing.
- `?netsim=120` turns VS CPU into an online match over a fake link with a 120 ms round trip
  (`&jitter=<ms>&loss=<0–1>` add jitter and loss): rollback netcode against a local copy, with a
  readout of rollbacks, stalls and desyncs at the top left. `__game.net` holds the peers. See
  [netplay.md](netplay.md).
- Online: `?room=CODE` opens a room link (the JOIN screen); `?server=<url>` uses another room
  server (`http://127.0.0.1:8787` for `wrangler dev` in server/); `?rtc=0` skips WebRTC and relays
  through the server. `__game.openOnline()` opens the room screen; `__game.online` is
  `{ session, link, room }` while in a room. See [online.md](online.md).
- The screens live in js/screens.js; `__game.app` is the state they share with main.js
  (screen, mode, slots, picks, settings, game, online).
- `?stats` records playtest numbers (js/matchstats.js): each finished match's length, KO percents and times,
  overtime KOs, damage per second per fighter, splats and rally hits, kept in localStorage (last 50)
  and shown on the winner screen as text with a COPY STATS button. `?stats=clear` wipes them. The
  totals line matches tools/matchlength.js's terms so a person's matches compare with the bots'.
- `?mute` starts with sound off; M (or the speaker toggle on touch) mutes and unmutes, remembered in
  `localStorage`. `?music=0` starts with the music off; N toggles just the music (remembered).
  `__game.music` (track, pace) and `__game.clips` (the KO clip recorder: `recording`, `clip`).
- `?rumble=0` keeps a controller still (every page; see [input.md](input.md)).
- `window.__game` is `{ game, input, inputs, renderer, sound, loop, debug, gamepads, settings, setBoxes, setPlayers, setMuted, startMatch, showMenu, showSelect, picks, lesson, slots }` (`input`
  is player 1's `InputState`, `inputs` has one per slot, 4). `__game.loop.stop()` freezes
  the loop so you can call `game.step(frame)` by hand and then `renderer.draw(game, 1)`, which is
  handy for frame-exact screenshots. Call `renderer.addEvents(game.events, game.frame, game)` after
  each step too if the camera should follow (and `renderer.holdStep(game)` while `renderer.holding`). `game.step(frame)` drives player 1 only. For scripted
  fights, pass one InputFrame per fighter in slot order: `game.step([p1Frame, p2Frame])` (`NO_INPUT` from
  input.js is "nothing pressed").


## Tests and tools

```
tests/sim.test.js      movement, collision, buffers, determinism
tests/demolition.test.js  the Demolition Site: surfaces, breaking through, collapses, barrels, the load, limp, rollback and netplay
tests/demolition-pace.test.js  its two paces: retimed moves, CPUs taking turns, one stage event at a time, the original unchanged
tests/demolition-controls.test.js  its crane controls: what presses them, when they answer, which side, CPUs using them, rollback
tests/demolition-loo.test.js  its portable toilet: when and where it comes, walking into it, through it and under it, its bowl, CPUs, rollback
tests/demolition-front.test.js  the front page's line-up on both breakable stages, and the results' places and numbers
tests/demolition-marks.test.js  soot, dust and scuffs on the fighters: who gets them, how they wear off
tests/steady.test.js  how the breakable stages keep their frame rate: when the picture is turned down, up, or left
tests/fuse.test.js  drawing many parts as one: same place, moving parts left alone, mirrored ones the right way out
tests/demolition-room.test.js  fighters easing each other apart on both breakable stages, and passing round each other in the picture
tests/demolition-framing.test.js  what its camera frames: a straggler left out of a crowd, never the person's own fighter or a duel
tests/demolition-swings.test.js  its attack trails: every attack knows what it hits with, blades and wakes
tests/demolition-daylight.test.js  its evening: one way from sunset to night by the match clock, the floodlights striking
tests/demolition-storm.test.js  the storm: builds up one way, dry at first, lightning that can't flicker fast, the same for everybody
tests/demolition-light.test.js  the lamps blasts and blows light (always as many of them), how thick the haze is, the fighters' own front light
tests/films.test.js      the film of fire and smoke: a place for every frame, playing it forwards and round, the pictures' size, the solver that made it
tests/pages.test.js      every script parses and has what the others import from it; every file the pages, style sheets and loading screens ask for is there, by a relative address; the shapes of rubble
tests/demolition-props.test.js  its drums, blocks and lumps: lifting, throwing, catching, dropping, CPUs using them, rollback and netplay
tests/demolition-practice.test.js  its practice mode: every listed move comes out by the keys shown, the site mends, the dummy resets
tests/airport.test.js  the Airport: glass, the engine, the buggy, the take-off, its light and framing, rollback and online
tests/airport-look.test.js  its clouds: only drawn off the ground, through them once without a jolt; rounded boxes the right size and the right way out
tests/airborne.test.js    how the 3D fighters look in the air: from push off to landing without a still pose, leaps, the tucked second jump
tests/evade.test.js    how the 3D fighters roll, dodge, hang and climb, on the real models: on the floor all the way round, hands on the corner, the foot that stays up
tests/demolition-reeling.test.js  how a body takes a hit there, on the real models: gives where struck, no other pose for a frame, stays with the fighter (over a brink too), gets up once
tests/demolition-alive.test.js  what fighters notice there, on the real models: looking, ducking, teetering, slumping, no jumps, no change to the match
tests/stage-fighters.test.js  Napoleon and the Professor on both breakable stages: retimed specials, hat, cannon and holes among breaking floors, engine and take-off, rollback and online
tests/demolition-flow.test.js  smooth motion there, on the real models: turning jumps nothing, blows land where they did, planted feet don't skate, heads and fists don't flip
tests/roll.test.js     how fast a limb rolls about its own length
tests/demolition-sway.test.js  how its hung planks and beams give under weight and blows (drawing only)
tests/cpu.test.js      CPU movement, attacks, grabs, specials (projectiles, dash, armored moves), Kettle/Pip recovery, determinism
tests/chud-juiceboy.test.js  Chud's Tackle and hip thrust, Juice Boy's jug (fill, Gusher, overflow, CPU pours before overflowing)
tests/chud-fair.test.js  how his hip thrust looks, on the real models: the arch, the wink, the star of his buckle, its trail and burst, and that the star is on whoever it hits
tests/signature.test.js  the other four's signature moves on the real models: the cap, the gum, the horse and hat, the hair; faces that never tear and go back to normal; the bursts; and whoever lands a blow being up against whom they hit: ten hits at full reach, lunging feet, spins to either side, the trail going along
tests/combat.test.js   hits, knockback, hitstun, hit-pause, trades, the dummy, bounces, KO events
tests/ragdoll.test.js  ragdoll start, spin, limb lengths, lying flat, standing up, determinism
tests/model3d.test.js  the skinned 3D models (Chud, Juice Boy, the Slugger, Napoleon, the Professor): file size, skin weights, credit, posing, animator, key poses, the juice gauge, the bat through its hitboxes, his fists closed on the bat, his batting stance, his closed mesh, his clips and rage
tests/materials3d.test.js  what the 3D fighters are made of: every region has a material, every model file is baked, the shader patch finds its places in Three's
tests/render3d.test.js  the ?render=3d prototype: no remote imports, main.js loads it only behind the flag, vendored Three.js, a sky theme per stage, which frames and limb steps smear, damage cards, the KO rules shared with 2D, the boss and dummy rigs, the blink, the words and KO flare drawn over it, the replay, the clip's layers and the power-up effects
tests/fallback.test.js  when ?render=3d gives up for 2D: the slow-frame watch and main.js's switch
tests/players.test.js  two-player mode: spawns, per-player input, hits between players, key bindings
tests/characters.test.js  data-driven characters, self-hits, same-frame hits on one victim
tests/match.test.js    stocks, four-sided blast zone, respawn invincibility, countdown, winner, draw
tests/combos.test.js   every fighter has a real two-hit combo on every other, and none that goes on for ever (tools/combos.js)
tests/defense.test.js  shield, shield hits and breaks, roll, air dodge, intangibility, lying-flat hurtbox
tests/duck.test.js     ducking: down and up at once, tapping it, sliding out of a run, what goes over it and what doesn't, what comes straight out of it, platforms, carrying, CPUs against it
tests/duck-look.test.js  how it looks and sounds, on the real models: as low as its hurtbox, quick both ways, feet that stay put, the bat, the hat and the hair, no dance in between, the shoe and the taunt
tests/moves.test.js    move slots, up that aims and doesn't jump, charge, several hitboxes/groups, motion, landing lag, helpless, onLand, armor, fast-fall, weight
tests/projectile.test.js  spawning, bounces, fizzles, hits, shields, clanks, blast zone
tests/mechanics.test.js  momentum hits, rally, wall/ceiling splat, flail, CPU flail, determinism
tests/tuning.test.js   jump heights/airtimes, KO percents (strongs, bair, bthrow, rally x3, weight classes) and combo advantage stay in their design ranges
tests/roster.test.js   every move of every character vs every character, deriveBoxes, sizes on the stage, seed shot, leaf-a-rang, pair fights,
                       grab/pummel/four throws for every pair, ledge grab + getup attack for every character
tests/ledge.test.js    ledge grab/hang/climb/getup attack/ledge jump/let go, regrab rules, one per ledge, grab box scaling
tests/pace.test.js     2 stocks, match clock, overtime squeeze (zone + launch), CPU vs CPU, CPU ledge recovery, the Sprint 1 pace goals on every stage
tests/escape.test.js   wriggle free (escape), flail that never speeds a rise
tests/camera3d.test.js the 3D camera: closer than 2D, nobody lost on either stage or screen shape, easing, edge markers
tests/camera.test.js  camera framing, KO forecast (matches the real outcome, never changes the game), KO-hit effects, match-point hold/zoom/slow motion, instant replay, no comic words
tests/spam.test.js     stale moves (multiplier, queue, multi-hit, projectiles), Pip's seed cooldown/limit, up-special ground cooldowns, snapshots, spam bots lose to the CPU
tests/cpulevels.test.js  CPU levels, shielding, spacing, finishers, CPU wriggling, free-for-all targeting
tests/supers.test.js   the supers: once a life and only once it goes off, what stops each one, misses, shields, the gun's fuse and who it is for, the box's luck, breakable stages, CPUs using and dodging them, against a person as well (one on one and four at a time, every stage and level), rollback and online
tests/supers-page.test.js  what the pages make of them: keys, pad and touch, the select's and practice's lines, a sound for each, the heartbeat, rumble, the camera while he is up there
tests/gauntlet.test.js the Gauntlet: teams, the Big Kettle boss, continues and score, the tracker, the hard-CPU clear rate
tests/party.test.js    free-for-all lineups, items (each kind, drops, determinism), mutators
tests/gamepad.test.js  standard mapping, pad → player, menu edges
tests/tutorial.test.js the lesson played through step by step
tests/bobble.test.js   bobblehead art draws every frame of a CPU brawl (upright and ragdoll) without touching the game
tests/response.test.js press-to-response through InputState for every character, coyote time, jump + attack short-hop aerial, run-start burst, remembered directions, late grabs
tests/feel.test.js     how moving and hitting feel, in numbers, for every fighter: how soon a run stops and turns, steering in the air, taps and holds of jump, fast-falls, freezes, the snap a hard launch starts with
tests/impact.test.js   how a blow shows, sounds and shakes the pad: its weight, the camera's knock and zoom, how far it is to being up against whom it struck and where the two meet, smoke behind a body in flight, dust off feet, the sound's samples, rumble
tests/heft.test.js     on the breakable stages: loose things slide, topple and never sink; weight in body hits; the engine's roof; no life lost after the end
tests/cpupress.test.js CPU follow-ups, edge-guards, combo reaction, aim prediction, no aerials that land before they hit
tests/grab.test.js     grabs, grab vs shield/attack, hold time and mashing, pummels, the four throws, thrown-body hits, releases, CPU grabs
tests/grapple.test.js  the 3D look of grabs: every hold/pummel/throw is there, smooth and in step; the curves they and throws use
tests/looks.test.js   the Looksmaxxer: glass face (launch, hitstun, not lying), Ring Light stun and cooldown, Mog shove/glow-up/face ends it, selfie-stick tip, snapshot, CPU specials
tests/napoleon.test.js  Napoleon: the hat and the tantrum, the cannon and whose shot it is, the horse, the aimed barrel, the counter, the repeated slap, rollback with gadgets out, his 3D model (hand in his waistcoat, two faces, the sabre's reach), his CPU
tests/professor.test.js  the Professor: the hair and Critical Mass, the well, the note, the wormhole anyone can use, slow time, the throws, rollback with all of it out, his CPU, his 3D model (hair, reach of the bob and bow, both arms showing)
tests/slugger.test.js  the Slugger: the Juice (timing, once per stock, buffs, crash, armor, hit out of), KO*, charged Fungo, snapshot fields, CPU Juice, the jab's three hits, the sweet spot, batting shots back, the pogo, quake and roar events
tests/matchstats.test.js  ?stats playtest recorder: every KO with percent and time, the copyable text
tests/hazards.test.js  stage keys, the tilted seesaw plank, seesaw tip/slam/catapult, wrecking-ball timer/hit/shield, ballAhead, CPU dodging the ball
tests/snapshot.test.js Game.snapshot/restore round trips: every character pair, both stages, items, mutators, free-for-all, KOs and match end; text form; checksums
tests/determinism.test.js lint of the pure modules: no Math.hypot, **, unrounded trig/exp/log/pow, Math.random, time or DOM
tests/netplay.test.js  input encoding, prediction, event dedupe, perfect link, seeded matches over a bad fake network, rollback depth at 100 ms, desync → resync, KOs shown once
tests/session.test.js  online sessions of 2-4 over fake links: picks, host rules, CPUs, lossy matches identical on every page, late joiner, leaver and frozen tab, old server, version mismatch, silence, bad data
tests/sounds.test.js   the recordings and their index, every name anything asks for, the sound book on both paces, who may cry out, what is only heard where the 3D models act it out, whole matches on paper, listening never changes a match
tests/music.test.js    music tracks: pattern shapes, notes per step, track per screen, overtime tempo
tests/clip.test.js     KO clips: container pick (WebM, MP4 fallback) and clip size
tests/server.test.js   the room server: codes, seats, key, expiry, what is relayed, routes, Origin check, rate limits, TURN credentials (fake bindings)
tools/netsim.js        `node tools/netsim.js [n] [seed] [rtt] [jitter] [loss] [people]`: n online CPU matches (2-4 people) over a fake network; identical end state, rollback/stall stats
tools/measure.js       measurement helpers (jumpStats, kos/koPercent, frameAdvantage, throwResult/throwKoPercent); not loaded by the page
tools/spambot.js       `node tools/spambot.js [n] [seed] [kind|all] [stage]`: a bot that spams one move vs the normal CPU (anti-spam proof)
tools/numbers.js       `node tools/numbers.js` prints every physics/KO number, and an attacker × victim table for the roster
tools/gauntlet.js      `node tools/gauntlet.js [runs] [seed] [pilot] [character|roster]`: whole Gauntlet runs flown by a CPU; clear rate, losses per fight, run length
tools/supers.js        `node tools/supers.js [site|airport|classic] [n] [seed]`: CPU matches of four; how often each super is tried, goes off, lands and knocks somebody out, wins, length (docs/supers.md)
tools/superuse.js      `node tools/superuse.js [n] [seed] [level] [person]`: matches with somebody in the first place, one on one and four at a time, every stage and the Gauntlet; how often the CPUs use their supers on them (docs/supers.md)
tools/listen.js        `node tools/listen.js [site|airport|classic] [n] [seed] [fighters] [names]`: what CPU matches sound like, on paper: cries a minute, how much of the time, how many at once, which recordings (docs/sound.md)
tools/sounds.html      a page: every sound on a button, by fighter and by stage; mark the ones that are wrong and copy the list. Live at /tools/sounds.html, linked from nowhere
tools/combos.js        `node tools/combos.js [slower|original] [percent] [attackers] [victims]`: which second hits land before the victim can act; `chains` first: the longest string it can find
tools/shade.js         `node tools/shade.js [chud juiceboy slugger napoleon professor]` bakes creases, thin parts and the way hair is combed into the model files (docs/presentation.md); run it when one is made anew
tools/film.js          `node tools/film.js [blast|jet|flame|puff0..3 [cells]] | pack`: simulates fire and smoke and films it into assets/film/ (docs/demolition.md, "Smoke and fire"); run it again when js/demolition/films.js changes
tools/flow.js          the solver it uses: a box of air with heat, fuel and soot in it
tools/titlefilm.js     `node tools/titlefilm.js [demolition|airport] [film|stills|cards] [quick]`: shoots the title's two films, the loading screens and the pictures shared links show, out of the game (docs/presentation.md, "The title"); run it again when the stages or fighters look different. Needs the site served, Playwright and ffmpeg
tools/soak.js          `node tools/soak.js [site|airport|classic] [n] [seed]`: random matches with button-mashers, looking for crashes, NaN, stuck CPUs, endless matches and rollback differences. Run it in Bun too (Safari's engine): the lines must be the same
tools/matchlength.js   `node tools/matchlength.js [n] [seed] [p1 p2 | roster] [stage]`: n CPU-vs-CPU matches under MATCH; length, KO-percent stats and the share of KOs before overtime
                       (tools/ is served by Pages too; harmless: the page never loads it)
```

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

