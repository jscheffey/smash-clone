# Supers

One huge move a life: easy to see coming, easy to waste, and the biggest thing in the match when it lands. Read
before changing supers.js, supercpu.js, supersound.js, supers2d.js, superprops3d.js, demolition/supershow.js or
apparition.js, or any `super` entry in config.js.

John (2026-12-27): "some of the fighters should have more 'super' moves … high risk, high reward, but super hype
to land in a 4 player match". So each is a gamble of its own kind, everybody at the table can see it being
taken, and nobody needs a word on the screen to follow it.

## The rules they share (fighter.js, "Supers"; supers.js)

- **Attack + special together**, on the ground, shield down. The second button may come up to
  `MECHANICS.superWindow` (5) frames after the first: whatever that one had started is undone, cooldown, jug and
  hair included (`secondButton`).
- **One a life** (`supersPerStock`; `fighter.superLeft`), back on respawn. It is used up on the frame it goes off
  (`spend`), not before: knocked out of the wind-up, he still has it. Endless training never runs out.
- **No shield holds** against one (`applyShieldHit`): it breaks, and the hit counts as `super` in its events.
- A big swing at nobody **throws him over** (`flop`): limp on the breakable stages, for about a second.
- The match's own luck, `game.luck` (`chance(game)`), is a seeded number thrown on, so it rolls back and is the same
  on every screen. Only matches with somebody who has a super have it.

| | Super | What happens | What can go wrong |
|---|---|---|---|
| Chud | **Sunday Punch** | his arm goes round for a whole second (hit on frame 58), then one punch: 30%, and off the stage from the middle of it. From about 20% up nobody comes back from that, and at 0% no CPU did in 16 tries | he can turn until frame 44 and shrugs off light hits, but a strong one, a throw or a grab stops him. A miss and he goes with it |
| Juice Boy | **Splashdown** | up on a jet of juice out of the picture; his shadow is steered for up to 72 frames; attack, special or down drops him. 32% to whoever is under him, 16% round him, a wave each way along the floor | everybody sees the shadow; he lies there for 80 frames; and there may be no floor where he comes down |
| Slugger | **Called Shot** | points at the sky, then waits up to 110 frames, creeping about; one press, one swing. The end of the bat is the biggest hit in the game (34%); it sends any shot back, the siege gun's too | anybody inside the bat only gets jammed (10%, no super). Never pressed, he swings by himself; a miss screws him into the floor |
| Napoleon | **Grand Battery** | a siege gun falls out of the sky in front of him and goes off after 100 to 210 frames, nobody knows when (it shakes for the last 28). 30%, through everyone, and whatever stands in the way | anybody can knock it round: it fires the way it points then, for whoever turned it. Its own back end blows people off as well, and his ball doesn't spare him |
| The Professor | **Thought Experiment** | a ticking box, for as long as the buttons are held: the longer, the further it reaches (75 to 235 wu) and the harder it hits (to 32%). Let go, and what was in it jumps out | past 50 frames every tick may be the last, and it goes off in his own face; so it does if he is hit or grabbed. It reaches full size (130 frames) in 58 tries of 100, unhurt |

Pip and the Looksmaxxer (2D only) have none. The Gauntlet's boss keeps Juice Boy's.

The fields (`spend`, `turnsUntil`, `flop`, `wait`, `aloft`, `keepsHits`, `box`) are explained in the comment over
`CHARACTERS` in config.js; the gun is `GADGETS.siege`, the shots `PROJECTILES.wave`, `siegeball`, `backblast`,
`boxblast` and `backfire` (the last three are only a blow, with nothing to see flying: `BLASTS`).

**Events:** `attack` with `move: 'super'`, `super` (used up), `blastoff`, `plunge`, `splashdown`, `flop`, `boxtick`
{ held, grown }, `boxblast` { owner, reach, grown, bad }, `deploy` / `gadgetland` / `gadgethit` of kind `siege`,
`siegewarn`, `cannonfire` with `siege`, and `hit` / `shieldhit` with `super`.

## Buttons

I or V (one key for both buttons); with two on one keyboard T, and L or Numpad 3; the right stick pressed in on
a pad; the star over ATTACK and SPECIAL on a phone, dim once it is used up. See [input.md](input.md).

A star on each score card is lit until this life's super goes off, and shakes while one is on its way. The fighter
select of the breakable stages has a line about each (`superBlurb`), practice mode lists them.

## On the breakable stages

`wreckers(game)` is whatever nothing stops this step, and both stages take out what it touches: Juice Boy going up
through a floor from under it, the gun coming down, the ball on its way. Where he lands, that slab is gone (and he goes
with it). In 60 matches that was 0, 1 or 2 slabs a match, 0.9 on average.
The beams hung over the middle of the Demolition Site are left alone by all that comes out of the sky
(`behind`, site.js; `overhead`, passing.js, draws it going by in front of them). They take three slabs with them,
and at first that was the middle of the stage gone early on in half the matches, and no portable toilet.

## The CPUs (supercpu.js; `CPU.super…` in config.js)

- **Their own:** on think steps, if the moment suits it, with `superChance` × how good it is, and otherwise with `superWhim`.
  `moment` knows two kinds. Somebody who can't get away from it: down or dizzy near Chud, a crowd for Juice Boy and the Professor,
  somebody coming at the Slugger, room for the gun. Or a `lead`: enough time to get it going before anybody can be here (`away`),
  and then it is they who have to come. Against one opponent there is mostly only the second, and few of those, so it is
  `superDuel` times as quick to take one. Never while somebody else is at it: one at a time.
- **Saving it** (`ripe`): both × how hurt the ones it is meant for are, from nothing at `superFrom` percent to all of it at
  `superRipe`, or it is gone in the first seconds, on people it can't knock out. Near its own end it stops being choosy; and
  from `superKeep` steps into a life it cares less and less, and `superItch` later not at all, or it dies with it unused.
- **Doing it:** Chud turns with them, Juice Boy steers for the spot worth most with floor under it, the Slugger
  presses as they come onto the end of the bat, the Professor lets go once enough are inside or his nerve goes. Once most of
  them have got behind his gun, Napoleon may go past it, into the way of it, and knock it round at them (`turnIt`). All of it is
  off by up to `superSlip`.
- **Other people's:** it heeds one with `superHeed` (easy 0.3, normal 0.6, hard 0.85), late as with everything it sees: walks away or
  rolls, out from under the shadow, over the ball, and turns the gun round if it is brave.
- `brain.urgent` tells the stages' own rules (turns, props, holes) to keep out of it for that step.

## How it looks

- **The fighters:** key poses `super` (and `superLand`) in chudmoves.js, juicemoves.js, sluggermoves.js, napoleonmoves.js and
  professormoves.js. The Slugger's feet patter after them while he waits (`creep`, sluggeranim.js). The box is on the
  Professor's props (professorprops.js).
- **superprops3d.js:** the siege gun and its red-hot ball, the wave, the box; on every 3D page.
- **demolition/supershow.js:** the show itself: the arm's trail and the fire behind the punch, the jet, the splash and its
  crown, the marks on the floor (a shadow, a ring that closes, a shaft of light), the gun's fuse and both ends of it going
  off, how far the box reaches just now, and the big hits. Everything is built with the page and drawn once ahead.
- **demolition/apparition.js:** what jumps out of the box if it is opened in time: a cat, of light, very large.
- **The camera** (render.js `ALOFT`, framing.js) stays on the floor while Juice Boy is up there.
- **supers2d.js:** the same information in plain shapes for the Classic game and `?render=3d`: marks, the box, the wave, bursts.

## How it sounds, and what a pad does

Each has its shout (`cry: 'super'` in soundbook.js) and recordings where there are any ([sound.md](sound.md)): a crowd for the
Slugger, a ruff on a real drum for Napoleon, a real cat for the box. The rest is supersound.js, two halves. `SuperSound.step(game)` follows whoever is winding one up, so it falls silent the moment
he is stopped: the arm going round, glugs, a gleam and then his heartbeat, a drum roll; the music steps back
meanwhile. `SUPER_SOUNDS` is what goes off, one function per event; those are heard however much else happens in that step.
Measured (loudest tenth of a second, share of full scale): .19 to .35, against .19 to .24 for the heaviest everyday blow,
with no clipping. The pad (rumble.js) has the heartbeat, the ticking, and whatever he sets off.

## What it does to a match

`node tools/supers.js [site|airport|classic] [n] [seed]` plays CPU matches and prints wins, how often each super is tried, goes
off, lands and knocks somebody out. 200 matches each, four normal CPUs, seeds from 201 (a win share of 25% is even):

| | Length (without supers) | Knockouts by a super | Wins: Chud / Juice Boy / Slugger / Napoleon / Professor |
|---|---|---|---|
| Demolition Site | 76 s (81) | 23% | 20 / 32 / 26 / 26 / 22% |
| Airport (600 matches) | 73 s (78) | 22% | 19 / 26 / 31 / 25 / 24% (without: 20 / 27 / 36 / 17 / 26%) |
| Classic | 56 s (57) | 12% | 24 / 20 / 25 / 32 / 18% (Pip 39, Looksmaxxer 17) |

On the Demolition Site six go off a match and three or four land, the first after about 10 s. The Gauntlet is as hard as it was
(32% of runs cleared, 35% without).

`node tools/superuse.js [n] [seed] [level] [person]` is about the matches people play: somebody as good as a CPU, but with no super of
their own, in the first place. John, the day after they went live: "The CPUs don't use the supers". Right: they had only ever been
measured four at a time among themselves, and one on one they hardly did. 100 matches of each kind, normal CPUs, before and since:

| | CPU supers a match | Matches without one | Lives it was used in | First one after |
|---|---|---|---|---|
| Demolition Site, one on one | 0.7 → 1.7 | 39 → 0% | 38 → 89% | 29 → 13 s |
| Demolition Site, four | 3.7 → 4.7 | 0 → 0% | 62 → 79% | 17 → 11 s |
| Airport, one on one | 0.5 → 1.5 | 59 → 3% | 24 → 80% | 29 → 16 s |
| Airport, four | 2.6 → 4.3 | 3 → 0% | 44 → 72% | 20 → 12 s |
| Classic, one on one | 0.2 → 1.3 | 80 → 8% | 11 → 68% | 20 → 17 s |
| Classic, four | 1.1 → 2.0 | 29 → 9% | 26 → 47% | 18 → 16 s |
| The Gauntlet | 0.4 → 1.7 | 64 → 5% | 20 → 77% | 26 → 12 s |

(Only matches with somebody who has one count; Pip and the Looksmaxxer don't.) About two in five land on a lone opponent. The person wins
about as often as before: 54% one on one on the Demolition Site, from 65%, and within 8 points everywhere else, either way. Easy CPUs
use them nearly as often, hard ones as often.

## Not checked

By hand: whether the wind-ups feel tense or just long, and whether people get out of the way too easily. The sounds
have been measured, not heard. No real pad, phone or graphics card.
