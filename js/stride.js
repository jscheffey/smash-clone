// Running without skating. The run cycles were made for their own speed over the ground, not for the one
// a fighter goes at here: the Slugger's foot, planted, went back under him at a third of the speed he
// went forward, so he slid along like a man on ice. Two things make up the difference, shared between
// them: the legs go round quicker, and each step reaches further. Cosmetic: only reads the fighter.

// How fast each one's planted foot goes back (wu a step) as his run cycle has it, at full speed.
// Measured from the cycles; one that isn't here is left as he is (the Professor's is right already).
export const FOOT_SPEED = { brawler: 4.9, slugger: 1.8 };

export const STRIDE = {
  quicker: 0.55, // the share of it (as a power) that is quicker legs; the rest is longer steps
  most: [1.75, 1.9], // and no more than this much quicker, and longer
  low: 0.92, // how far the hips may sink to let the legs reach, of their height
  ease: 0.22, // how fast it comes and goes
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** How much quicker the legs go and how much further they reach, for `key` at `vx`: [quicker, longer]. */
export function strideOf(key, vx, runSpeed) {
  const own = FOOT_SPEED[key];
  const speed = Math.min(1, Math.abs(vx) / runSpeed);
  if (!own || speed < 0.08) return [1, 1];
  // (The cycles go round slower at less than full speed: Animator.run, ChudClips.step.)
  const need = Math.max(1, Math.abs(vx) / (own * (0.45 + 0.55 * speed)));
  const quicker = Math.min(STRIDE.most[0], Math.pow(need, STRIDE.quicker));
  return [quicker, clamp(need / quicker, 1, STRIDE.most[1])];
}

/** Finding a posed model's ankles, and putting them somewhere else. */
export class Legs {
  constructor(THREE, model) {
    this.THREE = THREE;
    this.model = model;
  }

  /** Where the ankles are, as posed. */
  ankles(world, hips) {
    const out = {};
    for (const S of ['R', 'L']) {
      const { hip, knee, ankle } = this.leg(S, world, hips);
      out[S] = ankle.add(knee).add(hip);
    }
    return out;
  }

  /** One leg as posed: the hip joint, and from it to the knee, and from that to the ankle. */
  leg(S, world, hips) {
    const { bones } = this.model;
    const grown = bones[`thigh${S}`].scale.x;
    return {
      hip: bones[`thigh${S}`].position.clone().applyQuaternion(world.hips).add(hips),
      knee: bones[`shin${S}`].position.clone().multiplyScalar(grown).applyQuaternion(world[`thigh${S}`]),
      ankle: bones[`foot${S}`].position.clone().multiplyScalar(grown * bones[`shin${S}`].scale.x).applyQuaternion(world[`shin${S}`]),
    };
  }

  /** Bend a leg so its ankle is at `to`, the knee on the side it already is. */
  plant(S, world, hips, to) {
    const { THREE } = this;
    const { hip, knee, ankle } = this.leg(S, world, hips);
    const [a, b] = [knee.length(), ankle.length()];
    const d = to.clone().sub(hip);
    const len = clamp(d.length(), Math.abs(a - b) + 0.02, (a + b) * 0.998);
    d.normalize();
    const pole = knee.clone().addScaledVector(d, -knee.dot(d));
    if (pole.lengthSq() < 1e-5) pole.set(-d.y, d.x, 0);
    pole.normalize();
    const cos = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1);
    const bent = d.clone().multiplyScalar(a * cos).addScaledVector(pole, a * Math.sqrt(1 - cos * cos));
    const rest = d.multiplyScalar(len).sub(bent);
    const turn = (from, onto) => new THREE.Quaternion().setFromUnitVectors(from.normalize(), onto.normalize());
    world[`thigh${S}`].premultiply(turn(knee, bent));
    world[`shin${S}`].premultiply(turn(ankle, rest));
  }
}

export class Stride {
  /** `legs`: a Legs for the same model. */
  constructor(model, key, legs) {
    this.model = model;
    this.key = key;
    this.legs = legs;
    this.long = this.was = 1; // how much longer the steps are
    this.phases = [0, 0];
  }

  /** One simulation step, after the model's own. */
  step(f) {
    const cycles = [this.model.anim, this.model.clips].filter((o) => typeof o?.phase === 'number');
    const running = f.grounded && !f.move && f.state === 'run' && f.vx * f.facing > 0;
    const [quicker, longer] = running ? strideOf(this.key, f.vx, f.p.runSpeed) : [1, 1];
    cycles.forEach((o, i) => {
      let went = o.phase - this.phases[i];
      went -= Math.floor(went);
      if (went < 0.2) o.phase += went * (quicker - 1);
      this.phases[i] = o.phase;
    });
    this.was = this.long;
    this.long += (longer - this.long) * STRIDE.ease;
  }

  /** Called once the model is posed (`world`: every bone's orientation, `hips`: where they are). */
  pose(world, hips, alpha) {
    const long = this.was + (this.long - this.was) * alpha;
    if (long < 1.01) return;
    const { legs, model } = this;
    const feet = legs.ankles(world, hips);
    const { thigh, shin } = model.body;
    const reach = (thigh + shin) * 0.985;
    const joints = {};
    let y = hips.y;
    const lowest = Math.min(feet.R.y, feet.L.y);
    for (const S of ['R', 'L']) {
      const joint = (joints[S] = legs.leg(S, world, hips).hip);
      feet[S].x = joint.x + (feet[S].x - joint.x) * long;
      // The one that is down has to reach the floor.
      if (feet[S].y > lowest + 0.02) continue;
      const [dx, dz] = [feet[S].x - joint.x, feet[S].z - joint.z];
      y = Math.min(y, feet[S].y + Math.sqrt(Math.max(0.01, reach * reach - dx * dx - dz * dz)) - (joint.y - hips.y));
    }
    hips.y = Math.max(y, hips.y * STRIDE.low);
    for (const S of ['R', 'L']) legs.plant(S, world, hips, feet[S]);
  }
}
