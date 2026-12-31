// The parts of Juice Boy's 3D model that a skinned mesh can't do (model3d.js runs them; ?render=3d
// only): the clear strip on his side that shows how full the jug is, his screw cap rattling when it's
// full and popping off when he overflows, and the juice that sprays from his juice moves (the geyser of
// his up air, and the cap on it, are juicecork.js's). Cosmetic: only reads the fighter.
//
// The strip is built from the surface points stored in the model file (extras.window), in "model"
// space, and hangs from the chest bone, so it stays on the jug however he moves. The juice in the air
// is drawn as liquid (juiceliquid.js).
import { CORK_STREAMS, Cork } from './juicecork.js';
import { LiquidStream, streamRings } from './juiceliquid.js';
import { writtenFrame } from './retime.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
/** A repeatable scatter for droplet `i` (no randomness, so a still frame draws the same twice). */
const scatter = (i, k) => {
  const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1;
};

export const COLORS = {
  juice: 0xffb000, drop: 0xffc52e, glass: 0xf2f7ec, frame: 0x1f6b45, shine: 0xfff2b0,
};
/** The second slot's: a purple jug full of berry juice. */
export const ALT_GAUGE = {
  juice: 0xd5268c, drop: 0xf04aa8, glass: 0xfaf2ff, frame: 0xc99a22, shine: 0xffc4ea,
};

/** How full the strip reads for a jug holding `jug` of `max`: a sliver of juice even when empty. */
export const levelOf = (jug, max) => 0.06 + 0.94 * clamp(jug / max, 0, 1);

const DROPS = 90;
/** A jet and its two ribbons, the five arcs of a popped cap, or everything his up air sends up. */
const STREAMS = Math.max(5, CORK_STREAMS);
/** The arcs of that fountain: speed out and up, wu a step. */
const FOUNTAIN = [[-2.7, 6.4], [-1.3, 8.6], [0.25, 9.6], [1.5, 8], [2.8, 6]];
const POP_FRAMES = 40;

/** Points on the model (model space) that juice comes out of. */
const MOUTH = [0, 0.27, 0.27];
const NECK = [0, 0.84, -0.015];
const SEAT = [0, -0.16, 0];

/**
 * Where the juice goes for a juice move on frame `fr`: { out (where it leaves him: 'hands', 'mouth'
 * or 'seat'), to (world units from the feet, +x forward, +y up), r0, r1, spread, head, tail }, or
 * null. `head` and `tail` (0–1) are how far along the stream has got and how far it has broken off
 * behind.
 */
export function jetOf(moveId, fr) {
  const jet = {
    nspecial: { on: 21, off: 29, out: 'hands', to: [128, 56], r0: 4, r1: 11, spread: 26, n: 46 },
    nspecialFull: { on: 13, off: 24, out: 'mouth', to: [228, 54], r0: 6, r1: 15, spread: 18, n: DROPS },
    uspecial: { on: 5, off: 24, out: 'seat', to: [-6, -68], r0: 9, r1: 13, spread: 22, n: 60 },
  }[moveId];
  if (!jet || fr < jet.on || fr > jet.off + 6) return null;
  return { ...jet, head: clamp((fr - jet.on + 1) / 4, 0, 1), tail: clamp((fr - jet.off) / 6, 0, 1) };
}

export class JuiceGauge {
  constructor(THREE, model, { alt = false, json, accessor } = {}) {
    this.THREE = THREE;
    this.model = model;
    this.colors = alt ? ALT_GAUGE : COLORS;
    this.window = json.extras.window;
    this.slosh = 0; // how far the juice's surface is tipped (model units)
    this.sloshV = 0;
    this.bounce = 0; // and how far it has jumped
    this.bounceV = 0;
    this.last = null; // the fighter's speed and jug a step ago
    this.pop = -1; // frames since the cap popped off, or −1
    this.time = 0;
    this.level = levelOf(0, 1);
    this.prevLevel = this.level;
    this.full = false;
    this.lid = model.bones.head;
    this.lidRest = this.lid.position.clone();
    this.cork = new Cork(THREE, model, json, accessor); // his up air: the cap on a geyser, and his face
    this.build();
  }

  material(color, extra = {}) {
    const m = new this.THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0, ...extra });
    this.materials.push(m);
    return m;
  }

  build() {
    const { THREE, window: w, colors } = this;
    this.materials = [];
    const group = new THREE.Group();
    group.position.copy(this.model.rest.chest).negate(); // children are placed in model space
    this.model.bones.chest.add(group);
    this.group = group;

    const rows = w.y.length;
    const strip = (material) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rows * 6), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(rows * 6), 3));
      const index = [];
      for (let i = 0; i < rows - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
      geo.setIndex(index);
      const mesh = new THREE.Mesh(geo, material);
      mesh.frustumCulled = false;
      group.add(mesh);
      return mesh;
    };
    this.glass = strip(this.material(colors.glass, { roughness: 0.12, emissive: colors.glass, emissiveIntensity: 0.18 }));
    this.juice = strip(this.material(colors.juice, { roughness: 0.18, emissive: colors.juice, emissiveIntensity: 0.28 }));
    this.fillStrip(this.glass.geometry, 1, 0, 0.0095);

    // The raised green rim round the strip, and three measuring marks.
    const at = (side, i, lift = 0.012) => this.lifted(w[side][i], lift);
    const mid = (i, dy) => at('left', i).add(at('right', i)).multiplyScalar(0.5).add(new THREE.Vector3(0, dy, 0));
    const outline = [mid(0, -0.022)];
    for (let i = 0; i < rows; i++) outline.push(at('left', i));
    outline.push(mid(rows - 1, 0.022));
    for (let i = rows - 1; i >= 0; i--) outline.push(at('right', i));
    const curve = new THREE.CatmullRomCurve3(outline, true, 'centripetal');
    const rim = new THREE.Mesh(new THREE.TubeGeometry(curve, 72, 0.015, 8, true), this.material(colors.frame, { roughness: 0.45 }));
    rim.castShadow = false;
    group.add(rim);
    const bar = new THREE.CylinderGeometry(1, 1, 1, 6);
    this.bar = (material, radius) => {
      const mesh = new THREE.Mesh(bar, material);
      mesh.scale.set(radius, 1, radius);
      group.add(mesh);
      return mesh;
    };
    const marks = this.material(colors.frame, { roughness: 0.45 });
    for (const k of [0.25, 0.5, 0.75]) {
      const y = lerp(w.y[0], w.y[rows - 1], k);
      const a = this.lifted(this.edge('right', y), 0.017);
      const b = this.lifted(this.edge('left', y), 0.017);
      this.span(this.bar(marks, 0.0045), a, a.clone().lerp(b, 0.42));
    }
    this.surface = this.bar(this.material(colors.shine, { emissive: colors.shine, emissiveIntensity: 0.5 }), 0.008);

    // Juice in the air, in world units from his feet: streams of it, and drops thrown off them.
    const wet = (color, glow) => this.material(color, { roughness: 0.06, transparent: true, opacity: 0.92, emissive: colors.juice, emissiveIntensity: glow });
    const liquid = wet(0xffffff, 0.2);
    liquid.vertexColors = true;
    this.streams = Array.from({ length: STREAMS }, () => {
      const stream = new LiquidStream(THREE, liquid, colors);
      this.model.object.add(stream.mesh);
      return stream;
    });
    const dropMat = wet(colors.drop, 0.4);
    this.airborne = [liquid, dropMat];
    this.drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), dropMat, DROPS);
    this.drops.frustumCulled = false;
    this.drops.count = 0;
    this.model.object.add(this.drops);
    this.dummy = new THREE.Object3D();
    this.up = new THREE.Vector3(0, 1, 0);
    this.heading = new THREE.Vector3();
  }

  /** A stored surface point pushed `lift` out from the jug's axis. */
  lifted(p, lift) {
    const [x, y, z] = p.isVector3 ? [p.x, p.y, p.z] : p;
    const dz = z - (this.window.axis ?? 0);
    const r = Math.sqrt(x * x + dz * dz) || 1;
    return new this.THREE.Vector3(x + (x / r) * lift, y, z + (dz / r) * lift);
  }

  /** The point at height `y` on one edge of the strip. */
  edge(side, y) {
    const { y: ys, [side]: points } = this.window;
    const step = (ys[ys.length - 1] - ys[0]) / (ys.length - 1);
    const t = clamp((y - ys[0]) / step, 0, ys.length - 1);
    const i = Math.min(ys.length - 2, Math.floor(t));
    const k = t - i;
    return new this.THREE.Vector3(...points[i]).lerp(new this.THREE.Vector3(...points[i + 1]), k);
  }

  /** Lay a strip from the bottom up to `level` (0–1), its surface tipped by `tilt`. */
  fillStrip(geo, level, tilt, lift) {
    const { y: ys } = this.window;
    const lo = ys[0];
    const hi = ys[ys.length - 1];
    const tops = [clamp(lerp(lo, hi, level) + tilt, lo, hi), clamp(lerp(lo, hi, level) - tilt, lo, hi)];
    const pos = geo.attributes.position;
    const nor = geo.attributes.normal;
    ys.forEach((y, i) => {
      ['left', 'right'].forEach((side, s) => {
        const p = this.edge(side, Math.min(y, tops[s]));
        const q = this.lifted(p, lift);
        pos.setXYZ(i * 2 + s, q.x, q.y, q.z);
        const n = q.sub(p).normalize();
        nor.setXYZ(i * 2 + s, n.x, n.y, n.z);
      });
    });
    pos.needsUpdate = true;
    nor.needsUpdate = true;
    return tops;
  }

  /** Stretch a unit cylinder from `a` to `b`. */
  span(mesh, a, b) {
    const d = b.clone().sub(a);
    const len = d.length() || 1e-6;
    mesh.position.copy(a).addScaledVector(d, 0.5);
    mesh.scale.y = len;
    mesh.quaternion.setFromUnitVectors(new this.THREE.Vector3(0, 1, 0), d.multiplyScalar(1 / len));
  }

  /** One simulation step. */
  step(f) {
    this.time++;
    const jug = f.p.jug ? f.jug ?? 0 : 0;
    const max = f.p.jug?.max ?? 1;
    const was = this.last ?? { vx: f.vx, vy: f.vy, jug };
    this.last = { vx: f.vx, vy: f.vy, jug };
    this.prevLevel = this.level;
    const target = levelOf(jug, max);
    this.level += (target - this.level) * 0.25;
    this.full = !!f.p.jug && jug >= max;
    // Sloshing: a knock or a change of speed tips the juice, and it rocks back and forth.
    this.sloshV += clamp((f.vx - was.vx) * f.facing * 0.006, -0.03, 0.03) - this.slosh * 0.12 - this.sloshV * 0.09;
    this.slosh = clamp(this.slosh + this.sloshV, -0.05, 0.05);
    this.bounceV += clamp((f.vy - was.vy) * 0.002, -0.02, 0.02) - this.bounce * 0.2 - this.bounceV * 0.14;
    this.bounce = clamp(this.bounce + this.bounceV, -0.06, 0.06);
    // He overflowed: full a step ago, empty now, and thrown into a tumble.
    if (was.jug >= max && jug === 0 && f.state === 'hitstun') this.pop = 0;
    else if (this.pop >= 0 && ++this.pop > POP_FRAMES) this.pop = -1;
    this.cork.step(f);
  }

  /** Draw it `alpha` of the way through the step. */
  draw(f, c, alpha) {
    const t = this.time + alpha;
    const level = clamp(lerp(this.prevLevel, this.level, alpha) + this.bounce, 0.04, 1);
    const [a, b] = this.fillStrip(this.juice.geometry, level, this.slosh, 0.0125);
    this.span(this.surface, this.lifted(this.edge('left', a), 0.0155), this.lifted(this.edge('right', b), 0.0155));
    const glow = this.full ? 0.55 + 0.45 * Math.sin(t * 0.3) : 0;
    this.juice.material.emissiveIntensity = 0.28 + glow;
    this.surface.material.emissiveIntensity = 0.5 + glow;

    // The cap: rattles when full, flies off and drops back when he overflows.
    let hop = 0;
    let tilt = 0;
    if (this.full) {
      hop = Math.abs(Math.sin(t * 0.9)) * 0.028;
      tilt = Math.sin(t * 1.35) * 0.13;
    }
    if (f.move?.pose === 'uppercut' && f.moveId === 'up') {
      const k = f.stateFrame + alpha - f.move.startup;
      if (k >= 0 && k < 12) hop += Math.sin((k / 12) * Math.PI) * 0.09;
    }
    const cork = this.cork.draw(t, alpha);
    hop += cork.hop;
    tilt += cork.tilt;
    if (this.pop >= 0) {
      const k = clamp((this.pop + alpha) / POP_FRAMES, 0, 1);
      hop = Math.sin(k * Math.PI) * 0.62;
      tilt = k * Math.PI * 4;
    }
    this.lid.position.copy(this.lidRest).y += hop;
    this.lidTilt = tilt;
    this.spray(f, t, alpha);
  }

  /** Where model-space point `p`, riding on `bone`, is now, in `object`'s space. */
  anchor(p, bone = 'chest') {
    const rest = this.model.rest[bone];
    const v = new this.THREE.Vector3(p[0] - rest.x, p[1] - rest.y, p[2] - rest.z);
    return this.model.object.worldToLocal(this.model.bones[bone].localToWorld(v));
  }

  /** The juice in the air: a move's jet, the gush out of a popped cap, or drips off a full one. */
  spray(f, t, alpha) {
    let drops = 0;
    let streams = 0;
    /** A drop of radius `r`, drawn out along the way it is going (vx, vy wu a step). */
    const drop = (x, y, z, r, vx = 0, vy = 0) => {
      if (drops >= DROPS || r <= 0.25) return;
      const speed = Math.sqrt(vx * vx + vy * vy);
      const long = 1 + Math.min(0.9, speed * 0.11);
      this.dummy.position.set(x, y, z);
      if (speed > 0.01) this.dummy.quaternion.setFromUnitVectors(this.up, this.heading.set(vx / speed, vy / speed, 0));
      else this.dummy.quaternion.identity();
      this.dummy.scale.set(r / Math.sqrt(long), r * long, r / Math.sqrt(long));
      this.dummy.updateMatrix();
      this.drops.setMatrixAt(drops++, this.dummy.matrix);
    };
    const stream = (path, shape) => {
      if (streams >= STREAMS || shape.head - shape.tail < 0.03) return;
      this.streams[streams++].set(streamRings({ ...shape, time: t }), path, t);
    };
    const jet = f.move && jetOf(f.moveId, writtenFrame(f.move, f.stateFrame + alpha));
    const unit = this.model.unit;
    const size = unit / 53.72; // the sizes below are for him at his own size; the boss is bigger
    this.model.object.updateWorldMatrix(true, true);
    if (jet) {
      const from = jet.out === 'mouth' ? this.anchor(MOUTH) : jet.out === 'seat' ? this.anchor(SEAT, 'hips')
        : this.hand('R').add(this.hand('L')).multiplyScalar(0.5);
      const [x0, y0, z0] = [from.x, from.y, from.z];
      const [x1, y1] = [jet.to[0] * size, jet.to[1] * size];
      const length = Math.hypot(x1 - x0, y1 - y0) || 1;
      const [ax, ay] = [(x1 - x0) / length, (y1 - y0) / length]; // along it
      const [px, py] = [-ay, ax]; // and across
      const droop = jet.out === 'seat' ? 0 : 9 * size;
      const wave = jet.spread * 0.24 * size;
      const path = (u) => {
        const w = wave * u * (0.65 * Math.sin(u * 8 - t * 0.7) + 0.35 * Math.sin(u * 17 - t * 1.2));
        return [lerp(x0, x1, u) + px * w, lerp(y0, y1, u) + py * w - droop * u * u, z0 * (1 - u)];
      };
      const r0 = jet.r0 * size;
      const r1 = jet.r1 * size;
      stream(path, { head: jet.head, tail: jet.tail, r0: r0 * 0.85, r1: r1 * 0.8, length });
      // The big ones throw off ribbons that wind round the main stream.
      if (jet.r1 >= 13) {
        for (const side of [-1, 1]) {
          const ribbon = (u) => {
            const [x, y, z] = path(u);
            const turn = u * 7.5 - t * 0.55 + side * 1.4;
            const out = side * (r0 * 0.4 + r1 * 1.15 * u) * Math.sin(turn);
            return [x + px * out, y + py * out, z + side * r1 * 0.7 * u * Math.cos(turn)];
          };
          stream(ribbon, { head: jet.head * 0.93, tail: Math.min(0.97, jet.tail + 0.1), r0: r0 * 0.22, r1: r1 * 0.24, length });
        }
      }
      if (jet.tail < 0.75) {
        // Spray bursting off the head,
        const [hx, hy, hz] = path(jet.head);
        const heading = Math.atan2(ay, ax);
        for (let i = 0; i < 16; i++) {
          const age = (t * 0.9 + i * 3.7) % 9;
          const angle = heading + scatter(i, 1) * 1.15;
          const speed = (2.2 + 3 * Math.abs(scatter(i, 2))) * size;
          const [vx, vy] = [Math.cos(angle) * speed, Math.sin(angle) * speed];
          drop(hx + vx * age, hy + vy * age - 0.25 * age * age * size, hz + scatter(i, 3) * age * 1.5 * size,
            r1 * 0.3 * (0.5 + Math.abs(scatter(i, 4))) * (1 - age / 9) * (1 - jet.tail), vx, vy - 0.5 * age * size);
        }
        // and drops flicked off its sides.
        for (let i = 0; i < 12; i++) {
          const age = (t * 0.8 + i * 4.3) % 11;
          const u = jet.tail + (jet.head - jet.tail) * ((i * 0.618) % 1);
          const side = i % 2 ? 1 : -1;
          const thick = lerp(r0, r1, u);
          const [x, y, z] = path(u);
          const out = side * (thick * 0.8 + age * (1.1 + Math.abs(scatter(i, 5))) * size);
          drop(x + px * out + ax * age * 2 * size, y + py * out + ay * age * 2 * size - 0.2 * age * age * size, z,
            thick * 0.24 * (1 - age / 11), (ax * 3 + px * side * 1.5) * size, (ay * 3 + py * side * 1.5 - 0.4 * age) * size);
        }
      }
    } else if (this.pop >= 0) {
      // A fountain out of the open neck: arcs that shoot up, break off and fall back.
      const neck = this.anchor(NECK);
      const age = this.pop + alpha;
      FOUNTAIN.forEach(([vx, vy], i) => {
        const path = (u) => {
          const k = u * 30;
          return [neck.x + vx * k * size, neck.y + (vy * k - 0.32 * k * k) * size, neck.z + (i - 2) * 0.25 * k * size];
        };
        // Heavier at the leading end, so each flies as a gob trailing a neck.
        stream(path, { head: clamp(age / 17, 0, 1), tail: clamp((age - 6 - i) / 18, 0, 1), r0: 4.5 * size, r1: 7.5 * size, length: 150 * size });
      });
      for (let i = 0; i < 40; i++) {
        const k = age - (i % 12);
        if (k < 0) continue;
        const vx = scatter(i, 1) * 3.4;
        const vy = 5 + Math.abs(scatter(i, 2)) * 5.5;
        drop(neck.x + vx * k * size, neck.y + (vy * k - 0.32 * k * k) * size, neck.z + scatter(i, 4) * 2 * k * size,
          4.2 * (1 - k / POP_FRAMES) * size, vx, vy - 0.64 * k);
      }
    } else if (this.cork.running) {
      this.cork.spray({ anchor: (p) => this.anchor(p), size, t, alpha, stream, drop, scatter });
    } else if (this.full) {
      // Slopping over the lip.
      const neck = this.anchor(NECK);
      for (let i = 0; i < 7; i++) {
        const k = (t * 0.028 + i / 7) % 1;
        const side = scatter(i, 2);
        drop(neck.x + side * 0.19 * unit, neck.y - 1.1 * k * k * unit, neck.z + (0.2 + 0.05 * Math.abs(side)) * unit,
          (1 - k * 0.6) * 0.042 * unit, 0, -1 - k * 6);
      }
    }
    this.streams.forEach((s, i) => {
      if (i >= streams) s.mesh.visible = false;
    });
    this.drops.count = drops;
    this.drops.instanceMatrix.needsUpdate = true;
  }

  hand(side) {
    return this.anchor([this.model.rest[`fingers${side}`].x, this.model.rest[`fingers${side}`].y, this.model.rest[`fingers${side}`].z], `fingers${side}`);
  }

  flash(on) {
    for (const m of this.materials) {
      // The juice glows on its own, and in the air it isn't him: it doesn't flash when he does.
      if (m === this.juice.material || m === this.surface.material || this.airborne.includes(m)) continue;
      if (m.userData.glow === undefined) m.userData.glow = [m.emissive.getHex(), m.emissiveIntensity];
      const [hex, intensity] = on ? [0xffffff, 0.35] : m.userData.glow;
      m.emissive.setHex(hex);
      m.emissiveIntensity = intensity;
    }
  }
}
