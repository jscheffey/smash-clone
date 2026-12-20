# Party, tutorial, character select

Free-for-all lineups, items, mutators, the tutorial and the character select screen. Read before changing items.js, mutators.js, tutorial.js or the select/title screens in main.js.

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
    × `mul` (combat.js `bonusLaunch`, which also applies the Slugger's Juice and crash) for `frames`. Event `powerup`; a red ring while it lasts.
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
rematches and the 2-key switch. The rule buttons under the slots are STAGE (every mode, see
[stages.md](stages.md)) and, for matches, CPU level, ITEMS and MUTATOR.
