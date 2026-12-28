// The solids the supers need, on every 3D page: Napoleon's siege gun and the red-hot ball out of it
// (empire3d.js, demolition/gear.js, render3d.js), the wave of juice Juice Boy lands in, and the Professor's
// box (professorprops.js). World units, x the way it faces, y up, z toward the camera; the box in his
// model's. Cosmetic: they only read the game.
import { GADGETS, PROJECTILES } from './config.js';
import { fuse } from './fuse.js';
import { ALT_GAUGE, COLORS } from './juicegauge.js';
import { dressPlain } from './materials3d.js';

const PI = Math.PI;
const TAU = PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, k) => a + (b - a) * k;

/** A material of one kind of stuff, and a way to put a mesh somewhere. */
function kit(THREE, unit) {
  const made = (color, kind, along = [1, 0, 0]) => dressPlain(THREE, new THREE.MeshStandardMaterial({ color, roughness: 0.5 }), kind, { along, unit });
  const add = (group, geo, material, [x, y, z] = [0, 0, 0], shadow = true) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    group.add(m);
    return m;
  };
  return { made, add };
}

// ---- Grand Battery ---------------------------------------------------------------------------------

/** The barrel, breech to muzzle and back into the bore: [how far along, how thick]. */
const BARREL = [
  [-67, 0], [-66, 4], [-62, 6.4], [-57.5, 4.6], [-55, 3.4], [-54, 11], [-51, 19], [-49, 21.6], [-44, 21.6], [-42.5, 19.6], [-22, 18.4],
  [-21, 20.4], [-15, 20.4], [-14, 17.8], [8, 16.4], [9, 18.4], [14, 18.4], [15, 15.8], [49, 13.8], [52, 15], [58, 18.6], [64, 20.6],
  [69, 19], [71, 15.4], [71, 12], [66, 11.4], [44, 11.4],
];
const AXIS = -GADGETS.siege.muzzleY; // how far over the middle of it the barrel lies
const WHEEL = { x: 13, r: 27, z: 27 };

/** The siege gun, pointing along +x, its middle at the origin; `stepSiege` and `poseSiege` move it. */
export function siegeGun(THREE) {
  const g = new THREE.Group();
  const { made, add } = kit(THREE, 0.018);
  const bronze = made(0xc9882e, 'gold');
  const oak = made(0x7c4526, 'wood');
  const blue = made(0x2f4f94, 'cap'); // (the wheels, painted in his colours)
  const iron = new THREE.MeshStandardMaterial({ color: 0x343946, roughness: 0.42, metalness: 0.65 });

  // The barrel, on its trunnions, so that it can jump and run back by itself.
  const barrel = new THREE.Group();
  barrel.position.set(0, AXIS, 0);
  g.add(barrel);
  const tube = add(barrel, new THREE.LatheGeometry(BARREL.map(([x, r]) => new THREE.Vector2(r, x)), 40), bronze);
  tube.rotation.z = -PI / 2;
  bronze.side = THREE.DoubleSide; // (into the bore)
  for (const z of [-7, 7]) {
    // The two handles on top that they lift it by.
    const handle = add(barrel, new THREE.TorusGeometry(6.5, 1.8, 8, 16, PI), bronze, [-3, 16, z]);
    handle.scale.x = 1.5;
  }
  const trunnion = add(barrel, new THREE.CylinderGeometry(5.5, 5.5, 46, 16), bronze, [2, -4, 0]);
  trunnion.rotation.x = PI / 2;
  // A laurel round a star, on the side the camera sees and on the other.
  for (const z of [-1, 1]) {
    const badge = new THREE.Group();
    badge.position.set(-31, 0, z * 18.6);
    if (z < 0) badge.rotation.y = PI;
    barrel.add(badge);
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = PI / 2 + (i * PI) / 5;
      const r = i % 2 ? 2.6 : 6;
      star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    add(badge, new THREE.ExtrudeGeometry(star, { depth: 1.6, bevelEnabled: false }), bronze);
    for (let i = 0; i < 12; i++) {
      const a = -PI / 2 + ((i % 6) + 0.6) * 0.44 * (i < 6 ? 1 : -1);
      const leaf = add(badge, new THREE.SphereGeometry(2.6, 8, 6), bronze, [Math.cos(a) * 9.4, Math.sin(a) * 9.4, 0.6]);
      leaf.scale.set(0.5, 1, 0.45);
      leaf.rotation.z = a + (i < 6 ? 0.5 : -0.5);
    }
  }
  // What is burning down there, once it is about to go: seen in at the muzzle.
  const glow = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
  const bore = add(barrel, new THREE.CircleGeometry(11.6, 24), glow, [50, 0, 0], false);
  bore.rotation.y = PI / 2;

  // Two cheeks of oak with the barrel between them, strapped with iron, and their ends on the floor behind.
  const carriage = new THREE.Group();
  g.add(carriage);
  const cheek = new THREE.Shape();
  [[42, 0], [42, -13], [32, -21], [-30, -27], [-46, -40], [-64, -40], [-65, -33], [-46, -18], [-33, 2], [-14, 4], [-10, 0], [12, 0], [17, 5], [36, 5]].forEach(([x, y], i) => cheek[i ? 'lineTo' : 'moveTo'](x, y));
  const slab = new THREE.ExtrudeGeometry(cheek, { depth: 6, bevelEnabled: true, bevelThickness: 1, bevelSize: 1, bevelSegments: 2 });
  for (const z of [-20, 14]) {
    add(carriage, slab, oak, [0, 0, z]);
    for (const [x, y, w, h, tilt] of [[25, -8, 3, 28, 0], [-20, -12, 3, 32, 0], [-47, -29, 3, 24, -0.75]]) add(carriage, new THREE.BoxGeometry(w, h, 9), iron, [x, y, z + 3]).rotation.z = tilt;
    for (const [x, y] of [[36, -2], [4, -6], [-28, -8], [-56, -36]]) add(carriage, new THREE.SphereGeometry(1.9, 8, 6), iron, [x, y, z + (z > 0 ? 7 : -1)]);
  }
  for (const [x, y] of [[30, -10], [-30, -14], [-56, -36]]) {
    const beam = add(carriage, new THREE.BoxGeometry(9, 9, 30), oak, [x, y, 0]);
    beam.rotation.z = 0.1;
  }
  const axle = add(carriage, new THREE.CylinderGeometry(4, 4, WHEEL.z * 2 + 8, 14), iron, [WHEEL.x, -13, 0]);
  axle.rotation.x = PI / 2;

  const wheels = [-1, 1].map((side) => {
    const w = new THREE.Group();
    w.position.set(WHEEL.x, WHEEL.r - GADGETS.siege.h / 2, side * WHEEL.z);
    g.add(w);
    add(w, new THREE.TorusGeometry(WHEEL.r - 4.2, 3.4, 10, 40), blue);
    const tyre = add(w, new THREE.TorusGeometry(WHEEL.r - 1.2, 1.3, 8, 44), iron);
    tyre.scale.z = 2.2;
    for (let i = 0; i < 5; i++) add(w, new THREE.BoxGeometry((WHEEL.r - 5) * 2, 3.6, 3), blue).rotation.z = (i * PI) / 5;
    const hub = add(w, new THREE.CylinderGeometry(5.5, 7, 10, 18), bronze);
    hub.rotation.x = side * (PI / 2);
    fuse(THREE, w);
    return w;
  });

  // The fuse, and the star that eats its way down it.
  const cord = new THREE.CatmullRomCurve3([[-44, 21], [-45, 27], [-50, 32], [-56, 33]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  add(barrel, new THREE.TubeGeometry(cord, 10, 1.2, 6), new THREE.MeshStandardMaterial({ color: 0xd9c9a0, roughness: 0.9 }));
  const spark = new THREE.Group();
  for (const [points, long, wide, color, z] of [[8, 15, 4.4, 0xff8a1e, 0], [6, 9, 3.6, 0xfff3c4, 0.6]]) {
    const s = new THREE.Shape();
    for (let i = 0; i < points * 2; i++) {
      const a = (i * PI) / points;
      const r = i % 2 ? wide : long * (i % 4 ? 0.7 : 1);
      s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    add(spark, new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false }), [0, 0, z], false);
  }
  barrel.add(spark);
  fuse(THREE, carriage);
  fuse(THREE, barrel, [bore, spark]);
  Object.assign(g.userData, { siege: true, barrel, wheels, spark, glow, cord });
  settle(g);
  return g;
}

/** As it is when it has only just turned up. */
function settle(m) {
  Object.assign(m.userData, { at: null, yaw: null, kick: 0, kickV: 0, back: 0, backV: 0, roll: 0, was: null });
}

/** One step of what springs about on it: the barrel jumping as it lands, and running back as it fires. */
export function stepSiege(m, g) {
  const u = m.userData;
  if (u.at !== g.id) {
    settle(m);
    u.at = g.id;
  }
  if (u.was && !u.was.on && g.groundId) u.kickV += 0.012 * u.was.vy; // down it comes
  if (u.was && !u.was.fired && g.fired) {
    u.backV = 9;
    u.kickV += 0.09;
  }
  u.was = { on: !!g.groundId, vy: g.vy, fired: g.fired };
  u.kickV += -u.kick * 0.16 - u.kickV * 0.16;
  u.kick += u.kickV;
  u.backV += -u.back * 0.05 - u.backV * 0.24;
  u.back += u.backV;
  u.roll -= (g.vx * g.facing) / WHEEL.r;
}

/** `t`: steps, the part of one included. */
export function poseSiege(m, g, t) {
  const u = m.userData;
  const { warn } = GADGETS.siege;
  const want = g.facing > 0 ? 0 : PI;
  u.yaw ??= want;
  u.yaw += (want - u.yaw) * 0.3; // spun round by whoever hit it
  const near = g.fired ? 0 : clamp(1 - g.fuse / warn, 0, 1);
  // It swings about on the way down, and shakes to pieces before it goes off.
  const shake = near * near;
  m.rotation.set(0, u.yaw, g.groundId ? Math.sin(t * 2.9) * 0.018 * shake : Math.sin(g.age * 0.16) * 0.07 - 0.07 * g.facing);
  m.position.x += Math.sin(t * 3.7) * 1.8 * shake;
  m.position.y += Math.abs(Math.sin(t * 2.3)) * 2.6 * shake;
  u.barrel.rotation.z = -u.kick + 0.03 * shake * Math.sin(t * 5.1);
  u.barrel.position.x = -u.back;
  u.barrel.scale.setScalar(1 + 0.05 * shake * (0.5 + 0.5 * Math.sin(t * 1.9)));
  for (const w of u.wheels) w.rotation.z = u.roll;
  // Red, orange, white; and still warm for a while after.
  const hot = g.fired ? clamp(g.linger / GADGETS.siege.linger, 0, 1) * 0.5 : near;
  u.glow.color.setRGB(2.6 * hot, 1.5 * hot * hot, 0.9 * hot ** 4);
  u.spark.visible = !g.fired;
  if (g.fired) return;
  const left = clamp(g.fuse / GADGETS.siege.fuse[1], 0, 1);
  u.cord.getPoint(Math.sqrt(left), u.spark.position);
  const n = Math.floor(t);
  u.spark.children.forEach((s, i) => (s.rotation.z = (n + i) * 2.4));
  u.spark.scale.setScalar(0.8 + 0.35 * Math.abs(Math.sin(n * 1.7)) + 0.9 * near);
}

/** What comes out of it: iron, red-hot between the scale. */
export function siegeBall(THREE) {
  const g = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ff6a18';
  ctx.fillRect(0, 0, 128, 64);
  for (let i = 0; i < 150; i++) {
    const r = 3 + Math.random() * 8;
    const [x, y] = [Math.random() * 128, Math.random() * 64];
    ctx.fillStyle = `rgba(${i % 3 ? '30,6,2' : '150,30,6'},${0.3 + Math.random() * 0.4})`;
    for (const at of [x - 128, x, x + 128]) {
      ctx.beginPath();
      ctx.ellipse(at, y, r, r * 0.7, i, 0, TAU);
      ctx.fill();
    }
  }
  const emissiveMap = new THREE.CanvasTexture(c);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(PROJECTILES.siegeball.w * 0.4, 30, 22),
    new THREE.MeshStandardMaterial({ color: 0x3a2a28, roughness: 0.55, metalness: 0.4, emissive: 0xffffff, emissiveMap, emissiveIntensity: 1.7 }),
  );
  ball.castShadow = true;
  g.add(ball);
  g.userData.spin = ball;
  return g;
}

export function poseSiegeBall(m, pr, t) {
  m.userData.spin.rotation.z = -Math.sign(pr.vx || 1) * t * 0.35;
}

// ---- Splashdown -------------------------------------------------------------------------------------

/** A breaker from the side, back to front: how it lies over the floor, in halves of its box. */
const BREAKER = [[-1.5, 0], [-1.0, 0.22], [-0.5, 0.8], [0.02, 1.5], [0.5, 1.8], [0.96, 1.66], [1.1, 1.34], [0.84, 1.24], [0.52, 1.02], [0.44, 0.58], [0.66, 0.18], [1.2, 0]];

/** The wave that runs out either way from where he lands: moving toward +x. */
export function juiceWave(THREE) {
  const { w, h } = PROJECTILES.wave;
  const g = new THREE.Group();
  const line = new THREE.CatmullRomCurve3(BREAKER.map(([x, y]) => new THREE.Vector3((x * w) / 2, (y * h) / 2, 0)), false, 'centripetal').getPoints(34);
  const across = 14;
  const at = [];
  const index = [];
  for (let j = 0; j <= across; j++) {
    const k = (j / across) * 2 - 1;
    const s = Math.sqrt(Math.max(0, 1 - k * k * 0.96)); // lower and further behind at the ends
    for (const p of line) at.push(p.x * (0.5 + 0.5 * s) - (1 - s) * w * 0.4, p.y * s, k * w * 0.95);
    for (let i = 0; j < across && i < line.length - 1; i++) {
      const a = j * line.length + i;
      const b = a + line.length;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const juice = new THREE.MeshStandardMaterial({ roughness: 0.08, transparent: true, opacity: 0.93, side: THREE.DoubleSide, emissiveIntensity: 0.32 });
  const wave = new THREE.Mesh(geo, juice);
  wave.castShadow = true;
  wave.position.y = -h / 2;
  g.add(wave);
  const foam = new THREE.MeshStandardMaterial({ roughness: 0.4, emissiveIntensity: 0.35 });
  const beads = Array.from({ length: 9 }, (_, i) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(3.4 + (i % 3) * 1.3, 10, 8), foam);
    g.add(m);
    return m;
  });
  Object.assign(g.userData, { wave, juice, foam, beads });
  return g;
}

/** `alt`: whether it is the second slot's berry juice. */
export function poseWave(m, pr, t, alt) {
  const { wave, juice, foam, beads } = m.userData;
  const c = alt ? ALT_GAUGE : COLORS;
  const { w, h, lifetime: life } = PROJECTILES.wave;
  juice.color.setHex(c.juice);
  juice.emissive.setHex(c.juice);
  foam.color.setHex(c.shine);
  foam.emissive.setHex(c.shine);
  const dir = pr.vx < 0 ? -1 : 1;
  const age = pr.age + (t % 1);
  const up = Math.min(1, 0.45 + age / 6) * clamp((life - age) / 9, 0.05, 1); // rears up, and runs out
  m.rotation.y = dir > 0 ? 0 : PI;
  wave.scale.set(1.15 + 0.1 * Math.sin(t * 0.9), 1.3 * up * (1 + 0.06 * Math.sin(t * 1.3)), 1);
  for (const [i, b] of beads.entries()) {
    // Thrown up off the crest, over and over.
    const k = (age * 0.11 + i / beads.length) % 1;
    b.position.set((0.4 - k * 1.5) * w * 0.5, h * up * (0.75 + 1.5 * k * (1 - k)) - h / 2, ((i * 0.37) % 1 - 0.5) * w * 1.3);
    b.scale.setScalar(up * (1 - k * 0.8));
  }
}

// ---- Thought Experiment -----------------------------------------------------------------------------

/** How wide his box is, his model's units, when he has only just got it out and when it can grow no more. */
export const BOX = { small: 0.34, big: 0.66 };

/** The box: sealed, riveted, a round window in the front, and something in there looking out of it. */
export class SealedBox {
  constructor(THREE, parent) {
    const { made, add } = kit(THREE, 1);
    const root = (this.root = new THREE.Group());
    parent.add(root);
    const steel = made(0x39456b, 'polished');
    const brass = made(0xe2ab3a, 'gold');
    // Everything in halves of its width.
    const body = new THREE.Group();
    root.add(body);
    add(body, new THREE.BoxGeometry(2, 1.44, 2), steel, [0, -0.28, 0]);
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      add(body, new THREE.BoxGeometry(0.24, 1.5, 0.24), brass, [x * 0.94, -0.28, z * 0.94]);
      add(body, new THREE.SphereGeometry(0.17, 10, 8), brass, [x * 0.98, -1, z * 0.98]);
    }
    for (const z of [-1, 1]) add(body, new THREE.BoxGeometry(2.04, 0.2, 0.2), brass, [0, -0.96, z * 0.94]);
    const ring = add(body, new THREE.TorusGeometry(0.52, 0.11, 10, 28), brass, [0, -0.26, 1.02]);
    this.window = new THREE.MeshBasicMaterial({ color: 0x05060c, toneMapped: false });
    add(body, new THREE.CircleGeometry(0.5, 26), this.window, [0, -0.26, 1.015], false);
    fuse(THREE, body, [ring]);
    // The eyes: two almonds of light with a slit down each.
    this.eyes = [-1, 1].map((side) => {
      const eye = new THREE.Group();
      eye.position.set(side * 0.2, -0.24, 1.03);
      eye.rotation.z = side * 0.3;
      body.add(eye);
      const shape = new THREE.Shape();
      shape.moveTo(-0.16, 0);
      shape.quadraticCurveTo(0, 0.19, 0.16, 0);
      shape.quadraticCurveTo(0, -0.15, -0.16, 0);
      this.iris ??= new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      add(eye, new THREE.ShapeGeometry(shape), this.iris, [0, 0, 0], false);
      add(eye, new THREE.PlaneGeometry(0.045, 0.2), this.window, [0, 0.01, 0.004], false);
      return eye;
    });
    // Light through the gap under the lid.
    this.light = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.gap = add(root, new THREE.BoxGeometry(1.9, 0.5, 1.9), this.light, [0, 0.42, 0], false);
    this.lid = new THREE.Group();
    this.lid.position.set(-1, 0.52, 0); // its hinge
    root.add(this.lid);
    add(this.lid, new THREE.BoxGeometry(2.12, 0.34, 2.12), steel, [1, 0.17, 0]);
    for (const z of [-1, 1]) add(this.lid, new THREE.BoxGeometry(2.18, 0.16, 0.2), brass, [1, 0.17, z * 1.02]);
    add(this.lid, new THREE.TorusGeometry(0.3, 0.08, 8, 18, PI), brass, [1, 0.34, 0]);
    fuse(THREE, this.lid);
    this.tick = 0;
  }

  /**
   * `width` across, in the parent's units; `grown` 0 to 1 of the way to going off by itself, `beat` 1 to 0
   * since the last tick, `open` 0 to 1, `t` in steps.
   */
  pose({ width, grown, beat, open, t }) {
    const { root, lid, eyes } = this;
    const strain = grown * grown * (1 - open);
    root.scale.set(width / 2 * (1 + 0.09 * beat), (width / 2) * (1 + 0.05 * beat + 0.03 * Math.sin(t * 0.9) * grown), (width / 2) * (1 + 0.09 * beat));
    root.rotation.z = Math.sin(t * 3.1) * 0.06 * strain;
    // The lid is knocked from inside with every tick, and never quite shuts again.
    lid.rotation.z = 0.05 * grown + (0.12 + 0.3 * grown) * beat * (1 - open) + 1.9 * open;
    const hot = 0.5 + 1.9 * grown + 1.6 * beat + 4 * open;
    const red = clamp(grown * 1.25 - 0.25, 0, 1); // violet to white-hot orange
    this.light.color.setRGB(hot * lerp(0.62, 1.5, red), hot * lerp(0.5, 0.62, red), hot * lerp(1.5, 0.22, red));
    this.iris.color.setRGB(1.7 + red, 1.5 - 0.7 * red, 0.5 * (1 - red));
    this.window.color.setRGB(0.02 + 0.05 * red, 0.02, 0.06 * (1 - red));
    const blink = (t % 74) > 70 || open ? 0.08 : 1;
    for (const e of eyes) e.scale.set(1 + 0.25 * grown, (0.75 + 0.6 * grown + 0.3 * beat) * blink, 1);
  }
}
