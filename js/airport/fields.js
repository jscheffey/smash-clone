// What the jet goes past once it is out on the runway: trees, hangars, signs and a windsock, the lights along
// its edges, the hills, and the mist that lies over the grass at that hour. All of it slides by to the left
// (world.js says how far); the things beside the runway come round again and again. Cosmetic only.
import { box, mergeStatic, mesh, softBox } from '../demolition/geo.js';
import { canvas, seeded } from '../demolition/textures.js';
import { GATE } from './gate.js';
import { ribs, sign, texture } from './prints.js';

const PI = Math.PI;
const GROUND = -GATE.apron.top;
const STILL = { cast: false, receive: false };

/** Noise that repeats, in a picture: three octaves of it in red, a fine one in green, a smooth one in blue. */
function noiseMap(THREE, size = 256) {
  const R = seeded(41);
  const smooth = (n) => {
    const at = Array.from({ length: n * n }, () => R());
    const ease = (t) => t * t * (3 - 2 * t);
    return (x, y) => {
      const [px, py] = [x * n, y * n];
      const [i, j] = [Math.floor(px), Math.floor(py)];
      const [u, v] = [ease(px - i), ease(py - j)];
      const get = (a, b) => at[(b % n) * n + (a % n)];
      return (get(i, j) * (1 - u) + get(i + 1, j) * u) * (1 - v) + (get(i, j + 1) * (1 - u) + get(i + 1, j + 1) * u) * v;
    };
  };
  const [a, b, c, fine, plain] = [16, 37, 97, 64, 16].map(smooth);
  const data = new Uint8Array(size * size * 4);
  for (let j = 0, o = 0; j < size; j++) for (let i = 0; i < size; i++, o += 4) {
    const [x, y] = [(i + 0.5) / size, (j + 0.5) / size];
    data[o] = 255 * (a(x, y) * 0.6 + b(x, y) * 0.28 + c(x, y) * 0.12);
    data[o + 1] = 255 * fine(x, y);
    data[o + 2] = 255 * plain(x, y);
    data[o + 3] = 255;
  }
  const map = new THREE.DataTexture(data, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

let noise = null;
/** The uniform that NOISE reads. */
export const noiseOf = (THREE) => (noise ??= { value: noiseMap(THREE) });

/** ...and as shader code: about one lump to a unit, whichever it is. */
export const NOISE = `
  uniform sampler2D noiseMap;
  float aHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float aField(vec2 p) { return texture2D(noiseMap, p / 16.0).r; }
  float aNoise(vec2 p) { return texture2D(noiseMap, p / 64.0).g; }
  float aSmooth(vec2 p) { return texture2D(noiseMap, p / 16.0).b; }`;

/** What leaves are painted with: from dark underneath to bright on top, in a few greens side by side. */
function greens(THREE) {
  const c = canvas(64, 64);
  const g = c.getContext('2d');
  [['#0e1f16', '#3d6a34'], ['#12241a', '#57803a'], ['#101f1c', '#2f5a3c'], ['#1a2616', '#7d8a3c']].forEach(([low, high], i) => {
    const s = g.createLinearGradient(0, 64, 0, 0);
    s.addColorStop(0, low);
    s.addColorStop(1, high);
    g.fillStyle = s;
    g.fillRect(i * 16, 0, 16, 64);
  });
  return texture(THREE, c);
}

/** A tree at (x, z) into `group`: a trunk and a heap of leaves. `tall`: a poplar, not an oak. */
function tree(THREE, group, leaf, bark, R, x, z, h, tall) {
  const tone = (Math.floor(R() * 4) + 0.5) / 4;
  const middle = h * (tall ? 0.54 : 0.62);
  const spread = h * (tall ? 0.11 : 0.34);
  const n = tall ? 5 : 8;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const r = tall ? h * 0.15 * (1.15 - 0.75 * t) * (t < 0.1 ? 0.8 : 1) : h * (0.17 + R() * 0.1);
    const at = tall ? [(R() - 0.5) * 6, h * (0.2 + 0.68 * t), (R() - 0.5) * 6] : [(R() - 0.5) * 2 * spread, middle + (R() - 0.42) * h * 0.36, (R() - 0.5) * spread];
    const geo = new THREE.IcosahedronGeometry(r, 1);
    const { position, normal, uv } = geo.attributes;
    for (let k = 0; k < position.count; k++) {
      const [px, py, pz] = [position.getX(k), position.getY(k), position.getZ(k)];
      // Lumpy (the same for corners that meet), and shaded as one heap, not as balls.
      const lump = 1 + 0.2 * Math.sin(px * 0.31 + i * 2.1) * Math.sin(py * 0.27 + i) + 0.14 * Math.sin(pz * 0.5 + px * 0.44);
      position.setXYZ(k, px * lump, py * lump * (tall ? 1.5 : 0.9), pz * lump);
      const [nx, ny, nz] = [at[0] + px * 1.6, at[1] - middle + py * 1.6, at[2] + pz * 1.6];
      const l = Math.hypot(nx, ny, nz) || 1;
      normal.setXYZ(k, nx / l, ny / l, nz / l);
      uv.setXY(k, tone, Math.max(0.02, Math.min(0.98, 0.5 + (at[1] - middle + py) / (h * 0.9) + (R() - 0.5) * 0.16)));
    }
    group.add(mesh(THREE, geo, leaf, x + at[0], at[1], z + at[2], STILL));
  }
  group.add(mesh(THREE, new THREE.CylinderGeometry(h * 0.014, h * 0.03, h * 0.5, 7), bark, x, h * 0.25, z, STILL));
}

/** The inside of a hangar with its doors open: { map } to glow, a light aircraft in it. */
function hangarPicture(THREE) {
  const c = canvas(512, 280);
  const g = c.getContext('2d');
  const s = g.createLinearGradient(0, 0, 0, 280);
  s.addColorStop(0, '#5a3c1e');
  s.addColorStop(0.5, '#e8a85a');
  s.addColorStop(1, '#8a5a30');
  g.fillStyle = s;
  g.fillRect(0, 0, 512, 280);
  g.strokeStyle = 'rgba(50, 30, 16, 0.7)';
  g.lineWidth = 7;
  for (let i = 0; i < 5; i++) g.strokeRect(20 + i * 34, 10 + i * 20, 472 - i * 68, 300);
  g.fillStyle = '#fff2d2';
  for (const [x, w] of [[120, 60], [226, 60], [332, 60]]) g.fillRect(x, 40, w, 7);
  // Nose on: wings, body, wheels, propeller.
  g.fillStyle = '#2a2024';
  g.fillRect(74, 146, 364, 11);
  g.beginPath();
  g.ellipse(256, 176, 40, 44, 0, 0, PI * 2);
  g.fill();
  for (const x of [214, 292]) {
    g.fillRect(x, 200, 5, 46);
    g.beginPath();
    g.arc(x + 2, 246, 12, 0, PI * 2);
    g.fill();
  }
  g.save();
  g.translate(256, 182);
  g.rotate(0.5);
  g.fillRect(-58, -4, 116, 8);
  g.restore();
  // Two of the doors, still shut.
  for (const x of [0, 452]) {
    g.fillStyle = '#4c566c';
    g.fillRect(x, 0, 60, 280);
    g.fillStyle = 'rgba(20, 26, 38, 0.5)';
    for (let i = 0; i < 4; i++) g.fillRect(x + 6 + i * 14, 0, 3, 280);
  }
  return texture(THREE, c);
}

/** Things beside the runway: a list of { object, x, span, from }. */
export function wayside(THREE, mats, scene) {
  const list = [];
  const R = seeded(8);
  const put = (object, x, z, span, from) => {
    object.position.z = z;
    scene.add(object);
    list.push({ object, x, span, from });
  };
  const leaf = new THREE.MeshStandardMaterial({ map: greens(THREE), roughness: 1 });
  const bark = new THREE.MeshStandardMaterial({ color: 0x3a2c26, roughness: 1 });
  for (let i = 0; i < 9; i++) {
    const clump = new THREE.Group();
    const row = i % 3 === 1; // poplars, planted in a line
    for (let k = 0; k < (row ? 8 : 6); k++) {
      if (row) tree(THREE, clump, leaf, bark, R, (k - 4) * 62 + R() * 8, -R() * 12, 210 + R() * 60, true);
      else tree(THREE, clump, leaf, bark, R, (k - 3) * 84 + R() * 60, -R() * 190, 110 + R() * 130, false);
    }
    // Bushes along the foot of them.
    for (let k = 0; k < 7; k++) {
      const r = 14 + R() * 22;
      const geo = new THREE.IcosahedronGeometry(r, 1);
      const { uv, position } = geo.attributes;
      for (let v = 0; v < uv.count; v++) uv.setXY(v, 0.125 + (k % 4) * 0.25, 0.3 + (position.getY(v) / r) * 0.24);
      const b = mesh(THREE, geo, leaf, (k - 3) * 90 + R() * 70, r * 0.4, 30 + R() * 30, STILL);
      b.scale.y = 0.7;
      clump.add(b);
    }
    mergeStatic(THREE, clump);
    put(clump, i * 1000 + R() * 400, -1700 - R() * 900, 9000, 2100);
  }
  // Hangars, their doors open on lit insides.
  const shed = new THREE.MeshStandardMaterial({ color: 0x8490a6, roughness: 0.55, metalness: 0.3, bumpMap: ribs(THREE, 10), bumpScale: 3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x39404f, roughness: 0.6, metalness: 0.3 });
  const picture = hangarPicture(THREE);
  const inside = new THREE.MeshStandardMaterial({ color: 0x201810, emissive: 0xffffff, emissiveMap: picture, emissiveIntensity: 1 });
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const arch = mesh(THREE, new THREE.CylinderGeometry(266, 266, 430, 36, 1, true, -PI / 2, PI), shed, 0, 52, -6, STILL);
    arch.rotation.x = -PI / 2;
    const uv = arch.geometry.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * 6);
    const end = mesh(THREE, new THREE.CircleGeometry(264, 36, 0, PI), dark, 0, 52, 206, STILL);
    const rim = mesh(THREE, new THREE.TorusGeometry(262, 9, 8, 36, PI), shed, 0, 52, 208, STILL);
    g.add(arch, end, rim, box(THREE, 528, 56, 424, shed, 0, 26, -6, STILL), mesh(THREE, new THREE.PlaneGeometry(400, 200), inside, 0, 100, 211, STILL));
    for (const s of [-1, 1]) g.add(mesh(THREE, softBox(THREE, 10, 210, 12, 2), shed, s * 204, 104, 212, STILL));
    g.add(mesh(THREE, new THREE.CylinderGeometry(7, 7, 60, 10), dark, 110, 330, -60, STILL));
    mergeStatic(THREE, g);
    put(g, 900 + i * 3000, -1500, 9000, 2300);
  }
  // Signs and a windsock close by: what tells you how fast it is.
  const board = sign(THREE, '\u2190 7   B \u2192', 92, 40, '#ffc21c');
  const stripes = canvas(80, 8);
  const p = stripes.getContext('2d');
  for (let i = 0; i < 5; i++) {
    p.fillStyle = i % 2 ? '#f4efe6' : '#f2621c';
    p.fillRect(i * 16, 0, 16, 8);
  }
  const cloth = new THREE.MeshStandardMaterial({ map: texture(THREE, stripes), roughness: 0.8, side: THREE.DoubleSide });
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    g.add(mesh(THREE, new THREE.PlaneGeometry(92, 40), board, 0, 34, 5, { cast: false }), mesh(THREE, softBox(THREE, 100, 48, 7, 2), mats.black, 0, 34, 0, { cast: false }));
    for (const x of [-34, 34]) g.add(box(THREE, 5, 12, 5, mats.black, x, 5, 0, { cast: false }));
    if (i % 3 === 1) {
      g.add(mesh(THREE, new THREE.CylinderGeometry(2.4, 4, 214, 10), mats.black, 130, 107, 0, { cast: false }));
      const sock = mesh(THREE, new THREE.CylinderGeometry(8, 17, 96, 16, 5, true), cloth, 80, 198, 0, { cast: false });
      const uv = sock.geometry.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getY(k), 0.5);
      sock.rotation.z = PI / 2 + 0.14;
      g.add(sock);
    }
    mergeStatic(THREE, g);
    put(g, i * 1500 + 500, -560, 9000, 2700);
  }
  return list;
}

/** The runway's edge lights: one instanced string, slid by its own spacing so that it never ends. */
export function runwayLights(THREE, scene) {
  const n = 46;
  const space = 260;
  const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff0c8).multiplyScalar(4) });
  const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(6, 10, 8), material, n * 2);
  lamps.frustumCulled = false;
  scene.add(lamps);
  const o = new THREE.Object3D();
  return (gone, up) => {
    lamps.visible = up < 700 && gone > 100;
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

/** The woods beyond the fields and the hills beyond them, each ridge paler than the one before. They hardly move. */
export function hills(THREE, scene) {
  const group = new THREE.Group();
  const W = 15000;
  [[-7600, 700, 0x5a6a90, 3, 1], [-6300, 420, 0x46587a, 5, 4], [-4700, 150, 0x2c4038, 11, 9]].forEach(([z, high, color, rate, seed]) => {
    const R = seeded(seed);
    const waves = Array.from({ length: 9 }, (_, i) => [rate * 1.7 ** i * (0.8 + R() * 0.4), R() * PI * 2, 0.62 ** i]);
    const n = 420;
    const at = (i) => high * Math.max(0.12, 0.5 + 0.3 * waves.reduce((sum, [f, a, k]) => sum + k * Math.sin((i / n) * f * 6 + a), 0));
    const pos = [];
    const index = [];
    for (let i = 0; i <= n; i++) {
      const x = -W + (i / n) * W * 2;
      pos.push(x, -80, z + high, x, at(i) * 0.6, z, x, at(i), z - high * 0.5);
      if (i < n) for (const j of [0, 1]) index.push(...[0, 3, 1, 1, 3, 4].map((k) => i * 3 + j + k));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 1 }));
    m.frustumCulled = false;
    group.add(m);
  });
  scene.add(group);
  return group;
}

/**
 * Mist lying in long banks over the grass. `slide`: { gone } as a uniform, `sky`: the backdrop's (city.js).
 * Returns (up, much, time) => what to do each frame.
 */
export function mist(THREE, scene, slide, sky) {
  const uniforms = { gone: slide.gone, horizon: sky.horizon, glow: sky.glow, hazeCool: sky.hazeCool, sunDir: sky.sunDir, much: { value: 0 }, time: { value: 0 }, noiseMap: noiseOf(THREE) };
  const group = new THREE.Group();
  [[-1360, 150], [-2050, 230], [-3100, 330], [-4500, 420]].forEach(([z, high], i) => {
    const bank = new THREE.Mesh(new THREE.PlaneGeometry(16000, high), new THREE.ShaderMaterial({
      uniforms: { ...uniforms, seed: { value: i * 13.7 }, high: { value: high } },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vW;
        void main() {
          vUv = uv;
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        uniform vec3 horizon, glow, hazeCool, sunDir;
        uniform float gone, much, seed, high, time;
        varying vec2 vUv;
        varying vec3 vW;
        ${NOISE}
        void main() {
          float x = vW.x + gone;
          float n = aField(vec2(x * 0.0011 + seed, vUv.y * high * 0.006 + seed) + vec2(time * 0.0006, 0.0));
          float a = smoothstep(0.0, 0.34, vUv.y) * smoothstep(0.98, 0.3, vUv.y + (n - 0.5) * 0.9) * (0.35 + 0.65 * smoothstep(0.35, 0.65, n));
          a *= smoothstep(1500.0, 2900.0, x); // (there is concrete under it before that)
          vec3 d = normalize(vW - cameraPosition);
          float side = pow(max(dot(normalize(d.xz), normalize(sunDir.xz)), 0.0), 5.0);
          vec3 c = mix(hazeCool * 0.75 + horizon * 0.3, horizon * 0.95 + glow * 0.25, side);
          gl_FragColor = vec4(c, a * much);
        }`,
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }));
    bank.position.set(0, GROUND + high / 2 - 4, z);
    bank.frustumCulled = false;
    bank.renderOrder = -2 + (3 - i) * -0.1;
    group.add(bank);
  });
  scene.add(group);
  return (up, much, time) => {
    group.visible = much > 0.01;
    group.position.y = -up;
    uniforms.much.value = much;
    uniforms.time.value = time;
  };
}
