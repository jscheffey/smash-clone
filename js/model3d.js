// A fighter's 3D model for the ?render=3d renderer: loads its .glb (a sculpt made with Meshy,
// shrunk, painted and given a skeleton; see docs/presentation.md) and poses that skeleton every frame
// from the joint channels of an Animator (anim3d.js). What differs between fighters is its entry in
// models3d.js. Cosmetic: only reads the simulation.
//
// Two spaces: "model" is the file's (metres-ish, +y up, it faces +z, its left is +x, feet at
// FEET); "facing" is the game's side view (+x the way the fighter faces, +y up, +z to the camera).
// figure.js's front limbs are the ones nearer the camera: the model's right arm and leg.
import { ChudClips } from './chudclips.js';
import { timingOf } from './figure.js';
import { dress } from './materials3d.js';

const FEET = -0.952; // model y of the soles
export const MODEL_HEIGHT = 2.0;
const DOWN = Math.PI / 2;
const TURN = Math.PI * 2;
const PALM = 0.07; // from the wrist to the middle of the palm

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

export async function loadGlb(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return readGlb(await res.arrayBuffer());
}

/**
 * One fighter's model: `object` to add to a scene (world units, origin at the feet), `step()` once per
 * simulation step, `pose()` per drawn frame. `spec` is its entry in models3d.js.
 */
export class FighterModel {
  constructor(THREE, spec, glb, { alt = false, height = 78, clips = null } = {}) {
    this.THREE = THREE;
    this.spec = spec;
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
    // Which region each corner is, and how light gets at it (tools/shade.js): what he is made of there.
    geo.setAttribute('shade', new THREE.BufferAttribute(accessor(prim.attributes._REGION).array, 4, true));
    geo.setIndex(new THREE.BufferAttribute(accessor(prim.indices).array, 1));

    this.material = dress(THREE, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0 }), json.extras.regions, spec.stuff);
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
    this.bones.head.scale.setScalar(json.extras.headScale ?? 1);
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
    this.outline = this.outermost(geo, list);
    this.world = {}; // bone name → its orientation in facing space this frame
    this.anim = spec.animator();
    this.body = this.anim.body;
    this.clips = clips && (spec.clipPlayer ? spec.clipPlayer(clips) : new ChudClips(clips));
    this.mood = null; // (world, hips, c, f, alpha): a last say in the pose (demolition/alive.js)
    this.steady = null; // (world, side): and in one side's limbs, once the hands are where they belong (flow.js)
    this.easeBat = null; // (chest, grip, dir): and in where the Slugger's bat goes (flow.js)
    this.extra = spec.attach?.(THREE, this, { alt, json, accessor }) ?? null; // what the skinned mesh can't do
  }

  /** Each bone's outermost points, from its joint: what can touch the floor when he is on it (the `floor` channel). */
  outermost(geo, list) {
    const { position, skinIndex, skinWeight } = geo.attributes;
    const ways = [];
    for (let i = 0; i < 16; i++) for (const z of [-0.5, 0.5]) ways.push([Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8), z]);
    const best = list.map(() => ways.map(() => ({ far: -Infinity, v: -1 })));
    for (let v = 0; v < position.count; v += 2) {
      let most = 0;
      for (let j = 1; j < 4; j++) if (skinWeight.getComponent(v, j) > skinWeight.getComponent(v, most)) most = j;
      const mine = best[skinIndex.getComponent(v, most)];
      const [x, y, z] = [position.getX(v), position.getY(v), position.getZ(v)];
      // (As modelled he faces the viewer: his front, z, is the way he faces.)
      ways.forEach(([a, b, c], i) => {
        const far = z * a + y * b + x * c;
        if (far > mine[i].far) [mine[i].far, mine[i].v] = [far, v];
      });
    }
    return Object.fromEntries(list.map((bone, i) => [bone.name, [...new Set(best[i].map((b) => b.v))].filter((v) => v >= 0)
      .map((v) => new this.THREE.Vector3().fromBufferAttribute(position, v).sub(this.rest[bone.name]))]));
  }

  /** As posed and turned over by `turned` about (0, `centre`): how low his lowest point is, and where his middle is across. */
  lowest(turned, centre) {
    const [cos, sin] = [Math.cos(turned), Math.sin(turned)];
    const at = {};
    const v = (this.point ??= new this.THREE.Vector3());
    let low = Infinity;
    const place = (bone, from) => {
      const p = (at[bone.name] = from);
      const grown = bone.scale.x;
      for (const q of this.outline[bone.name] ?? []) {
        v.copy(q).multiplyScalar(grown).applyQuaternion(this.world[bone.name]).add(p);
        low = Math.min(low, centre + (v.y - centre) * cos - v.x * sin);
      }
      for (const child of bone.children) {
        if (child.isBone && this.world[child.name]) place(child, child.position.clone().multiplyScalar(grown).applyQuaternion(this.world[bone.name]).add(p));
      }
    };
    place(this.bones.hips, this.bones.hips.position.clone());
    const middle = at.hips.clone().lerp(at.head, 0.45);
    return { low, across: middle.x * cos + (middle.y - centre) * sin };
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
      if (this.spec.alt[r] === undefined) continue;
      const k = Math.max(colors[i], colors[i + 1], colors[i + 2]) / peak[r];
      c.setHex(this.spec.alt[r]); // to linear, like the file's colours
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

  /** Turn a limb bone to screen angle `a` (figure.js's: 0 forward, π/2 down), `out` toward the camera. */
  aim(name, a, out) {
    const THREE = this.THREE;
    const dir = new THREE.Vector3(Math.cos(a), -Math.sin(a), out);
    const front = new THREE.Vector3(Math.sin(a), Math.cos(a), 0);
    this.world[name] = this.basis(dir, front).multiply(this.frames[name]);
  }

  /** Bend a leg so the ankle reaches `to` from the hip joint `from`, knee forward (two-bone IK). */
  reach(S, from, to) {
    const THREE = this.THREE;
    const d = to.clone().sub(from);
    const { thigh, shin: calf } = this.body;
    const full = thigh + calf;
    const grow = clamp(d.length() / (full * 0.995), 1, 1.25); // a kick past its reach stretches a little
    const [a, b] = [thigh * grow, calf * grow];
    const len = clamp(d.length(), 0.12, (a + b) * 0.999);
    d.normalize();
    // Knee side: ahead of the leg, whichever way it points.
    const front = new THREE.Vector3(-d.y, d.x, 0).normalize();
    const cos = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1);
    const knee = d.clone().multiplyScalar(a * cos).addScaledVector(front, a * Math.sqrt(1 - cos * cos));
    const shin = d.multiplyScalar(len).sub(knee);
    const ahead = (v) => new THREE.Vector3(-v.y, v.x, 0);
    this.world[`thigh${S}`] = this.basis(knee, ahead(knee)).multiply(this.frames[`thigh${S}`]);
    this.world[`shin${S}`] = this.basis(shin, ahead(shin)).multiply(this.frames[`shin${S}`]);
    this.bones[`thigh${S}`].scale.setScalar(grow);
  }

  /** Advance the animation one simulation step (see Animator.step for `ctx`). */
  step(f, L, t, ctx) {
    this.anim.step(f, L, t, ctx);
    this.clips?.step(f, ctx);
    this.extra?.step(f, t, ctx);
  }

  /** Pose it `alpha` of the way between the last two steps. `lie`: launched and lying on the floor. */
  pose(f, L, alpha = 1, { lie = false, tremble = 0 } = {}) {
    const THREE = this.THREE;
    const turn = (x, y, z, a) => new THREE.Quaternion(x * Math.sin(a / 2), y * Math.sin(a / 2), z * Math.sin(a / 2), Math.cos(a / 2));
    const turnY = (a) => turn(0, 1, 0, a);
    const turnZ = (a) => turn(0, 0, 1, a);
    const turnX = (a) => turn(1, 0, 0, a);
    const c = this.anim.sample(alpha);
    const W = this.world;
    const centre = -L.centreY;

    // A corkscrew (a Rising move) really spins them.
    let yaw = c.yaw;
    if (f.move?.pose === 'rise') yaw += Math.max(0, f.stateFrame + alpha - timingOf(f.move).startup) * (this.spec.riseSpin ?? 0);
    // The spine shares out the lean and the twist, bottom to top.
    W.hips = turnX(c.sway).multiply(turnZ(-c.lean * 0.3)).multiply(turnY(yaw + c.hipTwist));
    W.spine = turnZ(-c.lean * 0.7).multiply(turnY(yaw + (c.hipTwist + c.twist) * 0.5));
    W.chest = turnX(-c.sway * 0.7).multiply(turnZ(-c.lean)).multiply(turnY(yaw + c.twist));
    W.head = turnZ(-c.lean - c.nod).multiply(turnY(yaw - 0.1 + c.twist * 0.15)); // eyes stay on the other fighter
    W.scarf = turnZ(-c.lean - c.scarf).multiply(turnY(yaw + c.twist));

    for (const [S, side] of [['R', 'N'], ['L', 'F']]) {
      const z = S === 'R' ? 1 : -1; // toward the camera, or away
      const a = c[`arm${side}`] + c.lean; // figure.js's arms are in the leaning torso's frame
      const bend = Math.max(0.03, c[`bend${side}`]);
      // Elbows out to the side, less so when the arm is level (a wide body keeps more of it).
      const splay = z * c[`out${side}`] * (1 - (this.spec.tuck ?? 0.6) * Math.abs(Math.cos(a)));
      this.aim(`upperArm${S}`, a + bend * 0.5, splay);
      this.aim(`foreArm${S}`, a - bend * 0.5, splay * 0.3);
      this.bones[`upperArm${S}`].scale.setScalar(Math.max(0.9, c[`grow${side}`]));
      W[`hand${S}`] = turnZ(c[`wrist${side}`]).multiply(W[`foreArm${S}`]);
      W[`fingers${S}`] = W[`hand${S}`].clone().multiply(turnZ(z * c.fist));
    }

    // Hips, no higher than the planted feet let the legs reach; then the legs down to the feet.
    const hips = new THREE.Vector3(c.hipX, c.hipY, 0);
    const joint = (S) => this.rest[`thigh${S}`].clone().sub(this.rest.hips).applyQuaternion(W.hips);
    const { ankle, z: hipZ, thigh, shin } = this.body;
    const foot = (S, side) => new THREE.Vector3(c[`foot${side}x`], c[`foot${side}y`] + ankle, (S === 'R' ? 1 : -1) * hipZ * (this.spec.stance ?? 1.15));
    const legs = [['R', 'N'], ['L', 'F']].map(([S, side]) => [S, side, joint(S), foot(S, side)]);
    if (f.grounded) {
      const most = (thigh + shin) * 0.99;
      for (const [, side, j, to] of legs) {
        if (c[`foot${side}y`] > 0.03) continue;
        const across = (to.x - hips.x - j.x) ** 2 + (to.z - j.z) ** 2;
        hips.y = Math.min(hips.y, to.y - j.y + Math.sqrt(Math.max(0.01, most * most - across)));
      }
    }
    for (const [S, side, j, to] of legs) {
      this.reach(S, j.add(hips), to);
      W[`foot${S}`] = turnZ(c[`foot${side}p`]).multiply(turnY(DOWN - 0.3));
    }
    // Where a clip is playing it takes over, turned the way the procedural pose has him facing.
    const clip = this.clips?.sample(alpha);
    if (clip) {
      const face = turnY(this.spec.clipYaw ?? yaw);
      // Fingers keep their own curl against the hand: the clips' fists don't suit his one-piece mitt.
      const curl = ['R', 'L'].map((S) => W[`hand${S}`].clone().invert().multiply(W[`fingers${S}`]));
      this.clips.data.joints.forEach((name, j) => {
        if (name === 'scarf' || name.startsWith('fingers')) return;
        const q = new THREE.Quaternion().fromArray(clip.q, j * 4).premultiply(face);
        W[name].slerp(q, clip.weight);
      });
      ['R', 'L'].forEach((S, i) => W[`fingers${S}`].copy(W[`hand${S}`]).multiply(curl[i]));
      W.scarf?.slerp(turnZ(-c.scarf).multiply(W.chest.clone()), clip.weight);
      hips.lerp(new THREE.Vector3().fromArray(clip.hips).applyQuaternion(face), clip.weight);
      for (const name of ['upperArmR', 'upperArmL', 'thighR', 'thighL']) {
        const s = this.bones[name].scale.x;
        this.bones[name].scale.setScalar(s + (1 - s) * clip.weight); // no stretched limbs in a clip
      }
    }
    this.mood?.(W, hips, c, f, alpha);
    this.bones.hips.position.copy(hips);

    this.spec.finish?.(this, W, c, f, alpha, L);
    // Orientations are absolute; bones want them relative to their parent.
    for (const [name, bone] of Object.entries(this.bones)) {
      const parent = W[bone.parent?.name];
      bone.quaternion.copy(W[name]);
      if (parent) bone.quaternion.premultiply(parent.clone().invert());
    }

    const wide = Math.max(0.03, c.sx); // folded thin (the Wormhole), the spring carries on past nothing: never inside out
    this.object.scale.set(wide, c.sy, wide);
    const turned = c.rot + c.tip;
    this.spin.rotation.z = -turned;
    // Lying flat, the middle of the body is near the floor rather than half its height up.
    const down = Math.abs(Math.sin(turned)) * Math.max(lie ? 1 : 0, c.flat) * (centre - 0.3 * this.unit);
    this.spin.position.set(tremble + centre * -Math.sin(turned), centre * (1 - Math.cos(turned)) - down, 0);
    if (c.floor > 0.01) {
      // Rolling on the floor: on whatever part of him is lowest, and over the place he is at.
      const { low, across } = this.lowest(turned, centre / this.unit);
      this.spin.position.y -= low * this.unit * c.floor;
      this.spin.position.x -= across * this.unit * c.floor * Math.min(1, Math.abs(turned) * 2, Math.abs(TURN - turned) * 2);
    }
    this.extra?.draw(f, c, alpha);
  }

  /**
   * After pose(): bend arm `S` so its palm is on `target` (scene), blended in by `k`. Two-bone reach with
   * the elbow down and out (out and forward for something overhead), and a cartoon stretch for
   * whatever is just out of reach. Returns how far short the palm is (scene units).
   */
  grasp(S, target, k) {
    const THREE = this.THREE;
    const { bones, mesh, world: W } = this;
    const [upper, fore, hand, fingers] = [`upperArm${S}`, `foreArm${S}`, `hand${S}`, `fingers${S}`];
    mesh.updateWorldMatrix(true, true);
    const shoulder = mesh.worldToLocal(bones[upper].getWorldPosition(new THREE.Vector3()));
    const d = mesh.worldToLocal(target.clone()).sub(shoulder);
    const s = bones[upper].scale.x;
    const [a0, b0] = [bones[fore].position.length() * s, (bones[hand].position.length() + PALM) * s];
    const far = d.length();
    const grow = clamp(far / ((a0 + b0) * 0.97), 0.95, 1.45);
    const [a, b] = [a0 * grow, b0 * grow];
    const len = clamp(far, Math.abs(a - b) + 0.03, (a + b) * 0.999);
    d.normalize();
    const over = clamp(d.y, 0, 1);
    const z = S === 'R' ? 1 : -1;
    // Elbows go down and out to the side; overhead, out along the line of the shoulders, however far he
    // has turned to the camera.
    const line = mesh.worldToLocal(bones[S === 'R' ? 'upperArmL' : 'upperArmR'].getWorldPosition(new THREE.Vector3())).sub(shoulder).negate().setY(0).normalize();
    const pole = new THREE.Vector3(-0.35 + over * 0.9, -1 + over * 0.7, 0).addScaledVector(new THREE.Vector3(0, 0, z).lerp(line, over), 0.55 + over * 0.6);
    pole.addScaledVector(d, -pole.dot(d)).normalize();
    const cos = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1);
    const elbow = d.clone().multiplyScalar(a * cos).addScaledVector(pole, a * Math.sqrt(1 - cos * cos));
    const rest = d.clone().multiplyScalar(len).sub(elbow);
    const front = pole.clone().negate();
    const curl = W[hand].clone().invert().multiply(W[fingers]);
    const bend = W[fore].clone().invert().multiply(W[hand]);
    W[upper].slerp(this.basis(elbow, front).multiply(this.frames[upper]), k);
    W[fore].slerp(this.basis(rest, front).multiply(this.frames[fore]), k);
    W[hand].copy(W[fore]).multiply(bend.slerp(new THREE.Quaternion(), k));
    W[fingers].copy(W[hand]).multiply(curl);
    bones[upper].scale.setScalar(s * (1 + (grow - 1) * k));
    for (const name of [upper, fore, hand, fingers]) {
      bones[name].quaternion.copy(W[bones[name].parent.name]).invert().multiply(W[name]);
    }
    return Math.max(0, far - (a + b)) * this.unit;
  }

  flash(on) {
    this.material.emissive.setHex(on ? 0xffffff : 0x000000);
    this.material.emissiveIntensity = on ? 0.35 : 0;
    this.extra?.flash(on);
  }
}
