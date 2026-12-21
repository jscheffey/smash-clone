// Chud's 3D model for the ?render=3d renderer: loads assets/chud.glb (a sculpt made with Meshy, shrunk,
// painted and given a skeleton; see docs/presentation.md) and poses that skeleton every frame from
// figure.js's poses, or from a Ragdoll while he is launched. Cosmetic: only reads the simulation.
//
// Two spaces: "model" is the file's (metres-ish, +y up, he faces +z, his left is +x, feet at
// FEET); "facing" is the game's side view (+x the way he faces, +y up, +z to the camera).
// figure.js's front limbs are the ones nearer the camera: his right arm and leg.
import { timingOf } from './figure.js';

export const CHUD_URL = new URL('../assets/chud.glb', import.meta.url);

const FEET = -0.952; // model y of his soles
const MODEL_HEIGHT = 1.905;
const SOLE = [[0, -0.2, -0.1], [0.02, -0.2, 0.32]]; // heel and toe, from the foot joint
const YAW = { rest: 0.62, move: 0.3 }; // how far he turns to the camera from a pure side view, radians
const DOWN = Math.PI / 2;

/** Second-slot (P2, P4) colours by region, as sRGB hex: a blue jacket so a mirror match reads. */
export const ALT_COLORS = { jacket: 0x2458c8, trim: 0x163a86, star: 0x2458c8, scarf: 0xf0684c, jeans: 0x3a3a44 };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const ARRAYS = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

/** Read a binary glTF: { json, accessor(i) → { array, size, normalized } }. Tightly packed data only. */
export function readGlb(buffer) {
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error('not a .glb file');
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
  const bin = 28 + jsonLength;
  const accessor = (i) => {
    const a = json.accessors[i];
    const size = SIZES[a.type];
    const start = bin + (json.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0);
    return { array: new ARRAYS[a.componentType](buffer, start, a.count * size), size, normalized: !!a.normalized };
  };
  return { json, accessor };
}

export async function loadChud(url = CHUD_URL) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return readGlb(await res.arrayBuffer());
}

/** How far an elbow folds (radians) for a pose limb drawn at `len` against its resting length. */
export const elbowBend = (len, rest) => clamp((1.55 - len / rest) * 1.7, 0.08, 2.2);
/** The same for a knee: a leg at its resting length is all but straight. */
export const kneeBend = (len, rest) => clamp((1.06 - len / rest) * 2.4, 0.04, 2);

/** One Chud: `object` to add to a scene (world units, origin at the feet) and `pose()`. */
export class ChudModel {
  constructor(THREE, glb, { alt = false, height = 78 } = {}) {
    this.THREE = THREE;
    this.unit = height / MODEL_HEIGHT;
    const { json, accessor } = glb;
    const prim = json.meshes[0].primitives[0];
    const attr = (name) => {
      const a = accessor(prim.attributes[name]);
      return new THREE.BufferAttribute(a.array, a.size, a.normalized);
    };
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', attr('POSITION'));
    geo.setAttribute('normal', attr('NORMAL'));
    geo.setAttribute('color', alt ? this.altColors(accessor, json, prim) : attr('COLOR_0'));
    geo.setAttribute('skinIndex', attr('JOINTS_0'));
    geo.setAttribute('skinWeight', attr('WEIGHTS_0'));
    geo.setIndex(new THREE.BufferAttribute(accessor(prim.indices).array, 1));

    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 });
    this.mesh = new THREE.SkinnedMesh(geo, this.material);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false; // its bounds are the rest pose's

    // Skeleton. `rest` keeps each joint's model-space position.
    this.bones = {};
    this.rest = {};
    const list = json.skins[0].joints.map((n) => {
      const bone = new THREE.Bone();
      bone.name = json.nodes[n].name;
      bone.position.fromArray(json.nodes[n].translation);
      this.bones[bone.name] = bone;
      return bone;
    });
    json.skins[0].joints.forEach((n, i) => {
      for (const c of json.nodes[n].children ?? []) list[i].add(list[json.skins[0].joints.indexOf(c)]);
    });
    const root = this.bones.hips;
    root.updateMatrixWorld(true);
    for (const b of list) this.rest[b.name] = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
    this.mesh.add(root);
    this.mesh.bind(new THREE.Skeleton(list));

    // object (squash, at the feet) → spin (about the body centre) → the skinned mesh.
    this.object = new THREE.Group();
    this.spin = new THREE.Group();
    this.object.add(this.spin);
    this.spin.add(this.mesh);
    this.mesh.scale.setScalar(this.unit);

    // Each limb bone's rest frame: along the bone, with the front of the body as "up".
    this.frames = {};
    for (const S of ['L', 'R']) {
      for (const [a, b] of [['upperArm', 'foreArm'], ['foreArm', 'hand'], ['thigh', 'shin'], ['shin', 'foot']]) {
        const dir = this.rest[b + S].clone().sub(this.rest[a + S]);
        this.frames[a + S] = this.basis(dir, new THREE.Vector3(0, 0, 1)).invert();
      }
    }
    this.world = {}; // bone name → its orientation in facing space this frame
    this.yaw = Math.PI / 2 - YAW.rest;
  }

  altColors(accessor, json, prim) {
    const THREE = this.THREE;
    const colors = accessor(prim.attributes.COLOR_0).array.slice();
    const region = accessor(prim.attributes._REGION).array;
    const names = json.extras.regions;
    // Keep the painted shading: scale the new colour by how light this vertex is in the old one.
    const peak = {};
    for (let i = 0; i < colors.length; i += 4) {
      const r = names[region[i]];
      peak[r] = Math.max(peak[r] ?? 1, colors[i], colors[i + 1], colors[i + 2]);
    }
    const c = new THREE.Color();
    for (let i = 0; i < colors.length; i += 4) {
      const r = names[region[i]];
      if (ALT_COLORS[r] === undefined) continue;
      const k = Math.max(colors[i], colors[i + 1], colors[i + 2]) / peak[r];
      c.setHex(ALT_COLORS[r]); // to linear, like the file's colours
      colors[i] = c.r * k * 255;
      colors[i + 1] = c.g * k * 255;
      colors[i + 2] = c.b * k * 255;
    }
    return new THREE.BufferAttribute(colors, 4, true);
  }

  /** The rotation whose x axis is `dir` and whose y axis is `up` squared up against it. */
  basis(dir, up) {
    const THREE = this.THREE;
    const x = dir.clone().normalize();
    const y = up.clone().addScaledVector(x, -up.dot(x)).normalize();
    const z = new THREE.Vector3().crossVectors(x, y);
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  }

  /** Turn a limb bone to screen angle `a` (figure.js's: 0 forward, π/2 down), `out` toward its side. */
  aim(name, a, out) {
    const THREE = this.THREE;
    const dir = new THREE.Vector3(Math.cos(a), -Math.sin(a), out);
    const front = new THREE.Vector3(Math.sin(a), Math.cos(a), 0);
    this.world[name] = this.basis(dir, front).multiply(this.frames[name]);
  }

  /**
   * Pose him for this frame. `pose` is poseFigure's, `L` his bodyLayout, `rag` a Ragdoll pose
   * (or null), `roll` the angle of a dodge roll's cartwheel.
   */
  pose(f, L, pose, t, { rag = null, roll = 0 } = {}) {
    const THREE = this.THREE;
    const quat = (x, y, z, w) => new THREE.Quaternion(x, y, z, w);
    const turnY = (a) => quat(0, Math.sin(a / 2), 0, Math.cos(a / 2));
    const turnZ = (a) => quat(0, 0, Math.sin(a / 2), Math.cos(a / 2));
    const W = this.world;
    const centre = -L.centreY;

    let limbs = { R: [pose.fa, pose.fl], L: [pose.ba, pose.bl] };
    let lean = pose.lean;
    let rot = pose.rot + roll;
    if (rag) {
      // Launched: the ragdoll's spin, and its trailing limbs with loose elbows and knees.
      rot = rag.theta * rag.facing;
      lean = 0;
      const flop = (l, i, rest) => {
        const [ax, ay] = l.anchor;
        const c = Math.cos(rag.theta);
        const s = Math.sin(rag.theta);
        const x = rag.cx + ax * rag.facing * c - ay * s;
        const y = rag.cy + ax * rag.facing * s + ay * c;
        const a = Math.atan2(l.at[1] - y, (l.at[0] - x) * rag.facing) - rot;
        return [a, rest * (i < 2 ? 1.2 : 0.8) + Math.sin(t * 0.35 + i * 1.9) * rest * 0.15];
      };
      const { frontArm, backArm, frontLeg, backLeg } = rag.limbs;
      limbs = {
        R: [flop(frontArm, 0, L.armSeg), flop(frontLeg, 2, L.legSeg)],
        L: [flop(backArm, 1, L.armSeg), flop(backLeg, 3, L.legSeg)],
      };
    }

    // Body: turned part-way to the camera at rest, closer to side-on in motion; the shoulders
    // twist after the hands; a corkscrew (spinX) really spins him.
    const busy = !!f.move || Math.abs(f.vx) > 0.5 || !f.grounded;
    const want = DOWN - (busy ? YAW.move : YAW.rest);
    this.yaw += (want - this.yaw) * (1 - 0.8 ** clamp(t - (this.lastT ?? t), 0, 30)); // same speed at any frame rate
    this.lastT = t;
    let yaw = this.yaw;
    if (pose.spinX !== 1 && f.move) yaw += Math.max(0, f.stateFrame - timingOf(f.move).startup) * 0.7;
    const twist = rag ? 0 : 0.3 * (Math.cos(limbs.R[0][0]) - Math.cos(limbs.L[0][0]));
    W.hips = turnZ(-lean * 0.35).multiply(turnY(yaw));
    W.spine = turnZ(-lean * 0.7).multiply(turnY(yaw + twist * 0.5));
    W.chest = turnZ(-lean).multiply(turnY(yaw + twist));
    const nod = rag ? Math.sin(t * 0.3) * 0.35 : -lean * 0.45;
    W.head = turnZ(nod).multiply(turnY(yaw - (rag ? 0 : 0.1)));
    const sway = Math.sin(t * 0.22) * 0.08 + clamp(Math.abs(f.vx) * 0.07 + Math.max(0, f.vy) * 0.08, 0, 1.1);
    W.scarf = turnZ(-lean - sway).multiply(turnY(yaw + twist));

    const grounded = f.grounded && !rag && f.state !== 'ledge' && f.state !== 'ledgeclimb';
    for (const S of ['R', 'L']) {
      const side = S === 'R' ? 1 : -1; // toward the camera, or away
      const [[armA, armLen], [legA, legLen]] = limbs[S];
      const arm = elbowBend(armLen, L.armSeg);
      // figure.js draws arms in the leaning torso's frame.
      const splay = side * 0.22 * (1 - 0.6 * Math.abs(Math.cos(armA)));
      this.aim(`upperArm${S}`, armA + lean + arm * 0.5, splay);
      this.aim(`foreArm${S}`, armA + lean - arm * 0.5, splay * 0.3);
      W[`hand${S}`] = W[`foreArm${S}`];
      const fist = pose.palms ? 0 : f.move || f.shielding ? 1.15 : 0.45;
      W[`fingers${S}`] = W[`foreArm${S}`].clone().multiply(turnZ(side * fist));
      // An arm thrown past its real reach grows a little, fist and all.
      this.bones[`upperArm${S}`].scale.setScalar(clamp(0.6 + 0.25 * (armLen / L.armSeg), 1, 1.3));

      const leg = kneeBend(legLen, L.legSeg);
      this.aim(`thigh${S}`, legA - leg * 0.5, side * 0.1);
      this.aim(`shin${S}`, legA + leg * 0.5, side * 0.04);
      this.bones[`thigh${S}`].scale.setScalar(clamp(0.55 + 0.35 * (legLen / L.legSeg), 1, 1.25));
      // Planted feet stay flat, toes a little to the camera; a leg in the air carries its foot.
      const flat = grounded && Math.abs(legA - DOWN) < 0.75;
      W[`foot${S}`] = flat ? turnY(DOWN - 0.3) : W[`shin${S}`];
    }

    // Orientations are absolute; bones want them relative to their parent.
    for (const [name, bone] of Object.entries(this.bones)) {
      const parent = W[bone.parent?.name];
      bone.quaternion.copy(W[name]);
      if (parent) bone.quaternion.premultiply(parent.clone().invert());
    }

    // Hips: at standing height, or wherever puts the lower foot on the floor.
    const hips = this.bones.hips;
    hips.position.set(0, this.rest.hips.y - FEET - pose.dy / this.unit, 0);
    if (grounded) hips.position.y -= this.lowestSole();

    this.object.scale.set(pose.sx, pose.sy, pose.sx);
    this.spin.rotation.z = -rot;
    // Lying flat, the middle of him is near the floor rather than half his height up.
    const lie = rag && f.grounded ? Math.abs(Math.sin(rot)) * (centre - 0.3 * this.unit) : 0;
    this.spin.position.set((pose.tremble ?? 0) + centre * -Math.sin(rot), centre * (1 - Math.cos(rot)) - lie, 0);
  }

  /** The lowest heel or toe, in model units above the hips' parent's origin. */
  lowestSole() {
    const THREE = this.THREE;
    let low = Infinity;
    for (const S of ['L', 'R']) {
      const chain = [`foot${S}`, `shin${S}`, `thigh${S}`, 'hips'].map((n) => this.bones[n]);
      for (const p of SOLE) {
        const v = new THREE.Vector3(...p);
        for (const b of chain) v.multiply(b.scale).applyQuaternion(b.quaternion).add(b.position);
        low = Math.min(low, v.y);
      }
    }
    return low;
  }

  flash(on) {
    this.material.emissive.setHex(on ? 0xffffff : 0x000000);
    this.material.emissiveIntensity = on ? 0.35 : 0;
  }
}
