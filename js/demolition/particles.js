// Dust, smoke, sparks, fire, impact flashes and the light they throw, for the breakable stages. Quads
// that face the camera, drawn in one call per kind and stepped with the simulation. Cosmetic only; no
// words, ever.
import { REACH, glowMaterial, smokeMaterial, smokeUniforms } from './smoke.js';
import { glow } from './textures.js';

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
      const grown = p.from + (p.to - p.from) * (1 - (1 - k) * (1 - k));
      const { wx = p.x, wy = p.y, wz = p.z } = p;
      pos.setXYZ(i, p.x + (wx - p.x) * left, p.y + (wy - p.y) * left, p.z + (wz - p.z) * left);
      if (p.stretch) {
        const speed = Math.hypot(p.vx, p.vy) + 0.3 * Math.abs(this.blown);
        shape.setXYZ(i, grown + speed * p.stretch, grown, Math.atan2(p.vy, p.vx + this.blown));
      } else shape.setXYZ(i, grown, grown, p.rot - p.spin * left);
      const fade = Math.min(1, age / p.rise) * (1 - k) ** p.fade;
      between(p.color, p.cool ?? p.color, p.cool ? Math.min(1, k * 1.6) : 0, i, p.alpha * fade);
      this.also(p, i, k);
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
  /** `drift`: the slow noise that stirs the smoke (air.js). */
  constructor(THREE, scene, mats, drift) {
    this.THREE = THREE;
    this.scene = scene;
    this.haze = new THREE.Scene(); // the smoke and the soft lights: post.js draws them by themselves
    this.shared = smokeUniforms(THREE, drift);
    this.smoke = new Smoke(THREE, this.haze, smokeMaterial(THREE, this.shared), 1200, 5);
    this.light = new Sheet(THREE, this.haze, glowMaterial(THREE, mats.glow, this.shared), 900, 6);
    this.burst = new Sheet(THREE, this.haze, glowMaterial(THREE, mats.burst, this.shared), 24, 6);
    this.spark = new Sheet(THREE, scene, sparkMaterial(THREE, glow(THREE, 0.55)), 700, 6);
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
      blue: colour(0x7ec8ff, 2.6),
      smoke: colour(0xfff3e4, 1.15), // off a body in flight
      mist: colour(0xc4d6ea, 0.85), // off a wet floor
      bead: colour(0xbcd8ff, 0.7),
    };
    this.wet = 0; // how wet the floor is, 0..1: feet throw up water instead of dust
    this.fires = []; // { x, y, left }
    this.rings = [];
    this.flashes = [];
    this.lamps = new Lamps(THREE, scene);
    this.ringGeo = new THREE.RingGeometry(0.93, 1, 48);
    this.spare = new THREE.Mesh(this.ringGeo, this.ringMaterial(0xffffff, 0)); // never shown: it keeps the rings' program (warm.js)
  }

  reset() {
    for (const s of this.sheets()) s.clear();
    for (const r of this.rings) this.scene.remove(r.mesh);
    this.rings = [];
    this.fires = [];
    this.lamps.reset();
  }

  sheets() {
    return [this.smoke, this.light, this.burst, this.spark];
  }

  emit(sheet, o) {
    return sheet.add({
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      from: 10, to: 30, life: 30, age: 0, alpha: 1, rise: 2, fade: 1.2,
      drag: 0.93, gravity: 0, rot: Math.random() * 6.3, spin: rand(-0.03, 0.03),
      stretch: 0, floor: null, cool: null,
      heat: 0, burn: 0.4, tint: null, rag: 0.5, which: Math.random(),
      ...o,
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

  flash(x, y, size, color = this.colours.white, life = 7, z = 30) {
    this.emit(this.light, { x, y, z, from: size * 0.5, to: size, life, color, alpha: 0.85, rise: 0.5, fade: 1.6, spin: 0 });
  }

  /** Set ring `r` to how it is `age` steps after it went off. */
  size(r, age) {
    const k = Math.max(0, age) / r.life;
    r.mesh.scale.setScalar(r.from + (r.to - r.from) * (1 - (1 - k) * (1 - k) * (1 - k)));
    r.mesh.material.opacity = r.opacity * (1 - k) * (1 - k);
  }

  ringMaterial(color, opacity) {
    const THREE = this.THREE;
    return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  }

  /** A thin expanding ring. */
  ring(x, y, from, to, life, color = 0xffffff, opacity = 0.8, flat = false) {
    const THREE = this.THREE;
    const mesh = new THREE.Mesh(this.ringGeo, this.ringMaterial(color, opacity));
    mesh.position.set(x, y, 28);
    if (flat) mesh.rotation.x = -Math.PI / 2 + 0.12;
    mesh.scale.setScalar(from);
    this.scene.add(mesh);
    this.rings.push({ mesh, from, to, life, age: 0, opacity });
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
    this.lampAt(x, y, 70 + 300 * k, { color: look?.edge ?? this.colours.spark, keep: 0.8 });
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
        x: x + rand(-5, 5), y: y + rand(-8, 8), z: rand(-22, -4), vx: cos * s, vy: sin * s,
        from: rand(13, 19) * (0.7 + 0.5 * k), to: rand(26, 40) * (0.7 + 0.6 * k), life: rand(16, 30) * (0.7 + 0.5 * k), alpha: 0.2 + 0.36 * k,
        color: this.colours.smoke, drag: 0.92, gravity: -0.012, rise: 1,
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

  /** A knockout: a geyser in the loser's colour, thrown back the way they left (`dir`, radians). */
  plume(x, y, color, dir) {
    const c = this.colours;
    const pale = color.clone().multiplyScalar(0.16).lerp(c.smoke, 0.25); // the smoke itself, once it has stopped glowing
    this.flash(x, y, 230, color, 9);
    this.star(x, y, 210, 14, color);
    this.star(x, y, 110, 10, c.white);
    for (let i = 0; i < 46; i++) {
      // Long bright spears up the middle.
      const a = dir + rand(-0.3, 0.3);
      const s = rand(14, 40);
      this.emit(this.spark, {
        x, y, z: 20 + rand(-14, 14), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(-1, 1),
        from: rand(8, 17), to: 3, life: rand(24, 52), color: i % 4 ? color : c.white, cool: color,
        drag: 0.93, gravity: 0.08, stretch: 3.2, rise: 1, fade: 0.8,
      });
    }
    for (let i = 0; i < 38; i++) {
      // And a thick rolling column behind them, glowing in that colour until it is spent.
      const a = dir + rand(-0.22, 0.22);
      const s = rand(3, 24);
      this.emit(this.smoke, {
        x: x + rand(-18, 18), y: y + rand(-18, 18), z: rand(-20, 30), vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        from: rand(18, 34), to: rand(56, 104), life: rand(26, 56), alpha: 0.85, color: pale, tint: color, heat: rand(0.9, 1.3), burn: 0.75, rag: 0.7,
        drag: 0.9, gravity: -0.03, rise: 1, fade: 0.6,
      });
    }
    this.sparks(x, y, 50, 16, { color, dir, spread: 1.2, life: 44, size: 5 });
    this.lampAt(x + Math.cos(dir) * 60, y + Math.sin(dir) * 60, 1300, { color, z: 110, keep: 0.93 });
  }

  /** A drum going up: tongues of flame thrown out, a rolling fireball that chokes on its own smoke, dust driven off along the floor. */
  explosion(x, y) {
    const c = this.colours;
    this.flash(x, y, 330, c.fire, 6);
    this.flash(x, y, 130, c.white, 4);
    this.star(x, y, 200, 8);
    const hot = (o) => this.emit(this.smoke, { alpha: 0.95, color: c.soot, drag: 0.86, gravity: -0.1, rise: 1, fade: 0.45, rag: 0.75, spin: rand(-0.05, 0.05), ...o });
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rand(0.4, 7);
      hot({
        x: x + Math.cos(a) * rand(4, 26), y: y + Math.sin(a) * rand(4, 26), z: rand(-24, 40),
        vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.75 + rand(0.6, 3), vz: rand(-1, 2),
        from: rand(34, 60), to: rand(96, 158), life: rand(46, 84), heat: rand(1.05, 1.5), burn: rand(0.36, 0.58),
      });
    }
    for (let j = 0; j < 9; j++) {
      // A tongue: a few puffs one behind the other, the furthest out the smallest.
      const a = rand(-0.25, Math.PI + 0.25);
      const s = rand(11, 21);
      for (let i = 0; i < 5; i++) {
        const k = i / 4;
        hot({
          x, y, z: rand(-10, 34), vx: Math.cos(a) * s * (0.35 + 0.65 * k), vy: Math.sin(a) * s * (0.35 + 0.65 * k), vz: rand(-0.6, 1.2),
          from: 30 - 17 * k, to: 74 - 42 * k, life: rand(24, 40), heat: 1.3 - 0.25 * k, burn: 0.55, drag: 0.84, gravity: 0.04, rag: 0.8,
        });
      }
    }
    for (let i = 0; i < 18; i++) {
      this.emit(this.smoke, {
        x: x + rand(-40, 40), y: y + rand(0, 60), z: rand(-56, 10),
        vx: rand(-2, 2), vy: rand(1, 4.2), vz: rand(-1, 0.6),
        from: rand(30, 48), to: rand(100, 176), life: rand(90, 160),
        color: c.soot, alpha: rand(0.4, 0.62), drag: 0.95, gravity: -0.035, rise: 18, rag: 0.7, fade: 0.8,
      });
    }
    for (let i = 0; i < 22; i++) {
      const side = i % 2 ? 1 : -1;
      const s = rand(4, 17);
      this.emit(this.smoke, {
        x: x + side * rand(10, 40), y: y - 22 + rand(0, 10), z: rand(-40, 46), vx: side * s, vy: rand(0, 0.9), vz: rand(-0.6, 1.2),
        from: rand(14, 24), to: rand(44, 86), life: rand(26, 52), color: c.dust, alpha: rand(0.3, 0.55), drag: 0.89, gravity: -0.02, rise: 2, rag: 0.7,
      });
    }
    this.sparks(x, y, 70, 17, { life: 46, size: 3.6 });
    this.sparks(x, y, 26, 24, { life: 64, size: 4.6, dir: Math.PI / 2, spread: 1.5, floor: y - 28 });
    this.ring(x, y - 20, 30, 300, 22, 0xffa860, 0.2, true); // along the floor
    this.lampAt(x, y + 30, 1500, { color: c.fire, z: 90, keep: 0.93 });
    this.fires.push({ x, y: y - 22, left: 260 });
  }

  step() {
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      const k = Math.min(1, f.left / 120);
      if (f.left % 2 === 0) {
        this.emit(this.smoke, {
          x: f.x + rand(-20, 20), y: f.y + rand(-2, 8), z: rand(-18, 18), vx: rand(-0.2, 0.2), vy: rand(0.8, 2.4),
          from: rand(12, 22) * (0.4 + 0.6 * k), to: rand(16, 30) * k, life: rand(16, 32), alpha: 0.85, color: this.colours.soot,
          heat: rand(0.9, 1.25) * (0.6 + 0.4 * k), burn: 0.95, rag: 0.8, drag: 0.98, gravity: -0.03, rise: 2, fade: 0.4,
        });
      }
      if (f.left % 7 === 0) {
        this.emit(this.smoke, {
          x: f.x + rand(-10, 10), y: f.y + 26, z: rand(-20, 10),
          vx: rand(-0.2, 0.5), vy: rand(0.9, 1.7), from: 16, to: rand(60, 110), life: rand(80, 130),
          color: this.colours.soot, alpha: 0.42 * k, drag: 0.99, rise: 16, rag: 0.7, fade: 0.8,
        });
      }
      if (f.left % 6 === 0) this.sparks(f.x + rand(-14, 14), f.y + 10, 1, 2.4, { dir: Math.PI / 2, spread: 0.5, life: 50, size: 2 });
      // While it burns it keeps the floor round it alight.
      this.lampAt(f.x, f.y + 40, 150 * k * (0.75 + Math.random() * 0.5), { color: this.colours.fire, z: 50, of: f });
      if (--f.left <= 0) this.fires.splice(i, 1);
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
