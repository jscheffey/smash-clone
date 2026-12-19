// Cosmetic ragdolls for launched fighters. Only the renderer uses this; gameplay never reads it, so
// the simulation (position, hurtbox, hitstun) is unchanged by anything here. No DOM, no clock and
// no randomness all the same, so it is testable in Node and looks the same every time.
//
// A ragdoll is a rigid torso that spins (angle `theta`) around the fighter's body centre, plus
// limbs and a scarf: verlet points in world space hanging off anchors on the torso. The torso
// follows the simulated fighter exactly; the limbs have their own inertia, so they trail behind a
// launch, flail on a bounce and flop down under gravity.
//
// Life cycle: a hit starts it (or kicks a running one). While the fighter is in hitstun it tumbles
// in the air and lies flat while skidding on the ground. When hitstun ends it springs back upright
// and switches off once it is close, and the normal drawing takes over.

export const RAGDOLL = {
  centreY: -42, // the brawler's body centre above the feet, wu (each body has its own: ragdollRig)
  hitSpin: 0.028, // rad/frame of spin per wu/frame of launch speed
  bounceSpin: 0.022, // rad/frame of spin added per wu/frame of bounce speed
  airSpinDamping: 0.985,
  groundSpinDamping: 0.75,
  lieStiffness: 0.25, // how fast it tips over to lie flat while skidding in hitstun
  standStiffness: 0.3, // how fast it pops back upright once hitstun ends
  doneAngle: 0.06, // upright enough to hand back to the normal drawing, radians
  gravity: 0.8, // on the limbs, in wu/frame², like the fighters
  damping: 0.96, // limb velocity kept per frame
  iterations: 3,
  flailKick: 1.1, // wu/frame pushed into the limbs toward a held flail direction...
  flailWave: 1.6, // ...plus a wobble across it, so they visibly thrash that way
  splatStiffness: 0.5, // splatted: how fast the torso turns upright against the wall
  splatSpread: 1.4, // splatted: limbs pushed out into a spread-eagle
};

/**
 * The ragdoll rig for a body (body.js), in world units: limbs are a point hanging `length` from an
 * anchor on the torso, `rest` giving the standing pose's direction. Anchors and rest directions
 * are in the torso's frame, facing right, relative to the body centre (+y down). The brawler's
 * body gives the original numbers (centre −42, arms 24/26, legs 22, scarf 4 × 11).
 */
export function ragdollRig(body = BASE_BODY) {
  const L = bodyLayout(body);
  const b = L.body;
  const s = L.scale;
  const rel = ([x, y]) => [x * s, y * s - L.centreY];
  const legTop = L.hipY - 6;
  return {
    centreY: L.centreY,
    limbs: [
      { name: 'backArm', anchor: rel(L.shoulderBack), rest: [-8, 22], length: (b.armLen + b.fistR * 1.5) * s },
      { name: 'frontArm', anchor: rel(L.shoulderFront), rest: [8, 22], length: (b.armLen + b.fistR * 2 - 1) * s },
      { name: 'backLeg', anchor: rel([L.hipBack[0] + 0.6, legTop]), rest: [-4, 22], length: (b.legLen + 2) * s },
      { name: 'frontLeg', anchor: rel([L.hipFront[0] - 1.4, legTop]), rest: [4, 22], length: (b.legLen + 2) * s },
    ],
    scarf: { anchor: rel(L.neck), segments: 4, length: 11 * s },
  };
}

import { BASE_BODY, bodyLayout } from './body.js';

const TAU = Math.PI * 2;
/** `a` moved by a multiple of 2π to be as close as possible to `target`. */
const nearestTurn = (a, target) => a - TAU * Math.round((a - target) / TAU);

/** A torso-frame point (facing right) in world space, for a torso at (cx, cy) turned by theta. */
export function torsoToWorld(cx, cy, theta, facing, [lx, ly]) {
  const x = lx * facing;
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return [cx + x * c - ly * s, cy + x * s + ly * c];
}

export class Ragdoll {
  /** `body`: the character's body rig (body.js); reset() switches to the fighter's own. */
  constructor(body = BASE_BODY) {
    this.setBody(body);
    this.active = false;
    this.theta = 0; // torso angle, radians, clockwise on screen
    this.prevTheta = 0;
    this.omega = 0; // spin, rad/frame
    this.cx = 0; // body centre (world), following the simulated fighter
    this.cy = 0;
    this.prevCx = 0;
    this.prevCy = 0;
    this.facing = 1;
    this.age = 0; // steps since it started (drives the flail wobble)
  }

  /** Lay out limbs and scarf for a body (body.js). */
  setBody(body) {
    this.body = body;
    const rig = ragdollRig(body);
    this.centreY = rig.centreY;
    this.scarfRig = rig.scarf;
    this.limbs = rig.limbs.map((l) => ({ ...l, x: 0, y: 0, px: 0, py: 0, rx: 0, ry: 0 }));
    // Scarf: point 0 is pinned at the neck; the rest hang off it.
    this.scarf = Array.from({ length: rig.scarf.segments + 1 }, () => ({ x: 0, y: 0, px: 0, py: 0, rx: 0, ry: 0 }));
  }

  /** Start (or kick) the ragdoll for fighter `f`, spun toward `dir` by a hit of `strength`. */
  hit(f, dir, strength, c = RAGDOLL) {
    if (!this.active) this.reset(f);
    this.omega += dir * strength * c.hitSpin;
  }

  /** A bounce off a surface: the spin reverses and gets a kick, so it looks chaotic. */
  bounce(strength, c = RAGDOLL) {
    if (!this.active) return;
    const sign = this.omega >= 0 ? -1 : 1;
    this.omega = -this.omega * 0.5 + sign * strength * c.bounceSpin;
  }

  /** Lay the ragdoll out in the standing pose, still (so a launch leaves the limbs behind). */
  reset(f) {
    const body = f.p?.body ?? BASE_BODY;
    if (body !== this.body) this.setBody(body);
    const SCARF = this.scarfRig;
    this.active = true;
    this.facing = f.facing;
    this.cx = this.prevCx = f.x;
    this.cy = this.prevCy = f.y + this.centreY;
    this.theta = this.prevTheta = 0;
    this.omega = 0;
    for (const l of this.limbs) {
      const k = l.length / Math.hypot(l.rest[0], l.rest[1]); // rest is a direction; scale to length
      const rest = [l.anchor[0] + l.rest[0] * k, l.anchor[1] + l.rest[1] * k];
      const [x, y] = torsoToWorld(this.cx, this.cy, 0, f.facing, rest);
      Object.assign(l, { x, y, px: x, py: y, rx: x, ry: y });
    }
    const [nx, ny] = torsoToWorld(this.cx, this.cy, 0, f.facing, SCARF.anchor);
    this.scarf.forEach((p, i) => {
      const x = nx - f.facing * i * SCARF.length;
      Object.assign(p, { x, y: ny, px: x, py: ny, rx: x, ry: ny });
    });
  }

  /** One simulation step. `floorAt(x, y)` gives the top of the surface under (x, y), or null. */
  step(f, floorAt, c = RAGDOLL) {
    if (!this.active) return;
    // Remember this step's start, for render interpolation.
    this.prevCx = this.cx;
    this.prevCy = this.cy;
    this.prevTheta = this.theta;
    for (const p of this.limbs) [p.rx, p.ry] = [p.x, p.y];
    for (const p of this.scarf) [p.rx, p.ry] = [p.x, p.y];
    if (f.frozen || f.hitpause > 0) return; // hit-pause: the whole body freezes with the fighter

    this.facing = f.facing;
    this.cx = f.x;
    this.cy = f.y + this.centreY;
    const SCARF = this.scarfRig;

    this.age++;
    // Torso spin.
    const stunned = f.state === 'hitstun';
    if (f.splat > 0) {
      // Splatted on a wall or ceiling: no spin, turned upright, flat against it.
      this.omega = 0;
      this.theta += (nearestTurn(0, this.theta) - this.theta) * c.splatStiffness;
    } else if (stunned && !f.grounded) {
      this.omega *= c.airSpinDamping;
      this.theta += this.omega;
    } else {
      // Skidding: tip over to lie flat on whichever side is closer. Hitstun over: stand back up.
      const lie = Math.sin(this.theta) < 0 ? -Math.PI / 2 : Math.PI / 2;
      const target = nearestTurn(stunned ? lie : 0, this.theta);
      this.omega *= c.groundSpinDamping;
      this.theta += this.omega + (target - this.theta) * (stunned ? c.lieStiffness : c.standStiffness);
      if (!stunned && Math.abs(target - this.theta) < c.doneAngle) {
        this.active = false;
        this.theta = this.prevTheta = 0;
        return;
      }
    }

    // Limbs and scarf: verlet with gravity, then pulled back to their lengths.
    const points = [...this.limbs, ...this.scarf.slice(1)];
    for (const p of points) {
      const vx = (p.x - p.px) * c.damping;
      const vy = (p.y - p.py) * c.damping;
      p.px = p.x;
      p.py = p.y;
      p.x += vx;
      p.y += vy + c.gravity;
    }
    // Flail (cosmetic echo of the simulation's flail): limbs thrash toward the held direction.
    // Splatted: they spread out flat.
    const fd = f.flailDir;
    if (f.splat > 0) {
      this.limbs.forEach((l, i) => {
        const [ax, ay] = torsoToWorld(this.cx, this.cy, this.theta, this.facing, l.anchor);
        const dx = l.x - ax || (i % 2 ? 1 : -1);
        l.x += Math.sign(dx) * c.splatSpread;
        l.y += (i < 2 ? -1 : 1) * c.splatSpread * 0.5;
      });
    } else if (stunned && fd && (fd.x || fd.y)) {
      const len = Math.hypot(fd.x, fd.y);
      const ux = fd.x / len;
      const uy = fd.y / len;
      this.limbs.forEach((l, i) => {
        const wave = Math.sin(this.age * 0.9 + i * 1.7) * c.flailWave;
        l.x += ux * c.flailKick - uy * wave;
        l.y += uy * c.flailKick + ux * wave;
      });
    }
    const floors = points.map((p) => floorAt(p.x, this.cy));
    for (let i = 0; i < c.iterations; i++) {
      // Nothing sinks into the floor (lengths win over the floor on the last pass, so limbs stay
      // attached; a point may dip a hair under the surface for a frame).
      points.forEach((p, j) => {
        if (floors[j] !== null && p.y > floors[j]) {
          p.y = floors[j];
          p.px = p.x - (p.x - p.px) * 0.5; // a little friction
        }
      });
      for (const l of this.limbs) {
        const [ax, ay] = torsoToWorld(this.cx, this.cy, this.theta, this.facing, l.anchor);
        pullTo(l, ax, ay, l.length);
      }
      const [nx, ny] = torsoToWorld(this.cx, this.cy, this.theta, this.facing, SCARF.anchor);
      this.scarf[0].x = nx;
      this.scarf[0].y = ny;
      for (let j = 1; j < this.scarf.length; j++) {
        pullTo(this.scarf[j], this.scarf[j - 1].x, this.scarf[j - 1].y, SCARF.length);
      }
    }
  }

  /** Torso and points interpolated between the last two steps. */
  pose(alpha) {
    const lerp = (a, b) => a + (b - a) * alpha;
    const at = (p) => [lerp(p.rx, p.x), lerp(p.ry, p.y)];
    return {
      cx: lerp(this.prevCx, this.cx),
      cy: lerp(this.prevCy, this.cy),
      theta: lerp(this.prevTheta, this.theta),
      facing: this.facing,
      limbs: Object.fromEntries(this.limbs.map((l) => [l.name, { anchor: l.anchor, at: at(l) }])),
      scarf: this.scarf.map(at),
      scarfAnchor: this.scarfRig.anchor,
    };
  }
}

/** Move `p` along the line to (ax, ay) so it sits exactly `length` from it. */
function pullTo(p, ax, ay, length) {
  const dx = p.x - ax;
  const dy = p.y - ay;
  const d = Math.hypot(dx, dy) || 1e-6;
  const k = length / d;
  p.x = ax + dx * k;
  p.y = ay + dy * k;
}
