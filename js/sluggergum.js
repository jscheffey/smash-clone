// The Slugger's bubble gum, for his back air (every 3D page): he blows a bubble over the wind-up, it bursts
// as the bat gets there, and is all over his face until he has it back in; and what his face does with it.
// The swing, and the bat he throws in the air after it, are in sluggermoves.js. In model units.
// Cosmetic: it only reads the fighter.
import { Face, fading, frontOf, squeezed } from './faces.js';
import { dressPlain } from './materials3d.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

const PINK = 0xff6fb4;
const LIPS = [0, 0.093, 0.222]; // from his head joint
const BIG = 0.2; // the bubble's radius when it bursts
const POPS = 3; // steps before the blow that it does: the pop, then the crack
const SPLAT = { lasts: 26, goes: 10, thick: 0.012 }; // steps that the gum is on his face, the last of those in which it goes back in, and how thick it lies there
const BITS = 9;
const LOOK = { turn: 0.62, tilt: 0.12, up: 0.12 }; // his head: round to the camera, over to one side, and its chin up (radians)

// ---- His face -----------------------------------------------------------------------------------
const EYES = [-1, 1].map((side) => ({ x: side * 0.056, y: 0.717, wide: 0.036, tall: 0.022, fade: 0.06 }));
const MOUTH = { y: 0.612, wide: 0.088, tall: 0.044 };
const eyes = (by, x, y) => EYES.reduce((up, eye) => up + squeezed(eye, by, x, y), 0);
const mouth = (x, y) => fading(1, 1.9, Math.sqrt((x / MOUTH.wide) ** 2 + ((y - MOUTH.y) / MOUTH.tall) ** 2));
const brows = (x, y) => (1 - fading(0.722, 0.742, y)) * fading(0.755, 0.8, y) * fading(0.11, 0.14, Math.abs(x));
const inFront = (region, z) => z > 0.03 && region !== 'cap' && region !== 'brim' && region !== 'hair';

export const LOOKS = {
  /** Blowing: his mouth no more than a hole, his eyes half shut. */
  blow(region, x, y, z) {
    if (!inFront(region, z)) return null;
    const k = mouth(x, y);
    return [x * (1 - 0.66 * k), y + eyes(0.55, x, y) - (y - MOUTH.y) * 0.25 * k, z + 0.022 * k];
  },
  /** Pleased with himself: eyes shut, brows up, the grin wider. */
  smug(region, x, y, z) {
    if (!inFront(region, z)) return null;
    const k = mouth(x, y);
    return [x * (1 + 0.14 * k), y + eyes(0.12, x, y) + 0.012 * brows(x, y) + k * 0.014 * clamp((x / MOUTH.wide) ** 2, 0, 1), z];
  },
};

export class Gum {
  constructor(THREE, model, json, accessor) {
    this.THREE = THREE;
    this.model = model;
    this.face = new Face(THREE, model.mesh.geometry, json, accessor, LOOKS);
    this.now = { size: 0, burst: -1, blow: 0, smug: 0 };
    this.was = { ...this.now };
    this.material = dressPlain(THREE, new THREE.MeshStandardMaterial({ color: PINK, roughness: 0.2, emissive: PINK, emissiveIntensity: 0.14 }), 'polished');
    const mesh = (geo, parent) => {
      const m = new THREE.Mesh(geo, this.material);
      m.castShadow = true;
      m.frustumCulled = false;
      m.visible = false;
      parent.add(m);
      return m;
    };
    this.bubble = mesh(new THREE.SphereGeometry(1, 22, 16), model.bones.head);
    this.splat = mesh(this.blot(model.mesh.geometry, json, accessor), model.bones.head);
    this.splat.position.set(...LIPS);
    this.q = new THREE.Quaternion();
    this.look = [[0, 1, 0, -LOOK.turn], [0, 0, 1, LOOK.tilt], [1, 0, 0, -LOOK.up]].map(([x, y, z, by]) => [new THREE.Vector3(x, y, z), by]);
    const bit = new THREE.SphereGeometry(1, 7, 5);
    this.bits = Array.from({ length: BITS }, () => mesh(bit, model.mesh));
    this.from = new THREE.Vector3(); // where it burst (as he faces, from his feet)
  }

  /**
   * What is left on his face, from his head joint: a blot about his mouth with rounded arms, laid over the lie of
   * his face (his nose and his beard show through as bumps). `shut`: how it is drawn back in, a share of its size.
   */
  blot(geo, json, accessor) {
    const { THREE } = this;
    const at = geo.attributes.position;
    const head = this.model.rest.head;
    const [lx, ly] = [LIPS[0] + head.x, LIPS[1] + head.y];
    const near = (v) => at.getZ(v) > 0.05 && Math.abs(at.getX(v)) < 0.2 && Math.abs(at.getY(v) - ly) < 0.2;
    const front = frontOf(at.array, geo.index.array, near);
    const [around, out] = [40, 9];
    const reach = (a) => 0.086 + 0.014 * Math.sin(a * 5 + 0.6) + 0.014 * Math.sin(a * 3 + 2.2) + 0.007 * Math.sin(a * 8);
    const height = (x, y) => {
      // (The lie of it a little way round: gum bridges the hollows.)
      let z = -Infinity;
      for (const [dx, dy] of [[0, 0], [0.014, 0], [-0.014, 0], [0, 0.014], [0, -0.014]]) z = Math.max(z, front(x + dx, y + dy) - (dx || dy ? 0.006 : 0));
      return z;
    };
    const points = [[lx, ly, height(lx, ly) + SPLAT.thick * 1.6]];
    for (let r = 1; r <= out; r++) {
      const k = r / out;
      for (let i = 0; i < around; i++) {
        const a = (i / around) * Math.PI * 2;
        const [x, y] = [lx + Math.cos(a) * reach(a) * 1.12 * k, ly + Math.sin(a) * reach(a) * 0.86 * k];
        // Fat rounded edges that come down to the skin and tuck in under.
        points.push([x, y, height(x, y) + SPLAT.thick * (1.6 * Math.sqrt(Math.max(0, 1 - k ** 4)) - 0.35 * k ** 8)]);
      }
    }
    // His cheek falls away at the sides: where there is no more of his face, on from the ring inside it.
    for (let i = 1; i < points.length; i++) if (!Number.isFinite(points[i][2])) points[i][2] = points[Math.max(0, i - around)][2] - 0.02;
    const index = [];
    for (let i = 0; i < around; i++) {
      const j = (i + 1) % around;
      index.push(0, 1 + i, 1 + j);
      for (let r = 0; r < out - 1; r++) {
        const [a, b] = [1 + r * around, 1 + (r + 1) * around];
        index.push(a + i, b + i, b + j, a + i, b + j, a + j);
      }
    }
    const blot = new THREE.BufferGeometry();
    blot.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap(([x, y, z]) => [x - lx, y - ly, z - head.z - LIPS[2]]), 3));
    blot.setIndex(index);
    blot.computeVertexNormals();
    return blot;
  }

  /** One simulation step. (None while he is on the Juice: his teeth are gritted.) */
  step(f) {
    const { now } = this;
    this.was = { ...now };
    if (f.frozen) return;
    const move = f.state === 'attack' && f.moveId === 'bair' && !(f.juiceFrames > 0) ? f.move : null;
    const off = move && move.startup - POPS;
    const blowing = !!move && f.stateFrame < off;
    if (blowing) {
      now.size += (0.12 + 0.88 * (1 - fading(1, off, f.stateFrame + 1)) - now.size) * 0.6;
      now.burst = -1;
    } else if (now.size > 0) {
      if (move) this.was.burst = now.burst = 0;
      now.size = move ? 0 : Math.max(0, now.size - 0.34); // (knocked out of it, he sucks it in)
      if (move) this.was.size = 0;
    }
    if (now.burst >= 0 && ++now.burst > SPLAT.lasts) this.was.burst = now.burst = -1;
    now.blow += clamp((blowing ? 1 : 0) - now.blow, -0.5, 0.4);
    now.smug += clamp((move && !blowing ? 1 : 0) - now.smug, -0.12, 0.5);
  }

  /** His head goes round to the camera once he has hit them, before the rest of him is put together. */
  finish(world, alpha) {
    const k = lerp(this.was.smug, this.now.smug, alpha);
    if (k > 0.001) for (const [axis, by] of this.look) world.head.multiply(this.q.setFromAxisAngle(axis, by * k));
  }

  /** Once the bones are set; `head` is where his head joint is, as he faces (from his feet). */
  draw(head, alpha) {
    const { model, was, now } = this;
    const at = (k) => lerp(was[k], now[k], alpha);
    this.face.show({ blow: at('blow'), smug: at('smug') });
    const size = at('size');
    this.bubble.visible = size > 0.04;
    if (this.bubble.visible) {
      const r = BIG * size;
      this.bubble.position.set(LIPS[0], LIPS[1] - 0.02 * size, LIPS[2] + r * 0.86);
      this.bubble.scale.set(r * 1.02, r * 0.97, r);
      this.from.copy(this.bubble.position).applyQuaternion(model.world.head).add(head);
    }
    const age = at('burst');
    const on = now.burst >= 0;
    this.splat.visible = on;
    if (on) {
      const size = Math.min(1, 0.72 + age * 0.14) * clamp((SPLAT.lasts - age) / SPLAT.goes, 0.01, 1);
      this.splat.scale.set(size, size, 1);
    }
    this.bits.forEach((b, i) => {
      const k = age / 15;
      b.visible = on && k < 1;
      if (!b.visible) return;
      const a = i * 2.4 + 0.5;
      const out = 0.12 + 0.034 * age * (1 - 0.3 * k) * (1 + 0.5 * ((i * 0.618) % 1));
      b.position.set(this.from.x + Math.cos(a) * out, this.from.y + Math.sin(a) * out - 0.0016 * age * age, this.from.z + 0.1 * Math.sin(i * 1.7));
      b.rotation.z = a;
      const r = 0.034 * (1 - k) * (0.7 + 0.6 * ((i * 0.41) % 1));
      b.scale.set(r * 1.9, r * 0.8, r);
    });
  }

  flash(on) {
    this.material.emissive.setHex(on ? 0xffffff : PINK);
    this.material.emissiveIntensity = on ? 0.35 : 0.14;
  }
}
