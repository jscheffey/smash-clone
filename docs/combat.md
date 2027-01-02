# Combat rules

Hit resolution, the launch formula, what the defaults give (KO percents per pairing, match length), projectiles, angles and determinism, the signature mechanics (momentum, rally, splat, flail, wriggle free) and defence (shield, roll, air dodge). Read before changing combat.js, projectile.js, `COMBAT`/`MECHANICS`, or any KO tuning.

- **Hits.** A hitbox exists only on its frames (and not while charging). Each hitbox group of one
  use of a move hits a given target at most once: `hitIds` holds `hitKey(victimId, group)` strings
  (the bare id for group 0; not references, so `JSON.stringify(game)` works) and is cleared when a
  move starts. `fighter.activeHitboxes()` returns `[{ rect, data }]`; `hitboxRect()` is the first
  one's rect. `resolveHits` finds every overlap first and then applies them,
  so two fighters that hit each other on the same frame both get hit (a trade). A fighter never
  hits itself, although its hitbox usually overlaps its own hurtbox. A fighter frozen in hit-pause
  hits nothing. A victim hit by several attackers on one frame takes all the damage first, then the
  strongest launch (at the percent after all of it) wins, so slot order doesn't change the result.
- **On hit:**
  1. `percent += damage × chargeMul`.
  2. `speed = (baseKnockback + percent × knockbackGrowth × COMBAT.growthScale) × chargeMul ×
     weightFactor`, using the percent after this hit (`launchSpeed(hit, percent, { weight, mul, c })`).
     `growthScale` (1.45; 1.15 before Sprint 1, 1.4 until the anti-spam pass) is the one knob for
     how early things KO (see below). `chargeMul` here includes the stale-move multiplier (see
     "Stale moves and cooldowns").
  3. The victim's velocity becomes `(dir × speed × cos angle, −speed × sin angle)`. From there its
     normal gravity and air friction take over. An upward launch lifts a grounded victim off the
     ground; a flat or downward one makes it skid.
  4. Hitstun is `floor(speed × hitstunPerSpeed × hitstunMul)` frames (hitstunPerSpeed 2.8).
  5. Both fighters freeze for `min(hitpauseMax, floor(hitpauseBase + damage × hitpausePerDamage + speed ×
     hitpausePerSpeed))` frames (3, 0.4, 0.2, at most 18): the freeze is the blow's weight. A jab 4 or 5, an ordinary
     hit 8 to 10, a charged strong 16 and up. Until 2026-12-26 it went by the launch alone, so that a
     strong blow on a fresh rival stopped them no longer than a slap. It is the same for both, so it gives neither
     any time, and nobody else in the match stops. A shot freezes only whoever it hits, which *is* time for its owner:
     it keeps the old, shorter formula (`shotpauseFrames`: 2 + 0.4 × speed), like a bat's swing at a ball.
  6. Launched at more than `snapSpeed` (12), the victim's first steps go by two at a time: `snapPerSpeed` (0.5)
     steps for every wu/frame over it, at most `snapMax` (6) (`snapSteps`, then `flyOn` in fighter.js). Same path, same end,
     same hitstun left when they arrive, so KO percents don't move; it only leaves the fist harder.
  7. A `hit` event goes out at the centre of the overlap, with `strength` = speed, `damage`, `pause` (the freeze), `by`
     (attacker or projectile owner id) and `projectile` (its id, for projectile hits). A `throw` has them too.

  The knobs in steps 4 to 6 are in `COMBAT`. How a blow of a given `damage` and `strength` looks, sounds and
  shakes a pad goes by its `heft` (js/impact.js): [demolition.md](demolition.md), [presentation.md](presentation.md).
- **What the defaults give** (`node tools/numbers.js`; victim at mid-stage, no DI, KO = leaves the
  blast zone while still in hitstun; `tests/tuning.test.js` keeps these in range):
  - Brawler vs brawler: side strong KOs at 75% uncharged, 48% fully charged (charge × 1.25). Up
    strong 90% / 60%, down strong 82% / 54%. Bair 69%, fair 87%, nair 184%, the landing of his down
    special 162%. Jab, uair and sspecial never before ~280%. Back throw 121% (91% near the edge), forward
    throw 205%; up and down throws never KO. (All fresh moves; a stale one KOs later.)
  - Combos: uair is +6 frames on hit at 0%, +14 at 30%; fair/bair/nair turn plus from ~30%; up
    and down throws are +10 / +13 at 0%.
  - Every character (attacker → victim, mid-stage KO %; `full` = fully charged side strong,
    `x3` = the side strong as a rally x3 finisher):

    | attacker → victim | side | full | up | down | fair | bair | bthrow | x3 side |
    |---|---|---|---|---|---|---|---|---|
    | brawler → brawler | 75 | 48 | 90 | 82 | 87 | 69 | 121 | 61 |
    | brawler → kettle | 102 | 69 | 137 | 110 | 117 | 95 | 158 | 85 |
    | brawler → slugger | 90 | 60 | 119 | 98 | 104 | 83 | 143 | 74 |
    | brawler → napoleon | 67 | 41 | 85 | 73 | 78 | 61 | 109 | 53 |
    | brawler → professor | 75 | 48 | 78 | 82 | 87 | 69 | 121 | 61 |
    | kettle → brawler | 53 | 32 | 80 | 64 | 78 | 61 | 87 | 41 |
    | kettle → kettle | 76 | 51 | 124 | 90 | 107 | 87 | 119 | 61 |
    | kettle → napoleon | 46 | 26 | 71 | 56 | 69 | 53 | 78 | 34 |
    | slugger → brawler | 63 | 32 | 101 | 107 | 95 | 72 | 104 | 50 |
    | napoleon → brawler | 80 | 46 | 107 | 116 | 114 | 80 | 260 | 66 |
    | professor → brawler | 82 | 53 | 104 | 121 | 145 | 92 | 123 | 67 |

    Juice Boy dies ~35% later than Chud, the Slugger ~20% later and Napoleon ~11% earlier; Juice Boy hits
    ~30% harder. His armored side strong KOs Napoleon at 46% (26% charged): watch this in playtests.
  - **Match length** (`node tools/matchlength.js 30 1 roster plain`: normal CPU vs normal CPU, 2 stocks,
    every pairing, overtime from 48 s, on the bare stage the tests use): mean ~50 s, p90 ~58 s, max ~81 s;
    71% of KOs come before overtime. Chud against Napoleon is the longest pairing (~56 s), Juice Boy against
    the Professor the shortest (~45 s). On the stages people play, at their slower pace (`10 1 roster`, then
    `site` or `airport`), a duel lasts ~68 s on the Demolition Site and ~63 s at the Airport.
    `tests/pace.test.js` keeps the goals (≥ 50% before overtime, mean ≤ 55 s, p90 ≤ 75 s, no pairing over
    65 s) on 10 seeds per pairing. What moved it over time: the CPU's follow-ups, edge-guards and aim (see
    [cpu.md](cpu.md)), growthScale 1.15 → 1.4 → 1.45 (stale moves slow matches down, as spammed moves hit
    softer; the last step and the CPU preferring fresh moves won most of it back), and overtime 40 s / 12 s → 48 s / 9 s.
- **Projectiles** (js/projectile.js, kinds in `PROJECTILES` in config.js, data only: `w, h, gravity,
  maxFall, lifetime, bounces, restitution, bounceKeep, pierce` and hit data; `radius` and `look` are for the
  picture of those js/professor3d.js draws). `game.projectiles` holds live ones; ids are `proj0, proj1…` from
  `game.projectileCount`. A move's `spawn` pushes a request to `fighter.spawns`; Game creates it (event
  `projectile`), steps it after the fighters, and removes it when `dead`. It bounces off solid tops/sides and
  platform tops (`projbounce`), and fizzles (`fizzle`) when out of bounces or lifetime; leaving the blast zone
  removes it silently. In `resolveHits` it hits like a hitbox: never its owner, skips intangible /
  invincible fighters, gone after one hit unless `pierce` (then each target once); the victim
  freezes but the owner doesn't. A shield blocks and destroys it. Two projectiles of different
  owners that touch both vanish (`clank`). Extra kind fields: `solid: false` (flies through the
  stage), `drag`, `limit` (per owner; a throw over it makes nothing).
- **Angles.** With gravity 0.42 and air friction, upward launches carry much further than
  sideways ones, and launches under ~35° are flat skids.
- **Determinism.** `angleVector` rounds cos and sin to 1e-6 so V8 and JavaScriptCore agree. Round
  any new trig in the simulation the same way.

## Batting and the pogo

Two move fields (the Slugger's, but any move may use them):

- `bat: true`: an active hitbox that touches a projectile, anyone's, knocks it back as the batter's
  own (`resolveBats`, before projectiles hit anyone, so it never touches the batter). It leaves at
  `max(batSpeed 12, its speed × batSpeedMul 1.25)` up to `batMaxSpeed` (22), along the swing's
  angle, flattened to `batMaxAngle` (8°) unless the swing is nearly straight up (> 70°) or
  downward. Damage and launch are × `batMul` (1.25) each time, up to `batMaxMul` (2). Its lifetime
  and bounces start again, and both sides freeze for the hit-pause. One swat per projectile per use. Event `batted { id, by, x, y, strength, dir }`.
  A `hit` event from a `bat` move has `bat: true`; a hitbox with `sweet: true` adds `sweet: true`.
- `pogo: speed`: an airborne attacker whose hit (or shield hit) lands is sent up at that speed
  (the Stake Driver, 10.5).

## Stale moves and cooldowns (anti-spam)

John's first playtest (2026-12-20): some shots and the up specials were too easy to spam. Three
rules, all plain data on the fighter (snapshot-safe for rollback):
- **Stale moves** (`COMBAT.staleQueue` 8, `staleStep` 0.08, `staleFloor` 0.45). `fighter.staleMoves`
  lists the moves that landed last (a hit or a shield hit; a multi-hit move once per use, each
  projectile once, newest last). A move in it n times hits at `max(staleFloor, 1 − staleStep × n)`
  (`staleMultiplier` in combat.js): damage, launch and shield damage, and so hitstun too, so a
  spammed move also stops combo'ing. Four in a row: × 0.68; the floor after seven. The multiplier
  is fixed when the move starts (`fighter.moveStale`), so a multi-hit move's own first hit doesn't
  weaken its later ones; a projectile keeps its owner's at the throw (`projectile.stale`, and
  `projectile.move` for the queue). Throws, pummels and body hits aren't staled. The `hit`
  event carries `stale` when it is below 1. Other moves push a stale one out of the queue, so
  mixing up keeps everything fresh.
- **Cooldowns** (move fields): `cooldown` (frames from the start before the move can start
  again) and `groundCooldown` (the same, but set only by a ground start and blocking only ground
  starts, so recovery in the air always works). A press during one is eaten with a `cooldown`
  event (a dud click). `fighter.cooldowns` maps the move id (or `ground:<id>`) to frames left;
  respawn clears it. Napoleon's cannon: `cooldown` 170 (longer than its fuse). A shot can also have a
  `limit`: two of the Slugger's baseballs at a time. Every up special: `groundCooldown` 150 (2.5 s; the whole hop from the ground takes ~77 frames).
- **The CPU** prefers fresh moves (see [cpu.md](cpu.md)) and doesn't press a special that is
  cooling down.
- **Proof**: `tools/spambot.js` plays a bot that only spams one move (Chud's ball, his corkscrew, Juice Boy's
  rocket, a jab) against the normal CPU; `tests/spam.test.js` needs the CPU to win at least 9 of 10
  for each. Before these rules Juice Boy's rocket won 6 of 20 that way; now none of the four wins any of 20.

## Counters

A move's `counter: { frames, mul, maxMul, into }` (Napoleon's Portrait): `resolveCounters` runs before
shields. Every hit or projectile that lands on a poser in the window is spent (the projectile is
destroyed, the attacker frozen for `counterFreeze`), and the poser starts `into`, whose damage and
launch are × `fighter.counterMul` (damage answered × mul ÷ its own damage, from 1 to maxMul). Event
`counter { id, by, x, y }`. Throws and grabs go through.

## Shots with more to them

`PROJECTILES` fields the Professor's use: `pull { from, radius, accel, max }` (draws things in, js/spacetime.js),
`collapse { at, into }` (becomes another kind at that age), `tough` (survives meeting other shots, and
wipes them out), `harmless` (never hits), `fixed` (nothing moves it), `hitsOwner`.

## Signature mechanics

Tunables: `MECHANICS` in config.js (the fighter keeps it as `fighter.mech`). All three bonuses add
launch speed only; **hitstun always comes from the move's own launch** (`baseSpeed`: knockback,
percent, charge, weight), so combos and frame advantage don't change with them. In combat.js:
`speed = baseSpeed × rallyMul × (splatted ? splatHitMul : 1) + momentum` (`bonusLaunch`); armor,
the strongest-hit choice, hit-pause and the `hit` event's `strength` use the final speed.
- **Momentum hits** (`momentumBonus`): `momentum = min(momentumMax, momentumGain × max(0, v·u)) ×
  move.momentumMul`, v the attacker's velocity on the hit step, u the launch unit vector
  `(dir·cos a, −sin a)` (+y down). Bonus only; none for projectiles. `momentumMul: 0` turns it off
  (the up special's carrying links). Moves can keep a run's speed with `slideFriction` (the side
  strong: 0.25, and its lunge `add`s to the run). Event field `hit.momentum`. Gain 0.5, cap 5: a
  fast-falling dair spike gets +5, a falling one +3.8; a running side strong +~3.4 vs +~1.6.
- **Rally** (combo heat): `fighter.rally` counts distinct attacks (`${attackerId}:${attackSeq}`, or
  a projectile id; a multi-hit move counts once) that hit it before it regains control. Launch ×
  `rallyMul = min(rallyMax 1.6, 1 + rallyStep 0.12 × (rally − 1))`. Resets after `rallyGraceFrames`
  (10) unfrozen steps out of hitstun (`fighter.rallyFree`), and on respawn. Fields `rally`,
  `rallyLast`, `rallyFree`; event fields `hit.rally`, `hit.rallyMul`.
- **Wall splat**: a fighter in hitstun hitting a solid's side or underside at ≥ `splatMinSpeed` (9)
  along the normal sticks (`fighter.splat` frames left, `splatNx/splatNy`, event `splat` with
  `nx, ny, strength`) instead of bouncing. It stays in `hitstun` (the hitstun clock waits), slides
  down a wall at `splatSlide`, then peels off (`unsplat`) at `splatPeelSpeed` with at least
  `splatPeelStun` hitstun left; landing ends it early. It stays hittable; a hit on it gets
  × `splatHitMul` (1.3) and `hit.splatted`. One splat per rally (`splatsPerRally`,
  `fighter.splats`); further wall hits bounce (pinball). Slower hits bounce as before. Walls today
  are the main platform's sides and underside: edge-guarding territory.
- **Flail** (deliberately replaces DI): in the air in hitstun, after hit-pause, a held
  direction adds `flailAccel` (0.15) per frame to the velocity, at most `flailMax` (3.6) per axis
  in total per hit (`fighter.flailSum`, reset by each hit). Holding up never adds speed to a rise
  (it would only carry the fighter toward the top blast zone). It never changes hitstun, so it
  bends a launch (up to ~200 wu) but doesn't escape a combo. `fighter.flailDir {x, y}` records the
  held direction. The CPU flails toward the stage centre (and up when below the stage top) on `CPU.flailChance` of
  its decisions.
- **Wriggle free** (the victim's shared escape): in hitstun with `rally ≥ escapeMinRally` (2: a
  combo, not one big hit; flail is the answer to those), a shield press (buffered through
  hit-pause, also while splatted) breaks out, `escapesPerStock` (1) times per stock
  (`fighter.escapes`, back on respawn; `fighter.canEscape`). The launch keeps `escapeKeep` (0.15)
  of its speed, the fighter hops up at `escapeHop`, gets its double jump and air dodge back, is
  intangible for `escapeIntangible` (24) frames (`fighter.escapeInvuln`) and its rally ends.
  Event `wriggle`; Game shoves everyone within `escapePushRadius` away (no damage,
  `escapePushStun` hitstun, event `shoved`). Nothing on the screen says when it can be used.
- **What shows of them** (cosmetic): a splat knocks dust and rubble loose and shakes the picture like a hard bounce
  (js/demolition/view.js). The rest is heard: a ping that rises with each rally hit, a whoosh on momentum hits,
  `splat` and `unsplat` (js/sound.js). No words and no counter, ever (John).
- **Numbers** (`node tools/numbers.js`, mid-stage, brawler vs brawler): side strong standing 75%,
  running 69%, as a rally x3 finisher 61% (~18% earlier), running + x3 57%; bair x3 56% (69%
  alone); on a splatted victim fair 69% (87%), side 59%, side + x3 47%. `kos()` in
  tools/measure.js takes `vx`, `rally`, `splat`.

## Defence: shield, roll, air dodge

All numbers are per character (shield*, roll*, airDodge*, `lyingHurtbox` in `CHARACTERS`) and in `COMBAT` (shield*) in config.js.
- **Shield**: hold shield on the ground (from idle or run). A bubble that blocks every hit: no damage,
  no launch; the shield loses `damage × shieldDamage`, the defender slides back, both freeze briefly,
  and a `shieldhit` event goes out. Holding it also wears it down (`shieldDecay`); it grows back
  while down. At 0 it breaks (`shieldbreak` event): the fighter pops straight up and is dizzy
  (`shieldBreakStun` frames of hitstun, so it can bounce), with a full shield for later. Jump
  works out of shield. The normal and hard CPUs shield (see [cpu.md](cpu.md)).
- **A super** ([supers.md](supers.md)) breaks any shield it meets.
- **Roll**: shield + a direction on the ground (pressing either first). Fast and intangible for
  `rollIntangible` frames, then skids; it ends facing back the way it came.
  Attack within the first `rollGrabFrames` (5) of it is a grab: shield, a direction and attack were meant as one.
- **Air dodge**: a shield press in the air (buffered like jump/attack). A burst in the held
  direction, intangible for `airDodgeIntangible` frames. One per airtime, restored on landing or
  when hit. Landing ends it.
- **Intangible** (`fighter.intangible`): `resolveHits` skips the fighter entirely, and doesn't mark it
  as hit, so a move can still catch it once intangibility ends.
- **Lying flat**: a fighter skidding on the ground in hitstun (`fighter.lying`) uses its character's `lyingHurtbox`, low and wide, so high attacks sail over it.
