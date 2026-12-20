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
     `growthScale` (1.4; 1.15 before Sprint 1) is the one knob for how early things KO (see below).
  3. The victim's velocity becomes `(dir × speed × cos angle, −speed × sin angle)`. From there its
     normal gravity and air friction take over. An upward launch lifts a grounded victim off the
     ground; a flat or downward one makes it skid.
  4. Hitstun is `floor(speed × hitstunPerSpeed × hitstunMul)` frames (hitstunPerSpeed 2.8).
  5. Both fighters freeze for `min(hitpauseMax, floor(hitpauseBase + speed × hitpausePerSpeed))`
     frames.
  6. A `hit` event goes out at the centre of the overlap, with `strength` = speed, `by` (attacker
     or projectile owner id) and `projectile` (its id, for projectile hits).

  The knobs in steps 4 and 5 are in `COMBAT`.
- **What the defaults give** (`node tools/numbers.js`; victim at mid-stage, no DI, KO = leaves the
  blast zone while still in hitstun; `tests/tuning.test.js` keeps these in range):
  - Brawler vs brawler: side strong KOs at 78% uncharged, 50% fully charged (charge × 1.25). Up
    strong 94% / 62%, down strong 85% / 56%. Bair 72%, fair 99%, nair 191%, sspecial 104%. Jab
    and uair never before ~290%. Back throw 126% (95% near the edge), forward throw 212%; up and
    down throws never KO.
  - Combos: uair is +6 frames on hit at 0%, +12 at 30%; fair/bair/nair turn plus from ~30%; up
    and down throws are +10 / +13 at 0%.
  - Every character (attacker → victim, mid-stage KO %; `full` = fully charged side strong,
    `x3` = the side strong as a rally x3 finisher):

    | attacker → victim | side | full | up | down | fair | bair | bthrow | x3 side |
    |---|---|---|---|---|---|---|---|---|
    | brawler → brawler | 78 | 50 | 94 | 85 | 99 | 72 | 126 | 63 |
    | brawler → kettle | 106 | 72 | 143 | 115 | 131 | 98 | 165 | 88 |
    | brawler → pip | 65 | 39 | 76 | 71 | 84 | 59 | 106 | 51 |
    | kettle → brawler | 55 | 34 | 83 | 67 | 81 | 64 | 92 | 43 |
    | kettle → kettle | 79 | 54 | 129 | 93 | 111 | 90 | 124 | 64 |
    | kettle → pip | 44 | 24 | 62 | 53 | 67 | 51 | 76 | 32 |
    | pip → brawler | 111 | 74 | 151 | 147 | 169 | 107 | 249 | 91 |
    | pip → kettle | 148 | 104 | 221 | 191 | 219 | 141 | >300 | 123 |
    | pip → pip | 92 | 60 | 119 | 125 | 145 | 90 | 212 | 75 |

    The heavy dies ~35% later and the small one ~16% earlier than the brawler; Kettle hits ~30%
    harder. Pip's side strong is its finisher (the toe sweet spot, ~110% on the brawler); the rest
    of its kit is weak and fast (it wins on rally chains, projectiles and its two air jumps).
    Kettle's armored side strong KOs Pip at 44% (24% charged): watch this in playtests.
  - **Match length** (`node tools/matchlength.js 30 1 roster`, normal CPU vs normal CPU, 2 stocks,
    every pairing, overtime from 48 s): mean ~53 s, p90 ~63 s, max ~81 s; 57% of KOs come before
    overtime (Sprint 1 baseline: mean 66 s, p90 99 s, 13%). Pip mirror ~63 s (the longest; Kettle
    mirror ~46 s, the shortest). Hard vs hard ~50 s (64% before overtime); easy vs easy ~67 s.
    `tests/pace.test.js` keeps the goals (≥ 50% before overtime, mean ≤ 55 s, p90 ≤ 75 s, Pip
    mirror ≤ 70 s) on 10 seeds per pairing. What moved it: the CPU's follow-ups, edge-guards and
    aim (see [cpu.md](cpu.md)), growthScale 1.15 → 1.4, overtime 40 s / 12 s → 48 s / 9 s, Pip's
    finisher and ~20% more damage on Pip's normals.
- **Projectiles** (js/projectile.js, kinds in `PROJECTILES` in config.js, data only: `w, h, gravity,
  maxFall, lifetime, bounces, restitution, bounceKeep, pierce`, hit data, `radius`, `color`).
  `game.projectiles` holds live ones; ids are `proj0, proj1…` from `game.projectileCount`. A move's
  `spawn` pushes a request to `fighter.spawns`; Game creates it (event `projectile`), steps it
  after the fighters, and removes it when `dead`. It bounces off solid tops/sides and platform tops
  (`projbounce`), and fizzles (`fizzle`) when out of bounces or lifetime; leaving the blast zone
  removes it silently. In `resolveHits` it hits like a hitbox: never its owner, skips intangible /
  invincible fighters, gone after one hit unless `pierce` (then each target once); the victim
  freezes but the owner doesn't. A shield blocks and destroys it. Two projectiles of different
  owners that touch both vanish (`clank`). Extra kind fields: `solid: false` (flies through the
  stage), `drag`, `limit` (per owner; a throw over it makes nothing), and the boomerang trio
  `returnAfter`, `returnAccel`, `returnMaxSpeed`: from that age it accelerates toward its owner's
  hurtbox centre (sqrt-only maths, deterministic), and touching the owner's hurtbox while
  returning catches it (`catch` event, gone); with no owner it fizzles. Game passes `fighters` to
  `step` and calls `checkCatch` after hits. render.js draws by `look`: 'ball' (default, trail and
  shadow), 'seed', 'leaf'.
- **Angles.** With gravity 0.42 and air friction, upward launches carry much further than
  sideways ones, and launches under ~35° are flat skids.
- **Determinism.** `angleVector` rounds cos and sin to 1e-6 so V8 and JavaScriptCore agree. Round
  any new trig in the simulation the same way.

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
  held direction: ragdoll.js thrashes the limbs that way and render.js draws green chevrons. The
  CPU flails toward the stage centre (and up when below the stage top) on `CPU.flailChance` of
  its decisions.
- **Wriggle free** (the victim's shared escape): in hitstun with `rally ≥ escapeMinRally` (2: a
  combo, not one big hit; flail is the answer to those), a shield press (buffered through
  hit-pause, also while splatted) breaks out, `escapesPerStock` (1) times per stock
  (`fighter.escapes`, back on respawn; `fighter.canEscape`). The launch keeps `escapeKeep` (0.15)
  of its speed, the fighter hops up at `escapeHop`, gets its double jump and air dodge back, is
  intangible for `escapeIntangible` (24) frames (`fighter.escapeInvuln`) and its rally ends.
  Event `wriggle`; Game shoves everyone within `escapePushRadius` away (no damage,
  `escapePushStun` hitstun, event `shoved`). The HUD card shows a green dot while it's available;
  a human in a combo with one left gets a blinking "SHIELD: BREAK FREE!" prompt.
- **Renderer** (cosmetic): momentum ≥ `momentumBig` → speed lines and a bigger `MOMENTUM_WORDS`
  word; rally ≥ 2 → flames behind the fighter and an "xN RALLY!" counter that pops and heats up
  (yellow → orange → red → pink → violet); splat → flattened body against the surface, "SPLAT!",
  a crack decal, a peel puff. Sounds: `splat`, `unsplat`, a rising ping per rally hit, a whoosh
  on momentum hits.
- **Numbers** (`node tools/numbers.js`, mid-stage, brawler vs brawler): side strong standing 78%,
  running 72%, as a rally x3 finisher 63% (~18% earlier), running + x3 59%; bair x3 58% (72%
  alone); on a splatted victim fair 79% (99%), side 61%, side + x3 49%. `kos()` in
  tools/measure.js takes `vx`, `rally`, `splat`.

## Defence: shield, roll, air dodge

All numbers are per character (shield*, roll*, airDodge*, `lyingHurtbox` in `CHARACTERS`) and in `COMBAT` (shield*) in config.js.
- **Shield**: hold shield on the ground (from idle or run). A bubble that blocks every hit: no damage,
  no launch; the shield loses `damage × shieldDamage`, the defender slides back, both freeze briefly,
  and a `shieldhit` event goes out. Holding it also wears it down (`shieldDecay`); it grows back
  while down. At 0 it breaks (`shieldbreak` event): the fighter pops straight up and is dizzy
  (`shieldBreakStun` frames of hitstun, so it can bounce), with a full shield for later. Jump
  works out of shield. The normal and hard CPUs shield (see [cpu.md](cpu.md)).
- **Roll**: shield + a direction on the ground (pressing either first). Fast and intangible for
  `rollIntangible` frames, then skids; it ends facing back the way it came.
- **Air dodge**: a shield press in the air (buffered like jump/attack). A burst in the held
  direction, intangible for `airDodgeIntangible` frames. One per airtime, restored on landing or
  when hit. Landing ends it.
- **Intangible** (`fighter.intangible`): `resolveHits` skips the fighter entirely, and doesn't mark it
  as hit, so a move can still catch it once intangibility ends.
- **Lying flat**: a fighter skidding on the ground in hitstun (`fighter.lying`, when the ragdoll is
  drawn on its back) uses its character's `lyingHurtbox`, low and wide, so high attacks sail over it.
