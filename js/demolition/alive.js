// Fighters who notice what is going on. Over whatever the animation has them doing (model3d.js), this
// turns their heads to what matters most, ducks them under the ball and flying blocks, rocks them when the
// floor shakes, has them teeter at an edge, slump and pant as the damage mounts, and windmill on a
// long way down. And it throws their weight about: into a run, back against a stop, across a turn.
// Cosmetic only: reads the simulation, and nothing reads it back.
//
// Angles are the model's "facing" space (model3d.js): +x the way they face, +z to the camera.
import { Legs } from '../stride.js';
import { allProps } from './props.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, v) => {
  const k = clamp((v - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
const HALF = Math.PI / 2;
const TAU = Math.PI * 2;
const wrap = (a) => a - TAU * Math.round(a / TAU);
/** Which way a chest faces when nobody is spinning (0 the camera, π/2 ahead), and how far off that the look begins to go and is gone. */
const AHEAD = 0.65;
const SPIN = [1.25, 2.3];

export const ALIVE = {
  ahead: 48, // steps ahead they see something coming
  near: [45, 175], // wu it will pass by: all of their fear, and none
  slow: 2.5, // wu/frame: anything slower frightens nobody
  boom: 460, // wu from a blast that makes them flinch
  shake: 620, // wu from a thud that rocks them on their feet
  edge: 17, // wu from the end of the floor that they lose their balance
  hurt: [40, 120], // damage from which they begin to slump, and by which they are done in
  rest: 26, // steps stood still before the badly hurt double over to get their breath back...
  reach: 130, // ...unless somebody is this near (wu)
  drop: [8, 30], // steps of falling before the arms start going, and are going flat out
  brace: 11, // steps before landing that they get their legs under them
  gale: [0.2, 2.4], // wu/frame of wind they begin to lean into, and all they can lean
  heave: [0.6, 0.26, 0.2, 0.2], // for a change of pace as big as their whole run speed: radians they lean the way it goes, how far their hips go with it and down, and how far ahead the leading foot digs in to stop
  glance: [270, 38], // every so many steps, for so many, they look at somebody else
};

/** The things on the move at the Demolition Site that anyone would keep an eye on: { id, x, y, vx, vy, r, by }. */
export function siteAlarms(st) {
  const out = [];
  if (st.ball) out.push({ id: 'ball', x: st.ball.x, y: st.ball.y, vx: st.ball.vx, vy: st.ball.vy, r: 52 });
  if (st.load?.state === 'falling') out.push({ id: 'load', x: st.load.x, y: st.load.y, vx: 0, vy: st.load.vy, r: 60 });
  if (st.loo?.state === 'lowering' || st.loo?.state === 'falling') out.push({ id: 'loo', x: st.loo.x, y: st.loo.y - 20, vx: 0, vy: st.loo.vy, r: 40 });
  return [...out, ...propAlarms(st)];
}

/** What has been thrown, or is coming down. */
export const propAlarms = (st) => allProps(st)
  .filter((q) => q.state === 'thrown' || q.state === 'falling')
  .map((q) => ({ id: q.key, x: q.x, y: q.y - 18, vx: q.vx, vy: q.vy, r: 20, by: q.state === 'thrown' ? q.owner : null }));

/** How much something on the move frightens somebody at (x, y), 0 to 1: how near it will pass, and how soon. */
export function fearOf(a, x, y) {
  const vv = a.vx * a.vx + a.vy * a.vy;
  if (vv < ALIVE.slow * ALIVE.slow) return 0;
  const [rx, ry] = [a.x - x, a.y - y];
  const t = clamp(-(rx * a.vx + ry * a.vy) / vv, 0, ALIVE.ahead);
  if (t >= ALIVE.ahead) return 0;
  const [mx, my] = [rx + a.vx * t, ry + a.vy * t];
  const miss = Math.sqrt(mx * mx + my * my) - a.r;
  return (1 - smooth(ALIVE.near[0], ALIVE.near[1], miss)) * (1 - smooth(0.45, 1, t / ALIVE.ahead));
}

/** What has a fighter's eye: { id, x, y, fear }, or null with nobody and nothing to look at. */
export function eyeing(f, game, alarms) {
  const [x, y] = [f.x, f.y - f.p.ecbHeight * 0.6];
  let danger = null;
  for (const a of alarms) {
    const fear = a.by === f.id ? 0 : fearOf(a, x, y);
    if (fear > 0.05 && fear > (danger?.fear ?? 0)) danger = { id: a.id, x: a.x, y: a.y, fear };
  }
  if (danger && danger.fear > 0.3) return danger;
  const others = [];
  for (const o of game.fighters) {
    if (o === f || o.out) continue;
    const [dx, dy] = [o.x - f.x, o.y - f.y];
    const d = Math.sqrt(dx * dx + dy * dy);
    let pull = 1 / (1 + d / 250);
    if (o.move && d < 230 && Math.sign(-dx) === Math.sign(o.facing)) pull += 0.5; // swinging at them
    if (o.state === 'hitstun' && o.vx * o.vx + o.vy * o.vy > 80) pull += 0.5; // sent flying
    others.push({ id: o.id, x: o.x, y: o.y - o.p.ecbHeight * 0.75, fear: 0, pull });
  }
  others.sort((a, b) => b.pull - a.pull);
  const [every, long] = ALIVE.glance;
  const glancing = others.length > 1 && (game.frame + f.slot * 97) % every < long;
  return others[glancing ? 1 : 0] ?? danger;
}

/** The open end of the floor under a fighter, if they are about to go off it: -1 left, 1 right, 0 no; by how much. */
export function teetering(f, stage) {
  const g = f.grounded && stage.byId[f.groundId];
  if (!g || f.state !== 'idle' || Math.abs(f.vx) > 0.6) return { side: 0, k: 0 };
  const side = f.x - g.left < g.right - f.x ? -1 : 1;
  const gap = side < 0 ? f.x - g.left : g.right - f.x;
  if (gap > ALIVE.edge) return { side: 0, k: 0 };
  // Something level with it, or standing higher, carries on where it ends: no drop to fear.
  const past = f.x + side * (gap + 14);
  for (const set of [stage.solids, stage.platforms]) {
    for (const s of set) if (s !== g && past >= s.left && past <= s.right && s.top < f.y + 30 && s.bottom > f.y - 60) return { side: 0, k: 0 };
  }
  return { side, k: 1 - smooth(ALIVE.edge * 0.4, ALIVE.edge, gap) };
}

/** How done in a fighter looks, 0 to 1. */
export const weariness = (percent) => smooth(ALIVE.hurt[0], ALIVE.hurt[1], percent);

/** Steps until a falling fighter's feet reach something, or Infinity. */
export function landingIn(f, stage) {
  if (f.vy <= 0.5) return Infinity;
  let best = Infinity;
  for (const set of [stage.solids, stage.platforms]) {
    for (const s of set) if (f.x >= s.left && f.x <= s.right && s.top >= f.y - 2) best = Math.min(best, (s.top - f.y) / f.vy);
  }
  return best;
}

/** How hard an event shakes the floor, 0 to 1. */
export function thudOf(e) {
  switch (e.type) {
    case 'boom': return 1;
    case 'cranecrash': return 1;
    case 'loadland': return 0.9;
    case 'ballland': return 0.9;
    case 'ballhit': return e.what === 'fighter' ? 0 : clamp((e.strength - 5) / 16, 0, 0.8);
    case 'propland': return clamp((e.strength - 6) / 26, 0, 0.4);
    case 'buggyland': case 'buggycrash': return 0.8;
    default: return 0;
  }
}

/** channel → how it follows: [stiffness, damping]. The loose ones overshoot. */
const FOLLOW = {
  look: [0.05, 0.42], yaw: [0.075, 0.42], el: [0.075, 0.42],
  cower: [0.12, 0.55], lean: [0.07, 0.3], side: [0.09, 0.16], dip: [0.13, 0.32],
  tired: [0.01, 0.2], winded: [0.016, 0.24], teeter: [0.06, 0.4], flail: [0.05, 0.42], pedal: [0.05, 0.42], brace: [0.12, 0.5],
  pull: [0.13, 0.46],
};
const MIRRORED = ['yaw', 'lean', 'pull'];
const AFOOT = ['idle', 'run', 'landing', 'duck'];

export class Alive extends Legs {
  constructor(THREE, model, key) {
    super(THREE, model);
    this.key = key;
    this.jug = key === 'kettle'; // his face is on his chest: he looks with all of it
    model.mood = (world, hips, c, f, alpha) => this.pose(world, hips, c, f, alpha);
    this.reset();
  }

  reset() {
    this.now = Object.fromEntries(Object.keys(FOLLOW).map((k) => [k, 0]));
    this.now.yaw = 1;
    this.prev = { ...this.now };
    this.vel = Object.fromEntries(Object.keys(FOLLOW).map((k) => [k, 0]));
    this.startle = 0; // left over from a blast
    this.from = 0; // which side the fright is on: 1 the way they face, -1 behind
    this.drop = 0; // steps spent falling
    this.still = 0; // steps stood about
    this.over = 1; // which side the drop they teeter over is on: 1 the way they face
    this.phase = 0; // of the windmilling arms
    this.rate = 0; // and what it went on by this step
    this.facing = 0;
    this.vx = 0; // how fast they were going a step ago
    this.t = 0;
  }

  /** One simulation step. `busy`: the floppy body, a hold or the ledge has them. `wind`: wu/frame it pushes them, + to the right. */
  step(f, game, events, alarms, { busy = false, cheer = null, wind = 0 } = {}) {
    const { now, vel } = this;
    this.prev = { ...now };
    if (this.facing && f.facing !== this.facing) {
      for (const s of [now, this.prev, vel]) for (const k of MIRRORED) s[k] = -s[k];
      this.from = -this.from;
    }
    this.facing = f.facing;
    if (f.hitpause > 0 || f.frozen) return;
    this.t++;

    const calm = !busy && cheer === null && !f.move && !f.carry && !f.lugs && game.phase !== 'over';
    const idle = calm && f.state === 'idle';
    const ducks = calm && f.state === 'duck';
    const onFoot = calm && f.grounded && (idle || ducks || f.state === 'run');
    const air = calm && f.state === 'air';
    const want = Object.fromEntries(Object.keys(FOLLOW).map((k) => [k, 0]));

    // Where the head goes.
    const seen = eyeing(f, game, alarms);
    if (seen) {
      const [dx, dy] = [(seen.x - f.x) * f.facing, f.y - f.p.ecbHeight * 0.75 - seen.y];
      // As if it were a little nearer the camera than they are, so their faces are not lost to it.
      want.yaw = Math.atan2(dx, 70);
      want.el = clamp(Math.atan2(dy, Math.abs(dx) + 50), -0.55, 0.85);
      if (onFoot || air || f.state === 'shield' || f.state === 'landing') want.look = calm ? 1 : 0;
      if ((f.carry || f.lugs) && !busy) want.look = 0.6;
    } else {
      want.yaw = now.yaw;
    }

    // Frights: something about to go by, or a blast.
    this.startle = Math.max(0, this.startle - 0.018);
    for (const e of events) {
      if (e.type !== 'boom') continue;
      const d = Math.sqrt((e.x - f.x) ** 2 + (e.y - f.y) ** 2);
      const k = 1 - d / ALIVE.boom;
      if (k <= this.startle) continue;
      this.startle = Math.min(1.15, k * 2.2);
      this.from = Math.sign((e.x - f.x) * f.facing) || 1;
    }
    const fear = Math.max(seen?.fear ?? 0, this.startle);
    if (seen?.fear > this.startle && Math.abs(seen.x - f.x) > 20) this.from = Math.sign((seen.x - f.x) * f.facing);
    if (onFoot) {
      want.cower = fear * (f.state === 'run' ? 0.55 : 1);
      want.lean = -this.from * 0.3 * want.cower + 0.12 * want.cower;
      want.dip = 0.32 * want.cower;
    }

    // A gale: they lean into it, low, and waver in the gusts.
    if (wind && onFoot) {
      const k = smooth(ALIVE.gale[0], ALIVE.gale[1], Math.abs(wind)) * (idle ? 1 : ducks ? 0.4 : 0.7);
      want.lean -= Math.sign(wind) * f.facing * k * (0.5 + 0.09 * Math.sin(this.t * 0.31 + f.slot * 1.7) + 0.05 * Math.sin(this.t * 0.73));
      want.dip = Math.max(want.dip, 0.13 * k);
    }

    // The floor shakes.
    if (f.grounded && !busy) {
      for (const e of events) {
        const thud = thudOf(e);
        if (!thud || Math.abs((e.y ?? f.y) - f.y) > 320) continue;
        const k = thud * (1 - Math.abs(e.x - f.x) / ALIVE.shake);
        if (k <= 0) continue;
        vel.dip += 0.055 * k;
        vel.side += 0.06 * k * (f.slot % 2 ? 1 : -1);
        vel.lean += 0.05 * k * -Math.sign((e.x - f.x) * f.facing || 1);
      }
    }

    // Setting off, stopping, turning round: their weight goes with it (or, stopping, stays behind).
    if (f.grounded && !busy && !f.move && AFOOT.includes(f.state)) vel.pull += clamp(((f.vx - this.vx) * f.facing) / f.p.runSpeed, -1, 1);
    this.vx = f.vx;

    // Done in.
    const worn = weariness(f.percent);
    want.tired = worn * (idle ? 1 : onFoot && !ducks ? 0.6 : 0);
    // Left alone for a moment, the badly hurt double over, hands on their knees.
    this.still = idle && fear < 0.1 && !(seen && Math.abs(seen.x - f.x) < ALIVE.reach) ? this.still + 1 : 0;
    want.winded = this.still > ALIVE.rest ? smooth(0.35, 0.8, worn) : 0;

    // Off balance.
    const edge = idle ? teetering(f, game.stage) : { side: 0, k: 0 };
    want.teeter = edge.k;
    if (edge.side) this.over = edge.side * f.facing;
    if (edge.k > 0) want.lean += edge.side * f.facing * edge.k * (0.14 + 0.34 * Math.sin(this.t * 0.15));

    // A long way down.
    this.drop = air && f.vy > 1.5 ? this.drop + 1 : 0;
    const left = air ? landingIn(f, game.stage) : Infinity;
    const down = 1 - smooth(ALIVE.brace * 0.5, ALIVE.brace, left);
    want.flail = smooth(ALIVE.drop[0], ALIVE.drop[1], this.drop) * (1 - down);
    want.pedal = air ? (0.4 + 0.6 * want.flail) * (1 - down) : 0;
    want.brace = air && this.drop > 6 ? down : 0;
    this.phase += this.rate = 0.19 + 0.13 * Math.max(now.flail, now.teeter);

    for (const k in FOLLOW) {
      const [stiff, damp] = FOLLOW[k];
      vel[k] += (want[k] - now[k]) * stiff - vel[k] * damp;
      now[k] += vel[k];
    }
    if (busy || f.move) {
      // Out of the way of an attack at once.
      for (const k of ['look', 'cower', 'dip', 'lean', 'tired', 'winded', 'teeter', 'flail', 'pedal', 'brace', 'pull']) now[k] *= 0.6;
    } else if (f.grounded) {
      for (const k of ['flail', 'pedal', 'brace']) now[k] *= 0.65; // feet down
      if (ducks) for (const k of ['tired', 'winded', 'teeter']) now[k] *= 0.65;
    } else {
      for (const k of ['tired', 'winded', 'teeter', 'pull']) now[k] *= 0.85;
    }
  }

  /** Called by the model once it is posed (`world`: every bone's orientation, `hips`: where they are). */
  pose(world, hips, c, f, alpha) {
    const s = {};
    for (const k in this.now) s[k] = lerp(this.prev[k], this.now[k], alpha);
    const { model } = this;
    const t = this.t + alpha - 1;
    const phase = this.phase - this.rate * (1 - alpha);
    const tired = clamp(s.tired, 0, 1);
    const cower = clamp(s.cower, 0, 1.1);
    const flail = clamp(s.flail, 0, 1);
    const teeter = clamp(s.teeter, 0, 1);
    const pedal = clamp(s.pedal, 0, 1);
    const winded = clamp(s.winded, 0, 1);
    const brace = clamp(s.brace, 0, 1);

    // The trunk: bent over, rocked, breathing hard. And thrown about by a change of pace (all of him from
    // the feet up, where the rest bends him at the waist), twice as much of one not quite twice as far.
    const pant = Math.sin(t * lerp(0.08, 0.19, tired) + f.slot * 2.1);
    const lean = s.lean + tired * (0.26 + 0.05 * pant) + winded * (0.42 + 0.07 * pant) - flail * 0.12 + brace * 0.1;
    const pull = s.pull / (1 + 0.4 * Math.abs(s.pull));
    const [heave, over, down, dig] = ALIVE.heave;
    const feet = this.ankles(world, hips);
    this.tilt(world, (lean + pull * heave) * (this.jug ? 0.6 : 1), s.side);
    hips.x += pull * over - lean * 0.16;
    const dip = s.dip + tired * (0.07 + 0.014 * pant) + winded * (0.07 + 0.012 * pant) + brace * 0.03 + Math.abs(pull) * down;
    // No lower than a squat, however low the stance was to begin with.
    const low = Math.min(hips.y, model.body.hips * 0.62);
    hips.y = Math.max(low, hips.y - Math.max(dip, -0.05));

    // Legs: the feet stay where they are on the floor, or both dig into it to stop; in the air they pedal, and reach for the landing.
    if (pull < -0.05 && f.grounded) {
      const ahead = feet.R.x > feet.L.x ? 'R' : 'L';
      const floor = Math.min(feet.R.y, feet.L.y);
      for (const S of ['R', 'L']) feet[S].y = lerp(feet[S].y, floor, Math.min(1, -pull * 2));
      feet[ahead].x -= pull * dig;
    }
    if (pedal > 0.01 || brace > 0.01) {
      for (const [S, at] of [['R', phase], ['L', phase + Math.PI]]) {
        const k = pedal * lerp(0.35, 1, flail);
        feet[S].x += Math.cos(at) * 0.26 * k + (S === 'R' ? 0.1 : -0.08) * brace;
        feet[S].y += Math.sin(at) * 0.17 * k - 0.1 * brace;
      }
    }
    if (teeter > 0.01) {
      // Tipping out over the drop, the back leg comes up behind to pull them back.
      const out = lean * this.over;
      const S = (this.over > 0) === (feet.R.x < feet.L.x) ? 'R' : 'L';
      const up = teeter * smooth(0.08, 0.4, out);
      feet[S].x -= this.over * 0.3 * up;
      feet[S].y += 0.3 * up;
    }
    for (const S of ['R', 'L']) this.plant(S, world, hips, feet[S]);

    // Arms: over the head, or going round like a windmill.
    const mill = Math.max(flail, teeter);
    if (cower > 0.01) {
      const shiver = Math.sin(t * 1.3) * 0.05 * cower;
      this.arm('R', world, -0.75 + shiver, 0.35, -2.35, 0.1, cower);
      this.arm('L', world, -0.95 - shiver, -0.35, -2.6, -0.1, cower);
    }
    if (mill > 0.01) {
      for (const [S, z, at] of [['R', 1, phase], ['L', -1, phase * 0.94 + 2.4]]) this.arm(S, world, at, z * 0.45, at - 0.5, z * 0.25, mill);
    }
    const hang = tired * 0.75 * (1 - clamp(cower, 0, 1)) * (1 - mill);
    if (hang > 0.01) {
      // Too tired to keep them up.
      const swing = pant * 0.05;
      this.arm('R', world, HALF + 0.25 + swing, 0.25, HALF - 0.35 + swing, 0.12, hang);
      this.arm('L', world, HALF - 0.1 + swing, -0.25, HALF - 0.7 + swing, -0.12, hang);
    }
    if (winded > 0.01) {
      this.arm('R', world, HALF - 0.1, 0.3, HALF + 0.12, -0.1, winded);
      this.arm('L', world, HALF - 0.3, -0.3, HALF - 0.05, 0.1, winded);
    }
    // The Slugger's bat (sluggerprops.js): over his head like a roof, leant on, or in one hand while the arms go round.
    c.free = Math.max(cower, mill, hang, winded); // hands off hips, out of waistcoats
    c.roof = cower;
    c.loose = mill;
    c.cane = winded;

    this.gaze(world, clamp(s.look, 0, 1), s.yaw, s.el - tired * 0.12 - cower * 0.1 - winded * 0.25, cower);
  }

  /** The whole upper body tipped forward by `a` and sideways by `b`. */
  tilt(world, a, b) {
    if (Math.abs(a) < 1e-4 && Math.abs(b) < 1e-4) return;
    const { THREE } = this;
    const [x, z] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)];
    const by = (k) => new THREE.Quaternion().setFromAxisAngle(z, -a * k).multiply(new THREE.Quaternion().setFromAxisAngle(x, b * k));
    world.hips.premultiply(by(0.25));
    world.spine.premultiply(by(0.7));
    const whole = by(1);
    for (const name in world) if (/^(chest|head|scarf|upperArm|foreArm|hand|fingers)/.test(name)) world[name].premultiply(whole);
  }

  /** Aim one arm, `k` of the way from where it is: screen angles (0 ahead, π/2 down) and how far out. */
  arm(S, world, upper, out, fore, foreOut, k) {
    k = clamp(k, 0, 1);
    const curl = world[`fingers${S}`].clone().premultiply(world[`hand${S}`].clone().invert());
    this.swing(world, `upperArm${S}`, `foreArm${S}`, upper, out, k);
    this.swing(world, `foreArm${S}`, `hand${S}`, fore, foreOut, k);
    world[`hand${S}`].slerp(world[`foreArm${S}`], k);
    world[`fingers${S}`].copy(world[`hand${S}`]).multiply(curl);
  }

  /**
   * One bone of an arm. Blended as a direction, not a turn: to somewhere right opposite it goes round by the
   * outside, always the same way, where the shorter turn could flip from one side to the other.
   */
  swing(world, name, end, a, out, k) {
    const { THREE, model } = this;
    const side = name.endsWith('R') ? 1 : -1;
    const unit = (angle, z) => new THREE.Vector3(Math.cos(angle), -Math.sin(angle), z).normalize();
    const aimed = (dir) => {
      const flat = Math.max(0.15, Math.sqrt(dir.x * dir.x + dir.y * dir.y));
      model.aim(name, Math.atan2(-dir.y, dir.x), dir.z / flat);
      return world[name];
    };
    const was = world[name];
    const from = model.bones[end].position.clone().normalize().applyQuaternion(was);
    const roll = aimed(from).clone().invert().multiply(was);
    const to = from.lerp(unit(a, out), k);
    to.z += side * 1.6 * k * (1 - k);
    world[name] = aimed(to.normalize()).multiply(roll.slerp(new THREE.Quaternion(), k));
  }

  /** Turn the head `k` of the way to `yaw` (0 the camera, π/2 the way they face) and `el` up. `shy`: how far they cower from it. */
  gaze(world, k, yaw, el, shy = 0) {
    if (k < 0.01) return;
    const { THREE } = this;
    const [x, y] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)];
    const yawOf = (q) => {
      const v = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      return Math.atan2(v.x, v.z);
    };
    const at = yawOf(world.chest);
    // Nobody can keep their eyes on somebody through a spin or a somersault: the look goes as they turn
    // away and comes back as they come round (a head that kept to it would snap to the other shoulder).
    const upright = new THREE.Vector3(0, 1, 0).applyQuaternion(world.chest).y;
    k *= (1 - smooth(SPIN[0], SPIN[1], Math.abs(wrap(at - AHEAD)))) * smooth(0, 0.4, upright);
    if (k < 0.01) return;
    // The shoulders come round with it for something behind them; a jug has no neck, so all of him does.
    const share = this.jug ? clamp((yaw - at) * 0.55, -0.75, 0) - 0.2 * shy : clamp((yaw - at) * 0.22, -0.4, 0.15);
    const about = new THREE.Quaternion().setFromAxisAngle(y, share * k);
    world.chest.premultiply(about);
    world.scarf?.premultiply(about);
    world.spine.premultiply(new THREE.Quaternion().setFromAxisAngle(y, share * k * 0.5));
    if (this.jug) {
      world.chest.multiply(new THREE.Quaternion().setFromAxisAngle(x, -clamp(el, -0.2, 0.42) * 0.6 * k));
      return;
    }
    const to = clamp(yaw, at + share - 1.15, at + share + 0.9);
    world.head.slerp(new THREE.Quaternion().setFromAxisAngle(y, to).multiply(new THREE.Quaternion().setFromAxisAngle(x, -el)), k * 0.85);
  }
}
