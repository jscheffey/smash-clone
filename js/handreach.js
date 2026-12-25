// Hands that hold things (?render=3d only): a two-bone reach that closes a fighter's modelled fist
// round a handle (or a fold of his coat) at a given place and angle, whatever his body is doing. The
// Slugger's bat (sluggerprops.js) and Napoleon's sabre (napoleonprops.js) extend it. Works on
// model3d.js's `world` (every bone's orientation this frame), in model units, in the way he faces.
// Cosmetic.
import { rolled } from './roll.js';

/** The most an arm stretches to get a hand to what it holds. */
export const STRETCH = 1.14;
/** Radians a step that a fist rolls round what it holds at most, and that an elbow swings round the line from shoulder to wrist. */
export const ROLL_RATE = 0.4;
export const SWING_RATE = 0.4;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class HandReach {
  /**
   * `hands` is the model file's (extras.hands): per side, where a handle goes through the fist from its
   * wrist joint (`grip`), the way out from the wrist (`along`) and up the handle (`barrel`), as modelled.
   */
  constructor(THREE, model, hands) {
    this.THREE = THREE;
    this.model = model;
    this.size = 1; // his arms, swollen or not
    this.hands = {};
    for (const [S, h] of Object.entries(hands)) {
      const along = new THREE.Vector3(...h.along);
      const barrel = new THREE.Vector3(...h.barrel);
      this.hands[S] = { grip: new THREE.Vector3(...h.grip), barrel, along, square: model.basis(along, barrel).invert() };
    }
    this.forget();
  }

  /** Nothing to keep to from the last picture: he turned round, or something else has had his arms (flow.js). */
  forget() {
    this.kept = {};
  }

  /** `way` (square to `axis`), no more than `rate` a step round it from where it was last drawn (roll.js). `name`: what to remember it as. */
  ease(name, way, axis, rate) {
    const t = this.model.clock;
    if (t === undefined) return; // (nobody keeps time for it: a pose on its own)
    const was = this.kept[name];
    const since = was ? t - was.t : Infinity;
    this.kept[name] = rolled(this.THREE, since <= 3 ? was : null, way, axis, rate * Math.max(0, since));
    this.kept[name].t = t;
  }

  /** Where the chest joint is this frame, and `bone`'s offset from its parent turned by `q`. */
  chestAt(world) {
    const { bones } = this.model;
    return bones.hips.position.clone()
      .add(bones.spine.position.clone().applyQuaternion(world.hips))
      .add(bones.chest.position.clone().applyQuaternion(world.spine));
  }

  offset(name, q, scale = 1) {
    return this.model.bones[name].position.clone().multiplyScalar(scale).applyQuaternion(q);
  }

  /** Shoulder to the middle of the fist, the arm straight and the wrist not. */
  armLength(S) {
    const { bones } = this.model;
    return (bones[`foreArm${S}`].position.length() + bones[`hand${S}`].position.length()) * bones[`upperArm${S}`].scale.x
      + this.hands[S].grip.length() * 0.8 * this.size;
  }

  /** Where side `S`'s fist is, its shoulder at `shoulder`. */
  palmAt(S, world, shoulder) {
    const s = this.model.bones[`upperArm${S}`].scale.x;
    return shoulder.clone()
      .add(this.offset(`foreArm${S}`, world[`upperArm${S}`], s))
      .add(this.offset(`hand${S}`, world[`foreArm${S}`], s))
      .add(this.hands[S].grip.clone().multiplyScalar(this.size).applyQuaternion(world[`hand${S}`]));
  }

  /**
   * Two-bone reach: side `S`'s fist closed on a handle at `target` that runs along `dir`, its elbow
   * toward `pole`, blended in by `k`. The fist is square to the handle and turns round it to
   * follow the forearm; what is left is the bend of his wrist.
   */
  reach(S, world, shoulder, target, dir, pole, k) {
    const { bones, basis } = this.model;
    const hand = this.hands[S];
    const s = bones[`upperArm${S}`].scale.x;
    const [a0, b0] = [bones[`foreArm${S}`].position.length() * s, bones[`hand${S}`].position.length() * s];
    const held = new this.THREE.Quaternion();
    const along = target.clone().sub(shoulder).normalize();
    const elbow = along.clone();
    const fore = along.clone();
    const bend = pole.clone();
    let grow = 1;
    /** The rest of the arm, the fist held as `along` says. `last`: for good. */
    const arm = (last) => {
      held.copy(basis.call(this.model, along, dir)).multiply(hand.square);
      const wrist = target.clone().sub(hand.grip.clone().multiplyScalar(this.size).applyQuaternion(held));
      const d = wrist.sub(shoulder);
      grow = clamp(d.length() / ((a0 + b0) * 0.995), 1, STRETCH); // a cartoon stretch for the far hand
      const [a, b] = [a0 * grow, b0 * grow];
      const len = clamp(d.length(), Math.abs(a - b) + 0.02, (a + b) * 0.999);
      d.normalize();
      bend.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
      if (last) this.ease(`elbow${S}`, bend, d, SWING_RATE);
      const cos = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1);
      elbow.copy(d).multiplyScalar(a * cos).addScaledVector(bend, a * Math.sqrt(1 - cos * cos));
      fore.copy(d).multiplyScalar(len).sub(elbow).normalize();
    };
    for (let i = 0; i < 6; i++) {
      // Out from the wrist: the forearm's way, square to the handle (and steady when they line up).
      const square = fore.clone().addScaledVector(dir, -fore.dot(dir));
      along.addScaledVector(dir, -along.dot(dir)).multiplyScalar(0.12).add(square).normalize();
      arm(false);
    }
    this.ease(`fist${S}`, along, dir, ROLL_RATE);
    arm(true);
    const front = bend.negate();
    const curl = world[`hand${S}`].clone().invert().multiply(world[`fingers${S}`]);
    world[`upperArm${S}`].slerp(this.limb(`upperArm${S}`, elbow, front), k);
    world[`foreArm${S}`].slerp(this.limb(`foreArm${S}`, fore, front), k);
    world[`hand${S}`].slerp(held, k);
    world[`fingers${S}`].copy(world[`hand${S}`]).multiply(curl);
    bones[`upperArm${S}`].scale.multiplyScalar(1 + (grow - 1) * k);
  }

  /** The orientation that points limb bone `name` along `dir` (model3d.js's aim, for any direction). */
  limb(name, dir, front) {
    const { THREE, model } = this;
    const d = dir.clone().normalize();
    let ahead = front ?? new THREE.Vector3(-d.y, d.x, 0);
    if (ahead.lengthSq() < 1e-4) ahead = new THREE.Vector3(1, 0, 0);
    return model.basis(d, ahead).multiply(model.frames[name]);
  }
}
