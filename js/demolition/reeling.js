// How a fighter takes a hit. The floppy body (ragdoll3.js) has everybody who is struck, not only
// those knocked out cold: it gives where the blow lands while the hit freezes, flies off turning the
// way the blow turned it with its limbs trailing, and then gets its strength back: rights itself in
// the air, or picks itself up off the floor, feet first. How floppy depends on how hard the hit was;
// a light one only rocks them on their feet. Cosmetic: only reads the simulation.
import { layoutOf, looksLike } from '../figure.js';
import { Grapple } from '../grapple3d.js';
import { NAMES } from '../ragdoll3.js';
import { LUG } from './lug.js';
import { DIP } from './lumps.js';
import { holdPoint } from './props.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, v) => {
  const k = clamp((v - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
const TAU = Math.PI * 2;
const LYING = 12; // wu the hips are off the floor, flat out on it

const TRUNK = [['hips', 'chest'], ['chest', 'neck'], ['neck', 'crown'], ['hjR', 'knR'], ['hjL', 'knL'], ['knR', 'ftR'], ['knL', 'ftL']]; // (its shins last)
const STOUT = { slugger: 1.45, napoleon: 1.4, kettle: 0.92 }; // how thick they are drawn, to how thick the floppy body is
// ...and their heads: that again, and how much of the way to the floppy body's crown they go (or a blow to the head lands in the air above it).
const HEAD = { brawler: [1, 0.5], kettle: [0.7, 0.1], slugger: [1, 0.77] };
const LIMBS = new Set(['elR', 'elL', 'haR', 'haL', 'knR', 'knL', 'ftR', 'ftL', 'crown']);

/** The top of whatever is under a fighter's feet, or far below. */
function floorBelow(stage, f) {
  let y = f.y + 9999;
  for (const set of [stage.solids, stage.platforms]) {
    for (const s of set) if (f.x >= s.left && f.x <= s.right && s.top >= f.y - 2 && s.top < y) y = s.top;
  }
  return y;
}

export const REEL = {
  flinch: 3.5, // launch speed (wu/frame) up to which they only rock on their feet...
  floppy: 8, // ...and from which they are as limp as a rag until they come round
  reach: 21, // wu from the blow that gives with it
  push: [2.2, 0.3], // how far it gives (wu a half step): this, and this much per wu/frame of launch
  spin: [0.05, 0.011, 0.34], // turn in flight (radians a frame): this, per wu/frame of launch, at most
  early: 12, // steps before the simulation gives them back control that they start to come round
  stir: 24, // ...or, knocked out cold, before they get up off the floor
  right: { air: 0.33, floor: 0.13 }, // radians a frame they can turn to get upright, at most
  grip: 0.4, // ...and the share of the way there their turning gets a step
  rise: { act: 1 / 9, air: 1 / 13, floor: 1 / 28 }, // share of the way back up per step: doing something, in the air, off the floor
};

/** How floppy a hit that launches at `speed` leaves them, 0 to 1. */
export const daze = (speed) => clamp((speed - REEL.flinch) / (REEL.floppy - REEL.flinch), 0, 1);

/** How far on a step gets them, coming round. */
export function riseRate(f, low) {
  if (f.move || f.shielding || f.state === 'jumpsquat' || f.state === 'roll' || (f.grounded && Math.abs(f.vx) > 1.5)) return REEL.rise.act;
  return f.grounded && low ? REEL.rise.floor : REEL.rise.air;
}

/** Whether they are coming round yet: in control, or about to be. */
export function rousing(f) {
  if (f.state !== 'hitstun') return true;
  if (f.splat > 0 || f.hitpause > 0) return false;
  if (f.limp > 0) return f.grounded && f.limp < REEL.stir;
  return f.hitstunFrames - f.stateFrame < REEL.early;
}

/** The fighter as the animation should have it while the body reels: on its feet or falling, whatever has hit it. */
export function composed(f, reels = false) {
  // Coming round is turn enough: a jump on the way out of it doesn't put them through a somersault too.
  if (f.state !== 'hitstun') return reels && f.doubleJumpTimer > 0 ? Object.create(f, { doubleJumpTimer: { value: 0 } }) : f;
  return Object.create(f, { state: { value: f.grounded ? 'idle' : 'air' }, vx: { value: f.grounded ? 0 : f.vx } });
}

// Carried overhead (lug.js): across both palms, face down, or on their back if their head lay the other way.
const across = { nx: 0, ny: 0, orbit: 0, loose: 1, firm: 'slung' };
const PRONE = { ...across, tip: Math.PI / 2, hands: { N: [0.78, 0.9, 0.3], F: [0.02, 0.9, -0.3] } };
const SUPINE = { ...across, tip: -Math.PI / 2, hands: { N: [0.02, -0.9, 0.3], F: [0.78, -0.9, -0.3] } };

export class Reeling extends Grapple {
  step(f, game, mine, limp = false, of = null) {
    this.others = of;
    if (f.state !== 'grabbed') this.slung = null;
    super.step(f, game, mine, limp, of);
  }

  heldAs(holder, of) {
    if (!holder.lugs) return super.heldAs(holder, of);
    // Whichever way round they lay when he took hold of them, for as long as he has them.
    const { active, p } = this.body;
    this.slung ??= active && (p.neck.x - p.hips.x) * this.facing < 0 ? SUPINE : PRONE;
    return this.slung;
  }

  holds(f, game) {
    const v = f.lugs && game.fighters.find((o) => o.id === f.lugs);
    return v ? { v, hands: (this.others?.(v.id)?.slung ?? PRONE).hands } : super.holds(f, game);
  }

  guide(f, holder, g) {
    if (g !== this.slung) return super.guide(f, holder, g);
    // They wake up in his hands, and come round from there if he loses them.
    Object.assign(this, { reels: true, daze: 1, blow: null, wake: 0, fell: false, roused: false, floored: false, left: null, height: null });
    const dip = DIP[looksLike(holder.p)] ?? 0; // as low as these arms need them
    if (holder.moveId === 'hurlDown' && holder.state === 'attack') {
      // Slammed: all the way down to the floor in front of him before he lets go.
      const { scale } = layoutOf(holder);
      const floor = (f.y - holder.y + LYING + layoutOf(f).centreY) / scale;
      const k = smooth(0.55, 1, holder.stateFrame / (holder.move.release - 1));
      return super.guide(f, holder, { ...g, ny: -dip + (floor + dip) * k });
    }
    if (holder.moveId !== 'lift' || holder.state !== 'attack') return super.guide(f, holder, { ...g, ny: -dip });
    // Off the floor: the simulation has them standing on it until they are clear of it.
    const under = holdPoint(holder, { from: holder.lugFrom })[1];
    const lying = f.y + f.p.hurtbox.y + LUG.lie - under; // how much lower they lie than that
    return super.guide(f, holder, { ...g, ny: lying / layoutOf(holder).scale });
  }

  reset() {
    super.reset();
    this.body.gravity = 0.8;
    this.reels = false;
    this.stunned = false; // whether they were in hitstun last step
    this.height = null; // how far off their feet's level the hips are carried
    this.daze = 0;
    this.blow = null; // the hit still being taken (frozen): the turn it gives, and where the feet are
    this.wake = 0; // 0 out of it, 1 back in charge of the body
    this.fell = false; // been down on the floor since it was hit
    this.roused = false; // coming round
    this.floored = false; // coming round on the floor, to get up from there
    this.turn = 0; // the way it was sent spinning
    this.left = null; // how far round it still has to come to be upright
    this.goal = null; // the animation's joints, from the feet
    this.slung = null; // which way round somebody has them overhead
    this.others = null;
  }

  loose(f, mine, limp) {
    const { body } = this;
    const stunned = f.state === 'hitstun';
    const fresh = stunned && !this.stunned;
    this.stunned = stunned;
    const thrown = mine.some((e) => e.type === 'throw');
    if (stunned && thrown) {
      // Out of their hands: straight into flight, as the throw had it.
      super.loose(f, mine, limp);
      Object.assign(this, { reels: true, daze: 1, blow: null, wake: 0, fell: false, roused: false, floored: false, left: null, height: null, turn: -Math.sign(f.vx) });
      return;
    }
    const hit = mine.findLast((e) => (e.type === 'hit' && !e.armored) || e.type === 'crashthrough');
    if (fresh || (stunned && hit)) this.struck(f, hit, limp);
    if (!this.reels) {
      if (body.active) this.fade(1 / 10);
      return;
    }
    const frozen = f.hitpause > 0 || f.frozen;
    if (this.blow) {
      if (frozen) this.crumple();
      else this.launch(f);
    }
    if (limp) this.daze = 1;
    if (frozen) {
      body.weight = Math.min(1, body.weight + 0.22);
      return;
    }
    const low = body.p.hips.y + f.y < this.model.rest.hips.y * this.model.unit + 14;
    this.fell ||= f.grounded;
    this.roused ||= rousing(f);
    if (this.roused) {
      this.floored ||= f.grounded && low && this.daze > 0.5;
      const rate = riseRate(f, this.floored);
      this.wake += rate;
      // Still upside down: finish coming round first, unless there is a fight to get on with.
      if (rate < REEL.rise.act && Math.abs(this.left ?? 0) > 0.7) this.wake = Math.min(this.wake, 0.5);
    }
    const back = smooth(0.45, 1, this.wake);
    body.weight = back > 0 ? Math.min(body.weight, 1 - back) : Math.min(1, body.weight + 0.22);
    if (this.wake >= 1) {
      this.fade(1);
      this.reels = false;
    }
  }

  /** The floppy body, its arms left out, as thick lines (scene): [{ ax, ay, ar, bx, by, br, shin }], none if it isn't out. */
  trunk() {
    const { active, p, radius } = this.body;
    if (!active) return [];
    const stout = STOUT[this.key] ?? 1;
    const [thick, far] = HEAD[this.key] ?? [stout, 1];
    const wide = (name) => radius[name] * (name === 'neck' ? thick : stout);
    return TRUNK.map(([a, b]) => {
      const head = b === 'crown' && far < 1;
      const to = (axis) => p[a][axis] + (p[b][axis] - p[a][axis]) * (head ? far : 1);
      return { ax: p[a].x, ay: p[a].y, ar: wide(a), bx: to('x'), by: to('y'), br: wide(head ? a : b), shin: a.startsWith('kn') };
    });
  }

  /** Hit: the part of the body near the blow gives with it. */
  struck(f, e, limp) {
    const { body } = this;
    const speed = e?.strength ?? Math.hypot(f.vx, f.vy);
    if (!body.active || body.weight < 0.8) {
      body.start(0, 0, 0);
      // The hit turned them to face it, but they are drawn as they were: keep them that way round.
      if (Math.sign(this.side.scale.x) !== Math.sign(f.facing)) body.mirror();
    }
    const { p, prev } = body;
    const going = Math.hypot(f.vx, f.vy);
    const [dx, dy] = going > 0.5 ? [f.vx / going, -f.vy / going] : [e?.dir ?? -f.facing, 0];
    const at = { x: e?.x ?? f.x, y: e ? -e.y : p.chest.y };
    const reach = REEL.reach * this.model.unit / 39;
    const push = REEL.push[0] + REEL.push[1] * Math.min(speed, 26);
    for (const name of NAMES) {
      const near = (p[name].x - at.x) ** 2 + (p[name].y - at.y) ** 2;
      const k = push * (0.08 + Math.exp(-near / (2 * reach * reach)));
      prev[name].copy(p[name]);
      prev[name].x -= dx * k;
      prev[name].y -= dy * k * 0.6;
    }
    // Off-centre, it turns them: a blow to the head sends the head first, one to the legs the feet.
    const arm = clamp(((at.x - p.hips.x) * dy - (at.y - p.hips.y) * dx) / (18 * this.model.unit / 39), -1, 1);
    const most = Math.min(REEL.spin[2], REEL.spin[0] + REEL.spin[1] * speed);
    const way = Math.abs(arm) < 0.3 ? -Math.sign(dx || 1) : Math.sign(arm);
    const spin = way * (0.45 + 0.55 * Math.abs(arm)) * most;
    const step = { x: f.x - (f.prevX ?? f.x), y: (f.prevY ?? f.y) - f.y, z: 0 }; // (the body comes along with it: grapple3d.js)
    this.blow = { spin, feet: f.grounded ? { ftR: p.ftR.clone().add(step), ftL: p.ftL.clone().add(step) } : null };
    Object.assign(this, { reels: true, daze: limp ? 1 : daze(speed), wake: 0, fell: false, roused: false, floored: false, left: null, height: null, turn: Math.sign(spin) });
  }

  /** A step of the freeze: the give spreads through the body and slows. */
  crumple() {
    const { body, blow } = this;
    body.gravity = 0;
    const hold = {};
    for (const name in blow.feet) hold[name] = [blow.feet[name], 0.6];
    body.step(null, false, [], [], hold);
    body.gravity = 0.8;
    for (const name of NAMES) body.prev[name].lerp(body.p[name], 0.45);
  }

  /** The freeze is over: off it goes, trunk first and limbs after. */
  launch(f) {
    const { body, blow } = this;
    const { p, prev } = body;
    const c = p.hips.clone().add(p.chest).multiplyScalar(0.5);
    const w = blow.spin / 2; // the body steps twice a frame
    for (const name of NAMES) {
      const share = (LIMBS.has(name) ? 0.45 : 1) / 2;
      prev[name].x = p[name].x - (f.vx * share - w * (p[name].y - c.y));
      prev[name].y = p[name].y - (-f.vy * share + w * (p[name].x - c.x));
      prev[name].z = p[name].z;
    }
    this.blow = null;
    // From where they were: with the first step of the flight, not one behind it.
    this.catchUp(f, false);
    this.off.x += f.x - (f.prevX ?? f.x);
    this.off.y -= f.y - (f.prevY ?? f.y);
  }

  carry(f, game) {
    const { body } = this;
    const { solids, platforms } = game.stage;
    const { wake, goal } = this;
    const steady = 1 - this.daze; // what strength the hit left them
    const pin = this.pin(f, false);
    const standing = pin.y + f.y;
    // Coming down out of it they meet the floor lying, not on their feet: carried lower, the nearer it is.
    const lying = this.fell ? 0 : smooth(20, 120, floorBelow(game.stage, f) - f.y);
    const height = LYING + (standing - LYING) * Math.max(wake > 0 ? smooth(this.floored ? 0.2 : 0.05, 0.85, wake) : 0, smooth(0.55, 0.95, steady), lying);
    this.height = this.height === null ? standing : this.height + (height - this.height) * 0.3;
    pin.y = -f.y + this.height;
    this.off.x *= 0.8;
    this.off.y *= 0.8;
    pin.x += this.off.x;
    pin.y += this.off.y;
    body.free = false;
    let guide = null;
    if (goal && (wake > 0 || steady > 0)) {
      const lift = Math.max(wake, steady * 0.35);
      // Off the floor it is feet under them first, and then up.
      this.upright(this.floored ? 0.5 * smooth(0.12, 0.6, wake) : 0.05 + 0.4 * lift, REEL.right[this.floored && !f.move ? 'floor' : 'air']);
      guide = {};
      const going = [f.x - (f.prevX ?? f.x), (f.prevY ?? f.y) - f.y];
      const pull = 0.02 + 0.45 * wake * wake + 0.07 * steady;
      for (const name of NAMES) {
        const foot = f.grounded && (name === 'ftR' || name === 'ftL');
        const at = goal[name].clone();
        at.x += f.x;
        at.y -= f.y;
        guide[name] = [at, foot ? Math.max(pull, 0.6 * smooth(0, 0.4, wake), 0.5 * smooth(0.5, 1, steady)) : pull, going];
      }
    }
    body.step(pin, !f.grounded || wake > 0 || this.height > LYING + 2, solids, platforms, guide);
    // Slid to the brink they lie over it, head or legs hanging down, and don't slip off without the fighter.
    const under = f.grounded ? LYING / 2 - f.y - body.p.hips.y : 0;
    if (under > 0) {
      for (const name of ['hips', 'hjR', 'hjL']) {
        body.p[name].y += under;
        body.prev[name].y += under;
      }
    }
  }

  /** Turn the whole body about its hips toward the way the animation holds its trunk. */
  upright(k, most) {
    const { p, prev } = this.body;
    const g = this.goal;
    const angle = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
    let left = angle(g.hips, g.neck) - angle(p.hips, p.neck);
    // The short way round, unless it is most of the way through a somersault: then finish it.
    left -= TAU * Math.round(left / TAU);
    if (Math.abs(left) > 0.6) {
      if (this.left !== null) left -= TAU * Math.round((left - this.left) / TAU);
      else if (Math.abs(left) > 2 && this.turn && Math.sign(left) !== this.turn) left += this.turn * TAU;
    }
    this.left = left;
    // They turn as fast as brings them round and no faster: what was left of the spin the hit gave them
    // doesn't carry them past it, and nothing starts or stops with a jerk.
    const c = prev.neck;
    const [ux, uy] = [p.neck.x - p.hips.x, p.neck.y - p.hips.y];
    const now = (ux * (p.neck.y - c.y - p.hips.y + prev.hips.y) - uy * (p.neck.x - c.x - p.hips.x + prev.hips.x)) / Math.max(1, ux * ux + uy * uy); // radians a half step
    const more = (clamp(left * k, -most, most) / 2 - now) * REEL.grip;
    for (const name of NAMES) {
      const [rx, ry] = [p[name].x - p.hips.x, p[name].y - p.hips.y];
      prev[name].x += more * ry;
      prev[name].y -= more * rx;
    }
  }

  /** The floppy body over the posed model, which is first asked where it would have the joints. */
  drawBody(alpha = 1) {
    const { body } = this;
    if (!body.active) return;
    if (this.reels) {
      this.goal ??= Object.fromEntries(NAMES.map((n) => [n, new this.THREE.Vector3()]));
      body.read(this.goal);
      for (const name of NAMES) this.goal[name].sub(this.root.position);
    }
    super.drawBody(alpha);
  }
}
