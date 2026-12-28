# Stages and hazards

The stage list, the Construction Site's geometry and its hazards (wrecking ball, seesaw, girder
walls), how the CPU handles them, and how they are drawn. Read before touching stage.js,
hazards.js, site.js, `HAZARDS` in config.js, or the stage pick.

## Stages (js/stage.js)

- `STAGES` / `STAGE_KEYS`: `arena` ("HOVER DECK", the original: slab ±360, two side platforms at
  −140) and `construction` ("CONSTRUCTION SITE"). `createStage(key)` builds one;
  `new Game({ stage })` takes a key or a stage object (default `'arena'`). `stage.key` says which.
  Each stage has its own `camera` box, spawns, respawn point and blast zone (the same blast zone on
  both today).
- The page picks the stage on the select screen (STAGE rule button: HOVER DECK → CONSTRUCTION SITE
  → RANDOM, remembered with the other rules; shown in training too). `?stage=arena|construction|random`.
  RANDOM alternates by match number. The tutorial always uses the arena.
- **Tilted platforms:** a platform with `slope` (and `pivotX`) has its top at
  `surfaceTop(s, x) = top + (x − pivotX) × slope`. fighter.js lands on and walks along it (the
  grounded feet follow it every step); items rest on it; the renderer's shadows and ragdoll floor
  use it. Projectiles still treat it as flat at `top`. Only the seesaw has one.
- `land` events carry `surfaceId` and `speed` (vy at touchdown); `bounce` events off a platform
  top carry `surfaceId`. The seesaw reads them.

## Construction Site

Slab −370..370 (top 0, ledges at its corners). A scaffold (pass-through, −300..−120 at −150) on
the left, the seesaw plank on the right (pivot (190, −80), half-length 130), two girders hanging
at the sides (solids 30 wide at x ±485..515, y −420..−190: walls to splat on, see "Wall splat" in
[combat.md](combat.md); you can stand on their tops) and a wrecking ball on a tower crane (pivot
(0, −600), chain 520). Camera box ±620, top −660 (so the crane's jib shows), bottom 170.

## Demolition Site

The breakable version of the Construction Site, only on its own test page: see
[demolition.md](demolition.md).

## Hazards (js/hazards.js, pure; tunables in `HAZARDS` in config.js)

`createHazards(stage)` puts plain state on `game.hazards` (null on the arena); `stepHazards(game,
events)` runs every step after the fighters, projectiles, items and grabs, before the blast zone
and `resolveHits`. Trig is rounded with `round6`, so it is deterministic and snapshot-safe.

- **Wrecking ball** (`hazards.ball`: `phase` rest → warn → swing → rest, `side`, `angle`, x/y,
  vx/vy, `hit`, `swings`). It rests at ±`amplitude` (48°), first warns after `firstAt` (600
  frames of play, 10 s), then every `every` (660, 11 s): `warnFrames` (100) of horn and wobble
  (event `ballwarn`), then one swing to the other side over `swingFrames` (64; angle =
  side × amplitude × cos(πk/T); ~21 wu/frame at the bottom, where its centre is 80 above the slab),
  events `ballswing` and `ballrest`. While it moves at `minHitSpeed` (8) or faster it hits each
  fighter whose hurtbox its circle (radius 46) touches, once per swing, through `itemHit`
  (items.js): damage 14, base 7, growth 0.065, angle 32°, in the swing's direction; shields
  block it; intangible and respawn-invincible fighters are skipped. Measured (dummy, mid-stage, no
  girders): KOs the brawler at ~97%, Kettle ~150%, Pip ~75%. A full hop clears it; standing near
  the ledges is out of its path. Only during `phase === 'play'`.
- **Seesaw** (`hazards.seesaw`: `tilt` in radians, + = right end down; starts −maxTilt). The
  plank's `slope` is `tan(tilt)`. Standing on the raised half with nobody on the low half tips it
  at `tipRate` (0.012 rad/frame), carrying the rider down, with no launch. Landing on the raised
  half at `slamSpeed` (7.8 wu/frame: a fall from a full hop or higher, a fast-fall, a launched body
  bouncing) slams it over at `slamRate` (event `seesaw`) and catapults everyone standing on the
  other half once: vy −(16 + 0.6 × (speed − 7.8)) up to −24, vx 3 outward, 26 frames of hitstun,
  no damage (event `catapult`). That's about 300 wu up: not a KO by itself, but it is in overtime.
- **CPU** (`dodgeBall` in cpu.js, `ballLook`/`ballJumpFrames`/`ballShieldFrames`/
  `ballDodgeChance` in `CPU`; easy dodges half the swings). On the ground and free, it checks the
  ball's next 40 steps with `ballAhead(hazards, stage, t)` (the exact swing schedule). If the ball
  would hit it standing: full hop once it is 26 steps away (if the hop's arc clears it), shield if
  6 or fewer, else walk out from under it. It doesn't use the seesaw on purpose yet.

Measured (`node tools/matchlength.js 10 1 roster construction`, normal CPUs): mean 54.3 s, p90
64 s, 51% of KOs before overtime, Pip mirror 59 s (arena: 53.3 s, 62.5 s, 56%). The girders save
some side launches, which is why the share before overtime is a little lower. Over 30 CPU matches:
~2.6 ball hits a match (the CPUs dodge most swings), ~2 girder splats a match, few catapults
(the CPU doesn't seek them). tests/hazards.test.js and the per-stage pace test in
tests/pace.test.js cover all of it.

## Look (js/site.js; cosmetic)

`paintSiteBackground` (dusk sky, low sun, two rows of city blocks with lit windows, distant
cranes; cached like the arena's backdrop, keyed by stage), `drawSite` (tower crane with a beacon
that blinks during the warning, girders on cables, a dashed amber arc showing the swing's path
during the warning, scaffold, concrete slab with hazard stripes and rebar, the seesaw's A-frame
and plank rotated by `hazards.seesaw.tilt`) and `drawBall` (chain links, iron ball with a hazard
band, a smear while it swings fast; drawn over the fighters). render.js picks them when
`stage.key === 'construction'`, records `game.hazards` for the instant replay, and adds
shake on a slam (no words: the beacon, the straining ball and the horn are the warning) and a ragdoll fling on a
catapult. Its sounds: an air horn, a whoosh and its chain on the swing, the chain at rest, a thunk on a slam (recordings,
`FOLEY` in foley.js) and a rising boing on a catapult.
