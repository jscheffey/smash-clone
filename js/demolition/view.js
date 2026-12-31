// The Demolition Site's renderer: puts the scenery, the breakable pieces, the rubble, the fighters
// and the effects together, moves the camera, and reacts to the simulation's events. It only reads
// the game; `step` once per simulation step, `draw` once per screen frame.
import { CAMERA3D, cameraPose, mixShot, stepShot, view3d } from '../camera3d.js';
import { clampShot, koForecast } from '../render.js';
import { layoutOf } from '../figure.js';
import { SOAK } from '../materials3d.js';
import { JIB, jibPoint } from './jib.js';
import { Cabin } from './cabin.js';
import { Crane } from './crane.js';
import { EVENING, lampsAt } from './daylight.js';
import { Debris } from './debris.js';
import { siteAlarms } from './alive.js';
import { heft } from '../impact.js';
import { GIVE, GLARES, Give, Glares, Zoom, burstOf, wakeOf } from './blows.js';
import { signatureOf } from './bursts.js';
import { Fighters, SLOT_COLORS } from './fighters.js';
import { footage } from './footage.js';
import { Framing, glide } from './framing.js';
import { Gear } from './gear.js';
import { Lumps } from './lumps.js';
import { PROPS } from './props.js';
import { box, mesh } from './geo.js';
import { Pendant } from './pendant.js';
import { Particles } from './particles.js';
import { Pieces } from './pieces.js';
import { Hang } from './sway.js';
import { Portraits } from './portraits.js';
import { Post } from './post.js';
import { footing, scuffOf } from './scuffs.js';
import { SITE } from './site.js';
import { Storm } from './rain.js';
import { STEPS, pixelRatio } from './steady.js';
import { SuperShow } from './supershow.js';
import { Swings } from './swings.js';
import { RAIN, RAIN_TIME, createMaterials, outdoors } from './textures.js';
import { warm } from './warm.js';
import { buildWorld } from './world.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = (k) => k * k * (3 - 2 * k);
/** Camera shake at time `t` (steps), -0.5 to 0.5: a new way every couple of steps, and smoothly there,
 *  so that it sways slowly in slow motion and is no harsher on a fast screen. `n`: which of several. */
const wobble = (t, n) => {
  const way = (i) => {
    const s = Math.sin(i * 127.1 + n * 311.7) * 43758.5453;
    return s - Math.floor(s) - 0.5;
  };
  const i = Math.floor(t / SHAKE_EVERY);
  return way(i) + (way(i + 1) - way(i)) * ease(t / SHAKE_EVERY - i);
};
const SHAKE_EVERY = 1.8; // steps
const BLOWS_SHAKE = 0.62; // fists alone never rattle it more than this: a floor going, or the ball, does
// The blow that wins: how far past the stage's edges the camera goes with whoever is flying (wu), and
// how many steps of their flight it aims ahead (at FLY.snap of the way there a step, that keeps level).
const FLY = { past: 260, snap: 0.3, lead: 0.7 / 0.3, back: 0.93 };

// The front page's shot: at least so wide and so tall (wu), how far right of the middle they stand, and how high it looks.
const CAST_SHOT = { width: 640, tall: 285, left: 0, y: -44 };
/** Where the opening move starts from: so much higher, wider, turned and tilted than where it ends. */
const OPENING = { up: 50, wide: 1.4, turn: 0.8, tilt: 0.16 };

export class DemolitionView {
  /** `shared`: the renderer of another stage's view on the same canvas (an online room can change stage). */
  constructor(THREE, RAPIER, canvas, models, shared = null) {
    this.THREE = THREE;
    this.canvas = canvas;
    const renderer = shared ?? new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CAMERA3D.fov, 16 / 9, 20, 14000);
    this.mats = createMaterials(THREE);
    this.framing = new Framing();
    this.steadied = matchMedia('(prefers-reduced-motion: reduce)').matches; // no shakes, knocks, zooms or flashes
    this.opening = OPENING;
    this.glory = 0; // steps since whoever won got the picture to themselves
    this.lampFor = { key: new THREE.Color(0xffe2b8), own: new THREE.Color() };
    this.buildStage(RAPIER);
    this.sun = this.world.sun;
    this.fog = [this.scene.fog.near, this.scene.fog.far];
    this.fighters = new Fighters(THREE, models, this.scene);
    this.post = new Post(THREE, renderer);
    this.particles = new Particles(THREE, this.scene, this.mats, this.post.drift, footage(THREE, renderer));
    this.storm = this.buildWeather();
    this.swings = new Swings(THREE, this.scene);
    this.portraits = new Portraits(THREE, renderer, this.scene);
    this.gear = new Gear(THREE, this.scene); // shots, and what fighters leave on the stage
    this.supers = new SuperShow(THREE, this.scene);
    this.v = new THREE.Vector3();
    this.sooty = new THREE.Color(0x1a1716);
    this.level = 0; // how good a picture, 0 the best (STEPS in steady.js)
    this.size = { w: 1, h: 1, dpr: 1 };
    this.inset = 0; // CSS px of the left of the picture the page covers
    this.attract = false;
    this.cast = null; // on the front page: { id, age, x }: who is picked, and where the camera leans
    this.mine = []; // ids of the fighters played by people at this screen: always in the picture
    this.resetCamera();
  }

  // ---- What is this stage's own (../airport/view.js has others) ---------------------------------

  /** Its scenery, breakable pieces, props and rubble. */
  buildStage(RAPIER) {
    const { THREE, mats, scene } = this;
    this.world = buildWorld(THREE, this.renderer, scene, mats);
    this.pieces = new Pieces(THREE, mats, scene);
    this.lumps = new Lumps(THREE, mats, scene, this.pieces.barrels);
    this.hang = new Hang();
    this.debris = new Debris(THREE, RAPIER, mats, scene);
    this.crane = new Crane(THREE, mats, scene, this.world.jib);
    this.pendant = new Pendant(THREE, mats, scene);
    this.cabin = new Cabin(THREE, mats, scene);
    outdoors(scene, mats);
  }

  /** What comes over it as the evening goes on (rain.js), or null for fair weather. */
  buildWeather() {
    return new Storm(this.THREE, this.particles, this.steadied);
  }

  resetStage() {
    this.crane.reset();
    this.pendant.reset();
    this.cabin.reset();
    this.pieces.wallShown = {};
    this.pieces.loadFell = this.pieces.loadLanded = null;
  }

  stepStage(game) {
    const ball = game.site.ball;
    this.debris.setBall(ball.x, -ball.y, ball.mode !== 'gone');
    this.crane.step(ball);
    this.pendant.step(game);
    this.cabin.step(game);
    this.creak(game.site.jib);
  }

  /** The floodlights coming on: `struck` is for the sound. */
  stepLights(game) {
    const lamps = lampsAt(game.stage.times.jib);
    this.struck = this.banks < 2 && game.clock >= lamps + this.banks * EVENING.apart;
    if (this.struck) this.banks++;
  }

  drawStage(game, alpha, t) {
    this.crane.draw(game, alpha, t);
    if (!this.cast) this.pendant.draw(game, alpha, t); // (it would hang over the title)
    else this.pendant.hide();
    this.cabin.draw(game, alpha, t, this.world.night);
    this.world.update(game.clock + (game.phase === 'play' ? alpha : 0), game.stage.times.jib, this.clock + alpha, this.dip, this.storm.light(alpha));
  }

  /** The rain, once the camera is in its place. Everything here is as wet as it has made it. */
  drawWeather(game, alpha) {
    const { storm, world } = this;
    SOAK.value = storm?.now.soak ?? 0;
    RAIN.value = storm?.now.rain ?? 0;
    if (!storm) return;
    RAIN_TIME.value = storm.time - 1 + alpha;
    const { color, intensity } = world.lights.ambient;
    storm.draw(alpha, this.camera, { detail: STEPS[this.level].detail, lamps: world.air.lamps.slice(0, 2), skylight: color.toArray().map((v) => v * intensity * 0.5), slabs: game.site.deck });
  }

  /** A last touch on the camera, after everything else has placed it. */
  leanCamera() {}

  /** `level`: which of STEPS (steady.js) to draw at. */
  setQuality(level) {
    const q = STEPS[level];
    this.level = level;
    this.post.setQuality(q);
    if (this.sun.shadow.mapSize.x !== q.shadow) {
      this.sun.shadow.mapSize.set(q.shadow, q.shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.resize(this.size.w, this.size.h, this.size.dpr);
  }

  resize(w, h, dpr) {
    this.size = { w, h, dpr };
    this.renderer.setPixelRatio(pixelRatio(this.level, w, h, dpr));
    this.renderer.setSize(w, h, false);
    const buffer = this.renderer.getDrawingBufferSize(new this.THREE.Vector2());
    this.post.resize(buffer.x, buffer.y);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  /** Get the graphics card ready for all there is, and for what is only made mid-fight (warm.js). */
  async warm(game) {
    this.draw(game, 1);
    this.debris.warm();
    this.particles.warm(() => this.post.smoke(this.particles, this.camera));
    await warm(this.THREE, this, {
      objects: [this.particles.spare, this.swings.spare],
      materials: [this.mats],
      bodies: [...this.fighters.views.values()].map((v) => v.facing),
    });
  }

  /** A picture of `f`'s face, as a data: URL ('' if their model never loaded). */
  portrait(f, game) {
    const v = this.fighters.of(f, game);
    if (v.model && !this.portraits.has(v)) {
      v.model.pose(f, v.L, 1);
      v.root.position.set(f.x, -f.y, 0);
    }
    return this.portraits.of(v);
  }

  resetCamera() {
    this.framing.reset();
    this.shot = null;
    this.prevShot = null;
    this.trauma = 0;
    this.give = new Give(); // knocked along with a blow (blows.js)
    this.held = new Set(); // who a blow had frozen a step ago
    this.past = 0; // how far past the edges it may look just now, 0..1
    this.closeUp = new Zoom(); // in on a blow for a moment
    this.waves = [];
    this.flashAmount = 0;
    this.glares = new Glares();
    this.aberration = 0;
    this.darken = 0;
    this.clock = 0;
    this.dip = 0; // the floodlights browning out (0..1)
    this.banks = 0; // how many banks of them are on
    this.struck = false; // one came on this step (main.js plays the sound)
    this.puffs = [];
    this.footing = new Map(); // fighter id → how they stood a step ago (scuffs.js)
    this.scuffed = 0; // how hard somebody played here dug their feet in this step (main.js plays the sound)
    this.finisher = null; // { id, age }: the blow that is about to win the match
    this.sting = false; // it has just landed (main.js plays the sound)
    this.finished = false; // the match ended on it: the bars stay for the knockout
    this.koAt = null; // { x, y, age }: where the last knockout burst
  }

  /** The match-winning blow is in the air: main.js runs it slowly. */
  get finishing() {
    return !!this.finisher;
  }

  /** Spot the blow that will end the match as it lands, by flying a copy of its victim. */
  findFinisher(game, events = game.events) {
    this.sting = false;
    if (this.finisher) {
      const f = game.fighters.find((o) => o.id === this.finisher.id);
      // Over, saved by a flail or a ledge, or taking too long to get there.
      if (game.phase === 'over') this.finished = true;
      if (game.phase !== 'play' || !f || f.out || f.state !== 'hitstun' || ++this.finisher.age > 90) this.finisher = null;
      return;
    }
    if (game.phase !== 'play' || this.attract) return;
    for (const e of events) {
      if (e.type !== 'hit') continue;
      const f = game.fighters.find((o) => o.id === e.id);
      if (!f || f.stocks !== 1 || game.fighters.filter((o) => o.stocks > 0).length !== 2 || !koForecast(game, f.id)) continue;
      this.finisher = { id: f.id, age: 0 };
      this.sting = true;
      this.zoom(e.x, -e.y, 0.12, 50);
      this.aberration = 0.014;
      return;
    }
  }

  /** A new match (or the attract fight behind the menu). `mine` and `cast`: see the constructor. */
  reset(game, mine = [], cast = null) {
    this.mine = mine;
    this.cast = cast;
    this.finisher = this.koAt = null;
    this.finished = this.sting = false;
    this.resetCamera();
    this.debris.reset();
    this.particles.reset();
    this.particles.wet = 0;
    this.swings.reset();
    this.fighters.reset();
    this.resetStage(game);
    this.storm?.reset();
    this.gear.reset();
    this.supers.reset();
    this.hang.reset();
    this.lumps.reset();
    this.pieces.sync(game.site, 0);
    this.lumps.step(game, this.particles);
    this.debris.syncSite(game.site);
    this.fighters.step(game, []);
  }

  /** Smoke off whoever is black with soot, and the dust that a hit knocks out of them. */
  dirty(game) {
    const p = this.particles;
    for (const f of game.fighters) {
      if (f.out) continue;
      const { soot, puff, tone } = this.fighters.of(f, game).marks;
      const y = -f.y + f.p.ecbHeight * (0.35 + Math.random() * 0.6);
      if (soot > 0.45 && Math.random() < soot * 0.3) {
        p.emit(p.smoke, { x: f.x + (Math.random() - 0.5) * 22, y, z: 8, vx: (Math.random() - 0.5) * 0.6, vy: 0.9 + Math.random(), from: 6, to: 26, life: 26 + Math.random() * 18, alpha: 0.4 * soot, color: this.sooty, drag: 0.98, gravity: -0.012, rise: 6 });
      }
      if (puff) p.puff(f.x, y, tone, puff);
    }
  }

  /** Dust off the feet of whoever stops short, turns round at a run or sets off. */
  scuffs(game) {
    this.scuffed = 0;
    for (const f of game.fighters) {
      const scuff = f.out ? null : scuffOf(this.footing.get(f.id), f);
      this.footing.set(f.id, footing(f));
      if (!scuff) continue;
      this.particles.skid(f.x + scuff.dir * f.p.ecbWidth * 0.4, -f.y, scuff.dir, scuff.k);
      if (scuff.kind !== 'start' && this.mine.includes(f.id)) this.scuffed = Math.max(this.scuffed, scuff.k);
    }
  }

  // ---- Events ---------------------------------------------------------------------------------

  /** Rattle the camera, and never to more than `most` with this. */
  shake(amount, most = 1) {
    if (this.steadied) return;
    this.trauma = Math.max(this.trauma, Math.min(most, this.trauma + amount));
  }

  /** Light up the whole picture for a moment, less each time it happens within a second (`Glares`). */
  glare(amount) {
    if (this.steadied) return;
    const lightning = this.storm?.age < GLARES.within ? 2 : 0; // (it has two peaks of its own)
    this.flashAmount = Math.max(this.flashAmount, this.glares.of(amount, this.clock, lightning));
  }

  /** Knock the camera along (dx, dy) (up is +y): `share` of the width of the picture. */
  knock(dx, dy, share) {
    if (!this.steadied) this.give.knock(dx, dy, share * (this.shot?.w ?? 600));
  }

  /** How much of a blow to show that `ids` have to do with: less if it is none of ours. */
  ours(...ids) {
    return !this.mine.length || ids.some((id) => this.mine.includes(id)) ? 1 : GIVE.others;
  }

  /** Smoke behind whoever has been sent flying, and a burst as the blow lets go of them. */
  flights(game) {
    const p = this.particles;
    for (const f of game.fighters) {
      const wake = wakeOf(f, this.held.has(f.id));
      if (f.hitpause > 0 && f.state === 'hitstun') this.held.add(f.id);
      else if (!f.frozen) this.held.delete(f.id);
      if (!wake) continue;
      if (wake.off) p.release(...wake.puffs[0], wake.dir, wake.k);
      p.wake(wake.puffs, wake.dir, wake.k);
    }
  }

  wave(x, y, strength) {
    this.waves.push({ x, y, age: 0, life: 34, strength });
    if (this.waves.length > 3) this.waves.shift();
  }

  /** Lean the camera in on (x, y) (scene) for a moment. */
  zoom(x, y, amount, life = 40) {
    if (!this.steadied) this.closeUp.start(x, -y, amount, life);
  }

  handle(e, game) {
    const p = this.particles;
    const x = e.x ?? 0;
    const y = -(e.y ?? 0);
    const c = p.colours;
    switch (e.type) {
      case 'hit': {
        const a = ((e.angle ?? 45) * Math.PI) / 180;
        const dir = Math.atan2(Math.sin(a), Math.cos(a) * (e.dir || 1));
        // Off the sweet spot of the bat: a bigger burst.
        const by = game.fighters.find((f) => f.id === e.by);
        const w = heft(e);
        const ours = this.ours(e.id, e.by);
        const rig = by && this.fighters.of(by, game);
        // With their own hands, or whatever is in them, it is up against whoever it struck, and goes off where the two meet.
        const own = by && signatureOf(by, e);
        const direct = by?.state === 'attack' && !e.projectile && !e.body && !e.item;
        const met = direct ? this.fighters.land(by, e.id, () => this.swings.strokes(by, rig)) : null;
        if (direct) this.swings.whip(by, rig); // (moved, even where they didn't get all the way there)
        const at = (own && !own.met && this.swings.where(by, rig, own.tip)) || met || { x, y };
        const look = by && this.swings.lookOf(by, rig);
        // (The signature moves have a burst of their own, most of them off the end of what struck.)
        if (own) p.burstOff(own.burst, at.x, at.y, own.dir, w, look);
        else p.impact(at.x, at.y, e.sweet ? e.strength + 7 : e.strength, dir, look);
        if (p.wet > 0.3) p.spray(x, y, Math.round((7 + 20 * w) * p.wet), 6 + 10 * w, { dir, spread: 0.9, z: 14 }); // (the rain out of their clothes)
        this.knock(Math.cos(dir), Math.sin(dir), (GIVE.tap + (GIVE.heaviest - GIVE.tap) * w) * ours);
        this.shake((0.05 + 0.4 * w) * ours, BLOWS_SHAKE);
        if (w > 0.25) {
          // Their feet dig in behind it, and what lies loose round about jumps.
          if (by?.grounded && !e.projectile) p.skid(by.x - Math.cos(dir) * 14, -by.y, -Math.sign(Math.cos(dir)) || 1, 0.4 + 0.8 * w);
          this.debris.explode(x, y - 30, 50 + 70 * w, 1.5 + 4 * w);
        }
        if (e.strength >= 13) {
          this.aberration = Math.max(this.aberration, 0.004 + 0.008 * w);
          this.wave(x, y, 0.006 + 0.008 * w);
          this.zoom(x, y, 0.03 + 0.06 * w, 26);
        }
        break;
      }
      case 'throw': {
        // The thrower's feet dig in; the Slugger's are hit with the bat, so they spark like a hit.
        const by = game.fighters.find((f) => f.id === e.by);
        const k = clamp(e.strength / 14, 0.4, 1.4);
        if (by) p.dust(by.x, -by.y, Math.round(6 + 6 * k), 3 + 2 * k, 18, { alpha: 0.45 });
        const a = ((e.angle ?? 45) * Math.PI) / 180;
        if (by?.p.art === 'slugger') p.impact(x, y, e.strength, Math.atan2(Math.sin(a), Math.cos(a) * (e.dir || 1)));
        this.shake(0.1 * k);
        break;
      }
      case 'pummel':
        p.flash(x, y, 30, c.white, 4);
        this.shake(0.05);
        break;
      case 'quake': {
        // The Slugger's bat into the floor: dust running out both ways, and what lies loose jumps.
        const at = x + (e.facing ?? 1) * 46;
        for (const side of [-1, 1]) p.dust(at + side * 45, y, 12, 7, 24, { up: 0.3, alpha: 0.5 });
        p.sparks(at, y + 6, 14, 9, { dir: Math.PI / 2, spread: 1.4 });
        p.ring(at, y + 4, 12, 130, 18, 0xffe0b0, 0.5, true);
        this.debris.explode(at, y, 150, 5);
        this.wave(at, y, 0.014);
        this.shake(0.55);
        break;
      }
      case 'roar':
        p.ring(x, y + 55, 24, 180, 22, 0xff3a1c, 0.65);
        p.dust(x, y, 14, 7, 24);
        this.wave(x, y + 55, 0.02);
        this.shake(0.55);
        break;
      case 'batted':
        p.flash(x, y, 62, c.white, 6);
        p.sparks(x, y, 16, 10);
        this.shake(0.2);
        break;
      case 'shieldhit':
        p.flash(x, y, 60, c.blue, 6);
        p.sparks(x, y, 10, 7, { color: c.blue });
        break;
      case 'projectile':
        p.flash(x, y, 34, c.white, 5);
        break;
      case 'jump':
      case 'shorthop':
        p.dust(x, y, 6, 2.6, 16, { alpha: 0.4 });
        break;
      case 'doublejump':
        p.ring(x, y, 8, 34, 14, 0xffffff, 0.35, true);
        break;
      case 'land': {
        const k = clamp((e.speed ?? 8) / 12, 0.4, 1.5);
        p.dust(x, y, Math.round(4 + 7 * k), 2.6 + 3 * k, 14 + 10 * k);
        if (k > 1.1) this.shake(0.06);
        this.debris.explode(x, y - 6, 40 + 30 * k, 3 + 2 * k); // loose stuff jumps out from underfoot
        break;
      }
      case 'bounce':
      case 'splat': {
        const k = clamp((e.strength ?? 8) / 12, 0.5, 1.8);
        p.dust(x, y, Math.round(8 + 6 * k), 3 + 2 * k, 18 + 8 * k, { up: 1, z: 16 });
        this.debris.explode(x, y - 6, 110 * k, 5 + 3 * k);
        this.debris.crumbs(x, y + 6, 0, 0, 4, Math.round(2 * k), 'rubble', [3, 7]);
        const hard = clamp(((e.strength ?? 8) - 6) / 18, 0, 1) * this.ours(e.id);
        this.shake(0.08 + 0.26 * hard, BLOWS_SHAKE);
        this.knock(-(e.nx ?? 0), e.ny ?? -1, GIVE.floor * hard);
        break;
      }
      case 'crack':
        if (e.kind === 'loo') {
          this.cabin.knock(e.vx, e.amount);
          p.dust(x, y, 3, 2, 12, { alpha: 0.3 });
          this.shake(0.05);
          break;
        }
        p.dust(x, y, 6, 1.8, 14, { color: e.kind === 'plank' ? c.wood : c.concrete, z: 60 });
        this.debris.crumbs(x, y, e.kind === 'wall' ? 45 : 50, (e.vx ?? 0) * 0.5, 4, 3, e.kind === 'plank' ? 'wood' : 'rubble', [3, 8]);
        this.shake(0.05);
        break;
      case 'break':
        this.broke(e, game);
        break;
      case 'crashthrough': {
        this.shake(0.55);
        this.zoom(x, y, 0.14, 46);
        this.wave(x, y, 0.02);
        this.aberration = Math.max(this.aberration, 0.012);
        p.sparks(x, y + 30, 18, 12, { dir: Math.atan2(-(e.vy ?? 0), e.vx ?? 0), spread: 0.8 });
        break;
      }
      case 'cablesnap':
        p.sparks(0, -SITE.load.top + 74, 30, 9, { life: 34 });
        p.sparks(x - 56, -SITE.load.top, 14, 7);
        p.sparks(x + 56, -SITE.load.top, 14, 7);
        this.shake(0.2);
        break;
      case 'fuse':
        p.sparks(x, y + 26, 12, 5, { dir: Math.PI / 2, spread: 0.9 });
        break;
      case 'boom':
        p.explosion(x, y, game.stage.solids.find((s) => (s.kind === 'deck' || s.kind === 'base') && x > s.left && x < s.right && Math.abs(s.top + y - 22) < 30));
        this.debris.explode(x, y, e.radius * 1.2, 15);
        this.debris.breakBarrel(x, y);
        this.shake(0.85);
        this.wave(x, y, 0.032);
        this.zoom(x, y, 0.1, 50);
        this.glare(0.06);
        this.aberration = 0.016;
        break;
      case 'loadland':
        this.shake(0.9);
        this.wave(x, y, 0.028);
        this.zoom(x, y, 0.12, 60);
        p.dust(x, y, 18, 8, 24, { up: 0.3, alpha: 0.45, life: 34 });
        p.crumble(x, y + 14, 200, 30, c.concrete, 6);
        p.sparks(x, y + 10, 24, 10);
        this.debris.explode(x, y, 150, 8);
        this.debris.crumbs(x, y + 24, 0, 0, 8, 18);
        break;
      case 'ballhit': {
        const force = Math.min(1, e.strength / 11);
        const dir = Math.atan2(-e.vy, e.vx);
        this.crane.kick(e.strength);
        this.shake(0.25 + 0.45 * force);
        p.sparks(x, y, Math.round(10 + 16 * force), 11, { dir, spread: 0.7 });
        p.dust(x, y, 8, 4, 20, { alpha: 0.6 });
        if (e.what === 'deck' || e.what === 'wall') {
          this.wave(x, y, 0.022 * force);
          this.zoom(x, y, 0.08, 36);
        }
        if (e.what === 'fighter') {
          p.flash(x, y, 84, c.fire, 5);
          p.star(x, y, 74, 8);
          this.wave(x, y, 0.016);
          this.zoom(x, y, 0.09, 30);
        }
        break;
      }
      case 'ballcall': // somebody hit the crane's controls
        this.pendant.kick(e.vx, true);
        p.flash(x, y, 70, c.white, 6);
        p.sparks(x, y, 12, 8, { dir: e.vx < 0 ? Math.PI : 0, spread: 0.9 });
        this.shake(0.12);
        break;
      case 'bonk': // ...while they weren't listening
        this.pendant.kick(e.vx);
        p.sparks(x, y, 4, 5, { dir: e.vx < 0 ? Math.PI : 0, spread: 0.9 });
        break;
      case 'looland':
        this.cabin.land();
        p.dust(x, y, 14, 4.5, 20, { alpha: 0.5, z: 30 });
        this.shake(0.22);
        this.debris.explode(x, y, 90, 4);
        break;
      case 'ballwhoosh':
        // Low over the floor, it drags the dust up after it.
        if (-y > -90) for (let i = -2; i <= 2; i++) p.dust(x + i * 30, 4, 3, Math.abs(e.vx) * 0.4, 16, { alpha: 0.4 });
        break;
      case 'lift':
        p.dust(x, y, 5, 1.8, 13, { alpha: 0.45 });
        break;
      case 'catch':
        p.flash(x, y + 20, 46, c.white, 5);
        p.dust(x, y, 6, 3, 16, { alpha: 0.4 });
        this.shake(0.1);
        break;
      case 'hurl': {
        const by = game.fighters.find((f) => f.id === e.id);
        if (by) p.dust(by.x, -by.y, 6, 2.6, 15, { alpha: 0.4 });
        this.shake(0.06);
        break;
      }
      case 'propbat':
        p.flash(x, y, 40, c.white, 4);
        p.sparks(x, y, 8, 8, { dir: Math.atan2(-e.vy, e.vx), spread: 0.6 });
        this.debris.crumbs(x, y, 0, (e.vx ?? 0) * 0.4, 4, 3, 'rubble', [3, 7]);
        this.shake(0.1);
        break;
      case 'propshove': // somebody flew into it
        p.dust(x, y, 5, 2.4, 14, { alpha: 0.45 });
        this.debris.crumbs(x, y, 0, 0, 3, 2, 'rubble', [3, 6]);
        this.shake(0.06);
        break;
      case 'propland': {
        const k = clamp(e.strength / 13, 0.15, 1.2);
        const steel = e.kind === 'beam';
        p.dust(x, y, Math.round(3 + 6 * k), 1.6 + 2.6 * k, 10 + 9 * k, { alpha: 0.5 });
        if (k > 0.5) this.debris.crumbs(x, y + 6, 0, 0, 4, Math.round(3 * k), 'rubble', [3, 7]);
        if (steel && k > 0.4) p.sparks(x, y + 4, 8, 7, { dir: Math.PI / 2, spread: 1.2 });
        this.debris.explode(x, y, 60 * k, 5 * k);
        this.shake(0.16 * k);
        break;
      }
      case 'crumble':
        this.crumbled(e);
        break;
      case 'barrelland':
        p.dust(x, y, 6, 2.4, 14);
        break;
      case 'cranewarn': // the mast head is struck by lightning
        this.storm.strike(-860, 822);
        p.flash(-860, 818, 420, c.blue, 9);
        p.lampAt(-840, 800, 2600, { color: c.blue, z: 120, keep: 0.86 });
        p.sparks(-860, 815, 50, 12, { life: 50 });
        p.sparks(540, 678, 24, 7, { life: 40 });
        this.shake(0.3);
        break;
      case 'cranefall': // the tie bar parts
        p.sparks(540, 678, 60, 13, { life: 50, size: 4 });
        p.sparks(-860, 815, 40, 10, { life: 40 });
        p.flash(540, 678, 150, c.white, 6);
        this.shake(0.4);
        this.pendant.fall(this.debris);
        break;
      case 'jibhit':
        p.sparks(x, y, 22, 11);
        p.dust(x, y, 7, 3.5, 18, { alpha: 0.45 });
        this.shake(0.4);
        this.wave(x, y, 0.014);
        break;
      case 'cranecrash': {
        this.shake(1);
        this.wave(x, y, 0.034);
        this.zoom(x, y, 0.1, 60);
        this.glare(0.05);
        this.aberration = 0.014;
        for (let r = 500; r <= JIB.length; r += 150) {
          const at = jibPoint(e.angle, r);
          if (-at.y > -SITE.base.top - 40) {
            p.dust(at.x, -at.y - 8, 6, 3 + (3 * r) / JIB.length, 22, { alpha: 0.4, up: 0.3 });
            p.sparks(at.x, -at.y, 8, 9);
          }
        }
        this.debris.explode(x, y + 30, 220, 9);
        this.dip = 1;
        this.crane.crash(e.angle, e.strength, this.debris);
        break;
      }
      case 'ballland': {
        const force = Math.min(1, e.strength / 14);
        p.dust(x, y, Math.round(8 + 10 * force), 3 + 3 * force, 22, { alpha: 0.45 });
        this.shake(0.2 + 0.5 * force);
        this.debris.explode(x, y, 120, 4 + 4 * force);
        break;
      }
      case 'ko':
        this.knockout(e, game);
        break;
      default:
        this.gear.handle(e, this, game);
    }
  }

  broke(e, game) {
    const p = this.particles;
    const c = p.colours;
    const r = e.rect;
    const x = (r.left + r.right) / 2;
    const y = -(r.top + r.bottom) / 2;
    if (e.kind === 'wall') {
      const name = e.side < 0 ? 'wallL' : 'wallR';
      this.debris.breakWall(e, this.pieces.bricks[name][e.j], (b) => this.pieces.brickColor(b));
      if (e.j === SITE.wall.courses - 1) {
        this.debris.spawn({ pool: 'metal', size: [45, 6, 145], at: [x, -r.top - 3, -20], vel: this.debris.fling(e, x, -r.top, -20, 6), spin: [3, 1, (Math.random() - 0.5) * 10] });
      }
      p.crumble(x, y, 60, 80, c.brick, 9);
      p.crumble(x, y, 70, 60, c.concrete, 5);
      this.debris.crumbs(x, y, 0, (e.vx ?? 0) * 0.8, 6, 12, 'rubble', [4, 10]);
      this.shake(e.cause === 'collapse' ? 0.16 : 0.4);
      if (e.cause === 'smash') this.zoom(x, y, 0.12, 40);
    } else if (e.kind === 'deck') {
      this.debris.breakSlab(e, this.pieces.chunks[e.i], this.pieces.chunkMesh);
      p.quench(r.left, r.right);
      p.crumble(x, y, 130, 40, c.concrete, 9);
      this.debris.crumbs(x, y, 0, 0, 3, 22, 'rubble', [5, 13]);
      p.sparks(x - 60, y, 6, 6);
      p.sparks(x + 60, y, 6, 6);
      this.shake(0.45);
      this.zoom(x, y - 60, 0.07, 36);
    } else if (e.kind === 'loo') {
      const wet = this.cabin.burst(e, game, this.debris, p);
      for (const f of game.fighters) if (wet[f.id]) this.fighters.of(f, game).soak(wet[f.id]);
      p.dust(x, -r.bottom, 10, 4, 20, { alpha: 0.4 });
      this.wave(x, y, 0.016);
      this.shake(0.34);
      if (e.cause === 'smash') this.zoom(x, y, 0.13, 44);
    } else if (e.kind === 'plank') {
      this.debris.breakPlank(e, this.pieces.planks[e.i].boards);
      p.dust(x, y, 10, 3, 18, { color: c.wood });
      this.debris.crumbs(x, y, 0, (e.vx ?? 0) * 0.8, 6, 10, 'wood', [3, 8]);
      this.shake(0.22);
    }
  }

  /** A lump somebody threw has had enough: it comes apart where it hit. */
  crumbled(e) {
    const p = this.particles;
    const { x } = e;
    const y = -e.y;
    const { w, h } = PROPS[e.kind];
    const bricks = e.kind === 'brick';
    const china = e.kind === 'bowl';
    const color = new this.THREE.Color();
    if (e.kind === 'beam') {
      this.debris.spawn({ pool: 'metal', size: [w * 0.55, h * 0.7, 14], at: [x, y, 0], vel: [e.vx * 0.3, 5, 3], spin: [2, 3, 9] });
      p.sparks(x, y, 18, 9);
    }
    for (let i = 0; i < (e.kind === 'beam' ? 0 : 9); i++) {
      const tone = 0.5 + Math.random() * 0.3;
      const s = 0.6 + Math.random() * 0.6;
      this.debris.spawn({
        pool: bricks ? 'brick' : 'rubble',
        size: bricks ? [20 * s, 10 * s, 14 * s] : [17 * s, 14 * s, 16 * s],
        color: bricks ? color.setRGB(tone, tone * 0.95, tone * 0.93) : china ? color.setRGB(1.5, 1.5, 1.46) : null,
        at: [x + (Math.random() - 0.5) * w * 0.8, y + (Math.random() - 0.5) * h, (Math.random() - 0.5) * 26],
        vel: [e.vx * (0.1 + Math.random() * 0.5) + (Math.random() - 0.5) * 6, 2 + Math.random() * 6, (Math.random() - 0.4) * 8],
        spin: [(Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14],
      });
    }
    this.debris.crumbs(x, y, 0, e.vx * 0.4, 5, 7, 'rubble', [3, 8]);
    p.crumble(x, y, w, h, bricks ? p.colours.brick : p.colours.concrete, 5);
    this.shake(0.16);
  }

  /** A burst in the loser's colour where they left the screen, pointing back in. */
  knockout(e, game) {
    const f = game.fighters.find((o) => o.id === e.id);
    const color = new this.THREE.Color(SLOT_COLORS[(f?.slot ?? 0) % 4]).multiplyScalar(3);
    const { x, y, dir, size, z } = burstOf(e, this.shot ?? { x: 0, y: -60, w: 1000 }, this.camera.aspect);
    this.koAt = { x, y: -y, age: 0 };
    this.particles.plume(x, y, color, dir, size, z);
    this.shake(0.9);
    this.glare(0.1);
  }

  /** While the crane strains, dust shakes off the length of it and bolts spark at the mast head. */
  creak(jib) {
    if (jib.mode !== 'warn') return;
    if (jib.t % 22 === 0) this.particles.sparks(-850, 670 + Math.random() * 130, 14, 8, { life: 34 });
    if (jib.t % 9) return;
    const at = jibPoint(0.004, 300 + Math.random() * (JIB.length - 300));
    this.particles.dust(at.x, -at.y - 14, 3, 1, 9, { alpha: 0.4, up: -0.4, z: -20 });
    this.shake(0.04 + (0.1 * jib.t) / JIB.warn);
  }

  /**
   * Heavy lumps hitting the floor: a small puff where they land (no more than one to a patch of
   * floor for a while, or a whole slab coming down would fog the fight), one shake and one thump.
   */
  land(thuds) {
    this.thud = 0;
    this.puffs = this.puffs.filter((p) => this.clock - p.at < 24);
    if (!thuds.length) return;
    thuds.sort((a, b) => b.weight - a.weight);
    for (const t of thuds) {
      if (this.puffs.length >= 6 || this.puffs.some((p) => Math.abs(p.x - t.x) < 90 && Math.abs(p.y - t.y) < 90)) continue;
      this.puffs.push({ x: t.x, y: t.y, at: this.clock });
      this.particles.dust(t.x, t.y - 4, Math.round(1 + 3 * t.weight), 1.2 + 2 * t.weight, 8 + 12 * t.weight, { alpha: 0.18 + 0.22 * t.weight, up: 0.3, z: 40, life: 24 });
    }
    this.thud = Math.min(1, thuds.reduce((sum, t) => sum + t.weight * t.weight, 0));
    this.shake(0.12 * this.thud);
  }

  /** What is on the move here that the fighters should watch out for (alive.js). */
  alarms(st) {
    return siteAlarms(st);
  }

  // ---- One simulation step --------------------------------------------------------------------

  /** One step's worth of show. `events`: the step's, or (online) the ones not shown before. */
  step(game, events = game.events) {
    this.clock++;
    // Gone pieces stop holding rubble up before the rubble is made.
    this.debris.syncSite(game.site);
    if (this.cast) {
      this.cast.age++;
      const f = game.fighters.find((o) => o.id === this.cast.id);
      this.cast.x += ((f ? f.x : 0) - this.cast.x) * 0.06;
    }
    this.fighters.step(game, events, [...this.alarms(game.site), ...this.gear.alarms(game)], this.cast);
    this.dirty(game);
    this.scuffs(game);
    this.flights(game);
    for (const f of game.fighters) if (!f.out) this.swings.step(f, this.fighters.of(f, game), this.particles.shed);
    this.hang.step(game, events);
    this.lumps.step(game, this.particles);
    this.supers.step(game, this);
    for (const e of events) {
      this.handle(e, game);
      this.supers.handle(e, this, game);
    }
    this.gear.step(game, this.particles);

    this.debris.setFighters(game.fighters.map((f) => ({ id: f.id, x: f.x, y: f.out ? 2000 : -f.y, vx: f.vx, vy: -f.vy, halfW: f.p.ecbWidth / 2, height: f.p.ecbHeight })));
    this.stepStage(game);
    this.storm?.step(game);
    this.debris.step();
    this.land(this.debris.thuds);
    for (const c of this.debris.crumbled.slice(0, 5)) this.particles.dust(c.x, c.y, c.big ? 3 : 1, 1, c.big ? 15 : 8, { alpha: 0.22, up: 0.4, z: c.z, life: 30 });
    this.particles.step();

    this.stepLights(game);
    this.findFinisher(game, events);
    this.honour(game);
    this.stepCamera(game);
    this.give.step();
    this.trauma = Math.max(0, this.trauma - 0.022);
    this.flashAmount *= 0.8;
    this.aberration *= 0.9;
    if (this.dip) this.dip = Math.random() < 0.25 ? 0 : Math.max(0, this.dip - 0.03);
    for (const w of this.waves) w.age++;
    this.waves = this.waves.filter((w) => w.age < w.life);
    const overtime = game.squeeze && game.clock >= game.squeeze.start;
    const dim = this.finisher ? 0.34 : Math.max(this.supers.hush, overtime ? 0.16 + 0.05 * Math.sin(this.clock * 0.08) : 0);
    this.darken += (dim - this.darken) * (this.finisher ? 0.2 : 0.05);
  }

  /** Whoever has won, once the last knockout has had its moment. */
  champion(game) {
    return game.phase === 'over' && game.frame - game.overFrame > 30 ? game.fighters.find((o) => o.id === game.winner && !o.out) : null;
  }

  /** The winner's moment: lamps on them, one of their own colour behind, and golden sparks falling at their back. */
  honour(game) {
    const f = this.champion(game);
    if (!f) {
      this.glory = 0;
      return;
    }
    const { particles: p, lampFor } = this;
    const t = ++this.glory;
    const up = Math.min(1, t / 40);
    const y = -f.y;
    lampFor.own.set(SLOT_COLORS[f.slot % 4]);
    p.lampAt(f.x - 110, y + 150, 210 * up, { color: lampFor.key, z: 170, keep: 0.9, of: lampFor.key });
    p.lampAt(f.x + 90, y + 120, 260 * up, { color: lampFor.own, z: -110, keep: 0.9, of: lampFor.own });
    p.curtain(f.x, y, clamp((620 - t) / 240, 0.22, 1) * up);
  }

  stepCamera(game) {
    const aspect = this.camera.aspect;
    const view = view3d(game.stage, aspect);
    const flying = this.finisher && game.fighters.find((o) => o.id === this.finisher.id);
    this.past = flying ? 1 : this.past * FLY.back;
    view.left -= FLY.past * this.past;
    view.right += FLY.past * this.past;
    view.top -= FLY.past * this.past;
    // After the last knockout, keep its burst in the picture for a moment.
    const burst = this.koAt && game.phase === 'over' && ++this.koAt.age < 40;
    let target = this.framing.step(game, view, aspect, this.mine, burst ? [{ x: this.koAt.x, y: this.koAt.y, pull: 1 }] : []);
    // The winning blow: close on whoever is flying.
    if (flying) {
      const lead = flying.hitpause > 0 ? 0 : FLY.lead;
      target = clampShot({ x: flying.x + flying.vx * lead, y: flying.y - 50 + flying.vy * lead, w: CAMERA3D.punchWidth + 40 }, view, aspect);
    }
    // And then the winner, close, sitting high enough to clear the results under them.
    const winner = this.champion(game);
    if (winner) {
      const h = layoutOf(winner).height;
      target = clampShot({ x: winner.x, y: winner.y - 0.18 * h, w: (1.4 * h + 100) * aspect }, view, aspect);
    }
    const last = this.prevShot ?? this.shot;
    this.prevShot = this.shot ?? target;
    if (!this.shot) this.shot = target;
    else if (flying || winner) this.shot = stepShot(this.shot, target, view, aspect, flying ? FLY.snap : 0.1);
    else this.shot = glide(this.shot, last, target, view, aspect);
    this.closeUp.step(this.shot);
  }

  placeCamera(game, alpha, t) {
    const aspect = this.camera.aspect;
    let shot = mixShot(this.prevShot ?? this.shot, this.shot, alpha);
    let yaw = clamp(-shot.x / 640, -1, 1) * 0.1;
    let pitch = 0;
    const [aside, down, closer] = this.closeUp.at(alpha);
    shot = { x: shot.x + aside, y: shot.y + down, w: shot.w * (1 - closer) };
    // The opening move: down off the city and in to the two of them.
    if (!this.attract && !this.steadied && game.phase === 'countdown') {
      const k = 1 - ease(clamp((game.frame + alpha) / (game.countdownFrames - 20), 0, 1));
      const { up, wide, turn, tilt } = this.opening;
      shot = { x: shot.x, y: shot.y - up * k, w: shot.w * (1 + wide * k) };
      yaw += turn * k;
      pitch = tilt * k;
    }
    if (this.glory && !this.steadied) {
      // Slowly from side to side round the winner, from a little lower.
      const g = this.glory - 1 + alpha;
      const k = ease(clamp(g / 80, 0, 1));
      yaw += (Math.sin(g * 0.008) * 0.36 - yaw) * k;
      pitch -= 0.07 * k;
    }
    if (this.cast) {
      // Low, close, and leaning toward whoever is picked; the title has the top left.
      const all = game.fighters.map((f) => f.x);
      const mid = (Math.min(...all) + Math.max(...all)) / 2;
      const w = Math.max(CAST_SHOT.width, CAST_SHOT.tall * aspect);
      shot = { x: mid + (this.cast.x - mid) * 0.12 - w * CAST_SHOT.left, y: CAST_SHOT.y, w };
      yaw = Math.sin(t * 0.004) * 0.1 - (this.cast.x - mid) * 0.0005;
      pitch = -0.07;
    } else if (this.attract) {
      yaw = Math.sin(t * 0.0042) * 0.34;
      shot = { x: shot.x * 0.4, y: shot.y * 0.5 - 70, w: Math.max(shot.w, 940) };
      pitch = 0.04;
    }
    // Something of the page covers this much of the left: keep the fight clear of it.
    const covered = this.inset / this.size.w;
    if (covered > 0) shot = { x: shot.x - shot.w * covered * 0.55, y: shot.y, w: shot.w * (1 + covered * 0.4) };
    const pose = cameraPose(shot, aspect);
    const [tx, ty, tz] = pose.target;
    const dx = pose.position[0] - tx;
    const dy = pose.position[1] - ty;
    const dz = pose.position[2] - tz;
    const dist = Math.hypot(dx, dz);
    const heading = Math.atan2(dx, dz) + yaw;
    const trauma = this.trauma * this.trauma;
    const jx = wobble(t, 1) * 44 * trauma;
    const jy = wobble(t, 2) * 44 * trauma;
    const [gx, gy] = this.give.at(alpha);
    this.camera.position.set(tx + Math.sin(heading) * dist + jx + gx, ty + dy + pitch * dist + jy + gy, tz + Math.cos(heading) * dist);
    this.camera.lookAt(tx + jx * 0.6 + gx, ty + jy * 0.6 + gy, tz);
    this.camera.rotateZ(wobble(t, 3) * 0.02 * trauma);
    this.leanCamera(game, alpha);
    this.camera.updateMatrixWorld();
    this.world.look?.(heading, Math.atan(Math.tan((CAMERA3D.fov * Math.PI) / 360) * aspect));
    // (Stepping back from it all puts no more fog on it.)
    const back = Math.max(0, dist - 1300);
    this.scene.fog.near = this.fog[0] + back;
    this.scene.fog.far = this.fog[1] + back;
    this.post.composite.uniforms.focus.value = Math.hypot(dist, dy);
  }

  /** Air hot enough to shimmer: { x, y, across, up (how far it reaches), go (which way it streams, wu a step), k (how strong) }. */
  hotAir() {
    return this.particles.hotAir();
  }

  /** Tell the picture (its uniforms `u`) where that is: the three hottest. */
  shimmer(u, hot) {
    hot.sort((a, b) => b.k - a.k);
    const at = (x, y) => this.v.set(x, y, 0).project(this.camera);
    for (let i = 0; i < 3; i++) {
      const h = hot[i];
      if (!h || this.steadied) {
        u.heatGo.value[i].z = 0;
        continue;
      }
      const [x, y] = at(h.x, h.y).toArray();
      const across = (at(h.x + h.across, h.y).x - x) / 2;
      u.heats.value[i].set((x + 1) / 2, (y + 1) / 2, across, (across * this.camera.aspect * h.up) / h.across);
      u.heatGo.value[i].set(h.go[0] / 110, h.go[1] / 110, h.k, h.up / 110);
    }
  }

  /** CSS px of a point of the fighting plane (sim coordinates), or `z` in front of it. */
  toScreen = (x, y, z = 0) => {
    this.v.set(x, -y, z).project(this.camera);
    return { x: ((this.v.x + 1) / 2) * this.size.w, y: ((1 - this.v.y) / 2) * this.size.h };
  };

  /** Draw the game `alpha` of the way between its last two steps. */
  draw(game, alpha) {
    if (!this.shot) this.stepCamera(game);
    const t = game.frame + alpha;
    this.pieces.sync(game.site, game.frame, alpha, this.hang);
    for (const f of game.fighters) {
      const view = this.fighters.of(f, game);
      // A hit's freeze lasts three times as long in the slow finish, too long to be flashing white.
      view.calm = !!this.finisher && this.finisher.age > 3;
      view.draw(f, game, alpha, t, this.hang);
      if (f.out) this.swings.drop(f.id);
      else this.swings.follow(f, view, alpha);
    }
    this.swings.draw();
    this.lumps.draw(game, alpha, this.mine, SLOT_COLORS);
    this.fighters.drawHands(game, this.lumps);
    this.gear.draw(game, alpha, t);
    this.supers.draw(game, this, alpha, t);
    this.debris.draw(alpha);
    this.particles.draw(alpha);
    this.drawStage(game, alpha, t);
    this.fighters.light(this.world.night);
    this.placeCamera(game, alpha, this.clock + alpha);
    this.drawWeather(game, alpha);

    const u = this.post.composite.uniforms;
    u.time.value = t;
    u.flash.value = this.flashAmount;
    u.aberration.value = this.aberration;
    u.darken.value = this.darken;
    for (let i = 0; i < 3; i++) {
      const w = this.waves[i];
      if (!w) {
        u.waves.value[i].set(0, 0, 0, 0);
        continue;
      }
      this.v.set(w.x, w.y, 0).project(this.camera);
      const k = (w.age + alpha) / w.life;
      u.waves.value[i].set((this.v.x + 1) / 2, (this.v.y + 1) / 2, k * 0.55, w.strength * (1 - k));
    }
    this.shimmer(u, STEPS[this.level].detail ? this.hotAir(game) : []);
    const { sunDir, shafts, lights, air } = this.world;
    this.particles.lit(this.camera, lights);
    this.post.render(this.scene, this.camera, { sunDir, shafts, particles: this.particles, air: { ...air, time: this.clock + alpha, lamps: [...this.particles.glows(), ...air.lamps] }, crisp: this.world.crisp, ripples: this.world.ripples });
  }
}
