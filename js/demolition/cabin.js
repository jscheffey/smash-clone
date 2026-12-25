// The portable toilet as it looks (loo.js has the rules): lowered on a hook and four slings, rocking on
// its skids and its door swinging when it is hit, and bursting into its panels, a sheet of blue water and
// a flutter of paper. Whoever is close goes blue for a while (fighters.js). Cosmetic: reads the game.
import { box, fuse, mesh } from './geo.js';
import { LOO } from './loo.js';
import { seeded } from './textures.js';

const { w: W, h: H } = LOO;
const D = 54;
const Z = -21; // its front a little nearer the camera than the line they fight on, so that nobody's head is lost in it
const SHELL = H - 18; // the walls, between the skids and the roof
const DOOR = { w: W - 15, h: SHELL - 9 };
const HOOK = 46; // the hook above its roof
const PAPERS = 16;
export const BLUE = 0x1c6dff;
const SPLASH = 120; // wu from the middle of it that somebody gets wet

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);

/** Moulded plastic: a little uneven, mud thrown up from the bottom, scuffs. `mark` paints on top. */
function plastic(THREE, seed, base, mark = null) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const g = canvas.getContext('2d');
  const R = seeded(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '0,20,50'},${0.02 + R() * 0.04})`;
    g.fillRect(R() * 128, R() * 256, 2 + R() * 26, 1 + R() * 3);
  }
  mark?.(g);
  const mud = g.createLinearGradient(0, 256, 0, 168);
  mud.addColorStop(0, 'rgba(70,52,40,0.75)');
  mud.addColorStop(1, 'rgba(70,52,40,0)');
  g.fillStyle = mud;
  g.fillRect(0, 168, 128, 88);
  for (let i = 0; i < 46; i++) {
    g.fillStyle = `rgba(74,54,40,${0.2 + R() * 0.4})`;
    g.beginPath();
    g.arc(R() * 128, 256 - R() * R() * 110, 0.8 + R() * 3, 0, 7);
    g.fill();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.42, metalness: 0 });
}

/** The sign on the door: a plain figure on a white plate. */
function sign(g) {
  g.fillStyle = '#f3f6f8';
  g.beginPath();
  g.roundRect(40, 60, 48, 66, 7);
  g.fill();
  g.fillStyle = '#17507f';
  g.beginPath();
  g.arc(64, 75, 6, 0, 7);
  g.fill();
  g.beginPath();
  g.roundRect(55, 83, 18, 20, 4);
  g.fill();
  g.fillRect(57, 100, 6, 19);
  g.fillRect(65, 100, 6, 19);
}

/** A spring that rocks and settles. */
class Rock {
  constructor(stiff, damp) {
    [this.stiff, this.damp] = [stiff, damp];
    this.x = this.v = this.was = 0;
  }

  step(to = 0) {
    this.was = this.x;
    this.v = (this.v + (to - this.x) * this.stiff) * this.damp;
    this.x += this.v;
  }

  at(alpha) {
    return lerp(this.was, this.x, alpha);
  }
}

/** An irregular round patch, radius about 1. */
function patch(THREE, seed) {
  const R = seeded(seed);
  const lobes = Array.from({ length: 5 }, (_, i) => [2 + i, R() * 0.16, R() * 6.3]);
  const shape = new THREE.Shape();
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const r = 0.84 + lobes.reduce((sum, [n, k, p]) => sum + (k / n) * 2 * Math.sin(a * n + p), 0);
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ShapeGeometry(shape);
}

export class Cabin {
  constructor(THREE, mats, scene) {
    this.THREE = THREE;
    this.scene = scene;
    const blue = plastic(THREE, 71, '#1f8fd6');
    const door = plastic(THREE, 72, '#2aa0e6', sign);
    const white = new THREE.MeshStandardMaterial({ color: 0xf2f4f2, roughness: 0.45, emissive: 0xfff0c8, emissiveIntensity: 0.1 });
    this.roofing = white;
    this.latch = new THREE.MeshStandardMaterial({ color: 0x300404, emissive: 0xff2010, emissiveIntensity: 1.1, roughness: 0.6 });
    const part = (...children) => {
      const g = new THREE.Group();
      g.add(...children);
      return g;
    };
    const mid = -H / 2 + 7 + SHELL / 2;
    const ribbed = (across, along) => {
      // `along`: 'x' for the back, 'z' for a side.
      const bits = [along === 'z' ? box(THREE, 3, SHELL, across, blue, 0, 0, 0) : box(THREE, across, SHELL, 3, blue, 0, 0, 0)];
      const n = Math.floor(across / 11);
      for (let i = 0; i < n; i++) {
        const at = (i - (n - 1) / 2) * (across / n);
        bits.push(along === 'z' ? box(THREE, 5.4, SHELL - 12, 4, blue, 0, 0, at) : box(THREE, 4, SHELL - 12, 5.4, blue, at, 0, 0));
      }
      return part(...bits);
    };
    const post = (x, z) => mesh(THREE, new THREE.CylinderGeometry(3.4, 3.4, SHELL + 3, 10), blue, x, 0, z);
    const arch = new THREE.Shape();
    arch.moveTo(-W / 2 - 3, 0);
    arch.lineTo(-W / 2 - 3, 4);
    arch.quadraticCurveTo(0, 17, W / 2 + 3, 4);
    arch.lineTo(W / 2 + 3, 0);
    const vault = new THREE.ExtrudeGeometry(arch, { depth: D + 4, bevelEnabled: true, bevelThickness: 1.2, bevelSize: 1.2, bevelSegments: 2 });
    vault.translate(0, -6, -(D + 4) / 2);
    const slats = Array.from({ length: 4 }, (_, i) => box(THREE, DOOR.w - 16, 1.6, 1.4, mats.black, 0, DOOR.h / 2 - 7 - i * 3.6, 2.2));
    const face = mesh(THREE, new THREE.PlaneGeometry(DOOR.w - 2, DOOR.h - 2), door, 0, 0, 1.65, { cast: false });
    const handle = box(THREE, 2.4, 9, 3, mats.steelGrey, DOOR.w / 2 - 5, -2, 3);
    const bolt = mesh(THREE, new THREE.CylinderGeometry(2.6, 2.6, 1.4, 14), this.latch, DOOR.w / 2 - 5, 8, 2.4, { cast: false });
    bolt.rotation.x = Math.PI / 2;
    const L = -W / 2 + 3;
    // name → { o: its group, at: where it sits, size: of its collider once it is loose }
    this.parts = {
      skids: { o: part(box(THREE, W + 5, 5, 9, mats.black, 0, 0, D / 2 - 6), box(THREE, W + 5, 5, 9, mats.black, 0, 0, -D / 2 + 6), box(THREE, W, 4, D, mats.black, 0, 2, 0)), at: [0, -H / 2 + 3, 0], size: [W, 6, D] },
      left: { o: part(ribbed(D - 8, 'z'), post(0, D / 2 - 3.4), post(0, -D / 2 + 3.4)), at: [L, mid, 0], size: [6, SHELL, D] },
      right: { o: part(ribbed(D - 8, 'z'), post(0, D / 2 - 3.4), post(0, -D / 2 + 3.4)), at: [-L, mid, 0], size: [6, SHELL, D] },
      back: { o: ribbed(W - 10, 'x'), at: [0, mid, -D / 2 + 4], size: [W - 8, SHELL, 5] },
      lintel: { o: part(box(THREE, W - 8, 8, 4, blue, 0, 0, 0)), at: [0, mid + SHELL / 2 - 4, D / 2 - 4], size: [W - 8, 8, 4] },
      door: { o: part(box(THREE, DOOR.w, DOOR.h, 3, blue, 0, 0, 0), face, handle, bolt, ...slats), at: [0, mid - 4, D / 2 - 3], size: [DOOR.w, DOOR.h, 4] },
      roof: { o: part(mesh(THREE, vault, white)), at: [0, H / 2 - 6, 0], size: [W + 6, 12, D + 6] },
      vent: { o: part(mesh(THREE, new THREE.CylinderGeometry(2.6, 2.6, 26, 10), mats.black), mesh(THREE, new THREE.CylinderGeometry(4.2, 4.2, 3, 10), mats.black, 0, 14, 0)), at: [-W / 2 + 11, H / 2 + 6, -D / 2 + 10], size: [6, 28, 6] },
    };
    this.body = new THREE.Group();
    // (It rocks about the edge it stands on: everything is hung from its middle, moved in draw().)
    for (const p of Object.values(this.parts)) {
      fuse(THREE, p.o);
      p.o.position.set(...p.at);
      this.body.add(p.o);
    }
    this.rig = new THREE.Group();
    const line = () => {
      const m = mesh(THREE, new THREE.CylinderGeometry(1.1, 1.1, 1, 6), mats.black);
      this.rig.add(m);
      return m;
    };
    this.cable = line();
    this.slings = [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z]) => ({ m: line(), x: (x * W) / 2, z: (z * D) / 2 }));
    this.block = box(THREE, 13, 15, 10, mats.steelYellow, 0, 0, 0);
    this.rig.add(this.block);
    this.mark = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: mats.glow, color: 0x000000, transparent: true, depthWrite: false }));
    this.mark.rotation.x = -Math.PI / 2;
    this.mark.renderOrder = 1;
    this.pool = new THREE.Mesh(patch(THREE, 5), new THREE.MeshStandardMaterial({ color: 0x0a3db8, emissive: 0x0b38c0, emissiveIntensity: 0.4, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    this.pool.rotation.x = -Math.PI / 2;
    this.pool.renderOrder = 1;
    this.pool.receiveShadow = true;
    this.paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(9, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide }), PAPERS);
    this.paper.frustumCulled = false;
    this.paper.castShadow = true;
    scene.add(this.body, this.rig, this.mark, this.pool, this.paper);
    this.up = new THREE.Vector3(0, 1, 0);
    this.o = new THREE.Object3D();
    this.lean = new Rock(0.09, 0.87);
    this.ajar = new Rock(0.05, 0.9);
    this.squash = new Rock(0.22, 0.74);
    this.reset();
  }

  reset() {
    for (const s of [this.lean, this.ajar, this.squash]) s.x = s.v = s.was = 0;
    this.y = this.wasY = 0;
    this.sheets = [];
    this.wet = null; // { x, y, age }: the puddle
    this.shown = null;
  }

  /** Something hit it, going `vx`. */
  knock(vx, amount = 10) {
    const k = clamp(amount / 14, 0.3, 1.3);
    this.lean.v += (Math.sign(vx) || 1) * 0.034 * k;
    this.ajar.v += 0.16 * k;
  }

  land() {
    this.squash.v -= 0.09;
    this.lean.v += rand(-0.01, 0.01);
    this.ajar.v += 0.06;
  }

  step(game) {
    const l = game.site.loo;
    if (l.n !== this.shown) {
      this.shown = l.n;
      this.wasY = l.y;
      for (const s of [this.lean, this.ajar, this.squash]) s.x = s.v = s.was = 0;
    } else this.wasY = this.y;
    this.y = l.y;
    // The worse for wear, it no longer stands quite straight, nor its door shut.
    const worn = l.state === 'stands' ? 1 - l.hp / LOO.hp : 0;
    this.lean.step(worn * 0.035);
    this.ajar.step(worn > 0.3 ? 0.5 * worn : 0);
    if (this.ajar.x < 0) {
      this.ajar.x = 0;
      this.ajar.v *= -0.4;
    }
    this.squash.step();
    for (const s of this.sheets) {
      Object.assign(s, { wx: s.x, wy: s.y, wz: s.z, wa: s.a });
      s.age++;
      s.vx = s.vx * 0.94 + Math.sin(s.age * 0.13 + s.phase) * 0.22;
      s.vy = s.landed ? 0 : Math.max(-1.7, s.vy * 0.95 - 0.16);
      s.vz *= 0.95;
      if (!s.landed) {
        s.x += s.vx;
        s.y += s.vy;
        s.z += s.vz;
        s.a += 0.09 + s.vx * 0.05;
        if (s.y < s.floor + 1 && s.vy < 0) s.landed = true;
      }
    }
    this.sheets = this.sheets.filter((s) => s.age < s.life);
    if (this.wet && ++this.wet.age > 560) this.wet = null;
  }

  /** It bursts: panels everywhere, the water, the paper. Returns how wet each fighter gets: { id: 0..1 }. */
  burst(e, game, debris, particles) {
    const x = (e.rect.left + e.rect.right) / 2;
    const y = -(e.rect.top + e.rect.bottom) / 2;
    const vx = e.vx ?? 0;
    for (const [name, p] of Object.entries(this.parts)) {
      const at = [x + p.at[0], y + p.at[1], Z + p.at[2]];
      const vel = debris.fling(e, ...at, 6);
      // Out from the middle, and slower than whoever went through it, who has to be seen coming out.
      vel[0] = vel[0] * 0.55 + p.at[0] * 0.12;
      vel[1] = vel[1] * 0.4 + (name === 'roof' || name === 'vent' ? 10 + Math.random() * 4 : 2);
      vel[2] += Math.sign(p.at[2]) * (3 + Math.random() * 3);
      const piece = p.o.clone();
      piece.rotation.set(0, 0, 0);
      debris.spawn({ mesh: piece, size: p.size, at, vel, spin: [rand(-5, 5), rand(-4, 4), -Math.sign(vx || 1) * rand(2, 7)] });
    }
    const colour = new this.THREE.Color(BLUE);
    const pale = new this.THREE.Color(0x9cc8ff);
    const deep = new this.THREE.Color(0x0b3fd0);
    // The tank going up, thrown on the way the blow went.
    for (let i = 0; i < 110; i++) {
      const a = Math.PI / 2 - clamp(vx / 26, -0.7, 0.7) + rand(-0.75, 0.75);
      const s = rand(4, 17);
      // (Drops are solid colour; a few glints among them are light.)
      const glint = i % 6 === 0;
      particles.emit(glint ? particles.spark : particles.smoke, {
        x: x + rand(-20, 20), y: y - 26 + rand(-18, 22), z: rand(-16, 34), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(-2, 3),
        from: glint ? rand(4, 8) : rand(7, 19), to: glint ? 2 : 5, life: rand(26, 54), alpha: 1, color: glint ? pale : i % 3 ? colour : deep, drag: 0.965, gravity: 0.46, stretch: glint ? 0.75 : 0, rise: 1, fade: 0.35,
      });
    }
    for (let i = 0; i < 16; i++) {
      particles.emit(particles.smoke, {
        x: x + rand(-26, 26), y: y + rand(-46, 10), z: rand(-20, 40), vx: vx * 0.12 + rand(-3, 3), vy: rand(0.5, 4), vz: rand(-1, 1.5),
        from: rand(14, 26), to: rand(46, 84), life: rand(18, 38), alpha: rand(0.35, 0.6), color: i % 3 ? colour : pale, drag: 0.92, gravity: 0.05, rise: 2,
      });
    }
    particles.ring(x, -e.rect.bottom + 4, 16, 130, 20, BLUE, 0.6, true);
    const floor = -e.rect.bottom;
    this.wet = { x, y: floor, age: 0 };
    for (let i = 0; i < PAPERS; i++) {
      this.sheets.push({ x: x + rand(-14, 14), y: y + rand(-10, 30), z: rand(-24, 34), vx: vx * 0.3 + rand(-5, 5), vy: rand(3, 10), vz: rand(-1.4, 1.8), a: rand(0, 6), phase: rand(0, 6), tilt: rand(-0.6, 0.6), age: 0, life: rand(190, 330), floor, landed: false });
    }
    if (this.sheets.length > PAPERS) this.sheets = this.sheets.slice(-PAPERS);
    const wet = {};
    for (const f of game.fighters) {
      if (f.out) continue;
      const d = Math.hypot(f.x - x, f.y - f.p.ecbHeight / 2 + y);
      if (d < SPLASH) wet[f.id] = clamp(1.5 - d / SPLASH, 0.5, 1);
    }
    return wet;
  }

  string(m, x0, y0, z0, x1, y1, z1) {
    const run = new this.THREE.Vector3(x1 - x0, y1 - y0, z1 - z0);
    const length = run.length();
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.scale.set(1, length, 1);
    m.quaternion.setFromUnitVectors(this.up, run.normalize());
  }

  /** `night`: 0..1, its roof light shows as it gets dark, until it is knocked over. */
  draw(game, alpha, t, night = 0) {
    const l = game.site.loo;
    const up = l.state !== 'gone';
    this.body.visible = up;
    this.roofing.emissiveIntensity = up ? 0.08 + 0.34 * night : 0;
    const hung = l.state === 'lowering';
    this.rig.visible = this.mark.visible = hung;
    if (up) {
      const y = -lerp(this.wasY, this.y, alpha);
      const { body } = this;
      const high = hung ? clamp(y / 90, 0, 1) : 0;
      const a = this.lean.at(alpha) + Math.sin(t * 0.045) * 0.05 * high;
      const s = this.squash.at(alpha);
      // About the bottom edge it tips over, or its hook while it hangs.
      const pivot = hung ? [0, H / 2 + HOOK] : [a > 0 ? W / 2 : -W / 2, -H / 2];
      const [c, n] = [Math.cos(-a), Math.sin(-a)];
      body.rotation.z = -a;
      body.scale.set(1 - s * 0.4, 1 + s, 1 - s * 0.4);
      body.position.set(l.x + pivot[0] - (pivot[0] * c - pivot[1] * n), y + H / 2 + pivot[1] - (pivot[0] * n + pivot[1] * c), Z);
      const door = this.parts.door;
      const open = this.ajar.at(alpha);
      door.o.rotation.y = -open;
      door.o.position.set(door.at[0] - DOOR.w / 2 + (Math.cos(open) * DOOR.w) / 2, door.at[1], door.at[2] + (Math.sin(open) * DOOR.w) / 2);
      if (hung) {
        const hook = y + H + HOOK;
        body.updateMatrix();
        const corner = new this.THREE.Vector3();
        for (const g of this.slings) {
          corner.set(g.x, H / 2 - 4, g.z).applyMatrix4(body.matrix);
          this.string(g.m, corner.x, corner.y, corner.z, l.x, hook, Z);
        }
        this.block.position.set(l.x, hook + 5, Z);
        this.string(this.cable, l.x, hook + 10, Z, l.x, 1000, Z);
        // Where it will come down, darker as it does.
        let floor = Infinity;
        for (const q of game.stage.solids) if (l.x > q.left && l.x < q.right && q.top >= l.y - 1) floor = Math.min(floor, q.top);
        const near = clamp(1 - (floor - l.y) / 640, 0, 1);
        this.mark.visible = floor < 1e6;
        this.mark.position.set(l.x, -floor + 1.4, Z + 8);
        this.mark.scale.set(W * (2.6 - near), D * (2.6 - near), 1);
        this.mark.material.opacity = 0.25 + 0.6 * near;
      }
    }
    this.pool.visible = !!this.wet;
    if (this.wet) {
      const { x, y, age } = this.wet;
      const k = 1 - (1 - clamp((age + alpha) / 26, 0, 1)) ** 3;
      this.pool.visible = game.stage.solids.some((q) => Math.abs(q.top + y) < 1 && x > q.left && x < q.right);
      this.pool.position.set(x, y + 0.7, -4);
      this.pool.scale.set(74 * k, 34 * k, 1);
      this.pool.material.opacity = 0.88 * clamp((560 - age) / 200, 0, 1);
    }
    const { o } = this;
    this.paper.count = this.sheets.length;
    this.sheets.forEach((s, i) => {
      const flat = s.landed ? 1 : 0;
      const age = s.age - 1 + alpha;
      const a = lerp(s.wa ?? s.a, s.a, alpha);
      o.position.set(lerp(s.wx ?? s.x, s.x, alpha), lerp(s.wy ?? s.y, s.y, alpha) + (flat ? 0.8 : 0), lerp(s.wz ?? s.z, s.z, alpha));
      o.rotation.set(flat ? -Math.PI / 2 : Math.sin(age * 0.11 + s.phase) * 1.2, flat ? 0 : s.tilt, flat ? a : a * 0.6);
      o.scale.setScalar(clamp((s.life - age) / 24, 0, 1));
      o.updateMatrix();
      this.paper.setMatrixAt(i, o.matrix);
    });
    this.paper.instanceMatrix.needsUpdate = true;
  }
}
