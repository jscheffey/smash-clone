// The Demolition Site's renderer: puts the scenery, the breakable pieces, the rubble, the fighters
// and the effects together, moves the camera, and reacts to the simulation's events. It only reads
// the game; `step` once per simulation step, `draw` once per screen frame.
import { CAMERA3D, cameraPose, mixShot, shot3d, stepShot, view3d } from '../camera3d.js';
import { HAZARDS } from '../config.js';
import { Fx3D } from '../fx3d.js';
import { heightOf } from '../render.js';
import { Debris } from './debris.js';
import { Fighters, SLOT_COLORS } from './fighters.js';
import { box, mesh } from './geo.js';
import { Particles } from './particles.js';
import { Pieces } from './pieces.js';
import { Post } from './post.js';
import { SITE } from './site.js';
import { createMaterials } from './textures.js';
import { buildWorld } from './world.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = (k) => k * k * (3 - 2 * k);

export const QUALITY = {
  high: { samples: 4, levels: 5, dof: 0.9, pixels: 2.8e6, ratio: 1.75, shadow: 2048 },
  medium: { samples: 2, levels: 4, dof: 0.9, pixels: 1.6e6, ratio: 1.25, shadow: 2048 },
  low: { samples: 0, levels: 3, dof: 0, pixels: 0.8e6, ratio: 1, shadow: 1024 },
};

export class DemolitionView {
  constructor(THREE, RAPIER, canvas, models) {
    this.THREE = THREE;
    this.canvas = canvas;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CAMERA3D.fov, 16 / 9, 20, 14000);
    this.mats = createMaterials(THREE);
    const world = buildWorld(THREE, renderer, this.scene, this.mats);
    this.sun = world.sun;
    this.pieces = new Pieces(THREE, this.mats, this.scene);
    this.debris = new Debris(THREE, RAPIER, this.mats, this.scene);
    this.fighters = new Fighters(THREE, models, this.scene);
    this.particles = new Particles(THREE, this.scene, this.mats);
    this.fx = new Fx3D(THREE, this.scene);
    this.post = new Post(THREE, renderer);
    this.buildBall();
    this.projectiles = new Map();
    this.ballGeo = new THREE.SphereGeometry(1, 20, 14);
    this.ballMat = new THREE.MeshStandardMaterial({ color: 0xd8362a, roughness: 0.3, metalness: 0.1, emissive: 0x340805 });
    this.v = new THREE.Vector3();
    this.quality = 'high';
    this.size = { w: 1, h: 1, dpr: 1 };
    this.attract = false;
    this.resetCamera();
  }

  setQuality(name) {
    const q = QUALITY[name];
    this.quality = name;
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
    const q = QUALITY[this.quality];
    const ratio = Math.min(dpr, q.ratio, Math.sqrt(q.pixels / Math.max(1, w * h)));
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    const buffer = this.renderer.getDrawingBufferSize(new this.THREE.Vector2());
    this.post.resize(buffer.x, buffer.y);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  resetCamera() {
    this.shot = null;
    this.prevShot = null;
    this.trauma = 0;
    this.punch = null;
    this.waves = [];
    this.flashAmount = 0;
    this.aberration = 0;
    this.darken = 0;
    this.clock = 0;
  }

  /** A new match (or the attract fight behind the menu). */
  reset(game) {
    this.resetCamera();
    this.debris.reset();
    this.particles.reset();
    this.fx.reset();
    this.fighters.reset();
    for (const m of this.projectiles.values()) this.scene.remove(m);
    this.projectiles.clear();
    this.pieces.wallShown = {};
    this.pieces.sync(game.site, 0);
    this.debris.syncSite(game.site);
    this.fighters.step(game, []);
  }

  // ---- The wrecking ball ----------------------------------------------------------------------

  buildBall() {
    const { THREE, mats } = this;
    const r = SITE.ballRadius;
    const ball = new THREE.Group();
    const iron = mats.steelGrey.clone();
    iron.color.set(0x50525c);
    ball.add(mesh(THREE, new THREE.SphereGeometry(r, 40, 28), iron));
    const band = mesh(THREE, new THREE.TorusGeometry(r - 0.5, 2.6, 8, 56), mats.black);
    ball.add(band);
    const around = mesh(THREE, new THREE.TorusGeometry(r - 0.5, 2.6, 8, 56), mats.black);
    around.rotation.y = Math.PI / 2;
    ball.add(around);
    ball.add(box(THREE, 16, 12, 16, mats.black, 0, r + 4, 0));
    this.ball = ball;
    this.scene.add(ball);
    this.links = new THREE.InstancedMesh(new THREE.TorusGeometry(7, 2.2, 8, 16), mats.black, 70);
    this.links.castShadow = true;
    this.links.frustumCulled = false;
    this.scene.add(this.links);
    this.beacon = mesh(THREE, new THREE.SphereGeometry(9, 12, 10), new THREE.MeshStandardMaterial({ color: 0x300804, emissive: 0xff2a10, emissiveIntensity: 0 }), 0, 650, 0, { cast: false });
    this.scene.add(this.beacon);
  }

  drawBall(game, alpha, t) {
    const state = game.hazards?.ball;
    if (!state) return;
    const wb = game.stage.wreckingBall;
    const x = state.x - state.vx * (1 - alpha);
    const y = -(state.y - state.vy * (1 - alpha));
    const warn = state.phase === 'warn' ? Math.min(1, state.phaseFrame / HAZARDS.ball.warnFrames) : 0;
    const shudder = warn * Math.sin(t * 2.2) * 2.5;
    const px = wb.pivotX;
    const py = -wb.pivotY;
    this.ball.position.set(x + shudder, y, 0);
    const lean = Math.atan2(x - px, py - y);
    this.ball.rotation.z = lean;
    const length = Math.hypot(x - px, y - py) - SITE.ballRadius - 4;
    const n = Math.min(this.links.count, Math.ceil(length / 10.5));
    const o = (this.linkObject ??= new this.THREE.Object3D());
    o.rotation.order = 'ZYX';
    for (let i = 0; i < this.links.count; i++) {
      const d = i * 10.5;
      o.position.set(px + Math.sin(lean) * d + shudder * (d / length), py - Math.cos(lean) * d, 0);
      o.rotation.set(0, i % 2 ? Math.PI / 2 : 0, lean);
      o.scale.set(i < n ? 0.8 : 0, i < n ? 1.15 : 0, i < n ? 0.8 : 0);
      o.updateMatrix();
      this.links.setMatrixAt(i, o.matrix);
    }
    this.links.instanceMatrix.needsUpdate = true;
    this.beacon.material.emissiveIntensity = state.phase === 'warn' ? (Math.floor(t / 8) % 2 ? 9 : 1) : state.phase === 'swing' ? 4 : 0;
  }

  // ---- Events ---------------------------------------------------------------------------------

  shake(amount) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  wave(x, y, strength) {
    this.waves.push({ x, y, age: 0, life: 34, strength });
    if (this.waves.length > 3) this.waves.shift();
  }

  /** Lean the camera in on (x, y) (scene) for a moment. */
  zoom(x, y, amount, life = 40) {
    if (this.punch && this.punch.amount > amount && this.punch.age < this.punch.life / 2) return;
    this.punch = { x, y, amount, life, age: 0 };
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
        p.impact(x, y, e.strength, dir);
        this.shake(clamp((e.strength - 5) / 40, 0.04, 0.5));
        if (e.strength >= 13) {
          this.aberration = Math.max(this.aberration, 0.008);
          this.wave(x, y, 0.012);
          this.zoom(x, y, 0.07, 26);
        }
        break;
      }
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
        break;
      }
      case 'bounce':
      case 'splat': {
        const k = clamp((e.strength ?? 8) / 12, 0.5, 1.8);
        p.dust(x, y, Math.round(8 + 6 * k), 3 + 2 * k, 18 + 8 * k, { up: 1, z: 16 });
        this.debris.crumbs(x, y + 6, 0, 0, 4, Math.round(2 * k), 'rubble', [3, 7]);
        this.shake(0.12 * k);
        break;
      }
      case 'crack':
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
        p.explosion(x, y);
        this.debris.explode(x, y, e.radius * 1.2, 15);
        this.debris.breakBarrel(x, y);
        this.shake(0.85);
        this.wave(x, y, 0.032);
        this.zoom(x, y, 0.1, 50);
        this.flashAmount = 0.06;
        this.aberration = 0.016;
        break;
      case 'loadland':
        this.shake(0.9);
        this.wave(x, y, 0.028);
        this.zoom(x, y, 0.12, 60);
        p.dust(x, y, 40, 8, 36, { up: 0.35, alpha: 0.75, life: 60 });
        p.crumble(x, y + 14, 200, 30, c.concrete, 16);
        p.sparks(x, y + 10, 24, 10);
        this.debris.explode(x, y, 150, 8);
        this.debris.crumbs(x, y + 24, 0, 0, 8, 18);
        break;
      case 'barrelland':
        p.dust(x, y, 6, 2.4, 14);
        break;
      case 'ko':
        this.knockout(e, game);
        break;
      default:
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
      p.crumble(x, y, 60, 80, c.brick, 14);
      p.crumble(x, y, 70, 60, c.concrete, 8);
      this.debris.crumbs(x, y, 0, (e.vx ?? 0) * 0.8, 6, 12, 'rubble', [4, 10]);
      this.shake(e.cause === 'collapse' ? 0.16 : 0.4);
      if (e.cause === 'smash') this.zoom(x, y, 0.12, 40);
    } else if (e.kind === 'deck') {
      this.debris.breakSlab(e, this.pieces.chunks[e.i], this.pieces.chunkMaterials);
      p.crumble(x, y, 130, 40, c.concrete, 22);
      this.debris.crumbs(x, y, 0, 0, 3, 22, 'rubble', [5, 13]);
      p.sparks(x - 60, y, 6, 6);
      p.sparks(x + 60, y, 6, 6);
      this.shake(0.45);
      this.zoom(x, y - 60, 0.07, 36);
    } else if (e.kind === 'plank') {
      this.debris.breakPlank(e, this.pieces.planks[e.i].boards);
      p.dust(x, y, 10, 3, 18, { color: c.wood });
      this.debris.crumbs(x, y, 0, (e.vx ?? 0) * 0.8, 6, 10, 'wood', [3, 8]);
      this.shake(0.22);
    }
  }

  /** A burst in the loser's colour where they left the screen, pointing back in. */
  knockout(e, game) {
    const f = game.fighters.find((o) => o.id === e.id);
    const color = new this.THREE.Color(SLOT_COLORS[(f?.slot ?? 0) % 4]).multiplyScalar(3);
    const x = clamp(e.x, -620, 620);
    const y = -clamp(e.y, -560, 320);
    const back = Math.atan2((e.vy ?? 0), -(e.vx ?? 0));
    this.particles.flash(x, y, 420, color, 16);
    this.particles.sparks(x, y, 90, 22, { color, dir: back, spread: 0.55, life: 48, size: 5 });
    this.particles.ring(x, y, 20, 300, 28, color.getHex(), 0.5);
    this.particles.lampAt(x, y, 900);
    this.shake(0.9);
    this.wave(x, y, 0.018);
    this.flashAmount = 0.1;
  }

  // ---- One simulation step --------------------------------------------------------------------

  step(game) {
    const events = game.events;
    this.clock++;
    // Gone pieces stop holding rubble up before the rubble is made.
    this.debris.syncSite(game.site);
    this.fighters.step(game, events);
    for (const e of events) this.handle(e, game);

    this.debris.setFighters(game.fighters.map((f) => ({ id: f.id, x: f.x, y: f.out ? 2000 : -f.y, halfW: f.p.ecbWidth / 2, height: f.p.ecbHeight })));
    const ball = game.hazards?.ball;
    if (ball) this.debris.setBall(ball.x, -ball.y, true);
    this.debris.step();
    this.particles.step();

    this.stepCamera(game);
    this.trauma = Math.max(0, this.trauma - 0.022);
    this.flashAmount *= 0.8;
    this.aberration *= 0.9;
    for (const w of this.waves) w.age++;
    this.waves = this.waves.filter((w) => w.age < w.life);
    const overtime = game.squeeze && game.clock >= game.squeeze.start;
    this.darken += ((overtime ? 0.16 + 0.05 * Math.sin(this.clock * 0.08) : 0) - this.darken) * 0.05;
  }

  stepCamera(game) {
    const aspect = this.camera.aspect;
    const view = view3d(game.stage, aspect);
    const live = game.fighters.filter((f) => !f.out);
    const target = shot3d(live.length ? live : game.fighters, view, aspect, heightOf);
    this.prevShot = this.shot ?? target;
    this.shot = this.shot ? stepShot(this.shot, target, view, aspect) : target;
    if (this.punch && ++this.punch.age >= this.punch.life) this.punch = null;
  }

  placeCamera(game, alpha, t) {
    const aspect = this.camera.aspect;
    let shot = mixShot(this.prevShot ?? this.shot, this.shot, alpha);
    let yaw = clamp(-shot.x / 640, -1, 1) * 0.1;
    let pitch = 0;
    if (this.punch) {
      // In quickly, out slowly.
      const age = this.punch.age + alpha;
      const k = age < 6 ? age / 6 : ease(clamp(1 - (age - 6) / (this.punch.life - 6), 0, 1));
      const pull = k * this.punch.amount;
      shot = {
        x: shot.x + (this.punch.x - shot.x) * pull * 1.6,
        y: shot.y + (-this.punch.y - shot.y) * pull * 1.6,
        w: shot.w * (1 - pull),
      };
    }
    // The opening move: down off the city and in to the two of them.
    if (!this.attract && game.phase === 'countdown') {
      const k = 1 - ease(clamp((game.frame + alpha) / (game.countdownFrames - 20), 0, 1));
      shot = { x: shot.x, y: shot.y - 90 * k, w: shot.w * (1 + 0.55 * k) };
      yaw += -0.62 * k;
      pitch = 0.2 * k;
    }
    if (this.attract) {
      yaw = Math.sin(t * 0.0042) * 0.34;
      shot = { x: shot.x * 0.4, y: shot.y * 0.5 - 70, w: Math.max(shot.w, 940) };
      pitch = 0.04;
    }
    const pose = cameraPose(shot, aspect);
    const [tx, ty, tz] = pose.target;
    const dx = pose.position[0] - tx;
    const dy = pose.position[1] - ty;
    const dz = pose.position[2] - tz;
    const dist = Math.hypot(dx, dz);
    const heading = Math.atan2(dx, dz) + yaw;
    const trauma = this.trauma * this.trauma;
    const jx = (Math.random() - 0.5) * 44 * trauma;
    const jy = (Math.random() - 0.5) * 44 * trauma;
    this.camera.position.set(tx + Math.sin(heading) * dist + jx, ty + dy + pitch * dist + jy, tz + Math.cos(heading) * dist);
    this.camera.lookAt(tx + jx * 0.6, ty + jy * 0.6, tz);
    this.camera.rotateZ((Math.random() - 0.5) * 0.02 * trauma);
    this.camera.updateMatrixWorld();
    this.post.composite.uniforms.focus.value = Math.hypot(dist, dy);
  }

  /** CSS px of a point of the fighting plane (sim coordinates). */
  toScreen = (x, y) => {
    this.v.set(x, -y, 0).project(this.camera);
    return { x: ((this.v.x + 1) / 2) * this.size.w, y: ((1 - this.v.y) / 2) * this.size.h };
  };

  drawProjectiles(game, alpha) {
    const seen = new Set();
    for (const pr of game.projectiles) {
      if (pr.dead) continue;
      seen.add(pr.id);
      let m = this.projectiles.get(pr.id);
      if (!m) {
        m = new this.THREE.Mesh(this.ballGeo, this.ballMat);
        m.scale.setScalar(pr.w / 2);
        m.castShadow = true;
        this.projectiles.set(pr.id, m);
        this.scene.add(m);
      }
      m.position.set(pr.prevX + (pr.x - pr.prevX) * alpha, -(pr.prevY + (pr.y - pr.prevY) * alpha), 0);
      m.rotation.z -= pr.vx * 0.02;
    }
    for (const [id, m] of this.projectiles) {
      if (seen.has(id)) continue;
      this.scene.remove(m);
      this.projectiles.delete(id);
    }
  }

  /** Draw the game `alpha` of the way between its last two steps. */
  draw(game, alpha) {
    if (!this.shot) this.stepCamera(game);
    const t = game.frame + alpha;
    this.pieces.sync(game.site, game.frame, alpha);
    for (const f of game.fighters) {
      const view = this.fighters.of(f, game);
      view.draw(f, game, alpha, t);
      if (f.out) this.fx.dropTrails(f.id);
      else this.fx.trail(f, view, t);
    }
    this.drawProjectiles(game, alpha);
    this.drawBall(game, alpha, t);
    this.debris.draw();
    this.particles.draw();
    this.placeCamera(game, alpha, this.clock + alpha);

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
    this.post.render(this.scene, this.camera);
  }
}
