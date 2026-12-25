// The Professor's work in the 3D view (render3d.js, ?render=3d): the gravity well, Critical Mass and its
// flash, the sour note, the two ends of his wormhole and the bubble of slow time. And a plain body
// for him, for when his sculpted model fails to load. World units, z toward the camera. Cosmetic.
import { PROJECTILES } from './config.js';

const PI = Math.PI;
const TAU = PI * 2;
const VIOLET = 0xb9a2ff;
const DARK = 0x14102a;

const plain = (THREE, color, opacity = 1) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });

const put = (THREE, group, geo, mat, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  group.add(m);
  return m;
};

/** A flat spiral arm from radius `r0` in to `r1`, `w` wide at the outside, `turns` round. */
function arm(THREE, r0, r1, w, turns, at) {
  const pos = [];
  const index = [];
  const n = 28;
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    const a = at + k * turns * TAU;
    const r = r0 + (r1 - r0) * k;
    const half = (w * (1 - k) * Math.sin(Math.min(1, k * 4) * (PI / 2))) / 2;
    pos.push(Math.cos(a) * (r + half), Math.sin(a) * (r + half), 0, Math.cos(a) * (r - half), Math.sin(a) * (r - half), 0);
    if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  return geo;
}

// ---- What he throws -------------------------------------------------------------------------------

/** The mesh for one of his shots, or null if `kind` isn't his. */
export function buildShot(THREE, kind) {
  const def = PROJECTILES[kind];
  const build = { well, mass: well, flash, note }[def?.look];
  if (!build) return null;
  const g = new THREE.Group();
  g.userData = { look: def.look, born: null, ...build(THREE, g, def) };
  return g;
}

function well(THREE, g, def) {
  const r = def.radius;
  const big = def.look === 'mass';
  const ball = put(THREE, g, new THREE.SphereGeometry(r, 24, 18), new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.12, metalness: 0.4 }));
  const rim = put(THREE, g, new THREE.RingGeometry(r * 1.02, r * 1.22, 40), plain(THREE, big ? 0xffffff : 0xe2d8ff, 0.95), 0, 0, 1);
  // Everything round it on its way in.
  const swirl = new THREE.Group();
  g.add(swirl);
  const reach = r * (big ? 4.6 : 3.8);
  for (let i = 0; i < 4; i++) put(THREE, swirl, arm(THREE, reach, r * 1.1, r * 0.55, 0.6, (i * TAU) / 4), plain(THREE, i % 2 ? VIOLET : 0xf2ecff, big ? 0.75 : 0.55), 0, 0, -2);
  const pull = put(THREE, g, new THREE.RingGeometry(0.985, 1, 64), plain(THREE, VIOLET, 0.5), 0, 0, -3);
  return { ball, rim, swirl, pull, radius: def.pull.radius, collapse: def.collapse?.at };
}

function flash(THREE, g, def) {
  const ball = put(THREE, g, new THREE.SphereGeometry(def.radius, 32, 24), plain(THREE, 0xffffff, 0.92));
  const ring = put(THREE, g, new THREE.RingGeometry(def.radius * 1.05, def.radius * 1.12, 64), plain(THREE, 0xffffff, 0.8), 0, 0, 2);
  for (const m of [ball, ring]) m.material.depthTest = false; // over the floor too: a clean circle
  return { ball, ring };
}

function note(THREE, g, def) {
  const waves = [0, 1, 2].map((i) => {
    const r = def.h * (0.5 - i * 0.09);
    return put(THREE, g, new THREE.TorusGeometry(r, 2.6 - i * 0.5, 8, 24, PI * 0.72), plain(THREE, [0xffffff, 0xffd27a, 0xf0a13c][i], 0.95 - i * 0.2), -r * 0.62 - i * 7, 0, 0);
  });
  for (const w of waves) w.rotation.z = -PI * 0.36;
  // And the note itself, a little bent.
  const ink = new THREE.MeshStandardMaterial({ color: 0x231d33, roughness: 0.4 });
  const quaver = new THREE.Group();
  g.add(quaver);
  for (const [x, y] of [[-7, -9], [8, -6]]) {
    const head = put(THREE, quaver, new THREE.SphereGeometry(5, 14, 12), ink, x, y, 6);
    head.scale.set(1.25, 0.85, 0.7);
    put(THREE, quaver, new THREE.BoxGeometry(1.8, 21, 1.8), ink, x + 5, y + 10.5, 6);
  }
  put(THREE, quaver, new THREE.BoxGeometry(17, 4.5, 2), ink, 5.5, 13.5, 6).rotation.z = 0.2;
  return { waves, quaver };
}

export function poseShot(m, pr, t) {
  const u = m.userData;
  const age = pr.age;
  if (u.look === 'flash') {
    const k = Math.min(1, (age + 1) / 3);
    m.scale.setScalar(0.45 + 0.55 * k);
    u.ball.material.opacity = 0.95 - 0.1 * age;
    return;
  }
  if (u.look === 'note') {
    const dir = pr.vx < 0 ? -1 : 1;
    for (const [i, w] of u.waves.entries()) w.scale.y = 1 + 0.09 * Math.sin(t * 1.3 + i * 1.7); // it isn't in tune
    for (const w of u.waves) w.parent.scale.x = dir;
    u.quaver.scale.x = dir;
    u.quaver.rotation.z = Math.sin(t * 0.9) * 0.22;
    return;
  }
  u.swirl.rotation.z = -t * 0.17; // the arms trail as they are drawn in
  const near = u.collapse ? Math.max(0, 1 - (u.collapse - age) / 12) : 0; // about to go
  const beat = 1 + 0.05 * Math.sin(t * 0.5) + near * 0.12 * Math.sin(t * 2.4);
  u.ball.scale.setScalar(beat * (1 - near * 0.45));
  u.rim.scale.setScalar(beat * (1 - near * 0.4));
  u.swirl.scale.setScalar(Math.min(1, age / 8) * (1 - near * 0.7) + 0.01);
  // A ring that closes in from as far as it reaches.
  const k = ((age * 1.0) % 22) / 22;
  u.pull.scale.setScalar(u.radius * (1 - k) + 14);
  u.pull.material.opacity = age < 8 ? 0 : 0.6 * k;
}

// ---- What he leaves on the stage --------------------------------------------------------------------

export function buildSpacetime(THREE, g, def) {
  if (def.kind === 'bubble') {
    const r = def.w / 2;
    const tint = put(THREE, g, new THREE.SphereGeometry(r, 40, 28), new THREE.MeshBasicMaterial({ color: 0x7fc4ff, transparent: true, opacity: 0.13, depthWrite: false, toneMapped: false }));
    put(THREE, g, new THREE.RingGeometry(r - 3, r, 72), plain(THREE, 0xe6f5ff, 0.85), 0, 0, 1);
    // A clock face, going far too slowly.
    const face = plain(THREE, 0xe6f5ff, 0.5);
    for (let i = 0; i < 12; i++) {
      const a = (i * TAU) / 12;
      const l = i % 3 ? 8 : 15;
      put(THREE, g, new THREE.PlaneGeometry(l, i % 3 ? 2 : 3.4), face, Math.cos(a) * (r - 9 - l / 2), Math.sin(a) * (r - 9 - l / 2), -30).rotation.z = a;
    }
    const hands = [[r * 0.72, 3], [r * 0.46, 4.4]].map(([l, w]) => {
      const p = new THREE.Group();
      p.position.z = -30;
      put(THREE, p, new THREE.PlaneGeometry(l, w), face, l / 2);
      g.add(p);
      return p;
    });
    g.userData = { kind: 'bubble', tint, hands };
    return g;
  }
  const inner = new THREE.Group();
  g.add(inner);
  inner.scale.set(1, def.h / def.w, 1);
  const r = def.w / 2 + 6;
  put(THREE, inner, new THREE.CircleGeometry(r, 40), plain(THREE, DARK, 0.94), 0, 0, -14);
  put(THREE, inner, new THREE.RingGeometry(r - 1, r + 4, 48), plain(THREE, 0xe2d8ff, 0.95), 0, 0, -13);
  const swirl = new THREE.Group();
  inner.add(swirl);
  for (let i = 0; i < 3; i++) put(THREE, swirl, arm(THREE, r, 2, 7, 0.9, (i * TAU) / 3), plain(THREE, VIOLET, 0.8), 0, 0, -13);
  g.userData = { kind: 'hole', swirl };
  return g;
}

export function poseSpacetime(m, g, life, t) {
  const u = m.userData;
  // Open, stay, and close.
  const k = Math.min(1, (g.age + 1) / 7, Math.max(0.02, (life - g.age) / 9));
  m.scale.setScalar(1 - (1 - k) * (1 - k));
  if (u.kind === 'hole') u.swirl.rotation.z = t * 0.12;
  else {
    u.hands[0].rotation.z = PI / 2 - g.age * 0.02;
    u.hands[1].rotation.z = 2.4 - g.age * 0.004;
    u.tint.material.opacity = 0.12 + 0.03 * Math.sin(t * 0.06);
  }
}

// ---- A plain body -----------------------------------------------------------------------------------

/** His torso and head in the rig's groups; returns the limb materials buildFighterRig wants. */
export function buildSage(THREE, s, alt, torso, head, flashMats) {
  const mat = (color, roughness = 0.7) => new THREE.MeshStandardMaterial({ color, roughness });
  const [wool, shirt, tie, skin, hair, ink, pants, shoe] = [mat(alt ? 0x4f7a9c : 0x6f8444), mat(0xf6f1e6), mat(alt ? 0xb8443a : 0xd9a441), mat(0xf0c39c, 0.5), mat(0xf4f3f0, 0.95), mat(0x2a2433), mat(0x6a5a4c), mat(0x4a3022, 0.4)];
  flashMats.push(wool, shirt);
  const add = (group, geo, m, x, y, z) => {
    const o = put(THREE, group, geo, m, x * s, y * s, z * s);
    o.castShadow = true;
    return o;
  };
  const ball = (r) => new THREE.SphereGeometry(r * s, 18, 14);
  add(torso, new THREE.CapsuleGeometry(14 * s, 14 * s, 10, 20), wool, 0, 33, 0);
  add(torso, ball(11), shirt, 5, 36, 0).scale.set(0.95, 1.1, 0.6);
  add(torso, new THREE.BoxGeometry(2 * s, 16 * s, 4 * s), tie, 15.6, 36, 0);
  torso.rotation.y = -0.5;
  head.rotation.y = -0.7;
  head.position.set(2 * s, 62 * s, 0);
  add(head, ball(15), skin, 0, 0, 0);
  add(head, ball(4.4), skin, 15, -2, 0);
  for (const [x, y, z, r] of [[-6, 13, 0, 11], [-3, 9, 12, 9], [-3, 9, -12, 9], [-10, 2, 9, 8], [-10, 2, -9, 8], [2, 16, 6, 7], [2, 16, -6, 7]]) add(head, ball(r), hair, x, y, z);
  for (const z of [-1, 1]) {
    add(head, ball(2), ink, 13.6, 3, z * 5.5);
    add(head, ball(3), hair, 13, 7.5, z * 6).scale.set(0.8, 0.6, 1.4);
    add(head, ball(4), hair, 14, -7, z * 4).scale.set(0.8, 0.8, 1.4);
  }
  return { armMat: wool, forearmMat: wool, handMat: skin, pantMat: pants, bootMat: shoe };
}
