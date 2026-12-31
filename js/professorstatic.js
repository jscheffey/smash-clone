// The Professor's back air on his model (every 3D page): he rubs his hair up with both hands, his eyes
// screwed shut, and throws his head back; it stands on end, three times the size of him, and whoever is
// behind him gets all of it. Then it smokes a little, and nobody is more surprised than he is. How he
// moves for it is in professormoves.js. In model units. Cosmetic: it only reads the fighter.
import { Face, fading, squeezed } from './faces.js';
import { dressPlain } from './materials3d.js';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
/** A number from −1 to 1 that looks random and is always the same for the same `n`. */
const odd = (n) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};

// ---- His face -----------------------------------------------------------------------------------
const EYES = [-1, 1].map((side) => ({ x: side * 0.074, y: 0.568, wide: 0.04, tall: 0.03, fade: 0.045 }));
const eyes = (by, x, y) => EYES.reduce((up, eye) => up + squeezed(eye, by, x, y), 0);
const brows = (x, y) => (1 - fading(0.588, 0.612, y)) * fading(0.69, 0.76, y) * fading(0.17, 0.22, Math.abs(x));
/** How much of what his moustache does a corner of his face does too: it is all of a piece with his lip. */
const tache = (x, y) => fading(1, 1.8, Math.sqrt((x / 0.135) ** 2 + ((y - 0.466) / 0.05) ** 2));
const TURN = 0.42; // his head: round to the camera while he is at it (radians)

export const LOOKS = {
  /** Rubbing it up: eyes screwed shut, brows down on them. */
  rub(region, x, y, z) {
    if (z < 0.03 || region === 'hair') return null;
    return [x, y + eyes(0.1, x, y) - 0.02 * brows(x, y), z];
  },
  /** And there it goes: eyes as wide as they will go, brows in his hair, and his moustache on end too. */
  shock(region, x, y, z) {
    if (z < 0.03 || region === 'hair') return null;
    const k = tache(x, y);
    const out = Math.abs(x) / 0.13;
    const jag = 0.01 * odd(Math.round(x * 90) * 3.1 + Math.round(y * 60));
    return [x * (1 + 0.26 * k), y + eyes(1.45, x, y) + 0.05 * brows(x, y) + k * (0.055 * out * out + jag), z + k * (0.02 + jag)];
  },
};

// ---- His hair, on end -------------------------------------------------------------------------------
const AHEAD = 2; // steps before the blow that it goes off
const FULL = 1.3; // times its size: what the move hits, filled
const MOST = 1.55; // (and no bigger, however charged it is already)
const POP = [0.5, 0.42]; // the spring it goes out with: in two steps, and past it
const QUILLS = 46;
const BALL = { at: [0, 0.13, -0.05], r: 0.27 }; // the middle of his hair from its joint, and how far out the quills start
const BOLTS = 7;
const SMOKE = 6; // puffs
const SMOKES = 26; // steps each of them lasts

export class Static {
  constructor(THREE, model, { json, accessor, spark, map }) {
    this.THREE = THREE;
    this.model = model;
    this.face = new Face(THREE, model.mesh.geometry, json, accessor, LOOKS);
    this.now = { size: 0, rub: 0, shock: 0, smoke: 0 };
    this.was = { ...this.now };
    this.growing = 0;
    this.time = 0;
    this.live = false; // current in it
    this.hair = dressPlain(THREE, new THREE.MeshStandardMaterial({ color: this.shade(json, accessor), roughness: 0.6, emissive: 0x9fd8ff, emissiveIntensity: 0 }), 'hair');
    this.quills = new THREE.Mesh(this.needles(), this.hair);
    this.quills.castShadow = true;
    this.quills.frustumCulled = false;
    this.quills.visible = false;
    this.quills.position.set(...BALL.at);
    (model.bones.hair ?? model.bones.head).add(this.quills);
    this.ends = new THREE.Object3D(); // of it, straight up: for the trail and the burst (demolition/swings.js)
    this.ends.position.set(BALL.at[0], BALL.at[1] + 0.34, BALL.at[2]);
    (model.bones.hair ?? model.bones.head).add(this.ends);
    this.bolts = Array.from({ length: BOLTS }, () => spark(8));
    this.crown = new THREE.Vector3(); // the middle of his hair, as he faces (from his feet)
    this.puffs = Array.from({ length: SMOKE }, () => {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, opacity: 0, depthWrite: false, color: 0x868998 }));
      m.visible = false;
      return m;
    });
    this.q = new THREE.Quaternion();
    this.up = new THREE.Vector3(0, 1, 0);
    this.none = new THREE.Vector3();
  }

  /** What his hair is painted, on the whole. */
  shade(json, accessor) {
    const prim = json.meshes[0].primitives[0];
    const region = accessor(prim.attributes._REGION).array;
    const colour = this.model.mesh.geometry.getAttribute('color');
    const hair = json.extras.regions.indexOf('hair');
    const sum = [0, 0, 0, 0];
    for (let v = 0; v < colour.count; v++) {
      if (region[v * 4] !== hair) continue;
      sum[0] += colour.getX(v);
      sum[1] += colour.getY(v);
      sum[2] += colour.getZ(v);
      sum[3]++;
    }
    const n = sum[3] || 1;
    return new this.THREE.Color(sum[0] / n, sum[1] / n, sum[2] / n);
  }

  /** Locks of it, standing straight out all round but for where his face is: a point to each, and a kink on the way. */
  needles() {
    const { THREE } = this;
    const [pos, index] = [[], []];
    const sides = 5;
    let made = 0;
    for (let i = 0; made < QUILLS && i < QUILLS * 3; i++) {
      // Evenly over a ball.
      const y = 1 - (2 * (i + 0.5)) / (QUILLS * 1.5);
      if (y < -0.75) break;
      const a = i * 2.39996;
      const ring = Math.sqrt(1 - y * y);
      const d = new THREE.Vector3(Math.cos(a) * ring, y, Math.sin(a) * ring);
      if (d.z > 0.35 && d.y < 0.62) continue; // his face
      const side = new THREE.Vector3(-d.z, 0.2, d.x).normalize();
      const up = new THREE.Vector3().crossVectors(d, side).normalize();
      const long = 0.2 + 0.07 * odd(i * 3.7);
      const kink = 0.03 * odd(i * 1.9);
      const base = made++ * (sides * 3 + 1);
      [[0.62, 0.07, 0], [1.02, 0.042, 1], [1.04 + long * 1.6, 0.024, -0.8]].forEach(([out, r, bend]) => {
        for (let k = 0; k < sides; k++) {
          const b = (k / sides) * TAU;
          const p = d.clone().multiplyScalar(BALL.r * out).addScaledVector(side, Math.cos(b) * r + bend * kink).addScaledVector(up, Math.sin(b) * r);
          pos.push(p.x, p.y, p.z);
        }
      });
      const tip = d.clone().multiplyScalar(BALL.r * 1.04 + long);
      pos.push(tip.x, tip.y, tip.z);
      for (let r = 0; r < 2; r++) for (let k = 0; k < sides; k++) {
        const [p, q] = [base + r * sides + k, base + r * sides + ((k + 1) % sides)];
        index.push(p, q, p + sides, q, q + sides, p + sides);
      }
      for (let k = 0; k < sides; k++) index.push(base + 2 * sides + k, base + 2 * sides + ((k + 1) % sides), base + 3 * sides);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    return geo;
  }

  /** One simulation step. (A hit holds everybody still for a moment, but not the current.) */
  step(f, t) {
    const { now } = this;
    this.was = { ...now };
    this.time = t;
    if (f.frozen) return;
    const move = f.state === 'attack' && f.moveId === 'bair' ? f.move : null;
    const off = move && move.startup - AHEAD;
    this.live = !!move && f.stateFrame >= off && f.stateFrame < move.startup + move.active;
    const rubbing = !!move && f.stateFrame < off;
    this.growing += ((this.live ? 1 : 0) - now.size) * (this.live ? POP[0] : 0.13) - this.growing * POP[1];
    now.size = Math.max(0, now.size + this.growing);
    if (!this.live && now.size < 0.01) now.size = this.growing = 0;
    now.rub += clamp((rubbing ? 1 : 0) - now.rub, -0.6, 0.35);
    now.shock += clamp((this.live || (move && !rubbing) ? 1 : 0) - now.shock, -0.1, 0.7);
    if (this.live) now.smoke = 1;
    else now.smoke = Math.max(0, now.smoke - 0.022);
  }

  /** Before he is put together: his head, a little way round to the camera. */
  finish(world, alpha) {
    const k = lerp(this.was.shock, this.now.shock, alpha);
    if (k > 0.001) world.head.multiply(this.q.setFromAxisAngle(this.up, -TURN * k));
  }

  /** How many times its size his hair is, on top of the `big` that its charge makes it. */
  size(big, alpha) {
    const k = lerp(this.was.size, this.now.size, alpha);
    return k > 0 ? lerp(big, Math.min(big * FULL, MOST), k) / big : 1;
  }

  /** Once the bones are set; `head` is where his head joint is, as he faces (from his feet). */
  draw(head, alpha) {
    const { model, was, now, crown } = this;
    const at = (k) => lerp(was[k], now[k], alpha);
    this.face.show({ rub: at('rub'), shock: at('shock') });
    const size = at('size');
    const t = this.time + alpha;
    const beat = Math.floor(t / 2);
    this.quills.visible = size > 0.05;
    this.quills.scale.setScalar(0.45 + 0.62 * Math.min(size, 1.2));
    const shiver = this.live ? 0.09 : 0;
    this.quills.rotation.set(shiver * odd(beat), shiver * odd(beat + 5), shiver * odd(beat + 9));
    this.hair.emissiveIntensity = this.live ? 0.12 + 0.12 * odd(beat * 1.3) : 0;

    const hair = model.bones.hair ?? model.bones.head;
    const big = hair.scale.x;
    crown.set(...BALL.at).multiplyScalar(big).add(hair === model.bones.head ? this.none : hair.position).applyQuaternion(model.world.head).add(head);
    // Off the ends of it, all round but for his own side, and never twice the same.
    for (const [i, bolt] of this.bolts.entries()) {
      bolt.mesh.visible = false;
      if (!this.live || odd(beat * 2.3 + i * 7) < -0.55) continue;
      const a = Math.PI + (i / (BOLTS - 1) - 0.5) * 3.7 + 0.3 * odd(beat + i * 3);
      const [r0, r1] = [0.3 * big, (0.5 + 0.13 * odd(beat * 1.7 + i)) * big];
      const way = (r) => [crown.x + Math.cos(a) * r, crown.y + Math.sin(a) * r, crown.z + 0.2];
      bolt.strike(way(r0), way(r1), 0.1, 0.05, beat * 3.3 + i * 17);
    }
    // And afterwards it smokes.
    const smoke = this.live ? 0 : at('smoke');
    for (const [i, m] of this.puffs.entries()) {
      const age = t / SMOKES + i / SMOKE;
      const k = age % 1;
      m.visible = smoke > 0.02;
      if (!m.visible) continue;
      const n = odd(i * 12.9 + Math.floor(age) * 4.1);
      m.position.set(crown.x + n * 0.2 + 0.05 * Math.sin(age * 9), crown.y + 0.16 + k * 0.66, crown.z + 0.1);
      m.scale.setScalar(0.16 + 0.34 * k);
      m.material.rotation = n * 3 + k;
      m.material.opacity = 0.95 * smoke * Math.min(1, k * 6) * (1 - k);
    }
  }
}
