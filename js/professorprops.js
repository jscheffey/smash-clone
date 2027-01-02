// What the Professor's skinned mesh can't do: both fists brought to where the poses say,
// what he fights with (erasers, a pendulum, a light bulb, moons, a violin and its bow, papers, chalk,
// a pile of books and a box that ticks) and his hair, which has a joint of its own and grows and crackles as it charges.
// In model units, unless it says otherwise. Cosmetic: it only reads the fighter.
import { writtenFrame } from './retime.js';
import { HandReach, STRETCH } from './handreach.js';
import { dressPlain } from './materials3d.js';
import { steamTexture } from './napoleonprops.js';
import { Static } from './professorstatic.js';
import { BOX, SealedBox } from './superprops3d.js';
import { boxGrowth, boxTicks } from './supers.js';

const PI = Math.PI;
const TAU = PI * 2;
const HAIR = [1, 1.09, 1.2, 1.36]; // how big it is with 0, 1, 2 and 3 different attacks landed
const CHAIN = 0.9;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (k) => k * k * (3 - 2 * k);
/** A number from −1 to 1 that looks random and is always the same for the same `n`. */
const odd = (n) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};
/** The pendulum's angle at each frame of the Pendulum: 0 hangs down, π/2 out in front, π overhead. */
const SWING = [[0, 0.3], [4, 2.2], [7, 3.0], [12, 1.7], [14, 1.05], [17, 0], [20, -1.35], [22, -1.6], [27, -0.7], [33, 0.35], [38, 0]];

/** A jagged spark along `points` ([x, y, z]…): a flat ribbon whose places are reset by strike(). */
class Spark {
  constructor(THREE, mat, parent, joints = 9) {
    this.n = joints;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(joints * 6), 3));
    const index = [];
    for (let i = 0; i < joints - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geo.setIndex(index);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  /** From `a` to `b`, `wild` off the straight line, `w` thick in the middle; `seed` picks its shape. */
  strike(a, b, wild, w, seed) {
    const p = this.mesh.geometry.getAttribute('position');
    const d = [b[0] - a[0], b[1] - a[1]];
    const l = Math.sqrt(d[0] * d[0] + d[1] * d[1]) || 1;
    const [nx, ny] = [-d[1] / l, d[0] / l];
    for (let i = 0; i < this.n; i++) {
      const k = i / (this.n - 1);
      const off = Math.sin(k * PI) ** 0.6 * wild * odd(seed + i * 7.3);
      const half = w * (0.25 + Math.sin(k * PI)) * 0.5;
      const [x, y, z] = [a[0] + d[0] * k + nx * off, a[1] + d[1] * k + ny * off, a[2] + (b[2] - a[2]) * k];
      p.setXYZ(i * 2, x + nx * half, y + ny * half, z);
      p.setXYZ(i * 2 + 1, x - nx * half, y - ny * half, z);
    }
    p.needsUpdate = true;
    this.mesh.visible = true;
  }
}

export class ProfessorProps extends HandReach {
  constructor(THREE, model, { json, accessor }) {
    super(THREE, model, json.extras.hands);
    this.mats = [];
    this.time = 0;
    this.big = 1; // his hair, and how fast that is changing
    this.growing = 0;
    this.load = 1;
    this.fist = { R: new THREE.Vector3(), L: new THREE.Vector3() };
    this.aims = { R: new THREE.Vector3(1, 0, 0), L: new THREE.Vector3(1, 0, 0) };
    const std = (color, o = {}) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...o });
      this.mats.push(m);
      return m;
    };
    const solid = (geo, mat, parent, at) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      if (at) m.position.set(...at);
      parent.add(m);
      return m;
    };
    this.std = std;
    this.solid = solid;
    // Things that aren't in a hand: model units, from between his feet.
    this.air = new THREE.Group();
    this.air.scale.setScalar(model.unit);
    model.spin.add(this.air);
    const glow = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
    this.blue = glow(0x9fd8ff);

    const made = (color, kind) => dressPlain(THREE, std(color), kind, { along: [1, 0, 0] });
    const [felt, wood, brass, varnish] = [made(0x3c4250, 'wool'), made(0xb98652, 'wood'), made(0xe0ac3c, 'gold'), made(0x9c4a22, 'wood')];
    const black = std(0x23202a, { roughness: 0.4 });
    const paper = std(0xfbf8ee, { side: THREE.DoubleSide, roughness: 0.9 });
    const steel = std(0xcfd6e2, { metalness: 0.7, roughness: 0.3 });

    // In his fists: each along +x from the middle of it.
    const held = (S, build) => {
      const g = new THREE.Group();
      build(g);
      g.visible = false;
      model.bones[`hand${S}`].add(g);
      return { g, S };
    };
    const eraser = (g) => {
      solid(new THREE.BoxGeometry(0.3, 0.12, 0.09), wood, g, [0.04, 0, 0]);
      solid(new THREE.BoxGeometry(0.3, 0.13, 0.08), felt, g, [0.04, 0, 0.08]);
    };
    const bow = (g) => {
      const stick = new THREE.CatmullRomCurve3([[-0.12, 0], [0.4, 0.035], [0.9, 0.03], [1.38, 0.0]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
      solid(new THREE.TubeGeometry(stick, 20, 0.018, 8), varnish, g);
      solid(new THREE.BoxGeometry(1.4, 0.012, 0.03), paper, g, [0.65, -0.055, 0]);
      solid(new THREE.BoxGeometry(0.12, 0.07, 0.04), black, g, [-0.01, -0.03, 0]);
      solid(new THREE.BoxGeometry(0.05, 0.08, 0.035), varnish, g, [1.36, -0.025, 0]);
      const tip = new THREE.Object3D();
      tip.position.set(1.38, 0, 0);
      g.add(tip);
      this.tip ??= tip; // the first one built is the one he fences with
    };
    this.held = {
      erasers: [held('R', eraser), held('L', eraser)],
      bow: [held('R', bow)],
      violin: [held('R', bow), held('L', (g) => {
        // Its neck in his fist, its body back under his chin.
        const body = new THREE.Group();
        g.add(body);
        for (const [x, r, w] of [[-0.62, 0.17, 1], [-0.36, 0.135, 1]]) {
          const c = solid(new THREE.CylinderGeometry(r, r, 0.08, 28), varnish, body, [x, 0.03, 0]);
          c.scale.x = w;
        }
        solid(new THREE.BoxGeometry(0.22, 0.08, 0.17), varnish, body, [-0.49, 0.03, 0]);
        solid(new THREE.BoxGeometry(0.52, 0.03, 0.055), black, body, [-0.12, 0.085, 0]);
        solid(new THREE.BoxGeometry(0.03, 0.06, 0.1), wood, body, [-0.47, 0.095, 0]);
        solid(new THREE.BoxGeometry(0.16, 0.03, 0.06), black, body, [-0.7, 0.08, 0]);
        solid(new THREE.TorusGeometry(0.035, 0.02, 8, 14), varnish, body, [0.17, 0.08, 0]);
        for (const z of [-0.02, 0, 0.02]) solid(new THREE.BoxGeometry(0.72, 0.004, 0.004), steel, body, [-0.24, 0.12, z]);
      })],
      chalk: [held('R', (g) => {
        const c = solid(new THREE.CylinderGeometry(0.024, 0.024, 0.26, 10), paper, g, [0.14, 0, 0]);
        c.rotation.z = PI / 2;
      })],
    };

    // The pendulum: a chain of links and a brass bob.
    this.bobOn = new THREE.Group();
    this.air.add(this.bobOn);
    for (let i = 0; i < 9; i++) {
      const link = solid(new THREE.TorusGeometry(0.036, 0.012, 6, 12), brass, this.bobOn, [0, -0.06 - (i * (CHAIN - 0.2)) / 8, 0]);
      link.scale.y = 1.5;
      link.rotation.y = i % 2 ? PI / 2 : 0;
    }
    solid(new THREE.SphereGeometry(0.17, 24, 18), brass, this.bobOn, [0, -CHAIN, 0]);
    solid(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 12), brass, this.bobOn, [0, -CHAIN + 0.18, 0]);
    this.bob = new THREE.Object3D(); // for the trail behind it (demolition/swings.js)
    this.bob.position.y = -CHAIN;
    this.bobOn.add(this.bob);

    // The bulb over his head.
    this.lamp = new THREE.Group();
    this.air.add(this.lamp);
    this.glass = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffc94a, emissiveIntensity: 0.2, roughness: 0.15, transparent: true, opacity: 0.92 });
    solid(new THREE.SphereGeometry(0.21, 24, 18), this.glass, this.lamp, [0, 0.12, 0]);
    solid(new THREE.CylinderGeometry(0.17, 0.1, 0.16, 20), this.glass, this.lamp, [0, -0.08, 0]);
    solid(new THREE.CylinderGeometry(0.1, 0.085, 0.14, 16), steel, this.lamp, [0, -0.22, 0]);
    this.shine = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.halo(), transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, color: 0xffe08a }));
    this.air.add(this.shine);
    this.shards = Array.from({ length: 12 }, () => solid(new THREE.TetrahedronGeometry(0.06), this.glass, this.air));

    // Two moons.
    this.balls = [[0.15, 0xc9ccd6], [0.115, 0xe08a4a]].map(([r, color]) => solid(new THREE.SphereGeometry(r, 20, 16), std(color, { roughness: 0.85 }), this.air));
    this.track = solid(new THREE.TorusGeometry(1.02, 0.008, 6, 60), glow(0xbfd4ff, 0.45), this.air, [0, 0.95, 0]);
    this.track.rotation.x = PI / 2 - 0.28;
    this.track.castShadow = false;

    // A sheaf of papers, thrown.
    this.sheets = Array.from({ length: 14 }, () => solid(new THREE.PlaneGeometry(0.24, 0.32), paper, this.air));
    // The collected works.
    this.pile = new THREE.Group();
    this.air.add(this.pile);
    for (const [i, color] of [0x7a2f2f, 0x2f4d7a, 0x8a6a2a, 0x3c6a45, 0x5a3a72].entries()) {
      const b = new THREE.Group();
      b.position.y = 0.06 + i * 0.13;
      b.rotation.y = odd(i * 3.1) * 0.35;
      solid(new THREE.BoxGeometry(0.56, 0.12, 0.42), made(color, 'leather'), b);
      solid(new THREE.BoxGeometry(0.54, 0.09, 0.42), paper, b, [0.02, 0, 0.012]);
      this.pile.add(b);
    }

    this.sealed = new SealedBox(THREE, this.air);

    // Chalk dust.
    const map = steamTexture(THREE);
    this.dust = Array.from({ length: 9 }, () => {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false;
      this.air.add(m);
      return m;
    });
    // Sparks: round his hair, and along the floor.
    this.crackle = Array.from({ length: 6 }, () => new Spark(THREE, this.blue, model.bones.head, 7));
    this.floor = Array.from({ length: 8 }, () => new Spark(THREE, this.blue, this.air, 10));
    this.shock = new Static(THREE, model, { json, accessor, map, spark: (joints) => new Spark(THREE, this.blue, this.air, joints) });
    this.air.add(...this.shock.puffs);
    this.headAt = new THREE.Vector3();
    this.loose = [this.bobOn, this.lamp, this.shine, ...this.shards, ...this.balls, this.track, ...this.sheets, this.pile, this.sealed.root, ...this.dust, ...this.floor.map((s) => s.mesh)];
    for (const o of this.loose) o.visible = false;
  }

  /** A soft round glow. */
  halo() {
    const n = 64;
    const data = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const d = Math.min(1, Math.sqrt((i - 31.5) ** 2 + (j - 31.5) ** 2) / 31.5);
      const at = (j * n + i) * 4;
      data[at] = data[at + 1] = data[at + 2] = 255;
      data[at + 3] = 255 * (1 - d) ** 2.2;
    }
    const tex = new this.THREE.DataTexture(data, n, n);
    tex.magFilter = tex.minFilter = this.THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }

  /** After the Animator has posed him (models3d.js `finish`): his fists to what the poses say. */
  finish(world, c, alpha = 1) {
    const { THREE, model } = this;
    this.shock.finish(world, alpha);
    const own = 1 - clamp((c.free ?? 0) * 2, 0, 1); // (demolition/alive.js has his arms: his fists let go early in it, or a wrist flips over)
    const chest = this.chestAt(world);
    for (const [S, k, at, az, el, z] of [['R', c.ik, [c.gx, c.gy, c.gz], c.az, c.el, 1], ['L', c.hk, [c.hx, c.hy, c.hz], c.haz, c.hel, -1]]) {
      const shoulder = chest.clone().add(this.offset(`upperArm${S}`, world.chest));
      const share = clamp(k, 0, 1) * own;
      if (share > 0.01) {
        const grip = new THREE.Vector3(...at).add(chest);
        const over = Math.max(0, grip.distanceTo(shoulder) - this.armLength(S) * STRETCH);
        grip.addScaledVector(shoulder.clone().sub(grip).normalize(), over);
        const dir = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
        // His elbows down and out.
        const pole = new THREE.Vector3(z * -0.75, -1, -0.2).applyQuaternion(world.chest);
        this.reach(S, world, shoulder, grip, dir, pole, share);
      }
      this.fist[S].copy(this.palmAt(S, world, shoulder));
      this.aims[S].copy(this.hands[S].barrel).applyQuaternion(world[`hand${S}`]);
    }
    for (const S of ['R', 'L']) model.bones[`hand${S}`].scale.setScalar(1 / model.bones[`upperArm${S}`].scale.x);
    if (model.bones.hair) world.hair = world.head.clone();
    this.headAt.copy(chest).add(this.offset('head', world.chest));
  }

  step(f, t, { extra } = {}) {
    this.time = t;
    this.shock.step(f, t);
    this.growing += (HAIR[Math.min(f.hair?.length ?? 0, 3)] - this.big) * 0.22 - this.growing * 0.3;
    this.big += this.growing;
    if (extra?.grip) this.load = (extra.grip[0] * f.facing) / this.model.unit;
  }

  /** The parts, once the bones are set. */
  draw(f, c, alpha) {
    const { model } = this;
    const t = this.time + alpha;
    const move = f.state === 'attack' ? f.move : null;
    const frame = f.stateFrame + (f.frozen ? 0 : alpha);
    for (const o of this.loose) o.visible = false;
    this.hair(f, t, alpha);
    this.shock.draw(this.headAt, alpha);

    for (const [name, list] of Object.entries(this.held)) {
      for (const { g, S } of list) {
        g.visible = move?.prop === name;
        if (!g.visible) continue;
        const dir = this.aims[S];
        const up = Math.abs(dir.y) > 0.95 ? new this.THREE.Vector3(-1, 0, 0) : new this.THREE.Vector3(0, 1, 0);
        g.quaternion.copy(model.world[`hand${S}`].clone().invert()).multiply(model.basis(dir, up));
        g.position.copy(this.hands[S].grip);
      }
    }
    if (move?.prop) this[move.prop]?.(f, move, frame, t);
  }

  hair(f, t, alpha) {
    const count = f.hair?.length ?? 0;
    const full = !!f.hairFull;
    const shiver = full ? Math.sin(t * 1.9) * 0.012 : 0;
    this.model.bones.hair?.scale.set(this.big + shiver, this.big * (1 + (this.big - 1) * 0.35) - shiver, this.big + shiver).multiplyScalar(this.shock.size(this.big, alpha));
    const beat = Math.floor(t / 3);
    for (const [i, s] of this.crackle.entries()) {
      s.mesh.visible = false;
      // Now and then a spark once it has started to charge, all the time when it is full.
      if (!(full ? odd(beat + i * 11) > -0.35 : count === 2 && odd(beat + i * 11) > 0.8)) continue;
      const a = odd(beat * 1.7 + i * 5) * 1.9 + PI / 2;
      const r = 0.4 * this.big;
      const at = (b, q) => [Math.cos(b) * r * q, 0.36 + Math.sin(b) * r * q, 0.12 + 0.1 * odd(i + beat)];
      s.strike(at(a, 0.92), at(a + 0.45 * odd(beat + i), full ? 1.45 : 1.2), 0.07, 0.028, beat * 3.3 + i * 17);
    }
  }

  /** Eraser Clap: the cloud he makes. */
  erasers(f, move, frame) {
    const at = move.startup;
    for (const [i, m] of this.dust.entries()) {
      const k = (frame - at - i * 0.35) / 15;
      m.visible = k > 0 && k < 1;
      if (!m.visible) continue;
      m.position.set(0.72 + odd(i) * 0.36 * smooth(Math.min(1, k * 2)) + k * 0.12, 1.14 + odd(i * 2.3) * 0.3 * smooth(Math.min(1, k * 2)) + k * 0.1, 0.1 + odd(i * 3.7) * 0.16);
      m.scale.setScalar(0.24 + 0.42 * Math.sqrt(k));
      m.material.rotation = i;
      m.material.opacity = 0.85 * (1 - k) ** 0.7;
    }
  }

  /** The bob on its chain, from his right fist. */
  pendulum(f, move, frame) {
    this.bobOn.visible = true;
    this.bobOn.position.copy(this.fist.R);
    frame = writtenFrame(move, frame);
    let i = 0;
    while (i < SWING.length - 2 && SWING[i + 1][0] <= frame) i++;
    const [[a, u], [b, v]] = [SWING[i], SWING[i + 1]];
    this.bobOn.rotation.z = u + (v - u) * clamp((frame - a) / (b - a), 0, 1);
  }

  /** Bright Idea: it lights up over his head and bursts. */
  bulb(f, move, frame, t) {
    const at = [0.08, 2.32, 0.1];
    const k = clamp(frame / move.startup, 0, 1);
    const burst = frame - move.startup;
    this.lamp.visible = burst < 0;
    this.lamp.position.set(...at);
    this.lamp.scale.setScalar((0.35 + 0.75 * smooth(k)) * (f.charging ? 1.05 + 0.05 * Math.sin(t * 1.4) : 1));
    this.glass.emissiveIntensity = 0.3 + 1.6 * k;
    this.shine.visible = burst < 12;
    this.shine.position.set(at[0], at[1] + 0.1, 0);
    this.shine.scale.setScalar(burst < 0 ? 0.7 + k * 0.9 : 3 + burst * 0.12);
    this.shine.material.opacity = burst < 0 ? 0.3 + 0.4 * k : (1 - burst / 12) ** 1.5;
    for (const [i, m] of this.shards.entries()) {
      m.visible = burst >= 0 && burst < 18;
      const a = (i / this.shards.length) * TAU;
      m.position.set(at[0] + Math.cos(a) * burst * 0.085, at[1] + 0.1 + Math.sin(a) * burst * 0.06 - burst * burst * 0.0022, odd(i) * burst * 0.03);
      m.rotation.set(burst * 0.3 + i, burst * 0.4, i);
    }
  }

  /** Static Shuffle: little sparks at his soles, then along the floor. */
  static(f, move, frame, t) {
    const beat = Math.floor(t / 2);
    const wide = 1.35 + ((move.hitboxes[0].chargeW ?? 0) * f.charge) / move.charge.max / this.model.unit;
    const out = frame >= move.startup - 1 && frame < move.startup + move.active + 3;
    for (const [i, s] of this.floor.entries()) {
      const side = i % 2 ? 1 : -1;
      if (out) s.strike([side * 0.1, 0.12, 0.2], [side * wide * (0.75 + 0.25 * odd(i + beat)), 0.05 + 0.4 * Math.abs(odd(beat * 2 + i)), 0.2 + 0.12 * odd(i)], 0.16, 0.05, beat * 5 + i * 13);
      else if (frame < move.startup && i < 4 && odd(beat + i * 3) > (f.charging ? -0.4 : 0.3)) s.strike([side * 0.12, 0.03, 0.25], [side * (0.3 + 0.12 * odd(beat + i)), 0.1 + 0.1 * odd(i * beat), 0.25], 0.06, 0.025, beat * 5 + i * 13);
    }
  }

  /** Orbit. */
  moons(f, move, frame) {
    const k = clamp(frame / 5, 0, 1) * clamp((move.frames - frame) / 6, 0, 1);
    this.track.visible = k > 0;
    this.track.scale.setScalar(Math.max(0.01, k));
    for (const [i, m] of this.balls.entries()) {
      const a = frame * 0.42 + i * PI;
      m.visible = k > 0;
      m.position.set(Math.cos(a) * 1.02 * k, 0.95 + Math.sin(a) * 0.28 * k, Math.sin(a) * 0.98 * k);
      m.rotation.y = frame * 0.1;
    }
  }

  /** Loose Papers, coming down again. */
  papers(f, move, frame) {
    const at = frame - move.startup + 2;
    for (const [i, m] of this.sheets.entries()) {
      m.visible = at > 0;
      const k = at / (move.frames - move.startup + 2);
      const far = 1 - (1 - Math.min(1, k * 1.5)) ** 2;
      m.position.set(odd(i * 1.3) * 1.2 * far + Math.sin(at * 0.25 + i) * 0.06, 1.75 + (0.42 + 0.42 * Math.abs(odd(i * 2.9))) * far - k * k * 0.45, odd(i * 4.1) * 0.4 * far);
      m.rotation.set(at * 0.12 + i, at * 0.17 * odd(i * 7), i + at * 0.05);
      m.scale.setScalar(clamp(k * 6, 0, 1) * clamp((1 - k) * 4, 0, 1) + 0.001);
    }
  }

  /** Heavy Reading: a pile of it, onto whoever is on the floor in front of him. */
  books(f, move, frame) {
    const [from, down] = [13, move.release];
    this.pile.visible = frame > from - 4 && frame < move.frames - 6;
    const k = clamp((frame - from) / (down - from), 0, 1);
    const up = frame < from ? 1 : 1 - k * k;
    this.pile.position.set(this.load, 0.34 + up * 1.5, 0.05);
    this.pile.scale.setScalar(clamp((frame - from + 4) / 4, 0.01, 1) * clamp((move.frames - 6 - frame) / 5, 0.01, 1));
  }

  /** Thought Experiment: on his two fists, swelling and rattling, until the lid is off. */
  box(f, move, frame, t) {
    const { box } = move;
    const out = clamp((frame - 9) / 5, 0, 1); // from behind his back
    if (out <= 0) return;
    const held = f.boxed ?? f.superHeld;
    const grown = boxGrowth(box, held);
    let since = 0;
    while (since < 8 && !boxTicks(box, held - since)) since++;
    const open = clamp((frame - box.fire + 1) / 3, 0, 1);
    const gone = clamp((move.frames - 4 - frame) / 8, 0, 1); // back wherever it came from
    const width = (BOX.small + (BOX.big - BOX.small) * smooth(grown)) * out * gone;
    if (width <= 0) return;
    const { root } = this.sealed;
    root.visible = true;
    root.position.copy(this.fist.R).add(this.fist.L).multiplyScalar(0.5);
    this.boxAt ??= root.position.clone();
    if (open) root.position.lerp(this.boxAt, open); // it stays where it was, whatever his arms do
    else this.boxAt.copy(root.position);
    root.position.y += width * 0.5 + 0.05;
    root.rotation.y = -0.42;
    this.sealed.pose({ width, grown, beat: held > 0 ? 1 - since / 8 : 0, open, t });
  }

  /** What a trail should follow besides hands and feet (demolition/swings.js): the bow's tip and the bob. */
  smears() {
    if (this.held.bow[0].g.visible) return [[this.model.bones.upperArmR, this.tip]];
    return this.bobOn.visible ? [[this.model.bones.upperArmR, this.bob]] : [];
  }

  flash(on) {
    for (const m of this.mats) {
      m.emissive.setHex(on ? 0xffffff : 0x000000);
      m.emissiveIntensity = on ? 0.35 : 1;
    }
  }
}
