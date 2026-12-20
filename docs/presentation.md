# Presentation: art, effects, sound

Everything cosmetic: the ragdoll and comic effects, the bobblehead art, particles, grab feel, poses and sound. The simulation never reads any of it. Read before changing render.js, figure.js, bobble.js, ragdoll.js or sound.js.

## Slapstick presentation (render.js and ragdoll.js)

- **Ragdoll.** A hit starts a `Ragdoll` for the victim. Its torso follows the fighter's position
  exactly and spins (kicked by the hit's strength and direction, reversed and kicked again by each
  bounce). Limbs and the scarf are verlet points with their own gravity and inertia, so they trail
  a launch and flop. While skidding in hitstun it lies flat; when hitstun ends it springs upright
  and hands back to the normal drawing. It freezes during hit-pause. The hurtbox and ECB stay
  upright whatever the drawing shows. The player gets dizzy eyes and circling stars; the dummy
  tumbles as a rigid post. Tunables: `RAGDOLL` in ragdoll.js.
- **Comic words** (`HIT_WORDS`, `BOUNCE_WORDS`) pop over hits from launch speed 7 and bounces from
  8, picked by frame so a replay shows the same ones. One per fighter at a time.
- **Screen shake** on hits, bounces and KOs (`SHAKE`), world only, skipped with
  `prefers-reduced-motion`.
- **KO flare**: a beam and a "KO!" at the screen edge where the fighter left.

## Bobblehead art (js/bobble.js; cosmetic)

John picked this look (2026-12-19, desktop first) from five style explorations
(/mnt/project-files/art-styles/ in the project, not in the repo). Huge caricature heads on small
springy bodies: Brawler a cocky quiffed smirker, Kettle a grumpy old walrus whose spout is his nose
(the lid flies off when hit), Pip a buck-toothed eager sprout.
- figure.js still computes every pose (`poseFigure`); `drawFigure` / `drawRagdollFigure` hand any
  fighter whose character has art (`bobbleKey`: `character.art` or its lower-cased name) to
  `drawBobble` / `drawBobbleRagdoll`. Characters without art keep the rig drawing.
- The game's single-segment limbs become two-bone limbs (`ik`): the hand or foot goes the same
  way at the same share of its reach, and as far past it as the game's arm stretches, so a punch
  still lands on its hitbox. On the ground the hips drop until the lower foot touches the floor.
- Faces come from `pose.eye` (`FACES`: open/blink/narrow/wide/x/dizzy). The head lags the body's
  velocity on its spring. Per-character proportions and both palettes are `CHARS` in bobble.js
  (`pal[1]` is the mirror-match palette, chosen by `look.alt` from render.js `lookOf`).
- The slot colour is a halo: a first pass strokes every outlined shape wider in the rim colour,
  then the figure draws on top (skipped when see-through). The hit flash paints the fills white.
- Hurtboxes, ECBs and the simulation are unchanged. About +0.5 ms per fighter per frame on desktop.

## Game feel (render.js, sound.js; cosmetic)

- **Particles** (`PARTICLES` in render.js): debris flung along a hit's launch, a smoke trail behind a
  launched fighter from launch speed 7 (sparks from 12), dust from running, bounces and rolls,
  confetti from a KO, shards from a shield break. They advance once per step in `addEvents` and
  use a seeded scatter. Puffs draw behind the fighters, the rest in front.
- **Grab feel**: the grab reaches with both arms; the grabber's hands (`poseFigure`'s `extra.grip`) follow the held fighter
  through a throw's swing; the held fighter dangles, wobbles and flails with wide eyes; small
  words for a catch (`GRAB_WORDS`), each pummel, a throw (`THROW_WORDS`, plus shake, debris and
  ragdoll like a hit) and an escape; hot sparks stream off a thrown body while it can still hit.
  Sounds `grab`, `pummel`, `throw`, `grabescape`.
- **Poses** (js/figure.js, `poseFigure` → `drawFigure`): every pose is limb angles/lengths on
  one rig, so every character gets all of them: idle breathes and blinks, running swings arms and
  legs and leans in, rising tucks a knee, falling flails, landing squats, helpless wobbles with
  spiral eyes, attacking narrows the eye, hitstun shows X eyes (and the ragdoll), shield crouches
  behind a bubble sized to the body that shrinks with `shieldHp`, a roll is a cartwheel, a dodge
  is see-through with afterimages, a charge trembles inside a glow ring.
- **Sound** (js/sound.js): one synthesised sound per event type (`SOUNDS`): jump blips, landing
  thuds, whooshes, a bonk that deepens with hit strength plus a slide whistle on big launches,
  boings on bounces, a KO boom, shield tinks and a glassy shield break. No audio files. The
  AudioContext starts on the first key, click or touch (browser rule); the iPhone silent switch
  also mutes it. At most 4 sounds per step.
