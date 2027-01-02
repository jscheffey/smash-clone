# Characters and moves

The data that makes each character: `CHARACTERS`, body rigs, the move format, moveset slots and fallbacks, the brawler's moves, weight, and how to add a move. Read before adding or changing a character or move.

Tuning is editing numbers in `config.js`; combat.js holds only the rules.

- **Characters.** `CHARACTERS` in config.js holds one entry per character, and the entry is all
  that makes it play and look different: physics stats, `body` (the rig, below), `hurtbox`,
  `moveset`, `moves`, plus `stats` (1–5 select-screen bars: weight, speed, power), `voice` (whose recordings and page of
  soundbook.js: [sound.md](sound.md)), `blurb` and, with a super, `superBlurb`.
  `ROSTER` is the select order. `FIGHTER` and `MOVES` are aliases for `brawler`
  (`DEFAULT_CHARACTER`). `scaleCharacter(base, k, changes)` makes a `k`-times-bigger copy (body, derived boxes, hitboxes, grab boxes, spawns, throw swings; the Gauntlet's `bigKettle` is Kettle at 2). `makeCharacter(base, changes)` copies a character and changes only the
  listed stats and move fields (`{ moves: { jab: { damage: 5 } } }`). `new Game({ characters:
  ['brawler', heavy] })` picks each slot's character by name or object; `new Fighter({ character })`
  does the same for one fighter. `fighter.p` is its character (shared, read-only), `fighter.moves`
  its moves. New characters start from the brawler's physics/defence stats (`BASE_STATS`) and
  give their own look, boxes and full 13-slot moveset, so slots added to the brawler later don't
  leak into them (a slot they lack falls back as under Moveset, or is empty).
  - **Chud** (key `brawler`, weight 100, `art: 'brawler'`): the all-rounder, documented
    throughout, now a stuntman grappler: the forward air is a flying hip thrust (pose `thrust`,
    sweet spot at the belt, `sweet: true`, ending where the star drawn on it does: the shortest forward
    air there is) and the grounded side special is the **Tackle** (a dash with a
    `grabbox` instead of hitboxes: a catch goes straight into a hold, through shields). In the air
    the side special is still the shoulder dash (`sspecialAir` → `shoulderDash`).
    Renamed from "Brawler" after John's move review (2026-12-20); keys stay for URLs and online.
  - **Juice Boy** (key `kettle`, heavy, `art: 'kettle'`; bobble.js draws a round glass jug of
    juice with a face, a pouring lip and a screw cap): 1.37× the brawler's height and much wider
    (hurtbox 63×107), weight 145, run 6.2, gravity 0.5 / fast-fall 14.5, full hop 165 wu. Slow,
    huge hits; `armor` on the side/up strongs, juice splash and belly barge. Specials: `nspecial`
    juice splash (a short-range palm blast, armored wind-up, no projectile), `sspecial` belly
    barge (armored charge), `uspecial` juice jet (rise ~150 wu, helpless), `dspecial` belly
    flop (hop, flop, big `dspecialLand` shockwave). `fxColor` ('r, g, b') tints a move's blast
    and spiral effects; the bobblehead art draws only tinted effects.
  - **The jug** (character `jug: { max, gainDealt, gainTaken, overflowFrames, spillVy,
    spillStun }`, Juice Boy only): `fighter.jug` fills with damage dealt (× 1.2) and taken (× 1.5),
    hits, projectiles, thrown bodies and throws alike (`fillJug`, called from combat.js). Full
    (`jugFullNow`, event `jugfull`), the neutral special is the **Gusher** (`nspecialFull`: 18%,
    reaches ~230 wu, armored from frame 1), which empties it (event `gush`). Left full for
    `overflowFrames` (360, 6 s) he overflows the next time he's free (idle, run, air, landing,
    shield, jumpsquat): the jug empties, he's popped straight up in a 34-frame tumble (event
    `overflow`). Empty on each stock. Drawn as the juice level in his glass (30% at empty); full,
    the cap rattles and juice slops over the lip. The CPU pours the Gusher when it reaches, or
    `CPU.gushLate` (40) steps before an overflow.
  - **Pip** (small): a big-headed sprout, 0.74× height (hurtbox 27×58), weight 78, run 10,
    2 air jumps, air speed 7. Weak, fast, combo-friendly hits, and one finisher: the side
    strong is a slower wound-up kick (hitbox frames 11–13, 36 frames) whose toe is a sweet spot
    (13%, KOs the brawler from mid-stage at ~110%; the shin is the old 8% kick). Specials: `nspecial` seed shot
    (projectile `seed`: straight, no gravity, fizzles after ~260 wu), `sspecial` leaf-a-rang
    (projectile `leafrang`: flies out, curves back and is caught; one out at a time),
    `uspecial` sprout copter (rise ~160 wu, 3 hits, helpless), `dspecial` acorn drop (dive +
    small shockwave).
  - **Slugger** (Sprint 2): a washed-up home-run king with a bat far too big for him. Weight
    125, run 6.8, gravity 0.48 / fast-fall 14, full hop ~180 wu, one air jump, hurtbox 46×88
    (explicit; narrower than the drawn jersey). `art: 'slugger'` (bobblehead art, `name` is
    "Slugger"); `prop: { len: 50 }` is the bat: in a swing pose the hand stops `len` short of the
    hitbox and bobble.js draws the bat along the forearm to it. Nearly everything is a two-handed
    swing (`bat: true`: it also knocks projectiles back, see [combat.md](combat.md)). Moves: jab
    **Triple Play** (knob jab, backhand, pop-up: one press, three hits that link); `side` Home Run
    Swing (chargeable, tip sweet spot x 84 (`sweet`), sour handle; KOs the brawler mid-stage at
    ~63%, ~32% charged); `up` Moonshot (under to over, anti-air, chargeable); `down` Earthshaker
    (a hop and a slam in front, a shockwave both ways, `quake: 12`, chargeable); `nair` Batting
    Circle (two turns, two hits); `fair` Chop Swing (tip spikes −60°); `bair` No-look
    Backhand; `uair` Can of Corn; `dair` Stake Driver (plunges the bat, spikes, `pogo`: he bounces up off a hit or a
    shield). Specials: `nspecial` Fungo (projectile `baseball`, a little drop, three bounces, so he
    can hit it again; hold special to charge: a charged spawn's speed and the ball's `mul` are ×
    the charge multiplier, up to 1.6); `sspecial` **Dizzy Bat** (an armored spin across the stage:
    three clips and a launch, then he staggers; `momentumMul: 0`); `uspecial` Pole Vault (rise ~150
    wu, a swing on the way up and a smash from the top, helpless); `dspecial` **The Juice**
    (below). Throws: Line Drive, Batting Practice (bthrow, his KO throw), Pop Fly, Slide into Home
    (floor bounce).
  - **The Juice** (character `juice`, a move with `juice: frame`): on that stateFrame (12 of 44;
    armored from 10, so it can be hit out of before and then isn't used up) the fighter is
    juiced for `frames` (480, 8 s): its own hits launch × `launchMul` (1.3, after the glove's), its
    `armorMoves` (side/up/down strongs) take hits launching ≤ `armorMax` (10) without flinching,
    run × `runMul` (7.6), hurtbox × `hurtMul` (1.15 about the feet), drawn × `scale`. Then it is
    crashed for `crashFrames` (180, 3 s): launched × `crashLaunchMul` (1.15) and runs × `crashRunMul`
    (0.8). `perStock` (1) uses per stock (`fighter.juiceLeft`, refilled on respawn); a press with
    none left (or while juiced/crashed) is eaten. Fighter fields `juiceFrames`, `crashFrames`,
    `juiceLeft` (plain numbers, snapshot-safe); getters `juiced`, `canJuice`, `runSpeed`.
    Events `juice`, `crash`, and `roar` on the move's `roar` frame (18), when a small shove goes out
    all round him. A KO from a juiced fighter's own hit (`lastHitJuiced`) gets `asterisk`
    on its `ko` event and adds to that fighter's `asteriskKOs` (KO*, "*pending review"; cosmetic).
  - **Looksmaxxer** (Sprint 2, key `looks`): a jawline influencer (a type, no real person), light
    and quick: weight 88, run 9.4, air speed 6.6, gravity 0.43, one air jump, hurtbox 34×76,
    no projectile. `art: 'looks'` (bobblehead: tiny skull on an absurd square jaw, swoopy fringe,
    zip hoodie, a phone always in his hand). Moves: jab Phone Tap (three hits, 2+2+3); `side` Jaw
    Check (chargeable, his finisher, ~71% on the brawler mid-stage, ~40% charged; tall enough to
    hit someone lying flat); `up` Hair Flip; `down` Ankle Pic (trips flat, never KOs); `nair` Pose
    Spin; `fair` Duck Lips; `bair` Turn Away (strong); `uair` Hair Whip (juggler); `dair` Down Bad
    (late heels spike). Specials: `nspecial` **Ring Light** (`ringLight`, cosmetic: the ring and
    its flash): a short cone, 1%, `baseKnockback` 1 at angle 0, `hitstunMul` 15 → ~46 frames of
    stun lying flat; 90-frame `cooldown`; Ring Light into Jaw Check is his KO setup, on all seven (tests/combos.test.js). `sspecial`
    **Selfie Stick** (`stick`, cosmetic: the arm stops that far short and bobble.js draws the
    stick to the tip): the phone at ~104 wu is the sweet spot (11%), the stick 8%. `uspecial` Clout
    Chase (rise ~180 wu on hearts, 4 hits, helpless). `dspecial` **Mog** (pose `flex`): a burst
    all round (2%, a shove) and on frame 12 (`glowup`) the glow-up; 480-frame `cooldown`. Throws:
    Unfollow, Block (bthrow, his KO throw), Post, Ratio (floor bounce).
  - **Napoleon** (key `napoleon`): the emperor as a caricature, tiny, quick to anger, with an
    enormous hat. Weight 86, run 8.4, one air jump, hurtbox 32×62. A sculpted model in 3D; no `art`, so in 2D a
    stand-in body (`hat: 'bicorne'`) drawn by js/empire.js. Moves: jab
    Glove Slap (`repeat`: again for each tap, five at most); `side` Sabre Lunge (~80%; a charge also
    carries him further, `chargeVx`); `up` Raise the Standard; `down` Foot Stamp; `nair` Fit of Rage
    (4 hits); `fair` Sabre Cut; `bair` Crossing the Alps (~80%); `uair` Hat Butt; `dair` Waterloo (sits on a
    cannonball; spikes as the fall starts). Throws: Exile (fthrow, his KO throw, ~117%), Retreat,
    Loading Drill, Coronation (floor bounce).
    - **The hat** (character `bicorne: { minSpeed, runMul, launchMul, takenMul, returnFrames }`): a hit
      launching at `minSpeed` (14) or more knocks it off (`hatoff`). Until he touches it (`haton`) he is
      in a tantrum (`fighter.tantrum`; `hatOff` counts the frames): run × 1.15, his hits launch × 1.2,
      he is launched × 1.15. Off the stage it is lost, and a new one floats down (`newhat`)
      `returnFrames` (600) after it was knocked off. A move's `hatless` names its bareheaded form:
      the stamp becomes three (`stamps`), the hat butt a narrow `headbutt`.
    - `nspecial` **Field Cannon** (`deploy`): sets a cannon down; it fires a `cannonball` (14%, KOs
      ~105%) 90 frames later by itself. Any attack turns it to point the way the attack hits, and the
      shot is then the attacker's. The 170-frame `cooldown` keeps it to one at a time.
    - `sspecial` **Cavalry Charge** (`ride`): up to 90 frames on a stick horse, steered, with jumps;
      6% growing to 14% over 70 frames ridden. Special again gets off; a shield or a wall throws him.
    - `uspecial` **Human Cannonball** (`aim`): out of a barrel the way he points at the shot: straight up,
      up and across (62°) or low across (38°). Helpless afterwards.
    - `dspecial` **The Portrait** (`counter`, frames 5–30): a hit or a shot then does nothing to him, freezes
      the attacker for `COMBAT.counterFreeze` (14) and starts `riposte`, 10% × up to 2 by the blow it
      answers. Grabs beat it.
    - **Gadgets** (js/gadgets.js, `GADGETS` in config.js): the loose hat and the cannon are plain objects
      in `game.gadgets`, which exists only in a match with someone who has them. They fall, land on
      floors and platforms, pass through walls, and any attack knocks them along (`gadgethit`).
  - **The Professor** (key `professor`): an absent-minded physicist, stooped, with enormous white hair.
    Weight 100, run 7.1, one air jump, floaty (gravity 0.35). A stand-in body in 2D (`hat: 'mane'`, js/sage.js);
    a sculpted model in 3D. Moves: jab Eraser Clap (a cloud with reach); `side` Pendulum (~82%, 53% full;
    comes round behind him too); `up` Bright Idea (a bulb bursts overhead); `down` Static Shuffle (both sides,
    wider the longer it is held: a hitbox's `chargeW`); `nair` Orbit (two hits); `fair` Violin Bow; `bair`
    Hair-raiser (~92%); `uair` Loose Papers; `dair` Falling Elevator (hangs, then drops). Throws: Shortcut
    (`through`: out of a hole up and ahead), Equal and Opposite (his KO throw, ~123%; flings him the other way),
    Zero Gravity (`float`: they drift, `fighter.floating`), Heavy Reading (floor bounce).
    - **The hair** (character `hair: { need }`): each different attack that lands in a row adds one
      (`fighter.hair`, move ids; `chargeHair`), a repeat starts again from one, a KO empties it. At 3
      (`hairFull`) the neutral special is Critical Mass, which spends it. Throws count, shields don't.
    - `nspecial` **Gravity Well** (`well`): a slow ball that draws in fighters, items and other people's shots
      (`pull`), harmless until it touches. `nspecialFull` **Critical Mass** (`mass`): draws in harder, and after
      38 frames `collapse`s into `flash`: 20%, 230 wu wide, and it hits him too if he is in it.
    - `sspecial` **Sour Note** (`note`): a wall of sound that wipes out shots and shoves, never a KO.
    - `uspecial` **Wormhole** (`warp`): gone, and out again the way he pointed; helpless after. Both
      ends stay open 120 frames and anyone, or any shot, can go through (`warpLock` 40 frames between goes).
    - `dspecial` **Slow Time** (`deploy` kind `bubble`): 250 wu across for 150 frames; everyone else and their
      shots run at half speed in it (`slowed`). The bubble and the ball are never out together.
    - All of that is js/spacetime.js; the holes and the bubble are gadgets with a `life`, which nothing hits.
  - **Glass face** (character `face: { x, y, w, h, launchMul, hitstunAdd }`, relative to the
    feet, x mirrored by facing): `fighter.faceRect()` (null while lying flat). A hit whose spark
    point (the centre of the hitbox's overlap with the hurtbox) is inside it launches × `launchMul`
    (1.2) and adds `hitstunAdd` (4) frames of hitstun; the `hit` event has `face: true` and the
    victim's glow-up ends (`glowend`). Looksmaxxer only; no comic word (design direction).
  - **Glow-up** (character `glow: { frames, launchMul }`, a move with `glowup: frame`): on that
    stateFrame `fighter.glowFrames` = `frames` (240, 4 s); its own hits launch × `launchMul` (1.1,
    `glowLaunchMul`, applied with the glove and the Juice in combat.js `bonusLaunch`). Cleared on
    respawn. Events `glowup`, `glowend`; drawn as a gold pulsing ring.
- **Body rig** (js/body.js; config `body`): `scale` (world units per body unit; brawler 1) and
  proportions in body units: `torsoW/torsoH/torsoR`, `headR` (0 = bean body; > 0 a round head on
  top), `legLen/legW`, `armLen/armW/fistR`, `shoulderX`; features `eye` ('visor' | 'dots' | 'big'),
  `hat` (null | 'lid' | 'sprout'), `scarf`, `belt`, `belly`, `cheeks`, `feet`; `palette` { body,
  shade, accent, outline, eye, legs?, fist? } and `altPalette` (the second of two identical
  characters uses it). `bodyLayout(body)` gives every anchor (hips, shoulders, neck, face, head)
  plus world `height`, `width`, `centreY`, `drawnHeight` (with the hat), cached per body.
  `deriveBoxes(body)` gives `hurtbox` (the drawn body), `lyingHurtbox`, `ecbWidth`, `ecbHeight`;
  for the brawler's body it is exactly its hand-tuned 40×78 / 80×36 / 30×80. `withBodyBoxes(c)`
  fills whichever of those a character leaves out; explicit values win. Nothing in render.js,
  figure.js or ragdoll.js assumes the brawler's size: shadows, shield and respawn bubbles, tags,
  bounce puffs, trails, dizzy stars and the ragdoll (`ragdollRig(body)`) all scale with the rig.
- **Moves**, one object per move in a character's `moves`:
  - `damage`: percent added to the victim.
  - `baseKnockback`, `knockbackGrowth`: launch speed in wu/frame.
  - `angle`: degrees above horizontal; 90 is straight up, negative is down.
  - `launchDir`: `'facing'` sends the victim the way the attacker faces, `'back'` the other way
    (back aerials). `'away'` sends it away from the attacker, for hitboxes that cover both sides.
    Projectiles: `'velocity'`, the way they travel.
  - `hitstunMul`: × the hitstun (default 1).
  - `hitboxes`: `[{ x, y, w, h, frames: [start, end), group?, ...any of the hit fields above }]`:
    centre relative to the feet (x mirrored by facing), size, and the stateFrames it's out. Entries
    override the move-level hit fields. Earlier entries win when several overlap one victim on the
    same frame (list sweet spots first). Each `group` (default 0) hits a target once per use, so a
    multi-hit move gives each hit its own group.
  - `frames`: total length (default: last hitbox end + `recovery`).
  - Old form, still accepted: `startup`, `active`, `recovery` and one `hitbox`.
  - `charge: { at, max, mul }`: on stateFrame `at` the move pauses while the button that started
    it (attack, or special) is held, up to `max` frames (`fighter.charge`, `fighter.charging`,
    event `chargestart`). Damage and launch × `1 + (mul − 1) × charge / max` (`fighter.chargeMul`).
  - `motion: [{ frame, vx?, vy?, add? }]`: sets (or adds to) the speed on that stateFrame, vx
    mirrored by facing; a negative vy lifts a grounded fighter off (the move becomes aerial).
    `noDrift` (no air control, air friction only), `noGravity: [start, end)`.
  - `landingLag`, `onLand` (a move key started on touchdown), `helpless`, `armor: [start, end)` +
    `armorMax` (hits launching at ≤ armorMax deal damage and hit-pause but don't launch; the `hit`
    event has `armored: true`).
  - `spawn: [{ frame, projectile, x, y, vx, vy }]`: fires a projectile (x, vx mirrored by facing).
    On a charged move the velocity and the projectile's `mul` (damage and launch) are × `chargeMul`.
  - `pose`: how figure.js draws it, timed from the frame data (wind-up over the startup, full
    reach on the active frames, easing back over the recovery) and aimed at the hitbox out now
    (between two hitboxes it swings from one toward the next; hitless moves aim at the spawn
    point): `'punch'` (fist cocks back, snaps out), `'kick'` (a leg snaps out; the back leg for a
    kick behind), `'uppercut'` (arm swings from low behind up through the front), `'sweep'`
    (crouched, a leg sweeping round along the floor), `'stomp'` (air: tuck then both feet driven
    down; ground: squat with shock arcs), `'spin'` (limbs flung out, body spinning), `'shoot'`
    (both palms thrust; steam puffs fill its hitboxes, or a muzzle flash), `'dash'` (shoulder
    first, limbs trailing, speed lines), `'rise'` (corkscrew, arms overhead), `'slam'` (curl and
    flip, then plunge), `'grab'` (a two-handed lunge, palms open, at the grab box), `'pummel'`
    and `'throw'` (both hands stay on the held fighter wherever the throw swings it; a pummel
    headbutts, a throw leans into the heave), `'juice'` (the Juice: the hand swings round behind to
    the backside, a jolt, then a double-biceps flex), `'flex'` (Mog: a hunch, then a jolt and a double-biceps flex
    on the `glowup` frame, held until the last 10 frames). Unknown poses draw as `'punch'`.
  - **`normaliseMove(raw)`** (combat.js) turns either form into one shape: complete `hitboxes`
    entries (defaults filled in) plus derived `startup`, `active`, `recovery`, `frames`. Cached per
    raw object; config objects are never mutated. `new Fighter` normalises its moves table
    (`normaliseMoves`), so `fighter.moves` / `fighter.move` are always normalised while
    `CHARACTERS[...].moves` stay raw (tests can spread and tweak them).
- **Supers** (slot `super`, attack + special together; Chud, Juice Boy, the Slugger, Napoleon and the Professor): [supers.md](supers.md).
- **Moveset** (`character.moveset`, slot → move key). Selection is in fighter.js
  (`attackSlot`, `specialSlot`; `fighter.moveIdFor(slot)` applies fallbacks):
  - Ground attack: ▲ → `up`, ▼ → `down`, ◀/▶ → `side` (turns to face it), else `jab`.
  - Air attack: ▲ `uair`, ▼ `dair`, toward facing `fair`, away `bair` (doesn't turn), else `nair`.
  - Special: ▲ `uspecial`, ▼ `dspecial`, ◀/▶ `sspecial` (turns), else `nspecial`; in the air
    `nspecialAir` etc. if given. Up/down beat left/right.
  - Fallbacks: side/up/down → jab, every aerial → nair, jab/nair → legacy `ground`/`air` keys, a
    missing special does nothing (the press is eaten).
  - **Up only aims** (John, 2027-01-02: "make up not be jump, just space"): a jump press always jumps. With ▲ and attack
    as well, from the ground it is a hop with the up aerial (`hopAttack`), in the air a double jump with one. Only ▲ + special beats a
    double jump pressed with it, so that an up special never costs the jump before it.
  - `fighter.startMove(id)` starts any move by key regardless of input (onLand, tests, tools).
- **Brawler moves:** jab; `side` (lunging haymaker, chargeable), `up` (uppercut, chargeable),
  `down` (sweep front then back, chargeable); `nair` (spin), `fair` (flying hip thrust, sweet belt / sour thighs),
  `bair` (strong back kick), `uair` (fast juggler), `dair` (stomp: spike −70° at the feet, weak
  legs); `nspecial` (lobbed bouncing ball), `sspecial` (the Tackle, a grab dash; in the air
  `shoulderDash`), `uspecial` (rising
  corkscrew, ~180 wu, 4 hits whose link hits carry the target up, then helpless), `dspecial`
  (ground pound; `onLand` → `dspecialLand` shockwave).
- **Weight:** character `weight` (brawler 100). Launch speed × `2·weightRef / (weightRef + weight)`
  (`COMBAT.weightRef` 100): 150 → ×0.8, 70 → ×1.18. `weightFactor` in combat.js.
- **`FIGHTER.hurtbox`** is one box matching the drawn body (40×78), so it's a little wider than
  the ECB.
- **Adding a move:**
  1. Add an entry to the character's `moves` (the `hitboxes` form), with a `pose`. It sounds like any move in its slot
     (`MOVES` in soundbook.js) until the fighter's page there says otherwise.
  2. Point a slot of the character's `moveset` at it (slots listed under Moveset). A brand-new
     slot also needs selection logic in fighter.js (`attackSlot`/`specialSlot`, `SLOT_FALLBACK`).
  3. Add tests; run `node tools/numbers.js` if it's meant to KO.
