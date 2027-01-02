# Running, debugging, testing

URL flags, `window.__demo`, the test files and tools, and how to verify visible or touch changes with Playwright. Read before driving the page, writing tests, or taking screenshots.

## Run, test, debug

- Serve: `python3 -m http.server 8000` and open http://localhost:8000. ES modules don't load from `file://`.
- Test: `npm test` (runs `node --test`, Node 20+). Tests live in `tests/` and cover the pure modules.
  GitHub runs them on every pull request and on main (.github/workflows/test.yml).
- The pages: `index.html` (the front page), `demolition.html` and `airport.html` (the two stages, which share everything but the
  stage), `tools/sounds.html` (every sound on a button).
- A stage's page takes `?mode=` to skip its menu (`chud`, `kettle`, `slugger`, `napoleon`, `professor`, `2p`, `watch`, `practice` with
  `&who=slugger`), `?fighters=2`, `?pace=slower|original`, `?cpu=easy|normal|hard`, `?seed=N`, `?quality=high|medium|low`, `?fps=1`, `?touch=1`,
  `?mute`, `?rumble=0`: see "Running it" in [demolition.md](demolition.md). Online: `?online=1`, `?room=CODE`, `?server=<url>`
  (`http://127.0.0.1:8787` for `wrangler dev` in server/) and `?rtc=0`: [online.md](online.md).
- M mutes, N stops just the music (both remembered in `localStorage`), backquote shows the frame rate. Esc (on touch, the ☰ button) goes
  back to the menu.
- `window.__demo` on a stage's page is `{ loop, view, inputs, lobby, game, screen, start, menu, advance, draw, … }` (the end of
  js/demolition/main.js). `__demo.loop.stop()` freezes it, `__demo.advance(frames)` steps match and view together and
  `__demo.draw()` draws, which is how to take frame-exact screenshots. In Node, `siteGame` and `airportGame` (match.js) give the
  same match without a page: `game.step([frame, …])`, one InputFrame per fighter in order of place (`NO_INPUT` from input.js is "nothing
  pressed"; a place left `undefined` is its CPU's).
- Headless Chromium draws WebGL in software with `--use-angle=swiftshader --enable-unsafe-swiftshader`: about a second a picture, so
  stop the loop and step by hand.

## Tests and tools

```
tests/sim.test.js      movement, collision, buffers, determinism
tests/demolition.test.js  the Demolition Site: surfaces, breaking through, collapses, barrels, the load, limp, rollback and netplay
tests/demolition-pace.test.js  its two paces: retimed moves, CPUs taking turns, one stage event at a time, the original unchanged
tests/demolition-controls.test.js  its crane controls: what presses them, when they answer, which side, CPUs using them, rollback
tests/demolition-loo.test.js  its portable toilet: when and where it comes, walking into it, through it and under it, its bowl, CPUs, rollback
tests/home.test.js     the front page: plain links to what there is, where links to the old 2D game go now, what the arrow keys choose
tests/hud.test.js      the heads-up display through whole matches on both stages: no words come up on a hit, a super or a knockout
tests/trouble.test.js  what the game says when it can't run: no 3D graphics, a file that didn't come, too slow; models asked for twice
tests/demolition-front.test.js  the stages' own menu and its line-up of fighters, and the results' places and numbers
tests/demolition-marks.test.js  soot, dust and scuffs on the fighters: who gets them, how they wear off
tests/steady.test.js  how the stages keep their frame rate: when the picture is turned down, up, or left, and when there is no more to be done
tests/fuse.test.js  drawing many parts as one: same place, moving parts left alone, mirrored ones the right way out
tests/demolition-room.test.js  fighters easing each other apart on both breakable stages, and passing round each other in the picture
tests/demolition-framing.test.js  what its camera frames: a straggler left out of a crowd, never the person's own fighter or a duel
tests/demolition-swings.test.js  its attack trails: every attack knows what it hits with, blades and wakes
tests/demolition-daylight.test.js  its evening: one way from sunset to night by the match clock, the floodlights striking
tests/demolition-storm.test.js  the storm: builds up one way, dry at first, lightning that can't flicker fast, the same for everybody
tests/demolition-light.test.js  the lamps blasts and blows light (always as many of them), how thick the haze is, the fighters' own front light
tests/films.test.js      the film of fire and smoke: a place for every frame, playing it forwards and round, the pictures' size, the solver that made it
tests/pages.test.js      every script parses and has what the others import from it; nothing from elsewhere; every file the pages, style sheets and loading screens ask for is there, by a relative address; the models' credit; class names of their own; the shapes of rubble
tests/demolition-props.test.js  its drums, blocks and lumps: lifting, throwing, catching, dropping, CPUs using them, rollback and netplay
tests/demolition-practice.test.js  its practice mode: every listed move comes out by the keys shown, the site mends, the dummy resets
tests/airport.test.js  the Airport: glass, the engine, the buggy, the take-off, its light and framing, rollback and online
tests/airport-look.test.js  its clouds: only drawn off the ground, through them once without a jolt; rounded boxes the right size and the right way out
tests/airborne.test.js    how the fighters look in the air: from push off to landing without a still pose, leaps, the tucked second jump
tests/evade.test.js    how the fighters roll, dodge, hang and climb, on the real models: on the floor all the way round, hands on the corner, the foot that stays up
tests/demolition-reeling.test.js  how a body takes a hit there, on the real models: gives where struck, no other pose for a frame, stays with the fighter (over a brink too), gets up once
tests/demolition-alive.test.js  what fighters notice there, on the real models: looking, ducking, teetering, slumping, no jumps, no change to the match
tests/stage-fighters.test.js  Napoleon and the Professor on both breakable stages: retimed specials, hat, cannon and holes among breaking floors, engine and take-off, rollback and online
tests/demolition-flow.test.js  smooth motion there, on the real models: turning jumps nothing, blows land where they did, planted feet don't skate, heads and fists don't flip
tests/roll.test.js     how fast a limb rolls about its own length
tests/demolition-sway.test.js  how its hung planks and beams give under weight and blows (drawing only)
tests/cpu.test.js      CPU movement, attacks, grabs, specials (projectiles, dash, armored moves), Juice Boy's recovery, determinism
tests/chud-juiceboy.test.js  Chud's Tackle and hip thrust, Juice Boy's jug (fill, Gusher, overflow, CPU pours before overflowing)
tests/chud-fair.test.js  how his hip thrust looks, on the real models: the arch, the wink, the star of his buckle, its trail and burst, and that the star is on whoever it hits
tests/signature.test.js  the other four's signature moves on the real models: the cap, the gum, the horse and hat, the hair; faces that never tear and go back to normal; the bursts; and whoever lands a blow being up against whom they hit: ten hits at full reach, lunging feet, spins to either side, the trail going along
tests/combat.test.js   hits, knockback, hitstun, hit-pause, trades, the dummy, bounces, KO events
tests/model3d.test.js  the fighters' models: file size, skin weights, credit, posing, animator, key poses, the juice gauge, the bat through its hitboxes, his fists closed on the bat, his batting stance, his closed mesh, his clips and rage
tests/materials3d.test.js  what the fighters are made of: every region has a material, every model file is baked, the shader patch finds its places in Three's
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
tests/roster.test.js   every move of every character vs every character, deriveBoxes, sizes on the stage, pair fights,
                       grab/pummel/four throws for every pair, ledge grab + getup attack for every character
tests/ledge.test.js    ledge grab/hang/climb/getup attack/ledge jump/let go, regrab rules, one per ledge, grab box scaling
tests/pace.test.js     2 stocks, match clock, overtime squeeze (zone + launch), CPU vs CPU, CPU ledge recovery, the pace goals
tests/escape.test.js   wriggle free (escape), flail that never speeds a rise
tests/camera.test.js  the camera's arithmetic: nobody lost on either stage or screen shape, easing; the KO forecast matches the real outcome and never changes the game
tests/spam.test.js     stale moves (multiplier, queue, multi-hit, projectiles), cooldowns and limits on shots, up-special ground cooldowns, snapshots, spam bots lose to the CPU
tests/cpulevels.test.js  CPU levels, shielding, spacing, finishers, CPU wriggling, free-for-all targeting
tests/supers.test.js   the supers: once a life and only once it goes off, what stops each one, misses, shields, the gun's fuse and who it is for, the box's luck, breakable stages, CPUs using and dodging them, against a person as well (one on one and four at a time, every stage and level), rollback and online
tests/supers-page.test.js  what the pages make of them: keys, pad and touch, the menu's and practice's lines, a sound for each, the heartbeat, rumble, the camera while he is up there
tests/lineup.test.js   line-ups of up to four people and CPUs: ids, spawns, whose input is whose, one winner
tests/gamepad.test.js  standard mapping, pad → player, menu edges
tests/response.test.js press-to-response through InputState for every character, coyote time, jump + attack short-hop aerial, run-start burst, remembered directions, late grabs
tests/feel.test.js     how moving and hitting feel, in numbers, for every fighter: how soon a run stops and turns, steering in the air, taps and holds of jump, fast-falls, freezes, the snap a hard launch starts with
tests/impact.test.js   how a blow shows, sounds and shakes the pad: its weight, the camera's knock and zoom, how far it is to being up against whom it struck and where the two meet, smoke behind a body in flight, dust off feet, the sound's samples, rumble
tests/heft.test.js     on the breakable stages: loose things slide, topple and never sink; weight in body hits; the engine's roof; no life lost after the end
tests/cpupress.test.js CPU follow-ups, edge-guards, combo reaction, aim prediction, no aerials that land before they hit
tests/grab.test.js     grabs, grab vs shield/attack, hold time and mashing, pummels, the four throws, thrown-body hits, releases, CPU grabs
tests/regrab.test.js   nobody can be thrown and caught again for ever, in any pairing
tests/grapple.test.js  the look of grabs: every hold/pummel/throw is there, smooth and in step; the curves they and throws use
tests/napoleon.test.js  Napoleon: the hat and the tantrum, the cannon and whose shot it is, the horse, the aimed barrel, the counter, the repeated slap, rollback with gadgets out, his 3D model (hand in his waistcoat, two faces, the sabre's reach), his CPU
tests/professor.test.js  the Professor: the hair and Critical Mass, the well, the note, the wormhole anyone can use, slow time, the throws, rollback with all of it out, his CPU, his 3D model (hair, reach of the bob and bow, both arms showing)
tests/slugger.test.js  the Slugger: the Juice (timing, once per stock, buffs, crash, armor, hit out of), charged Fungo, snapshot fields, CPU Juice, the jab's three hits, the sweet spot, batting shots back, the pogo, quake and roar events
tests/report.test.js   the match report and the machine test as text
tests/bowling.test.js  on the stages: whoever is sent flying knocks others over
tests/lug.test.js      on the stages: picking up, carrying and throwing somebody who is knocked out
tests/snapshot.test.js Game.snapshot/restore round trips: every character pair, shots, four CPUs on both stages, KOs and match end; text form; checksums
tests/determinism.test.js lint of the pure modules: no Math.hypot, **, unrounded trig/exp/log/pow, Math.random, time or DOM
tests/netplay.test.js  input encoding, prediction, event dedupe, perfect link, seeded matches over a bad fake network, rollback depth at 100 ms, desync → resync, KOs shown once
tests/session.test.js  online sessions of 2-4 over fake links: picks, host rules, CPUs, lossy matches identical on every page, late joiner, leaver and frozen tab, old server, version mismatch, silence, bad data
tests/sounds.test.js   the recordings and their index, every name anything asks for, the sound book on both paces, who may cry out, whole matches on paper, listening never changes a match
tests/music.test.js    music tracks: pattern shapes, notes per step, a track for every stage
tests/server.test.js   the room server: codes, seats, key, expiry, what is relayed, routes, Origin check, rate limits, TURN credentials (fake bindings)
tools/netsim.js        `node tools/netsim.js [n] [seed] [rtt] [jitter] [loss] [people] [site|airport|plain]`: n online CPU matches (2-4 people) over a fake network; identical end state, rollback/stall stats
tools/measure.js       measurement helpers (jumpStats, kos/koPercent, frameAdvantage, throwResult/throwKoPercent); not loaded by the page
tools/spambot.js       `node tools/spambot.js [n] [seed] [kind|all]`: a bot that spams one move vs the normal CPU (anti-spam proof)
tools/numbers.js       `node tools/numbers.js` prints every physics/KO number, and an attacker × victim table for the roster
tools/supers.js        `node tools/supers.js [site|airport] [n] [seed]`: CPU matches of four; how often each super is tried, goes off, lands and knocks somebody out, wins, length (docs/supers.md)
tools/superuse.js      `node tools/superuse.js [n] [seed] [level] [person]`: matches with somebody in the first place, one on one and four at a time, on both stages; how often the CPUs use their supers on them (docs/supers.md)
tools/listen.js        `node tools/listen.js [site|airport] [n] [seed] [fighters] [names]`: what CPU matches sound like, on paper: cries a minute, how much of the time, how many at once, which recordings (docs/sound.md)
tools/sounds.html      a page: every sound on a button, by fighter and by stage; mark the ones that are wrong and copy the list. Live at /tools/sounds.html, linked from nowhere
tools/soundnames.js    what the buttons on it are called
tools/combos.js        `node tools/combos.js [slower|original] [percent] [attackers] [victims]`: which second hits land before the victim can act; `chains` first: the longest string it can find
tools/shade.js         `node tools/shade.js [chud juiceboy slugger napoleon professor]` bakes creases, thin parts and the way hair is combed into the model files (docs/presentation.md); run it when one is made anew
tools/film.js          `node tools/film.js [blast|jet|flame|puff0..3 [cells]] | pack`: simulates fire and smoke and films it into assets/film/ (docs/demolition.md, "Smoke and fire"); run it again when js/demolition/films.js changes
tools/flow.js          the solver it uses: a box of air with heat, fuel and soot in it
tools/titlefilm.js     `node tools/titlefilm.js [demolition|airport] [film|stills|cards] [quick]`: shoots the front page's two films, the loading screens and the pictures shared links show, out of the game (docs/presentation.md, "The front page"); run it again when the stages or fighters look different. Needs the site served, Playwright and ffmpeg
tools/soak.js          `node tools/soak.js [site|airport] [n] [seed]`: random matches with button-mashers, looking for crashes, NaN, stuck CPUs, endless matches and rollback differences. Run it in Bun too (Safari's engine): the lines must be the same
tools/matchlength.js   `node tools/matchlength.js [n] [seed] [p1 p2 | roster] [site|airport|plain]`: n CPU-vs-CPU matches, one on one; length, KO-percent stats and the share of KOs before overtime. `plain` is the bare stage of js/stage.js
                       (tools/ is served by Pages too; harmless: the page never loads it)
```

## Verifying changes

- `npm test` for simulation, combat, input and loop logic. Add or update a test for every gameplay
  change.
- For anything visible or touch-related, serve locally and drive the page with Playwright
  (Chromium is enough). Use `devices['iPhone 14 Pro landscape']` and `devices['iPhone SE landscape']`
  for phones. For multi-touch, use the CDP command `Input.dispatchTouchEvent`: `touchStart` with
  every finger that is down, and `touchEnd` listing only the finger that lifts. Look at the screenshots.
- To stage a hit, stop the loop, place the fighters (`placeOnGround(x, game.stage.byId.deck0)`, `respawn(x, y)`) and step.
- Safe-area insets and iOS system gestures only behave for real on an actual iPhone.

