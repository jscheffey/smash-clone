// The fighters that have a 3D model for ?render=3d, and what differs between them. model3d.js loads
// and poses them; a fighter that isn't listed here is built from primitives by render3d.js. To add
// one: paint and skin its sculpt (see docs/presentation.md), then give it an entry, keyed like its
// bobblehead art (`art`, or the roster key).
import { Animator, CHUD_BODY } from './anim3d.js';
import { CLIPS_URL, loadClips } from './chudclips.js';
import { CHUD_MOVES, swollen } from './chudmoves.js';
import { ChudProps } from './chudprops.js';
import { JuiceAnimator } from './juiceanim.js';
import { JuiceGauge } from './juicegauge.js';
import { loadGlb } from './model3d.js';
import { NapoleonAnimator } from './napoleonanim.js';
import { NapoleonProps } from './napoleonprops.js';
import { ProfessorAnimator } from './professoranim.js';
import { ProfessorProps } from './professorprops.js';
import { SluggerAnimator } from './sluggeranim.js';
import { SLUGGER_CLIPS_URL, SluggerClips } from './sluggerclips.js';
import { SluggerProps } from './sluggerprops.js';

export const MODELS_3D = {
  brawler: {
    name: 'Chud',
    credit: 'Chud model made with Meshy (CC BY 4.0), modified',
    url: new URL('../assets/chud.glb', import.meta.url),
    clips: CLIPS_URL, // hand-animated run, guard, jab and more (chudclips.js)
    animator: () => new Animator({ body: CHUD_BODY, moves: CHUD_MOVES }),
    attach: (THREE, model, opts) => new ChudProps(THREE, model, opts), // his wink, and the star of his buckle
    riseSpin: 0.7,
    finish(model, world, c, f, alpha) {
      model.extra.finish(world, alpha);
      // The fist of his super.
      const move = f.state === 'attack' ? f.move : null;
      model.bones.handR.scale.setScalar(1 + 1.5 * swollen(move, f.stateFrame + (f.frozen || f.hitpause > 0 ? 0 : alpha)));
    },
    stuff: { star: 'gold', glove: 'suede', shoe: 'suede' }, // what a region is made of, where its name doesn't say (materials3d.js)
    // Second-slot (P2, P4) colours by region, as sRGB hex: an orange jacket so a mirror match reads.
    alt: { jacket: 0xd9771f, trim: 0x9a4f10, star: 0xd9771f, glovedark: 0xd9771f },
  },
  kettle: {
    name: 'Juice Boy',
    credit: 'Juice Boy model made with Meshy (CC BY 4.0), modified',
    url: new URL('../assets/juiceboy.glb', import.meta.url),
    animator: () => new JuiceAnimator(),
    attach: (THREE, model, opts) => new JuiceGauge(THREE, model, opts),
    // The screw cap is its own bone: it goes where the jug goes, plus its own rattle.
    finish(model, world) {
      const tilt = model.extra?.lidTilt ?? 0;
      world.head = world.chest.clone().multiply(new model.THREE.Quaternion().setFromAxisAngle(new model.THREE.Vector3(0, 0, 1), tilt));
    },
    stance: 1.2,
    tuck: 0.1, // his arms stay out past the jug
    stuff: {
      jug: 'jug', jugshade: 'jug', skin: 'jug', lid: 'jug', lip: 'jug', cap: 'cap', capshade: 'cap', spoutcap: 'cap', brow: 'cap',
      band: 'rib', bandshade: 'rib', shorts: 'jersey', stripe: 'jersey', glove: 'suede', gloveshade: 'suede', juice: 'polished',
    },
    alt: {
      jug: 0x9a4fe0, jugshade: 0x7a37bd, lip: 0x7a37bd, lid: 0x6a2ea6, skin: 0x9a4fe0,
      cap: 0xf0c23a, capshade: 0xc99a22, spoutcap: 0xf0c23a, band: 0xf0c23a, bandshade: 0xc99a22,
      shorts: 0xe9b92f, shoe: 0x46306e, juice: 0xd5268c,
    },
  },
  slugger: {
    name: 'Slugger',
    credit: 'Slugger model made with Meshy (CC BY 4.0), modified',
    url: new URL('../assets/slugger.glb', import.meta.url),
    animator: () => new SluggerAnimator(),
    clips: SLUGGER_CLIPS_URL, // motion capture: stance, run, swing, slam, roar (sluggerclips.js)
    clipPlayer: (data) => new SluggerClips(data),
    clipYaw: 0, // the clips are baked already turned the way he stands
    attach: (THREE, model, opts) => new SluggerProps(THREE, model, opts), // bat, syringe, ball, dreads
    finish: (model, world, c, f, alpha) => model.extra.finish(world, c, f, alpha), // both hands to the bat
    stance: 1.2,
    tuck: 0.3, // his arms stay clear of that chest
    stuff: {
      jersey: 'jersey', trim: 'satin', cap: 'wool', brim: 'wool', pants: 'cotton', cuff: 'rib', sock: 'rib', cleat: 'rubber',
      panel: 'suede', strap: 'suede', cuffpad: 'suede',
    },
    alt: { jersey: 0x1f6fc4, cuff: 0x1f6fc4, cap: 0x175aa0, shoe: 0x175aa0, belt: 0x0d2446, panel: 0x1f6fc4, cuffpad: 0x1f6fc4 },
  },
  napoleon: {
    name: 'Napoleon',
    credit: 'Napoleon model made with Meshy (CC BY 4.0), modified',
    url: new URL('../assets/napoleon.glb', import.meta.url),
    animator: () => new NapoleonAnimator(),
    attach: (THREE, model, opts) => new NapoleonProps(THREE, model, opts), // hat, sabre, coat tails, temper
    finish: (model, world, c, f, alpha) => model.extra.finish(world, c, alpha), // his hand in his waistcoat, or on a hilt
    stance: 1.25,
    tuck: 0.3,
    stuff: { coat: 'wool', cuff: 'wool', collar: 'wool', lapel: 'cotton', vest: 'cotton', sash: 'satin', breeches: 'cotton', boot: 'polished' },
    alt: { coat: 0x7e2433, cuff: 0x92303f, collar: 0x6b1c2a, sash: 0x2b55a8 }, // a red coat
  },
  professor: {
    name: 'The Professor',
    credit: 'The Professor model made with Meshy (CC BY 4.0), modified',
    url: new URL('../assets/professor.glb', import.meta.url),
    animator: () => new ProfessorAnimator(),
    attach: (THREE, model, opts) => new ProfessorProps(THREE, model, opts), // his hair, and what he fights with
    finish: (model, world, c, f, alpha) => model.extra.finish(world, c, alpha), // both fists to what they hold
    stance: 1.25,
    tuck: 0.3,
    stuff: {
      cardigan: 'knit', rib: 'rib', patch: 'suede', button: 'polished', collar: 'cotton', stud: 'polished', tie: 'satin', knot: 'satin',
      trousers: 'wool', turnup: 'wool', shoe: 'polished', strap: 'polished',
    },
    alt: { cardigan: 0x4f7a9c, rib: 0x3b5f7d, tie: 0xb8443a, knot: 0x9a352d, trousers: 0x55535f, belt: 0x3c3a45, turnup: 0x4a4853 }, // a blue cardigan
  },
};

/**
 * Fetch every model: { key: { spec, glb, clips } }. One that fails to load is left out (and that
 * fighter is built from primitives); Chud's clips failing only means he's posed by code.
 */
export async function loadModels(warn = console.error, each = () => {}) {
  const entries = await Promise.all(Object.entries(MODELS_3D).map(async ([key, spec]) => {
    const [glb, clips] = await Promise.all([
      loadGlb(spec.url).catch((err) => {
        warn(`${spec.name}'s model failed to load, using the primitive one:`, err);
        return null;
      }),
      spec.clips
        ? loadClips(spec.clips).catch((err) => {
          warn(`${spec.name}'s animation clips failed to load, posing by code:`, err);
          return null;
        })
        : null,
    ]);
    each();
    return glb && [key, { spec, glb, clips }];
  }));
  return Object.fromEntries(entries.filter(Boolean));
}
