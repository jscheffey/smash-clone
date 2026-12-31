// Dust, smoke, sparks, fire, impact flashes and the light they throw, for the breakable stages. Quads
// that face the camera, drawn in one call per kind and stepped with the simulation; the fire and smoke on
// them is film (films.js). Cosmetic only; no words, ever.
import { Bursts } from './bursts.js';
import { FILMS, lasts, showing } from './films.js';
import { fireMaterial } from './fire.js';
import { REACH, glowMaterial, smokeMaterial, smokeUniforms } from './smoke.js';
import { Scorches } from './scorch.js';
import { buckleBurst, glow, goldStar, hoop, shockRing } from './textures.js';

const vertex = `
  attribute vec3 iPos;
  attribute vec3 iShape; // width, height, rotation
  attribute vec4 iColor;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vUv = uv;
    vColor = iColor;
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    float c = cos(iShape.z), s = sin(iShape.z);
    vec2 q = position.xy * iShape.xy;
    mv.xy += vec2(q.x * c - q.y * s, q.x * s + q.y * c);
    gl_Position = projectionMatrix * mv;
  }`;

const fragment = `
  uniform sampler2D map;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vec4 t = texture2D(map, vUv);
    float a = t.a * vColor.a;
    if (a < 0.004) discard;
    gl_FragColor = vec4(t.rgb * vColor.rgb, a);
  }`;

/** Sharp bits of light, drawn with the scene: it adds to the picture's colour but leaves its alpha, which marks the wet floor (post.js). */
const sparkMaterial = (THREE, map) => new THREE.ShaderMaterial({
  uniforms: { map: { value: map } }, vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false,
  blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
});

/** The same, but solid: it covers what is behind it. */
const solidMaterial = (THREE, map) => Object.assign(sparkMaterial(THREE, map), { blendDst: THREE.OneMinusSrcAlphaFactor });

/** One draw call's worth of them. `more`: attributes it has besides, { name: numbers to each }. */
class Sheet {
  constructor(THREE, scene, material, size, order, more = {}) {
    const plane = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = plane.index;
    geo.setAttribute('position', plane.attributes.position);
    geo.setAttribute('uv', plane.attributes.uv);
    this.at = {};
    for (const [name, n] of Object.entries({ iPos: 3, iShape: 3, iColor: 4, ...more })) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(size * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      this.at[name] = a;
    }
    geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    scene.add(this.mesh);
    this.size = size;
    this.list = [];
    this.shove = 0; // everything in the air moves this much further along x next step (the Airport's wind)
    this.blown = 0; // and did in the last one
  }

  add(p) {
    if (this.list.length >= this.size) this.list.shift();
    this.list.push(p);
    return p;
  }

  step() {
    let n = 0;
    for (const p of this.list) {
      p.wx = p.x;
      p.wy = p.y;
      p.wz = p.z;
      p.x += this.shove;
      if (++p.age >= p.life) continue;
      if (p.flutter) {
        p.vx += rand(-p.flutter, p.flutter);
        p.vy += rand(-p.flutter, p.flutter);
      }
      p.vx *= p.drag;
      p.vy = p.vy * p.drag - p.gravity;
      p.vz *= p.drag;
      p.x += p.vx;
      p.y += p.vy;
      p.z += p.vz;
      if (p.floor !== null && p.y < p.floor && p.vy < 0) {
        p.y = p.floor;
        p.vy *= -0.35;
        p.vx *= 0.7;
      }
      p.rot += p.spin;
      this.list[n++] = p;
    }
    this.list.length = n;
    this.blown = this.shove;
    this.shove = 0;
  }

  /** `alpha` of the way through the last step (which put each where it is from `wx`, `wy`, `wz`). */
  draw(alpha = 1) {
    this.mesh.visible = this.list.length > 0;
    if (!this.mesh.visible) return;
    const left = 1 - alpha;
    const { iPos: pos, iShape: shape, iColor: color } = this.at;
    const between = (a, b, t, i, alpha) => color.setXYZW(i, a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t, alpha);
    this.sorted().forEach((p, i) => {
      const age = Math.max(0, p.age - left);
      const k = age / p.life;
      // It fades all the time, or (`hold`) only once so much of its life has gone.
      const still = p.hold ? Math.min(1, (1 - k) / (1 - p.hold)) : (1 - k) ** p.fade;
      const grown = (p.from + (p.to - p.from) * (1 - (1 - k) * (1 - k))) * (p.dwindles ? 0.3 + 0.7 * still : 1);
      const { wx = p.x, wy = p.y, wz = p.z } = p;
      pos.setXYZ(i, p.x + (wx - p.x) * left, p.y + (wy - p.y) * left, p.z + (wz - p.z) * left);
      if (p.stretch) {
        const speed = Math.hypot(p.vx, p.vy) + 0.3 * Math.abs(this.blown);
        shape.setXYZ(i, grown + speed * p.stretch, grown, Math.atan2(p.vy, p.vx + this.blown));
      } else shape.setXYZ(i, grown * p.long, grown * p.tall, p.rot - p.spin * left);
      between(p.color, p.cool ?? p.color, p.cool ? Math.min(1, k * 1.6) : 0, i, p.alpha * Math.min(1, age / p.rise) * still);
      this.also(p, i, k, age);
    });
    this.mesh.geometry.instanceCount = this.list.length;
    for (const a of Object.values(this.at)) a.needsUpdate = true;
  }

  sorted() {
    return this.list;
  }

  also() {}

  clear() {
    this.list.length = 0;
    this.mesh.geometry.instanceCount = 0;
  }
}

/**
 * Smoke, dust and fire. A bit of it may be hot: `heat` to begin with (1 white, 0.5 orange), all gone after
 * `burn` of its life, glowing like fire or in a colour of its own (`tint`). `rag`: how torn it ends up.
 */
class Smoke extends Sheet {
  constructor(THREE, scene, material, size, order) {
    super(THREE, scene, material, size, order, { iHeat: 4, iLife: 3 });
  }

  /** The furthest off first. */
  sorted() {
    return this.list.slice().sort((a, b) => a.z - b.z);
  }

  also(p, i, k) {
    const { iHeat: heat, iLife: life } = this.at;
    const hot = p.heat ? p.heat * Math.max(0, 1 - k / p.burn) ** 0.75 : 0;
    heat.setXYZW(i, p.tint?.r ?? 0, p.tint?.g ?? 0, p.tint?.b ?? 0, hot);
    life.setXYZ(i, k, p.which, p.rag);
  }
}

/** Films of fire (films.js), each on a card of its own: Particles.play. */
class Shows extends Sheet {
  constructor(THREE, scene, material, size, order) {
    super(THREE, scene, material, size, order, { iHeat: 4, iShow: 4, iNear: 4 });
    this.now = [];
  }

  sorted() {
    return this.list.slice().sort((a, b) => a.z - b.z);
  }

  also(p, i, k, age) {
    const [a, b, between, near, next] = showing(p.film, p.since + age * p.pace, this.now);
    this.at.iHeat.setXYZW(i, p.tint?.r ?? 0, p.tint?.g ?? 0, p.tint?.b ?? 0, p.heat);
    this.at.iShow.setXYZW(i, a, b, between, p.flip ? -1 : 1);
    this.at.iNear.setXYZW(i, near, next, ...p.film.mid);
  }
}

/**
 * The light that flashes, fires and blows throw on everything round them: a few lamps, each going to
 * whatever is brightest. Always as many of them, and never hidden, or every program would be built again.
 */
export class Lamps {
  constructor(THREE, scene) {
    this.lamps = Array.from({ length: REACH }, () => {
      const light = new THREE.PointLight(0xffa040, 0, 700, 1);
      scene.add(light);
      return { light, power: 0, keep: 0.86, for: null };
    });
  }

  /** Light up (x, y). `keep`: how much of it is left a step later. `of`: whose it is, if it goes on and on. */
  at(x, y, power, { color, z = 80, keep = 0.86, of = null } = {}) {
    let lamp = of && this.lamps.find((l) => l.for === of);
    if (!lamp) {
      lamp = this.lamps.reduce((a, b) => (b.power < a.power ? b : a));
      if (power <= lamp.power) return;
    }
    lamp.for = of;
    lamp.power = power;
    lamp.keep = keep;
    lamp.light.position.set(x, y, z);
    if (color) lamp.light.color.copy(color);
    // Of colours all as bright as each other, however bright the one given.
    const { r, g, b } = lamp.light.color;
    lamp.light.color.multiplyScalar(1 / Math.max(r, g, b, 1e-3));
  }

  step() {
    for (const l of this.lamps) {
      l.power *= l.keep;
      if (l.power < 1) l.power = 0;
      if (l.keep < 0.5 || !l.power) l.for = null;
    }
  }

  draw() {
    for (const l of this.lamps) l.light.intensity = l.power;
  }

  reset() {
    for (const l of this.lamps) l.power = l.light.intensity = 0;
  }
}

const rand = (a, b) => a + Math.random() * (b - a);

export class Particles {
  /** `drift`: the slow noise that stirs the smoke (air.js); `film`: of fire and smoke (footage.js). */
  constructor(THREE, scene, mats, drift, film) {
    this.THREE = THREE;
    this.scene = scene;
    this.haze = new THREE.Scene(); // the smoke and the soft lights: post.js draws them by themselves
    this.shared = smokeUniforms(THREE, drift, film);
    this.smoke = new Smoke(THREE, this.haze, smokeMaterial(THREE, this.shared), 1200, 5);
    this.shows = new Shows(THREE, this.haze, fireMaterial(THREE, this.shared), 24, 5.5);
    this.light = new Sheet(THREE, this.haze, glowMaterial(THREE, mats.glow, this.shared), 900, 6);
    this.burst = new Sheet(THREE, this.haze, glowMaterial(THREE, mats.burst, this.shared), 24, 6);
    this.spark = new Sheet(THREE, scene, sparkMaterial(THREE, glow(THREE, 0.55)), 700, 6);
    // Off Chud's belt buckle: what bursts out of it, the hoop round that, and little stars.
    this.spear = new Sheet(THREE, scene, sparkMaterial(THREE, buckleBurst(THREE)), 8, 6.1);
    this.spear.mesh.geometry.translate(0.25, 0, 0); // (it grows out of the point it bursts from)
    this.hoops = new Sheet(THREE, scene, sparkMaterial(THREE, hoop(THREE)), 8, 6.1);
    this.stars = new Sheet(THREE, scene, solidMaterial(THREE, goldStar(THREE)), 60, 6.2);
    // And off the others' signature moves.
    this.bursts = new Bursts(THREE, this, (map, size, order, solid) => new Sheet(THREE, scene, (solid ? solidMaterial : sparkMaterial)(THREE, map), size, order));
    const colour = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
    this.colours = {
      dust: colour(0xd8c4ae),
      concrete: colour(0xc9c2ba),
      brick: colour(0xd49a82),
      wood: colour(0xd9b98a),
      soot: colour(0x6e625e),
      fire: colour(0xffc45a, 3.2),
      ember: colour(0xff5a1a, 1.6),
      red: colour(0x7a1a06, 1.2),
      white: colour(0xfff2d8, 2.6),
      spark: colour(0xffd070, 3.5),
      gold: colour(0xffc850, 6),
      star: colour(0xffffff, 1.15),
      hoop: colour(0xfff2cc, 2.4),
      blaze: colour(0xffeec4, 1.7),
      amber: colour(0xff8a28, 3),
      blue: colour(0x7ec8ff, 2.6),
      smoke: colour(0xfff3e4, 1.15), // off a body in flight
      mist: colour(0xc4d6ea, 0.85), // off a wet floor
      bead: colour(0xbcd8ff, 0.7),
    };
    this.wet = 0; // how wet the floor is, 0..1: feet throw up water instead of dust
    this.fires = []; // { x, y, left, from (what it had left to start with), flames }
    this.brands = []; // burning bits in the air: { x, y, z, vx, vy, vz, left, floor }
    this.rings = [];
    this.flashes = [];
    this.lamps = new Lamps(THREE, scene);
    this.scorches = new Scorches(THREE, scene);
    this.ringGeo = new THREE.PlaneGeometry(2, 2);
    this.ringMap = shockRing(THREE);
    this.spare = new THREE.Mesh(this.ringGeo, this.ringMaterial(0xffffff, 0)); // never shown: it keeps the rings' program (warm.js)
  }

  reset() {
    for (const s of this.sheets()) s.clear();
    for (const r of this.rings) this.scene.remove(r.mesh);
    this.rings = [];
    this.fires = [];
    this.brands = [];
    this.lamps.reset();
    this.scorches.reset();
  }

  sheets() {
    return [this.smoke, this.shows, this.light, this.burst, this.spark, this.spear, this.hoops, this.stars, ...this.bursts.all];
  }

  emit(sheet, o) {
    return sheet.add({
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      from: 10, to: 30, life: 30, age: 0, alpha: 1, rise: 2, fade: 1.2,
      drag: 0.93, gravity: 0, rot: Math.random() * 6.3, spin: rand(-0.03, 0.03),
      stretch: 0, long: 1, tall: 1, floor: null, cool: null, hold: 0, dwindles: false, flutter: 0,
      heat: 0, burn: 0.4, tint: null, rag: 0.5, which: Math.random(),
      ...o,
    });
  }

  /**
   * Play one of FILMS with the point it is about at (x, y): `size` across, turned to `dir`, `pace` steps of it to one
   * of ours. It glows like fire, or in the colour `tint`; `color` is the smoke's.
   */
  play(name, x, y, { size, dir = 0, pace = 1, heat = 1, flip = Math.random() < 0.5, life = lasts(FILMS[name]) / pace, since = 0, ...more }) {
    const film = FILMS[name];
    return this.emit(this.shows, {
      film, x, y, z: -16, from: size, to: size, tall: film.tall, rot: flip ? dir + Math.PI * (name === 'jet') : dir, spin: 0, flip, pace, since, life, heat,
      color: this.colours.soot, drag: 1, rise: 0.5, hold: 0.55, ...more,
    });
  }

  /** A puff of dust kicked out from (x, y). */
  dust(x, y, n, speed, size, { color = this.colours.dust, alpha = 0.55, life = 34, up = 0.5, z = 10 } = {}) {
    if (this.wet > 0.3 && color === this.colours.dust) {
      this.spray(x, y, Math.round(n * 1.1 * this.wet), speed * 1.3);
      alpha *= 1 - 0.5 * this.wet;
      if (this.wet > 0.6) color = this.colours.mist;
    }
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      this.emit(this.smoke, {
        x: x + side * rand(2, 12),
        y: y + rand(0, 8),
        z: z + rand(-34, 34),
        vx: side * speed * rand(0.3, 1.1),
        vy: speed * up * rand(0, 1),
        vz: rand(-1, 1.6),
        from: size * rand(0.5, 0.8),
        to: size * rand(1.4, 2.3),
        life: life * rand(0.7, 1.4),
        alpha: alpha * rand(0.6, 1),
        color,
        drag: 0.9,
        gravity: -0.02,
      });
    }
  }

  /** Dust thrown up ahead of feet that dig in, or behind a pair setting off: low, and all one way (`dir`). */
  skid(x, y, dir, k) {
    const wet = this.wet > 0.3;
    if (wet) this.spray(x, y, Math.round((5 + 7 * k) * this.wet), 4 + 3 * k, { dir: dir > 0 ? 0.35 : Math.PI - 0.35, spread: 0.4 });
    for (let i = 0; i < 3 + 4 * k; i++) {
      this.emit(this.smoke, {
        x: x + rand(-8, 8), y: y + rand(0, 5), z: rand(-14, 30),
        vx: dir * rand(1.2, 4.4) * (0.7 + 0.4 * k), vy: rand(0.1, 1.1) * (0.6 + 0.5 * k), vz: rand(-0.4, 0.8),
        from: rand(5, 9), to: rand(15, 27) * (0.75 + 0.35 * k), life: rand(16, 30), alpha: rand(0.24, 0.42) * (wet ? 0.6 : 1),
        color: wet ? this.colours.mist : this.colours.dust, drag: 0.88, gravity: -0.015, rise: 1,
      });
    }
  }

  /** Water thrown up from (x, y): beads of it, all round or `spread` either side of `dir`. */
  spray(x, y, n, speed, { dir = Math.PI / 2, spread = 1.2, z = 6 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = dir + rand(-spread, spread);
      const s = speed * rand(0.3, 1.15);
      this.emit(this.spark, {
        x: x + rand(-9, 9), y: y + rand(0, 4), z: z + rand(-16, 22), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(-0.8, 1.4),
        from: rand(1.4, 3), to: 1, life: rand(12, 26), color: this.colours.bead, drag: 0.96, gravity: 0.42, stretch: 1.1, rise: 1, fade: 0.6, alpha: rand(0.4, 1),
      });
    }
  }

  /** The cloud off something that just broke: all over its face. */
  crumble(x, y, w, h, color, n) {
    for (let i = 0; i < n; i++) {
      this.emit(this.smoke, {
        x: x + rand(-w / 2, w / 2),
        y: y + rand(-h / 2, h / 2),
        z: rand(-50, 70),
        vx: rand(-2.6, 2.6),
        vy: rand(-1.4, 2),
        vz: rand(-0.6, 1.8),
        from: rand(14, 28),
        to: rand(46, 92),
        life: rand(28, 62),
        alpha: rand(0.2, 0.42),
        color,
        drag: 0.93,
        gravity: -0.015,
        rise: 4,
      });
    }
  }

  sparks(x, y, n, speed, { color = this.colours.spark, dir = null, spread = Math.PI, size = 3.2, life = 22, z = 20, floor = null } = {}) {
    for (let i = 0; i < n; i++) {
      const a = dir === null ? Math.random() * Math.PI * 2 : dir + rand(-spread, spread);
      const s = speed * rand(0.35, 1.25);
      this.emit(this.spark, {
        x, y, z: z + rand(-12, 12),
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        vz: rand(-2, 2),
        from: size * rand(0.7, 1.3),
        to: size * 0.4,
        life: life * rand(0.5, 1.4),
        color,
        cool: this.colours.ember,
        drag: 0.92,
        gravity: 0.32,
        stretch: 1.7,
        floor,
        rise: 1,
        fade: 0.8,
      });
    }
  }

  /** One step's worth of golden sparks coming down like a curtain behind whoever stands at (x, y). */
  curtain(x, y, k) {
    for (let i = Math.random(); i < 11 * k; i++) {
      this.emit(this.spark, {
        x: x + rand(-250, 250), y: y + 262 + rand(-14, 14), z: rand(-150, -58), vx: rand(-0.7, 0.7), vy: rand(-4, 0), vz: rand(-0.3, 0.3),
        from: rand(1.1, 2.5), to: 0.8, life: rand(36, 66), color: this.colours.gold, cool: this.colours.amber,
        drag: 0.985, gravity: 0.1, stretch: 3.4, rise: 3, hold: 0.55, flutter: 0.1,
      });
    }
  }

  flash(x, y, size, color = this.colours.white, life = 7, z = 30) {
    this.emit(this.light, { x, y, z, from: size * 0.5, to: size, life, color, alpha: 0.85, rise: 0.5, fade: 1.6, spin: 0 });
  }

  /** Set ring `r` to how it is `age` steps after it went off. */
  size(r, age) {
    const k = Math.max(0, age) / r.life;
    const wide = r.from + (r.to - r.from) * (1 - (1 - k) * (1 - k) * (1 - k));
    r.mesh.scale.set(wide, r.flat ? Math.min(wide, 78) : wide, 1); // (one on the floor stays on it)
    r.mesh.material.opacity = r.opacity * (1 - k) * (1 - k);
  }

  ringMaterial(color, opacity) {
    const THREE = this.THREE;
    // (Its alpha stays out of the picture's, which marks the wet floor.)
    return new THREE.MeshBasicMaterial({
      map: this.ringMap, color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
  }

  /** An expanding ring: facing us, `flat` on the floor, or round a line that goes the way `along` (radians). */
  ring(x, y, from, to, life, color = 0xffffff, opacity = 0.8, flat = false, along = null) {
    const THREE = this.THREE;
    const mesh = new THREE.Mesh(this.ringGeo, this.ringMaterial(color, opacity));
    mesh.position.set(x, y, flat ? -18 : 28);
    if (flat) mesh.rotation.x = -Math.PI / 2 + 0.12;
    else if (along !== null) mesh.rotation.set(0, 1.12, along, 'ZYX');
    mesh.scale.setScalar(from);
    this.scene.add(mesh);
    this.rings.push({ mesh, from, to, life, age: 0, opacity, flat });
  }

  /** A cloud of dust of a colour ([r, g, b], linear) knocked out of somebody. */
  puff(x, y, tone, k) {
    const color = new this.THREE.Color(...tone);
    for (let i = 0; i < 4 + 8 * k; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(0.6, 3.6);
      this.emit(this.smoke, { x: x + rand(-14, 14), y: y + rand(-22, 22), z: rand(4, 22), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(0, 0.8), from: rand(8, 14), to: rand(26, 46), life: rand(18, 34), alpha: 0.55 * k, color, drag: 0.9, gravity: 0.03, rise: 2 });
    }
  }

  /** Light up everything round (x, y): see Lamps. */
  lampAt(x, y, power, how) {
    this.lamps.at(x, y, power, how);
  }

  /** One bit off the end of a big swing (swings.js): a drop of juice that falls, or a spark. */
  shed = ({ x, y, z, vx, vy, look, heavy }) => {
    const wet = look.wet > 0;
    const k = rand(0.12, 0.42);
    this.emit(this.spark, {
      x, y, z: z + rand(-8, 8),
      vx: vx * k + rand(-2, 2),
      vy: vy * k + rand(-2, 2) + (wet ? 1.5 : 0),
      from: wet ? rand(5, 9) * (0.8 + heavy * 0.5) : rand(2.4, 4.4),
      to: wet ? 4 : 1,
      life: wet ? rand(16, 30) : rand(9, 20),
      color: wet ? look.body : look.edge,
      cool: look.tail,
      drag: 0.94,
      gravity: wet ? 0.5 : 0.12,
      stretch: wet ? 0.5 : 1.8,
      rise: 1,
      fade: wet ? 0.4 : 0.9,
    });
  };

  /**
   * Where a fighter is struck: a flash and a spray of sparks, with a ragged burst on a big one and
   * spears of light through it the way the blow goes. `look`: the colours of whoever threw it.
   */
  impact(x, y, strength, dir, look = null) {
    const k = Math.min(1.6, strength / 16);
    this.flash(x, y, 26 + 26 * k, this.colours.white, 5);
    this.sparks(x, y, Math.round(6 + 12 * k), 7 + 9 * k, { dir, spread: 1.1 });
    this.sparks(x, y, Math.round(4 + 14 * k), 6 + 9 * k, { dir, spread: 0.8, size: 4.2, color: look?.body ?? this.colours.spark });
    this.sparks(x, y, Math.round(4 + 8 * k), 4 + 4 * k);
    if (k > 0.45) {
      this.star(x, y, 26 + 32 * k, 6 + Math.round(5 * k));
      for (let i = 0; i < 5; i++) {
        const a = dir + rand(-0.2, 0.2) + (i % 3 ? 0 : Math.PI);
        const s = rand(9, 20) * (0.6 + 0.5 * k) * (i % 3 ? 1 : 0.6);
        this.emit(this.light, {
          x: x + Math.cos(a) * 12, y: y + Math.sin(a) * 12, z: 32, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
          from: rand(5, 9) * (0.8 + 0.5 * k), to: 2, life: rand(7, 12), color: i % 2 ? this.colours.white : look?.edge ?? this.colours.spark,
          stretch: 5.5, drag: 0.82, alpha: 0.6, rise: 0.5, fade: 0.9,
        });
      }
    }
    else this.ring(x, y, 10, 30 + 40 * k, 9, 0xfff0d0, 0.24);
    if (k > 0.6) {
      // The air itself driven on ahead of the blow, and a shock round it.
      this.play('jet', x - Math.cos(dir) * 14, y - Math.sin(dir) * 14, { size: 70 + 95 * k, dir, heat: 0, color: this.colours.dust, alpha: 0.1 + 0.11 * k, pace: 3, since: 4, z: -34, life: 17, hold: 0.2 });
      this.ring(x, y, 12, 46 + 62 * k, 10, 0xfff4e0, 0.3 + 0.22 * k, false, dir);
      // The heaviest flare across the lens.
      if (k > 0.9) this.emit(this.light, { x, y, z: 40, from: 16 * k, to: 5, long: 13, rot: 0, spin: 0, life: 7, color: look?.edge ?? this.colours.spark, alpha: 0.5, rise: 0.5, fade: 1 });
    }
    this.lampAt(x, y, 70 + 300 * k, { color: look?.edge ?? this.colours.spark, keep: 0.8 });
  }

  /**
   * The star on Chud's belt landing a clean one, from (x, y) on along `dir`: a jagged burst with a long spear to it,
   * a hoop of golden light driven off through it, and little stars.
   */
  buckle(x, y, dir, k) {
    const c = this.colours;
    const [cos, sin] = [Math.cos(dir), Math.sin(dir)];
    const at = (ahead, z = 40) => ({ x: x + cos * ahead, y: y + sin * ahead, z, rot: dir, spin: 0 });
    // (A little ahead of the star: right on it, the white heart of the flash would wash it out.)
    this.emit(this.spear, { ...at(5), from: 80, to: 130 + 54 * k, life: 12, color: c.blaze, rise: 0.5, hold: 0.35 });
    this.emit(this.hoops, { ...at(10, 44), vx: cos * 4.2, vy: sin * 4.2, drag: 0.86, from: 26, to: 98 + 24 * k, long: 0.3, life: 17, color: c.hoop, rise: 0.5, hold: 0.35 });
    this.sparks(x + cos * 10, y + sin * 10, Math.round(10 + 14 * k), 8 + 9 * k, { dir, spread: 0.8, size: 4.2, color: c.gold });
    this.play('jet', x - cos * 6, y - sin * 6, { size: 70 + 95 * k, dir, heat: 0, color: c.dust, alpha: 0.1 + 0.11 * k, pace: 3, since: 4, z: -34, life: 17, hold: 0.2 });
    // Three big ones, one of them high and one low, and a scatter of small.
    for (let i = 0; i < 9 + 3 * k; i++) {
      const big = i < 3;
      const a = dir + (big ? [0.62, -0.5, 0.12][i] * Math.sign(cos || 1) + rand(-0.12, 0.12) : rand(-1, 1));
      const s = big ? rand(9, 12) : rand(5, 14);
      this.emit(this.stars, {
        x: x + Math.cos(a) * 16, y: y + Math.sin(a) * 16, z: rand(46, 54), vx: Math.cos(a) * s, vy: Math.sin(a) * s + 1, vz: rand(-0.3, 0.6),
        from: big ? 11 : 5, to: big ? rand(19, 24) : rand(8, 13), life: big ? rand(40, 50) : rand(24, 40), color: c.star, drag: 0.9, gravity: 0.17, rot: rand(-0.4, 0.4), spin: rand(-0.13, 0.13), rise: 1, hold: 0.6, dwindles: true,
      });
    }
    this.lampAt(x + cos * 16, y + sin * 16, 70 + 300 * k, { color: c.hoop, z: 60, keep: 0.84 });
  }

  /** The burst called `name` of a signature move (bursts.js), from (x, y) on along `dir`; `look`: the colours of whoever threw it. */
  burstOff(name, x, y, dir, k, look) {
    if (this[name]) this[name](x, y, dir, k);
    else this.bursts[name](x, y, dir, k, look);
  }

  /** The blow lets go of whoever it hit: a cloud where they were, thrown back the way they came. */
  release(x, y, dir, k) {
    for (let i = 0; i < 5 + 8 * k; i++) {
      const a = dir + Math.PI + rand(-0.9, 0.9);
      const s = rand(1, 5.5) * (0.7 + 0.6 * k);
      this.emit(this.smoke, {
        x: x + rand(-8, 8), y: y + rand(-14, 14), z: rand(-14, 18), vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        from: rand(10, 16), to: rand(26, 44) * (0.8 + 0.4 * k), life: rand(14, 26), alpha: 0.24 + 0.24 * k,
        color: this.colours.smoke, drag: 0.84, gravity: -0.01, rise: 1,
      });
    }
  }

  /** The smoke a body in flight leaves behind it, at each of `puffs`, and streaks if it is a fast one. */
  wake(puffs, dir, k) {
    const [cos, sin] = [Math.cos(dir), Math.sin(dir)];
    for (const [x, y] of puffs) {
      const s = rand(0.4, 2);
      this.emit(this.smoke, {
        x: x + rand(-5, 5), y: y + rand(-7, 7), z: rand(-26, -8), vx: cos * s, vy: sin * s,
        from: rand(15, 22) * (0.7 + 0.5 * k), to: rand(24, 38) * (0.7 + 0.6 * k), life: rand(18, 32) * (0.7 + 0.5 * k), alpha: 0.16 + 0.3 * k,
        color: this.colours.smoke, drag: 0.92, gravity: -0.012, rise: 2, long: 2.1, rot: dir + rand(-0.12, 0.12) + (Math.random() < 0.5 ? Math.PI : 0), spin: rand(-0.008, 0.008), rag: 0.9,
      });
    }
    if (k < 0.2) return;
    for (let i = 0; i < 3; i++) {
      const [x, y] = puffs[i % puffs.length];
      const off = rand(-26, 26);
      const s = rand(8, 15) * (0.6 + 0.6 * k);
      this.emit(this.light, {
        x: x - sin * off, y: y + cos * off, z: rand(-10, 20), vx: cos * s, vy: sin * s,
        from: rand(1.8, 3), to: 0.8, life: rand(6, 11), color: this.colours.white, stretch: 7, drag: 0.86, alpha: 0.2 + 0.25 * k, rise: 1, fade: 1,
      });
    }
  }

  /** The ragged flash of a blow, `size` across, gone in `life` frames. */
  star(x, y, size, life = 8, color = this.colours.spark) {
    this.emit(this.burst, { x, y, z: 34, from: size * 0.7, to: size * 1.45, life, color, alpha: 0.9, rise: 0.5, fade: 1.3, spin: 0 });
  }

  /** A knockout: burning gas in the loser's colour, driven `size` wu back the way they left (`dir`, radians), `z` in front. */
  plume(x, y, color, dir, size = 700, z = 0) {
    const c = this.colours;
    const k = size / 700;
    // As bright for one colour as for another: green would outshine red three to one.
    const pure = color.clone().multiplyScalar(1 / Math.max(color.r, color.g, color.b));
    const tint = pure.clone().multiplyScalar(0.42 / (0.12 + 0.2126 * pure.r + 0.7152 * pure.g + 0.0722 * pure.b));
    const smoke = pure.multiplyScalar(0.1).lerp(c.soot, 0.85); // the smoke itself, once it has stopped glowing
    this.flash(x, y, 260 * k, color, 9);
    this.flash(x, y, 120 * k, c.white, 5);
    this.emit(this.light, { x, y, z: z + 10, from: 120 * k, to: 60 * k, long: 11, rot: dir, spin: 0, life: 12, color, alpha: 0.55, rise: 0.5, fade: 1.4 }); // a beam down the way it goes
    this.play('jet', x, y, { size, dir, tint, heat: 1.2, color: smoke, z: z - 30, pace: 1.35 });
    for (const side of [-1, 1]) {
      this.play('jet', x, y, { size: size * rand(0.48, 0.62), dir: dir + side * rand(0.24, 0.4), tint, heat: 1.05, color: smoke, z: z + side * 24 - 40, since: -rand(2, 5), pace: 1.5, flip: side > 0 });
    }
    for (let i = 0; i < 54; i++) {
      // Bright streaks out ahead of it.
      const a = dir + rand(-0.42, 0.42);
      const s = rand(16, 44) * k;
      this.emit(this.spark, {
        x, y, z: z + 20 + rand(-14, 14), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(-1, 1),
        from: rand(2.6, 5.4), to: 1.2, life: rand(20, 46), color: i % 3 ? color : c.white, cool: color,
        drag: 0.93, gravity: 0.1, stretch: 3.4, rise: 1, fade: 0.8,
      });
    }
    this.sparks(x, y, 40, 16, { color, dir, spread: 1.2, life: 44, size: 3.4 });
    this.embers(x + Math.cos(dir) * 130 * k, y + Math.sin(dir) * 130 * k, 14, 90 * k, color);
    this.ring(x, y, 30, 230 * k, 16, color, 0.7, false, dir);
    this.lampAt(x + Math.cos(dir) * 60, y + Math.sin(dir) * 60, 1300 * k, { color: tint.clone().multiplyScalar(3), z: z + 110, keep: 0.9 });
  }

  /** Glowing scraps that hang in the hot air, and go out. */
  embers(x, y, n, wide, color = this.colours.spark) {
    for (let i = 0; i < n; i++) {
      this.emit(this.spark, {
        x: x + rand(-wide, wide), y: y + rand(-wide, wide) * 0.6, z: rand(-40, 50), vx: rand(-0.7, 0.7), vy: rand(0.2, 1.6), vz: rand(-0.2, 0.2),
        from: rand(1.5, 3), to: 0.8, life: rand(60, 130), color, cool: this.colours.ember, drag: 0.97, gravity: -0.022, flutter: 0.11, rise: rand(6, 22), fade: 0.9,
      });
    }
  }

  /** A drum going up at (x, y): `on`, the floor it stood on, if any ({ left, right, top }, as the simulation has them). */
  explosion(x, y, on = null) {
    const c = this.colours;
    const side = Math.random() < 0.5 ? 1 : -1;
    this.flash(x, y, 340, c.fire, 6);
    this.flash(x, y, 140, c.white, 4);
    this.play('blast', x, y, { size: 390, heat: 1.08 });
    this.play('blast', x + side * 52, y + 14, { size: 240, z: -62, since: -4, pace: 1.15, flip: side < 0 });
    this.play('blast', x - side * 40, y + 6, { size: 190, z: 22, since: -7, pace: 1.3, flip: side > 0, alpha: 0.9 });
    const floor = on ? -on.top : y - 400;
    for (let i = 0; i < 7; i++) {
      const a = rand(0.25, Math.PI - 0.25);
      const s = rand(8, 15);
      this.brands.push({ x, y, z: rand(-20, 30), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(-0.8, 1), left: rand(26, 48), floor });
    }
    this.sparks(x, y, 60, 17, { life: 46, size: 2.8 });
    this.sparks(x, y, 26, 24, { life: 64, size: 3.6, dir: Math.PI / 2, spread: 1.5, floor: floor - 6 });
    this.embers(x, y + 60, 26, 100);
    this.lampAt(x, y + 30, 1500, { color: c.fire, z: 90, keep: 0.93 });
    if (!on) return;
    // Along the floor: dust driven out both ways and a shock, and then what burns on there.
    for (let i = 0; i < 20; i++) {
      const way = i % 2 ? 1 : -1;
      const s = rand(5, 19);
      this.emit(this.smoke, {
        x: x + way * rand(16, 46), y: floor + rand(2, 12), z: rand(-46, 46), vx: way * s, vy: rand(0, 0.7), vz: rand(-0.6, 1.2),
        from: rand(20, 32), to: rand(56, 104), life: rand(30, 58), color: c.dust, alpha: rand(0.34, 0.6), drag: 0.89, gravity: -0.02, rise: 2, rag: 0.8, long: 1.35, spin: rand(-0.012, 0.012), rot: rand(-0.3, 0.3),
      });
    }
    this.ring(x, floor + 4, 30, 340, 20, 0xffc890, 0.42, true);
    this.scorches.burn(x, floor, on.left, on.right);
    this.burn(x, floor, 260);
  }

  /** Spilt fuel alight on the floor at (x, y), for `left` steps. */
  burn(x, y, left) {
    const flame = (dx, size, z) => this.play('flame', x + dx, y - 3, { size, z, life: left * rand(0.86, 1), since: rand(0, 48), rise: 14, hold: 0.62, dwindles: true, alpha: 0.95 });
    const flames = [flame(0, 78, 6), flame(rand(18, 30), 50, 18), flame(-rand(20, 32), 58, -12)];
    this.fires.push({ x, y, left, from: left, flames });
  }

  /** Air hot enough to bend what is seen through it (view.js): over every fire, and more of it where the blast has just been. */
  hotAir() {
    return this.fires.map((f) => {
      const just = Math.max(0, 1 - (f.from - f.left) / 60);
      return { x: f.x, y: f.y + 125 + 40 * just, across: 64 + 130 * just, up: 160 + 60 * just, go: [0, 2.4 + 1.5 * just], k: (0.006 + 0.008 * just) * Math.min(1, f.left / 90) };
    });
  }

  /** The floor from x0 to x1 is no longer there: nor is what burned on it. */
  quench(x0, x1) {
    this.scorches.clear(x0, x1);
    this.fires = this.fires.filter((f) => {
      if (f.x < x0 || f.x > x1) return true;
      for (const p of f.flames) p.life = Math.min(p.life, p.age + 10);
      return false;
    });
  }

  step() {
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      const k = Math.min(1, f.left / 120);
      if (f.left % 9 === 0) {
        this.emit(this.smoke, {
          x: f.x + rand(-14, 14), y: f.y + 70 * k, z: rand(-20, 0), vx: rand(-0.2, 0.6), vy: rand(1.1, 1.9), from: 20, to: rand(70, 120), life: rand(80, 130),
          color: this.colours.soot, alpha: 0.42 * k, drag: 0.99, rise: 18, rag: 0.8, fade: 0.8,
        });
      }
      if (f.left % 5 === 0) this.embers(f.x, f.y + 34, 1, 20);
      // While it burns it keeps the floor round it alight.
      this.lampAt(f.x, f.y + 40, 190 * k * (0.75 + Math.random() * 0.5), { color: this.colours.fire, z: 50, of: f });
      if (--f.left <= 0) this.fires.splice(i, 1);
    }
    for (let i = this.brands.length - 1; i >= 0; i--) {
      const b = this.brands[i];
      const k = Math.min(1, b.left / 24);
      for (const t of [0, 0.5]) {
        this.emit(this.smoke, {
          x: b.x + b.vx * t, y: b.y + b.vy * t, z: b.z, vx: b.vx * 0.12, vy: b.vy * 0.12, from: rand(9, 13) * (0.5 + 0.5 * k), to: rand(18, 28) * (0.5 + 0.5 * k), life: rand(16, 28),
          color: this.colours.soot, alpha: 0.7, heat: 1.2 * k, burn: 0.3, drag: 0.9, gravity: -0.02, rise: 1, rag: 0.9,
        });
      }
      b.x += b.vx;
      b.y += b.vy;
      b.z += b.vz;
      b.vy -= 0.34;
      b.vx *= 0.985;
      if (--b.left <= 0 || b.y < b.floor) this.brands.splice(i, 1);
    }
    // Motes hanging in the evening light.
    if (Math.random() < 0.22) {
      this.emit(this.spark, {
        x: rand(-620, 620), y: rand(-200, 420), z: rand(-90, 120),
        vx: rand(-0.25, 0.25), vy: rand(-0.1, 0.3), from: 2.4, to: 2, life: rand(160, 300),
        color: this.colours.spark, alpha: 0.22, drag: 1, rise: 60, fade: 1,
      });
    }
    for (const sheet of this.sheets()) sheet.step();
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      if (++r.age >= r.life) {
        this.scene.remove(r.mesh);
        r.mesh.material.dispose();
        this.rings.splice(i, 1);
        continue;
      }
    }
    this.lamps.step();
    this.scorches.step();
  }

  /** The lamps, for the glow there is round each of them in the haze (Post.breathe). */
  glows() {
    return this.lamps.lamps.map(({ light, power }) => ({ at: light.position.toArray(), size: 26, light: light.color, power }));
  }

  /** `draw` the smoke and the soft lights once with something of each in it (warm.js). */
  warm(draw) {
    const meshes = this.haze.children.map((m) => [m, m.visible, m.geometry.instanceCount]);
    for (const [m] of meshes) {
      m.visible = true;
      m.geometry.instanceCount = 1;
    }
    draw();
    for (const [m, visible, count] of meshes) {
      m.visible = visible;
      m.geometry.instanceCount = count;
    }
  }

  /**
   * What lights the smoke: the same as everything else. `sun`, `front`: directional lights, `ambient`: the
   * hemisphere light; `camera`: the ways are given in its own terms.
   */
  lit(camera, { sun, front, ambient }) {
    const u = this.shared;
    const way = (light, into) => into.copy(light.position).sub(light.target.position).normalize().transformDirection(camera.matrixWorldInverse);
    way(sun, u.toSun.value);
    way(front, u.toFront.value);
    const full = (light, color, into) => into.copy(color).multiplyScalar(light.intensity);
    full(sun, sun.color, u.sunlight.value);
    full(front, front.color, u.frontlight.value);
    full(ambient, ambient.color, u.skylight.value);
    full(ambient, ambient.groundColor, u.groundlight.value);
    u.shadow.value = sun.shadow.map?.texture ?? null;
    u.toShadow.value = sun.shadow.matrix;
    this.lamps.lamps.forEach(({ light }, i) => {
      u.lampAt.value[i].set(light.position.x, light.position.y, light.position.z, light.distance);
      full(light, light.color, u.lampLight.value[i]);
    });
  }

  draw(alpha = 1) {
    for (const sheet of this.sheets()) sheet.draw(alpha);
    this.lamps.draw();
    for (const r of this.rings) this.size(r, r.age - 1 + alpha);
  }
}
