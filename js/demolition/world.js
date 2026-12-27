// Everything on the Demolition Site that never breaks: the excavation, the half-built tower behind,
// the cranes, the floodlights, the frame that holds the deck up, and the light on it all, which goes
// from sunset to floodlit night as the match goes on (daylight.js). The sky and city are city.js's.
// Cosmetic only.
import { box, boxBatch, mergeStatic, mesh, tiledBox } from './geo.js';
import { JIB } from './jib.js';
import { neighbourhood } from './blocks.js';
import { backdropUniforms, city, cityKit, sky, sunDirection } from './city.js';
import { daylight, evening, lampPower } from './daylight.js';
import { canvas, seeded } from './textures.js';

/**
 * Where the light that casts the shadows comes from (from the scene toward it): behind the fight and to
 * the left, where the sun goes down and the first bank of floodlights stands. So shadows come toward
 * you, wet floors shine and everyone has a bright edge; what is turned to the camera has `front`.
 */
export const SUN = [-0.6, 0.5, -0.62];
const FRONT = [-0.3, 0.55, 0.78];

/**
 * Reflections for the metalwork: a tiny copy of the sky with a couple of lamps in it. `floor`: the colours
 * of what is underfoot, right below and far off, if that is to be seen in it too; `strips`: long lamps, [x, y, z, w, h, colour, power];
 * `high`: from above the clouds.
 */
export function environment(THREE, renderer, light, night, { floor = null, strips = [], high = 0 } = {}) {
  const scene = new THREE.Scene();
  const uniforms = backdropUniforms(THREE);
  paintBackdrop(uniforms, light);
  uniforms.high.value = high;
  const dome = sky(THREE, uniforms);
  dome.scale.setScalar(0.01);
  scene.add(dome);
  const lamp = (x, y, z, color, k, r = 4) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) }));
    m.position.set(x, y, z);
    scene.add(m);
  };
  if (night) {
    lamp(-45, 40, 25, 0xeef4ff, 14, 5);
    lamp(45, 40, 25, 0xeef4ff, 14, 5);
  } else {
    lamp(-30, 45, 40, 0xffd2a0, 6);
    lamp(50, 25, 10, 0x9ab4ff, 3);
  }
  if (floor) {
    // Wet or not, the further off it is the more of the sky there is in it.
    const [near, far] = floor;
    const geo = new THREE.CircleGeometry(88, 48, 0, Math.PI * 2);
    const tint = [near, ...Array.from({ length: geo.attributes.position.count - 1 }, () => far)].flat();
    geo.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
    const ground = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -9;
    scene.add(ground);
  }
  for (const [x, y, z, w, h, color, k] of strips) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    strip.position.set(x, y, z);
    strip.lookAt(0, 0, 0);
    scene.add(strip);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.04);
  pmrem.dispose();
  return target.texture;
}

/** Set the backdrop shaders to `light` (daylight()), and to the storm that is over it all (rain.js's `light()`). */
export function paintBackdrop(u, light, storm = null) {
  for (const name of ['top', 'mid', 'horizon', 'glow', 'hazeWarm', 'hazeCool', 'cityLight']) u[name].value.setRGB(...light[name]);
  u.sunDir.value.set(...sunDirection(light.sunY));
  for (const name of ['disc', 'stars', 'haze', 'citySun', 'lit']) u[name].value = light[name];
  u.windowsPower.value = light.windows;
  if (!storm) return;
  const { cover, flash, side } = storm;
  u.cover.value = cover;
  u.flash.value = flash;
  u.flashAt.value.set(side * 0.62, 0.2, -1).normalize();
  u.stars.value *= 1 - cover;
  for (const c of [u.hazeWarm, u.hazeCool]) c.value.multiplyScalar(1 - 0.35 * cover);
  // Lightning shows up the rain in the air behind the towers, and the towers against it.
  const add = (c, k) => c.setRGB(c.r + 0.09 * k, c.g + 0.125 * k, c.b + 0.2 * k);
  add(u.hazeCool.value, flash);
  add(u.hazeWarm.value, flash);
  add(u.cityLight.value, flash * 0.5);
}

/** The hole the site sits in: floor, faces, sheet piling, and the street level behind. */
function excavation(THREE, mats, group) {
  const dirtBox = (w, h, d, x, y, z, tint = 0xffffff) => {
    const material = mats.dirt.clone();
    material.color.set(tint);
    const m = mesh(THREE, tiledBox(THREE, w, h, d, 300, x * 0.001), material, x, y, z, { cast: false });
    group.add(m);
  };
  dirtBox(2700, 60, 3400, 0, -990, 970, 0x6a5a58); // pit floor
  dirtBox(2612, 640, 536, 0, -660, -938, 0xb8a29a); // the ground behind, up to the fence
  // Corrugated sheet piling holding the back face up.
  const sheet = mats.steelGrey.clone();
  sheet.color.set(0x5a4c56);
  sheet.metalness = 0; // no shadows fall back here, so it must not catch the lights behind it
  sheet.roughness = 1;
  const pile = boxBatch(THREE, sheet, { receive: true });
  for (let i = -38; i <= 38; i++) pile.add(i * 34, -650, -668 + (i % 2 ? 0 : 14), 33, 640, 6);
  group.add(pile.build());
  const waler = boxBatch(THREE, sheet);
  for (const y of [-420, -620, -820]) waler.add(0, y, -646, 2600, 18, 18);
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
      for (let r = -5; r <= 5; r++) c.add(box(THREE, 8, 98, 4, c.material, r * 22, 0, 57, { cast: false }));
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
  beam.metalness = 0.2;
  const slab = mats.concreteDark.clone();
  slab.color.set(0x66627a);
  const steel = boxBatch(THREE, beam, { cast: true, receive: true });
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
      const s = box(THREE, b - a - 14, 14, 196, slab, (a + b) / 2, y + 8, z - 95);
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

/**
 * Floodlight masts either side, and the beams they throw across the site. Returns the two banks:
 * { lamp (its material), beam (its material) }.
 */
function floodlights(THREE, mats, group, scene) {
  return [-1, 1].map((side) => {
    const lamp = new THREE.MeshStandardMaterial({ color: 0x55534c, emissive: 0xf0f4ff, emissiveIntensity: 0, roughness: 0.35 });
    const x = side * 700;
    group.add(box(THREE, 16, 1390, 16, mats.steelGrey, x, -295, -340, { cast: false }));
    const head = new THREE.Group();
    head.add(box(THREE, 130, 74, 16, mats.black, 0, 0, 0, { cast: false }));
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 2; j++) head.add(box(THREE, 32, 24, 6, lamp, -40 + i * 40, -16 + j * 32, 11, { cast: false }));
    }
    head.position.set(x, 430, -332);
    head.rotation.set(0.25, -side * 0.45, 0);
    group.add(head);
    // The beam: a long cone, brightest at the lamps, soft at its edges.
    const from = new THREE.Vector3(x, 430, -320);
    const to = new THREE.Vector3(-side * 60, -60, 40);
    const len = from.distanceTo(to);
    const geo = new THREE.CylinderGeometry(70, 330, len, 40, 1, true);
    geo.translate(0, -len / 2, 0);
    const beam = new THREE.ShaderMaterial({
      uniforms: { power: { value: 0 }, len: { value: len } },
      transparent: true,
      depthWrite: false,
      // Added to the picture's colour only: its alpha says where the floor is wet (post.js).
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      vertexShader: `
        uniform float len;
        varying float vAlong;
        varying vec3 vN, vV;
        void main() {
          vAlong = -position.y / len;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalMatrix * normal;
          vV = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float power;
        varying float vAlong;
        varying vec3 vN, vV;
        void main() {
          float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.4);
          float fade = pow(1.0 - vAlong, 1.7) * smoothstep(0.0, 0.03, vAlong);
          gl_FragColor = vec4(vec3(0.72, 0.82, 1.0) * power * edge * fade * 0.34, 1.0);
        }`,
    });
    const cone = new THREE.Mesh(geo, beam);
    cone.position.copy(from);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), to.clone().sub(from).normalize());
    cone.renderOrder = 4;
    scene.add(cone);
    return { lamp, beam, cone };
  });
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

/** The face of a pair of round work lamps behind a wire guard: how brightly each part of it glows. */
function lampFace(THREE) {
  const c = canvas(128, 72);
  const g = c.getContext('2d');
  g.fillStyle = '#0c0906';
  g.fillRect(0, 0, 128, 72);
  for (const x of [34, 94]) {
    const glow = g.createRadialGradient(x, 36, 2, x, 36, 31);
    glow.addColorStop(0, '#fff');
    glow.addColorStop(0.3, '#ffe6b8');
    glow.addColorStop(0.72, '#b8742c');
    glow.addColorStop(0.9, '#7a4a1c');
    glow.addColorStop(1, '#0c0906');
    g.fillStyle = glow;
    g.fillRect(x - 32, 4, 64, 64);
  }
  g.strokeStyle = 'rgba(10, 7, 4, 0.85)';
  g.lineWidth = 2;
  for (let y = 12; y < 72; y += 12) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(128, y);
    g.stroke();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

/** The work lamps the lower level is lit by, on stands at the back of the base. Returns their glass. */
function workLamps(THREE, mats, group) {
  const on = new THREE.MeshStandardMaterial({ color: 0x302410, emissive: 0xffc070, emissiveIntensity: 2.6, emissiveMap: lampFace(THREE) });
  for (const x of [-190, 190]) {
    group.add(box(THREE, 4, 86, 4, mats.black, x, -197, -112));
    group.add(box(THREE, 34, 22, 10, mats.black, x, -150, -112));
    group.add(mesh(THREE, new THREE.PlaneGeometry(30, 17), on, x, -150, -106.8, { cast: false }));
    const light = new THREE.PointLight(0xffa54a, 260, 560, 1);
    light.position.set(x, -140, -60);
    group.add(light);
  }
  return on;
}

const FLOOD = [0.86, 0.92, 1]; // the colour of the floodlights (linear)
const BOLT = [0.62, 0.76, 1]; // and of lightning
const CLEAR = { cover: 0, wind: 0, rain: 0, soak: 0, flash: 0, side: 0 }; // no storm

/**
 * Build the whole backdrop into `scene`. Returns { group, sun (the light that casts shadows), jib,
 * update(clock, finale, time, dip), look(turn, half) (blocks.js), sunDir, shafts }.
 */
export function buildWorld(THREE, renderer, scene, mats) {
  const group = new THREE.Group();
  const uniforms = backdropUniforms(THREE);
  scene.add(sky(THREE, uniforms));
  scene.add(group);
  scene.fog = new THREE.Fog(new THREE.Color(0x9a6274), 1500, 6000);
  const dusk = environment(THREE, renderer, daylight(0.12), false);
  const night = environment(THREE, renderer, daylight(1), true);
  scene.environment = dusk;

  const ambient = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.position.set(SUN[0] * 1600, SUN[1] * 1600, SUN[2] * 1600);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -760, right: 760, top: 640, bottom: -640, near: 300, far: 2800 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 1.4;
  scene.add(sun);
  const front = new THREE.DirectionalLight(0xffffff, 2);
  front.position.set(...FRONT);
  scene.add(front);
  // From behind on the other side: the sky, later the other bank of floodlights.
  const rim = new THREE.DirectionalLight(0xffffff, 1.7);
  rim.position.set(0.7, 0.45, -0.75);
  scene.add(rim);

  const lamps = [];
  const kit = cityKit(THREE, mats, uniforms);
  city(THREE, uniforms, kit);
  const blocks = neighbourhood(THREE, uniforms, kit);
  scene.add(blocks);
  excavation(THREE, mats, group);
  yard(THREE, mats, group);
  frame(THREE, mats, group, lamps);
  cranes(THREE, mats, group, lamps);
  const banks = floodlights(THREE, mats, group, scene);
  supports(THREE, mats, group);
  const work = workLamps(THREE, mats, group);

  const bulbs = new THREE.MeshStandardMaterial({ color: 0x201408, emissive: 0xffbe66, emissiveIntensity: 4 });
  const bulb = new THREE.InstancedMesh(new THREE.SphereGeometry(5.5, 10, 8), bulbs, lamps.length);
  const o = new THREE.Object3D();
  lamps.forEach(([x, y, z], i) => {
    o.position.set(x, y, z);
    o.updateMatrix();
    bulb.setMatrixAt(i, o.matrix);
  });
  group.add(bulb);
  mergeStatic(THREE, group);
  const jib = fightingJib(THREE, mats, scene);

  // The haze: what glows in it besides whatever has just gone off (Post.breathe).
  const glows = [
    ...[-1, 1].map((side) => ({ at: [side * 700, 430, -320], size: 60, light: new THREE.Color().setRGB(...FLOOD), power: 0 })),
    ...[-190, 190].map((x) => ({ at: [x, -150, -100], size: 14, light: new THREE.Color(0xffa54a), power: 0 })),
  ];
  const air = { sun, sunlight: [0, 0, 0], bank: { at: glows[0].at, reach: 620, light: [0, 0, 0] }, thick: 0, glow: 0, mist: [0, 0, 0], slab: [30, -640], lamps: glows };
  const world = { group, sun, jib, look: blocks.look, sunDir: uniforms.sunDir.value, shafts: 0, night: 0, lamps: 0, lights: { sun, front, ambient }, air };
  /**
   * The light `clock` frames into a match whose finale comes at `finale`. `time` runs the traffic
   * and clouds; `dip` (0..1) browns the floodlights out. `storm`: rain.js's `light()`.
   */
  world.update = (clock, finale, time, dip = 0, storm = CLEAR) => {
    const { rain, flash } = storm;
    const k = evening(clock, finale);
    const light = daylight(k);
    const power = banks.map((_, i) => lampPower(clock, finale, i) * (1 - dip));
    paintBackdrop(uniforms, light, storm);
    uniforms.time.value = time;
    ambient.color.setRGB(...light.sky);
    ambient.groundColor.setRGB(...light.ground);
    ambient.intensity = light.ambient + 0.6 * flash;
    // The left bank stands where the sun went down, so its light takes over the shadows.
    const flood = power[0] * 4.2;
    const bolt = 4 * flash;
    const total = light.backPower + flood + bolt;
    sun.color.setRGB(...light.back.map((v, i) => (v * light.backPower + FLOOD[i] * flood + BOLT[i] * bolt) / total));
    sun.intensity = total;
    front.color.setRGB(...light.key);
    front.intensity = light.keyPower;
    const across = power[1] * 2.2;
    const edge = light.rimPower + across + bolt;
    rim.color.setRGB(...light.rim.map((v, i) => (v * light.rimPower + FLOOD[i] * across + BOLT[i] * bolt) / edge));
    rim.intensity = edge;
    scene.fog.color.setRGB(...light.hazeCool.map((v, i) => v * 0.7 + light.hazeWarm[i] * 0.3));
    banks.forEach((bank, i) => {
      bank.lamp.emissiveIntensity = power[i] * 3.4;
      bank.beam.uniforms.power.value = power[i];
      bank.cone.visible = power[i] > 0;
    });
    const lit = power[0] > 0.5;
    scene.environment = lit ? night : dusk;
    scene.environmentIntensity = lit ? 0.42 : light.env;
    bulbs.emissiveIntensity = 2.5 + 2.5 * k;
    work.emissiveIntensity = 0.7 + 3.3 * k; // bright by day they would only pull the eye
    world.shafts = light.shafts;
    air.sunlight = light.back.map((v, i) => v * light.backPower + BOLT[i] * bolt * 0.5);
    // (The rain washes the dust out of the air: what it hides itself is enough.)
    air.bank.light = FLOOD.map((v) => v * flood * (1 - 0.4 * rain));
    air.thick = light.thick * (1 - 0.4 * rain);
    air.glow = 0.00055 + 0.0004 * k;
    air.mist = light.hazeCool.map((v, i) => (v + light.hazeWarm[i]) * 0.5 * light.misty);
    glows.forEach((g, i) => (g.power = i < 2 ? power[i] * 420 : 40 + 110 * k));
    world.night = k;
    world.lamps = (power[0] + power[1]) / 2;
  };
  world.update(0, 3600, 0);
  return world;
}
