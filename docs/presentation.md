# Presentation: how it looks

What is seen and is the same wherever the fight is: the rules on words and style, the front page, the fighters' models and
how they move, what they are made of, their faces and signature moves. The simulation never reads any of it. What belongs to a
stage (camera, effects, score cards, light, loading, running smoothly) is in [demolition.md](demolition.md) and
[airport.md](airport.md); what is heard in [sound.md](sound.md); the supers in [supers.md](supers.md).

## Two standing rules

- **No pop-up words during a fight** (John, 2026-12-20 and again 2026-12-23: too cheesy, make it
  professional). Nothing is written over a hit, combo, power-up, hazard, splat or KO: not a comic
  word, a combo counter or a prompt. They speak through sparks, light, smoke, shake and sound.
  The only writing is the HUD (cards, clock, tags), the countdown, OVERTIME and the results.
- **One look** (the `:root` tokens in style.css): Barlow Condensed (assets/fonts, SIL OFL), dark square panels, one
  amber accent, each player's colour as a thin edge. style.css is shared by all the pages: a page's own parts get class names of
  their own (tests/pages.test.js checks).

## The front page (index.html, js/home.js, js/title.js, title.css; cosmetic)

A page of plain links, which works without any script. The two stages fill the window, one either side of a slash as steep as the lettering, and each is one moment of a fight there with
the camera going round it. They are films of the game itself (`assets/title/`, H.264, 10 s, there and back), so the page loads none of the
game. The still picture shows at once and the film comes up over it when it can play; phones, `prefers-reduced-motion` and data savers keep the still.
- `--split` (where the slash is) moves everything: both clip paths, the pictures, and the name's two words either side of it.
  `data-lead` on `.title` says which side was pointed at or walked to with the keys; until then neither leads. Pointing at a side also gives it the focus,
  so there is only ever one choice, the one with the filled PLAY.
- A click sets `go`: the side sweeps open until the next page is there, and its loading screen grows out of it (`@view-transition`).
- Links from before 2027 to the 2D game that used to be here go to what there is of the same kind now (the small script at the top of
  index.html; tests/home.test.js has the list): a room link into that room, the rest to the Demolition Site.
- If this browser can't draw 3D at all, it says so there, over the stages (`hasGraphics`, js/trouble.js).
- `node tools/titlefilm.js` shoots the films, the loading screens' pictures and what shared links show (`assets/shots/`). The moments, the
  cameras and what was put right for them are in its `MOMENTS`. The seed and frame of a match stop being that moment when the simulation
  changes, so look at the `quick` version before the long one.

## The fighters' models

Three.js is vendored as `js/vendor/three.module.js` (r170, one self-contained ES module, MIT, ~1.3 MB): no CDN. Every fighter on the
roster is a skinned mesh with an entry in `MODELS_3D` (js/models3d.js). `loadModels` asks twice for a file that doesn't come; if one
fighter's model still doesn't, a plain shape stands in for it, and if none do the loading screen says what is wrong (js/trouble.js).

- **Poses** start from js/figure.js (`poseFigure`): every state and move as limb angles and lengths on one simple rig, sized by the
  character's `body` (js/body.js). So whatever a fighter does has a pose, also before anybody has set one by hand, and js/anim3d.js takes
  them from there.
- **The files** (each is John's Meshy sculpt, CC BY 4.0: the credit in CREDITS.md, in the file and on the pages must stay,
  tests/pages.test.js). A file is a welded mesh painted as vertex
  colours by shape rules (face painted on), with a `_REGION` attribute for recolouring the second slot
  and the same joint names on every fighter (`hips`, `spine`, `chest`, `head`,
  `upperArm`/`foreArm`/`hand`/`fingers` L/R, `thigh`/`shin`/`foot` L/R), under 1.5 MB and 40k
  triangles. Colour borders are cut into the mesh as smooth lines (the pipelines' `borders.mjs`; Napoleon's
  and the Professor's likewise), not painted per triangle. The conversion scripts and the original sculpts are in the project's shared files, not the repo.
- js/model3d.js (`FighterModel`) loads a file and poses it: interpolates between steps, solves each
  leg to its foot point (knee forward) so planted feet stay on the floor, and rests a flopped body on
  the floor. Whoever is struck, held or thrown is a floppy body (js/ragdoll3.js, below).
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
- **What they are made of** (js/materials3d.js): the paint is one flat colour to a region, so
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
- **Grabs** (js/grapple3d.js, js/grapplemoves.js, js/ragdoll3.js): whoever is held is a
  floppy verlet body. The end that is held (`firm`: chest, hips or feet) goes where the throw takes
  it and the rest trails, through the release and until they land. `GRAPPLES[art][hold | pummel |
  throw]` says how the body is tipped, nudged and orbited over the throw, and which places on it each
  hand holds; the thrower's own key poses are `hold`, `pummel` and the four throws in chudmoves.js,
  juicemoves.js and sluggermoves.js (keys run while holding, over the frame data). Hands are put on
  the body by two-bone IK after everyone is posed (`drawHands`); someone held on their feet claws at
  the arms that have them, struggles harder for every mash, and tugs the holder about. The holder's
  own hit-pause never flashes white (`throwing`). Fighters with no model keep the simple pose.

## A signature move each

One ordinary move of every fighter is acted out: a pose pushed to where it is funny, something that
comes off the right part of them, a face. Picture and sound only: reach, timing and damage are what they were. The body is in the `TRACKS` of
their moves file, the rest in a module of its own that watches the fighter step by step (it goes on through hit-pause where that looks better:
juice, sparks), is gone in any other move, and lets go of everything if he is knocked out of it. The bursts
and light trails are in [demolition.md](demolition.md), the sounds in [sound.md](sound.md).

| | Move | What is seen | Where |
|---|---|---|---|
| Chud | forward air | the flying hip thrust: a wink, a gold star out of his belt buckle | js/chudprops.js |
| Juice Boy | up air, Blow His Top | he folds up and squeezes himself, eyes screwed shut, cap rattling, till it goes off on a geyser of juice that opens out over his head; it drops back on crooked and he pats it down | js/juicecork.js (`Cork`) |
| the Slugger | back air, No-look Backhand | he blows a bubble of gum as he coils, his chest and a smug face to the camera as the bat goes out behind him; it bursts all over that face, the bat goes up and once round, he flexes, and catches it | js/sluggergum.js (`Gum`); the bat: `flipping`, `flipAt` in js/sluggermoves.js |
| Napoleon | back air, Crossing the Alps | his stick horse rears as for the painting, then bucks: both boots out behind, eyes popping, his hat up in the air and down on him crooked | js/napoleonbuck.js (`Buck`); the horse's nose: the `nag` channel |
| the Professor | back air, Hair-raiser | he rubs his hair up with both hands and throws his head back; it stands on end, three times his size, and whoever is behind him gets all of it; then it smokes | js/professorstatic.js (`Static`) |

Dials: each module's constants at the top (how high the cap goes, `POPS` steps from the pop to the blow, how crooked the hat lands, how big the hair).
On the Juice the Slugger blows no bubble: his teeth are gritted.

## The five

- **Chud** (`assets/chud.glb`, ~1.0 MB, 31k triangles): a lean lead in a teal varsity jacket.
  `extras.headScale` in the file sizes his head. Uair and the ledge attack use the generic
  poses. Standing, running, jogging, the jab, the sweep and the ground pound use animation clips
  (js/chudclips.js, `assets/chud-clips.json`: Quaternius CC0 for run, jog and jab, Mixamo for the rest),
  blended over the procedural pose; an attack's clip is warped so its strike is on the first active frame
  (`MOVE_CLIPS`), and the floppy body, ledge, grab and roll still win.
  js/chudprops.js (`ChudProps`) is what his mesh can't do by itself, all of it for the forward air (the flying hip thrust,
  `TRACKS.fair`) and all of it gone in any other move: a **wink** and a **gold star** that swells out of his belt buckle on a
  spring. When: `winking` and `starring` in js/chudmoves.js, off the move's own timing. There is no rig in his face, but eyes,
  lashes, brows and mouth are pieces laid on whole skin, so `winked` moves their corners: the near eye shuts to a line, its
  brow slants, the far brow goes up, the mouth widens, and the head comes round to the camera with its chin up (`LOOK`).
  Each Chud has corners of his own, so two of them don't wink together. The star (`starShape`, two tones of gold that glow a
  little by themselves) is turned to the camera, which is always on his right. Its front (`buckle`) is what
  the move's trail and burst hang on.
- **Juice Boy** (`assets/juiceboy.glb`, ~1.3 MB, 33k triangles): the jug is rigid on his chest, the
  face is on its front and `head` is the screw cap. He is animated as a heavy (js/juiceanim.js,
  `JuiceAnimator`): a wide low stance with slow breaths, a stamping waddle, softer springs, a squash
  that carries on after landing, and a twist limit so his face never turns away from the camera. He
  stands turned further toward it than Chud.
  js/juicegauge.js (`JuiceGauge`) adds what the mesh can't: a clear strip on his side that shows the jug
  (`levelOf`; it sloshes and, when full, glows), a cap that rattles when full, hops on the up attack and
  pops off on an overflow, and the juice sprayed by the splash, the Gusher and the juice jet (`jetOf`,
  timed to and reaching as far as their hitboxes). The juice in the air is liquid (js/juiceliquid.js):
  each jet is one skin along its path with pulses travelling out to a rounded head, the Gusher and the
  jet wind two thin ribbons round it, a popped cap throws a fountain of gobs, and drops are stretched
  the way they fly. It doesn't flash white with him on a hit.
- **Slugger** (`assets/slugger.glb`, ~1.2 MB, 36k triangles): John's sculpt of a friendly Dominican
  ballplayer, painted by shape rules in purple and gold. The bat, syringe, fungo ball and most of the dreads aren't in the sculpt:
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
    halo flickers in the last 1.5 s. Crashed, he greys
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
