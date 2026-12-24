# The Airport (test page)

`airport.html`: a second 3D stage on the Demolition Site's engine, on its own page. Four fighters (or
two) in a departure lounge, on a jet bridge and on the back of a small three-engined jet, before dawn.
The jet leaves at sunrise and the match ends in the air. The layout, the airline, the livery, the
signs and the names are our own: nothing in it is taken from another game's airport.

It is the same page code (`js/demolition/main.js`) with `<body data-venue="airport">`; what is this
stage's own is `js/airport/venue.js`. Paces, carrying, limp bodies, characters, menu, HUD and online
play are the Demolition Site's: see [demolition.md](demolition.md). There is no practice mode here.
URL flags are the same (`?mode=chud|kettle|slugger|2p|watch`, `&seed=`, `&pace=original`, `&quality=`).

## The simulation (js/airport/, pure)

**The jet never moves.** Everything is measured from it: when it rolls, the airport slides away to the
left by `site.roll.gone` and the ground drops by `site.roll.up`. Every surface that belongs to the
airport has `fixed: true` and carries whoever stands on it (`rideAlong`, roll.js).

| File | What |
|---|---|
| `gate.js` | `GATE` (the layout), `TIMES` (when things happen, per pace), state, surfaces, breaking glass, bridge and board, the baggage belt |
| `engine.js` | `ENGINE`: the tail engine warns, pulls, swallows, spits out, chokes |
| `buggy.js` | `BUGGY`: the courtesy buggy's one run through the lounge |
| `roll.js` | `ROLL`: warning, taxi, take-off, climb, the wind, the runway underfoot |
| `gatecpu.js` | what CPUs do about it all: get on the jet, keep out of the engine and the lane |
| `match.js` | `airportGame`, `onlineAirportGame`, `RULES`, `AIRPORT_BUILD` (bump `PROTOCOL` when rules change in code) |

Fighters ease each other apart here too (`makeRoom`, ../demolition/bodies.js). One big thing happens at a time (`settled`). At the slower pace, in frames of play:

- **Engine**, from 1020, again 900 after each run: 130 warning (its lip glows amber), 200 pulling
  (red). It pulls along the roof in front of its mouth, from 1.2 wu/frame at 330 wu to 7.4 at the
  mouth; a shield braces (× 0.45); over the top of it there is no pull. Whoever goes in comes out of
  the back 38 frames later with 14% and a launch through the lounge. **A suitcase, bag or the vending
  machine chokes it**: a bang that hits whoever is in front, and it stops.
- **Buggy**, once, from 1800: 100 warning (it pulls out into the lane, lamp flashing), then through
  anyone in the way, the glass and the bridge, into the jet's tail and down.
- **Take-off**, from 2820: 160 warning, the bridge tears off, a taxi, then full power; the wheels
  leave the ground 860 frames after it moves. Feet on the ground at more than 6.5 wu/frame are swept
  from under you (4%, a tumble back along the runway). Overtime then closes in on the jet.

Glass takes 16 damage a pane (three high at each end of the lounge); a launched body goes straight
through. The bridge's two lengths have 80 hp each. The belt brings another suitcase now and then, up to
seven loose things.

CPU matches, 20 seeds, normal level, slower pace: four fighters median 81 s (75 to 100), about 0.8
hits a second, every match reaches the take-off, and 108 of 140 knockouts come after the jet starts to
leave; duels median 76 s. Original pace: about 58 s.

## How it looks (cosmetic, js/airport/)

`view.js` (`GateView`, extends `DemolitionView`) puts it together: `jet.js` (the jet, its paint; also
the parked ones), `pier.js` (lounge, bridge, glass, board, belt, buggy, steps), `world.js` (sky, the
airfield, which is painted by place in its shader so that it can slide for ever, terminal, runway
lights, trees and hangars that come round again, hills, clouds), `morning.js` (the light: before dawn
to above the clouds, by the match clock and height), `luggage.js` (suitcases, bags, the vending
machine), `rubble.js` (glass, panels, clothes), `framing.js`, `audio.js`.

- The tail engine is toed out toward the camera, so that its mouth, fan and warning light can be seen
  from the side. The collision doesn't know.
- A fighter in the engine is not drawn; the casing bulges as they go through.
- Nothing is written on screen during a fight. The words on the scenery are signs.
- Draw calls: 380 to 490 at high quality, the same as the Demolition Site.

## Not checked

Frame rate on a real graphics card or phone, Safari, the sounds by ear, online between two homes.
