// Napoleon's things in the 3D view (render3d.js, ?render=3d) as plain solids: his hat, on his head
// (napoleonprops.js) or loose on the stage, the field cannon, the stick horse, the barrel and the
// cannonball. And a body of the same, for when his sculpted model fails to load. Cosmetic.
import { GADGETS } from './config.js';
import { dressPlain } from './materials3d.js';
import { buildSpacetime, poseSpacetime } from './professor3d.js';
import { poseSiege, siegeGun } from './superprops3d.js';

const PI = Math.PI;

/** Small builders that share a material set; sizes in world units, z toward the camera. */
function kit(THREE) {
  const mats = {};
  const mat = (color, roughness = 0.4, metalness = 0.06) => (mats[`${color}:${metalness}`] ??= new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  const add = (group, geo, material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    group.add(m);
    return m;
  };
  const rod = (group, r, len, material, x, y, z = 0) => {
    const m = add(group, new THREE.CylinderGeometry(r, r, len, 12), material, x, y, z);
    m.rotation.z = PI / 2; // along x
    return m;
  };
  return { mat, add, rod };
}

const C = { felt: 0x23222e, gold: 0xd8b04a, steel: 0xdfe6f2, brass: 0xc8923a, wood: 0x8a5a34, iron: 0x3a3f4c, cream: 0xf6f1e6, skin: 0xf0c39c, hair: 0x3b2a22, red: 0xc93a46, blue: 0x31508f };

/** How big the hat is in the world (wu a body unit), on his model's head or off it. */
export const HAT = 0.7;

/** One turned-up side of the hat, `front` 1 or −1: where it is at `u` (−1 to 1, tip to tip) and `v` (0 brim, 1 top). */
function flap(u, v, front) {
  const a = Math.abs(u);
  const low = -1.5 - 3.5 * a * a;
  const high = 22 - 9 * a - 12 * a ** 5;
  const depth = 16 * (1 - a ** 2.6) * (1 - 0.5 * v * v);
  return [31 * u, low + (high - low) * v, front * (depth + 0.6)];
}

/** The hat, its brim's middle at the origin: 62 body units from tip to tip, as in empire.js. */
export function bicorne(THREE, s) {
  const g = new THREE.Group();
  const { mat, add } = kit(THREE);
  const felt = dressPlain(THREE, mat(C.felt), 'wool', { unit: 0.018 });
  const gold = dressPlain(THREE, mat(C.gold), 'gold');
  const across = 28;
  const up = 6;
  for (const front of [1, -1]) {
    // Two skins a little apart, so the edge has some thickness under its braid.
    for (const skin of [0, 1]) {
      const pos = [];
      const index = [];
      for (let i = 0; i <= across; i++) for (let k = 0; k <= up; k++) {
        const [x, y, z] = flap((i / across) * 2 - 1, k / up, front);
        pos.push(x, y, z - front * skin * 1.6);
      }
      for (let i = 0; i < across; i++) for (let k = 0; k < up; k++) {
        const a = i * (up + 1) + k;
        const b = a + up + 1;
        if ((front > 0) === (skin === 0)) index.push(a, b, a + 1, b, b + 1, a + 1);
        else index.push(a, a + 1, b, b, a + 1, b + 1);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(index);
      geo.computeVertexNormals();
      add(g, geo, felt);
    }
    const edge = Array.from({ length: 25 }, (_, i) => {
      const [x, y, z] = flap((i / 24) * 2 - 1, 1, front);
      return new THREE.Vector3(x, y, z - front * 0.8);
    });
    add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 48, 1.35, 8), gold);
  }
  // The crown between them, down over the top of his head.
  const crown = add(g, new THREE.SphereGeometry(1, 22, 14, 0, PI * 2, 0, PI * 0.55), felt, 0, 0, 0);
  crown.scale.set(15, 15.5, 14.4);
  // The cockade, and the gold loop that holds it on.
  const [x, y, z] = flap(0.2, 0.6, 1);
  const badge = new THREE.Group();
  badge.position.set(x, y, z + 0.6);
  badge.rotation.set(-0.24, 0.12, 0);
  g.add(badge);
  const loop = add(badge, new THREE.BoxGeometry(2, 9, 0.8), gold, 0, -5, 0);
  loop.rotation.z = 0.08;
  for (const [r, c, d] of [[5, C.red, 0.3], [3.4, 0xffffff, 0.8], [1.8, C.blue, 1.3]]) {
    const m = add(badge, new THREE.CylinderGeometry(r, r, 1.2, 20), mat(c), 0, 0, d);
    m.rotation.x = PI / 2;
  }
  g.scale.setScalar(s);
  return g;
}

/**
 * His torso, head and hat in the rig's groups, and his props hanging where they are used.
 * Returns the limb materials buildFighterRig wants; `extras.emperor` is what poseEmperor drives.
 */
export function buildEmperor(THREE, s, alt, torsoGroup, headGroup, bodyPivot, flashMats, extras) {
  const { mat, add } = kit(THREE);
  const coat = mat(alt ? 0x8d2f3c : C.blue);
  const skin = new THREE.MeshStandardMaterial({ color: C.skin, roughness: 0.45 });
  const hands = mat(C.skin, 0.45); // apart from his face, which reddens
  const cream = mat(C.cream);
  const gold = mat(C.gold, 0.35, 0.35);
  const dark = mat(0x231f36);
  flashMats.push(coat, cream);

  add(torsoGroup, new THREE.CapsuleGeometry(15 * s, 10 * s, 10, 20), coat, 0, 32 * s, 0);
  const vest = add(torsoGroup, new THREE.SphereGeometry(13 * s, 20, 20), cream, 5.5 * s, 31 * s, 0);
  vest.scale.set(0.85, 1.15, 0.8);
  for (let i = 0; i < 3; i++) add(torsoGroup, new THREE.SphereGeometry(1.5 * s, 8, 8), gold, 16.4 * s, (38 - i * 6) * s, 3 * s);
  for (const z of [-1, 1]) {
    const e = add(torsoGroup, new THREE.SphereGeometry(6 * s, 14, 14), gold, 0, 44 * s, z * 13 * s);
    e.scale.set(1.1, 0.5, 1);
  }

  torsoGroup.rotation.y = -0.4; // turned toward the camera: from the side he is all hat
  headGroup.rotation.y = -0.6;
  headGroup.position.set(2 * s, 61 * s, 0);
  add(headGroup, new THREE.SphereGeometry(17 * s, 24, 24), skin);
  const hair = add(headGroup, new THREE.SphereGeometry(17.6 * s, 24, 24, 0, PI * 2, 0, PI * 0.45), mat(C.hair, 0.8), -1.5 * s, 0.5 * s, 0);
  hair.rotation.z = 0.35;
  add(headGroup, new THREE.SphereGeometry(4 * s, 12, 12), skin, 17 * s, -3 * s, 0);
  for (const z of [-1, 1]) {
    add(headGroup, new THREE.SphereGeometry(3.6 * s, 14, 14), mat(0xffffff), 13.6 * s, 2.5 * s, z * 6.4 * s);
    add(headGroup, new THREE.SphereGeometry(1.9 * s, 10, 10), dark, 16.4 * s, 2.5 * s, z * 6.8 * s);
    const brow = add(headGroup, new THREE.BoxGeometry(2 * s, 1.8 * s, 7 * s), mat(C.hair, 0.8), 15 * s, 7.4 * s, z * 6.4 * s);
    brow.rotation.x = z * -0.4;
  }
  const mouth = add(headGroup, new THREE.BoxGeometry(1.5 * s, 1.5 * s, 7 * s), dark, 14.6 * s, -9 * s, 0);
  mouth.rotation.z = -0.4;
  const hat = bicorne(THREE, s);
  hat.position.set(0, 11 * s, 0);
  hat.rotation.y = 0.75; // his head turns, the hat's front stays square to the camera
  headGroup.add(hat);

  const mounts = { horse: stickHorse(THREE, s), ball: ironBall(THREE, 17 * s), barrel: barrel(THREE, s) };
  mounts.ball.position.y = 2 * s;
  for (const m of Object.values(mounts)) bodyPivot.add(m);
  extras.emperor = { hat, skin, mounts, held: {}, calm: new THREE.Color(C.skin), cross: new THREE.Color(0xd8483e) };
  return { armMat: coat, forearmMat: coat, handMat: hands, pantMat: cream, bootMat: dark };
}

/** What the front hand holds: hung from the arm's pivot, `reach` down it, pointing on along it. */
export function armEmperor(THREE, s, extras, pivot, reach) {
  const { mat, add } = kit(THREE);
  const held = extras.emperor.held;
  for (const name of ['sabre', 'glove', 'standard']) {
    held[name] = new THREE.Group();
    held[name].position.y = -reach;
    pivot.add(held[name]);
  }
  const blade = add(held.sabre, new THREE.BoxGeometry(5 * s, 52 * s, 1.6 * s), mat(C.steel, 0.25, 0.6), 0, -30 * s, 0);
  blade.rotation.z = 0.05;
  const guard = add(held.sabre, new THREE.TorusGeometry(6 * s, 1.5 * s, 8, 16), mat(C.gold, 0.35, 0.35), 0, 0, 0);
  guard.rotation.y = PI / 2;
  const glove = add(held.glove, new THREE.SphereGeometry(6 * s, 12, 12), mat(C.cream), 0, -8 * s, 0);
  glove.scale.set(0.7, 1.6, 1);
  add(held.standard, new THREE.CylinderGeometry(1.7 * s, 1.7 * s, 78 * s, 10), mat(C.wood), 0, -26 * s, 0);
  add(held.standard, new THREE.SphereGeometry(4 * s, 12, 12), mat(C.gold, 0.35, 0.35), 0, -66 * s, 0);
  add(held.standard, new THREE.BoxGeometry(30 * s, 24 * s, 1.2 * s), mat(C.blue), 16 * s, -50 * s, 0);
}

/** Each frame: the hat on or off, the temper in his face, and what he is using. */
export function poseEmperor(e, f) {
  const move = f.move;
  e.hat.visible = !(f.hatOff > 0);
  e.skin.color.copy(f.hatOff > 0 ? e.cross : e.calm);
  for (const [name, g] of Object.entries(e.held)) g.visible = move?.prop === name;
  e.mounts.horse.visible = move?.prop === 'horse';
  e.mounts.ball.visible = move?.prop === 'ball' && f.stateFrame >= 8;
  e.mounts.barrel.visible = !!move?.aim && f.stateFrame < move.aim.frame;
}

/** The stick horse, along +x, in body units times `s`. */
export function stickHorse(THREE, s) {
  const g = new THREE.Group();
  const { mat, add, rod } = kit(THREE);
  rod(g, 2.2 * s, 62 * s, mat(C.wood), 4 * s, 0);
  const white = mat(0xece7de);
  const neck = add(g, new THREE.CapsuleGeometry(7 * s, 14 * s, 8, 14), white, 35 * s, 12 * s, 0);
  neck.rotation.z = -0.25;
  const head = add(g, new THREE.CapsuleGeometry(6 * s, 12 * s, 8, 14), white, 44 * s, 19 * s, 0);
  head.rotation.z = 0.95;
  const mane = add(g, new THREE.BoxGeometry(5 * s, 24 * s, 4 * s), mat(0x8f8784, 0.9), 29 * s, 15 * s, 0);
  mane.rotation.z = -0.25;
  for (const z of [-1, 1]) {
    add(g, new THREE.ConeGeometry(2.4 * s, 7 * s, 8), white, 38 * s, 29 * s, z * 3.5 * s);
    add(g, new THREE.SphereGeometry(1.6 * s, 8, 8), mat(0x231f36), 43 * s, 22 * s, z * 5.6 * s);
  }
  const strap = add(g, new THREE.TorusGeometry(6.8 * s, 1 * s, 8, 18), mat(C.red), 47 * s, 16 * s, 0);
  strap.rotation.set(PI / 2, 0.6, 0);
  g.position.y = 17 * s;
  g.rotation.z = 0.2;
  return g;
}

export function ironBall(THREE, r) {
  const g = new THREE.Group();
  const { mat, add } = kit(THREE);
  add(g, new THREE.SphereGeometry(r, 22, 22), mat(C.iron, 0.35, 0.5));
  return g;
}

/** The big gun he climbs down: standing on end round his legs. */
export function barrel(THREE, s) {
  const g = new THREE.Group();
  const { mat, add } = kit(THREE);
  const brass = mat(C.brass, 0.35, 0.45);
  add(g, new THREE.CylinderGeometry(19 * s, 23 * s, 36 * s, 24, 1, true), brass, 0, 18 * s, 0);
  const lip = add(g, new THREE.TorusGeometry(20 * s, 3.5 * s, 10, 24), brass, 0, 36 * s, 0);
  lip.rotation.x = PI / 2;
  return g;
}

/** A loose hat, the field cannon or the siege gun (superprops3d.js) pointing along +x, or one of the Professor's (professor3d.js); its centre at the origin. */
export function buildGadget(THREE, kind) {
  if (kind === 'siege') return siegeGun(THREE);
  const g = new THREE.Group();
  if (GADGETS[kind].life) return buildSpacetime(THREE, g, { kind, ...GADGETS[kind] });
  if (kind === 'hat') {
    const hat = bicorne(THREE, HAT);
    hat.position.y = -GADGETS.hat.h / 2 + 4;
    hat.rotation.y = 0.35;
    g.add(hat);
    return g;
  }
  const { mat, add } = kit(THREE);
  const brass = mat(C.brass, 0.35, 0.45);
  const wood = mat(C.wood, 0.7);
  const y0 = -GADGETS.cannon.muzzleY;
  const tube = add(g, new THREE.CylinderGeometry(6, 8, 42, 18), brass, 4, y0, 0);
  tube.rotation.z = -PI / 2;
  const lip = add(g, new THREE.CylinderGeometry(8, 8, 6, 18), brass, 25, y0, 0);
  lip.rotation.z = -PI / 2;
  add(g, new THREE.SphereGeometry(8, 14, 14), brass, -17, y0, 0);
  const trail = add(g, new THREE.BoxGeometry(34, 5, 6), wood, -12, -7, 0);
  trail.rotation.z = 0.46;
  for (const z of [-13, 13]) {
    add(g, new THREE.TorusGeometry(10, 2, 8, 22), wood, 0, -6, z);
    for (let i = 0; i < 3; i++) add(g, new THREE.BoxGeometry(20, 1.8, 1.8), wood, 0, -6, z).rotation.z = (i * PI) / 3;
  }
  // The fuse: a cord out of the touch hole, and a white-hot star spitting at the end of it.
  const cord = new THREE.CatmullRomCurve3([[-17, y0 + 6], [-17.5, y0 + 10], [-20, y0 + 14]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  add(g, new THREE.TubeGeometry(cord, 8, 0.8, 6), mat(0xd9c9a0, 0.9), 0, 0, 0);
  const spark = new THREE.Group();
  const star = (points, long, wide, color, z) => {
    const s = new THREE.Shape();
    for (let i = 0; i < points * 2; i++) {
      const [a, r] = [(i * PI) / points, i % 2 ? wide : long * (i % 4 ? 0.7 : 1)];
      s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    m.position.z = z;
    spark.add(m);
  };
  star(8, 8, 2.6, 0xff8a1e, 0);
  star(6, 5, 2, 0xfff3c4, 0.4);
  spark.position.set(-20, y0 + 14, 0);
  g.add(spark);
  g.userData.spark = spark;
  return g;
}

/** Turn a gadget's mesh the way it faces, and burn its fuse. */
export function poseGadget(m, g, t) {
  if (GADGETS[g.kind].life) return poseSpacetime(m, g, GADGETS[g.kind].life, t);
  if (g.kind === 'siege') return poseSiege(m, g, t);
  if (g.kind === 'hat') {
    m.rotation.z = g.groundId ? 0 : Math.sin(g.age * 0.13) * 0.35;
    return;
  }
  m.rotation.y = g.facing > 0 ? 0 : PI;
  m.userData.spark.visible = !g.fired;
  // It jumps about from step to step, and spits harder as it runs out.
  const n = Math.floor(t);
  m.userData.spark.children.forEach((s, i) => (s.rotation.z = (n + i) * 2.4));
  m.userData.spark.scale.setScalar(0.85 + 0.35 * Math.abs(Math.sin(n * 1.7)) + 0.8 * Math.max(0, 1 - g.fuse / 45));
}
