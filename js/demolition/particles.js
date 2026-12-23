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
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 6 : 5;
    scene.add(this.mesh);
    this.size = size;
    this.list = [];
  }

  add(p) {
    if (this.list.length >= this.size) this.list.shift();
    this.list.push(p);
    return p;
  }

  step() {
    let n = 0;
    for (const p of this.list) {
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
  }

  draw() {
    const { pos, shape, color } = this;
    this.list.forEach((p, i) => {
      const k = p.age / p.life;
      const grown = p.from + (p.to - p.from) * (1 - (1 - k) * (1 - k));
      pos.setXYZ(i, p.x, p.y, p.z);
      if (p.stretch) {
        const speed = Math.hypot(p.vx, p.vy);
        shape.setXYZ(i, grown + speed * p.stretch, grown, Math.atan2(p.vy, p.vx));
      } else shape.setXYZ(i, grown, grown, p.rot);
      const fade = Math.min(1, p.age / p.rise) * (1 - k) ** p.fade;
      const c = p.color;
      const to = p.cool;
      const t = to ? Math.min(1, k * 1.6) : 0;
      color.setXYZW(i, to ? c.r + (to.r - c.r) * t : c.r, to ? c.g + (to.g - c.g) * t : c.g, to ? c.b + (to.b - c.b) * t : c.b, p.alpha * fade);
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
    this.light = new Sheet(THREE, scene, mats.glow, 900, true);
    this.spark = new Sheet(THREE, scene, glow(THREE, 0.55), 700, true);
    const colour = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
    this.colours = {
      dust: colour(0xd8c4ae),
      concrete: colour(0xc9c2ba),
      brick: colour(0xd49a82),
      wood: colour(0xd9b98a),
      soot: colour(0x2c2628),
      fire: colour(0xffc45a, 3.2),
      ember: colour(0xff5a1a, 1.6),
      red: colour(0x7a1a06, 1.2),
      white: colour(0xfff2d8, 2.6),
      spark: colour(0xffd070, 3.5),
      blue: colour(0x7ec8ff, 2.6),
    };
    this.fires = []; // { x, y, left }
    this.rings = [];
    this.flashes = [];
    // One light that jumps to whatever just flashed brightest: a fixed count keeps shaders cached.
    this.lamp = new THREE.PointLight(0xffa040, 0, 700, 1);
    scene.add(this.lamp);
    this.ringGeo = new THREE.RingGeometry(0.86, 1, 48);
  }

  reset() {
    for (const s of [this.smoke, this.light, this.spark]) s.clear();
    for (const r of this.rings) this.scene.remove(r.mesh);
    this.rings = [];
    this.fires = [];
    this.lamp.intensity = 0;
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
        from: rand(22, 40),
        to: rand(70, 140),
        life: rand(46, 100),
        alpha: rand(0.35, 0.7),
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

  /** A thin expanding ring. */
  ring(x, y, from, to, life, color = 0xffffff, opacity = 0.8, flat = false) {
    const THREE = this.THREE;
    const mesh = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    mesh.position.set(x, y, 28);
    if (flat) mesh.rotation.x = -Math.PI / 2 + 0.12;
    mesh.scale.setScalar(from);
    this.scene.add(mesh);
    this.rings.push({ mesh, from, to, life, age: 0, opacity });
  }

  lampAt(x, y, power) {
    if (power < this.lamp.intensity) return;
    this.lamp.position.set(x, y, 80);
    this.lamp.intensity = power;
  }

  /** Where a fighter is struck: a flash, a spray of sparks and a ring, bigger the harder. */
  impact(x, y, strength, dir) {
    const k = Math.min(1.6, strength / 16);
    this.flash(x, y, 40 + 70 * k, this.colours.white, 5);
    this.sparks(x, y, Math.round(8 + 22 * k), 7 + 9 * k, { dir, spread: 1.1 });
    this.sparks(x, y, Math.round(4 + 8 * k), 4 + 4 * k);
    this.ring(x, y, 12, 34 + 56 * k, 11, 0xfff0d0, 0.28);
    if (k > 0.75) this.lampAt(x, y, 220 * k);
  }

  explosion(x, y) {
    const c = this.colours;
    this.flash(x, y, 340, c.fire, 9);
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rand(0.5, 9);
      this.emit(this.light, {
        x: x + Math.cos(a) * 14, y: y + Math.sin(a) * 14, z: rand(-30, 40),
        vx: Math.cos(a) * s, vy: Math.abs(Math.sin(a)) * s * 0.9 + 0.5, vz: rand(-2, 3),
        from: rand(20, 40), to: rand(70, 130), life: rand(16, 42),
        color: c.fire, cool: c.red, alpha: 0.48, drag: 0.88, gravity: -0.12, rise: 1,
      });
    }
    for (let i = 0; i < 34; i++) {
      this.emit(this.smoke, {
        x: x + rand(-36, 36), y: y + rand(-10, 60), z: rand(-40, 30),
        vx: rand(-2.4, 2.4), vy: rand(0.4, 4), vz: rand(-1, 1),
        from: rand(30, 50), to: rand(100, 190), life: rand(70, 150),
        color: c.soot, alpha: rand(0.45, 0.8), drag: 0.95, gravity: -0.03, rise: 9,
      });
    }
    this.sparks(x, y, 70, 17, { life: 46, size: 3.6 });
    this.ring(x, y, 20, 250, 18, 0xffd9a0, 0.42);
    this.ring(x, y - 20, 30, 300, 24, 0xffa860, 0.24, true);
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
    this.smoke.step();
    this.light.step();
    this.spark.step();
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      if (++r.age >= r.life) {
        this.scene.remove(r.mesh);
        r.mesh.material.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const k = r.age / r.life;
      r.mesh.scale.setScalar(r.from + (r.to - r.from) * (1 - (1 - k) * (1 - k) * (1 - k)));
      r.mesh.material.opacity = r.opacity * (1 - k) * (1 - k);
    }
    this.lamp.intensity *= 0.86;
    if (this.lamp.intensity < 1) this.lamp.intensity = 0;
    // A fire still burning keeps a little light on the floor.
    const fire = this.fires[this.fires.length - 1];
    if (fire) this.lampAt(fire.x, fire.y + 40, 90 * Math.min(1, fire.left / 120) * (0.8 + Math.random() * 0.4));
  }

  draw() {
    this.smoke.draw();
    this.light.draw();
    this.spark.draw();
  }
}
