// Everything on the Demolition Site that never breaks: the dusk sky, the city, the excavation, the
// half-built tower behind, the cranes, the floodlights, the frame that holds the deck up, and the
// lights. Cosmetic only.
import { box, boxBatch, mergeStatic, mesh, tiledBox } from './geo.js';
import { JIB } from './jib.js';
import { FACADE, seeded } from './textures.js';

/** The key light's direction (from the scene toward it). */
export const SUN = [-0.45, 0.68, 0.58];

const SKY = { top: 0x1d2350, mid: 0x74507e, horizon: 0xf29a5a, sun: 0xffd9a0 };

function sky(THREE) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(SKY.top) },
      mid: { value: new THREE.Color(SKY.mid) },
      horizon: { value: new THREE.Color(SKY.horizon) },
      sun: { value: new THREE.Color(SKY.sun) },
      sunDir: { value: new THREE.Vector3(-0.5, 0.07, -0.86).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 top, mid, horizon, sun, sunDir;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float clouds(vec2 p) {
        return noise(p) * 0.55 + noise(p * 2.3) * 0.3 + noise(p * 5.1) * 0.15;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.2, 1.0);
        vec3 c = mix(horizon, mid, smoothstep(0.0, 0.16, h));
        c = mix(c, top, smoothstep(0.12, 0.5, h));
        float near = max(dot(d, sunDir), 0.0);
        c += sun * (pow(near, 600.0) * 5.0 + pow(near, 40.0) * 0.55 + pow(near, 6.0) * 0.18);
        // Long evening clouds, lit from below.
        float band = smoothstep(0.02, 0.1, h) * (1.0 - smoothstep(0.22, 0.42, h));
        float n = smoothstep(0.52, 0.78, clouds(vec2(d.x / (d.y + 0.14) * 1.3, d.z / (d.y + 0.14) * 4.0)));
        c = mix(c, mix(mid * 0.8, sun, pow(near, 3.0) * 0.8 + 0.12), n * band * 0.75);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), material);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  return dome;
}

/** Reflections for the metalwork: a tiny sky with a couple of lamps in it. */
function environment(THREE, renderer) {
  const scene = new THREE.Scene();
  const dome = sky(THREE);
  dome.scale.setScalar(0.01);
  scene.add(dome);
  const lamp = (x, y, z, color, k) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(4, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) }));
    m.position.set(x, y, z);
    scene.add(m);
  };
  lamp(-30, 45, 40, 0xffd2a0, 6);
  lamp(50, 25, 10, 0x9ab4ff, 3);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.04);
  pmrem.dispose();
  return target.texture;
}

/**
 * A block of the skyline with whole windows across and up each side: one pitch for every tower, the
 * roof and underside painted as plain wall. `shift` starts it on a different floor of the texture.
 */
function facade(THREE, w, h, d, shift) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const floors = Math.max(1, Math.round(h / WINDOW)) / FACADE.rows;
  // BoxGeometry's faces, four vertices each: +x, -x, +y, -y, +z, -z.
  [d, d, 0, 0, w, w].forEach((side, face) => {
    const across = Math.max(2, Math.round(side / WINDOW)) / FACADE.cols;
    for (let i = face * 4; i < face * 4 + 4; i++) {
      if (side) uv.setXY(i, uv.getX(i) * across, uv.getY(i) * floors + shift);
      else uv.setXY(i, 0.001, 0.001);
    }
  });
  return geo;
}
const WINDOW = 24; // wu from one window, or floor, to the next

/** The city behind: stepped towers in three kinds, with water tanks, plant and masts on the roofs. */
function city(THREE, mats, group) {
  const R = seeded(77);
  const faces = [
    ['#4a4468', '#ffd58a', 'office'],
    ['#3d4266', '#cfe6ff', 'office'],
    ['#63506c', '#ffc46b', 'homes'],
    ['#4c3c5c', '#ffe9c0', 'homes'],
    ['#41507a', '#bfe2ff', 'glass'],
  ].map(([wall, lit, style], i) => {
    const maps = mats.windows(60 + i, wall, lit, style);
    return new THREE.MeshStandardMaterial({ ...maps, emissive: 0xffffff, emissiveIntensity: 0.72, roughness: style === 'glass' ? 0.55 : 1 });
  });
  const roof = new THREE.MeshStandardMaterial({ color: 0x2a2440, roughness: 1 });
  const beacon = new THREE.MeshStandardMaterial({ color: 0x300808, emissive: 0xff3a2a, emissiveIntensity: 3 });
  const add = (geo, material, x, y, z) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    group.add(m);
  };
  const block = (w, h, d, x, y, z) => add(new THREE.BoxGeometry(w, h, d), roof, x, y + h / 2, z);
  for (let n = 0; n < 90; n++) {
    const far = R();
    let w = 130 + R() * 260;
    let h = 320 + R() * R() * 1100 + far * 300;
    const x = (R() - 0.5) * 8200;
    const z = -2500 - far * 2300;
    const material = faces[Math.floor(R() * faces.length)];
    const shift = Math.floor(R() * FACADE.rows) / FACADE.rows;
    let top = -620;
    // One, two or three tiers, each with a parapet round its roof.
    const tiers = h > 620 && R() < 0.55 ? (R() < 0.3 ? 3 : 2) : 1;
    for (let tier = 0; tier < tiers; tier++) {
      const th = tier === 0 ? h * (tiers === 1 ? 1 : 0.72) : h * (tiers === 2 ? 0.28 : 0.15);
      add(facade(THREE, w, th, w * 0.7, shift), material, x, top + th / 2, z);
      top += th;
      add(new THREE.BoxGeometry(w + 10, 12, w * 0.7 + 10), roof, x, top + 6, z);
      if (tier < tiers - 1) w *= 0.66;
    }
    top += 12;
    const kind = R();
    if (kind < 0.22 && far < 0.65) {
      // A water tank on legs.
      const at = x + (R() - 0.5) * w * 0.4;
      for (const [lx, lz] of [[-20, -20], [20, -20], [-20, 20], [20, 20]]) block(5, 34, 5, at + lx, top, z + lz);
      add(new THREE.CylinderGeometry(30, 30, 50, 10), roof, at, top + 59, z);
      add(new THREE.ConeGeometry(34, 22, 10), roof, at, top + 95, z);
    } else if (kind < 0.55) {
      // Lift housings and air plant.
      block(w * 0.34, 34 + R() * 30, w * 0.3, x - w * 0.18, top, z);
      block(w * 0.2, 18 + R() * 20, w * 0.2, x + w * 0.24, top, z);
    } else if (kind < 0.8) {
      const mast = 70 + R() * 170;
      block(6, mast, 6, x, top, z);
      block(26, 4, 4, x, top + mast * 0.6, z);
      if (mast > 140) add(new THREE.BoxGeometry(12, 12, 12), beacon, x, top + mast + 6, z);
    }
  }
}

/** The hole the site sits in: floor, faces, sheet piling, and the street level behind. */
function excavation(THREE, mats, group) {
  const dirtBox = (w, h, d, x, y, z, tint = 0xffffff) => {
    const material = mats.dirt.clone();
    material.color.set(tint);
    const m = mesh(THREE, tiledBox(THREE, w, h, d, 300, x * 0.001), material, x, y, z, { cast: false });
    group.add(m);
  };
  dirtBox(9000, 60, 2600, 0, -990, -200, 0x6a5a58); // pit floor
  dirtBox(9000, 640, 1900, 0, -660, -1620, 0xb8a29a); // the ground behind
  dirtBox(900, 640, 1400, -1750, -660, -100, 0x9a847e); // and either side
  dirtBox(900, 640, 1400, 1750, -660, -100, 0x9a847e);
  // Corrugated sheet piling holding the back face up.
  const sheet = mats.steelGrey.clone();
  sheet.color.set(0x6e5c66);
  const pile = boxBatch(THREE, sheet, { receive: true });
  for (let i = -52; i <= 52; i++) pile.add(i * 34, -650, -668 + (i % 2 ? 0 : 14), 33, 640, 6);
  group.add(pile.build());
  const waler = boxBatch(THREE, sheet);
  for (const y of [-420, -620, -820]) waler.add(0, y, -646, 3600, 18, 18);
  group.add(waler.build());
}

/** The kit parked at street level: containers, a cabin, portable toilets, pipes, an excavator. */
function yard(THREE, mats, group) {
  const R = seeded(12);
  // Parked well back and dimmed, so that the fighters stand out against it.
  const paint = (color, rough = 0.75) => new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.55), roughness: rough, metalness: 0.25, normalMap: mats.steelGrey.normalMap });
  const put = (w, h, d, material, x, y, z, ry = 0) => {
    const m = box(THREE, w, h, d, material, x, y, z, { cast: false });
    m.rotation.y = ry;
    group.add(m);
    return m;
  };
  const floor = -340;
  const container = [0x9c3b2e, 0x2f6a8a, 0xb8862b, 0x3e6b4a].map((c) => paint(c));
  for (const [x, z, n] of [[-880, -860, 2], [-560, -1010, 1], [620, -900, 2], [1010, -1100, 1]]) {
    for (let k = 0; k < n; k++) {
      const c = put(260, 108, 110, container[Math.floor(R() * 4)], x + k * 22, floor + 54 + k * 110, z, (R() - 0.5) * 0.25);
      const ribs = boxBatch(THREE, c.material);
      for (let r = -5; r <= 5; r++) ribs.add(r * 22, 0, 57, 8, 98, 4);
      c.add(ribs.build());
    }
  }
  const booth = paint(0x2f8f86);
  for (const x of [-250, -185, 300]) {
    put(52, 118, 56, booth, x, floor + 59, -790);
    put(58, 8, 62, mats.concrete, x, floor + 122, -790);
  }
  const glass = new THREE.MeshStandardMaterial({ color: 0x221a10, emissive: 0xffc066, emissiveIntensity: 1.3 });
  put(300, 130, 120, paint(0xd9d3c4), 130, floor + 65, -1080);
  for (const x of [30, 110, 190]) put(48, 46, 4, glass, x, floor + 76, -1018);
  const pipes = paint(0x7a7f88, 0.55);
  for (const [x, y] of [[-60, 18], [-20, 18], [20, 18], [-40, 52], [0, 52], [-20, 86]]) {
    const p = mesh(THREE, new THREE.CylinderGeometry(19, 19, 190, 20, 1, false), pipes, x + 500, floor + y, -760, { cast: false });
    p.rotation.x = Math.PI / 2;
    p.rotation.z = 0.5;
    group.add(p);
  }
  // Excavator.
  const yellow = mats.steelYellow.clone();
  yellow.color.set(0x9a8a70);
  put(210, 40, 90, mats.black, -520, floor + 20, -780);
  put(120, 80, 84, yellow, -550, floor + 82, -780);
  put(52, 46, 4, glass, -530, floor + 92, -736);
  const arm = (x, y, len, a) => {
    const m = box(THREE, len, 22, 26, yellow, x, y, -770, { cast: false });
    m.rotation.z = a;
    group.add(m);
  };
  arm(-430, floor + 150, 170, 0.75);
  arm(-340, floor + 160, 140, -0.95);
  put(56, 40, 60, mats.steelGrey, -290, floor + 92, -770, 0).rotation.z = 0.4;
  // Barriers and cones along the edge of the pit.
  const cone = paint(0xf2681e, 0.6);
  for (let x = -1100; x <= 1100; x += 90) {
    if (R() < 0.35) continue;
    const c = mesh(THREE, new THREE.ConeGeometry(11, 32, 14), cone, x + R() * 30, floor + 16, -700, { cast: false });
    group.add(c);
  }
}

/** The tower being built behind the fight: taller at the sides, so the middle keeps its sky. */
function frame(THREE, mats, group, lamps) {
  const beam = mats.steelRed.clone();
  beam.color.set(0x57495a);
  const slab = mats.concreteDark.clone();
  slab.color.set(0x66627a);
  const steel = boxBatch(THREE, beam, { receive: true });
  const rail = mats.steelYellow.clone();
  rail.color.set(0x8a7560);
  const rails = boxBatch(THREE, rail);
  const net = new THREE.MeshStandardMaterial({ color: 0x8a4a38, roughness: 1, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
  const R = seeded(5);
  const z = -470;
  const xs = [-1240, -990, -740, -500, -260, 0, 260, 500, 740, 990, 1240];
  const levels = [-340, -110, 120, 350, 580, 810];
  const tops = (x) => (Math.abs(x) <= 260 ? -110 : Math.abs(x) === 500 ? 120 : Math.abs(x) === 740 ? 350 : Math.abs(x) === 990 ? 580 : 810);
  for (const x of xs) {
    for (const dz of [0, -190]) {
      const top = tops(x) + (dz ? 0 : 90);
      steel.add(x, (-900 + top) / 2, z + dz, 20, top + 900, 8);
      steel.add(x - 9, (-900 + top) / 2, z + dz, 4, top + 900, 22);
      steel.add(x + 9, (-900 + top) / 2, z + dz, 4, top + 900, 22);
    }
  }
  for (const y of levels) {
    for (let i = 0; i < xs.length - 1; i++) {
      const a = xs[i];
      const b = xs[i + 1];
      if (y > Math.min(tops(a), tops(b))) continue;
      for (const dz of [0, -190]) {
        steel.add((a + b) / 2, y, z + dz, b - a, 6, 20);
        steel.add((a + b) / 2, y - 10, z + dz, b - a, 16, 5);
        steel.add((a + b) / 2, y - 20, z + dz, b - a, 6, 20);
      }
      const s = box(THREE, b - a - 14, 14, 196, slab, (a + b) / 2, y + 8, z - 95, { cast: false });
      if (R() > 0.25) group.add(s);
      // A guard rail along the open edge, or netting hung off it.
      if (R() < 0.6) {
        rails.add((a + b) / 2, y + 62, z + 8, b - a, 5, 5);
        for (let x = a + 30; x < b; x += 60) rails.add(x, y + 40, z + 8, 4, 50, 4);
      } else if (y > -340) {
        const sheet = mesh(THREE, new THREE.PlaneGeometry(b - a - 30, 200), net, (a + b) / 2, y - 120, z + 16, { cast: false, receive: false });
        group.add(sheet);
      }
      if (R() < 0.3) steel.bar(a, y - 230, z - 190, b, y, z - 190, 9);
      if (R() < 0.4) lamps.push([a + 40 + R() * (b - a - 80), y - 34, z - 20]);
    }
  }
  group.add(steel.build(), rails.build());
}

/** A lattice mast or jib from (x0, y0) to (x1, y1) at depth z, `size` across. */
function lattice(batch, x0, y0, x1, y1, z, size) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy * (size / 2);
  const ny = ux * (size / 2);
  const t = size * 0.11;
  for (const dz of [-size / 2, size / 2]) {
    batch.bar(x0 + nx, y0 + ny, z + dz, x1 + nx, y1 + ny, z + dz, t);
    batch.bar(x0 - nx, y0 - ny, z + dz, x1 - nx, y1 - ny, z + dz, t);
    const bays = Math.round(len / size);
    for (let i = 0; i < bays; i++) {
      const a = (i / bays) * len;
      const b = ((i + 1) / bays) * len;
      const s = i % 2 ? 1 : -1;
      batch.bar(x0 + ux * a + nx * s, y0 + uy * a + ny * s, z + dz, x0 + ux * b - nx * s, y0 + uy * b - ny * s, z + dz, t * 0.6);
    }
  }
}

/** A stretch of the fighting crane's jib `length` long, about its own middle. */
export function jibSection(THREE, mats, length) {
  const batch = boxBatch(THREE, mats.steelYellow, { cast: true });
  lattice(batch, -length / 2, 0, length / 2, 0, 0, JIB.half * 2);
  return batch.build();
}

/**
 * The part of that crane which comes down at the end (jib.js): the jib, hinged on the mast head,
 * and the tie bar that holds it up. Both in groups of their own so that the view can move them.
 */
function fightingJib(THREE, mats, scene) {
  const hinge = new THREE.Group();
  hinge.position.set(JIB.x, -JIB.y, -20);
  const beam = jibSection(THREE, mats, JIB.length);
  beam.position.set(JIB.length / 2, 0, 0);
  hinge.add(beam);
  const tie = boxBatch(THREE, mats.steelYellow).bar(-860, 820, -20, 540, 678, -20, 3).build();
  scene.add(hinge, tie);
  return { hinge, beam, tie };
}

function cranes(THREE, mats, group, lamps) {
  const gold = boxBatch(THREE, mats.steelYellow);
  // The one carrying the wrecking ball: mast off to the left, its jib (fightingJib) across the top
  // of the fight and the counter-jib behind.
  lattice(gold, -860, -990, -860, 660, -60, 52);
  lattice(gold, -990, 662, -860, 662, -20, 34);
  gold.bar(-860, 820, -20, -990, 670, -20, 4);
  // Two far ones.
  const far = boxBatch(THREE, mats.steelRed);
  lattice(far, 1150, -340, 1150, 1180, -1300, 64);
  lattice(far, 420, 1180, 1500, 1180, -1300, 40);
  lattice(far, -1500, -340, -1500, 980, -1750, 64);
  lattice(far, -1850, 980, -760, 980, -1750, 40);
  group.add(gold.build(), far.build());
  group.add(box(THREE, 120, 70, 70, mats.concrete, -960, 640, -20));
  lamps.push([1150, 1215, -1300], [-1500, 1015, -1750], [-860, 830, -20]);
}

/** Floodlight masts either side: the lamps glow, and the bloom does the rest. */
function floodlights(THREE, mats, group) {
  const on = new THREE.MeshStandardMaterial({ color: 0x222018, emissive: 0xfff0cc, emissiveIntensity: 2.6 });
  for (const side of [-1, 1]) {
    const x = side * 700;
    group.add(box(THREE, 16, 1390, 16, mats.steelGrey, x, -295, -340, { cast: false }));
    const head = new THREE.Group();
    head.add(box(THREE, 130, 74, 16, mats.black, 0, 0, 0, { cast: false }));
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 2; j++) head.add(box(THREE, 32, 24, 6, on, -40 + i * 40, -16 + j * 32, 11, { cast: false }));
    }
    head.position.set(x, 430, -332);
    head.rotation.set(0.25, -side * 0.45, 0);
    group.add(head);
  }
}

/** The steelwork behind the deck and the piers under the base: they stay when the slabs go. */
function supports(THREE, mats, group) {
  const steel = boxBatch(THREE, mats.steelGrey, { receive: true });
  const z = -138;
  for (const x of [-424, -240, -80, 80, 240, 424]) {
    steel.add(x, -520, z, 16, 960, 14);
    steel.add(x, -46, z + 30, 12, 14, 60);
  }
  steel.add(0, -50, z, 866, 20, 16);
  steel.add(0, -254, z, 866, 14, 12);
  for (const [a, b] of [[-424, -240], [-240, -80], [80, 240], [240, 424]]) {
    steel.bar(a, -244, z - 4, b, -58, z - 4, 7);
    steel.bar(a, -900, z - 4, b, -330, z - 4, 7);
  }
  group.add(steel.build());
  for (const x of [-250, -90, 90, 250]) group.add(box(THREE, 46, 660, 90, mats.concreteDark, x, -640, -30, { cast: false }));
}

/** The work lamps the lower level is lit by, on stands at the back of the base. */
function workLamps(THREE, mats, group) {
  const on = new THREE.MeshStandardMaterial({ color: 0x302410, emissive: 0xffb04a, emissiveIntensity: 2.6 });
  for (const x of [-190, 190]) {
    group.add(box(THREE, 4, 86, 4, mats.black, x, -197, -112));
    group.add(box(THREE, 34, 22, 10, mats.black, x, -150, -112));
    group.add(box(THREE, 26, 15, 3, on, x, -150, -105, { cast: false }));
    const light = new THREE.PointLight(0xffa54a, 260, 560, 1);
    light.position.set(x, -140, -60);
    group.add(light);
  }
}

/**
 * Build the whole backdrop into `scene`. Returns { sun, update(frame) } (the sun so the shadow
 * quality can be turned down).
 */
export function buildWorld(THREE, renderer, scene, mats) {
  const group = new THREE.Group();
  scene.add(sky(THREE));
  scene.add(group);
  scene.fog = new THREE.Fog(new THREE.Color(0x9a6274), 1700, 7200);
  scene.environment = environment(THREE, renderer);
  scene.environmentIntensity = 0.45;

  scene.add(new THREE.HemisphereLight(0xaebcff, 0x8a5a44, 1.15));
  const sun = new THREE.DirectionalLight(0xffd0a0, 3.0);
  sun.position.set(SUN[0] * 1600, SUN[1] * 1600, SUN[2] * 1600);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -700, right: 700, top: 650, bottom: -560, near: 500, far: 2800 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 1.4;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x86a4ff, 1.7);
  rim.position.set(0.7, 0.45, -0.75);
  scene.add(rim);

  const lamps = [];
  city(THREE, mats, group);
  excavation(THREE, mats, group);
  yard(THREE, mats, group);
  frame(THREE, mats, group, lamps);
  cranes(THREE, mats, group, lamps);
  floodlights(THREE, mats, group);
  supports(THREE, mats, group);
  workLamps(THREE, mats, group);

  const bulb = new THREE.InstancedMesh(
    new THREE.SphereGeometry(5.5, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0x201408, emissive: 0xffbe66, emissiveIntensity: 4 }),
    lamps.length,
  );
  const o = new THREE.Object3D();
  lamps.forEach(([x, y, z], i) => {
    o.position.set(x, y, z);
    o.updateMatrix();
    bulb.setMatrixAt(i, o.matrix);
  });
  group.add(bulb);
  mergeStatic(THREE, group);
  const jib = fightingJib(THREE, mats, scene);

  return { group, sun, jib };
}
