// The bodies in a grab, for both 3D pages (render3d.js and js/demolition/fighters.js). Whoever is held
// is a real floppy body (ragdoll3.js): the end that is held goes where the throw takes it and the rest
// trails, swings and flops after it, all the way through the release. The holder's hands reach for
// places on that body wherever it has got to, and somebody held on their feet claws at the arms that
// have them. What each grab looks like is in grapplemoves.js. Cosmetic: only reads the simulation.
import { grabReach } from './combat.js';
import { layoutOf, looksLike } from './figure.js';
import { grappleAt } from './grapplemoves.js';
import { Ragdoll3 } from './ragdoll3.js';

const FEET = 0.952; // model units from the soles to the model's middle (model3d.js)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const OTHER = { R: 'N', L: 'F' };
// How firmly each end is carried along the throw's path, per half step.
const FIRM = {
  chest: { chest: 0.75, neck: 0.6, shR: 0.7, shL: 0.7, hips: 0.4, hjR: 0.32, hjL: 0.32 },
  hips: { hips: 0.75, hjR: 0.7, hjL: 0.7, chest: 0.4, neck: 0.22, shR: 0.32, shL: 0.32 },
  // Across somebody's palms overhead (demolition/lug.js): arms, legs and head hang and flop.
  slung: { chest: 0.62, hips: 0.62, shR: 0.4, shL: 0.4, hjR: 0.4, hjL: 0.4 },
  feet: { ftR: 0.9, ftL: 0.9, knR: 0.4, knL: 0.4, hips: 0.4, hjR: 0.35, hjL: 0.35, chest: 0.35, neck: 0.3, shR: 0.3, shL: 0.3 },
};

/** Pummelling or throwing someone: its hit-pause is the blow it lands, so it shouldn't flash as if struck. */
export const throwing = (f) => f.move?.release !== undefined || f.move?.pummelAt !== undefined;

/**
 * How far a fighter is shaken by the hit-pause they are in, [right, up] in wu: whoever was hit, back and
 * forth along the way they are about to fly, harder the heavier the blow and less and less as it runs out.
 * Whoever hit them stands still: shaking too, their blow looked like a stutter.
 */
export function shudder(f, t) {
  if (!(f.hitpause > 0) || f.state !== 'hitstun') return [0, 0];
  const speed = Math.sqrt(f.vx * f.vx + f.vy * f.vy);
  const by = Math.cos(Math.PI * t) * Math.min(5.5, 0.8 + f.hitpause * 0.34);
  return speed > 0.5 ? [(by * f.vx) / speed, (-by * f.vy) / speed] : [by, 0];
}

/** One fighter's part in it: its floppy body (held, thrown or knocked limp) and its grip. */
export class Grapple {
  /** `model` a FighterModel, `key` its art key, `root` the group at its feet, `side` the mirrored one in it. */
  constructor(THREE, model, key, root, side) {
    this.THREE = THREE;
    this.model = model;
    this.key = key;
    this.root = root;
    this.side = side;
    this.body = new Ragdoll3(THREE, model, key);
    this.reset();
  }

  reset() {
    this.body.active = false;
    this.body.weight = 0;
    this.body.free = false;
    this.thrown = false;
    this.facing = 0;
    this.timer = null; // the hold time left last step, to see mashing
    this.struggle = 0; // 0–1: how hard it is fighting the hold right now
    this.jolt = 0; // and how hard it was just pummelled
    this.off = { x: 0, y: 0 }; // how far the hips are from where the simulation has them
    this.tug = 0; // and how hard whoever it holds is pulling it about
    this.grip = { N: { k: 0, at: null }, F: { k: 0, at: null } };
  }

  /** What anim3d.js should know about the grab this fighter is in ({ grip } or { held }), or null. */
  context(f, game) {
    const other = (id) => game.fighters.find((o) => o.id === id);
    const v = f.holding && other(f.holding);
    if (v) {
      const strain = clamp((v.p.weight ?? 100) / (f.p.weight ?? 100) - 0.6, 0, 1.2);
      return { grip: [v.x - f.x, v.y - f.y + layoutOf(v).centreY], strain, tug: this.tug };
    }
    const g = f.state === 'grabbed' && f.grabbedBy && other(f.grabbedBy);
    if (g) return { held: { struggle: this.struggle, jolt: this.jolt, lifted: f.y < g.y - 6 } };
    return null;
  }

  /**
   * One simulation step, after the model's own. `mine`: this step's events about this fighter; `limp`:
   * knocked out cold (the demolition site). `of(id)`: another fighter's Grapple.
   */
  step(f, game, mine, limp = false, of = null) {
    if (mine.some((e) => e.type === 'respawn' || e.type === 'ko')) this.reset();
    const { body } = this;
    body.mark();
    // Thrown through a hole in space: the body goes with them, all at once.
    const hole = mine.find((e) => e.type === 'shortcut');
    if (hole && body.active) body.shift(hole.toX - hole.x, hole.y - hole.toY);
    const frozen = f.hitpause > 0 || f.frozen;
    if (this.facing && f.facing !== this.facing && body.active) body.mirror();
    this.facing = f.facing;

    const holder = f.state === 'grabbed' && f.grabbedBy ? game.fighters.find((o) => o.id === f.grabbedBy) : null;
    const g = holder && this.heldAs(holder, of);
    this.fight(f, holder, mine);
    if (mine.some((e) => e.type === 'throw')) this.thrown = true;
    else if (f.state !== 'hitstun') this.thrown = false;
    if (g && g.loose > 0.02) {
      if (!body.active) body.start(0, 0, 0);
      body.weight += (g.loose - body.weight) * 0.3;
      body.free = g.orbit !== 0;
      this.wriggle(f, g);
    } else this.loose(f, mine, limp);
    if (body.active && !frozen) {
      if (g) body.step(null, false, game.stage.solids, game.stage.platforms, this.guide(f, holder, g));
      else {
        this.hurry(f);
        this.carry(f, game, limp);
      }
    } else if (body.active && !g) body.along(f.x - (f.prevX ?? f.x), (f.prevY ?? f.y) - f.y); // hit in mid-flight: as far as that step took them
    this.reachOut(f, game);
    this.tug = (f.holding && of?.(f.holding)?.struggle) || 0;
  }

  /** How `holder` has them: the channels of grapplemoves.js. */
  heldAs(holder, of) {
    return grappleAt(of?.(holder.id)?.key ?? looksLike(holder.p), holder);
  }

  /** Whoever this fighter has hold of, and where its hands go on them: { v, hands }, or null. */
  holds(f, game) {
    const v = f.holding ? game.fighters.find((o) => o.id === f.holding) : null;
    return v ? { v, hands: grappleAt(this.key, f).hands } : null;
  }

  /** Not in anybody's hands: the floppy body takes over in flight, and gives way to the animation after. */
  loose(f, mine, limp) {
    const { body } = this;
    if (f.state === 'hitstun' && (limp || this.thrown)) {
      const struck = mine.some((e) => e.type === 'hit' || e.type === 'crashthrough' || e.type === 'throw');
      const spin = -(Math.sign(f.vx) || f.facing) * Math.min(0.2, 0.05 + Math.hypot(f.vx, f.vy) * 0.008);
      if (!body.active || body.weight < 0.35) body.start(f.vx, -f.vy, spin);
      else if (struck) body.kick(f.vx, -f.vy, spin);
      if (struck) this.catchUp(f, limp);
      body.weight = Math.min(1, body.weight + 0.2);
    } else if (body.active) this.fade(1 / 14);
  }

  /** Thrown from wherever the hands had it: ease onto the simulation's path, no jump. */
  catchUp(f, down) {
    const pin = this.pin(f, down);
    this.off = { x: this.body.p.hips.x - pin.x, y: this.body.p.hips.y - pin.y };
  }

  /** The animation takes back over, by `k` a step. */
  fade(k) {
    const { body } = this;
    body.weight -= k;
    if (body.weight > 0) return;
    body.weight = 0;
    body.active = false;
    body.free = false;
  }

  /** A hard launch goes two steps at a time to begin with (Fighter.flyOn): one of them all in one piece, or head and hands crack like whips. */
  hurry(f) {
    const [x, y] = [f.x - (f.prevX ?? f.x), (f.prevY ?? f.y) - f.y];
    if (f.state === 'hitstun' && x * x + y * y > 2.25 * (f.vx * f.vx + f.vy * f.vy)) this.body.along(x - f.vx, y + f.vy);
  }

  /** One step of a floppy body nobody holds: its hips go where the simulation has the fighter. */
  carry(f, game, limp) {
    const { body } = this;
    const down = limp || this.thrown;
    body.free = body.free && !f.grounded;
    const pin = this.pin(f, down);
    this.off.x *= 0.8;
    this.off.y *= 0.8;
    pin.x += this.off.x;
    pin.y += this.off.y;
    body.step(pin, f.state === 'hitstun' && down && !f.grounded, game.stage.solids, game.stage.platforms);
  }

  /** Where the simulation has the hips (scene). */
  pin(f, down) {
    const up = (this.model.rest.hips.y + FEET) * this.model.unit;
    return { x: f.x, y: -f.y + (down && f.grounded ? 12 : up) };
  }

  /** How hard it is fighting: a heave now and then, harder for every mash and as the hold runs out. */
  fight(f, holder, mine) {
    this.jolt *= 0.82;
    if (mine.some((e) => e.type === 'pummel')) this.jolt = 1;
    if (!holder) {
      this.timer = null;
      this.struggle = 0;
      return;
    }
    const mashed = this.timer !== null && this.timer - f.grabTimer > 1.5;
    this.timer = f.grabTimer;
    const heave = Math.max(0, Math.sin(f.stateFrame * 0.24 - 0.6)) * 0.75 + clamp(1 - f.grabTimer / 40, 0, 1) * 0.35;
    this.struggle = Math.max(mashed ? 1 : 0, this.struggle + (heave - this.struggle) * 0.2);
  }

  /** Off its feet but not yet thrown: legs pedalling, arms beating at whoever has it. */
  wriggle(f, g) {
    const { p } = this.body;
    const amount = (g.firm === 'feet' ? 0.25 : 1) * (0.35 + this.struggle);
    const t = f.stateFrame;
    const push = (name, x, y) => {
      p[name].x += x * amount;
      p[name].y += y * amount;
    };
    push('ftR', Math.sin(t * 0.55) * 1.5, Math.cos(t * 0.55) * 0.8);
    push('ftL', -Math.sin(t * 0.55) * 1.5, -Math.cos(t * 0.55) * 0.8);
    push('haR', Math.sin(t * 0.43 + 1) * 1.3, 0.7 + Math.cos(t * 0.5) * 1.1);
    push('haL', Math.sin(t * 0.47 + 3) * 1.3, 0.7 + Math.cos(t * 0.46 + 2) * 1.1);
    if (this.jolt > 0.9) {
      push('crown', -f.facing * 5, 2);
      push('ftR', f.facing * 4, 1);
      push('ftL', f.facing * 4, 1);
    }
  }

  /** Where the throw takes the held end: { joint: [target, firmness] }. */
  guide(f, holder, g) {
    const { THREE, model, body } = this;
    const scale = layoutOf(holder).scale;
    const centre = -layoutOf(f).centreY;
    const front = -f.facing; // the way the holder faces (or did, before a back throw turned it)
    const at = new THREE.Vector3(f.x + front * g.nx * scale, -f.y + centre + g.ny * scale, 0);
    if (g.orbit) at.z = Math.sin(g.orbit) * grabReach(holder, f) * g.reach;
    const axis = (x, y, z, a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(x, y, z), a);
    // Worked out the way the held one faces (+x: toward the holder), then mirrored if that is left.
    const q = axis(0, 1, 0, g.orbit).multiply(axis(0, 0, 1, -g.tip)).multiply(axis(0, 1, 0, Math.PI / 2));
    const out = {};
    for (const [name, k] of Object.entries(FIRM[g.firm])) {
      const [x, y, z] = body.rest[name];
      const v = new THREE.Vector3(x, y + FEET - centre / model.unit, z).multiplyScalar(model.unit).applyQuaternion(q);
      out[name] = [new THREE.Vector3(at.x + v.x * f.facing, at.y + v.y, at.z + v.z), k];
    }
    return out;
  }

  /** The hands take hold and let go over a few steps, and slide from one hold to the next. */
  reachOut(f, game) {
    const has = this.holds(f, game);
    for (const side of ['N', 'F']) {
      const grip = this.grip[side];
      const want = has?.hands[side] ?? null;
      grip.k = want ? Math.min(1, grip.k + 0.4) : Math.max(0, grip.k - 0.34);
      if (!want) continue;
      if (typeof want === 'string' || typeof grip.at === 'string' || !grip.at) grip.at = typeof want === 'string' ? want : [...want];
      else grip.at = grip.at.map((x, i) => x + (want[i] - x) * 0.3);
      grip.of = has.v.id;
    }
  }

  /** The floppy body over the posed model. Call after model.pose. */
  drawBody(alpha = 1) {
    if (this.body.active) this.body.apply(this.root, this.body.weight, alpha);
  }

  /** A place on this fighter's body (see grapplemoves.js) in the scene, as it is drawn now. */
  place(at) {
    const { THREE, model, body } = this;
    const world = (name) => model.bones[name].getWorldPosition(new THREE.Vector3());
    if (typeof at === 'string') return world(at);
    const hips = world('hips');
    const [shR, shL] = [world('upperArmR'), world('upperArmL')];
    const up = world('head').sub(hips);
    const near = shR.sub(shL).multiplyScalar(0.5);
    const out = new THREE.Vector3().crossVectors(up, near).setLength(this.side.scale.x);
    return hips.addScaledVector(up, at[0]).addScaledVector(near, at[2]).addScaledVector(out, at[1] * body.radius.chest);
  }

  /**
   * Put the hands on whoever they hold, and theirs on these arms. Call once both fighters are drawn
   * (`of(id)` gives another fighter's Grapple).
   */
  drawHands(f, game, of) {
    for (const [S, side] of [['R', 'N'], ['L', 'F']]) {
      const grip = this.grip[side];
      const v = grip.k > 0 && grip.at && of(grip.of);
      if (!v) continue;
      v.root.updateWorldMatrix(true, true);
      this.model.grasp(S, v.place(grip.at), grip.k);
    }
    const victim = f.holding && game.fighters.find((o) => o.id === f.holding);
    const v = victim && of(victim.id);
    if (!v) return;
    // On their feet: a hand on each of the arms that has them (or on the one there is).
    const claw = clamp(1 - v.body.weight * 1.6, 0, 1) * Math.min(1, this.grip.F.k);
    if (claw <= 0) return;
    this.root.updateWorldMatrix(true, true);
    const THREE = this.THREE;
    for (const S of ['R', 'L']) {
      const from = this.grip[OTHER[S]].k > 0 ? S : 'L';
      const { bones } = this.model;
      const at = bones[`hand${from}`].getWorldPosition(new THREE.Vector3()).lerp(bones[`foreArm${from}`].getWorldPosition(new THREE.Vector3()), S === from ? 0.25 : 0.6);
      v.model.grasp(S, at, claw);
    }
  }
}
