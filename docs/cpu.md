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
  - Rules, in order: no input during hitstun, an attack or landing lag (but an aerial or up
    special off stage keeps drifting back); on a ledge, wait a seeded `ledgeWaitMin..Max` steps
    then climb / ledge jump / getup attack (`ledgeClimbChance`, `ledgeJumpChance`); off stage,
    recover to the nearer ledge (`recover`: drift out from under the stage, aim the feet
    `ledgeAim` outside the ledge, double jump once falling near ledge height or when further out
    than `recoverFar`, then with the double jump spent the up special once `recoverUpSpecialBelow`
    below; helpless grabs either way); no aerials past the edge without a double jump, and the
    down aerial only well over the stage at a target not below it; attack when a move reaches the target's hurtbox (`chooseAttack`: on the ground
    the jab, or the side strong to turn around, and with chance `moveMixChance` an up/down/side
    strong that also reaches; in the air any aerial by direction); otherwise
    walk toward the target without walking off the main platform, full hop onto a platform the
    target stands on, drop through a platform to reach a target below.
  - It sees the target `CPU.reactionFrames` (12) steps late. Every `thinkEvery` steps a seeded
    coin flip may make it hold back for a moment or short hop in with the aerial. The seed is
    `new Game({ cpuSeed })`; no `Math.random`, so it stays deterministic.
  - Grabs: grabs a shielding target in grab reach, and a standing one with `grabChance` per
    decision; when holding, pummels `grabPummels` times, then bthrow toward the nearer edge from
    `bthrowPercent` (fthrow if that edge is in front), uthrow under `uthrowPercent`, else fthrow;
    when held, mashes with `mashChance` per step. Its grab/mash coin flips use their own seeded
    stream, so they don't shift the other decisions.
  - Specials (`chooseSpecial`, after no attack reaches, on think steps, from a third seeded
    stream): a projectile special (nspecial/sspecial that has a `spawn`: Pip's seed shot and
    leaf-a-rang, the brawler's ball) at a roughly level target `projectileMin..projectileMax` away
    (`projectileChance`), then no special for `projectileCooldown` steps; an armored burst that
    reaches (Kettle's steam burst); a dashing side special from `dashMin..dashMax` with room before
    the edge (`dashChance`); rarely the down special at a close target well inside the stage
    (`slamChance`). Armored ground moves (Kettle's strongs) are swung as soon as they reach on
    `armorChance`. Recovery works for every character (Pip uses both air jumps; Kettle's short
    rise is its weak spot: from deep below the stage with no jump left it doesn't make it).
  - **Defence and spacing**: it shields (from idle/run) an attack it sees coming (a target hitbox
    not yet over that would reach it, grown by `shieldSlack`; decided once per attack with
    `shieldChance`) and other fighters' projectiles flying at it, holds `shieldMin..shieldMax`
    steps (never below `shieldLowHp`), then lets go, grabbing out of shield if the target whiffed
    in reach. With `spacingChance` per decision it hangs `spaceDistance` away waiting for a whiff
    (`whiffed`), runs in on one (`punishRange`), and walks in anyway when the spacing ends.
    Finisher: at `finisherPercent` it swings a strong that reaches over the jab. Mistakes:
    `whiffChance` swings at a close target out of reach. Launched mid-combo it wriggles free with
    `escapeChance` (rally 3+ or within `escapeEdge` of a blast zone). These use their own seeded
    stream (`defRngState`), so older decisions for a seed are unchanged.
  - **Levels**: `CPU_LEVELS` (`easy`, `normal` = CPU as is, `hard`) are changes to `CPU`;
    `cpuParams(level)`, `new Game({ cpuLevel })`, a lineup entry's `level`, `cpuLevels: [a, b]`
    for CPU vs CPU. Measured (30 CPU-vs-CPU matches each): hard beats easy 29–1 and normal 26–4,
    normal beats easy 27–3. The research's "wait and side-strong" bot beat the old CPU 22/30; it
    beats normal 14/30 and hard 2/30. Easy never shields or wriggles.
  - **Free-for-all**: `pickTarget(self, fighters, hunted)` fights the closest fighter still in
    (respawn-invincible and held ones count as further), sticks with it unless another is under
    70% of the distance, and counts `gangPenalty` per other CPU already after a fighter, so CPUs
    spread out instead of all mobbing P1.
  - All its tunables are `CPU` in config.js.
