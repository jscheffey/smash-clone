// The escape slide as it looks (slide.js has the rules): the red box on the hood, and the slide itself,
// fat tubes stacked two to a side with a grey run between them, bent afresh every frame: it whips out, wobbles,
// dents and springs back where it is landed on, and at the end sags to the ground. Cosmetic only.
import { box, fuse, mesh } from '../demolition/geo.js';
import { GATE } from './gate.js';
import { SLIDE } from './slide.js';

const N = 22; // lengths it is bent in
const ROUND = 10; // sides of a tube
const FAT = 14; // a tube's radius
const SIDES = [-64, 8]; // their z: the fighters go by in front
const TUBES = SIDES.flatMap((z) => [{ z, low: 0.3, colour: 0xffbf2e, band: 0xd98a12 }, { z, low: 1.95, colour: 0xc9ced8, band: 0x9aa3b2 }]); // `low`: how far under the surface, in radii
const { top, foot } = SLIDE;
const LONG = Math.sqrt((foot.x - top.x) ** 2 + (foot.y - top.y) ** 2);
const SLOPE = Math.atan2(-(foot.y - top.y), foot.x - top.x);
const GROUND = -GATE.apron.top;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** A strip or tube of N lengths by `sides` that is given its points each frame. */
function bendy(THREE, material, sides, colour) {
  const g = new THREE.BufferGeometry();
  const count = (N + 1) * (sides + 1);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const colours = new Float32Array(count * 3);
  const index = [];
  const c = new THREE.Color();
  for (let i = 0; i <= N; i++) {
    for (let j = 0; j <= sides; j++) {
      c.set(colour(i, j)).toArray(colours, (i * (sides + 1) + j) * 3);
      if (i === N || j === sides) continue;
      const a = i * (sides + 1) + j;
      const b = a + sides + 1;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  g.setIndex(index);
  const m = new THREE.Mesh(g, material);
  m.frustumCulled = false;
  m.castShadow = m.receiveShadow = true;
  return m;
}

export class Chute {
  constructor(THREE, scene, jet) {
    this.THREE = THREE;
    const std = (o) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, ...o });
    const rubber = std({ roughness: 0.42 });
    this.group = new THREE.Group();
    this.tubes = TUBES.map(({ z, low, colour, band }) => {
      const m = bendy(THREE, rubber, ROUND, (i) => (i < 2 || i > N - 2 ? 0xff5a2a : i % 5 === 0 ? band : colour));
      Object.assign(m.userData, { z, low });
      this.group.add(m);
      return m;
    });
    this.run = bendy(THREE, std({ roughness: 0.6 }), 4, (i, j) => (j === 2 ? 0x2c3340 : i % 2 ? 0xc6ccd6 : 0xb4bbc7));
    this.group.add(this.run);
    scene.add(this.group);

    // The box stands on the hood, and stays with the jet.
    const at = SLIDE.box;
    const [w, h] = [at.right - at.left, at.bottom - at.top];
    const red = new THREE.MeshStandardMaterial({ color: 0xd8262a, roughness: 0.4 });
    const pale = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.5 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1d2430, roughness: 0.6 });
    this.lamp = new THREE.MeshStandardMaterial({ color: 0x04200c, emissive: 0x2dff6a, emissiveIntensity: 0 });
    const g = (this.box = new THREE.Group());
    g.position.set((at.left + at.right) / 2, -at.bottom, -8);
    g.add(box(THREE, 8, h - 34, 8, dark, 0, (h - 34) / 2, 0));
    g.add(box(THREE, w + 6, 3, 22, dark, 0, 1.5, 0));
    g.add(box(THREE, w, 34, 18, red, 0, h - 17, 0));
    g.add(box(THREE, w + 3, 4, 21, pale, 0, h - 1, 0));
    g.add(box(THREE, w - 7, 15, 1.4, pale, 0, h - 23, 9.4, { cast: false }));
    // The picture on it: a slope and an arrow going down it.
    const slope = box(THREE, 15, 2.2, 1, red, 0, h - 24, 10.4, { cast: false });
    slope.rotation.z = -0.62;
    g.add(slope);
    g.add(mesh(THREE, new THREE.SphereGeometry(5, 16, 12), this.lamp, 0, h + 5, 0, { cast: false }));
    this.lever = new THREE.Group();
    this.lever.position.set(-w / 2 - 1, h - 14, 2);
    this.lever.add(box(THREE, 3, 20, 4, pale, -2, 8, 0), mesh(THREE, new THREE.SphereGeometry(4, 12, 10), dark, -2, 19, 0));
    g.add(this.lever);
    fuse(THREE, g, [this.lever]);
    jet.add(g);
    this.p = new THREE.Vector3();
    this.reset();
  }

  reset() {
    this.group.visible = false;
    this.dents = []; // { s, x, v }: springs along it
    this.wave = 0; // how hard all of it still shakes
    this.pull = this.pullWas = 0;
    this.sagT = 0;
  }

  /** Landed on at `x` by something going `strength`. */
  dent(x, strength) {
    this.dents.push({ s: clamp((x - top.x) / (foot.x - top.x), 0.04, 0.96), x: 0, was: 0, v: -clamp(strength, 4, 22) * 0.55 });
    if (this.dents.length > 5) this.dents.shift();
    this.wave = Math.min(1, this.wave + 0.25);
  }

  step(game) {
    const s = game.site.slide;
    this.pullWas = this.pull;
    this.pull += ((s.mode === 'packed' ? 0 : 1) - this.pull) * 0.4;
    if (s.mode === 'blow') this.wave = 1;
    this.wave *= 0.965;
    for (const d of this.dents) {
      d.was = d.x;
      d.v = (d.v - 0.055 * d.x) * 0.9;
      d.x += d.v;
    }
  }

  /** Points of its middle line, bent as it is now: fills this.line with { x, y, nx, ny, fat }. */
  bend(s, t, gone, up) {
    const out = s.mode === 'blow' ? clamp((s.t + t) / SLIDE.blow, 0.02, 1) : 1;
    const air = s.mode === 'flat' ? 1 - clamp((s.t + t) / 55, 0, 1) : 1;
    const ease = 1 - (1 - out) * (1 - out);
    const clock = this.clock;
    const line = [];
    for (let i = 0; i <= N; i++) {
      const k = i / N;
      // It shoots straight out first, and drops onto the ground as it fills.
      const a = SLOPE * (0.25 + 0.75 * ease) + (1 - ease) * 0.5 * Math.sin(k * 5 - out * 9);
      const l = LONG * out * k;
      let x = top.x + Math.cos(a) * l;
      let y = -top.y + Math.sin(a) * l;
      let off = Math.sin(k * Math.PI) * (this.wave * 7 * Math.sin(clock * 0.75 + k * 7));
      for (const d of this.dents) {
        const near = 1 - Math.abs(k - d.s) / 0.24;
        if (near > 0) off += (d.was + (d.x - d.was) * t) * near * near * (3 - 2 * near);
      }
      x -= Math.sin(a) * off;
      y += Math.cos(a) * off;
      if (air < 1) {
        // The air goes: it folds down onto the apron.
        const low = GROUND + 3 + 4 * Math.abs(Math.sin(i * 1.7));
        y += (low - y) * (1 - air) * (1 - air);
        x += Math.sin(i * 2.1) * 5 * (1 - air);
      }
      line.push({ x: x - gone, y: Math.max(y, GROUND + 2) - up * (s.mode === 'flat' ? 1 : 0), fat: FAT * (0.3 + 0.7 * air) * (0.55 + 0.45 * Math.min(1, out * 1.6)) });
    }
    line.forEach((p, i) => {
      const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(N, i + 1)]];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      p.nx = -dy / d;
      p.ny = dx / d;
    });
    return line;
  }

  draw(game, alpha, { gone, up }) {
    const s = game.site.slide;
    const t = game.frame + alpha;
    this.clock = t;
    this.lamp.emissiveIntensity = s.ready ? 3 + 1.2 * Math.sin(t * 0.13) : 0;
    this.lever.rotation.z = -0.35 + 2.3 * (this.pullWas + (this.pull - this.pullWas) * alpha);
    this.group.visible = s.mode !== 'packed' && gone < 1700;
    if (!this.group.visible) return;
    // (Once the jet moves it is the airport's: left lying where it fell.)
    const line = this.bend(s, s.mode === 'out' ? alpha : alpha - 1, gone, up);
    for (const tube of this.tubes) {
      const at = tube.geometry.attributes.position;
      line.forEach((p, i) => {
        const r = p.fat * (i === 0 || i === N ? 0.2 : 1 + 0.07 * Math.cos(i * Math.PI));
        const low = p.fat * tube.userData.low;
        for (let j = 0; j <= ROUND; j++) {
          const a = (j / ROUND) * Math.PI * 2;
          const c = Math.cos(a) * r;
          at.setXYZ(i * (ROUND + 1) + j, p.x + p.nx * (c - low), p.y + p.ny * (c - low), tube.userData.z + Math.sin(a) * r);
        }
      });
      at.needsUpdate = true;
      tube.geometry.computeVertexNormals();
    }
    const at = this.run.geometry.attributes.position;
    line.forEach((p, i) => {
      for (let j = 0; j <= 4; j++) {
        const low = p.fat * (0.5 + (j === 2 ? 0.25 : 0));
        at.setXYZ(i * 5 + j, p.x - p.nx * low, p.y - p.ny * low, SIDES[0] + ((SIDES[1] - SIDES[0]) * j) / 4);
      }
    });
    at.needsUpdate = true;
    this.run.geometry.computeVertexNormals();
  }
}
