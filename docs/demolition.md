# The Demolition Site (test page)

`demolition.html` is a separate test version: a 3D match, Chud against Juice Boy, on a construction
site that breaks apart. Nothing else loads it: the game, `?render=3d` and online play are unchanged.
It waits on John's verdict before any of it moves into the main game.

## Running it

`python3 -m http.server 8000`, then http://localhost:8000/demolition.html. Flags: `?mode=chud|kettle|2p|watch`
(skip the menu), `?cpu=easy|normal|hard`, `?quality=high|medium|low` (otherwise it starts high on
desktop, medium on touch, and steps down if frames run slow), `?seed=N` (the CPU's seed), `?mute`,
`?touch=1`. For screenshots: `__demo.loop.stop()`, then `__demo.advance(frames)` and `__demo.draw()`.
It needs WebGL 2 and no fallback: without it the page says it couldn't start.

## Simulation (js/demolition/site.js, pure; numbers in its `SITE`)

The stage is an ordinary `Game` stage whose surfaces change. State is plain data on `game.site`
(hp per piece, the load, the barrels, collapses due); `stage.sync(site)` rebuilds the solids,
platforms and ledges from it, and `snapshot.restore` calls it, so it rolls back. `Game` calls
`stage.step` at the end of each step. **One stage per Game** (`createSiteStage()`): it is mutable.

| Piece | Breaks by |
|---|---|
| 7 deck slabs | launched bodies, hard landings, bounces, attacks (ground pounds ×3), blasts, the ball, the load |
| 2 walls, 3 courses each | a body through them, or damage; courses above a gap fall |
| 2 scaffold boards | a body through them, attacks, the ball |
| the hung load | enough damage cuts it loose: it hits fighters and goes through the deck to the base |
| 3 fuel drums | any hit: a fuse, then a blast that hurts and breaks; a crane lowers a new one |

The base under it all never breaks. **Limp:** a launch of speed `limp.minSpeed` (16.5) or more, or
crashing through something, takes control away for 1–2 s: in the air until it lands, then at least
`limp.lie` frames on the floor, then a moment of invincibility. `fighter.limp` exists only on this
stage.

Engine hooks, all inert elsewhere: `Fighter.smashes/smashThrough` (surfaces with `smash`),
`stage.createState/sync/step`, `stage.groundFor/adjustCpu` (cpu.js).

## Look (cosmetic, js/demolition/)

`main.js` the page and matches · `view.js` scene, camera, events → effects · `world.js` scenery
and lights · `pieces.js` breakable meshes and how they split · `debris.js` rubble in Rapier
(js/vendor/rapier.mjs) · `ragdoll3.js` verlet floppy body driving the skinned model ·
`fighters.js` the two models (model3d.js, as ?render=3d) · `particles.js` · `post.js` bloom,
distance blur, tone mapping, shockwaves · `hud.js` (no words pop up in a fight) · `audio.js` ·
`textures.js` every surface painted on canvases · `geo.js`.

Rubble and ragdolls are scenery: the fight never reads them, so they may differ between screens.
Online play of this stage is not built; the simulation side is ready for it.

## Not checked or not built

Frame rate on real hardware and phones (only software rendering here). Safari. Slugger, Pip and the
Looksmaxxer (no 3D models). Items, mutators, more than two fighters, online, the instant replay.
