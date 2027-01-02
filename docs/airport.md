# The Airport

`airport.html`: the other stage, on the Demolition Site's engine, with a page of its own. Four fighters (or
two) in a departure lounge, on a jet bridge and on the back of a small three-engined jet, before dawn.
The jet leaves at sunrise and the match ends in the air. The layout, the airline, the livery, the
signs and the names are our own: nothing in it is taken from another game's airport.

It is the same page code (`js/demolition/main.js`) with `<body data-venue="airport">`; what is this
stage's own is `js/airport/venue.js`. Paces, carrying, limp bodies, characters, menu, HUD and online
play are the Demolition Site's: see [demolition.md](demolition.md). There is no practice mode here.

Napoleon's hat and cannon belong to the place they stand on: on the pier they leave with it at the
take-off (roll.js). The engine takes the hat in at the front and blows it out of the back; the cannon only
rolls toward it (`pullGadgets`, engine.js). Holes and slow time hang in the air and stay, and nobody inside
the engine goes through a hole.
URL flags are the same (`?mode=chud|kettle|slugger|2p|watch`, `&seed=`, `&pace=original`, `&quality=`).

**Supers** ([supers.md](supers.md)): whatever comes out of the sky or goes along the floor as if nothing were in the way takes the
glass, the bridge and the loose things with it; the panel Juice Boy lands on is gone.

## The simulation (js/airport/, pure)

**The jet never moves.** Everything is measured from it: when it rolls, the airport slides away to the
left by `site.roll.gone` and the ground drops by `site.roll.up`. Every surface that belongs to the
airport has `fixed: true` and carries whoever stands on it (`rideAlong`, roll.js).

| File | What |
|---|---|
| `gate.js` | `GATE` (the layout), `TIMES` (when things happen, per pace), state, surfaces, breaking glass, bridge and board, the baggage belt |
| `engine.js` | `ENGINE`: the tail engine warns, pulls, swallows, spits out, chokes |
| `buggy.js` | `BUGGY`: the courtesy buggy's one run through the lounge |
| `slide.js` | `SLIDE`: the box at the jet's nose, the escape slide, bouncing off it, when CPUs use it |
| `roll.js` | `ROLL`: warning, taxi, take-off, climb, the wind, the runway underfoot |
| `gatecpu.js` | what CPUs do about it all: get on the jet, keep out of the engine and the lane, break or jump what is in the way (`unblock`) |
| `match.js` | `airportGame`, `onlineAirportGame`, `RULES`, `AIRPORT_BUILD` (bump `PROTOCOL` when rules change in code) |

Fighters ease each other apart here too (`makeRoom`, ../demolition/bodies.js), and knock each other over when launched (`bowl`, same file); a knocked-out one can be picked up and thrown, into the engine too (../demolition/lug.js). One big thing happens at a time (`settled`). At the slower pace, in frames of play:

- **Engine**, from 780, again 780 after each run, so twice before the jet leaves: 130 warning (its lip
  glows amber), 200 pulling (red). It pulls along the roof in front of its mouth, from 1.2 wu/frame at
  330 wu to 7.4 at the mouth; a shield braces (× 0.45); over the top of it there is no pull. Whoever
  goes in comes out of the back 38 frames later with 16% and a launch through the lounge that finishes
  only the badly hurt (`ENGINE.out`; it used to end three in four of those it swallowed). On top of the pod it pulls nobody. **A suitcase, bag or the vending machine chokes it**: a bang that hits whoever is in
  front, and it stops. It has to be thrown, or stand close by: one left on the roof mostly holds its ground.
- **Its blast** (`blastAt`), while it pulls: everything behind it is blown to the left, 5 wu/frame at
  the tail to 1.7 at the far end of the lounge (× 0.45 behind a shield, × 1.25 off the floor; × `away` once the jet has left
  the gate, or nobody thrown off behind the tail could fly back against it and the wind). The
  lounge's end wall shelters whoever is behind it for 80 frames, cracking, then bursts and it blows
  through. CPUs behind the leaving jet go straight for its tail (`catchTail`, gatecpu.js). Before this, most of the fighting was on the pier and the engine reached nobody there.
- **Buggy**, once, from 1560: 100 warning (it pulls out into the lane, lamp flashing), then through
  loose bags (`sweepProps`), anyone in the way, the glass and the bridge, into the jet's tail and down. 18%.
- **The escape slide**, once, when somebody wants it: hit the red box on the hood while its lamp is green
  (from 600, nothing else going on, until 200 before the jet is due). It bursts out of the nose in 22
  frames: 12% and a launch up and out for whoever hangs there or stands below, credited to who hit the
  box. For 720 frames or nine bounces what drops onto it is thrown back, more up than out, and a spent
  recovery is given back; then it lies flat on the apron, and stays there when the jet goes.
- **Take-off**, from 2580: 160 warning, the bridge tears off, a taxi, then full power; the wheels
  leave the ground 720 frames after it moves. Feet on the ground at more than 6.5 wu/frame are swept
  from under you (4%, a tumble back along the runway). The engine stays off
  until it is in the air. Overtime then closes in on the jet.

Glass takes 16 damage a pane (three high at each end of the lounge); a launched body goes straight
through. The bridge's two lengths have 80 hp each. The belt brings another suitcase now and then, up to
seven loose things.

CPU matches at the slower pace, 120 seeds, normal level: four fighters median 77 s (nine in ten under
85), first knockout at 30 s since the engine was softened, 27% of knockouts before the jet starts to leave; duels median 65 s, first
at 30 s, 49%. Before the blast, the second run and a suitcase that stays put, those were 32 s and 29%,
43 s and 37%. Original pace: about 56 s.

## How it looks (cosmetic, js/airport/)

`view.js` (`GateView`, extends `DemolitionView`) puts it together.

| File | What it draws |
|---|---|
| `jet.js` | the jet, painted and lofted: `fuselage`, `aerofoil` wings, cowls, fans, wheels, lamps; also the parked ones (`simple`) |
| `pier.js` | the lounge (oak roof and battens, terrazzo, posters, furniture), the baggage hall under it, the bridge, the glass, board, belt, buggy, steps |
| `prints.js` | what is painted on canvases for it: the departures board, signs, posters, terrazzo, oak, ribbed metal |
| `terminal.js` | what stands behind the gate: the concourse with people in it, the tower, parked jets, trucks, masts, taxiway lights |
| `world.js` | the sky, the airfield, the light, what shiny things reflect, and what goes by when |
| `fields.js` | the runway side: trees, hangars, signs, a windsock, edge lights, hills, morning mist |
| `clouds.js` | the clouds it climbs through, and the shreds of them that go by close at hand |
| `morning.js` | the light, by the match clock and the height: a dark blue hour with the lamps on, gold as the sun comes up, deep blue over a gold horizon above the clouds |
| `luggage.js`, `chute.js`, `rubble.js`, `framing.js`, `audio.js` | suitcases, bags and the vending machine; the slide, bent afresh every frame, and its box; glass, panels, clothes; the camera; the sounds (`GATE` in ../foley.js: [sound.md](sound.md)) |

Shadows, haze and lamps work as on the Demolition Site: "Where the light comes from" in [demolition.md](demolition.md).

- **The jet's paint** is one picture of its colours and one of what it is made of (bumps, roughness, bare metal). Along a hull `v` runs from
  the crest (0) to underneath (1), the same on both sides, so that words read the right way round on each. What bare metal shows is an
  environment with a dark floor, a bright edge and lamps in it (`environment`, ../demolition/world.js): without those it looks brown or black.
  world.js has three: the wet apron before dawn, the runway by day, the tops of the clouds.
- **People in the concourse** are not models. `HALL` (terminal.js) follows each line of sight through the glass into a hall that is only numbers:
  lamps, shops, a polished floor, three rows of people. It costs the pixels it covers and nothing else.
- **The airfield is painted by place in its shader** (`ground`, world.js), so that it can slide for ever. The rain of the night stands in
  puddles, which the mirror pass fills (`ripples`: stiller than the Demolition Site's); as the jet speeds up they draw out into streaks (`rush`).
  The countdown opens on the jet from its nose (`opening`, view.js). The bare metal of the wings has its glare held down (`wing`, jet.js), or the low sun turns them white.
- **The clouds** are followed along each line of sight (ray marching) through a block of noise, in a picture a third of the size, and laid
  behind everything solid. A swell 900 wu thick, and towers out of it. They are the dearest thing in the picture, so they are only drawn from
  `CLOUDS.from` up, which must stay above the height of the roof at the gate (tests/airport-look.test.js). How deep in them the jet is,
  `inside`, also thickens the haze and brings in the shreds. The ground is taken away once it can't be seen again (`below`).
- The tail engine is toed out toward the camera, so that its mouth, fan and warning light can be seen
  from the side. The collision doesn't know. Fast fans fade into a blur (`whirl`), and running engines glow behind (`hot`).
- A fighter in the engine is not drawn; the casing bulges as they go through.
- Nothing is written on screen during a fight. The words on the scenery are signs.
- Everything in the air goes by with the wind once the jet moves (`shove`, `WIND`), and streaks point the way they really go (`blown`, particles.js).
- Draw calls: about 390 at the gate at high quality, 210 on the runway, 115 above the clouds. Things that stand still are merged by material
  (`mergeStatic`, `fuse`). The lounge's three lamps move with it but are never hidden: see Smooth running in [demolition.md](demolition.md).

## Not checked

Frame rate on a real graphics card or phone, Safari, the sounds by ear, online between two homes.
