// One pose into the next. Two things cut from one picture to another in a single step, and did so every
// second or so of a fight:
//  - Turning round. A fighter who faces the other way is drawn as a mirror image, so that nobody ever
//    has their back to the camera. Hands and head jumped half a body's width.
//  - Going from one thing to another: out of a spin on to the feet, off a ledge, into an attack in the
//    air. The joints have springs (anim3d.js), but not a somersault, nor legs that start to hang.
// Here they go from what was last on screen to the new pose over a few steps: each time a share of the
// way that is left, however the new pose moves meanwhile. For a turn, what was on screen is first
// taken as the mirrored model has to stand to look the same (its left side as the right side was), and
// the front of the body comes past the camera on the way.
// And no arm or leg is ever all at once somewhere else (a hand let go of a hilt, an elbow that found the
// other way round): it goes there as fast as a limb goes, unless a blow of theirs is landing.
// Cosmetic: only reads the fighter.
import { timingOf } from '../figure.js';

export const FLOW = {
  turn: 11, // steps to come right round, standing or running
  strike: 3, // ...or into a move, turning or not: its hit still lands where it should
  settle: 7, // out of one and into anything else
  spin: 0.55, // radians a step that a somersault cut short is finished at
  limb: 0.8, // radians a step that an arm or a leg turns at most
};

const TAU = Math.PI * 2;
const GROW = ['upperArmR', 'upperArmL', 'thighR', 'thighL']; // the limbs that stretch
const LIMBS = { R: ['upperArmR', 'foreArmR', 'handR', 'thighR', 'shinR', 'footR'], L: ['upperArmL', 'foreArmL', 'handL', 'thighL', 'shinL', 'footL'] };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** 'handR' ↔ 'handL'; anything in the middle is its own other side. */
export const otherSide = (name) => (/[RL]$/.test(name) ? name.slice(0, -1) + (name.endsWith('R') ? 'L' : 'R') : name);

/** An orientation seen in a mirror that swaps left and right (x). */
export const mirrorTurn = (q, out = q) => out.set(q.x, -q.y, -q.z, q.w);

/** How much of the old pose is left, `u` (0 to 1) of the way over: off it at once, and gently on to the new one. */
export const leftOver = (u) => {
  const k = 1 - clamp(u, 0, 1);
  return k * k;
};

/** From angle `now` back to the old one `was`, for a body going round at `rate`: so that it goes on round, not back. */
export function spinLeft(was, now, rate) {
  let off = was - now - TAU * Math.round((was - now) / TAU);
  if (Math.abs(off) > 0.7 && Math.abs(rate) > 0.08 && Math.sign(off) === Math.sign(rate)) off -= Math.sign(off) * TAU;
  return off;
}

/** What they are doing, for telling when that changes. */
const doing = (f) => (f.move ? `move ${f.moveId}` : f.state === 'run' || f.state === 'idle' ? 'stand' : f.state);

export class Flow {
  /** `held`: his hands are put on something that goes its own way (the Slugger's bat), after this. */
  constructor(THREE, model, { held = false } = {}) {
    this.THREE = THREE;
    this.model = model;
    this.v = new THREE.Vector3();
    this.w = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    const { finish } = model.spec;
    const blend = (...pose) => this.blend(...pose);
    model.spec = {
      ...model.spec,
      finish(m, world, c, f, alpha, L) {
        if (held) blend(world, c, f, alpha);
        finish?.(m, world, c, f, alpha, L);
        if (held) return;
        blend(world, c, f, alpha);
        for (const S in LIMBS) m.steady(world, S);
      },
    };
    // (Whoever's hands follow what they hold has this called when each side is done: sluggerprops.js.)
    model.steady = (world, S) => this.steady(world, S);
    this.reset();
  }

  reset() {
    this.last = null; // the pose last drawn
    this.shown = {}; // and each limb's bones, with the hands where they belong
    this.facing = 0;
    this.doing = '';
    this.left = 0; // how much of an old pose there is still to lose (1 all, 0 none)
    this.spin = 0; // how far off the new one its somersault was
    this.done = 1; // 0 to 1, how far over
    this.was = 1; // and a step ago
    this.steps = 1; // how many it takes
    this.clock = 0; // steps, for how long it is since it was last drawn
    this.drawn = null;
    this.since = 1;
    this.striking = false;
  }

  /** One simulation step. `loose`: something else has the body (reeling.js, a hold). */
  step(f, loose) {
    if (loose) {
      this.reset();
      return;
    }
    this.clock++;
    this.was = this.done;
    if (!(f.hitpause > 0 || f.frozen)) this.done = Math.min(1, this.done + 1 / this.steps);
    const t = f.move && timingOf(f.move);
    this.striking = !!t && f.stateFrame >= t.startup - 2 && f.stateFrame <= t.startup + t.active;
  }

  /** Called with the pose as good as done (`world`: every bone's orientation; `c`: the Animator's channels). */
  blend(world, c, f, alpha) {
    const { bones } = this.model;
    const at = this.clock + alpha;
    this.since = this.drawn === null ? 1 : clamp(at - this.drawn, 0, 3);
    this.drawn = at;
    const turned = !!this.facing && f.facing !== this.facing;
    const now = doing(f);
    if (turned) this.mirror();
    if (this.last && (turned || now !== this.doing)) {
      this.spin = spinLeft(this.last.spin, c.rot + c.tip, this.last.rate);
      const quick = f.move || f.shielding || f.state === 'jumpsquat';
      const steps = quick ? FLOW.strike : Math.max(turned ? FLOW.turn : FLOW.settle, Math.abs(this.spin) / FLOW.spin);
      // Something else to do half way round doesn't make him start again.
      this.steps = this.left > 0 && !turned ? Math.min(steps, Math.max(1, (1 - this.was) * this.steps)) : steps;
      this.was = 0;
      this.done = 1 / this.steps;
      this.left = 1;
    }
    this.facing = f.facing;
    this.doing = now;
    if (this.left > 0) {
      const left = leftOver(this.was + (this.done - this.was) * alpha);
      const k = 1 - Math.min(1, left / this.left); // the share of what was left that goes now
      this.left = left < 1e-4 ? 0 : Math.min(left, this.left);
      const { turns, hips, grown, floor } = this.last;
      const pos = bones.hips.position;
      const floorNow = pos.y + this.lowest(world);
      for (const name in turns) world[name].copy(this.q.copy(turns[name]).slerp(world[name], k));
      for (const name in grown) bones[name].scale.setScalar(grown[name] + (bones[name].scale.x - grown[name]) * k);
      pos.copy(this.v.copy(hips).lerp(pos, k));
      c.rot += this.spin * left;
      // Half way between two stances the legs reach another distance down: the lower foot stays at its height.
      if (f.grounded) pos.y = floor + (floorNow - floor) * k - this.lowest(world);
    }
    this.keep(world, c);
  }

  /** One side's limbs, as good as done: none of them goes round faster than a limb can. */
  steady(world, S) {
    const { q, shown } = this;
    const curl = q.copy(world[`hand${S}`]).invert().multiply(world[`fingers${S}`]).clone();
    const most = FLOW.limb * Math.max(this.since, 0.25);
    for (const name of LIMBS[S]) {
      const to = world[name];
      const was = (shown[name] ??= to.clone());
      const far = was.angleTo(to);
      if (far > most && !this.striking) to.copy(q.copy(was).slerp(to, most / far));
      was.copy(to);
    }
    world[`fingers${S}`].copy(world[`hand${S}`]).multiply(curl);
  }

  /** How far the lower ankle is below the hips, as posed (negative). */
  lowest(world) {
    const { bones } = this.model;
    const y = (name, by, scale = 1) => this.w.copy(bones[name].position).multiplyScalar(scale).applyQuaternion(world[by]).y;
    return Math.min(...['R', 'L'].map((S) => {
      const grown = bones[`thigh${S}`].scale.x;
      return y(`thigh${S}`, 'hips') + y(`shin${S}`, `thigh${S}`, grown) + y(`foot${S}`, `shin${S}`, grown);
    }));
  }

  /** What has been drawn, for the next time. */
  keep(world, c) {
    const { bones } = this.model;
    this.last ??= { turns: {}, hips: new this.THREE.Vector3(), grown: {}, floor: 0, spin: c.rot + c.tip, rate: 0 };
    const { last } = this;
    for (const name in bones) if (world[name]) (last.turns[name] ??= new this.THREE.Quaternion()).copy(world[name]);
    for (const name of GROW) last.grown[name] = bones[name].scale.x;
    last.hips.copy(bones.hips.position);
    last.floor = last.hips.y + this.lowest(world);
    const spin = c.rot + c.tip;
    const rate = spin - last.spin;
    last.rate = rate - TAU * Math.round(rate / TAU);
    last.spin = spin;
  }

  /** He turned round: all that as the mirrored model has to stand to look the same. */
  mirror() {
    const swap = (set, change) => {
      for (const name of Object.keys(set)) if (name.endsWith('R') && otherSide(name) in set) [set[name], set[otherSide(name)]] = [set[otherSide(name)], set[name]];
      if (change) for (const q of Object.values(set)) change(q);
    };
    swap(this.shown, mirrorTurn);
    if (!this.last) return;
    swap(this.last.turns, mirrorTurn);
    swap(this.last.grown);
    this.last.hips.x *= -1;
    this.last.spin *= -1;
    this.last.rate *= -1;
  }
}
