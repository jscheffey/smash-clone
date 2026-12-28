// Shots in the air and what fighters leave standing on the stage, on the 3D test pages: Chud's ball, the
// Slugger's baseball, and Napoleon's and the Professor's things in the solids ?render=3d draws them
// with (empire3d.js, professor3d.js), plus the smoke, sparks and flashes that go with those. Everything is
// built once, with the page, and used again, so that nobody's first shot makes the picture hitch.
// Cosmetic only: reads the game.
import { PROJECTILES } from '../config.js';
import { buildGadget, ironBall, poseGadget } from '../empire3d.js';
import { inOtherColours } from '../figure.js';
import { buildShot, poseShot } from '../professor3d.js';
import { juiceWave, poseSiegeBall, poseWave, siegeBall, stepSiege } from '../superprops3d.js';
import { BLASTS } from '../supers.js';
import { overhead } from './passing.js';

const VIOLET = 0xb9a2ff;
const PALE = 0xe2d8ff;
const SPARK = 0x9fd8ff;

/** Everything there can be, to build ahead: gadgets, then shots. */
const GADGET_KINDS = ['hat', 'cannon', 'siege', 'hole', 'bubble'];
const SHOT_KINDS = ['cannonball', 'well', 'mass', 'flash', 'note', 'baseball', 'siegeball', 'wave', 'ball'];
const FRIGHTENING = { cannonball: 1, mass: 2, siegeball: 1.4 }; // shots worth ducking, × their size

/** See-through things must leave the picture's alpha alone: it marks the wet floor (post.js). */
export function keepAlpha(THREE, object) {
  object.traverse((o) => {
    for (const m of [o.material ?? []].flat()) {
      if (!m.transparent || m.blending === THREE.CustomBlending) continue;
      m.blendSrc = THREE.SrcAlphaFactor;
      m.blendDst = m.blending === THREE.AdditiveBlending ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor;
      m.blendSrcAlpha = THREE.ZeroFactor;
      m.blendDstAlpha = THREE.OneFactor;
      m.blending = THREE.CustomBlending;
    }
  });
}

export class Gear {
  constructor(THREE, scene) {
    this.THREE = THREE;
    this.scene = scene;
    this.ballGeo = new THREE.SphereGeometry(1, 20, 14);
    this.ballMat = new THREE.MeshStandardMaterial({ color: 0xd8362a, roughness: 0.3, metalness: 0.1, emissive: 0x340805 });
    this.baseballMat = new THREE.MeshStandardMaterial({ color: 0xf4efe2, roughness: 0.55, emissive: 0x2a2620 });
    this.shown = new Map(); // id of a shot or gadget → its mesh
    this.spare = {}; // kind → meshes nobody is using
    this.colours = Object.fromEntries(Object.entries({ violet: VIOLET, pale: PALE, spark: SPARK }).map(([k, c]) => [k, new THREE.Color(c).multiplyScalar(1.4)]));
    for (const kind of [...GADGET_KINDS, ...SHOT_KINDS]) this.put(this.take(kind));
    // In the very first picture, too small to see: the graphics card gets them all ready then.
    this.warm = Object.values(this.spare).flat();
    for (const m of this.warm) {
      m.visible = true;
      m.scale.setScalar(1e-4);
    }
  }

  build(kind) {
    const { THREE } = this;
    if (GADGET_KINDS.includes(kind)) return buildGadget(THREE, kind);
    if (kind === 'cannonball') return ironBall(THREE, PROJECTILES.cannonball.w / 2);
    if (kind === 'siegeball') return siegeBall(THREE);
    if (kind === 'wave') return juiceWave(THREE);
    const his = buildShot(THREE, kind);
    if (his) return his;
    const g = new THREE.Group();
    const ball = new THREE.Mesh(this.ballGeo, kind === 'baseball' ? this.baseballMat : this.ballMat);
    ball.castShadow = true;
    g.add(ball);
    g.userData.ball = ball;
    return g;
  }

  /** One to use: a spare, or a new one. */
  take(kind) {
    const list = (this.spare[kind] ??= []);
    let m = list.pop();
    if (!m) {
      m = this.build(kind);
      m.userData.pool = kind;
      keepAlpha(this.THREE, m);
      this.scene.add(m);
    }
    m.visible = true;
    m.rotation.set(0, 0, 0);
    m.scale.setScalar(1);
    return m;
  }

  put(m) {
    m.visible = false;
    this.spare[m.userData.pool].push(m);
  }

  reset() {
    for (const m of this.shown.values()) this.put(m);
    this.shown.clear();
  }

  draw(game, alpha, t) {
    if (this.warm && !this.warm.fresh) this.warm.fresh = true;
    else if (this.warm) {
      for (const m of this.warm) if (this.spare[m.userData.pool].includes(m)) m.visible = false;
      this.warm = null;
    }
    const seen = new Set();
    const at = (o, kind) => {
      seen.add(o.id);
      let m = this.shown.get(o.id);
      if (!m) this.shown.set(o.id, (m = this.take(kind)));
      m.position.set(o.prevX + (o.x - o.prevX) * alpha, -(o.prevY + (o.y - o.prevY) * alpha), 0);
      return m;
    };
    for (const pr of game.projectiles) {
      if (pr.dead || BLASTS.includes(pr.kind)) continue; // (supershow.js has the fire)
      const m = at(pr, SHOT_KINDS.includes(pr.kind) ? pr.kind : 'ball');
      if (m.userData.ball) m.userData.ball.scale.setScalar(pr.w / 2);
      if (m.userData.look) poseShot(m, pr, t);
      else if (pr.kind === 'siegeball') poseSiegeBall(m, pr, t);
      else if (pr.kind === 'wave') poseWave(m, pr, t, inOtherColours(game.fighters.find((f) => f.id === pr.owner), game.fighters));
      else m.rotation.z = -(pr.x - (m.userData.from ??= pr.x)) * 0.02;
    }
    for (const g of game.gadgets ?? []) {
      const m = at(g, g.kind);
      poseGadget(m, g, t);
      if (g.kind === 'siege' && !g.groundId) m.position.z = overhead(-m.position.y - g.h / 2);
    }
    for (const [id, m] of this.shown) {
      if (seen.has(id)) continue;
      this.shown.delete(id);
      this.put(m);
    }
  }

  /** Once per step: a burning fuse, and smoke trailing a cannonball. */
  step(game, p) {
    for (const g of game.gadgets ?? []) {
      if (g.kind === 'cannon' && !g.fired && g.age % 4 === 0) p.sparks(g.x - g.facing * 20, -g.y + 17, 1, 3, { dir: Math.PI / 2, spread: 1, size: 2, life: 12 });
      if (g.kind === 'siege' && this.shown.has(g.id)) stepSiege(this.shown.get(g.id), g);
    }
    for (const pr of game.projectiles) {
      if (pr.dead) continue;
      if (pr.kind === 'cannonball' && pr.age % 2 === 0) p.emit(p.smoke, { x: pr.x, y: -pr.y, z: -4, vx: pr.vx * 0.08, vy: 0.3, from: 7, to: 24, life: 22, alpha: 0.34, color: p.colours.dust, drag: 0.94, rise: 2 });
    }
  }

  /** What of it is worth being afraid of (alive.js). */
  alarms(game) {
    return game.projectiles
      .filter((pr) => !pr.dead && FRIGHTENING[pr.kind])
      .map((pr) => ({ id: pr.id, x: pr.x, y: pr.y, vx: pr.vx, vy: pr.vy, r: (pr.w / 2) * FRIGHTENING[pr.kind], by: pr.owner }));
  }

  /** What an event of theirs does to the picture. `view`: the DemolitionView. */
  handle(e, view, game) {
    const p = view.particles;
    const { violet, pale, spark } = this.colours;
    const x = e.x ?? 0;
    const y = -(e.y ?? 0);
    switch (e.type) {
      case 'deploy':
        if (e.kind === 'siege') break; // (nowhere near the floor yet)
        if (e.kind === 'cannon') p.dust(x, y - 14, 8, 2.4, 15, { alpha: 0.45 });
        else {
          p.ring(x, y, 20, 120, 20, VIOLET, 0.5);
          view.wave(x, y, 0.012);
        }
        break;
      case 'cannonfire':
        if (e.siege) break; // (supershow.js)
        p.flash(x, y, 90, p.colours.fire, 6);
        p.sparks(x, y, 16, 11, { dir: e.facing > 0 ? 0 : Math.PI, spread: 0.5 });
        for (let i = 0; i < 9; i++) {
          const k = Math.random();
          p.emit(p.smoke, { x: x + e.facing * 10 * k, y, z: (Math.random() - 0.5) * 24, vx: e.facing * (2 + 8 * k), vy: Math.random() * 1.6 - 0.4, from: 10, to: 34 + 30 * k, life: 24 + 22 * k, alpha: 0.5, color: p.colours.dust, drag: 0.9, rise: 3 });
        }
        view.shake(0.3);
        view.wave(x, y, 0.012);
        break;
      case 'gadgethit':
        p.flash(x, y, 44, p.colours.white, 5);
        p.sparks(x, y, 8, 7, { dir: e.dir > 0 ? 0.6 : Math.PI - 0.6, spread: 0.7 });
        view.shake(0.1);
        break;
      case 'countered':
        p.flash(x, y, 80, p.colours.white, 6);
        p.star(x, y, 80, 8);
        view.shake(0.2);
        break;
      case 'bucked':
        p.dust(x, y, 10, 4, 20, { alpha: 0.5 });
        view.shake(0.15);
        break;
      case 'hair':
      case 'hairfull': {
        const full = e.type === 'hairfull';
        const f = game.fighters.find((o) => o.id === e.id);
        if (!f) break;
        const top = -f.y + f.p.ecbHeight;
        p.sparks(f.x, top, full ? 22 : 7, full ? 8 : 5, { color: spark, size: 2.6, life: 16 });
        if (full) p.ring(f.x, top, 10, 74, 16, SPARK, 0.7);
        break;
      }
      case 'holes':
        for (const [hx, hy] of [[x, y], [e.toX, -e.toY]]) {
          p.ring(hx, hy, 70, 24, 14, VIOLET, 0.6);
          p.flash(hx, hy, 70, violet, 6);
        }
        break;
      case 'warp':
      case 'shortcut':
        for (const [hx, hy] of [[x, y], [e.toX, -e.toY]]) {
          p.flash(hx, hy, 52, pale, 5);
          p.sparks(hx, hy, 8, 6, { color: violet, size: 2.4, life: 14 });
        }
        break;
      case 'collapse': {
        p.flash(x, y, 330, p.colours.white, 9);
        p.ring(x, y, 60, 300, 24, 0xffffff, 0.8);
        p.sparks(x, y, 34, 15, { color: pale, life: 28 });
        p.dust(x, y, 16, 8, 26, { alpha: 0.4 });
        view.debris.explode(x, y, 220, 12);
        view.shake(0.7);
        view.wave(x, y, 0.034);
        view.zoom(x, y, 0.1, 44);
        view.aberration = Math.max(view.aberration, 0.014);
        break;
      }
      default:
    }
  }
}
