// A floppy body for a fighter that has been knocked limp: points at the joints of its 3D model,
// held together by distance constraints and dropped on the stage's surfaces, then used to turn the
// model's bones. The simulation still says where the fighter is (the hips follow it in the air);
// this only decides how the body hangs from there. Somebody held in a grab is one too, carried by the
// end that is held (grapple3d.js). Cosmetic: nothing in the fight reads it.
//
// Positions are in scene units (wu, +y up), depth (z) included.
import { leftOver, mirrorTurn, otherSide } from './flow.js';
import { mirrored, rolled } from './roll.js';

const GRAVITY = 0.8; // wu/frame², as the fighters fall
const SUBSTEPS = 2;
const ITERATIONS = 7;
const DEPTH = 26; // wu either side of the fighting plane
const GO = 9; // steps in which the animation it took over from is let go of
const ROLL = 0.45; // radians a step that a limb rolls about its own length, at most

// Joint: which bone it starts at, and how big it is (model units) for collisions.
const JOINTS = {
  hips: ['hips', 0.2], chest: [null, 0.24], neck: ['head', 0.17], crown: [null, 0.2],
  shR: ['upperArmR', 0.11], elR: ['foreArmR', 0.08], haR: ['handR', 0.1],
  shL: ['upperArmL', 0.11], elL: ['foreArmL', 0.08], haL: ['handL', 0.1],
  hjR: ['thighR', 0.13], knR: ['shinR', 0.1], ftR: ['footR', 0.11],
  hjL: ['thighL', 0.13], knL: ['shinL', 0.1], ftL: ['footL', 0.11],
};
export const NAMES = Object.keys(JOINTS);
// In the air, how much of the simulation's correction to the hips each joint gets: the further from
// them, the less, so that hands, feet and head lag behind and get dragged along.
const CARRY = {
  hips: 1, hjR: 0.95, hjL: 0.95, chest: 0.85, shR: 0.82, shL: 0.82, neck: 0.78, crown: 0.5,
  knR: 0.65, knL: 0.65, elR: 0.55, elL: 0.55, ftR: 0.42, ftL: 0.42, haR: 0.32, haL: 0.32,
};
const TORSO = ['hips', 'chest', 'neck', 'shR', 'shL', 'hjR', 'hjL'];
const BONES = [['neck', 'crown'], ['shR', 'elR'], ['elR', 'haR'], ['shL', 'elL'], ['elL', 'haL'], ['hjR', 'knR'], ['knR', 'ftR'], ['hjL', 'knL'], ['knL', 'ftL']];
// Never closer than this share of their resting distance: stops joints folding through each other.
const APART = [
  ['chest', 'crown', 0.85], ['shR', 'haR', 0.45], ['shL', 'haL', 0.45], ['hjR', 'ftR', 0.55], ['hjL', 'ftL', 0.55],
  ['chest', 'haR', 0.5], ['chest', 'haL', 0.5], ['chest', 'knR', 0.55], ['chest', 'knL', 0.55], ['knR', 'knL', 0.8], ['ftR', 'ftL', 0.6],
];

const LIMBS = ['R', 'L'].flatMap((S) => ['upperArm', 'foreArm', 'thigh', 'shin'].map((n) => n + S));

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export class Ragdoll3 {
  constructor(THREE, model, key) {
    this.THREE = THREE;
    this.model = model;
    this.key = key;
    const unit = model.unit;
    const rest = model.rest;
    const at = (bone) => rest[bone].toArray();
    const resting = {};
    for (const [name, [bone]] of Object.entries(JOINTS)) if (bone) resting[name] = at(bone);
    resting.chest = resting.shR.map((v, i) => (v + resting.shL[i]) / 2);
    resting.crown = [resting.neck[0], resting.neck[1] + (key === 'kettle' ? 0.14 : 0.3), resting.neck[2]];
    this.rest = resting;
    // The jug is a lot of body.
    const wide = key === 'kettle' ? { hips: 1.6, chest: 1.6, neck: 1.2, crown: 0.6 } : {};
    this.radius = Object.fromEntries(Object.entries(JOINTS).map(([name, [, r]]) => [name, r * (wide[name] ?? 1) * unit]));
    this.links = [];
    const link = (a, b, k, min = false) => this.links.push([a, b, distance(resting[a], resting[b]) * unit * k, min]);
    for (let i = 0; i < TORSO.length; i++) for (let j = i + 1; j < TORSO.length; j++) link(TORSO[i], TORSO[j], 1);
    for (const [a, b] of BONES) link(a, b, 1);
    for (const [a, b, k] of APART) link(a, b, k, true);
    this.p = Object.fromEntries(NAMES.map((n) => [n, new THREE.Vector3()]));
    this.prev = Object.fromEntries(NAMES.map((n) => [n, new THREE.Vector3()]));
    this.was = Object.fromEntries(NAMES.map((n) => [n, new THREE.Vector3()])); // a whole step ago, to draw it in between
    this.depth = {};
    this.fronts = {}; // which way the front of each limb was, last drawn (roll.js)
    this.clock = 0; // steps
    this.drawn = 0; // and what it stood at then
    this.from = null; // the pose they were in when it took over
    this.over = {}; // which way round each bone comes from the animation to this
    this.weight = 0;
    this.active = false;
    this.gravity = GRAVITY;
    this.free = false; // swung right round someone: not kept near the fighting plane
    this.v = new THREE.Vector3();
    this.q = new THREE.Quaternion();
  }

  /** Where the model's joints are as it was last posed (scene), into `out` ({ joint: Vector3 }). */
  read(out) {
    const { bones, mesh } = this.model;
    mesh.parent.updateWorldMatrix(true, true);
    for (const [name, [bone]] of Object.entries(JOINTS)) if (bone) bones[bone].getWorldPosition(out[name]);
    out.chest.copy(out.shR).add(out.shL).multiplyScalar(0.5);
    const up = this.v.copy(out.neck).sub(out.chest);
    if (up.lengthSq() < 1) up.set(0, 1, 0);
    out.crown.copy(out.neck).addScaledVector(up.normalize(), distance(this.rest.neck, this.rest.crown) * this.model.unit);
    return out;
  }

  /** Take over from the pose the model is in now, moving at (vx, vy) (scene, wu/frame) and spinning. */
  start(vx, vy, spin) {
    this.read(this.p);
    const centre = this.p.hips.clone().add(this.p.chest).multiplyScalar(0.5);
    for (const name of NAMES) {
      const p = this.p[name];
      const rx = p.x - centre.x;
      const ry = p.y - centre.y;
      this.prev[name].set(p.x - (vx - spin * ry), p.y - (vy + spin * rx), p.z);
      this.depth[name] = Math.max(-DEPTH, Math.min(DEPTH, p.z));
    }
    this.mark();
    this.hold();
    this.active = true;
    this.weight = Math.max(this.weight, 0.35);
    this.lowest = 0;
  }

  /**
   * What they looked like as it took over. The animation goes straight on to a pose of its own for being
   * hit or held, and until the body is all there that showed: it is this that the body comes in over.
   */
  hold() {
    const { bones, frames, object, spin, unit, world } = this.model;
    const from = { left: 1, turns: {}, sizes: {}, hips: bones.hips.position.clone().applyQuaternion(spin.quaternion).addScaledVector(spin.position, 1 / unit), scale: object.scale.clone() };
    for (const name in world) if (bones[name]) from.turns[name] = spin.quaternion.clone().multiply(world[name]);
    for (const name in bones) if (name !== 'head') from.sizes[name] = bones[name].scale.x;
    this.from = from;
    this.over = {};
    this.fronts = {};
    for (const bone of LIMBS) {
      if (!from.turns[bone]) continue;
      const lies = from.turns[bone].clone().multiply(frames[bone].clone().invert()); // model3d.js's `basis`
      const [axis, way] = [[1, 0, 0], [0, 1, 0]].map((v) => new this.THREE.Vector3(...v).applyQuaternion(lies));
      this.fronts[bone] = { way, axis, by: 0 };
    }
  }

  /** A step begins: this is where it is drawn from. */
  mark() {
    this.clock++;
    if (this.from && (this.from.left -= 1 / GO) <= 0) this.from = null;
    for (const name of NAMES) this.was[name].copy(this.p[name]);
  }

  /** All of it somewhere else at once (scene), still moving as it was. */
  shift(x, y) {
    for (const set of [this.p, this.prev, this.was]) {
      for (const name of NAMES) {
        set[name].x += x;
        set[name].y += y;
      }
    }
  }

  /** All of it moved by one step, stiffly. */
  along(x, y) {
    if (!x && !y) return;
    for (const set of [this.p, this.prev]) {
      for (const name of NAMES) {
        set[name].x += x;
        set[name].y += y;
      }
    }
  }

  /** The fighter turned to face the other way, and the renderer mirrors it: stay as it was on screen. */
  mirror() {
    for (const set of [this.p, this.prev, this.was, this.depth]) {
      for (const name of NAMES) {
        if (!name.endsWith('R')) continue;
        const other = `${name.slice(0, -1)}L`;
        [set[name], set[other]] = [set[other], set[name]];
      }
    }
    // (The limbs' fronts are as the mirrored model has them.)
    const { fronts } = this;
    this.fronts = {};
    for (const bone in fronts) this.fronts[otherSide(bone)] = mirrored(fronts[bone]);
    this.over = {};
    const { from } = this;
    if (!from) return;
    const [turns, sizes] = [{}, {}];
    for (const name in from.turns) turns[otherSide(name) in from.turns ? otherSide(name) : name] = mirrorTurn(from.turns[name]);
    for (const name in from.sizes) sizes[otherSide(name) in from.sizes ? otherSide(name) : name] = from.sizes[name];
    from.hips.x *= -1;
    Object.assign(from, { turns, sizes });
  }

  /** A fresh shove while already limp. */
  kick(vx, vy, spin) {
    const c = this.p.chest;
    for (const name of NAMES) {
      const p = this.p[name];
      const rx = p.x - c.x;
      const ry = p.y - c.y;
      this.prev[name].x = p.x - (vx - spin * ry) * 0.8;
      this.prev[name].y = p.y - (vy + spin * rx) * 0.8;
    }
  }

  /**
   * One simulation step. `pin`: where the hips belong ({ x, y }, scene), `held` true in the air
   * (they are carried exactly) and false lying down (only nudged along). `solids` from the stage.
   * `guide` instead of a pin: where joints are carried to, { name: [Vector3, firmness 0–1] }; with a third,
   * [vx, vy], how fast those places are going, they settle there without swinging past.
   */
  step(pin, held, solids, platforms, guide = null) {
    const floor = [];
    for (const s of solids) floor.push([s.left, s.right, -s.bottom, -s.top, false]);
    for (const s of platforms) floor.push([s.left, s.right, -s.bottom, -s.top, true]);
    const h = 1 / SUBSTEPS;
    for (let step = 0; step < SUBSTEPS; step++) {
      for (const name of NAMES) {
        const p = this.p[name];
        const prev = this.prev[name];
        const x = p.x;
        const y = p.y;
        const z = p.z;
        p.x += (p.x - prev.x) * 0.992;
        p.y += (p.y - prev.y) * 0.992 - this.gravity * h * h;
        p.z += (p.z - prev.z) * 0.9 + (this.free ? 0 : (this.depth[name] - p.z) * 0.05);
        prev.set(x, y, z);
      }
      for (const name in guide) {
        const [to, k, going] = guide[name];
        const p = this.p[name];
        const prev = this.prev[name];
        if (going) {
          // Drawn there, not flung: what it is moved by isn't speed, and the speed it has becomes the goal's.
          const [x, y, z] = [p.x - prev.x, p.y - prev.y, p.z - prev.z];
          p.lerp(to, k);
          prev.set(p.x - x - (going[0] * h - x) * k, p.y - y - (going[1] * h - y) * k, p.z - z * (1 - k));
        } else p.lerp(to, k);
      }
      if (pin) {
        const hips = this.p.hips;
        const k = held ? 1 : 0.035;
        const dx = (pin.x - hips.x) * k;
        const dy = held ? (pin.y - hips.y) * k : 0;
        for (const name of NAMES) {
          const carry = held ? CARRY[name] : 1;
          this.p[name].x += dx * carry;
          this.p[name].y += dy * carry;
          this.prev[name].x += dx * carry * (held ? 0.85 : 0.6);
          this.prev[name].y += dy * carry * (held ? 0.85 : 0.6);
        }
      }
      for (let i = 0; i < ITERATIONS; i++) {
        for (const [a, b, len, min] of this.links) {
          const p = this.p[a];
          const q = this.p[b];
          const d = this.v.copy(q).sub(p);
          const now = d.length() || 1e-6;
          if (min && now >= len) continue;
          const k = ((now - len) / now) * 0.5;
          p.addScaledVector(d, k);
          q.addScaledVector(d, -k);
        }
        for (const name of NAMES) this.collide(name, floor);
      }
    }
  }

  collide(name, floor) {
    const p = this.p[name];
    const prev = this.prev[name];
    const r = this.radius[name];
    if (!this.free) p.z = Math.max(-DEPTH, Math.min(DEPTH, p.z));
    for (const [left, right, bottom, top, oneWay] of floor) {
      if (p.x + r <= left || p.x - r >= right || p.y - r >= top || p.y + r <= bottom) continue;
      if (oneWay && prev.y - r < top - 4) continue;
      const up = top - (p.y - r);
      const down = p.y + r - bottom;
      const west = p.x + r - left;
      const east = right - (p.x - r);
      const least = oneWay ? up : Math.min(up, down, west, east);
      if (least === up) {
        p.y += up;
        prev.y += (p.y - prev.y) * 0.75; // no bounce to speak of
        prev.x += (p.x - prev.x) * 0.22; // and it drags to a stop
      } else if (least === down) p.y -= down;
      else if (least === west) p.x -= west;
      else p.x += east;
    }
  }

  /** The posed model, `k` of the way back to the pose it was taken over in. */
  keepTo(from, k) {
    const { bones, object, spin, unit, world } = this.model;
    // (That one has its somersault in it, so what is left of the animation's own is put in the bones too.)
    bones.hips.position.applyQuaternion(spin.quaternion).addScaledVector(spin.position, 1 / unit).lerp(from.hips, k);
    for (const name in from.turns) world[name].premultiply(spin.quaternion).slerp(from.turns[name], k);
    for (const name in from.sizes) bones[name].scale.setScalar(bones[name].scale.x + (from.sizes[name] - bones[name].scale.x) * k);
    object.scale.lerp(from.scale, k);
    spin.rotation.z = 0;
    spin.position.set(0, 0, 0);
  }

  /**
   * Bone `name`'s orientation `q`, `k` of the way over to `want`: the same way round as a moment ago. (The short
   * way changes sides when the two are half a turn apart, and a head on its way back up went with it.)
   */
  toward(name, q, want, k) {
    const by = this.q.copy(want).multiply(q.clone().invert());
    const was = this.over[name];
    const same = was ? by.dot(was) : 0;
    if (same < 0 || (same === 0 && by.w < 0)) by.set(-by.x, -by.y, -by.z, -by.w);
    (this.over[name] ??= by.clone()).copy(by);
    const s = Math.sqrt(by.x * by.x + by.y * by.y + by.z * by.z);
    if (s > 1e-6) q.premultiply(by.setFromAxisAngle(this.v.set(by.x, by.y, by.z).divideScalar(s), 2 * Math.atan2(s, by.w) * k));
    else q.copy(want);
  }

  /** Turn the posed model toward this body, `alpha` through the last step, by `weight` (0 the animation, 1 limp). */
  apply(rootGroup, weight, alpha = 1) {
    const THREE = this.THREE;
    const model = this.model;
    const { object, spin, mesh, bones } = model;
    const W = model.world;
    if (this.from) this.keepTo(this.from, leftOver(1 - this.from.left + alpha / GO));
    // The animation's squash and spin fade out with it.
    object.scale.x += (1 - object.scale.x) * weight;
    object.scale.y += (1 - object.scale.y) * weight;
    object.scale.z += (1 - object.scale.z) * weight;
    const turn = Math.atan2(Math.sin(spin.rotation.z), Math.cos(spin.rotation.z));
    spin.rotation.z = turn * (1 - weight);
    spin.position.multiplyScalar(1 - weight);
    rootGroup.updateWorldMatrix(true, true);
    const p = {};
    for (const name of NAMES) p[name] = mesh.worldToLocal(this.was[name].clone().lerp(this.p[name], alpha));

    const sub = (a, b) => p[a].clone().sub(p[b]);
    // The rotation that carries the model's up (+y) and left (+x) to these directions.
    const torso = (up, left) => {
      const y = up.normalize();
      const x = left.addScaledVector(y, -left.dot(y)).normalize();
      const z = new THREE.Vector3().crossVectors(x, y);
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    };
    const since = Math.max(0, this.clock + alpha - this.drawn);
    this.drawn = this.clock + alpha;
    const want = {};
    want.hips = torso(sub('chest', 'hips'), sub('hjL', 'hjR'));
    want.chest = torso(sub('neck', 'hips'), sub('shL', 'shR'));
    want.spine = want.hips.clone().slerp(want.chest, 0.5);
    want.head = torso(sub('crown', 'neck'), sub('shL', 'shR'));
    want.scarf = want.chest;
    const limb = (bone, from, to, body) => {
      const dir = sub(to, from).normalize();
      const front = new THREE.Vector3(0, 0, 1).applyQuaternion(body);
      front.addScaledVector(dir, -front.dot(dir));
      // Pointing straight ahead a limb has no front of its own: it keeps the one it had.
      const was = this.fronts[bone];
      const had = was ? was.way.clone() : new THREE.Vector3(0, 1, 0).applyQuaternion(body);
      front.addScaledVector(had, Math.max(0, 0.5 - front.length()));
      front.addScaledVector(dir, -front.dot(dir));
      if (front.lengthSq() < 0.001) front.set(0, 1, 0).applyQuaternion(body).addScaledVector(dir, -dir.dot(front));
      this.fronts[bone] = rolled(THREE, was, front.normalize(), dir, ROLL * since);
      return model.basis(dir, front).multiply(model.frames[bone]);
    };
    for (const [S, sh, el, ha, hj, kn, ft] of [['R', 'shR', 'elR', 'haR', 'hjR', 'knR', 'ftR'], ['L', 'shL', 'elL', 'haL', 'hjL', 'knL', 'ftL']]) {
      want[`upperArm${S}`] = limb(`upperArm${S}`, sh, el, want.chest);
      want[`foreArm${S}`] = limb(`foreArm${S}`, el, ha, want.chest);
      want[`hand${S}`] = want[`foreArm${S}`];
      want[`fingers${S}`] = want[`foreArm${S}`];
      want[`thigh${S}`] = limb(`thigh${S}`, hj, kn, want.hips);
      want[`shin${S}`] = limb(`shin${S}`, kn, ft, want.hips);
      want[`foot${S}`] = want[`shin${S}`];
    }
    if (weight < 0.02 || weight > 0.98) this.over = {};
    for (const [name, q] of Object.entries(W)) if (want[name]) this.toward(name, q, want[name], weight);
    // Juice Boy's screw cap goes where the jug goes.
    if (this.key === 'kettle') W.head.copy(W.chest);
    bones.hips.position.lerp(p.hips, weight);
    for (const [name, bone] of Object.entries(bones)) {
      if (name !== 'head') bone.scale.setScalar(bone.scale.x + (1 - bone.scale.x) * weight);
      const parent = W[bone.parent?.name];
      if (!W[name]) continue;
      bone.quaternion.copy(W[name]);
      if (parent) bone.quaternion.premultiply(this.q.copy(parent).invert());
    }
  }
}
