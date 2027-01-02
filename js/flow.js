// One pose into the next. Two things cut from one picture to another in a single step, and did so every
// second or so of a fight:
//  - Turning round. A fighter who faces the other way is drawn as a mirror image, so that nobody ever
//    has their back to the camera. Hands and head jumped half a body's width.
//  - Going from one thing to another: out of a spin on to the feet, off a ledge, into an attack in the
//    air. The joints have springs (anim3d.js), but not a somersault, nor legs that start to hang.
// Here they go from what was last on screen to the new pose over a few steps. The old one doesn't stop
// dead for that: every bone carries on the way it was going, slower and slower, while the new pose comes
// in over it, gently at first and at the end. For a turn, what was on screen is first
// taken as the mirrored model has to stand to look the same (its left side as the right side was), and
// the front of the body comes past the camera on the way.
// And no arm or leg is ever all at once somewhere else (a hand let go of a hilt, an elbow that found the
// other way round): it goes there as fast as a limb goes, unless a blow of theirs is landing.
// Cosmetic: only reads the fighter.
import { timingOf } from './figure.js';

export const FLOW = {
  turn: 10, // steps to come right round, standing or running: he is on his way back by then (Fighter.walk)
  strike: 3, // ...or up with a guard, or into a jump
  windUp: [0.55, 8], // ...or into a move, turning or not: this share of its wind-up, at most so many (its hit still lands where it should)
  settle: 9, // out of one and into anything else
  carry: 2.5, // steps it takes what was moving to run down
  spin: 0.55, // radians a step that a somersault cut short is finished at
  limb: 0.8, // radians a step that an arm or a leg turns at most
};

const TAU = Math.PI * 2;
const QUICK = new Set(['jumpsquat', 'roll', 'airdodge', 'ledge', 'ledgeclimb']); // no time for more than FLOW.strike
const GROW = ['upperArmR', 'upperArmL', 'thighR', 'thighL']; // the limbs that stretch
const LIMBS = { R: ['upperArmR', 'foreArmR', 'handR', 'thighR', 'shinR', 'footR'], L: ['upperArmL', 'foreArmL', 'handL', 'thighL', 'shinL', 'footL'] };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** 'handR' ↔ 'handL'; anything in the middle is its own other side. */
export const otherSide = (name) => (/[RL]$/.test(name) ? name.slice(0, -1) + (name.endsWith('R') ? 'L' : 'R') : name);

/** An orientation seen in a mirror that swaps left and right (x). */
export const mirrorTurn = (q, out = q) => out.set(q.x, -q.y, -q.z, q.w);

/** How much of the old pose is left, `u` (0 to 1) of the way over: it goes gently, and so does the last of it. */
export function leftOver(u) {
  const k = 1 - clamp(u, 0, 1);
  return k * k * (3 - 2 * k);
}

/** From angle `now` back to the old one `was`, for a body going round at `rate`: so that it goes on round, not back. */
export function spinLeft(was, now, rate) {
  let off = was - now - TAU * Math.round((was - now) / TAU);
  if (Math.abs(off) > 0.7 && Math.abs(rate) > 0.08 && Math.sign(off) === Math.sign(rate)) off -= Math.sign(off) * TAU;
  return off;
}

/** The angle `q` turns by, the short way (0 to π), and its axis into `axis`. */
function turnOf(q, axis) {
  const s = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z);
  if (s < 1e-6) {
    axis.set(0, 0, 1);
    return 0;
  }
  axis.set(q.x, q.y, q.z).multiplyScalar((q.w < 0 ? -1 : 1) / s);
  return 2 * Math.atan2(s, Math.abs(q.w));
}

/** What they are doing, for telling when that changes. */
const STAND = ['idle', 'run', 'duck']; // (down and up again the joints go by their springs: this would be too slow for it)
const doing = (f) => (f.move ? `move ${f.moveId}` : STAND.includes(f.state) ? 'stand' : f.state);

export class Flow {
  /** `held`: his hands are put on something that goes its own way (the Slugger's bat), after this. */
  constructor(THREE, model, { held = false } = {}) {
    this.THREE = THREE;
    this.model = model;
    this.v = new THREE.Vector3();
    this.w = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.p = new THREE.Quaternion();
    this.old = { turns: {}, going: {}, over: {}, hips: new THREE.Vector3(), hipsGoing: new THREE.Vector3(), grown: {}, floor: 0 }; // what it goes over from
    const { finish } = model.spec;
    const blend = (...pose) => this.blend(...pose);
    const keep = (m, f, alpha) => {
      m.clock = this.clock + alpha; // for hands that hold things (handreach.js)
      if (f.facing !== this.facing) m.extra?.forget?.();
    };
    model.spec = {
      ...model.spec,
      finish(m, world, c, f, alpha, L) {
        keep(m, f, alpha);
        if (held) blend(world, c, f, alpha);
        finish?.(m, world, c, f, alpha, L);
        if (held) return;
        blend(world, c, f, alpha);
        for (const S in LIMBS) m.steady(world, S);
      },
    };
    // (Whoever's hands follow what they hold has this called when each side is done: sluggerprops.js.)
    model.steady = (world, S) => this.steady(world, S);
    model.easeBat = (chest, grip, dir) => this.bat(chest, grip, dir);
    this.reset();
  }

  reset() {
    this.last = null; // the pose last drawn
    this.shown = {}; // and each limb's bones, with the hands where they belong
    this.facing = 0;
    this.doing = '';
    this.going = false; // from one pose to another
    this.spin = 0; // how far off the new one its somersault was
    this.done = 1; // 0 to 1, how far over
    this.was = 1; // and a step ago
    this.steps = 1; // how many it takes
    this.left = 0; // how much of the old pose is
    this.held = null; // where the bat was last, from his chest: { grip, dir }
    this.oldHeld = null; // and when he went over
    this.clock = 0; // steps, for how long it is since it was last drawn
    this.drawn = null;
    this.since = 1;
    this.striking = false;
    this.model.extra?.forget?.();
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
      const quick = f.shielding || QUICK.has(f.state);
      const steps = f.move ? clamp(timingOf(f.move).startup * FLOW.windUp[0], FLOW.strike, FLOW.windUp[1]) : quick ? FLOW.strike : Math.max(turned ? FLOW.turn : FLOW.settle, Math.abs(this.spin) / FLOW.spin);
      // Something else to do half way round doesn't make him start again.
      this.steps = this.going && !turned ? Math.min(steps, Math.max(1, (1 - this.was) * this.steps)) : steps;
      this.was = 0;
      this.done = 1 / this.steps;
      this.going = true;
      this.setOff();
    }
    this.facing = f.facing;
    this.doing = now;
    this.left = 0;
    if (this.going) {
      const u = this.was + (this.done - this.was) * alpha;
      const { old, p, q } = this;
      const left = (this.left = leftOver(u));
      const on = FLOW.carry * (1 - Math.exp(-u * this.steps / FLOW.carry)); // steps' worth
      const pos = bones.hips.position;
      const floorNow = pos.y + this.lowest(world);
      for (const name in old.turns) {
        const going = this.w.copy(old.going[name]);
        const rate = going.length();
        p.copy(old.turns[name]);
        if (rate > 1e-5) p.premultiply(q.setFromAxisAngle(going.divideScalar(rate), Math.min(rate, FLOW.limb) * on));
        // From there to the new pose, the same way round as a moment ago.
        const over = (old.over[name] ??= new this.THREE.Quaternion(0, 0, 0, 0));
        q.copy(world[name]).multiply(p.clone().invert());
        const same = q.dot(over);
        if (same < 0 || (same === 0 && q.w < 0)) q.set(-q.x, -q.y, -q.z, -q.w);
        over.copy(q);
        const s = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z);
        if (s > 1e-6) p.premultiply(q.setFromAxisAngle(this.w.set(q.x, q.y, q.z).divideScalar(s), 2 * Math.atan2(s, q.w) * (1 - left)));
        world[name].copy(p);
      }
      for (const name in old.grown) bones[name].scale.setScalar(bones[name].scale.x + (old.grown[name] - bones[name].scale.x) * left);
      pos.lerp(this.v.copy(old.hips).addScaledVector(old.hipsGoing, on), left);
      c.rot += this.spin * left;
      // Half way between two stances the legs reach another distance down: the lower foot stays at its height.
      if (f.grounded) pos.y = floorNow + (old.floor - floorNow) * left - this.lowest(world);
      if (u >= 1) this.going = false;
    }
    this.keep(world, c);
  }

  /** Something else begins: this is what it goes over from. */
  setOff() {
    const { old, last } = this;
    for (const name in last.turns) {
      (old.turns[name] ??= new this.THREE.Quaternion()).copy(last.turns[name]);
      (old.going[name] ??= new this.THREE.Vector3()).copy(last.going[name]);
      old.over[name]?.set(0, 0, 0, 0);
    }
    Object.assign(old.grown, last.grown);
    old.hips.copy(last.hips);
    old.hipsGoing.copy(last.hipsGoing);
    old.floor = last.floor;
    this.oldHeld = this.held && { grip: this.held.grip.clone(), dir: this.held.dir.clone() };
  }

  /** What the Slugger's hands are put on goes over with the rest of him: `grip` (from `chest`) and the way it points. */
  bat(chest, grip, dir) {
    const { oldHeld } = this;
    if (this.left > 0 && oldHeld) {
      grip.lerp(this.v.copy(chest).add(oldHeld.grip), this.left);
      dir.applyQuaternion(this.p.identity().slerp(this.q.setFromUnitVectors(dir, oldHeld.dir), this.left));
    }
    this.held ??= { grip: new this.THREE.Vector3(), dir: new this.THREE.Vector3() };
    this.held.grip.copy(grip).sub(chest);
    this.held.dir.copy(dir);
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
    this.last ??= { turns: {}, going: {}, hips: bones.hips.position.clone(), hipsGoing: new this.THREE.Vector3(), grown: {}, floor: 0, spin: c.rot + c.tip, rate: 0 };
    const { last } = this;
    const each = 1 / Math.max(this.since, 0.1);
    for (const name in bones) {
      if (!world[name]) continue;
      const was = (last.turns[name] ??= world[name].clone());
      const going = (last.going[name] ??= new this.THREE.Vector3()); // radians a step, along its axis
      const by = turnOf(this.q.copy(was).invert().premultiply(world[name]), going);
      going.multiplyScalar(by * each);
      was.copy(world[name]);
    }
    for (const name of GROW) last.grown[name] = bones[name].scale.x;
    last.hipsGoing.copy(bones.hips.position).sub(last.hips).multiplyScalar(each);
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
    if (this.held) for (const v of [this.held.grip, this.held.dir]) v.x *= -1;
    if (!this.last) return;
    swap(this.last.turns, mirrorTurn);
    swap(this.last.going, (w) => w.set(w.x, -w.y, -w.z)); // (a mirrored turn goes the other way about y and z)
    swap(this.last.grown);
    this.last.hips.x *= -1;
    this.last.hipsGoing.x *= -1;
    this.last.spin *= -1;
    this.last.rate *= -1;
  }
}
