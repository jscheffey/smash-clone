# Gauntlet

(The Big Kettle has Juice Boy's super, [supers.md](supers.md); the clear rate didn't move.)

The solo run: six fights in a row against CPUs, three continues, a score, a local best and the
run's best KO. Read before changing js/gauntlet.js, `GAUNTLET` in config.js, the Gauntlet card
in screens.js or tools/gauntlet.js.

## Flow

Title → **GAUNTLET** → pick a fighter (click a card, or ←/→ and Enter) and fight 1 starts: two
clicks. Each fight is an ordinary 2-stock match under `MATCH` (countdown, overtime squeeze, KO
punch-in, winning-hit slow motion and replay). After the replay the card (`#gauntlet`,
`screens.showGauntlet`) shows how it went and what is next:

- **Won:** the points item by item and NEXT FIGHT. After fight 6: GAUNTLET CLEARED!
- **Lost with continues left:** one continue and `losePenalty` (25%) of the score are gone;
  CONTINUE replays the same fight (same foes and mutator, fresh CPU seeds).
- **Lost with none left:** RUN OVER.
- At the end of a run: final score, NEW BEST! or the best so far, and the best KO ("Back throw on
  Pip at 71%"), with NEW RUN (same fighter) and MENU. Esc or MENU at any time abandons the run.

During a fight a line at the top left (`#gauntlet-hud`) shows the fight, its name, the score
and the continues. The local best is in localStorage (`BEST_KEY`): `{ score, character,
cleared, fights, at }`; the select screen shows it.

## The fights (`GAUNTLET.fights`)

| # | Name | Foes | Stage |
|---|---|---|---|
| 1 | WARM-UP | easy CPU | Hover Deck |
| 2 | CONTENDER | normal CPU | Construction Site |
| 3 | DOUBLE TROUBLE | two easy CPUs (2-v-1) | Hover Deck |
| 4 | WILD CARD | normal CPU + a mutator picked by the run's seed | Hover Deck |
| 5 | CHAMPION | hard CPU | Construction Site |
| 6 | BIG KETTLE (boss) | hard CPU as `bigKettle` | Construction Site |

Foes without a `character` are picked from `ROSTER` by the run's seed when the run starts.

**2-v-1** uses lineup teams (game.js): an entry's `team` makes allies, who don't hit, grab or
body-hit each other (combat.js `allies`), CPUs never target a teammate (cpu.js `pickTarget`), and
the match ends when only one team is left. Items and hazards still hit everyone.

**The boss** is `CHARACTERS.bigKettle = scaleCharacter(CHARACTERS.kettle, 2, { weight: 200,
shieldMax: 90 })` (config.js): the body, its derived boxes, every hitbox and grab box, spawn
points and throw swings are doubled; speeds and frame data are Kettle's. It isn't in `ROSTER`.

## Score (`GAUNTLET.score`)

A won fight earns: clear 500 × the fight number (the boss × 2), a time bonus 20 per second under
75 s, a damage bonus 1000 − 4 per percent taken (both never below 0), style (150 a splat, 40 a
rally hit, 300 a KO while juiced) and 750 for losing no stock. A lost fight earns nothing and its
continue costs 25% of the score.

`FightTracker` (gauntlet.js) reads each step's events for the hero (slot 0): damage taken,
splats and rally hits dealt, KOs whose last hit was the hero's (with that move and its launch
speed) and juiced KOs. The best KO of a run is the one with the fastest launch.

## Balance and tools

`node tools/gauntlet.js [runs] [seed] [pilot] [character|roster]` flies whole runs with a CPU
(`pilot`, default hard) in the hero's slot (`GauntletRun({ pilot })`) and prints the clear rate,
losses and run ends per fight, mean match length and the run length (match frames, countdowns,
slow motion and 10 s between fights). Goals: a hard pilot clears 20–50% of runs; a run takes
6–10 minutes. At the time of writing (seeds 1–60 / 101–160): clears 42% / 35%, run mean 8.8 min
(p10 6.7, p90 10.2). The boss is the wall (a hard pilot loses half its boss fights); with the
boss at normal level the clear rate was 52%. tests/gauntlet.test.js asserts seeds 21–40 stay in
the band.

Open playtest questions: is the boss fair for a person (the CPU numbers are a proxy), is a
25% continue cost right, does the score reward the right things.

## URL flags

`?gauntlet` opens the Gauntlet select (with `?p1=` it starts at once); `?gauntlet=6` starts a run
at fight 6 (testing). `window.__game.gauntlet` is `{ run, tracker }` during a run.
