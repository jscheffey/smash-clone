// The wrecking ball and what carries it: the trolley on the jib, the chain, the drag line that
// hauls the ball back, the iron itself, and at the end the jib coming down. Cosmetic: it reads
// game.site.ball and .jib (ball.js, jib.js) and never writes them. With tonnes on the end of it the
// chain is all but straight: it bows a little against the swing and rings when the ball hits
// something.

import { BALL } from './ball.js';
import { box, fuse, mesh } from './geo.js';
import { JIB, jibPoint } from './jib.js';
import { SITE } from './site.js';
import { jibSection } from './world.js';

const NODES = 56; // the most chain links ever drawn
const ROPE = 16; // drag line segments
const TROLLEY_Y = -BALL.pivotY;
const SITE_BASE_TOP = SITE.base.top;
const DRAG_X = 1150; // where the drag line's winch is, ± (off the stage)
const DRAG_Y = -40;
const PIECES = 5; // what the jib breaks into
const STUB = 1; // of those, how many stay hinged on the mast
const SAG = 0.03; // rad the jib droops as it groans, before it goes

/** A verlet rope for the drag line: `count` + 1 points, ends pinned where the caller puts them. */
class Rope {
  constructor(count) {
    this.count = count;
    this.p = Array.from({ length: count + 1 }, () => ({ x: 0, y: 0, px: 0, py: 0, wx: 0, wy: 0 })); // (w: where it was drawn from)
  }

  lay(ax, ay, bx, by) {
    for (let i = 0; i <= this.count; i++) {
      const k = i / this.count;
      const n = this.p[i];
      n.x = n.px = n.wx = ax + (bx - ax) * k;
      n.y = n.py = n.wy = ay + (by - ay) * k;
    }
  }

  /** One sim step: gravity, then pull the links back to `rest` length. `end` null leaves it free. */
  step(start, end, rest, gravity = 0.4, keep = 0.985) {
    const p = this.p;
    for (const n of p) {
      n.wx = n.x;
      n.wy = n.y;
    }
    for (let i = 1; i <= this.count; i++) {
      const n = p[i];
      const vx = (n.x - n.px) * keep;
      const vy = (n.y - n.py) * keep;
      n.px = n.x;
      n.py = n.y;
      n.x += vx;
      n.y += vy - gravity;
    }
    for (let it = 0; it < 24; it++) {
      p[0].x = start.x;
      p[0].y = start.y;
      if (end) {
        p[this.count].x = end.x;
        p[this.count].y = end.y;
      }
      for (let i = 0; i < this.count; i++) {
        const a = p[i];
        const b = p[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        if (d <= rest) continue; // a chain can only pull
        const pull = (d - rest) / d;
        const wa = i === 0 ? 0 : 0.5;
        const wb = end && i + 1 === this.count ? 0 : 1 - wa;
        const fa = i === 0 ? 0 : 1 - wb;
        a.x += dx * pull * fa;
        a.y += dy * pull * fa;
        b.x -= dx * pull * wb;
        b.y -= dy * pull * wb;
      }
    }
    p[0].x = p[0].px = start.x;
    p[0].y = p[0].py = start.y;
    if (end) {
      p[this.count].x = end.x;
      p[this.count].y = end.y;
    }
  }

  /** Point `i`, `alpha` through the last step. */
  at(i, alpha) {
    const n = this.p[i];
    return { x: n.wx + (n.x - n.wx) * alpha, y: n.wy + (n.y - n.wy) * alpha };
  }
}

/** One bend of the chain: a damped spring, `wu` sideways at its widest. */
class Mode {
  constructor(stiff, damp) {
    this.stiff = stiff;
    this.damp = damp;
    this.x = 0;
    this.v = 0;
    this.was = 0;
  }

  step(rest = 0) {
    this.was = this.x;
    this.v = (this.v - this.stiff * (this.x - rest)) * this.damp;
    this.x += this.v;
  }
}

export class Crane {
  constructor(THREE, mats, scene, jib) {
    this.THREE = THREE;
    this.mats = mats;
    this.jib = jib; // { hinge, beam, tie } (world.js)
    this.stub = jibSection(THREE, mats, (JIB.length * STUB) / PIECES);
    this.stub.position.set((JIB.length * STUB) / PIECES / 2, 0, 0);
    this.stub.visible = false;
    jib.hinge.add(this.stub);
    this.chainEnd = new Rope(ROPE); // what is left of the chain on a dropped ball
    this.roll = 0;
    this.o = new THREE.Object3D();
    this.o.rotation.order = 'ZYX';
    const r = BALL.radius;

    const iron = mats.steelGrey.clone();
    iron.color.set(0x8a8288);
    iron.roughness = 0.42;
    iron.metalness = 0.5;
    iron.emissive.set(0x1a1116);
    const worn = mats.steelGrey.clone();
    worn.color.set(0xb0a7a6);
    worn.roughness = 0.32;
    worn.metalness = 0.65;

    // The ball: cast iron, a seam round it, bolts, and the lug the chain shackles to.
    const ball = new THREE.Group();
    this.iron = new THREE.Group();
    this.iron.add(mesh(THREE, new THREE.SphereGeometry(r, 48, 32), iron));
    this.iron.add(mesh(THREE, new THREE.TorusGeometry(r - 1, 3, 8, 64), worn));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const bolt = mesh(THREE, new THREE.SphereGeometry(4.2, 10, 8), worn, Math.cos(a) * (r - 1), Math.sin(a) * (r - 1), 5);
      this.iron.add(bolt);
    }
    ball.add(fuse(THREE, this.iron));
    ball.add(box(THREE, 26, 16, 26, worn, 0, r + 3, 0));
    ball.add(mesh(THREE, new THREE.TorusGeometry(10, 3.6, 10, 20), worn, 0, r + 17, 0));
    this.ball = fuse(THREE, ball, [this.iron]);
    scene.add(ball);

    const link = new THREE.TorusGeometry(7.6, 2.9, 8, 14);
    this.links = new THREE.InstancedMesh(link, worn, NODES);
    this.links.castShadow = true;
    this.links.frustumCulled = false;
    scene.add(this.links);
    this.bends = [new Mode(0.025, 0.95), new Mode(0.12, 0.93), new Mode(0.3, 0.92)];
    this.angle = 0;
    this.turn = 0;

    const cable = new THREE.CylinderGeometry(1.7, 1.7, 1, 6);
    this.cable = new THREE.InstancedMesh(cable, mats.black, ROPE);
    this.cable.frustumCulled = false;
    scene.add(this.cable);
    this.drag = new Rope(ROPE);
    this.dragOn = false;
    this.dragLoose = 0; // frames since it let go

    // The trolley on the jib (world.js hangs the jib at TROLLEY_Y + 62).
    const trolley = new THREE.Group();
    const paint = mats.steelYellow;
    trolley.add(box(THREE, 96, 30, 56, paint, 0, 36, -10));
    for (const dx of [-36, 36]) {
      const wheel = mesh(THREE, new THREE.CylinderGeometry(11, 11, 62, 16), mats.black, dx, 54, -10);
      wheel.rotation.x = Math.PI / 2;
      trolley.add(wheel);
    }
    trolley.add(box(THREE, 10, 26, 10, mats.black, 0, 14, 0));
    this.sheave = mesh(THREE, new THREE.TorusGeometry(10, 4, 8, 20), worn, 0, 0, 0);
    trolley.add(this.sheave);
    this.beacon = mesh(THREE, new THREE.SphereGeometry(9, 12, 10), new THREE.MeshStandardMaterial({ color: 0x300804, emissive: 0xff2a10, emissiveIntensity: 0 }), 36, 14, 22, { cast: false });
    trolley.add(this.beacon);
    this.trolley = fuse(THREE, trolley, [this.sheave, this.beacon]);
    scene.add(trolley);

    this.spin = 0;
    this.spinVel = 0;
    this.stepped = null;
    this.wasX = null; // where the trolley was a step ago
    this.nowX = null;
  }

  reset() {
    this.stepped = null;
    this.spin = this.spinVel = 0;
    this.wasX = this.nowX = null;
    for (const m of this.bends) m.x = m.v = m.was = 0;
    this.dragOn = false;
    this.dragLoose = 0;
    this.stubOn = false;
    this.roll = 0;
    this.broken = false;
    this.jib.beam.visible = true;
    this.jib.tie.visible = true;
    this.stub.visible = false;
    this.jib.hinge.rotation.z = 0;
  }

  /** The jib has hit the foundation at `angle`, turning at `vel`: it breaks up into rubble. */
  crash(angle, vel, debris) {
    this.broken = true;
    this.jib.beam.visible = false;
    this.stub.visible = true;
    const length = JIB.length / PIECES;
    const quat = { x: 0, y: 0, z: Math.sin(-angle / 2), w: Math.cos(-angle / 2) };
    for (let i = STUB; i < PIECES; i++) {
      const r = (i + 0.5) * length;
      const at = jibPoint(angle, r);
      // Its speed there (m/s), mostly lost on impact.
      const speed = ((vel * r * 60) / 45) * 0.35;
      debris.spawn({
        mesh: jibSection(this.THREE, this.mats, length - 6),
        size: [length - 6, JIB.half * 2, JIB.half * 2],
        at: [at.x, -at.y + 10, -20],
        quat,
        vel: [-Math.sin(angle) * speed + (Math.random() - 0.5) * 2, -Math.cos(angle) * speed + 2 + Math.random() * 2, (Math.random() - 0.5) * 2],
        spin: [(Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 2.5],
      });
    }
  }

  /** It hit something `strength` hard: the chain shudders and the ball turns on its shackle. */
  kick(strength) {
    const hit = Math.min(1, strength / 11);
    this.bends.forEach((m, i) => (m.v += (i % 2 ? -1 : 1) * hit * (3.2 - i * 0.7)));
    this.spinVel += (Math.random() < 0.5 ? -1 : 1) * Math.min(0.14, strength * 0.012);
  }

  /** The shackle on top of the ball, for a ball at (x, y) scene under a sheave at `top`. */
  shackle(top, x, y) {
    const dx = top.x - x;
    const dy = top.y - y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const reach = BALL.radius + 18;
    return { x: x + (dx / d) * reach, y: y + (dy / d) * reach, d: d - reach };
  }

  /** One simulation step of the rope physics. */
  step(b) {
    this.wasX = this.nowX ?? b.px;
    this.nowX = b.px;
    const x = b.x;
    const y = -b.y;
    if (b.mode === 'drop' || b.mode === 'gone') {
      // Off the crane: the end of its chain trails after it, and it rolls.
      const top = { x, y: y + BALL.radius + 18 };
      if (!this.stubOn) this.chainEnd.lay(top.x, top.y, top.x + (b.px - x) * 0.1, top.y + 150);
      this.chainEnd.step(top, null, 150 / ROPE, 0.5, 0.96);
      // It lies on the floor rather than going through it.
      for (const n of this.chainEnd.p) if (n.y < y - BALL.radius + 3 && y < -SITE_BASE_TOP + 80) n.y = y - BALL.radius + 3;
      this.stubOn = true;
      this.dragOn = false;
      this.roll -= b.vx / BALL.radius;
      this.stepped = true;
      return;
    }
    // The links trail a little behind the way it is turning.
    const angle = Math.atan2(x - b.px, TROLLEY_Y - y);
    const turn = this.stepped ? angle - this.angle : 0;
    this.angle = angle;
    this.turn += (turn - this.turn) * 0.2;
    this.bends.forEach((m, i) => m.step(i === 0 ? -this.turn * 700 : 0));

    const anchor = { x: b.side * DRAG_X, y: DRAG_Y };
    const hauling = b.mode === 'haul';
    if (hauling) {
      const to = { x: x + b.side * (BALL.radius + 6), y: y - 6 };
      if (!this.dragOn) this.drag.lay(anchor.x, anchor.y, to.x, to.y);
      // Slack at first, bar tight by the end.
      const slack = 1.12 - 0.12 * Math.min(1, b.t / 60);
      this.drag.step(anchor, to, (Math.hypot(to.x - anchor.x, to.y - anchor.y) * slack) / ROPE);
      this.dragOn = true;
      this.dragLoose = 0;
    } else if (this.dragOn) {
      // Let go: it drops and lies slack.
      const last = this.drag.p[ROPE];
      this.drag.step(anchor, null, Math.hypot(last.x - anchor.x, last.y - anchor.y) / ROPE || 30, 0.5, 0.99);
      if (++this.dragLoose > 70) this.dragOn = false;
    }
    this.spin += this.spinVel;
    this.spinVel *= 0.975;
    this.stepped = true;
  }

  /** The jib, its tie bar and the trolley riding it. */
  drawJib(game, alpha, t, px) {
    const j = game.site.jib;
    let angle = 0;
    // Groaning: it droops, and shudders harder and harder.
    const k = j.t / JIB.warn;
    if (j.mode === 'warn') angle = SAG * k * k + 0.005 * k * Math.sin((t + alpha) * 1.7);
    else if (j.mode === 'fall') angle = Math.max(SAG, j.angle - j.vel * (1 - alpha));
    else if (j.mode === 'down') angle = j.angle;
    this.jib.hinge.rotation.z = -angle;
    this.jib.tie.visible = j.mode === 'up' || j.mode === 'warn';
    const r = px - JIB.x;
    const h = TROLLEY_Y + JIB.y; // below the jib's line
    this.trolley.position.set(JIB.x + r * Math.cos(angle) + h * Math.sin(angle), -JIB.y - r * Math.sin(angle) + h * Math.cos(angle), 0);
    this.trolley.rotation.z = -angle;
    this.trolley.visible = !this.broken;
    this.sheave.rotation.z = px / 14;
    // Where the chain leaves the sheave, which the droop carries down with the jib.
    this.top = { x: this.trolley.position.x, y: this.trolley.position.y };
  }

  draw(game, alpha, t) {
    const b = game.site.ball;
    if (!this.stepped) this.step(b);
    const px = this.wasX + (b.px - this.wasX) * alpha;
    this.drawJib(game, alpha, t, px);
    const x = b.x - b.vx * (1 - alpha);
    const y = -(b.y - b.vy * (1 - alpha));
    // It trembles while the winch strains, and again while the whole crane does.
    const jib = game.site.jib;
    const strain = b.mode === 'haul' ? Math.min(1, b.t / 90) * 2 : jib.mode === 'warn' ? (jib.t / JIB.warn) * 5 : 0;
    const tremble = strain * Math.sin(t * 2.3);
    const off = b.mode === 'drop' || b.mode === 'gone';
    this.ball.visible = b.mode !== 'gone';
    this.ball.position.set(x + tremble, y, 0);
    this.ball.rotation.z = off ? this.roll + (b.vx / BALL.radius) * (1 - alpha) : Math.atan2(x - px, TROLLEY_Y - y);
    this.iron.rotation.y = this.spin - this.spinVel * (1 - alpha);
    this.beacon.material.emissiveIntensity = b.mode === 'haul' ? (Math.floor(t / 8) % 2 ? 9 : 1) : b.mode === 'swing' ? 4 : 0;

    const o = this.o;
    if (off) {
      this.cable.visible = false;
      this.links.count = b.mode === 'gone' || !this.stubOn ? 0 : ROPE;
      for (let i = 0; i < this.links.count; i++) {
        const a = this.chainEnd.at(i, alpha);
        const c = this.chainEnd.at(i + 1, alpha);
        o.position.set((a.x + c.x) / 2, (a.y + c.y) / 2, 0);
        o.rotation.set(0, i % 2 ? 1.35 : 0, Math.atan2(c.x - a.x, a.y - c.y));
        o.scale.set(0.9, 1, 0.9);
        o.updateMatrix();
        this.links.setMatrixAt(i, o.matrix);
      }
      this.links.instanceMatrix.needsUpdate = true;
      return;
    }
    const top = this.top;
    const end = this.shackle(top, x + tremble, y);
    const dx = end.x - top.x;
    const dy = end.y - top.y;
    const length = Math.hypot(dx, dy) || 1;
    // Sideways from the chain (turned a quarter from its run).
    const nx = -dy / length;
    const ny = dx / length;
    const at = (k) => {
      const bend = this.bends.reduce((sum, m, i) => sum + (m.was + (m.x - m.was) * alpha) * Math.sin(Math.PI * (i + 1) * k), 0);
      return [top.x + dx * k + nx * bend, top.y + dy * k + ny * bend];
    };
    // One link per 12 wu, as many as the chain that is out needs.
    const n = Math.max(2, Math.min(NODES, Math.round(length / 12)));
    this.links.count = n;
    let [ax, ay] = at(0);
    for (let i = 0; i < n; i++) {
      const [cx, cy] = at((i + 1) / n);
      o.position.set((ax + cx) / 2, (ay + cy) / 2, 0);
      o.rotation.set(0, i % 2 ? 1.35 : 0, Math.atan2(cx - ax, ay - cy));
      o.scale.set(0.9, Math.max(1, (Math.hypot(cx - ax, cy - ay) + 7) / 15), 0.9);
      o.updateMatrix();
      this.links.setMatrixAt(i, o.matrix);
      [ax, ay] = [cx, cy];
    }
    this.links.instanceMatrix.needsUpdate = true;

    this.cable.visible = this.dragOn;
    if (!this.dragOn) return;
    for (let i = 0; i < ROPE; i++) {
      const a = this.drag.at(i, alpha);
      const c = this.drag.at(i + 1, alpha);
      o.position.set((a.x + c.x) / 2, (a.y + c.y) / 2, 0);
      o.rotation.set(0, 0, Math.atan2(c.x - a.x, a.y - c.y));
      o.scale.set(1, Math.hypot(c.x - a.x, c.y - a.y), 1);
      o.updateMatrix();
      this.cable.setMatrixAt(i, o.matrix);
    }
    this.cable.instanceMatrix.needsUpdate = true;
  }
}
