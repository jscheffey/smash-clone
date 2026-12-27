// What stands behind the gate and is left there when the jet goes: the long concourse with people waiting
// in it, the control tower, two other airlines' jets, the trucks between them, the floodlight masts and the
// little coloured lights on the ground. All of it is seen out of focus, behind the fight. Cosmetic only.
import { boxBatch, mergeStatic, mesh, softBox } from '../demolition/geo.js';
import { seeded } from '../demolition/textures.js';
import { GATE } from './gate.js';
import { LIVERIES, buildJet } from './jet.js';

const PI = Math.PI;
const GROUND = -GATE.apron.top;
const FAR = -1250; // where the concourse is
const FLOOR = GROUND + 92; // its hall's floor and ceiling
const CEILING = GROUND + 244;

/**
 * The hall behind the glass, as shader code: no rooms are built, the line of sight is followed into them
 * instead. p: where it goes through the glass, v: which way it goes on.
 */
const HALL = `
  float tHash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  vec3 tLamps(vec2 q) {
    float strip = smoothstep(0.3, 0.42, abs(fract(q.y / 46.0) - 0.5)) * step(0.08, fract(q.x / 118.0));
    return vec3(0.34, 0.23, 0.14) + vec3(3.2, 2.5, 1.7) * strip;
  }
  vec3 tShops(vec3 q) {
    float n = floor(q.x / 168.0), h = tHash(n);
    vec2 f = vec2(fract(q.x / 168.0), (q.y - FLOOR) / (CEILING - FLOOR));
    vec3 shop = h > 0.74 ? vec3(0.32, 0.6, 1.0) : h > 0.5 ? vec3(1.0, 0.42, 0.26) : mix(vec3(1.0, 0.66, 0.34), vec3(1.0, 0.86, 0.62), h * 2.0);
    float open = smoothstep(0.02, 0.05, f.x) * smoothstep(0.98, 0.95, f.x) * step(f.y, 0.6);
    vec3 c = mix(vec3(0.2, 0.15, 0.12), shop * (0.5 + 0.7 * tHash(floor(f.x * 9.0) + floor(f.y * 7.0) * 3.0 + n)), open);
    return c + shop * 2.2 * step(0.66, f.y) * step(f.y, 0.8) * step(0.14, f.x) * step(f.x, 0.86) * (0.6 + 0.4 * step(0.3, fract(f.x * 7.0)));
  }
  vec3 tHall(vec3 p, vec3 v) {
    const float DEEP = 190.0;
    float back = -DEEP / v.z;
    float to = v.y < 0.0 ? (FLOOR - p.y) / v.y : (CEILING - p.y) / max(v.y, 1e-4);
    vec3 q = p + v * min(back, to);
    vec3 c;
    if (back < to) c = tShops(q);
    else if (v.y > 0.0) c = tLamps(q.xz);
    else {
      // The floor shines with what is over it.
      vec3 r = vec3(v.x, -v.y, v.z);
      float on = min((-DEEP - q.z) / r.z, (CEILING - q.y) / r.y);
      vec3 w = q + r * on;
      c = vec3(0.2, 0.15, 0.12) + 0.42 * (w.z <= 1.0 - DEEP ? tShops(w) : tLamps(w.xz));
    }
    // Rows of seats, and people sitting, standing and walking about, nearer and further in.
    for (int i = 2; i >= 0; i--) {
      float z = 26.0 + float(i) * 58.0, wide = 34.0 + float(i) * 9.0;
      vec3 s = p - v * z / v.z;
      if (s.y < FLOOR || s.y > CEILING) continue;
      float x = s.x + float(i) * 311.0, n = floor(x / wide), h = tHash(n + float(i) * 57.0);
      float y = s.y - FLOOR;
      float tall = h < 0.34 ? 0.0 : h < 0.62 ? 40.0 : 54.0 + 10.0 * tHash(n + 5.0);
      float at = (fract(x / wide) - 0.5 + (tHash(n + 9.0) - 0.5) * 0.3) * wide;
      float head = 1.0 - smoothstep(5.2, 7.0, length(vec2(at, y - tall + 6.0)));
      float body = 1.0 - smoothstep(7.5, 9.5, length(vec2(at, max(0.0, abs(y - tall * 0.42) - tall * 0.24))));
      float seats = step(y, 22.0) * step(0.22, tHash(floor(x / 210.0) + 3.0)) * step(0.12, fract(x / 26.0)) * (i == 0 ? 1.0 : 0.0);
      float in_ = tall > 0.0 ? max(head, body) : 0.0;
      vec3 coat = mix(vec3(0.05, 0.05, 0.08), vec3(0.22, 0.1, 0.07), tHash(n + 13.0));
      c = mix(c, coat, in_ * 0.92);
      c = mix(c, vec3(0.04, 0.045, 0.06), seats * 0.9);
    }
    float post = smoothstep(9.0, 7.0, abs(fract((p.x - v.x * 70.0 / v.z) / 300.0) - 0.5) * 300.0);
    return mix(c, vec3(0.5, 0.42, 0.34), post);
  }`;

/** The concourse's front: glass with the hall behind it, and the workshops at ground level under that. */
function front(THREE, power) {
  const material = new THREE.MeshStandardMaterial({ color: 0x10141c, roughness: 0.1, metalness: 0.2 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.power = power;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vIn, vSeen;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvIn = position;\nvSeen = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        #define FLOOR ${FLOOR.toFixed(1)}
        #define CEILING ${CEILING.toFixed(1)}
        varying vec3 vIn, vSeen;
        uniform float power;
        ${HALL}`)
      .replace('#include <emissivemap_fragment>', `
        vec3 look = normalize(vSeen);
        look.z = min(look.z, -0.05);
        if (vIn.y > FLOOR) totalEmissiveRadiance += tHall(vec3(vIn.xy, 0.0), look) * power;
        else {
          // Doors and windows of the workshops: most of them dark at this hour.
          vec2 cell = vec2(floor(vIn.x / 96.0), 0.0), f = vec2(fract(vIn.x / 96.0), (vIn.y - ${GROUND.toFixed(1)}) / ${(FLOOR - GROUND).toFixed(1)});
          float h = tHash(cell.x + 71.0);
          float door = step(0.14, f.x) * step(f.x, 0.86) * step(f.y, 0.7);
          vec3 wall = vec3(0.03, 0.035, 0.05);
          totalEmissiveRadiance += (h > 0.72 ? mix(wall, vec3(1.1, 0.68, 0.32) * (0.5 + 0.5 * f.y), door) : mix(wall, vec3(0.05, 0.055, 0.075), door)) * power;
          totalEmissiveRadiance += vec3(1.4, 1.0, 0.6) * power * step(0.46, f.x) * step(f.x, 0.54) * step(0.76, f.y) * step(f.y, 0.82);
        }`);
  };
  material.customProgramCacheKey = () => 'concourse';
  return material;
}

/**
 * Build it into `group`. Returns { power (how brightly the halls are lit: { value }), bulbs (what glows in
 * the masts and the tower), beacon, lamps: glows for the haze, as Post.breathe takes them, with x and y where they
 * stand at the gate }.
 */
export function terminal(THREE, mats, group) {
  const R = seeded(31);
  const std = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });
  const wall = std(0x4a5266, { roughness: 0.8 });
  const pale = std(0x97a0b4);
  const bronze = std(0x2e2a2c, { roughness: 0.4, metalness: 0.7 });
  const bulbs = std(0x2a2a2e, { emissive: 0xffe2b4, emissiveIntensity: 3 });
  const eaves = std(0x2a2018, { emissive: 0xffb469, emissiveIntensity: 1.6 });
  const power = { value: 1 };
  const still = { cast: false, receive: false };
  const put = (w, h, d, m, x, y, z, soft = 2) => {
    const o = mesh(THREE, softBox(THREE, w, h, d, soft), m, x, y, z, still);
    group.add(o);
    return o;
  };
  // The concourse: its front is one sheet, given where it is by its own corners.
  const sheet = new THREE.PlaneGeometry(4180, CEILING - GROUND);
  sheet.translate(-900, (GROUND + CEILING) / 2, FAR + 98);
  group.add(mesh(THREE, sheet, front(THREE, power), 0, 0, 0, still));
  put(4200, 250, 190, wall, -900, GROUND + 125, FAR);
  const frames = boxBatch(THREE, bronze);
  for (let x = -2980; x <= 1180; x += 65) frames.add(x, (FLOOR + CEILING) / 2, FAR + 101, x % 260 < 1 ? 11 : 5, CEILING - FLOOR, 9);
  for (const y of [FLOOR, FLOOR + 104]) frames.add(-900, y, FAR + 101, 4180, 7, 10);
  group.add(frames.build());
  for (let i = 0; i < 9; i++) {
    const x = -2800 + i * 480;
    put(474, 15, 420, pale, x, GROUND + 268 + (i % 2) * 5, FAR + 30, 5).rotation.z = 0.035;
    put(452, 4, 8, eaves, x, GROUND + 254 + (i % 2) * 5, FAR + 214).rotation.z = 0.035;
  }
  // Fingers out to the other gates, lit inside.
  for (const x of [-1500, 830]) {
    put(70, 62, 420, pale, x, GROUND + 150, FAR + 300, 6);
    put(3, 24, 380, eaves, x + 35, GROUND + 154, FAR + 300);
    put(3, 24, 380, eaves, x - 35, GROUND + 154, FAR + 300);
    put(24, 120, 24, wall, x, GROUND + 60, FAR + 470);
  }
  // The control tower.
  const tower = new THREE.Group();
  const round = (a, b, h, m, y) => tower.add(mesh(THREE, new THREE.CylinderGeometry(a, b, h, 26), m, 0, y, 0, still));
  round(30, 56, 560, pale, 280);
  round(96, 40, 64, wall, 578);
  round(106, 90, 58, bulbs, 638);
  round(118, 118, 12, bronze, 674);
  round(70, 118, 16, wall, 688);
  round(2.5, 4, 170, bronze, 776);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * PI * 2;
    tower.add(mesh(THREE, softBox(THREE, 6, 62, 6), bronze, Math.cos(a) * 99, 638, Math.sin(a) * 99, still));
  }
  const beacon = std(0x101410, { emissive: 0x9dffc0, emissiveIntensity: 1 });
  tower.add(mesh(THREE, new THREE.SphereGeometry(9, 12, 8), beacon, 0, 864, 0, still));
  tower.position.set(-420, GROUND, -1900);
  group.add(tower);
  // Two of the other airlines' jets, noses in.
  for (const [look, x, z, turn] of [[LIVERIES.plum, 1230, -800, -0.5], [LIVERIES.rust, -1330, -780, -0.35]]) {
    const jet = buildJet(THREE, mats, look, true).group;
    jet.position.set(x, 0, z);
    jet.rotation.y = turn;
    group.add(jet);
  }
  // Baggage tugs with their trains, a fuel truck.
  const paint = (c) => std(c, { roughness: 0.42 });
  const tug = paint(0xc8922a);
  const cart = paint(0x34506c);
  const black = paint(0x15171c);
  const bags = [0x8c3a34, 0x2f6a5a, 0x6a5a8a, 0xb0793a].map(paint);
  const wheels = (x, z, r, n, gap) => {
    for (let i = 0; i < n; i++) {
      const t = mesh(THREE, new THREE.CylinderGeometry(r, r, 9, 16), black, x + i * gap, GROUND + r, z, still);
      t.rotation.x = PI / 2;
      group.add(t);
    }
  };
  for (const [x, z, n] of [[620, -560, 3], [-920, -600, 4]]) {
    put(60, 28, 40, tug, x, GROUND + 28, z, 6);
    put(26, 28, 36, black, x - 12, GROUND + 56, z, 5);
    wheels(x - 20, z + 20, 10, 2, 40);
    for (let i = 1; i <= n; i++) {
      put(74, 8, 44, cart, x - i * 92, GROUND + 22, z);
      put(74, 5, 48, cart, x - i * 92, GROUND + 78, z);
      wheels(x - i * 92 - 26, z + 22, 8, 2, 52);
      for (const s of [-34, 34]) put(4, 54, 4, cart, x - i * 92 + s, GROUND + 50, z + 20);
      for (let k = 0; k < 4; k++) put(20 + R() * 12, 16 + R() * 8, 26, bags[Math.floor(R() * 4)], x - i * 92 - 24 + k * 16, GROUND + 36 + (k % 2) * 15, z + R() * 10, 3);
    }
  }
  const tank = mesh(THREE, new THREE.CapsuleGeometry(38, 150, 8, 24), pale, 1120, GROUND + 66, -480, still);
  tank.rotation.z = PI / 2;
  group.add(tank);
  put(60, 66, 66, paint(0xb04a2a), 1262, GROUND + 47, -480, 9);
  put(24, 26, 60, black, 1284, GROUND + 60, -480, 4);
  put(270, 12, 60, wall, 1140, GROUND + 22, -480);
  wheels(1046, -450, 15, 3, 46);
  wheels(1262, -450, 15, 1, 0);
  // Floodlight masts over the stands.
  const lamps = [];
  for (const x of [-1100, -200, 560, 1420]) {
    group.add(mesh(THREE, new THREE.CylinderGeometry(4, 9, 560, 12), bronze, x, GROUND + 280, -1010, still));
    put(136, 8, 20, bronze, x, GROUND + 562, -1010);
    for (let i = -2; i <= 2; i++) put(20, 15, 8, bulbs, x + i * 27, GROUND + 549, -1000);
    lamps.push({ x, y: GROUND + 548, at: [x, GROUND + 548, -640], size: 34, light: new THREE.Color(0xffdcae), power: 0 }); // (as far back as the haze reaches)
  }
  mergeStatic(THREE, group);
  group.add(fieldLights(THREE));
  return { power, bulbs, eaves, beacon, lamps };
}

/** The lights on the ground: blue along the taxiway, green down the middle of it, white and red out on the runway. */
function fieldLights(THREE) {
  const list = [];
  const R = seeded(14);
  const [blue, green, white, amber, red] = [[0.16, 0.42, 1], [0.12, 1, 0.42], [1, 0.9, 0.7], [1, 0.6, 0.14], [1, 0.12, 0.06]];
  for (let x = -2700; x < 3600; x += 150) for (const z of x > 1500 ? [-520, -900] : [-690]) list.push([x + R() * 10, z, blue, 5]);
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    list.push([540 + 1250 * t, -40 - 640 * t * t, green, 4]);
  }
  for (let x = 1700; x < 6200; x += 170) for (const z of [-2300, -2720]) list.push([x, z, x > 5200 ? red : z < -2500 && x % 3 < 1 ? amber : white, 7]);
  const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(5) });
  const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), material, list.length);
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  list.forEach(([x, z, colour, r], i) => {
    o.position.set(x, GROUND + 7, z);
    o.scale.setScalar(r);
    o.updateMatrix();
    lights.setMatrixAt(i, o.matrix);
    lights.setColorAt(i, c.setRGB(...colour));
  });
  lights.frustumCulled = false;
  return lights;
}
