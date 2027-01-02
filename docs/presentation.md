# Presentation: art and effects

Everything cosmetic that is seen: the ragdoll and comic effects, the bobblehead art, particles, grab feel and poses. The simulation never reads any of it. Read before changing render.js, figure.js, bobble.js or ragdoll.js. What is heard: [sound.md](sound.md).

The Construction Site's art, words and sounds are in "Look" in [stages.md](stages.md).

## Slapstick presentation (render.js and ragdoll.js)

- **Ragdoll.** A hit starts a `Ragdoll` for the victim. Its torso follows the fighter's position
  exactly and spins (kicked by the hit's strength and direction, reversed and kicked again by each
  bounce). Limbs and the scarf are verlet points with their own gravity and inertia, so they trail
  a launch and flop. While skidding in hitstun it lies flat; when hitstun ends it springs upright
  and hands back to the normal drawing. It freezes during hit-pause. The hurtbox and ECB stay
  upright whatever the drawing shows. The player gets dizzy eyes and circling stars; the dummy
  tumbles as a rigid post. Tunables: `RAGDOLL` in ragdoll.js.
- **No pop-up words during a fight** (John, 2026-12-20 and again 2026-12-23: too cheesy, make it
  professional). Nothing is written over a hit, combo, power-up, hazard, splat or KO: not a comic
  word, a combo counter or a prompt. They speak through sparks, rings, glows, shake and sound.
  The only writing is the HUD (cards, clock, name plates) and the countdown, OVERTIME and GAME.
  Don't add words; tests/camera.test.js and tests/render3d.test.js check.
- **HUD look** (`UI`, `FONT` in render.js; the same tokens in style.css): Barlow Condensed
  (assets/fonts, SIL OFL), dark square panels, one amber accent, each player's colour as a thin
  edge. Calls are white italic with an accent rule under them (`drawBanner`). The keyboard hints
  fade 9 s into a match, except in training and the tutorial (main.js `showHint`).
- **Screen shake** on hits, bounces and KOs (`SHAKE`), world only, skipped with
  `prefers-reduced-motion`.
- **KO flare**: a beam and a burst of sparks (white, amber, the fighter's colour) at the screen
  edge where the fighter left (the edge of the view as it was then).

## Camera, KO punch-in and instant replay (render.js, main.js; cosmetic)

- **The Juice** (render.js, sound.js): a green ring burst (`juice` effect) and shake when the
  needle goes in (sound: a squeak, a grunt and a rising swell); a deflating whistle at the crash.
  A winner with `asteriskKOs` gets "SLUGGER WINS!*" with "*pending review" on the results screen. The HUD card shows a little green bottle (bottom left) while the Juice is
  available, bubbling while juiced, an empty outline once used.
- **Camera** (`CAMERA` in render.js): frames the fighters still in. It never shows more than
  `stage.camera` fitted to the screen (`fullView`) and never leaves it: the box around the
  fighters (padded by `padX`, `padTop`, `padBottom`) at least `minWidth` (760 wu) wide, centred
  and clamped inside that view (`frameFighters`, `clampShot`). It moves a share of the way each
  step (`follow`), zooms out faster than in (`zoomOut` / `zoomIn`) so a launch stays in shot, and
  `draw` interpolates the last two steps' shots. A fighter flying off is followed to the view's
  edge, then gets the off-screen arrow. `renderer.followCam = false` (`?camera=0`) keeps the
  whole box in view as before. State: `renderer.cam` / `prevCam` ({ x, y, w }), reset per match.
- **Big hits** (`PUNCH`; John's playtest: make big hits, KOs and match winners feel big without
  disrupting play). The hit-stop itself is the simulation's hit-pause, already scaled to the
  hit's damage and strength (4 frames for a jab, ~12–18 for a KO-strength strong, at most 18; `COMBAT.hitpause*`).
  On top of that, cosmetic only:
  - every hit: shake (`SHAKE`), spark, debris; a hit or throw of launch speed ≥ `kickMin` (12)
    also kicks the camera `kickBig` (9 px) along the launch, springing back over `kickFrames`.
  - a **KO hit**: a hit or throw of launch speed ≥ 7 asks `koForecast(game, id)`, which flies a
    shallow copy of the victim with nothing pressed for up to 180 steps: a KO if it leaves
    `game.blastZone` before its hitstun ends (the tools/measure.js rule). It reads the game and
    never writes it (tested). A forecast KO gets a sharp white flash (`flash` steps), a white
    shockwave ring (`impact` effect), a hard camera kick (`kick`, 26 px) and a heavy boom (the
    `smash` sound cue, `renderer.takeCues()`, played by main.js before the step's events). All of
    it plays inside the hit-pause: no extra freeze.
  - the **match-winning hit** (`isMatchPoint`: the victim's last stock with one other fighter
    left; never in endless training): a further `hold` (4) steps where main.js calls
    `renderer.holdStep(game)` instead of stepping and doesn't sample input (presses land after),
    the camera snapping to `width` (440 wu) between the hit and the victim while it is frozen,
    action lines in screen space, and slow motion (`renderer.slowMotion(game)`: every other step)
    from the end of the hit-pause until `MATCH.slowMoFrames` after the KO (at most `slowFrames`
    before it, in case flail saves it). Online (`renderer.allowHold = false`) there is no hold
    and no slow motion, since the other side won't wait (see [netplay.md](netplay.md)).
  With `prefers-reduced-motion` there is no zoom, shake or kick. Effects of the KO hit age through
  the hold too. Flail or a wriggle can still save a forecast KO.
- **Instant replay** (`REPLAY`): `addEvents` records each step (shallow copies of fighters,
  projectiles and items, the events, the blast zone) in `renderer.history` (last 150 steps,
  stopping 24 steps after the match ends). When the winner screen would show, main.js calls
  `renderer.startReplay(game)`: from 60 steps before the last KO to 24 after, at half speed,
  letterboxed with a REPLAY tag, punch-in and sounds included. Effects, ragdolls and particles
  are rebuilt from the recorded events. Attack or jump skips it; then the results. The live game
  is never touched (tested).
- **KO clips** (js/clip.js, `CLIP`): while the instant replay plays, main.js copies each drawn
  frame (scaled to at most 1280 px wide, with a small "PLATFORM FIGHTER" corner tag) onto a
  canvas that `MediaRecorder` records, with the game's audio from `sound.stream()` (a
  MediaStream tap after the soft ceiling, so effects and music; silent if muted). WebM (VP9/VP8)
  where the browser has it, else MP4 (Safari). The results screen then shows SAVE KO CLIP (or P):
  a download of `ko-clip.webm`/`.mp4` on desktop, the share sheet on touch devices that can share
  files. A replay skipped within 0.8 s makes no clip. Nothing is recorded during play. The
  Gauntlet's results card has no clip button yet. A clip is ~1 MB for ~3 s.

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
- **Slugger** (the joke in reverse: a tiny capped head on an enormous V-torso, biceps the size of
  his head). A character `prop` (his bat) is drawn from the front hand (`propsFor`): along the
  forearm during a swing, resting up and forward otherwise. During the Juice's wind-up the hand
  holds a giant JUICE syringe instead. Juiced: drawn × `juice.scale` with a slight pulse
  (figure.js `poseFigure`), flushed skin and a vein on the biceps (`paletteOf`, `JUICED`), and a
  green version of the glove's pulsing ring (blinks in the last 1.5 s). Crashed: × `crashScale`,
  pale (`CRASHED`), eyes shut, sweat drops. Fungo's ball draws as a stitched `baseball`.

- **Looksmaxxer** (a small skull on an absurdly square jaw, swoopy lacquered fringe, hunter-eye
  squint, zip hoodie). His phone never leaves the front hand (`drawPhone`); Selfie Stick draws a
  stick from the hand to the tip hitbox with the phone on the end; Ring Light swaps the phone for
  a ring light that flashes a cone of light out to the hitbox (`drawRingLight`). Mog's glow-up is
  a gold version of the glove's ring; sounds `glowup` (rising chime) and `glowend` (slide down).

- **Napoleon** has no bobblehead art (no new 2D art is being made): figure.js draws his rig, and
  js/empire.js his coat, face, bicorne, what a move fights with (`prop`: glove, sabre, standard, ball,
  horse, barrel), the loose hat and the cannon. Bareheaded he is red in the face and steaming. In 3D
  he has a sculpted model (below); js/empire3d.js builds his hat, cannon and mounts, and a plain body
  for when the model fails to load.
- **The Professor** is the same: js/sage.js draws his hair (bigger with the charge), moustache, props, shots,
  holes and bubble over figure.js's rig, and js/professor3d.js the shots, holes, bubble and a plain body in 3D.

The supers' look and sound, on every page: [supers.md](supers.md).

## Game feel (render.js, sound.js; cosmetic)

- **Particles** (`PARTICLES` in render.js): debris flung along a hit's launch, a smoke trail behind a
  launched fighter from launch speed 7 (sparks from 12), dust from running, bounces and rolls,
  sparks from a KO, shards from a shield break. They advance once per step in `addEvents` and
  use a seeded scatter. Puffs draw behind the fighters, the rest in front.
- **Grab feel**: the grab reaches with both arms; the grabber's hands (`poseFigure`'s `extra.grip`) follow the held fighter
  through a throw's swing; the held fighter dangles, wobbles and flails with wide eyes; a throw
  gets shake, debris and the ragdoll like a hit; hot sparks stream off a thrown body while it can
  still hit.
  Sounds `grab`, `pummel`, `throw`, `grabescape`.
- **Grabs in 3D** (both 3D pages; js/grapple3d.js, js/grapplemoves.js, js/ragdoll3.js): whoever is held is a
  floppy verlet body. The end that is held (`firm`: chest, hips or feet) goes where the throw takes
  it and the rest trails, through the release and until they land. `GRAPPLES[art][hold | pummel |
  throw]` says how the body is tipped, nudged and orbited over the throw, and which places on it each
  hand holds; the thrower's own key poses are `hold`, `pummel` and the four throws in chudmoves.js,
  juicemoves.js and sluggermoves.js (keys run while holding, over the frame data). Hands are put on
  the body by two-bone IK after everyone is posed (`drawHands`); someone held on their feet claws at
  the arms that have them, struggles harder for every mash, and tugs the holder about. The holder's
  own hit-pause never flashes white (`throwing`). Fighters with no model keep the simple pose.
- **Poses** (js/figure.js, `poseFigure` → `drawFigure`): every pose is limb angles/lengths on
  one rig, so every character gets all of them: idle breathes and blinks, running swings arms and
  legs and leans in, rising tucks a knee, falling flails, landing squats, helpless wobbles with
  spiral eyes, attacking narrows the eye, hitstun shows X eyes (and the ragdoll), shield crouches
  behind a bubble sized to the body that shrinks with `shieldHp`, a roll is a cartwheel, a dodge
  is see-through with afterimages, a charge trembles inside a glow ring.
- **Sound and music** have a file of their own: [sound.md](sound.md).

## The title (js/title.js, `#menu` in style.css; cosmetic)

The two 3D stages fill the window, one either side of a slash as steep as the lettering, and each is one moment of a fight there with
the camera going round it. They are films of the game itself (`assets/title/`, H.264, 10 s, there and back), so the title loads none of the
3D game. The still picture shows at once and the film comes up over it when it can play; phones, `prefers-reduced-motion` and data savers keep the still.
- `--split` (where the slash is) moves everything: both clip paths, the pictures, and the name's two words either side of it.
  `data-lead` on `.title` says which side was pointed at or walked to with the keys; until then neither leads. Pointing at a side also gives it the focus,
  so there is only ever one choice, the one with the filled PLAY.
- A click sets `go`: the side sweeps open until the next page is there, and its loading screen grows out of it (`@view-transition`).
- The 2D game behind it isn't drawn while it is up.
- `node tools/titlefilm.js` shoots the films, the loading screens' pictures and what shared links show (`assets/shots/`). The moments, the
  cameras and what was put right for them are in its `MOMENTS`. The seed and frame of a match stop being that moment when the simulation
  changes, so look at the `quick` version before the long one.

## 3D renderer prototype (js/render3d.js, `?render=3d`; cosmetic, experimental)

A Three.js WebGL renderer that draws the same simulation as toy-like lit 3D models. It started as an
outside (Gemini) patch, fixed and merged behind the flag; the default page is the Canvas 2D renderer
and never downloads it (main.js `await import`s render3d.js only when `?render=3d` is set).

- **Three.js** is vendored as `js/vendor/three.module.js` (r170, one self-contained ES module, MIT,
  ~1.3 MB) and loaded with a dynamic import; `renderer.ready` turns true once it has loaded. No CDN.
- **Interface:** same methods main.js and screens.js use on `Renderer` (`draw`, `addEvents`, `reset`,
  `resize`, `hud`, `followCam`, `showBoxes`, `allowHold`, …). `hud` is the boolean screens.js sets;
  the percent/stock cards are an HTML overlay (`hudEl`) because the canvas holds a WebGL context.
- **Rigs:** one per fighter, built in `buildFighterRig` (key from `rigKey`). Fighters with a model of
  their own (`MODELS_3D`, js/models3d.js: Chud, Juice Boy, the Slugger, Napoleon and the Professor) are skinned meshes; the rest are still
  built from primitives, posed from figure.js's `poseFigure` (body rot/lean/squash and the four limb
  angles only: no elbows, knees, ragdoll or grab grips). If a model file doesn't load, its fighter falls
  back to the primitives.
- **Skinned models** (all fighters share the code; each is John's Meshy sculpt, CC BY 4.0: the credit in
  CREDITS.md, the file and the on-screen banner must stay). A file is a welded mesh painted as vertex
  colours by shape rules (face painted on), with a `_REGION` attribute for recolouring the second slot
  and the same joint names on every fighter (`hips`, `spine`, `chest`, `head`,
  `upperArm`/`foreArm`/`hand`/`fingers` L/R, `thigh`/`shin`/`foot` L/R), under 1.5 MB and 40k
  triangles. Colour borders are cut into the mesh as smooth lines (the pipelines' `borders.mjs`; Napoleon's
  and the Professor's likewise), not painted per triangle. The conversion scripts and the original sculpts are in the project's shared files, not the repo.
  - js/model3d.js (`FighterModel`) loads a file and poses it: interpolates between steps, solves each
    leg to its foot point (knee forward) so planted feet stay on the floor, and rests a flopped body on
    the floor. Ledge and grab grips come through `poseModel`; launches use the 2D game's `Ragdoll`
    (`stepRagdolls`).
  - js/anim3d.js (`Animator`, pure) takes `poseFigure`'s limb angles as targets and moves every joint
    toward them with a spring, once per simulation step (`SPRINGS`: strikes snap and overshoot,
    recoveries are loose, squash wobbles, hit-pause holds). On top: a guard-stance idle, a run cycle
    (`gait`), shoulders and hips twisting into punches, lean on speeding up and stopping, a dip on
    landing, lagging hands, and a swing through the camera side on turning.
  - In the air between moves js/airborne.js (`Airborne`, pure; key poses in `AIR`) has the say, by how far
    along the jump he is (`along`: 0 leaving the floor, 0.5 the top, 1 falling as fast as he falls), so nobody
    holds one pose from the floor to the top: a push off behind one fist, knees gathered, legs down for the floor.
    Off a run it is a leap from whichever foot was ahead. The second jump is a tucked somersault, a drop with ▼
    goes heel first, and walking off an edge skips the push. `AIR_STYLE` is what a fighter does his own way:
    Napoleon goes round upright on one leg, a hand on his hat; the Professor runs on nothing; Juice Boy treads
    water; the Slugger's bat trails, then goes up over his head (`SWING`, js/sluggeranim.js). The far arm is always the
    one in front: turned to the camera, the other way round crosses both over the face.
  - Rolling, dodging in the air and on a ledge js/evade.js (pure) has the say. `ROLL` is key poses over a roll, one
    set per way of doing it (`EVADE_STYLE.roll`): `tumble` (over a shoulder in a ball; Juice Boy's back hardly
    bends), the Slugger's `slide` (feet first, bat held up) and Napoleon's `twirl` (once round on his toes). The
    `floor` channel puts whatever part of him is lowest on the floor (`FighterModel.lowest`, from each bone's
    outermost skin points), so the poses needn't say how high he is. `DODGE`: curled up and once round, tilted the way he
    is going. On a ledge `under` hangs him as low as his arms reach, `hanging` swings him, and `CLIMB` takes hips and
    feet up from the corner: chest over the edge, a foot up on it that stays there, then the other past it. Hands are
    put on the corner by `armTo` and held there exactly (`EXACT` springs).
  - Landing, knees and arms take the weight and he gets up out of it; captured stances (Chud, the Slugger)
    wait for that (`ChudClips.settle`).
  - **Ducking** (`duck` in each animator's `stand`): Chud on one knee behind his fists, Juice Boy squatting and spread, the Slugger in
    a catcher's crouch (bat cocked for a tap, trailed on the floor once he stays down), Napoleon with a hand on his hat (both on his
    head without one), the Professor with both arms over his hair. About two thirds as tall as standing, which is what the hurtbox says too
    (`duckHeight`). It has to be tapped as fast as a thumb goes: down on the `duck` spring (four fifths of the way in 3 steps), up on
    `quick` for `UP` steps, the captured stances out of the way at once (`DUCKING`), no blend over it (`STAND`, js/flow.js), and the
    feet where the stance has them, so that nothing shuffles. A winner who ducks isn't made to dance until `RUB_IN` steps after
    (js/demolition/fighters.js).
  - Attacks are hand-set key poses per move id (`movePose`: phases 'w'/'a'/'r' of the move's own
    startup/active/recovery, so the strike lands with the hitbox). Change a move's feel in its `TRACKS`
    (js/chudmoves.js, js/juicemoves.js). Moves without a track use the generic poses.
    A key after the hit that sets nothing holds the blow, but not still: the body gives on the way it was
    going (`giving`, `GIVE` in anim3d.js), the feet stay. Where that would go wrong (the bat on the floor)
    the hold has keys of its own. Outside falls and rides nobody stands still for 8 steps after a blow.
  - **What they are made of** (js/materials3d.js; every 3D page): the paint is one flat colour to a region, so
    the rest comes from what that region is. `KINDS` is a table of materials (skin, hair, knit, denim, jersey,
    gold, leather…): how rough, how much metal, how much light runs round its edge or comes through it, how
    fuzzy, which weave and how fine, how it takes creases and wear. A region's name gives its kind (`REGIONS`),
    or a fighter's own `stuff` in `MODELS_3D` does. `dress()` patches that into Three's standard material: weaves
    are drawn in the surface's own directions at real thread size and fade out before they would shimmer; hair
    shines in bands across the way it is combed; ears, noses and fingers let the sun through; creases are
    shaded, edges worn. What they hold is `dressPlain()` (one kind to a part).
  - **The baking** (`node tools/shade.js`, about 40 s a fighter): for each corner of the mesh, how open it is
    to the sky, whether it lies in a crease or on an edge, how thin the body is there, and which way the hair
    is combed. It goes in bytes the files had spare (`_REGION` y, z, w and the colour's alpha), so they are no
    bigger. **Run it again whenever a model file is made anew**, or that fighter comes out flat:
    tests/materials3d.test.js fails if one has not been baked.
  - **Adding a fighter:** an entry in `MODELS_3D` (file, leg measurements, animator, moves, `stuff` for regions
    whose name doesn't say what they are made of, second-slot colours, and `attach` for anything a skinned mesh
    can't do) and the model file, baked with tools/shade.js. tests/model3d.test.js runs every entry.
  - **Faces** (js/faces.js, `Face`): none of the models has a rig in its face, but every corner of the file says which feature it belongs to. A
    look is a rule for where each corner goes (`LOOKS`, in the module of whoever has it), worked out once as the model loads; `show({ name: 0 to 1 })`
    puts any amount of it on. Where a feature is modelled into the skin (all of Juice Boy's face, the Professor's moustache) the skin round
    it goes along, less and less further out (`squeezed` for eyes, `fading`), or a hole opens: tests/signature.test.js looks for one in every look.
- **A signature move each.** One ordinary move of every fighter with a model is acted out: a pose pushed to where it is funny, something that
  comes off the right part of them, a face. Picture and sound only: reach, timing and damage are what they were. The body is in the `TRACKS` of
  their moves file, the rest in a module of its own that watches the fighter step by step (it goes on through hit-pause where that looks better:
  juice, sparks), is gone in any other move, and lets go of everything if he is knocked out of it. All of it on every 3D page; the bursts
  and light trails are the breakable stages' ([demolition.md](demolition.md)), the sounds are soundbook.js's `acted` ([sound.md](sound.md)).

  | | Move | What is seen | Where |
  |---|---|---|---|
  | Chud | forward air | the flying hip thrust: a wink, a gold star out of his belt buckle | js/chudprops.js |
  | Juice Boy | up air, Blow His Top | he folds up and squeezes himself, eyes screwed shut, cap rattling, till it goes off on a geyser of juice that opens out over his head; it drops back on crooked and he pats it down | js/juicecork.js (`Cork`) |
  | the Slugger | back air, No-look Backhand | he blows a bubble of gum as he coils, his chest and a smug face to the camera as the bat goes out behind him; it bursts all over that face, the bat goes up and once round, he flexes, and catches it | js/sluggergum.js (`Gum`); the bat: `flipping`, `flipAt` in js/sluggermoves.js |
  | Napoleon | back air, Crossing the Alps | his stick horse rears as for the painting, then bucks: both boots out behind, eyes popping, his hat up in the air and down on him crooked | js/napoleonbuck.js (`Buck`); the horse's nose: the `nag` channel |
  | the Professor | back air, Hair-raiser | he rubs his hair up with both hands and throws his head back; it stands on end, three times his size, and whoever is behind him gets all of it; then it smokes | js/professorstatic.js (`Static`) |

  Dials: each module's constants at the top (how high the cap goes, `POPS` steps from the pop to the blow, how crooked the hat lands, how big the hair).
  On the Juice the Slugger blows no bubble: his teeth are gritted.
- **Chud** (`assets/chud.glb`, ~1.0 MB, 31k triangles): a lean lead in a teal varsity jacket.
  `extras.headScale` in the file sizes his head. Uair and the ledge attack use the generic
  poses. Standing, running, jogging, the jab, the sweep and the ground pound use animation clips
  (js/chudclips.js, `assets/chud-clips.json`: Quaternius CC0 for run, jog and jab, Mixamo for the rest),
  blended over the procedural pose; an attack's clip is warped so its strike is on the first active frame
  (`MOVE_CLIPS`), and the ragdoll, ledge, grab and roll still win.
  js/chudprops.js (`ChudProps`) is what his mesh can't do by itself, all of it for the forward air (the flying hip thrust,
  `TRACKS.fair`) and all of it gone in any other move: a **wink** and a **gold star** that swells out of his belt buckle on a
  spring. When: `winking` and `starring` in js/chudmoves.js, off the move's own timing. There is no rig in his face, but eyes,
  lashes, brows and mouth are pieces laid on whole skin, so `winked` moves their corners: the near eye shuts to a line, its
  brow slants, the far brow goes up, the mouth widens, and the head comes round to the camera with its chin up (`LOOK`).
  Each Chud has corners of his own, so two of them don't wink together. The star (`starShape`, two tones of gold that glow a
  little by themselves) is turned to the camera, which is always on his right. Its front (`buckle`) is what the breakable
  stages hang the move's trail and burst on.
- **Juice Boy** (`assets/juiceboy.glb`, ~1.3 MB, 33k triangles): the jug is rigid on his chest, the
  face is on its front and `head` is the screw cap. He is animated as a heavy (js/juiceanim.js,
  `JuiceAnimator`): a wide low stance with slow breaths, a stamping waddle, softer springs, a squash
  that carries on after landing, and a twist limit so his face never turns away from the camera. He
  stands turned further toward it than Chud. The Gauntlet boss is the same model at twice the size.
  js/juicegauge.js (`JuiceGauge`) adds what the mesh can't: a clear strip on his side that shows the jug
  (`levelOf`; it sloshes and, when full, glows), a cap that rattles when full, hops on the up attack and
  pops off on an overflow, and the juice sprayed by the splash, the Gusher and the juice jet (`jetOf`,
  timed to and reaching as far as their hitboxes). The juice in the air is liquid (js/juiceliquid.js):
  each jet is one skin along its path with pulses travelling out to a rounded head, the Gusher and the
  jet wind two thin ribbons round it, a popped cap throws a fountain of gobs, and drops are stretched
  the way they fly. It doesn't flash white with him on a hit.
- **Slugger** (`assets/slugger.glb`, ~1.2 MB, 36k triangles): John's sculpt of a friendly Dominican
  ballplayer, painted by shape rules in purple and gold (the 2D art and the select screen still show
  the older red bobblehead). The bat, syringe, fungo ball and most of the dreads aren't in the sculpt:
  js/sluggerprops.js (`SluggerProps`) builds them and hangs them on the bones. His hands are not the
  sculpt's either (those were blunt mitts): they are modelled closed round a bat handle, in batting
  gloves, and are part of the file. Its colour borders are cut into the mesh, which stays closed
  (tests/model3d.test.js), so nothing tears when a joint bends.
  - **Both hands on the bat.** His poses say where the *bat* is (grip `gx gy gz` from his chest,
    direction `az`/`el`, `two`, `ik`; see the top of js/sluggermoves.js) and `SluggerProps.finish`
    (models3d.js `finish`, after the pose and the clips) brings both arms to it by two-bone reach,
    keeping it out of his chest and head. Each fist is square to the handle, thumb toward the barrel,
    right above left, and turns round it to follow the forearm (`reach`); where the handle goes through
    each fist is in the file (`extras.hands`). An arm that crosses his chest keeps its elbow in front. It is out of his hands only on the ledge and
    while he juices (`carry`, js/sluggeranim.js). Launched or grabbed, `ik` is 0 and it flails with
    his near arm. Change a swing in js/sluggermoves.js (every fighter's keys are run through
    without stopping: `movePose`); tests/model3d.test.js checks that the bat still passes through each hitbox.
  - **Motion capture** (js/sluggerclips.js, `SluggerClips`; `assets/slugger-clips.json`, Mixamo, see
    CREDITS.md): the batting stance, the two-handed run, the body of the Home Run Swing, the roar,
    and the winner's leap. The file holds every joint per frame plus where the bat was (measured
    from their hands), so the hands stay on it. The stance keeps the captured breathing and waggle
    but stands like a big-league hitter: feet wide, weight back, shoulders closed, hands stacked by the
    back shoulder at chin height, the bat up and tipped forward over his cap (`GUARD` in
    js/sluggermoves.js is the same pose, where every move starts and ends). In the Home Run Swing the
    clip has the bat through the coil and hands it to the key poses before contact (`CLIP_MOVES`,
    `bat`). The key poses and the procedural animator cover everything else. His left foot leads.
  - **Rage** (js/sluggerrage.js, `SluggerRage`), while juiced: his chest, arms and legs swell (a
    morph made from the mesh and its normals), his sleeves split and his skin turns red, a red
    halo pulses round him (a back-faced shell pushed behind him in depth, so it only shows at his
    outline), slanted brows, burning eyes, gritted teeth that open for the roar, a throbbing vein
    mark and steam off his head. He heaves over a wide stance with the bat wrung low in front. The
    halo flickers in the last 1.5 s, and the 3D HUD drops its Juice ring for him. Crashed, he greys
    and slumps with the barrel on the floor.
  - The second slot is a blue uniform, gloves to match.
- **Napoleon** (`assets/napoleon.glb`, ~1.1 MB, 34k triangles): John's sculpt, painted to his picture. Its
  fingerless fists are replaced by modelled ones. The file holds **two faces** in one index buffer
  (`extras.faces`: a draw range each): heavy-lidded and frowning under the hat, teeth bared without it.
  - js/napoleonprops.js (`NapoleonProps`) builds the hat (js/empire3d.js `bicorne`; `HAT` is its size on
    his head and loose on the stage), sabre, slapping glove, standard, two coat tails that swing behind him
    and off his legs, the horse, ball and barrel, a gilt frame round him for the Portrait's counter
    window, and the tantrum (red face, steam). Behind his shield he pulls the hat down.
  - His right fist goes where the key poses say (`gx gy gz` from his chest joint, `az`/`el` for what
    it holds, `ik`; js/napoleonmoves.js), or into his waistcoat (`tuck`), by js/handreach.js, which he
    shares with the Slugger. `tuck` is dropped while he is hatless.
  - His far arm must never just hang: he's wide and turned to the camera, so it vanishes behind him and he
    looks one-armed (John noticed). It is on his hip (`hip`), out in front, or holding his hat on as he runs.
  - Pipeline: `/mnt/project-files/napoleon/model/pipeline/` in the project's files.
- **The Professor** (`assets/professor.glb`, ~1.3 MB, 39k triangles): John's sculpt, painted to his picture.
  - The skeleton has one joint more, `hair` (child of `head`): js/professorprops.js scales it with
    `fighter.hair.length` on a spring, and sparks fly off it when it is full.
  - Both fists go where the key poses say (`gx gy gz`, `az el`, `ik` for the right; `hx hy hz`, `haz hel`, `hk` for
    the left; js/professormoves.js), so he can hold a violin. Standing, the far hand is out in front
    explaining something and the near one on his lapel: like Napoleon's, that far arm must never just hang.
  - Pipeline: `/mnt/project-files/professor/model/pipeline/` in the project's files.
- **Stages:** both, with the seesaw tilt and the wrecking ball and chain following `game.hazards`.
- **Camera** (js/camera3d.js, `CAMERA3D`, pure): the 2D camera's framing (`frameFighters`) and easing,
  but closer (`minWidth` 560 wu against 760, tighter padding) so the models read at a decent size. It
  may look `grow` past `stage.camera` for fighters at its edges, never further. It looks down slightly
  (`tilt`), eases once per simulation step, and shakes by the same amount on screen at any distance.
  `?camera=0` shows the whole view.
- **Staying readable:** a fighter wholly off the screen gets an arrow in their colour at its edge, and a
  swinging (or about to swing) wrecking ball a red "!" (`edgeMarker`, an HTML overlay, `overlayEl`).
  In overtime the closing blast zone is a striped frame at the fighters' depth with a red tint beyond
  it (`buildSqueeze`, `syncSqueeze`), and the screen's edges glow red even when the frame is out of shot.
- **Sky and light** (js/scene3d.js, `THEMES`, one per stage, everything painted on canvases): a sky
  dome and sun that travel with the camera; the Hover Deck over two drifting seas of cloud with
  floating islands behind and thruster flames under it; the Construction Site over two layers of
  dusk skyline with cranes. Each theme sets the sky/ground light, the key and rim lights and fog, and
  the sky doubles as a soft environment light. Keep the area behind the fighters (sky stops
  v ≈ 0.36–0.5) calmer and darker than the fighters' highlights so they stand out.
- **Smear trails** (js/fx3d.js, `trail`): a tapered ribbon behind the limb doing the hitting, from a
  few frames before the hitbox to a few after (`swingWindow`), wider and longer-lived for bigger
  hits, frozen through hit-pause. The skinned models' follow their hand and foot bones
  (`BONES`, plus whatever the model's `smears` adds: the Slugger's bat): only a limb tip moving more than `SLOW` wu a step smears, the one that ends nearest the
  hitbox wins, and a short jab is drawn out to `MIN_STREAK`. The primitive fighters' arms don't
  reach their hitboxes, so theirs is a crescent swung through the hitbox. Grab moves leave none.
  Trails are sampled per drawn frame and aged in simulation frames.
- **Dust** (js/fx3d.js, `step`): cartoon puffs on jump, short hop, landing (bigger the faster),
  bounce, wall splat, roll, the start of a run, a turnaround, running, a charging attack and behind
  a launched fighter; a ring underfoot on jumps, double jumps and heavy landings.
- **Hit effects** (`addImpact`): on hit/shieldhit/ko/explode, a small hot flash at the point of
  contact and thin streaks flung along the launch (more for harder hits; a ring from strength 11),
  stepped once per simulation step in `addEvents` (`stepEffects`); hit-pause jitter and white
  flash; camera shake; `?boxes` wireframes. The streaks are painted over the picture, not added to
  it: added light turns white on the sunset sky.
- **KO moments:** the 2D renderer's own rules (`holding`, `maybePunch`, `slowMotion`, `kickFor`,
  `addKick`, `takeCues` are copied onto `Renderer3D`), so both punch in on the same hits: the flash and
  action lines (the 2D `drawPunch`, on the overlay canvas), two shockwave rings (`addShockwave`), the
  camera kick
  and, for the match-winning hit, the zoom (`CAMERA3D.punchWidth`), hold and slow motion.
- **Rigs that aren't a roster character** (`rigKey`): the training dummy has its own (`buildDummy`),
  and the Gauntlet boss uses the jug at twice the size.
- **Calls, tags and KO flare** (js/hud3d.js): a second 2D canvas over the WebGL one, drawn by the 2D
  renderer's own code (`SHARED`): countdown, GAME and OVERTIME calls, the match clock with the
  mutator's name, name plates, the respawn bubble, and the KO flare with its sparks. Tags sit over the 3D rig's head (`rig.tall`), not the 2D art's. The flare is drawn in the
  screen's own coordinates, so it stays at the edge where the fighter left. A fighter blinks after a
  respawn and goes see-through while dodging (`ghostAlpha`; no afterimages).
- **Power-ups and combos:** the overlay also draws, with the 2D code, the glove, Juice and glow rings
  (sized to the 3D rig) and the glove, Juice, bomb, spring, soap and anvil bursts. The rally glow is
  the 2D `drawRallyHeat` painted on a card behind the fighter (`HeatCard`, js/fx3d.js), so the model
  stands in front. The wrecking ball strains on its hook before it swings, as in 2D.
- **Instant replay and KO clip:** `record`, `startReplay`, `replayStep` and `endReplay` are the 2D
  renderer's own. `clearForReplay` rebuilds the rigs, so springs, ragdolls and trails start fresh.
  A WebGL picture can only be read just after it is drawn, so the clip records a composite of the 3D
  picture, the overlay and the model credits (`clipSource`, `composeClip`).
- **Falling back to 2D** (js/fallback.js, main.js `fallBackTo2D`): if the 3D code, Three.js or a model
  doesn't load, the graphics are software only or the context is lost, or a match draws under 25
  frames a second for two 2-second windows after a 3-second warm-up (`SLOW`), main.js swaps in a
  fresh canvas and the 2D renderer mid-match and says why (`#notice`). The choice isn't remembered.
  `?fallback=0` keeps 3D regardless (needed to test on software graphics).
- **Model credits** (`#credit3d`, placed by style.css): small type, top right; in a match with touch controls it
  drops below the sound and hitbox buttons. A licence condition, so never hide it. One line per
  credited model: a new model's line is the `credit` of its `MODELS_3D` entry; add it to CREDITS.md too.
- **Still missing before 3D could be the default** (compared with render.js, 2026-12-23):
  - models for Pip and the Looksmaxxer (and their launch ragdolls and grips);
  - item and projectile art (now spheres and boxes);
  - smaller effects: shield break, wall-splat cracks, wriggle, grab and momentum streaks;
  - frame rate on real phones and old laptops is unmeasured, so the fallback's limit is a guess;
  - the Construction Site's seesaw can cover a fighter standing under it.

