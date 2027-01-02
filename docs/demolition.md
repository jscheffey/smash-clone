# The Demolition Site

`demolition.html`, one of the two pages people play on (the other is the Airport's, [airport.md](airport.md), and runs on the same
code): a 3D match, four fighters (or a duel) of Chud, Juice Boy, the Slugger, Napoleon and the Professor, on a construction site that
breaks apart, offline or online.

## Running it

`python3 -m http.server 8000`, then http://localhost:8000/demolition.html. Flags: `?mode=chud|kettle|slugger|napoleon|professor|2p|watch|practice`
(skip the menu; `&who=slugger` for practice), `?pace=slower|original` (slower otherwise), `?fighters=2` (a duel; four otherwise), `?cpu=easy|normal|hard`, `?quality=high|medium|low` (otherwise it finds
its own: see Smooth running), `?seed=N` (the CPU's seed), `?mute`, `?rumble=0` (a controller that keeps still),
`?touch=1`, `?fps=1` (frame-rate readout; also the ` key and a menu button), `?online=1` (the room screen), `?room=CODE` (a friend's
room), `?server=…` and `?rtc=0` ([online.md](online.md)). For screenshots: `__demo.loop.stop()`, then `__demo.advance(frames)` and `__demo.draw()`.

**When it can't run.** It needs WebGL 2, and there is nothing plainer to go on in. So whatever goes wrong, the page says what and
what helps (`TROUBLE`, js/trouble.js), with a way to try again and one back to the front page: no 3D graphics, a file that didn't come
(the models are asked for twice), graphics that the browser takes away in the middle of a fight, anything else in the browser's own
words. When even the plainest picture is too slow to play (`Steady.hopeless`), the menu has a line about it; nothing interrupts the
fight. The few words for when not even the page's own script arrives are in the page. tests/trouble.test.js.

## The front page

The fighters are the buttons. `venue.cast` builds a match in which one of each stands side by side and
nothing goes on (`siteCast`, match.js; `airportCast`; the `seats` option lets `Game` hold five), `view.cast` puts the camera low and close on them,
and main.js keeps a button over each (`placeCast`). Whoever has the pointer or the focus (`pick`) steps
forward and does their win dance (`SHOW`, fighters.js); a click, Enter, J or a pad's attack plays them, and
practice opens with whoever was picked last. Arrow keys and pads go to the nearest button that way
(`moveFocus`). The room screen still has a CPU fight behind it.

**The loading screen** (loading.js) is in both pages from the start: the title's moment for that stage (`picture`, venues.js), its name, and a
bar. Fetching is the first half of the bar. Building the stage and drawing it all once keep the page too busy to move anything, so
`at(k, ms)` sends the bar off towards where it will be by then, and it gets there by itself. Going to another stage in an online room shows it too.
From the title, browsers that can (`@view-transition`, style.css) grow the picture you clicked into this one.

The first 12 s of a match show the keys (`keyHelp`). The results give each fighter's place, knockouts,
damage dealt and pieces broken (`Placings`, placings.js, pure: read off the events after each step), with
the HUD out of the way and the winner framed above them.

## Two paces

John found the site too chaotic to get a feel for the fighters and moves (2026-12-24), so there are
two paces to compare: **Slower** (the default) and **Original**, which is config.js's numbers as they stand. The menu has the
switch, the results screen and the P key play the same match again at the other one, and online the
host picks it in the room. Everything that differs is data in `PACES.slower` (`pace.js`, pure);
config.js is not touched, and Original plays frame for frame as it did before
the switch (checked over 40 CPU matches), bar the fix to climbing CPUs noted under "Down below".

- **Moves** (`moves`, by `retimeMove` in js/retime.js): the strongs wind up ×1.5 and recover ×1.3,
  the heavy aerials, specials and grabs a bit less. Hits stay out as long as they did; everything
  set to a frame moves with them, armor lasts no longer. Jabs, neutral and up aerials, up specials
  and throws are as they were. The four
  strongs wind up for 14 frames at least (`least`), or the Professor's quick ones could not be read. What a
  move sets down, a wormhole's jump and the Portrait's window (`deploy`, `warp`, `counter`) move with the
  wind-up; the Portrait stays up as long as it did. Key poses follow a move's timing by themselves; art set to fixed
  frames (sluggerclips.js, juicegauge.js) reads `writtenFrame`. Running ×0.86, jumps unchanged.
- **CPUs take turns** (`turns`, turns.js): out of four, two at most go in at once and never two on
  one fighter. A turn lasts 3 s, or about half a second after it lands a hit; then the CPU keeps
  its distance for 1.5–2.5 s (×0.4 of that in a duel). Waiting, it only swings back at whoever
  swings at it, or if it is cornered. Nobody goes in for the first 2.5 s. The count is on the brain
  (`brain.turn`), so it rolls back. Backing off or closing in, it goes 50 wu past where it had to
  (`ease`), and having turned round it stands rather than turn back within 16 steps (`mind`,
  `makeUpMind`; not when it dodges, attacks or jumps). Without those each CPU turned round and straight
  back 25 times a minute; now once in two (20 matches; hits and length the same). The Airport's too.
- **The site** (`site`, over `TIMES` in site.js): nothing of its own happens for 25 s, unless somebody
  hits the crane's controls (from 8 s in; below); no drums on the deck until the crane lowers one at
  about 32 s and another from 51 s; a portable toilet at 22 s and again 18 s after it has gone; the ball by itself every 30 s or so; the finale at 56 s; overtime
  at 66 s. The ball, a new drum and the finale each wait for 110
  frames of quiet after the last big event (`settled`). A lit drum burns for a second, not half.
- **Kept wild:** launches, limp bodies, blasts and the crane coming down are the same.

CPU matches at normal, four fighters (90 each), original → slower: median length 55 → 81 s, hits a
second 1.7 → 1.0, first hit 0.2 → 3.7 s after GO, three or more swinging or flying 46 → 27% of the
time, hit by two others within 2 s 22 → 11%, the site's first event 3 → 21 s (before the controls). Duels: 53 → 74 s,
hits a second 0.8 → 0.54. Chud wins fewer of these slower CPU matches (18 of 90, from 26).

## Practice

PRACTICE on the menu: one fighter and a dummy, for getting the feel of each fighter and move.

- `practice.js` (pure, tested): `practiceGame` (endless, `QUIET` timetable: no ball unless you hit the controls, no finale, always
  sunset; the dummy is always Chud, so hits can be compared), `NAMES` and `moveList` (what each move
  is called and pressed by), `Tried` (which have been done, and what is next) and `Practice`, which
  after each step mends whatever has been left alone for 8 s, brings blocks and the drum back, holds
  the dummy's damage at 0, 60 or 120% if asked, and stands it back up top if it falls below. It
  changes the game from outside its step, so it can't be used online.
- `panel.js`: the panel. Fighter, dummy's damage, full or half speed, and the list (two to a line where `GROUPS` says so, so that it
  fits a window 720 high): the move you are
  doing is lit and stays ticked. On a phone there is only the next one to try, between the thumbs.
- A new move or fighter needs a name in `NAMES`; the test presses every row's keys and expects that move.

## Four fighters

The default. CPUs fill the places nobody plays (`MODES` in main.js: a `lineup` for `Game`); the
characters (`ROSTER`, config.js) take turns: the opponents move along by one
each match, so that everybody gets met; a second of the same wears the other colours, and ring and tag colour say whose slot is whose.
Each fighter's swings wear the site 2 / fighters as hard, so the floor lasts about as long as in a
duel (median over 40 CPU matches: 55 s against 50 s, about 6 of 7 slabs standing at 30 s). The
cards shrink to a row along the bottom (beside the clock on a phone) and the camera keeps more
room under the fighters (`CROWD`, framing.js).

## Online

PLAY ONLINE on the menu makes a room or joins one; `demolition.html?room=CODE` is the link. The room
server, `OnlineSession` and the rollback are in [online.md](online.md) and [netplay.md](netplay.md). A match is on this page's
stage, or the other one when the host changes it (names, wins and
stage changes: "An evening in one room" in online.md): up to four people, each any of the five,
and the host fills the empty places with CPUs (or leaves them empty), sets the CPU level and the pace and presses Start.
Someone who drops is taken over by a CPU. No restart, slow motion or half-speed knockout online:
everyone keeps the same pace. Esc (or the touch menu button) leaves the room.

- `match.js` (pure) builds the game from the host's `start` message (`onlineSiteGame`) and stamps the
  build (`SITE_BUILD`), which goes into the room's (`ROOM_BUILD`, venues.js),
  so this page only pairs with the same version of the game. **Bump `SITE_PROTOCOL` when the
  site's rules change in code**; changes to `HERE` (what is different about a fighter here: the Slugger is lighter), `SITE`, `PROPS`, `CARRY`, `FETCH`, `BALL`, `CONTROLS`, `JIB`, `RULES`, `PACES` or the game's numbers
  change the stamp by themselves.
- `online.js` is the room screen and the connections. The destruction is simulation state
  (`game.site`), so a rollback puts broken pieces back and the stage's surfaces with them; the
  renderer is given each event once (`view.step(game, events)`). Rubble and ragdolls may differ
  from screen to screen.

## Simulation (js/demolition/site.js, pure; numbers in its `SITE`)

Times and match lengths below are the original pace's.

The stage is an ordinary `Game` stage whose surfaces change. State is plain data on `game.site`
(hp per piece, the load, the barrels, collapses due); `stage.sync(site)` rebuilds the solids,
platforms and ledges from it, and `snapshot.restore` calls it, so it rolls back. `Game` calls
`stage.step` at the end of each step. **One stage per Game** (`createSiteStage()`): it is mutable.

| Piece | Breaks by |
|---|---|
| 7 deck slabs | launched bodies, hard landings, bounces, attacks (ground pounds and the Slugger's Earthshaker ×3, anything from underneath ×5), blasts, the ball, the load, Juice Boy's super (the slab he lands on) |
| 2 walls, 3 courses each | a body through them, a super ([supers.md](supers.md)), or damage; courses above a gap fall |
| 2 scaffold boards | a body or a super through them, attacks, the ball or its chain |
| the hung load | enough damage cuts it loose: it hits fighters and goes through the deck to the base. Not what a super brings down out of the sky: that goes by in front of it |
| 3 fuel drums | any hit: a fuse, then a blast that hurts and breaks; a crane lowers a new one |
| the portable toilet | a body through it, two or three good hits, anything thrown, a blast, the ball, a fall (below) |

The base under it all never breaks. **Wear:** what fighters do to the floor and walls counts ×0.4 at
the start, rising to ×1.0 by 45 s (`SITE.wear`), so the floor mostly lasts until the finale. Matches
are 2 lives, with the squeeze from 48 s; CPU matches run about 51 s (60 measured: 6.8 of 7
slabs left at 15 s, 6 at 30 s, 1 at 45 s).

**Down below:** a fighter under the deck gets back through a hole, round the ends, or by hitting a
slab from underneath until it gives (`SITE.damage.under`). A CPU whose opponent is up top walks
under the nearest hole and jumps; with no hole it punches through the weakest slab overhead
(`climbFromBase`, `climbAir`, site.js). Before this it mostly waited for somebody to come down.
A hole with no floor left on either side of it is not a way up: with the whole deck gone the CPUs
fight on the foundation (they used to hop past each other there, now and then without end).

## The finale (js/demolition/jib.js, pure; numbers in `JIB`)

State in `game.site.jib`. 40 s into play the crane carrying the ball starts to groan; 2.5 s later its
tie bar parts and the jib falls like a felled tree, hinged on the mast head, over about 1.75 s. It
breaks whatever it meets (each thing slowing it a little: `keep`), flings anybody under it out to the
left, limp (`SITE.jibHit`), sets off the right-hand drum, cuts the hung beams and drops the ball,
and stops when it meets the foundation. The left two slabs and the left wall are out of its reach;
the CPU makes for them three times in four. No new swing starts once it groans. A ball hanging still
is swung in over the site as it drops (`dropSwing`; it used to fall unseen past the end wall). A dropped ball
breaks what it lands on, bounces on the foundation and rolls, or goes down a pit. About 7 in 10
CPU matches last long enough to see it. The wreckage of the jib is scenery (nothing to stand on).

## The wrecking ball (js/demolition/ball.js, pure; numbers in `BALL`)

State in `game.site.ball`. A pendulum on a chain under a crane trolley, in a cycle: **hang** hoisted
at one side → **haul** (the warning: winched out and down by a drag line) → **swing** (let go; gravity
only, about 11 wu/frame at the bottom, three passes) → **hoist** (caught, lifted, trolley run to the
other side). The first swing comes at about 14 s, then every 16 s, alternating sides (two before the
finale). Later releases pay out more chain, which only a match held up long enough would see. It goes through whatever it touches and
keeps a share of its speed each time (`keep`); the chain cuts the scaffold boards and the hung load.
Faster than `hitSpeed` it launches fighters the way it is going and knocks them limp; slower, it
only shoves them aside. The times are the original pace's; either pace's ball can also be called
(next section). The CPU walks out of its half when the horn goes and shields a late one,
about two times in three. `crane.js` draws it (the chain's bow and shudder are cosmetic).

## The crane's controls (js/demolition/controls.js, pure; numbers in `CONTROLS`)

State in `game.site.controls`. A push-button box on a cable over the middle of the deck, above
everybody's head but Juice Boy's and within reach of every fighter's up attack. While its lamp is
green, anything that hits it has the ball hauled back and let go, sooner than by the clock
(`CONTROLS.haul`), from the side of the lit arrow: an attack, a shot, a thrown block or drum, or
somebody flying into it (`body`), which counts as whoever hit them. The lamp is off (dull red) until
the ball has hung for `TIMES.ready` frames (longer before the first swing), while anything else big is
going on (`settled`), and once there is no time for a swing before the finale; it blinks amber while
the ball is about. Hit then, the box only rattles (`bonk`). Nobody at the controls: the ball comes by
the clock, later than it did before there were any.

Why: over 40 matches the fighters' own moves did 70% of the damage, the ball 7%, and nobody had any say
in when it came. It is the same number of swings, not more, but now it is somebody's doing.

- CPUs (`callCpu`): with the lamp on, somebody over on the ball's side and nobody at its elbow, a CPU
  goes for it three times in five, after a second or so, walks under the box and swings up.
- `pendant.js` draws it: the lamp, the arrows, and a box that swings on its cable when hit and comes
  down with the crane.
- 150 slower matches of four CPUs: 2.4 swings a match (2.0 before), nearly all of them called and 1.4
  meant; they hit others three times for every time they hit the caller, and nobody at all in one in
  five. Match length and who wins: no real change.

## The portable toilet (js/demolition/loo.js, pure; numbers in `LOO`)

State in `game.site.loo`. Partway through a match, when it is quiet (`settled`) and with at least 7 s to
go before the finale, the crane lowers one to the deck: left or right of the middle, wherever fewer
people are. It is solid, so a wall to hide behind and a step to stand on, until something breaks it. A
body going `smashSpeed` or more goes through and keeps most of its speed; slower ones bounce off.
Whoever is under it as it lands is knocked out from under; it falls with the slab it stands on, and
bursts below. It leaves the bowl (`PROPS.bowl`), to pick up and throw like any lump.

Why: of the walls' six courses fewer than two are left at 20 s and almost none after 30 s, and hardly
anything broke between then and the finale, so there was nothing left to knock anybody through.

- CPUs: `dodgeLoo` (out from under it, nine times in ten) and `passLoo` (in their way: over it, or two
  times in five through it).
- 150 slower matches of four CPUs: 1.4 a match, the first at about 23 s; it stands for 5 s (median) and
  ends by somebody flying through it more than half of the time. Length 82.5 s (81.4 before); wins
  Slugger 68, Juice Boy 46, Chud 36 (61, 59, 30: no more than chance moves them).
- `cabin.js` draws it: a blue plastic box on a hook that rocks and whose door swings when hit, leans once
  it is worn, and bursts into its panels, blue water and paper. Whoever is close goes blue for some
  seconds (`FighterView.soak`, marks.js). The panels fly slower than whoever went through, so as not to hide them.
- None in practice.

## Things to pick up and throw (js/demolition/props.js, pure; numbers in `PROPS` and `CARRY`)

The fuel drums, two concrete blocks lying on the deck from the start, lumps of whatever wall or floor
has broken, a steel beam once the hung load has come down, and the toilet's bowl. **Shield + attack** next to one heaves
it overhead (a rival in front within grab range goes first; beside nothing it is the ordinary grab).
Attack then throws it, the way that is held: ahead, up, or down in the air. Shield sets it down, or
lets go of it in the air. A thrown one can be caught the same way.

- **State:** the drums are `site.barrels`, everything else `site.loose` (at most `CARRY.most`), plain
  data named by `key`; whoever has one carries that key in `fighter.carry`, set each step from the
  props. `stage.inputs` (called by `Game` before the fighters step, a hook like the others) turns the
  buttons into the moves `lift`, `setdown`, `hurl`, `hurlUp`, `hurlDown`, which `heaver()` adds to each
  character for this stage only. They hit nobody themselves; the prop does.
- **Weight:** `fighter.burden` slows running and jumping by the prop's `load`, less for a heavy fighter.
  No attacks, specials or shield while carrying. Being hit makes him drop it.
- **A thrown prop** hits whoever it meets but not the thrower for a moment (`free`), and breaks what
  it lands on. Lumps have `lives`, one lost to each hard knock. A drum goes off on contact, and a
  drum struck while it is held lights in his hands. A strong attack (`CARRY.bat`) sends a loose lump
  flying, more weakly than a throw.
- **Lying about** (`tumble`, `stepLoose`, `spread`, props.js): they slide to a stop (`scrape`), tip over an end
  that holds less than their middle, never go down through a floor, and two in one place ease apart (`lie`,
  `ease`). The wrecking ball and the Airport's buggy send them flying (`sweepProps`).
- **CPUs** (`propscpu.js`, `FETCH`) go for one now and then, mostly while waiting their turn, throw
  from a distance, hold a drum until its blast would miss them, and shield two throws in five.

CPU matches of four at the slower pace (150 before, 150 after): the same length (median about 82 s) and
hits a second (1.0), about 4.5 throws and 7 batted lumps a match. Wins went from Slugger 70, Juice Boy
47, Chud 33 to 61, 51 and 38.

Drawn by `lumps.js` (the props, and a ring round whatever this screen's players could lift) and
`heaves.js` (key poses for the five moves and the walk under a load: `teachHeaving` adds them to a
fighter's Animator); the hands are put on the prop by `Lumps.hands`. The Slugger slings his bat on his
back meanwhile.

**Limp:** a launch of speed `limp.minSpeed` (16.5) or more, or
crashing through something, takes control away for 1–2 s: in the air until it lands, then at least
`limp.lie` frames on the floor, then a moment of invincibility. `fighter.limp` exists only on this
stage.

- *Coming round in the air* (`canComeRound`): once that time is up and they are on the way down, any of
  the four buttons brings them round: caught (falling at `caught` at most), untouchable for `safe`
  frames, with a jump and a dodge. The press is spent on it, so nobody leaps out over the top by
  hammering jump. A person's marker flashes while a press would work (`.tag.ready`, hud.js), and the key
  help says so. Without a press they land limp, as before. CPUs do it by level (`rouse`, `rouseCpu`):
  25% on easy, 50%, 81% on hard.
- *Hit again while limp:* each further hit keeps them down for 0.6 of what the last would have (`again`).
- Why: over 60 matches of four, 60 duels and 60 at the Airport a fighter was out of its player's hands for
  a fifth of the time, and once for 11 s and ten hits. Now the longest is 5.5 s here (6.5 at the Airport), the
  worst tenth of these spells 1.9 → 1.7 s, the worst hundredth 3.8 → 3.2 s; pressing every time, 3.5 s at
  most. Hits and match length are the same.

**Picking people up** (js/demolition/lug.js, pure; `LUG`; both breakable stages): shield + attack beside a limp
fighter on the floor, or under one coming down, has them overhead with the moves for props. He walks and
jumps with them, slower for a heavy one; attack throws them ahead, up or down (a real throw, so they knock
over whoever they meet, go into the engine, down the hole), shield or a hit drops them. They are loose after
`frames` (116, 26 of it getting them up), about a second sooner for mashing.

- State: the carrier's `lugs` is the other's id and `lugFrom` where they lay; they are `grabbed`, so
  everything that leaves a held fighter alone leaves them alone. `stepLugs` runs after `stepHeld`.
- Nobody is passed round: `grabGuard` keeps them from being picked up twice in one knock-out, and a throw
  counts as `again` for the limp. Priority: somebody standing in between is grabbed; then the body; then a prop.
- CPUs (`HAUL`, propscpu.js) go for three in four that come down close by, and throw at whoever is near or
  off the nearer end. 40 CPU matches of four: here 2.2 picked up and 1.5 thrown a match, at the Airport 0.8.
  Match length is the same. `LIMP.lie` went from 30 to 44 frames so that there is time to get there.
- Strength counts: a throw is `strength` of the thrower times as hard, one ahead at a run takes half his speed
  along (`run`), and a heavy body hits harder (`heftOf`).
- Drawn by reeling.js (`PRONE` or `SUPINE`: the floppy body across both palms, whichever way round it lay, so that
  nobody is spun about on the way up; slammed, it goes all the way to the floor) and heaves.js.

**Bowling** (`BOWL`, `bowl` in bodies.js; both breakable stages): whoever is launched at `minSpeed` or more
knocks over whoever is in the way while still flying at `still` or more, and shoves loose props
(`propshove`). It is a thrown fighter's body hit ([grabs.md](grabs.md)) with softer numbers of its own
(`bodyHit.soft`): 4%, a launch that knocks down and only finishes the badly hurt, credited to whoever
sent the first one flying. The flyer hardly slows (`keep`, for two of one weight; Juice Boy ploughs on through
the Professor, the Professor bounces off Juice Boy), hits harder the heavier he is (`heftOf`), can take several,
and those don't bowl on.
40 CPU matches of four before and after: here 0.1 → 8.1 body hits a match, median length 82 → 82 s,
time limp 11.8 → 12.3%; at the Airport 0.1 → 3.5, 78 → 81 s, 8.5 → 8.8%.

The limp rule, and putting fighters right after a floor has gone, are in `bodies.js` (pure, `LIMP`),
which any breakable stage can use.

Engine hooks, all inert on a plain stage: `Fighter.smashes/smashThrough` (surfaces with `smash`),
`stage.createState/sync/step`, `stage.inputs` (game.js), `stage.groundFor/adjustCpu` (cpu.js), `fighter.burden`.

## Reports to copy (js/demolition/report.js, pure; reports.js its buttons and box)

Both breakable stages. **Copy match report** on the results: the last 20 matches kept in this browser
(`smash3d.matches`) as text: who won, how each life ended and by what, how much of the match each fighter
was out of their player's hands and for how long at most, counts (hits, body hits, grabs, people picked up...),
frame rate, picture quality and, online, the connection line. **Test this computer** on the front page: the
same fight by four CPUs for 5 s each at high, medium and low, then browser, graphics card, screen and how it
ran at each. Nothing is sent: a person presses Copy and pastes it. No typed names in either.

## Another stage on the same page code

A new stage also goes in `venues.js`, so that online rooms can move to it. The page keeps one renderer: a second
view is given the first one's (`shared`), and `travel` / `use` in main.js switch between them.

`main.js`, `online.js` and `view.js` are not tied to this stage. `<body data-venue="…">` picks a venue
(`venue.js` is this one): how a match is built, its build stamp, view, sounds, and the few words that
differ. A view of another stage extends `DemolitionView` and has its own `buildStage`, `resetStage`,
`stepStage`, `stepLights`, `drawStage`, `buildWeather` (null for none), `alarms` (what fighters should watch out for) and, if it wants, `leanCamera`, `handle` and `broke`; `Framing`
subclasses say what the floors and the shows are (`floorOf`, `shows`).

## Look (cosmetic, js/demolition/)

`main.js` the page and matches · `view.js` scene, camera, events → effects · `framing.js` what the camera frames (pure) · `crane.js` the ball,
chain, trolley and the falling jib · `pendant.js` the crane's controls · `cabin.js` the toilet · `world.js` scenery and lights ·
`city.js` the sky and the city · `blocks.js` the streets, houses and yards round the site · `daylight.js` the evening's colours, by the match clock (pure) · `storm.js` how strong the storm is, likewise (pure) · `rain.js` the rain, spray and lightning · `pieces.js` breakable meshes and how they split · `debris.js` rubble in Rapier
(js/vendor/rapier.mjs) · `lumps.js` what can be picked up · `heaves.js` how it is lifted and thrown · `../ragdoll3.js` verlet floppy body driving the skinned model, run by `../grapple3d.js` (held or thrown; `reeling.js` when struck) · `alive.js` what they notice · `../flow.js` one pose into the next · `../stride.js` running without skating ·
`blows.js` what a landed blow does to the picture, `scuffs.js` when feet dig in (both pure) · `fighters.js` the models (model3d.js, [presentation.md](presentation.md)) · `standout.js` keeping them easy to see · `gear.js` shots, and the hat, cannon, holes and bubble · `swings.js` the trails attacks leave · `particles.js` sparks, smoke, fire and the lamps they light · `films.js` (pure), `footage.js`, `smoke.js`, `fire.js` the film of simulated fire and smoke: what is where, loading it, puffs, and blasts · `scorch.js` soot on the floor · `air.js` the haze · `post.js` contact
shadows, reflections, light shafts, haze, bloom, distance blur, tone mapping, shockwaves, hot air · `hud.js` (no words pop up in a fight) · `portraits.js` faces for it · `audio.js` ·
`textures.js` every surface painted on canvases · `sway.js` the hung things' give · `geo.js` ·
`warm.js` and `steady.js` smooth running · `loading.js` the loading screen.

**The camera** (`Framing`, framing.js) would sooner stay close to the fight than show everybody. With
three or four in, once the shot is wider than `FRAMING.soft`, whoever is adrift (sent flying, limp,
coming back, past the end of the floor or alone on another one) stops pulling it wide, and a badge
with their face at the edge of the screen points at them. A second one goes only past
`FRAMING.second`. Never left out: anyone stood where most of the fight is, either of two in a duel,
and the fighters played at this screen (`mine`, from main.js; online, this seat's). If it is their
own fighter who is away, everybody stays in, so they can see the way back. The ball and the straining
jib pull less with a crowd in; the falling jib gets the whole pull. Over 20 CPU matches of four with a
person's fighter in the first place: the shot is over 1000 wu wide 34 → 14% of the time, the median
870 → 770 wu, the others are off screen 0.5 → 5% of the time (median 0.6 s), the person's own 0.5%
as before. It has weight (`glide`, `GLIDE`): it gets up to speed and slows down, where a plain follower (`stepShot`, js/camera3d.js)
sets off at full speed whenever what it frames changes at once, and pulls back 5% of the picture a step at most. Over 14 matches: sudden changes of more
than 1% of the picture 12 → 3 a minute, the worst 12 → 4%, the person's own fighter off screen 0.6 → 0.7%.

**Fighters take up room.** Two on their feet on the same floor can't stand in one spot: `makeRoom`
(bodies.js, `ELBOW`; simulation, both stages and both paces) eases them apart, the heavier one giving
less, neither off the end of the floor nor into a wall; at a run you get past, a little slowed. In the
picture whoever still crosses goes round (`passing.js`, cosmetic): the smaller one nearer the camera, so
neither hides the other. In a grab, or with their hands full, they stay on the plane. Before, some pair
stood deep in each other 7% of the time with four in; now under 4%, for 6 frames at a time, in passing.

**Finding the fighters** (`standout.js`): they fight on the line z = 0, so nothing is left lying between
that and the camera. A falling slab's front half goes over the front of the foundation and the rest
against the back (`breakSlab`); a chunk or brick that comes to rest in front of them all the same
crumbles within a second or two (`LANE`, debris.js); drums and lumps lie behind the line and are drawn
on to it when lifted (`BEHIND`, lumps.js); so do the fallen beams (`loadDepth`, pieces.js). Whatever part of a
fighter something still hides by 18 wu or more shows through it as an outline in the player's colour
(`hiddenPart`: drawn before the fighters, only where they are behind, so anything a fighter should
not show through needs `renderOrder` `ORDER`). `edgeLight` puts a rim of light round them, warm and faint at
sunset, cool and strong at night. Their faces are turned from the light that casts the shadows, so they have a
lamp of their own from the front (`ownLight`, `LAMP`: a light in their material alone, not in the scene). What they are made of is js/materials3d.js ([presentation.md](presentation.md)); `standout.js`
and `marks.js` patch the same material after it, so each must leave the `#include` lines it finds in place.

**Cards, markers and badges** (`Hud`, hud.js; both stages). Each score card is a solid plate with the
fighter's face, which winces when they are hit, and a star for this life's super ([supers.md](supers.md); in a small window or on a
phone it sits on the corner of the face). A card grows with its numbers: nothing may stick out of it at 188% with two lives. `Portraits` (portraits.js) takes each face once, before
the match shows, from the fighter's own model in the main scene (`ONLY`, a layer that only its camera
sees), so there are no picture files and nothing new to build; a new fighter needs a line in `FACES`.
A small triangle in the player's colour marks each head; only people get a word over it (You, P1). Whoever
is off the screen, or down behind a crowd's row of cards, has a badge with their face at the edge,
pointing at them. The keys are shown along the bottom, never over the fight: 12 s for the first four
matches on a machine, then 6 s (`remind`, main.js), and only the page's own keys when watching.

**Attack trails** (`Swings`, swings.js): `HITS_WITH` says
what each move hits with (a fist, a knee, the head, the bat, the whole body), so a new move needs a line
there. In each step of a swing the model is posed four times and the tip's path kept, so a fist that
crosses the screen in a step still leaves its true curve at any refresh rate; the samples hold still
through a hit's freeze. `section()` makes the path a blade where the limb cuts across and a wake where
it thrusts or points at the camera. Colours come from the fighter (`LOOKS`; the other outfit and the
Slugger on the Juice have their own), size and life from the move's damage, and big swings throw off
bits. A trail hangs behind the fighters, never over them, but for one: Chud's hip thrust leaves a comet's tail over his near
hip, in the gold of the star on his belt (`OWN`, `OVER`), since behind him nobody would see it. A big hit glints on the tip `GLINT` steps
before it lands. All of them share one mesh. A move in `BARE` leaves none
(Juice Boy's geyser is enough to look at). The burst where a blow lands (`Particles.impact`) points
the way it goes, in the colours of whoever threw it, and only the one struck blinks white.

**Up against whoever they hit** (`Fighters.land` and `press`, fighters.js; `PRESS`, `closing`, `meeting`, `pressed`, blows.js). A hitbox only has to
touch a hurtbox, and both are bigger than what is drawn, so one clean blow in five landed with more than 8 wu of air to be seen
between the two. Whoever lands one with their own hands, or what is in them, is therefore drawn right up against whoever they struck
for as long as it freezes, goes along as they give, and is back where they are within 20 steps of its end. Only the picture moves.
- What touches what: `Swings.strokes` (the tips in `HITS_WITH`, and `TOUCHES` for what else of a move counts, as thick as `THICK` and
  `STOUTER` say) against `Reeling.trunk` (their floppy body as thick lines, arms left out, with heads as tall as they are drawn: `HEAD`). A new move needs its line in `HITS_WITH` for this too.
- In the air all of them goes, up to 32 wu any way (more for the big, less for the small). On the ground it is a **lunge**, up to 38 wu (`FighterView.lunge`): hips and leading foot go,
  the foot behind stays, the hips drop as low as that leg needs, and where even that isn't enough the foot is dragged along the floor.
- Moves that go round and round (`ROUND`: the Slugger's and Juice Boy's neutral airs, Chud's sweep) also hit whoever is behind them, so
  they are drawn turned on (`swing`) until what they strike with is on that side, and come round again after the freeze (`unwind`).
- The trail is taken along, however far that is all at once (`Swings.whip`), and the burst goes off where the two meet.
- With more than `PRESS.left` (20) wu of air left even so, nobody is moved. With more than `PRESS.near` (6) the burst stays where the boxes met:
  that was no fist but a shock through the floor, or something thrown.
- In the same 44 duels of CPUs, over 1,049 hits: more than 8 wu of air in 19% before and 4% now, and most of those are shocks, papers and sparks.

**Bursts of their own** (bursts.js: `SIGNATURES` says which move, off which end of them, which way). A hit with one of the signature moves
([presentation.md](presentation.md)) goes off differently, and off what struck, not off whoever it hits. Chud's belt (a clean one only: `sweet` on its hitbox,
js/config.js): `Particles.buckle`, a jagged flash with one long spear, a hoop of light driven through it, and little gold stars (`buckleBurst`, `hoop`, `goldStar`,
textures.js). Juice Boy's cap: a crown of juice and drops everywhere. The Slugger's bat: a hoop stitched like a baseball, splinters, chalk and flashbulbs.
Napoleon's boots: a golden horseshoe, and more of them flying. The Professor's hair: forks of lightning, a few lots one after another. The four are
painted on canvases in bursts.js, kept off the faces, and drawn by Particles' own sheets.

**The finish:** as a blow lands on somebody's last life, `findFinisher` (view.js) flies a copy of
them (`koForecast`, blows.js). If they will not come back, the page steps the fight at a third of
the speed while they fly, the camera closes on them and stays level (`FLY`, view.js: it aims ahead of their flight and may look past the stage's edges), names and arrows go, black bars slide in, the light drops, a low
sting plays, and the hit flash is cut short (held that long it looked washed out). The knockout itself then plays at half speed for a second. Only the page's step
loop is slowed; the simulation is untouched.

**A knockout** anywhere is a burst of burning gas in the loser's colour (`plume`, particles.js; where and which way: `burstOf`,
blows.js). It goes off where they left, or at the edge of the picture if that is further out than it shows, and always points into it, so
that nobody misses one. From underneath it comes in front of the stage, which would hide it.

**The opening** (`opening`, view.js): during the countdown the camera flies in from high up and to one side, so the first
picture is the whole neighbourhood under the setting sun (at the Airport, the jet from its nose). It only adds to where the camera would
be anyway and is gone as the fight starts: `up` and `wide` how far off, `turn` how far round (radians), `tilt`. It is seconds
long at the Slower pace, so judge a change on several frames of it, not one. Not with `prefers-reduced-motion`.

**The ending:** once the winner is stood still they dance, arms up and hopping (`cheerPose`,
anim3d.js; `FighterView.cheer`), the camera closes on them and goes slowly round (`glory`), and the results sit low under them.
`honour` (view.js) turns two lights that are there anyway on them, one in their player's colour from behind, and lets golden
sparks fall behind them (`Particles.curtain`). With `prefers-reduced-motion` the camera stays where it is.

**The evening** (`daylight.js`): a match starts at sunset and ends at night. Everything follows from
`game.clock` and the pace's finale time (`stage.times.jib`), so online players see the same sky and a
rollback needs nothing saved. `evening()` gives how far on it is (0 to 1; dark by 90% of the way to
the finale), `daylight()` blends four `MOMENTS` (sunset, sun going under, blue hour, night) into the
colours and strengths of the sky, haze, lights, city windows and shafts, and `lampPower()` runs the
two floodlight banks, which strike one after the other at `lampsAt()` (about 32 s in at the slower
pace), stutter and warm up. `world.update` applies it each frame.

**The storm** (`storm.js`, pure, numbers in `STORM`; `rain.js` draws it): cloud closes in from the left as the sun goes, the
wind gets up, it starts to rain as the lights come on and pours by the finale, with lightning every 6 to 11 s. It is a picture
only: it moves, hides and slows nobody, and it follows from the match clock, so everybody online has the same one.
- `Storm` keeps `now` (`cover`, `wind`, `rain`, `soak`: how wet all is), `wind` with its gusts, and the last flash. The view sets
  three shared uniforms from it each frame: `SOAK` (materials3d.js: the fighters) and `RAIN`, `RAIN_TIME` (textures.js: the
  floor, the mirror). They are 0 on the Airport.
- Rain, splashes on the slabs that are still there, and drips off the edge are instanced quads placed by the graphics card from the
  time alone, in the same half-size picture as the smoke. A drop is as bright as the light behind it: it shows in the floodlights' beams.
- Lightning (`flash`) is a ribbon behind the city that also lights the clouds, the haze and, through lights that are there
  already, the site. One strikes the crane at `cranewarn`: that is what brings it down. A flash has two peaks at most, and with
  `prefers-reduced-motion` it is one dim swell without the bolt (`glare`).
- Wet things: `wet()` floors flood until most of the deck is a mirror with rings spreading in it (`RINGS`, the same in the
  mirror pass); everything else goes darker and glossier with puddles on level ground (`outdoors`, called once the stage is
  built). Feet, landings and blows throw up water instead of dust (`Particles.wet`, `spray`).
- Its sound (`SiteAudio.weather`, `thunder`) is a bed of rain that dies away by itself when no longer told to go on. What the rest of the
  site sounds like: `RUIN` and `SITE` in foley.js ([sound.md](sound.md)).

**Where the light comes from** (`SUN` and `FRONT`, world.js; the Airport's in its own world.js): the one light that casts shadows
stands behind the fight and to the left, where the sun goes down and the first bank of floodlights is, so
shadows come toward you, wet floors shine and everyone has a bright edge. `FRONT` is a weaker one without shadows
for what is turned to the camera. It stays where it is and only changes colour, so shadows never swim. The crane's crash browns the
floodlights out for a moment (`view.dip`). A flash (`Post`) multiplies the picture far more than it adds
to it: added light alone is a grey fog over a dark scene. The switch has a sound (`SiteAudio.lamps`).

**The sky and city** (`city.js`) have shaders of their own, outside the scene's lights: three rows of
towers, landmarks (a needle, joined twins, a domed drum, a suspension bridge), haze lit warm toward the
sunset, sides that catch the sun, and glass that gives the sky back. `windows()` (textures.js) paints
every window lit; the shader gives each its own time to come on (`lit`), and dims the lower floors as
the night comes on (`calm`), because the fighters are in front of those. Traffic, bridge lamps and
beacons are one `Points`, moved in its shader. The low sun only gets to the upper floors.

**Round the site** (`blocks.js`, with the city's own materials, `cityKit`): a grid of streets on three sides of the pit, with
houses, water tanks and air ducts on their roofs, trees, parked cars, street lamps, traffic, a hoarding round the site and the pit's
own walls. `Paint` puts boxes, roofs and drums of any colour into one mesh, so all of it is a dozen draw calls. The ground is one shader (`streets`): asphalt,
markings, crossings, pools of lamplight, and wet once it rains. Most of it is behind the camera or out of the picture in a fight, so it is in
three parts (behind, left, right) and `look(turn, half)` leaves out the sides unless the camera has turned that way.
The haze and the scene's fog start further off the further back the camera is (`view.fog`), or a wide shot is grey.

**Wet concrete** (`wet()`, textures.js): the deck and the base have damp patches and puddles, placed by
where they are in the world, and dark runs down their faces. How much of a mirror a point is goes in
the picture's alpha channel (1 none, 0 all), and `post.js` follows the mirrored line of sight through
the picture to fill it in. So **anything see-through that adds light must leave alpha alone**
(`blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor`, as in particles.js and the floodlight beams),
or puddles behind it go dull.

**Depth passes** (`Post.look`): contact shadows (`occlusion`), reflections (`mirror`) at half size,
light shafts (`sunlit`, `smear`) at a quarter, and the haze. The city out of focus: `behind` keeps only what is far behind the
fight, `lensed` blurs it over a disc, so nothing in focus runs into the blur (it used to put a pale halo round every head).
Read the depth only in the middle of its dots (`mid`): `occlusion` used to look anywhere, and put stripes of shade across whatever is seen at a slant. `detail` in `STEPS` (steady.js): all of it on high, fewer samples on
medium (the start on phones), none on low.

**The haze** (air.js, `Post.breathe`): each line of sight is followed through a slab behind the fight (`slab`), and at 12 or
16 places along it the sun's shadow map says whether the light gets there; so beams of it stand in the air
and posts and girders throw shadows through it. The floodlights' part fades with the distance from the bank
(`bank`), and every lamp, fire and blast has a glow round it (`LAMPS`, worked out, not sampled). It is done at half the
picture's size (a quarter on medium, not at all on low), evened out, and laid over the picture without
bleeding across edges. `world.air` says what is in it; how thick it is comes from `thick` and `misty` in the evening's `MOMENTS`.

**Smoke and fire** are film of simulated ones. `tools/film.js` sets off a drum of fuel (`blast`), burning gas let out one way
(`jet`), a fire on a floor (`flame`, a loop) and four puffs in a box of air (the solver is `tools/flow.js`: heat rises, burning gas swells, soot
is left), and films each from the front, lit from the right, the left, above and below. The pictures (`assets/film/`, about 1 MB)
hold which side the light favours, how much of it gets there, how thick it is and how hot.
- The game relights it: `LIT` (smoke.js) puts the sun with its shadows, the sky, the lamps and the light coming through from behind back
  together, so the same puff is right at sunset, under the floodlights and beside a blast. `fire()` turns heat into colour, and
  where it burns the light on it goes (`dark`, fire.js) and its folds are deep: soot in a flame shows by its glow alone. (Lit like the smoke
  round it, a fireball under the floodlights was the colour of a peach.) With a `tint` it burns in that colour instead: at its deepest
  where it is dim, its neighbour where it is bright (red's is orange), white where it is brightest. That goes by how bright a part ends up,
  folds and all, not by its heat alone: a dim yellow is olive, so yellow has to cool through amber. Its smoke is near black, or the
  Airport's bright sky washes it out.
- `Particles.play(name, x, y, { size, dir, pace, heat, tint, since, … })` shows one on a card that faces the camera (`Shows`, at most
  24); between two frames it fades from one to the other. Puffs (`smoke`) play theirs over their life, whichever way up. `films.js` says which
  frame is where and when; the tool reads it too, so **film again after changing it**: `node tools/film.js` (ten minutes, needs ffmpeg),
  or one of them small for a quick look: `node tools/film.js jet 96`, then `node tools/film.js pack`.
- `footage.js` fetches the pictures with the models and sorts them out on the graphics card (at half the size on a phone). If they
  won't load, everything is a plain round puff.
- All of it is drawn by itself at half size into a picture of its own (`particles.haze`, `Post.smoke`), so a screen full costs little,
  and fades where it meets something solid. Laid back over the fight, outlines stay sharp (`smokeAt`, post.js: along one it reads only the
  dots as far off as the picture is there; without it, dark smoke cut steps into whoever stood in front). Sharp sparks stay in the scene.
- A drum's blast leaves fuel burning (`burn`), bits that trail smoke (`brands`) and soot on the floor (`scorch.js`); they go with the slab
  they are on (`quench`). In mid-air it leaves none of that: `explosion` is told what it stood on.
- `hotAir` (view.js; the Airport adds its engines): up to three places where what is behind shimmers. Off at the lowest
  quality and with `prefers-reduced-motion`.

**Lamps for blasts and blows** (`Lamps`, particles.js): three lights that go to whatever is brightest: a landed blow
(in the attacker's colour), a knockout, a drum going up, what is on fire. Always three, never hidden: see Smooth running. Use
`particles.lampAt`.

**Hung things** (`sway.js`, numbers in `HANG`): the planks and the bundle of beams sag under whoever
stands on them (more at that end), bounce under a hard landing, and swing when struck or caught by a
blast. It is drawing only: collision stays level and still, and riders (and their rings) are drawn
moved by the same amount, at most 13 wu down and 24 wu across.

**Napoleon and the Professor:** their hat, cannon, holes, bubble and shots are built by js/empire3d.js and
js/professor3d.js, and run by `Gear` (gear.js). It builds and draws every kind once with the page, so that
the first cannon doesn't make the picture hitch, and adds no lights. See-through materials go through
`keepAlpha`: the picture's alpha marks the wet floor (post.js), so they must leave it alone. A new prop
in a fighter's hand that hits needs a line in `HELD` (swings.js). The hat and the cannon fall with the
slab under them; holes and the bubble hang where they were put.

**Lifting** (heaves.js, `GRIPS` and `DIP` in lumps.js): with something overhead everyone turns to the camera
(`FRONT`) and has a hand at each end of it, or the near arm goes up across his face; he turns side-on again
to throw it. `DIP` draws it a little lower for those whose arms don't reach where the match has it.

**The Slugger:** his Earthshaker throws dust both ways and makes the rubble jump, his roar rings red
and a batted shot sparks (`quake`, `roar`, `batted` in view.js). What the Juice does to his model is
its own (`sluggerrage.js`).

Rubble and ragdolls are scenery: the fight never reads them, so they may differ between screens.

**Weight:** rubble falls under 34 m/s² (about 3.5 times real, so that it reads at this scale) and
barely bounces; a slab or brick that stops hard puffs a little dust, thumps and nudges the camera
(at most one puff to a patch of floor, so the fight stays visible). The beams tilt as they fall,
bounce and rock; drums tip. Walls come apart as snapped, dusty bricks and scaffold as thin splintered
boards. Anyone tearing across the deck kicks the loose stuff off it (`Debris.kick`), landings make
it jump, and what has lain still for about five seconds is cleared down to 55 lumps (`LINGER`,
`LITTER`, debris.js). In the air a limp body's hips follow the simulation and the joints
further out follow less (`CARRY` in ragdoll3.js), so limbs trail.

**Bits** (geo.js): a crumb is a `lump`, points wrapped in flat faces, each stretched its own way; a piece of a drum is a `torn`, bent
sheet with ragged edges. They fly close to the camera, where plain boxes and dodecahedra looked like dice. They are drawn after
`standout.js`'s outlines (`ORDER`): nobody is lost behind a bit that size, and patches of player colour used to flash up on faces.

**A blow landing** (`blows.js`, view.js `handle`; `heft` in ../impact.js says how heavy it is, 0 a jab, 0.3 an ordinary hit, 1 a
knockout, from its damage and its launch; everything below goes by that). In order:

- The freeze is the simulation's ([combat.md](combat.md)), a heavier one for more damage. In it the burst (its rays last longer the
  heavier it is; past 0.6 of `impact`'s `k` also dust driven on ahead and a shock ring round the way it goes, past 0.9 a flare across the lens), a flash on the body, and a shudder: whoever was hit is shaken back and forth *along the way they are
  about to fly* (`shudder`, ../grapple3d.js: up to 5.5 wu, less and less). It is added after the floppy body is
  placed: before, the body was put back where it belonged and the shaking never showed. Whoever hit them stands still.
- The camera goes with it (`Give`): knocked along the blow by up to 2.4% of the picture's width, there in 3 steps and
  home in 9, without turning. Two blows at once knock it as far as the harder one. Half as much for a blow between two
  whom nobody here plays. A body coming down hard knocks it down a little.
- The random shake is second to that, and fists alone never take it over `BLOWS_SHAKE`: over two watched matches the
  picture jolts more than 5 px (at 960 wide) in 9% of steps, where it was 8%, but now the way the blow went.
- `Zoom` closes in for a blow of 13 or faster, by its weight. It is a spring, so it starts without a jolt and goes from
  one blow to the next without jumping back out first (it used to: up to 50 px in one step).
- Heavy ones dig the hitter's feet in and make what lies loose round about jump.
- Let go, the body leaves at once, at the speed the simulation snaps them away with (`snap`), out of a cloud, and trails
  light smoke and streaks for as long as it goes faster than `WAKE.from` (11 wu a step), thicker the faster (`wakeOf`).
- Their score card's knock goes by the damage too (`--hit`, demolition.css).

The whole picture flashes for a knockout, a blast or a super, always through `view.glare`: within a second of another a flash
is 0.6 of what it would be, then 0.36 and so on (`Glares`; lightning counts as two). A super can send three people off at once, and
their knockouts were three or four full flashes in half a second: past the three a second that are held to be safe for people with
photosensitive epilepsy.

With `prefers-reduced-motion` the camera neither shakes, knocks nor zooms, and the picture doesn't flash (`view.steadied`).

**Feet** (`scuffs.js`, pure): `scuffOf(was, f)` spots somebody stopping short, turning round at a run or setting off; dust comes off their
feet (`Particles.skid`), and soles scrape, softly, for those played here (`SiteAudio.scuff`).

**Being hit** (`reeling.js`, numbers in `REEL`; drawing only): the floppy body has everybody who is
struck, not just the limp (four hits in five launch slower than that and used a canned tumble).

- *Struck:* while the hit freezes, the joints near the blow give with it (`crumple`), feet planted.
- *Sent off:* with the first step of the flight (they used to hang a step behind it: `launch`), trunk first, limbs trailing, turned by
  where the blow landed: a hit high up sends the head first, a sweep takes the feet away. While a hard launch goes two steps at a
  time, one of the two moves the body in one piece (`hurry`), or head and hands crack like whips. `daze` is how floppy it leaves them: nothing up to a
  launch of 3.5, a rag from 8. A light hit only rocks them on their feet.
- *Coming round* (`wake`, 0 to 1): from 12 steps before the simulation gives control back, or 24
  before a limp fighter may get up. In the air they turn the rest of the way over and land on their
  feet; on the floor, feet under them first, then up. Faster if they are already doing something.
- The body is pulled toward the joints of the animation (`goal`, read as each frame is drawn), which
  is told they are standing or falling meanwhile (`composed`). It is the grab body with `loose` and
  `carry` replaced.

Over four CPU matches: about 60 hits each, 13 steps from stirring to upright (26 at most), and the
hips never further than 45 wu from the fighter the simulation has.

- *No cut at the blow:* the body comes in over the pose they were in when it took over (`Ragdoll3.hold`, let go of in
  `GO` steps), not over the animation, which has gone on to a pose of its own: struck crouching or in mid
  lunge they used to stand up for one frame. The furthest any joint goes in the first step of a hit: 0.07 of a height
  in half of 265 hits (it was 0.13), and over 0.11 in one of ten (0.24).
- *No flips:* a limb rolls about its own length by `ROLL` radians a step at most (js/roll.js: which way its front
  lies has two answers half a turn apart wherever it lines up with the body's), and a bone goes between the
  animation and the body the same way round as a moment ago (`Ragdoll3.toward`).

**Noticing things** (`alive.js`, numbers in `ALIVE`; drawing only): the last say in every fighter's pose
(`FighterModel.mood`), over whatever the animation and clips have them doing.

- *Eyes:* the head follows whatever matters most (`eyeing`): something coming their way, whoever is
  swinging at them or has been sent flying, else the nearest fighter, with a glance at another now
  and then. The shoulders help for something behind. Juice Boy has no neck, so all of him turns.
  In a spin or a somersault the look goes as they turn away (`SPIN`): a head that kept to it snapped from
  one shoulder to the other as they went round.
- *Ducking* (`cower`): under the ball, a falling load or anything thrown that will pass close (`fearOf`: how
  near, how soon), and from a blast: down, arms over the head, feet where they were. Only the
  picture ducks: the hurtbox stays, so a ball low enough to hit still hits. (Holding ▼ is the real thing: `duck` in
  [simulation.md](simulation.md), its look in [presentation.md](presentation.md).)
- *The floor:* thuds (`thudOf`) rock everyone standing near. At an open end of the floor they teeter
  (`teetering`), arms going round, one leg up behind.
- *Damage:* from 40% they begin to slump and breathe harder (`weariness`), all the way by 120%; left alone
  they double over, hands on knees, the Slugger leaning on his bat.
- *Falling:* legs pedal, arms windmill the longer it lasts, and they brace just before the floor. (The jump
  itself is js/airborne.js, docs/presentation.md.)
- *Throwing their weight about* (`pull`, `ALIVE.heave`): every change of pace on the ground leans them, from the feet up: into a run,
  back against a stop with a foot dug in ahead, across a turn. It is measured from the simulation's speed, so it is there the
  step it happens.

It stands aside at once for an attack, a hold, a ledge or the floppy body. A stage says what is worth
watching in its view's `alarms(st)` (the Airport adds its buggy). In three CPU matches: 9 to 17 ducks,
9 or 10 long falls and 3 to 6 teeters each.

**One pose into the next** (js/flow.js, numbers in `FLOW`; drawing only). A fighter facing left is drawn as
a mirror image, so turning round was a cut: hands and head jumped up to half a body's height in a step.
So was a somersault cut short, legs that start to hang, and a strike in the air.

- When somebody turns or starts something else (`doing`), the last pose drawn goes over to the new one in
  a few steps (`leftOver`: gently at both ends), while the new one moves on. The old one isn't frozen for
  that: each bone runs on the way it was going and slows down (`carry`), so nothing stops dead. On a
  turn the old pose is mirrored first (`mirrorTurn`, left and right swapped), so the body comes round
  past the camera. 10 steps for a turn, 9 for the rest, and about half of its wind-up into an attack (`windUp`): at the moment it hits the hands
  and feet are within 0.02 of a height of where they were (0.15 at most, but for the feet in a dash).
- No arm or leg bone turns more than `limb` radians a step unless a blow is landing (`steady`). The
  Slugger's go in order: right arm, bat, left arm (`model.steady`, called by sluggerprops.js), and the bat
  itself swings over with him (`model.easeBat`).
- A fist rolls round what it holds, and an elbow swings, by `ROLL_RATE` and `SWING_RATE` a step at most
  (js/handreach.js, by js/roll.js), a blow landing or not: with the forearm in line with the bat the fist had
  two answers and flipped over. It needs `model.clock`, which Flow keeps.
- It starts afresh once the floppy body has them.
- A jump while they are still coming round from a blow has no somersault in it (`composed`): half way through one
  the two turns met and the body flipped over in one step.
- Knocked cold at an edge, the hips stay on it with the head or legs hanging over (`Reeling.carry`); the drawn
  body used to slip off and sink while the fighter lay above.

- Coming round from a blow the body turns upright without swinging past (`REEL.grip`).

**Running** (js/stride.js; drawing only): the run cycles were made for other speeds. A planted foot went
back at a third of the Slugger's speed, half of Napoleon's and 0.7 of Chud's, so they skated. `strideOf` makes up the difference with
quicker legs and longer steps for the two who run by motion capture (Chud and the Slugger). The others' run cycle
(`runCycle` and `gait`, js/anim3d.js) works its step length and rate out from the speed, so their feet match by
themselves, and it has no corners in it: a foot is set down and picked up without a jerk. A new fighter with a
captured run (in whole CPU matches a planted foot goes back at 0.83 to 1.05 of the speed for all five; its springs, `feet` in anim3d.js, are stiff because a foot that lags its target skates): measure the foot's speed at a full run and add it to `FOOT_SPEED`.

Over four CPU matches (73,000 poses): joints that jump more than 0.22 of a height in one step went from
685 to 111, and those left are blows and strikes. A finer measure since (a joint whose speed changes by more than 0.09 of
a height in one step, blows aside): 117 to 60 in every 1000 poses.

**Marks** (`marks.js`, numbers in `MARKS`): soot in patches from a blast nearby (or from coming out of the
Airport's engine), brick or concrete dust from going through things, blue from the toilet, and scuffs that
build from 30% damage. `Marks` works out how much of each from the events; `addMarks` paints them in the
fighter's own shader, by where on the resting body a spot is, so they stay put as it moves. All but the
scuffs wear off in 6 to 10 s, a hit knocks some of the dust out in a cloud, and a new life starts clean. Soot
keeps to clothes and limbs: faces stay clear on purpose, so leave `faceFrom` alone. Over 60 CPU matches a
fighter is sooty 5% of the time and dusty 4%.

## Smooth running (both breakable stages)

**Few draw calls:** `fuse(THREE, root, keep)` (js/fuse.js) draws every mesh under `root` that shares a
material as one; what still moves on its own goes in `keep`. Use it on anything built of parts, props
on the fighters too. The deck's chunks (pieces.js, `chunkMesh`) are one skinned mesh with a bone to a
chunk. Over a whole four-fighter match (seed 65) that took the draw calls from 505 to 254 in the usual
frame and from 755 to 298 in the worst, shadows and passes included, and the page's own work per frame
from 5.2 to 4 ms; the picture is the same. About 480k triangles.

**Nothing painted for nothing:** what is far off is drawn after what stands in front of it (`drawLate`, geo.js: the Airport's
airfield and terminal; the sky last of all), so what is covered costs nothing. Noise in a shader that covers much of the picture is read from
a small repeating texture (`NOISE`, ../airport/fields.js), not worked out for every dot: that and the order took the Airport's drawing time down by a quarter.

**Nothing built mid-fight:** `warm()` (warm.js, `view.warm`) draws everything there is once on the
loading screen, into an 8 × 8 corner, so that no program is built and no texture sent over later; it
also puts the rubble engine through a second of falling blocks, whose first step is a slow one.
Before, a first shield or a first knockout could hold the picture up. What breaks this, so don't:
- a light shown or hidden (the number of lights is part of every program: set its intensity to 0);
- a material made mid-fight of a kind that isn't on the stage at the start (give `warm` a spare);
- `defines` that change (the depth passes take their number of samples as uniforms).

**Drawn between steps:** everything that moves is drawn `alpha` of the way through the last step, the
rubble, smoke, floppy bodies and ropes included, so that it glides on a 120 Hz screen and in the slow
finish, where a step lasts three frames. Anything new that `step()` moves has to keep where it was.

The camera's shake (`wobble`, view.js) is a smooth sway by the same clock, not a new jolt every frame: that was
harsher the faster the screen, and three times as long in the slow finish.

**A steady frame rate** (`Steady`, steady.js, pure): six steps of picture (`STEPS`: pixels,
antialiasing, the depth passes), the best at the start on a desktop and the third on touch. A second
with a quarter of the frames over 25 ms goes down a step, very slow ones two; four seconds of a little
stutter also one. After a clean fight the next one tries a step up, but never one that was too much
before. If three steps down make no difference (a screen that shows 30 a second) it goes back and stays.
The step is kept in localStorage (`smash3d.picture`). `?quality=` turns all this off.

**After a match** its fighters' shapes and skeletons are freed (`FighterView.dispose`), but not their
materials: with the last of a kind goes its program, to be built again.

Real graphics cards and phones are unmeasured: `?fps=1` shows frames a second, the slowest frame, the
page's own work and the size of the picture.

## Not checked or not built

Frame rate on real hardware and phones (only software rendering here). Safari. Online has only been played
between headless browsers against a local room server (direct and relayed), not between homes.
