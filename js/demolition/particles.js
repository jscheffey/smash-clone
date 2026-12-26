// Dust, smoke, sparks, fire and impact flashes for the Demolition Site. Camera-facing quads drawn in
// one call per kind, stepped with the simulation. Cosmetic only; no words, ever.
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

/** One draw call's worth of billboards. */
class Sheet {
  constructor(THREE, scene, map, size, additive) {
    const plane = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = plane.index;
    geo.setAttribute('position', plane.attributes.position);
    geo.setAttribute('uv', plane.attributes.uv);
    const attr = (name, n) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(size * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      return a;
    };
    this.pos = attr('iPos', 3);
    this.shape = attr('iShape', 3);
    this.color = attr('iColor', 4);
    geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        uniforms: { map: { value: map } },
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        // Light adds to the picture's colour but leaves its alpha, which marks the wet floor (post.js).
        ...(additive
          ? { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }
          : { blending: THREE.NormalBlending }),
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 6 : 5;
    scene.add(this.mesh);
    this.size = size;
    this.list = [];
    this.shove = 0; // everything in the air moves this much further along x next step (the Airport's wind)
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
    this.shove = 0;
  }

  /** `alpha` of the way through the last step (which put each where it is from `wx`, `wy`, `wz`). */
  draw(alpha = 1) {
    this.mesh.visible = this.list.length > 0;
    if (!this.mesh.visible) return;
    const left = 1 - alpha;
    const { pos, shape, color } = this;
    const between = (a, b, t, i, alpha) => color.setXYZW(i, a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t, alpha);
    this.list.forEach((p, i) => {
      const age = Math.max(0, p.age - left);
      const k = age / p.life;
      const grown = p.from + (p.to - p.from) * (1 - (1 - k) * (1 - k));
      const { wx = p.x, wy = p.y, wz = p.z } = p;
      pos.setXYZ(i, p.x + (wx - p.x) * left, p.y + (wy - p.y) * left, p.z + (wz - p.z) * left);
      if (p.stretch) {
        const speed = Math.hypot(p.vx, p.vy);
        shape.setXYZ(i, grown + speed * p.stretch, grown, Math.atan2(p.vy, p.vx));
      } else shape.setXYZ(i, grown, grown, p.rot - p.spin * left);
      const fade = Math.min(1, age / p.rise) * (1 - k) ** p.fade;
      if (p.ramp) {
        // Through several colours in turn: [age share, colour] stops.
        let j = 1;
        while (j < p.ramp.length - 1 && k > p.ramp[j][0]) j++;
        const [k0, a] = p.ramp[j - 1];
        const [k1, b] = p.ramp[j];
        between(a, b, Math.max(0, Math.min(1, (k - k0) / (k1 - k0))), i, p.alpha * fade);
      } else between(p.color, p.cool ?? p.color, p.cool ? Math.min(1, k * 1.6) : 0, i, p.alpha * fade);
    });
    this.mesh.geometry.instanceCount = this.list.length;
    pos.needsUpdate = shape.needsUpdate = color.needsUpdate = true;
  }

  clear() {
    this.list.length = 0;
    this.mesh.geometry.instanceCount = 0;
  }
}

const rand = (a, b) => a + Math.random() * (b - a);

export class Particles {
  constructor(THREE, scene, mats) {
    this.THREE = THREE;
    this.scene = scene;
    this.smoke = new Sheet(THREE, scene, mats.puff, 900, false);
    this.fire = new Sheet(THREE, scene, mats.puff, 400, false);
    this.fire.mesh.renderOrder = 5.5;
    this.light = new Sheet(THREE, scene, mats.glow, 900, true);
    this.burst = new Sheet(THREE, scene, mats.burst, 24, true);
    this.spark = new Sheet(THREE, scene, glow(THREE, 0.55), 700, true);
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
    };
    // A fireball's life: white-hot, orange, a dull red, then smoke.
    this.flame = [[0, colour(0xffdc98, 3.4)], [0.05, colour(0xff9c24, 3)], [0.34, colour(0xe0480e, 2)], [0.66, colour(0x4a1c10)], [1, colour(0x3a3230)]];
    this.fires = []; // { x, y, left }
    this.rings = [];
    this.flashes = [];
    // One light that jumps to whatever just flashed brightest: a fixed count keeps shaders cached.
    this.lamp = new THREE.PointLight(0xffa040, 0, 700, 1);
    scene.add(this.lamp);
    this.ringGeo = new THREE.RingGeometry(0.93, 1, 48);
    this.spare = new THREE.Mesh(this.ringGeo, this.ringMaterial(0xffffff, 0)); // never shown: it keeps the rings' program (warm.js)
  }

  reset() {
    for (const s of this.sheets()) s.clear();
    for (const r of this.rings) this.scene.remove(r.mesh);
    this.rings = [];
    this.fires = [];
    this.lamp.intensity = 0;
  }

  sheets() {
    return [this.smoke, this.fire, this.light, this.burst, this.spark];
  }

  emit(sheet, o) {
    return sheet.add({
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      from: 10, to: 30, life: 30, age: 0, alpha: 1, rise: 2, fade: 1.2,
      drag: 0.93, gravity: 0, rot: Math.random() * 6.3, spin: rand(-0.03, 0.03),
      stretch: 0, floor: null, cool: null,
      ...o,
    });
  }

  /** A puff of dust kicked out from (x, y). */
  dust(x, y, n, speed, size, { color = this.colours.dust, alpha = 0.55, life = 34, up = 0.5, z = 10 } = {}) {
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
    for (let i = 0; i < 3 + 4 * k; i++) {
      this.emit(this.smoke, {
        x: x + rand(-8, 8), y: y + rand(0, 5), z: rand(-14, 30),
        vx: dir * rand(1.2, 4.4) * (0.7 + 0.4 * k), vy: rand(0.1, 1.1) * (0.6 + 0.5 * k), vz: rand(-0.4, 0.8),
        from: rand(5, 9), to: rand(15, 27) * (0.75 + 0.35 * k), life: rand(16, 30), alpha: rand(0.24, 0.42),
        color: this.colours.dust, drag: 0.88, gravity: -0.015, rise: 1,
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

  lampAt(x, y, power) {
    if (power < this.lamp.intensity) return;
    this.lamp.position.set(x, y, 80);
    this.lamp.intensity = power;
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
    if (k > 0.75) this.lampAt(x, y, 220 * k);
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
    const glow = [[0, c.white], [0.2, color], [0.6, color.clone().multiplyScalar(0.3)], [1, c.soot]];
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
      // And a thick rolling column behind them.
      const a = dir + rand(-0.22, 0.22);
      const s = rand(3, 24);
      this.emit(this.fire, {
        x: x + rand(-18, 18), y: y + rand(-18, 18), z: rand(-20, 30), vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        from: rand(14, 30), to: rand(40, 76), life: rand(18, 40), alpha: 0.75, color, ramp: glow,
        drag: 0.9, gravity: -0.03, rise: 1, fade: 1.3,
      });
    }
    this.sparks(x, y, 50, 16, { color, dir, spread: 1.2, life: 44, size: 5 });
    this.lampAt(x, y, 900);
  }

  /** A drum going up: a rolling fireball that cools into smoke, with burning bits thrown out. */
  explosion(x, y) {
    const c = this.colours;
    this.flash(x, y, 190, c.fire, 5);
    this.star(x, y, 170, 9);
    for (let i = 0; i < 44; i++) {
      const a = Math.random() * Math.PI * 2;
      const core = i < 14;
      const s = core ? rand(0.3, 2.5) : rand(3, 10);
      this.emit(this.fire, {
        x: x + Math.cos(a) * rand(4, 24), y: y + Math.sin(a) * rand(4, 24), z: rand(-20, 44),
        vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.75 + rand(0.4, 2.4), vz: rand(-1, 2),
        from: core ? rand(46, 70) : rand(22, 40), to: core ? rand(110, 150) : rand(54, 100),
        life: core ? rand(42, 68) : rand(24, 50),
        ramp: this.flame, alpha: 0.95, drag: 0.86, gravity: -0.11, rise: 1, fade: 0.7, spin: rand(-0.06, 0.06),
      });
    }
    for (let i = 0; i < 26; i++) {
      this.emit(this.smoke, {
        x: x + rand(-40, 40), y: y + rand(0, 60), z: rand(-50, 20),
        vx: rand(-2, 2), vy: rand(1, 4.2), vz: rand(-1, 1),
        from: rand(26, 44), to: rand(90, 160), life: rand(90, 160),
        color: c.soot, alpha: rand(0.42, 0.62), drag: 0.95, gravity: -0.035, rise: 16,
      });
    }
    this.sparks(x, y, 70, 17, { life: 46, size: 3.6 });
    this.ring(x, y - 20, 30, 300, 22, 0xffa860, 0.2, true); // along the floor
    this.lampAt(x, y + 30, 800);
    this.fires.push({ x, y: y - 22, left: 260 });
  }

  step() {
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      const k = Math.min(1, f.left / 120);
      if (f.left % 2 === 0) {
        this.emit(this.light, {
          x: f.x + rand(-18, 18), y: f.y + rand(-4, 6), z: rand(-18, 18),
          vy: rand(0.6, 2), from: rand(14, 24) * k, to: 5, life: rand(14, 30),
          color: this.colours.fire, cool: this.colours.red, alpha: 0.6, drag: 0.97, gravity: -0.03,
        });
      }
      if (f.left % 9 === 0) {
        this.emit(this.smoke, {
          x: f.x + rand(-10, 10), y: f.y + 20, z: rand(-20, 10),
          vx: rand(-0.2, 0.5), vy: rand(0.9, 1.7), from: 16, to: rand(60, 100), life: rand(80, 130),
          color: this.colours.soot, alpha: 0.4 * k, drag: 0.99, rise: 16,
        });
      }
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
    this.lamp.intensity *= 0.86;
    if (this.lamp.intensity < 1) this.lamp.intensity = 0;
    // A fire still burning keeps a little light on the floor.
    const fire = this.fires[this.fires.length - 1];
    if (fire) this.lampAt(fire.x, fire.y + 40, 90 * Math.min(1, fire.left / 120) * (0.8 + Math.random() * 0.4));
  }

  draw(alpha = 1) {
    for (const sheet of this.sheets()) sheet.draw(alpha);
    for (const r of this.rings) this.size(r, r.age - 1 + alpha);
  }
}
