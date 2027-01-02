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
  from canvas primitives; the only pictures are shots and films of the game itself (`assets/title/`: the title and the loading screens, `assets/shots/`: the link previews; made by tools/titlefilm.js) and film of our own simulation of fire and smoke (`assets/film/`, made by tools/film.js). The exception is the 3D models of Chud, Juice
  Boy, the Slugger, Napoleon and the Professor (`assets/chud.glb`, `juiceboy.glb`, `slugger.glb`, `napoleon.glb`, `professor.glb`, only for `?render=3d`), made
  with Meshy under CC BY 4.0: keep their credit (CREDITS.md). The interface's typeface is Barlow Condensed (SIL OFL,
  `assets/fonts/`). The sounds are synthesised by the game, or cut and mixed for it from recordings that are free for any use (CC0
  only, `assets/sound/`, every one listed in CREDITS.md); never another game's or film's.

**Design direction:** fun, arcade-like play with ragdoll, slapstick physics. It is not trying to
copy Smash or be realistic. Prefer big launches, bounces, floppy bodies and comic hit effects over
competitive-fighter systems (DI, techs, frame-perfect options are low priority).

**Look:** clean and professional. **Never add words that pop up during a fight** (on hits, combos,
power-ups, hazards or KOs): John has asked twice. The slapstick is in the physics, not in text.

## Read first, then only what you need

This file is the core. The detail lives in `docs/`; open the file for the area you are changing
before you change it, and keep it up to date in the same commit when behaviour or numbers change.

| File | Read when you touch |
|---|---|
| [docs/dev.md](docs/dev.md) | URL flags, `window.__game`, debug views, the test/tool list, Playwright checks and screenshots |
| [docs/simulation.md](docs/simulation.md) | the step order, fighter states, movement, jumps, fast-fall, landing lag, ledges, collision, stocks, clock, overtime (fighter.js, game.js, stage.js, loop.js) |
| [docs/characters.md](docs/characters.md) | `CHARACTERS`, body rigs, the move format, moveset slots, adding a move or character |
| [docs/combat.md](docs/combat.md) | hit resolution, launch formula, KO-percent tables, match length, projectiles, momentum/rally/splat/flail/wriggle, shield/roll/air dodge |
| [docs/grabs.md](docs/grabs.md) | grabs, pummels, throws, thrown bodies |
| [docs/supers.md](docs/supers.md) | the supers: one huge, risky move a life for five fighters; their rules, buttons, CPUs, look and sound |
| [docs/cpu.md](docs/cpu.md) | the CPU (cpu.js, `CPU`, `CPU_LEVELS`) and the training dummy |
| [docs/presentation.md](docs/presentation.md) | anything cosmetic that is seen: ragdoll, comic effects, bobblehead art, particles, poses |
| [docs/sound.md](docs/sound.md) | anything heard: the fighters' voices, what every move sounds like, recordings, blows, echo, loudness, music |
| [docs/party.md](docs/party.md) | free-for-all lineups, items, mutators, the tutorial, the character select |
| [docs/gauntlet.md](docs/gauntlet.md) | the Gauntlet solo run (gauntlet.js, `GAUNTLET`), lineup teams, the Big Kettle boss, tools/gauntlet.js |
| [docs/demolition.md](docs/demolition.md) | the Demolition Site, the destructible 3D stage (`demolition.html`, js/demolition/): breaking, limp ragdolls, rubble, its renderer |
| [docs/airport.md](docs/airport.md) | the Airport 3D stage (`airport.html`, js/airport/): the engine, the buggy, the take-off, its scenery; on the demolition page's engine |
| [docs/stages.md](docs/stages.md) | stages, the stage pick, tilted platforms, the Construction Site's wrecking ball, seesaw and girders (stage.js, hazards.js, site.js, `HAZARDS`) |
| [docs/input.md](docs/input.md) | actions, key bindings, gamepads, touch controls, iPhone |
| [docs/netplay.md](docs/netplay.md) | snapshots (`game.snapshot/restore`), rollback netcode, checksums/resync, the fake network, `?netsim`, cross-browser determinism (snapshot.js, netplay.js, fakenet.js) |
| [docs/online.md](docs/online.md) | online play for up to four: room links, the room server (server/), WebRTC and the relay, the online session, pick, leaving and late joiners, rematch, ping (session.js, online.js, server/) |
| [docs/status.md](docs/status.md) | what each milestone built, what awaits a playtest, what is deliberately not built |

## Run and test

- Serve: `python3 -m http.server 8000` and open http://localhost:8000. ES modules don't load from `file://`.
- Test: `npm test` (runs `node --test`, Node 20+). Tests live in `tests/` and cover the pure modules.
  Add or update a test for every gameplay change.
- Numbers: `node tools/numbers.js` (jump and KO numbers), `node tools/matchlength.js [n] [seed] [p1 p2 | roster] [stage]`.
  Gauntlet: `node tools/gauntlet.js [runs] [seed] [pilot]` (clear rate and run length).
  Bugs: `node tools/soak.js [site|airport|classic] [n] [seed]` (random matches; also in Bun, Safari's engine). Combos: `node tools/combos.js` (which second hits are real). Supers: `node tools/supers.js [site|airport|classic] [n] [seed]`; against a person, one on one too: `node tools/superuse.js [n]`.
  Sound: `node tools/listen.js [site|airport|classic] [n] [seed]` (who cries out how often, how much at once); `tools/sounds.html` has every one on a button.
  Online: `node tools/netsim.js [n] [seed] [rtt] [jitter] [loss] [people]` (seeded matches over a fake network; must end identical).
- Handy flags: `?menu=0` (straight into VS CPU), `?cpu=0` (training dummy), `?players=2`, `?ffa=3|4`,
  `?p1=brawler&p2=kettle` (keys `brawler` = Chud, `kettle` = Juice Boy, `pip`, `slugger`, `looks`, `napoleon`, `professor`), `?stage=construction`, `?music=0`, `?rumble=0`, `?debug`, `?boxes`, `?touch=1`, `?mute`, `?camera=0`, `?render=3d` (experimental Three.js renderer),
  `?gauntlet` (`=6`: from the boss), `?fallback=0` (3D never hands over to 2D), `?netsim=120` (VS CPU as an online match over a fake 120 ms link), `?server=http://127.0.0.1:8787` (a local room server), `?room=CODE`, `?rtc=0`.
  `window.__game` exposes the game; `__game.loop.stop()` then `game.step(frames)` and
  `renderer.draw(game, 1)` give frame-exact screenshots. All of it: [docs/dev.md](docs/dev.md).
- For anything visible or touch-related, drive the page with Playwright (Chromium; iPhone SE and
  14 Pro landscape for phones) and look at the screenshots. See [docs/dev.md](docs/dev.md).

## Layout

```
index.html            canvas, touch-control DOM, title (links to the two 3D stages, then the 2D game's modes), character select, online room and winner screens, keyboard hint, debug readout, rotate prompt
style.css             full-screen layout, touch buttons (sizes/positions), safe-area insets
manifest.webmanifest  Add to Home Screen: fullscreen, landscape
js/main.js     entry point: starting matches, the step loop, online glue (room → session → link), resize/DPR, URL flags, view keys, window.__game
js/screens.js  the screens' DOM: title, character select and rules, winner, tutorial prompt, the online room screen; settings; menu keys and gamepads
js/loop.js     FixedStepper (pure accumulator; in step with a steady 60, 120 or 240 Hz screen) + startLoop (requestAnimationFrame driver)
js/config.js   every tunable: physics, moves, combat rules, key bindings, loop and render settings
js/input.js    InputState (pure), NO_INPUT, keyboard listeners
js/touch.js    on-screen buttons and tap toggles
js/stage.js    STAGES (arena, construction): geometry, spawn points, respawn, blast zone, camera box, surfaceTop for tilted platforms (pure)
js/hazards.js  createHazards / stepHazards: the Construction Site's wrecking ball and seesaw, ballAhead for the CPU (pure)
js/fighter.js  Fighter: state machine, move selection (attackSlot/specialSlot), movement, stage collision, hurtbox/hitboxes, hit reactions (pure)
js/combat.js   normaliseMove, hit resolution: hitboxes and projectiles vs hurtboxes, damage, launch, weight, armor, hitstun, hit-pause, clanks; grabs, pummels, throws, thrown-body hits (pure)
js/retime.js   retimeMove: a move with a longer wind-up and recovery around the same hit; writtenFrame for art set to fixed frames (pure)
js/curve.js    smooth curves through keys: a throw's path, the 3D key poses and jumps (pure)
js/supers.js   what the supers need of the whole match: luck, the Professor's box, what goes crashing through a breakable stage (pure)
js/supercpu.js when CPUs go for their super, how they carry it out, and how they dodge other people's (pure)
js/supersound.js, supers2d.js, superprops3d.js  their sounds; their plain shapes in the Classic game; the siege gun, box and wave in 3D (cosmetic)
js/projectile.js  Projectile: flight, gravity, bounces off the stage, lifetime, boomerang return/catch, hit data (pure)
js/gadgets.js  what a fighter leaves on the stage: Napoleon's hat and field cannon (`GADGETS`), only in matches with him (pure); and the Professor's holes and bubble
js/spacetime.js  the Professor's gravity well, wormhole, slow-time bubble and Critical Mass's collapse (pure)
js/body.js     body rigs: BASE_BODY, bodyLayout (where everything sits), deriveBoxes / withBodyBoxes (pure)
js/cpu.js      CpuController: rule-based CPU that outputs an InputFrame per step (pure)
js/game.js     Game: stage + fighters (player + CPU or dummy, or 2 players), step, stocks/KO/respawn, countdown, winner, hits, events (pure)
js/render.js   Renderer: camera that frames the fighters, KO punch-in (koForecast) and instant replay, screen shake, background, stage, fighters (upright or ragdoll),
               effects (sparks, comic words, bounce puffs, KO flare, rally flames, splats, speed
               lines), box view, name tags, HUD cards, match clock, overtime frame,
               countdown/GAME! banner, respawn bubble, off-screen marker; reset() per match
js/render3d.js Renderer3D: experimental Three.js renderer behind ?render=3d (imported only then); same interface as Renderer
js/camera3d.js the 3D renderer's camera: closer framing than the 2D one, edge markers (pure, cosmetic); render3d.js only
js/scene3d.js  Scene3D: the 3D renderer's sky, backdrop and lighting per stage (THEMES), painted on canvases; render3d.js only
js/fx3d.js     Fx3D: the 3D renderer's smear trails on attacks and dust puffs (swingWindow, strokesOf are pure), HeatCard (rally flames behind a fighter); render3d.js only
js/hud3d.js    Hud3D: countdown, clock, name tags, power-up words and rings, combo counter, KO flash and replay frame over the 3D view, by render.js's own drawing code; render3d.js only
js/fallback.js FrameWatch: when ?render=3d is too slow to play, and what the player is told when main.js switches to 2D (pure)
js/models3d.js  MODELS_3D: the fighters that have a skinned 3D model, and what each needs (loadModels)
js/model3d.js  FighterModel: loads a skinned, vertex-coloured .glb (assets/chud.glb, juiceboy.glb, slugger.glb, napoleon.glb, professor.glb) and poses it; render3d.js only
js/materials3d.js  what the 3D fighters and their things are made of: KINDS (cloth, skin, hair, metal…), dress / dressPlain (shader patches on Three's material); every 3D page
js/chudclips.js  ChudClips: guard, run, jog, jab, sweep and ground-pound clips (assets/chud-clips.json, CC0 and Mixamo) blended over the procedural pose (pure, cosmetic)
js/chudmoves.js  Chud's hand-set key poses per move (wind-up, strike, follow-through, recovery), placed on the move's frame data (pure)
js/anim3d.js   Animator: turns figure.js's poses (or the Ragdoll) into motion: joint springs, run cycle, foot placement, movePose (pure, cosmetic)
js/airborne.js Airborne: how the 3D fighters look in a jump (AIR key poses, AIR_STYLE per fighter), used by the Animator (pure, cosmetic)
js/evade.js    how the 3D fighters roll (ROLL, EVADE_STYLE per fighter), dodge in the air, hang on a ledge and climb it, used by the Animator (pure, cosmetic)
js/flow.js     Flow: one pose into the next: turning round, spins cut short, no limb that jumps (both 3D pages; cosmetic)
js/stride.js   Stride: running without skating; Legs: finding and placing a posed model's ankles (cosmetic)
js/grapple3d.js Grapple: a held, thrown or limp fighter's floppy body and the hands on it (both 3D pages)
js/grapplemoves.js GRAPPLES: how each hold, pummel and throw carries the body and where the hands hold it (pure)
js/roll.js     rolled: no limb or fist flips over about its own length in one step (handreach.js, ragdoll3.js; cosmetic)
js/ragdoll3.js  Ragdoll3: the verlet floppy body that drives a skinned model; grapple3d.js only
js/faces.js    Face: looks on faces that have no rig, by moving the corners of their features (every 3D page; cosmetic)
js/chudprops.js  ChudProps: his wink and the star that swells out of his belt buckle, both for the hip thrust (cosmetic); models3d.js only
js/juiceanim.js  JuiceAnimator: the Animator made heavy (stance, waddle, springs, ledge reach) (pure, cosmetic)
js/juicemoves.js Juice Boy's hand-set key poses per move (pure)
js/juicegauge.js JuiceGauge: the juice strip, the cap and the juice sprays on his model; render3d.js only
js/juicecork.js Cork: his up air: his cap off on a geyser, and his face for it; juicegauge.js only
js/juiceliquid.js the sprays as liquid: streamRings (the shape, pure) and LiquidStream (the skin); juicegauge.js only
js/sluggeranim.js SluggerAnimator: how the Slugger stands, runs, rages and where the bat is outside moves (pure, cosmetic)
js/sluggerclips.js SluggerClips: his stance, run, swing, roar and winner's leap (assets/slugger-clips.json, Mixamo) over the procedural pose (pure, cosmetic)
js/sluggerrage.js SluggerRage: what the Juice does to his model (swell, halo, face, vein, steam); sluggerprops.js only
js/sluggergum.js Gum: his back air: the bubble, what is left of it on his face, and that face; sluggerprops.js only
js/sluggermoves.js the Slugger's hand-set key poses per move, with where the bat points (pure)
js/sluggerprops.js SluggerProps: his bat, syringe, fungo ball and dreads, the two-handed grip and juiced colours; models3d.js only
js/vendor/three.module.js  Three.js r170 (MIT), vendored as one file: no CDN, no build step; loaded only by render3d.js
js/figure.js   drawing a fighter from its rig: poseFigure (every pose as limb angles, incl. ledge hang/climb and
               grab/hold/pummel/throw via its `extra` { hand, grip }), drawFigure, drawRagdollFigure
demolition.html, demolition.css  the Demolition Site's page (docs/demolition.md); nothing else loads js/demolition/
js/demolition/site.js  the breakable stage: the simulation side (pure)
js/demolition/ball.js  its wrecking ball on a crane: pendulum physics (pure)
js/demolition/controls.js the box over the deck that calls that ball when hit (pure); pendant.js draws it
js/demolition/loo.js   the portable toilet it sets down partway through (pure); cabin.js draws it
js/demolition/jib.js   the finale: that crane's jib falling across the site (pure)
js/demolition/bodies.js what a breakable stage does to fighters: limp bodies, floors that go (pure)
js/demolition/venue.js what makes main.js this stage's page (its match, view, sounds, words)
js/demolition/venues.js the breakable stages an online room can move between, and their shared build stamp (pure)
js/demolition/match.js how its matches are set up, offline and online; the online build stamp (pure)
js/demolition/pace.js its two paces, slower and original: every number that differs (pure)
js/demolition/turns.js CPUs that wait their turn and don't turn straight back, at the slower pace (pure)
js/demolition/props.js what can be picked up, carried and thrown there (drums, blocks, lumps, a beam) (pure)
js/demolition/lug.js   picking up, carrying and throwing a knocked-out fighter (pure)
js/demolition/propscpu.js CPUs fetching and throwing them (pure)
js/demolition/practice.js its practice mode: move lists, the dummy, mending the site (pure); panel.js draws it
js/demolition/placings.js the results' places, knockouts and damage (pure)
js/demolition/report.js the match report and machine test as text (pure); reports.js their buttons and box
js/demolition/gear.js  shots, and what fighters set down there (hat, cannon, holes, bubble), pooled (cosmetic)
js/demolition/supershow.js, apparition.js  what the supers do to the picture; the cat in the Professor's box (cosmetic)
js/demolition/heaves.js, lumps.js  how that looks: the key poses, and the things themselves
js/demolition/reeling.js how a struck fighter's body gives, flies and gets back up (cosmetic)
js/demolition/alive.js  what fighters notice: looking, ducking, teetering, slumping, windmilling; their weight in starts, stops and turns (cosmetic)
js/demolition/blows.js  what a landed blow does to the picture: the camera's knock and zoom, how often it may flash, how far whoever landed it is drawn to be up against whom they struck, smoke behind a body in flight (pure, cosmetic)
js/demolition/bursts.js what bursts out of a hit with a signature move: juice, a baseball's hoop, a horseshoe, lightning (cosmetic)
js/demolition/scuffs.js when feet dig in: stops, turns, starts (pure, cosmetic)
js/demolition/marks.js  soot, dust, blue and scuffs on the fighters (cosmetic)
js/demolition/steady.js how good a picture this machine can keep up with (pure, cosmetic)
js/demolition/warm.js  draws everything once on the loading screen, so that nothing is built mid-fight
js/demolition/passing.js two who cross go round each other in the picture (pure, cosmetic)
js/demolition/daylight.js its evening, sunset to floodlit night by the match clock (pure, cosmetic)
js/demolition/storm.js how strong its storm is by the match clock, and when lightning strikes (pure, cosmetic); rain.js draws it
js/demolition/framing.js what its camera frames: close on the fight, stragglers left to a badge (pure, cosmetic)
js/demolition/portraits.js the fighters' faces for the score cards, badges and results, taken from their models
js/demolition/city.js  its sky and city, by their own shaders
js/demolition/blocks.js the streets, houses, yards and traffic round it (cosmetic)
js/demolition/loading.js the loading screen of both breakable stages
js/demolition/online.js its online room screen and connections (session.js + online.js glue)
js/demolition/air.js   the haze: beams of light and the glow round lamps (shaders, for post.js)
js/demolition/films.js which frame of the film of fire and smoke is where, and when it shows (pure; tools/film.js reads it too)
js/demolition/footage.js, smoke.js, fire.js  loading that film (assets/film/), and lighting it as puffs and as blasts; scorch.js soot on the floor
js/demolition/*.js     its page and renderer (main, view, world, crane, pieces, debris, fighters, standout, swings, particles, post, hud, audio, textures, geo, sway)
airport.html           the Airport's page (docs/airport.md): demolition/main.js with js/airport/venue.js
js/airport/gate.js     its layout, timetable, surfaces and breaking (pure)
js/airport/engine.js, buggy.js, roll.js, slide.js  its shows: the engine that swallows people, the runaway buggy, the take-off, the escape slide (pure)
js/airport/gatecpu.js, match.js  its CPUs; how its matches are set up, offline and online (pure)
js/airport/*.js        its view (view, jet, chute, pier, prints, terminal, world, fields, clouds, morning, luggage, rubble, framing, audio, venue)
js/vendor/rapier.mjs   Rapier 0.21 physics (Apache-2.0, WASM inlined), vendored; only for the test page's rubble
js/site.js     the Construction Site's art: dusk backdrop, crane, wrecking ball, girders, scaffold, seesaw
js/bobble.js   bobblehead art: every roster character as a caricature bobblehead (the Slugger's bat and syringe, the Looksmaxxer's phone, stick and ring light too), drawn from figure.js's pose
js/fuse.js     fuse: many still parts drawn as one mesh per material (every 3D page)
js/handreach.js HandReach: closes a model's fist round a handle wherever the poses put it (two-bone reach); sluggerprops.js, napoleonprops.js and professorprops.js extend it
js/napoleonanim.js NapoleonAnimator: his stance, hand in his waistcoat, and the tantrum (pure, cosmetic)
js/napoleonmoves.js Napoleon's hand-set key poses per move, with where his right fist is and what it holds points (pure)
js/napoleonprops.js NapoleonProps: hat, sabre, glove, standard, coat tails, mounts, the Portrait's frame, his angry face; models3d.js only
js/napoleonbuck.js Buck: his back air: his hat in the air, his startled face; napoleonprops.js only
js/empire.js   Napoleon's stand-in 2D art: coat, face, hat, props, the loose hat and cannon; js/empire3d.js the hat, cannon, horse, barrel and ball in 3D, and a body for when his model fails to load
js/professoranim.js ProfessorAnimator: his stance, talking hand, and charged-up tiptoe (pure, cosmetic)
js/professormoves.js the Professor's hand-set key poses per move, with where both fists are (pure)
js/professorprops.js ProfessorProps: his hair as it charges, erasers, pendulum, bulb, moons, bow, violin, papers, books, sparks; models3d.js only
js/professorstatic.js Static: his back air: his hair on end, the sparks, the smoke, his face; professorprops.js only
js/professor3d.js the well, Critical Mass, note, holes and bubble in 3D, and a body for when his model fails to load
js/sage.js     the Professor's stand-in 2D art, props, shots, holes and bubble
js/ragdoll.js  Ragdoll: cosmetic tumbling torso + floppy limbs and scarf for launched fighters, sized by ragdollRig(body)
js/sound.js    Sound: the mixer, sample() for recordings, left and right, the echo, and the synthesised sounds, one per event type
js/bank.js     Bank: the recordings (assets/sound/: an MP3 per fighter or place, cut up by bank.json), fetched in the background
js/soundbook.js what every fighter's moves, steps and falls sound like; js/foley.js the same for whatever isn't a fighter (data, cosmetic)
js/voices.js   CRIES, VoiceDirector: who cries out, how often, and who has to wait (pure, cosmetic)
js/fightersound.js FighterSound: follows the fighters and plays that book; what is heard when something happens to them (cosmetic)
js/room.js     ROOMS: the echo of each place (pure, cosmetic)
js/impact.js   heft: how heavy a blow is, for the picture, the sound and the pad; blow: what it sounds like, sample by sample (pure)
js/music.js    Music + TRACKS: a synthesised loop per stage and the menus, faster in overtime, stepping back for a heavy blow (notesAt, trackFor, musicPace are pure)
js/clip.js     ClipRecorder: records the final KO's instant replay as a WebM/MP4 clip for the results screen
js/debug.js    DebugOverlay
js/matchstats.js  MatchStats / formatStats: the ?stats playtest recorder (KOs, damage per second, overtime share)
js/items.js    ItemManager + Item: drops, physics and effects of the bomb, soap, spring, anvil and glove; itemHit (pure)
js/mutators.js mutateCharacter / mutateCombat / mutateMechanics / pickMutator: one silly rule per match (pure)
js/title.js    the title's two pictures: which one leads, their films, the pointer pushing them about (cosmetic; docs/presentation.md)
js/gamepad.js  Gamepads: Gamepad API polling, standard mapping (padActions), pad n → InputState n, menu edges, rumble
js/rumble.js   rumbleFor: how a pad shakes for its player's blows (pure, cosmetic)
js/gauntlet.js GauntletRun + FightTracker: the Gauntlet's six fights, continues, score, best KO (pure)
js/tutorial.js Lesson + LESSON: the 60-second tutorial's steps and their completion checks (pure)
js/snapshot.js snapshotGame/restoreGame (Game.snapshot/restore), cloneData, encode/decodeSnapshot, checksum (pure)
js/netplay.js  NetPeer: rollback netcode (input delay, prediction, rollback, checksums, resync, frame advantage), input encoding, EventDedupe (pure)
js/fakenet.js  FakeLink / linkPair: seeded fake network (latency, jitter, loss) for tests, tools/netsim.js and ?netsim (pure)
js/session.js  OnlineSession: one page of an online match of up to four (hello/version, who is here, picks, host rules, CPUs, start, NetPeer, drops, rematch, ping, lost) (pure)
js/online.js   RoomLink: the room server's WebSocket, a WebRTC connection per peer (guests only to the host), relay fallback; createRoom, cleanCode
server/        the room server (Cloudflare Worker + Durable Object; deployed by hand, not by Pages): worker.js, room.js, wrangler.toml
tests/*.test.js   one file per area (sim, combat, cpu, moves, roster, tuning, …); list in docs/dev.md
tools/            numbers.js (every physics/KO number), film.js and flow.js (simulate fire and smoke and film it), titlefilm.js (shoots the title's films and the loading and link pictures out of the game), matchlength.js (CPU-vs-CPU match stats), gauntlet.js (Gauntlet runs flown by a CPU), netsim.js (online matches over a fake network), spambot.js (one-move spam bots vs the CPU), soak.js (random matches, looking for bugs), combos.js (which combos are real), supers.js (how often the supers land and what that does to a match), superuse.js (whether CPUs use them on a person), listen.js (what matches sound like, on paper), sounds.html (every sound on a button, by fighter), shade.js (bakes creases, thin parts and combed hair into the model files), measure.js; never loaded by the page
```

## Rules the code relies on

**Pure modules** (stage, hazards, fighter, combat, supers, supercpu, projectile, gadgets, spacetime, game, snapshot, netplay, fakenet, session, input's `InputState`, loop's `FixedStepper`, config, demolition/site, bodies, ball, controls, loo, jib, pace, turns, props, lug, propscpu, placings and match, airport/gate, engine, buggy, roll, slide, gatecpu and match, retime, curve, grapplemoves)
must not touch the DOM, timers, `Date`, `performance` or `Math.random`. They run in Node tests and
must stay deterministic: the same inputs always give the same state, which keeps replays and
rollback netcode possible later. Rendering reads simulation state and never writes it.

- **Fixed 60 Hz.** `FixedStepper` turns rAF time into whole 1/60 s steps; gameplay never uses
  elapsed real time. The renderer interpolates by `alpha`.
- **Units:** distance in world units (wu), time in frames, speed in wu/frame. +y is down. The origin
  is the centre of the main platform's top. A fighter's `(x, y)` is its feet.
- **Determinism:** `angleVector` rounds cos and sin to 1e-6 so V8 and JavaScriptCore agree. Round
  any new trig in the simulation the same way. Seeded RNG only (CPU, items). No `Math.hypot` or
  `**` (use `Math.sqrt(x * x + y * y)`, multiply): tests/determinism.test.js lints for all of it,
  because online play needs both browsers to compute the same match.
- **Snapshot-safe state:** links between objects are ids, not references (hit lists, grabs), so
  `JSON.stringify(game)` works and `game.snapshot()` / `game.restore(snap)` (rollback) copy every
  field generically. Simulation state must be plain data: no Map, Set or object references.
- **Data, not code:** tuning is numbers in `config.js` (`CHARACTERS`, `COMBAT`, `MECHANICS`, `MATCH`,
  `CPU`, `PROJECTILES`, `GADGETS`, `ITEM_KINDS`, `MUTATORS`, `HAZARDS`); combat.js holds only the rules. A character's
  `CHARACTERS` entry is all that makes it play and look different.
- Cosmetic fields on `Fighter` (`runPhase`, `landTimer`, `doubleJumpTimer`, `respawnTimer`) are for
  the renderer only; gameplay logic must not read them.
- `UI_KEYS` (backquote, H, 2, M) are handled by main.js and never reach `InputState` or the simulation.

## Status

Built and merged to main: movement, combat, slapstick bounces and ragdolls, two players, the CPU
(three levels), seven characters (Chud the stuntman, Juice Boy the heavy jug of juice, Pip the small, the Slugger with his
Juice, the Looksmaxxer with his glass face, Napoleon with his hat and cannon, the Professor with his hair, wormhole and slow time, both still stand-in bodies in 2D), two stages (Hover Deck and
the Construction Site with a wrecking ball, seesaw and girder walls), stocks and the match
loop, ducking, shield/roll/air dodge, ledges, grabs and throws, momentum/rally/splat/flail/wriggle, supers (one a life, five fighters),
overtime squeeze, party free-for-all with items and mutators, gamepads, the tutorial, a
word-free fight HUD and dark menu style, the
bobblehead art, a camera that follows the fighters with a KO punch-in and instant replay, and
Sprint 1's tight controls (coyote time, short-hop aerial, run burst) and CPU follow-ups/edge-guards
with retuned pace, and Sprint 2's rollback netcode core (snapshots, netplay.js, fake-network harness,
`?netsim`), workstream C's online play from a room link (screens.js, session.js, online.js, server/; the room server is deployed on Cloudflare, STUN only), now for up to four with CPUs in empty places, workstream D's Gauntlet (six-fight solo run with continues, score and a double-size Kettle boss), and workstream G's anti-spam (stale moves, special cooldowns) and big-hit feel
(no comic words; KO flash/kick/boom; zoom and slow motion only on the match-winning hit), and workstream F's
KO clips (the final replay as a video to save) and music (a loop per stage, faster in overtime), and a voice and sounds of its
own for every fighter, out of recordings. Deliberately not built: DI (flail replaces it), techs, air grabs, ledge trumping,
more than two stages, teams (beyond the Gauntlet's 2-v-1), holding items. History and open playtest
questions: [docs/status.md](docs/status.md).
