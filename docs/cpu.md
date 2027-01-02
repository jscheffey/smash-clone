# CPU opponent and training dummy

The rule-based CPU (js/cpu.js): its decision order, reaction delay, grabs, specials, defence, levels and free-for-all targeting; and the training dummy. Read before changing cpu.js or `CPU`/`CPU_LEVELS` in config.js.

- **Training dummy.** A normal `Fighter` (`{ id: 'dummy', kind: 'dummy' }`) that always gets
  `NO_INPUT`, so it has the same physics, hurtbox, hitstun and hit-pause as the player.
  - It starts at `stage.dummySpawn` (x 160, facing the player), out of jab range from the player's
    spawn.
  - For every fighter, leaving the blast zone is a KO: the fighter respawns at `stage.respawn`, above
    the centre, with 0%.
  - `new Game({ opponent: 'dummy' })` (the Game default; `?cpu=0` in the page) picks it;
    `new Game({ dummy: false })` or `opponent: null` leaves the opponent out.
  - Its percent is in the HUD like everyone's.

- **CPU opponent** (js/cpu.js). The page's default opponent: `new Game({ opponent: 'cpu' })`.
  A normal `Fighter` with `kind: 'cpu'` (its character's colours with a violet rim and tag).
  - `CpuController.think(self, target, stage)` returns an ordinary InputFrame, so the fighter
    can't tell it from a person. `Game.step` asks it for any CPU fighter that wasn't given a frame,
    before anyone moves; passing a frame for that slot overrides it (handy in tests).
  - Supers, its own and other people's: supercpu.js, see [supers.md](supers.md).
  - Stage hazards: see "Hazards" in [stages.md](stages.md) (`dodgeBall`: jump, shield or walk
    out from under the wrecking ball; checked before the target rules).
  - Rules, in order: no input during hitstun, an attack or landing lag (but an aerial or up
    special off stage keeps drifting back); on a ledge, wait a seeded `ledgeWaitMin..Max` steps
    then climb / ledge jump / getup attack (`ledgeClimbChance`, `ledgeJumpChance`); off stage,
    recover to the nearer ledge (`recover`: drift out from under the stage, aim the feet
    `ledgeAim` outside the ledge, double jump once falling near ledge height or when further out
    than `recoverFar`, then with the double jump spent the up special once `recoverUpSpecialBelow`
    below; helpless grabs either way); no aerials past the edge without a double jump, and the
    down aerial only well over the stage at a target not below it; attack when a move reaches the target's hurtbox (`chooseAttack`: on the ground
    the jab, or the side strong to turn around, and with chance `moveMixChance` an up/down/side
    strong that also reaches; in the air any aerial by direction; finishers, follow-ups and a
    stale first choice go to the freshest moves that reach, by `staleMultiplier`, so it mixes
    up like a player under the stale-move rule, see [combat.md](combat.md); a special still
    cooling down is never pressed); otherwise
    walk toward the target without walking off the main platform, full hop onto a platform the
    target stands on, drop through a platform to reach a target below.
  - Against a ducked target it only counts on attacks that come in low enough (`lowEnough`), and waits for the first of those. It never ducks
    itself: where ▼ alone would be a duck, it is let go (`think`). On the Demolition Site, over somebody a level below it, it
    breaks through with its ground pound if it has one and with the down strong if not (`adjustCpu`, site.js).
  - It sees the target `CPU.reactionFrames` (8) steps late, and guesses where it has got to since:
    the old position carried on along the old velocity for `predict` (1) of the delay (a grounded
    target only sideways). A launched target (state `hitstun`) is seen only `comboReactionFrames`
    (6) late. In the air it only picks an aerial whose first hitbox comes out before it would land
    (`fallRoom`; a ▼ aerial counts the fast-fall), so it no longer wastes dairs on the floor. A full hop it
    means keeps jump held for `tapFrames` after leaving the ground (let go sooner, it would be a short one), and one
    over the wrecking ball until it lands: held, it comes down slower, behind the ball (`overBall`). Every `thinkEvery` steps a seeded
    coin flip may make it hold back for a moment or short hop in with the aerial. The seed is
    `new Game({ cpuSeed })`; no `Math.random`, so it stays deterministic.
  - Grabs: grabs a shielding target in grab reach, and a standing one with `grabChance` per
    decision; when holding, pummels `grabPummels` times, then bthrow toward the nearer edge from
    `bthrowPercent` (fthrow if that edge is in front), uthrow or, `dthrowChance` of the time, dthrow under `uthrowPercent`, else fthrow;
    when held, mashes with `mashChance` per step. Its grab/mash coin flips use their own seeded
    stream, so they don't shift the other decisions.
  - Specials (`chooseSpecial`, after no attack reaches, on think steps, from a third seeded
    stream): a projectile special (nspecial/sspecial that has a `spawn`: Pip's seed shot and
    leaf-a-rang, the brawler's ball) at a roughly level target `projectileMin..projectileMax` away
    (`projectileChance`), then no special for `projectileCooldown` steps; an armored burst that
    reaches (Kettle's steam burst); a dashing side special from `dashMin..dashMax` with room before
    the edge (`dashChance`); rarely the down special at a close target well inside the stage
    (`slamChance`; never the Juice). **The Juice** (a down special with `juice`): checked first, no
    coin flip: on the ground with the target at least `juiceRange` (160) away, once the target is
    at `juicePercent` (60%) or more or it is behind on stocks (the perceived target carries
    `stocks`). Armored ground moves (Kettle's strongs) are swung as soon as they reach on
    `armorChance`. The Looksmaxxer: Ring Light (`ringLight`) on a non-shielding target in its
    cone (`ringChance` 0.6), Selfie Stick (`stick`) from its reach (`pokeChance` 0.4), Mog (`glowup`)
    with the target in its burst and no glow-up running (`mogChance` 0.35; never the plain slam).
    Napoleon: the cannon like any shot (`projectileChance`), the horse like a dash (`rideChance`), getting
    off `dismount` from an edge; the Portrait instead of a shield (`counterChance` 0.4); taps on
    through a slap that lands (`slapChance`); walks to his hat once past `hatPercent` (40) if nobody is
    in the way (`hatAhead`). Anyone hits a cannon that points at them if it is in reach (`turnCannon`, `cannonChance`).
    The Professor: the ball like any shot; Critical Mass with someone `massMin`..`massMax` away (`massChance`);
    the bubble with someone within `bubbleRange` (`bubbleChance`). Anyone runs out of a bubble and away from a Critical Mass.
    `koThrow` on a character names its KO throw when that isn't the back throw.
    Recovery works for every character (Pip uses both air jumps; Kettle's short
    rise is its weak spot: from deep below the stage with no jump left it doesn't make it).
  - **Pressing an advantage** (`pressAdvantage`, before grabs and the normal approach; its coin
    flips use a stream of their own, `pressRngState`):
    - *Follow-ups*: each time it sees the target launched, with `followChance` (0.8) it chases
      the launch: attack cooldown capped at `followCooldown`, aiming at where the target will be
      in `followLead` steps (kept over the stage), swinging whatever reaches with a strong first
      (`chooseAttack(..., eager)`), jumping after a target more than `followJumpAbove` above it
      within `followJumpRange` (a short hop under `followFullHopAbove`), double jumping after one
      still above it.
    - *Edge-guards*: each time the target goes off the stage, with `edgeGuardChance` (0.8) it
      runs to `edgeGuardSpot` in from that edge, turns to face out and swings what reaches as
      the target comes back (down/side strong). A target coming back above the ledge within
      `edgeHopRange` gets met off the stage with an aerial (`edgeHopChance` per decision, only
      with the double jump left; it then recovers as usual).
  - **Defence and spacing**: it shields (from idle/run) an attack it sees coming (a target hitbox
    not yet over that would reach it, grown by `shieldSlack`; decided once per attack with
    `shieldChance`) and other fighters' projectiles flying at it, holds `shieldMin..shieldMax`
    steps (never below `shieldLowHp`), then lets go, grabbing out of shield if the target whiffed
    in reach. With `spacingChance` per decision it hangs `spaceDistance` away waiting for a whiff
    (`whiffed`), runs in on one (`punishRange`), and walks in anyway when the spacing ends.
    Finisher: at `finisherPercent` (90) it swings a strong that reaches over the jab. Mistakes:
    `whiffChance` swings at a close target out of reach. Launched mid-combo it wriggles free with
    `escapeChance` (rally 3+ or within `escapeEdge` of a blast zone). These use their own seeded
    stream (`defRngState`), so older decisions for a seed are unchanged.
  - **Levels**: `CPU_LEVELS` (`easy`, `normal` = CPU as is, `hard`) are changes to `CPU`;
    `cpuParams(level)`, `new Game({ cpuLevel })`, a lineup entry's `level`, `cpuLevels: [a, b]`
    for CPU vs CPU. Measured after Sprint 1 (30 CPU-vs-CPU brawler matches each): hard beats easy
    30–0 and normal 25–5, normal beats easy 28–2. (Before Sprint 1 the research's "wait and
    side-strong" bot beat normal 14/30 and hard 2/30; not re-measured.) Easy never shields,
    wriggles or edge-guards and rarely follows up; hard always follows up and edge-guards.
  - **Free-for-all**: `pickTarget(self, fighters, hunted)` fights the closest fighter still in
    (respawn-invincible and held ones count as further), sticks with it unless another is under
    70% of the distance, and counts `gangPenalty` per other CPU already after a fighter, so CPUs
    spread out instead of all mobbing P1.
  - All its tunables are `CPU` in config.js.
