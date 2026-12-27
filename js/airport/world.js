// Everything at the Airport that never breaks and isn't the jet or the pier: the sky, the ground that
// goes by underneath, the terminal and the parked jets, the runway's lights, the hills and the clouds.
// The jet never moves (gate.js), so all of this does: `gone` to the left, `up` down. Cosmetic only.
import { box, boxBatch, mergeStatic, mesh } from '../demolition/geo.js';
import { backdropUniforms, sky } from '../demolition/city.js';
import { seeded } from '../demolition/textures.js';
import { environment, paintBackdrop } from '../demolition/world.js';
import { GATE } from './gate.js';
import { LIVERIES, buildJet } from './jet.js';
import { sign } from './pier.js';
import { morning, morningLight } from './morning.js';

// From the scene toward the light that casts the shadows (behind and to the left, where the sun comes
// up) and toward the one that lights what is turned to the camera, as on the Demolition Site.
const SUN = [-0.62, 0.46, -0.64];
const FRONT = [-0.3, 0.6, 0.74];
const GROUND = -GATE.apron.top;
const NOISE = `
  float aHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float aNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(aHash(i), aHash(i + vec2(1, 0)), f.x), mix(aHash(i + vec2(0, 1)), aHash(i + vec2(1, 1)), f.x), f.y);
  }
  float aField(vec2 p) { return aNoise(p) * 0.6 + aNoise(p * 2.3 + 5.2) * 0.28 + aNoise(p * 6.1 + 1.7) * 0.12; }`;

/** The airfield: concrete stands, then taxiway, grass and runway, painted by place so that it can slide. */
function ground(THREE, uniforms) {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vPlace;
        uniform float gone, rush;
        ${NOISE}
        float line(float d, float w) { float a = fwidth(d) + 0.6; return 1.0 - smoothstep(w - a, w + a, abs(d)); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 at = vec2(vPlace.x + gone, vPlace.z);
        float far = smoothstep(1500.0, 5200.0, length(vPlace.xz));
        float mottled = aField(at * vec2(0.006, 0.011));
        float grain = aNoise(at * vec2(0.35, 0.5));
        float out_ = smoothstep(1500.0, 1640.0, at.x);           // off the stands, onto tarmac
        vec3 slab = vec3(0.235, 0.24, 0.255) * (0.8 + 0.4 * mottled) * (0.93 + 0.14 * grain);
        vec3 tar = vec3(0.085, 0.09, 0.105) * (0.75 + 0.5 * mottled) * (0.85 + 0.3 * grain);
        vec3 c = mix(slab, tar, out_);
        // The joints between the slabs smear away as it speeds up.
        vec2 q = abs(fract(at / vec2(260.0, 230.0)) - 0.5);
        float joint = max(1.0 - smoothstep(0.0, 0.008, 0.5 - q.x), 1.0 - smoothstep(0.0, 0.009, 0.5 - q.y));
        c *= 1.0 - 0.4 * joint * (1.0 - out_) * (1.0 - far);
        // Stand markings: the line the nose wheel follows, the stop bar and the engine's keep-out box.
        vec3 yellow = vec3(0.78, 0.5, 0.05);
        float stand = 1.0 - smoothstep(1200.0, 1500.0, at.x);
        float worn = 0.55 + 0.45 * aNoise(at * 0.09);
        c = mix(c, yellow, line(at.y - 0.0, 3.5) * step(-60.0, at.x) * worn * 0.85);
        c = mix(c, yellow, line(at.x - 470.0, 5.0) * step(abs(at.y), 70.0) * worn * 0.85);
        vec2 boxed = vec2(abs(at.x - 90.0) - 170.0, abs(at.y - 0.0) - 175.0);
        float rim = max(boxed.x, boxed.y);
        c = mix(c, vec3(0.62, 0.07, 0.04), line(rim, 4.0) * worn * stand * 0.8);
        float hatch = step(0.5, fract((at.x + at.y) / 46.0)) * step(-34.0, rim) * step(rim, -6.0);
        c = mix(c, vec3(0.62, 0.07, 0.04), hatch * worn * 0.42);
        // The runway: edge lines, a dashed middle, rubber where wheels touch down.
        float strip = smoothstep(2900.0, 3000.0, at.x);
        vec3 white = vec3(0.74, 0.75, 0.76) * worn;
        float dash = mix(step(fract(at.x / 620.0), 0.56), 0.56, rush);
        c = mix(c, white, line(at.y + 40.0, 9.0) * dash * strip);
        c = mix(c, white, max(line(at.y + 430.0, 7.0), line(at.y - 330.0, 7.0)) * strip);
        c *= 1.0 - 0.35 * strip * (1.0 - smoothstep(20.0, 90.0, abs(abs(at.y + 40.0) - 70.0))) * mottled;
        // Grass on the far side, and between it and us a kerb of dead leaves and grit.
        float g = smoothstep(1650.0, 1760.0, at.x) * (1.0 - smoothstep(-520.0, -500.0, at.y));
        vec3 grass = mix(vec3(0.05, 0.1, 0.035), vec3(0.13, 0.17, 0.05), aField(at * vec2(0.004, 0.009) + 3.0)) * (0.7 + 0.6 * mix(grain, 0.5, far));
        c = mix(c, grass, g);
        diffuseColor.rgb = c;
        // It rained in the night.
        float pool = smoothstep(0.52, 0.56, mottled) * (1.0 - g) * (1.0 - far) * (1.0 - 0.75 * out_);
        float damp = smoothstep(0.38, 0.54, mottled) * (1.0 - g) * (1.0 - far);
        diffuseColor.rgb *= 1.0 - 0.4 * damp;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(0.92, 0.7, damp), 0.34, pool);')
      // The low sun in the wet is a glow, not a hole burnt in the picture.
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(0.4, 0.32, 0.26));')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float graze = 1.0 - max(dot(normalize(vViewPosition), normal), 0.0);
        gl_FragColor.a = 1.0 - (pool * 0.85 + damp * (1.0 - pool) * 0.16) * (0.08 + 0.92 * pow(graze, 4.0));`);
  };
  material.customProgramCacheKey = () => 'airfield';
  const m = new THREE.Mesh(new THREE.PlaneGeometry(26000, 12000), material);
  m.rotation.x = -Math.PI / 2;
  m.position.set(0, GROUND, -4900);
  m.receiveShadow = true;
  return m;
}

/** The terminal, its tower, the jets at the other gates and their clutter: at the gate, and left behind there. */
function terminal(THREE, mats, group) {
  const R = seeded(31);
  const wall = new THREE.MeshStandardMaterial({ color: 0x5a6480, roughness: 0.8 });
  const pale = new THREE.MeshStandardMaterial({ color: 0x8d97ae, roughness: 0.7 });
  const lit = new THREE.MeshStandardMaterial({ color: 0x1a1a22, emissive: 0xe8b487, emissiveIntensity: 0.95 });
  const dim = new THREE.MeshStandardMaterial({ color: 0x182234, emissive: 0x6d8cc0, emissiveIntensity: 0.4, roughness: 0.2 });
  const put = (w, h, d, m, x, y, z) => {
    const o = box(THREE, w, h, d, m, x, y, z, { cast: false, receive: false });
    group.add(o);
    return o;
  };
  // The long concourse: a lit hall behind glass, a wing of a roof over it.
  const Z = -1250;
  put(4200, 90, 260, wall, -900, GROUND + 45, Z);
  put(4160, 150, 200, lit, -900, GROUND + 165, Z - 10);
  const ribs = boxBatch(THREE, wall);
  for (let x = -2980; x <= 1180; x += 65) ribs.add(x, GROUND + 165, Z + 96, 9, 152, 10);
  for (const y of [120, 178]) ribs.add(-900, GROUND + y, Z + 97, 4160, 6, 8);
  group.add(ribs.build());
  // People's shapes in there would be too small to see: seats and signs do for them.
  const things = boxBatch(THREE, dim);
  for (let x = -2900; x < 1100; x += 90 + R() * 120) things.add(x, GROUND + 112 + R() * 18, Z + 93, 26 + R() * 50, 26 + R() * 34, 3);
  group.add(things.build());
  for (let i = 0; i < 9; i++) {
    const x = -2800 + i * 480;
    const roof = put(470, 16, 380, pale, x, GROUND + 262 + (i % 2) * 5, Z + 10);
    roof.rotation.z = 0.035;
  }
  // Fingers out to the other gates.
  for (const x of [-1500, 830]) {
    put(70, 60, 420, pale, x, GROUND + 150, Z + 300);
    put(66, 26, 400, dim, x + 4, GROUND + 156, Z + 312);
    put(24, 120, 24, wall, x, GROUND + 60, Z + 470);
  }
  // The control tower.
  const tower = new THREE.Group();
  tower.add(mesh(THREE, new THREE.CylinderGeometry(34, 56, 560, 20), pale, 0, 280, 0, { cast: false, receive: false }));
  tower.add(mesh(THREE, new THREE.CylinderGeometry(92, 48, 60, 20), wall, 0, 580, 0, { cast: false, receive: false }));
  tower.add(mesh(THREE, new THREE.CylinderGeometry(104, 88, 62, 20), lit, 0, 640, 0, { cast: false, receive: false }));
  tower.add(mesh(THREE, new THREE.CylinderGeometry(112, 112, 14, 20), pale, 0, 678, 0, { cast: false, receive: false }));
  tower.add(mesh(THREE, new THREE.CylinderGeometry(2.5, 4, 170, 8), wall, 0, 765, 0, { cast: false, receive: false }));
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    tower.add(box(THREE, 6, 64, 6, wall, Math.cos(a) * 98, 640, Math.sin(a) * 98, { cast: false, receive: false }));
  }
  tower.position.set(-420, GROUND, -1900);
  group.add(tower);
  // Two of the other airlines' jets, noses in.
  for (const [look, x, z, turn] of [[LIVERIES.plum, 1230, -800, -0.5], [LIVERIES.rust, -1330, -780, -0.35]]) {
    const jet = buildJet(THREE, mats, look, true).group;
    jet.position.set(x, 0, z);
    jet.rotation.y = turn;
    group.add(jet);
  }
  // Baggage tugs with their trains, cones, a fuel truck.
  const paint = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 });
  const tug = paint(0xb88a2c);
  const cart = paint(0x3c5a78);
  const bags = [0x8c3a34, 0x2f6a5a, 0x6a5a8a, 0xb0793a].map(paint);
  for (const [x, z, n] of [[620, -560, 3], [-920, -600, 4]]) {
    put(60, 34, 40, tug, x, GROUND + 27, z);
    put(26, 30, 36, tug, x - 12, GROUND + 58, z);
    for (let i = 1; i <= n; i++) {
      put(74, 8, 44, cart, x - i * 92, GROUND + 22, z);
      put(74, 5, 48, cart, x - i * 92, GROUND + 78, z);
      for (const s of [-34, 34]) put(4, 54, 4, cart, x - i * 92 + s, GROUND + 50, z + 20);
      for (let k = 0; k < 4; k++) put(20 + R() * 12, 16 + R() * 8, 26, bags[Math.floor(R() * 4)], x - i * 92 - 24 + k * 16, GROUND + 36 + (k % 2) * 15, z + R() * 10);
    }
  }
  const tank = mesh(THREE, new THREE.CylinderGeometry(38, 38, 210, 24), pale, 1120, GROUND + 66, -480, { cast: false });
  tank.rotation.z = Math.PI / 2;
  group.add(tank);
  put(60, 66, 66, paint(0xa84a2c), 1262, GROUND + 45, -480);
  put(270, 12, 60, wall, 1140, GROUND + 22, -480);
  // Floodlight masts over the stands.
  for (const x of [-1100, -200, 560, 1420]) {
    put(12, 560, 12, wall, x, GROUND + 280, -1010);
    put(130, 10, 22, wall, x, GROUND + 560, -1010);
    for (let i = -2; i <= 2; i++) put(18, 14, 10, lit, x + i * 26, GROUND + 550, -996);
  }
  mergeStatic(THREE, group);
  return { lit };
}

/** Things beside the runway, which come round again and again: { object, x, span, from }. */
function wayside(THREE, mats, scene) {
  const list = [];
  const R = seeded(8);
  const put = (object, x, z, span, from) => {
    object.position.z = z;
    scene.add(object);
    list.push({ object, x, span, from });
  };
  const leaf = new THREE.MeshStandardMaterial({ color: 0x24402c, roughness: 1, flatShading: true });
  const bark = new THREE.MeshStandardMaterial({ color: 0x3a2c26, roughness: 1 });
  for (let i = 0; i < 9; i++) {
    const clump = new THREE.Group();
    for (let k = 0; k < 7; k++) {
      const h = 110 + R() * 120;
      const x = (k - 3) * 74 + R() * 50;
      const z = -R() * 160;
      clump.add(mesh(THREE, new THREE.IcosahedronGeometry(h * 0.42, 1), leaf, x, h * 0.75, z, { cast: false, receive: false }));
      clump.add(mesh(THREE, new THREE.IcosahedronGeometry(h * 0.3, 1), leaf, x + h * 0.25, h * 0.55, z + 20, { cast: false, receive: false }));
      clump.add(mesh(THREE, new THREE.CylinderGeometry(5, 7, h * 0.5, 6), bark, x, h * 0.25, z, { cast: false, receive: false }));
    }
    mergeStatic(THREE, clump);
    put(clump, i * 1000 + R() * 400, -1700 - R() * 900, 9000, 2100);
  }
  // Hangars, their doors open on lit insides.
  const shed = new THREE.MeshStandardMaterial({ color: 0x77829a, roughness: 0.8 });
  const inside = new THREE.MeshStandardMaterial({ color: 0x201810, emissive: 0xffb060, emissiveIntensity: 0.8 });
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const arch = mesh(THREE, new THREE.CylinderGeometry(260, 260, 420, 28, 1, false, -Math.PI / 2, Math.PI), shed, 0, 60, 0, { cast: false, receive: false });
    arch.rotation.x = -Math.PI / 2;
    g.add(arch, box(THREE, 520, 70, 420, shed, 0, 30, 0, { cast: false, receive: false }), box(THREE, 340, 190, 4, inside, 0, 95, 212, { cast: false, receive: false }));
    for (const s of [-1, 1]) g.add(box(THREE, 60, 200, 10, shed, s * 200, 100, 220, { cast: false, receive: false }));
    mergeStatic(THREE, g);
    put(g, 900 + i * 3000, -1500, 9000, 2300);
  }
  // Signs and a windsock close by: what tells you how fast it is.
  const board = sign(THREE, '\u2190 7   B \u2192', 92, 40, '#ffc21c');
  const orange = new THREE.MeshStandardMaterial({ color: 0xf26a22, roughness: 0.7 });
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    g.add(mesh(THREE, new THREE.PlaneGeometry(92, 40), board, 0, 34, 5, { cast: false }), box(THREE, 100, 48, 6, mats.black, 0, 34, -3, { cast: false }));
    if (i % 3 === 1) {
      g.add(box(THREE, 6, 210, 6, orange, 130, 105, 0, { cast: false }));
      const sock = mesh(THREE, new THREE.CylinderGeometry(16, 9, 92, 14, 1, true), orange, 84, 200, 0, { cast: false });
      sock.rotation.z = -Math.PI / 2 - 0.14;
      sock.material.side = THREE.DoubleSide;
      g.add(sock);
    }
    mergeStatic(THREE, g);
    put(g, i * 1500 + 500, -560, 9000, 2700);
  }
  return list;
}

/** The runway's edge lights: one instanced string, slid by its own spacing so that it never ends. */
function runwayLights(THREE, scene) {
  const n = 46;
  const space = 260;
  const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff0c8).multiplyScalar(2.2) });
  const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(6.5, 10, 8), material, n * 2);
  lamps.frustumCulled = false;
  scene.add(lamps);
  const o = new THREE.Object3D();
  return (gone, up) => {
    lamps.visible = up < 4000 && gone > 100;
    if (!lamps.visible) return;
    for (let i = 0; i < n; i++) {
      const place = Math.floor((gone - (n / 2) * space) / space + i) * space;
      [-455, 352].forEach((z, k) => {
        o.position.set(place - gone, GROUND - up + 9, z);
        o.scale.setScalar(place > 2900 ? 1 : 0);
        o.updateMatrix();
        lamps.setMatrixAt(i * 2 + k, o.matrix);
      });
    }
    lamps.instanceMatrix.needsUpdate = true;
  };
}

/** A line of hills a long way off, that hardly moves. */
function hills(THREE, scene) {
  const material = new THREE.MeshStandardMaterial({ color: 0x4c5a78, roughness: 1, flatShading: true });
  const group = new THREE.Group();
  [[-7600, 620, 5, 0], [-6300, 360, 9, 2.4]].forEach(([z, high, rate, shift]) => {
    const n = 120;
    const pos = [];
    const at = (i) => high * (0.42 + 0.3 * Math.sin((i / n) * rate * 3.1 + shift) + 0.18 * Math.sin((i / n) * rate * 7.7 + shift * 2) + 0.1 * Math.sin((i / n) * rate * 19));
    for (let i = 0; i < n; i++) {
      const x = -11000 + (i / n) * 22000;
      const x1 = -11000 + ((i + 1) / n) * 22000;
      pos.push(x, -60, z, x1, -60, z, x, at(i), z - 300, x1, -60, z, x1, at(i + 1), z - 300, x, at(i), z - 300);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, material);
    m.frustumCulled = false;
    group.add(m);
  });
  scene.add(group);
  return group;
}

/** The clouds you climb through: puffs hung at a height, and the white sea they make from above. */
function clouds(THREE, mats, scene) {
  const R = seeded(19);
  const SPAN = 8400;
  const puffs = [];
  for (let i = 0; i < 54; i++) {
    const x = R() * SPAN;
    const z = -420 - R() * R() * 3600;
    const high = 1000 + R() * 1500;
    const size = 200 + R() * 260 - z * 0.05;
    const n = 6;
    for (let k = 0; k < n; k++) {
      const s = size * (0.6 + R() * 0.7);
      puffs.push({ x: x + (k - n / 2) * size * 0.42 + R() * 60, y: high + (R() - 0.35) * size * 0.4, z: z - R() * 90, w: s * 1.5, h: s, turn: R() * 6.28 });
    }
  }
  puffs.sort((a, b) => a.z - b.z);
  const material = new THREE.MeshBasicMaterial({ map: mats.puff, transparent: true, depthWrite: false, opacity: 0.6, fog: false });
  const mesh_ = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, puffs.length);
  mesh_.frustumCulled = false;
  mesh_.renderOrder = -2;
  scene.add(mesh_);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(30000, 13000), new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { gone: { value: 0 }, show: { value: 0 }, light: { value: new THREE.Color() }, shade: { value: new THREE.Color() }, far: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      varying vec3 vW;
      uniform float gone, show;
      uniform vec3 light, shade, far;
      ${NOISE}
      float lumps(vec2 p) { return aField(p) * 0.65 + aField(p * 2.7 + 4.0) * 0.35; }
      void main() {
        vec2 p = vec2(vW.x + gone, vW.z) * vec2(0.0011, 0.0019);
        float a = lumps(p);
        float lit = clamp((a - lumps(p + vec2(0.05, 0.09))) * 7.0 + 0.5, 0.0, 1.0);
        vec3 c = mix(shade, light, lit * smoothstep(0.25, 0.7, a));
        float away = smoothstep(3200.0, 12000.0, length(vW.xz - cameraPosition.xz));
        gl_FragColor = vec4(mix(c, far, away), show * mix(smoothstep(0.2, 0.48, a), 1.0, away));
      }`,
  }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.z = -5200;
  sea.renderOrder = -3;
  scene.add(sea);
  const o = new THREE.Object3D();
  return (gone, up, light) => {
    mesh_.visible = up > 20;
    const tone = light.hazeCool.map((v, i) => (0.45 * v + 0.55 * light.key[i]) * 1.55); // (the puffs are painted grey)
    material.color.setRGB(...tone);
    if (mesh_.visible) {
      puffs.forEach((p, i) => {
        const x = ((((p.x - gone) % SPAN) + SPAN) % SPAN) - SPAN / 2;
        const edge = Math.min(1, (SPAN / 2 - Math.abs(x)) / 500);
        o.position.set(x, p.y + GROUND - up, p.z);
        o.rotation.z = Math.sin(p.turn) * 0.4;
        o.scale.set(p.w * edge, p.h * edge, 1);
        o.updateMatrix();
        mesh_.setMatrixAt(i, o.matrix);
      });
      mesh_.instanceMatrix.needsUpdate = true;
    }
    const u = sea.material.uniforms;
    sea.position.y = Math.max(-1500, GROUND + 1150 - up);
    u.show.value = Math.max(0, Math.min(1, (up - 1500) / 700));
    sea.visible = u.show.value > 0;
    u.gone.value = gone;
    u.light.value.setRGB(...light.key.map((v) => v * 0.98));
    u.shade.value.setRGB(...light.hazeCool.map((v, i) => v * [0.5, 0.56, 0.74][i]));
    u.far.value.setRGB(...light.horizon.map((v, i) => v * 0.6 + light.hazeCool[i] * 0.4));
  };
}

/**
 * Build the backdrop into `scene`. Returns { group (what stands at the gate: slides off with it), sun,
 * update(clock, leaves, time, roll), sunDir, shafts, night }. `roll`: { gone, up, v } as drawn.
 */
export function buildWorld(THREE, renderer, scene, mats) {
  const uniforms = backdropUniforms(THREE);
  scene.add(sky(THREE, uniforms));
  scene.fog = new THREE.Fog(new THREE.Color(0x6a6c9c), 1500, 8200);
  const early = environment(THREE, renderer, morningLight(0.1), false);
  const day = environment(THREE, renderer, morningLight(0.85), false);

  const ambient = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.position.set(...SUN.map((v) => v * 1600));
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -780, right: 780, top: 660, bottom: -640, near: 300, far: 2900 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 1.4;
  const front = new THREE.DirectionalLight(0xffffff, 2);
  front.position.set(...FRONT);
  const rim = new THREE.DirectionalLight(0xffffff, 1.7);
  rim.position.set(0.7, 0.45, -0.75);
  scene.add(ambient, sun, front, rim);

  const slide = { gone: { value: 0 }, rush: { value: 0 } };
  const field = ground(THREE, slide);
  scene.add(field);
  const group = new THREE.Group();
  scene.add(group);
  const { lit } = terminal(THREE, mats, group);
  const passing = wayside(THREE, mats, scene);
  const strip = runwayLights(THREE, scene);
  const range = hills(THREE, scene);
  const sky_ = clouds(THREE, mats, scene);

  const air = { sun, sunlight: [0, 0, 0], bank: { at: [0, 0, 0], reach: 1, light: [0, 0, 0] }, thick: 0, glow: 0, mist: [0, 0, 0], slab: [30, -640], lamps: [] };
  const world = { group, sun, sunDir: uniforms.sunDir.value, shafts: 0, night: 0.6, k: 0, lights: { sun, front, ambient }, air };
  world.update = (clock, leaves, time, { gone, up, v }) => {
    const k = morning(clock, leaves, up);
    const light = morningLight(k);
    paintBackdrop(uniforms, light);
    uniforms.time.value = time + gone * 0.2;
    ambient.color.setRGB(...light.sky);
    ambient.groundColor.setRGB(...light.ground);
    ambient.intensity = light.ambient;
    sun.color.setRGB(...light.back);
    sun.intensity = light.backPower;
    front.color.setRGB(...light.key);
    front.intensity = light.keyPower;
    rim.color.setRGB(...light.rim);
    rim.intensity = light.rimPower;
    scene.fog.color.setRGB(...light.hazeCool.map((c, i) => c * 0.6 + light.hazeWarm[i] * 0.4));
    scene.environment = k < 0.4 ? early : day;
    scene.environmentIntensity = light.env;
    lit.emissiveIntensity = 0.55 - 0.32 * k; // (lamps behind glass at dawn, not floodlights)

    slide.gone.value = gone;
    slide.rush.value = Math.max(0, Math.min(1, (v - 9) / 12));
    field.position.y = GROUND - up;
    field.visible = up < 5200;
    group.position.set(-gone, -up, 0);
    group.visible = gone < 7000;
    range.position.y = GROUND - up * 0.35;
    range.visible = up < 4500;
    for (const p of passing) {
      const x = ((((p.x - gone) % p.span) + p.span) % p.span) - p.span / 2;
      p.object.visible = up < 4200 && x + gone > p.from;
      p.object.position.x = x;
      p.object.position.y = GROUND - up;
    }
    strip(gone, up);
    sky_(gone, up, light);
    air.sunlight = light.back.map((v) => v * light.backPower);
    air.thick = light.thick;
    air.glow = 0.0006;
    air.mist = light.hazeCool.map((v, i) => (v + light.hazeWarm[i]) * 0.5 * light.misty);
    world.shafts = light.shafts;
    world.night = Math.max(0, 0.75 - 1.4 * k);
    world.k = k;
  };
  world.update(0, 2820, 0, { gone: 0, up: 0, v: 0 });
  return world;
}
