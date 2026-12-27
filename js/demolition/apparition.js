// What was in the Professor's box: a very large, very angry cat, made of light. Its shapes are written down as
// distances (how far any point is from the skin), and a mesh is laid over them once, with the page. It
// jumps out of the box at the size of the blast, claws both ways, and comes apart. Cosmetic only.
const PI = Math.PI;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (k) => k * k * (3 - 2 * k);

const LIFE = 40; // steps from the box to the last of it
const POOL = 2; // two boxes can go off at once

// ---- Shapes, by their distance -----------------------------------------------------------------------

const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const ball = (p, x, y, z, r) => len(p[0] - x, p[1] - y, p[2] - z) - r;
/** An ellipsoid about (x, y, z) (near enough, by the usual trick). */
const egg = (p, x, y, z, a, b, c) => {
  const [dx, dy, dz] = [p[0] - x, p[1] - y, p[2] - z];
  const k0 = len(dx / a, dy / b, dz / c);
  const k1 = len(dx / (a * a), dy / (b * b), dz / (c * c));
  return k1 ? (k0 * (k0 - 1)) / k1 : -Math.min(a, b, c);
};
/** A round rod from one point to another, `r0` thick at the first end and `r1` at the other. */
const horn = (p, [ax, ay, az], [bx, by, bz], r0, r1) => {
  const [vx, vy, vz] = [bx - ax, by - ay, bz - az];
  const k = clamp(((p[0] - ax) * vx + (p[1] - ay) * vy + (p[2] - az) * vz) / (vx * vx + vy * vy + vz * vz), 0, 1);
  return len(p[0] - ax - vx * k, p[1] - ay - vy * k, p[2] - az - vz * k) - lerp(r0, r1, k);
};
/** Both, melted together over `k`; and the first with the second cut out of it. */
const join = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return lerp(b, a, h) - k * h * (1 - h);
};
const cut = (a, b, k) => -join(-a, b, k);

/** Its head, mouth open, without the jaw; mirrored, so that only one side is written down. +z is out at us. */
function head(q) {
  const p = [Math.abs(q[0]), q[1], q[2]];
  let d = egg(p, 0, 0.08, -0.05, 0.98, 0.84, 0.82);
  d = join(d, egg(p, 0.5, -0.24, 0.3, 0.46, 0.4, 0.46), 0.22); // cheeks
  d = join(d, egg(p, 0.42, 0.42, 0.5, 0.4, 0.17, 0.3), 0.16); // brows, heavy with it
  d = join(d, egg(p, 0.2, -0.24, 0.84, 0.27, 0.23, 0.24), 0.12); // the muzzle
  d = join(d, egg(p, 0, 0.02, 0.86, 0.16, 0.24, 0.22), 0.14);
  d = join(d, egg(p, 0, -0.06, 1.07, 0.13, 0.085, 0.09), 0.03); // nose
  // Ears, laid back a little and hollow in front.
  const ear = horn(p, [0.56, 0.6, -0.06], [0.92, 1.42, -0.22], 0.36, 0.03);
  d = join(d, cut(ear, horn(p, [0.55, 0.62, 0.22], [0.88, 1.3, 0.02], 0.26, 0.02), 0.05), 0.1);
  // Its fur stands on end.
  for (const [a, b, r] of [[[0.8, -0.1, -0.1], [1.42, -0.16, -0.3], 0.26], [[0.78, -0.36, -0.05], [1.36, -0.62, -0.24], 0.26], [[0.6, -0.6, -0.1], [1.06, -1.1, -0.26], 0.28], [[0.8, 0.2, -0.2], [1.3, 0.34, -0.42], 0.22]]) d = join(d, horn(p, a, b, r, 0.01), 0.1);
  d = cut(d, egg(p, 0.41, 0.17, 0.86, 0.27, 0.15, 0.24), 0.05); // sockets
  return cut(d, egg(p, 0, -0.62, 0.72, 0.42, 0.34, 0.66), 0.06); // and the roof of its mouth
}

/** The jaw, about its hinge. */
function jaw(q) {
  const p = [Math.abs(q[0]), q[1], q[2]];
  let d = egg(p, 0, -0.16, 0.5, 0.4, 0.18, 0.5);
  d = join(d, horn(p, [0.42, 0.04, -0.02], [0.3, -0.12, 0.6], 0.2, 0.15), 0.12);
  for (const x of [0.1, 0.34]) d = join(d, horn(p, [x, -0.24, 0.5], [x * 1.5, -0.62, 0.34], 0.17, 0.01), 0.08); // chin tufts
  return cut(d, egg(p, 0, 0.08, 0.5, 0.29, 0.17, 0.42), 0.05);
}

/** A forepaw at the end of its arm, reaching along +y, its pads to us. */
function paw(p) {
  let d = horn(p, [0, -1.5, -0.5], [0, -0.1, 0], 0.4, 0.3);
  d = join(d, egg(p, 0, 0.12, 0.05, 0.46, 0.42, 0.32), 0.18);
  for (const [x, y] of [[-0.36, 0.42], [-0.13, 0.56], [0.13, 0.56], [0.36, 0.42]]) d = join(d, egg(p, x, y, 0.1, 0.16, 0.2, 0.19), 0.06);
  for (const x of [-0.42, 0.42]) d = join(d, horn(p, [x * 0.7, -0.4, -0.1], [x * 1.4, -0.86, -0.26], 0.2, 0.01), 0.1);
  return d;
}

/**
 * A mesh over where `field` is 0 inside `box` ([[x0, x1], [y0, y1], [z0, z1]]), in cells of `cell`: one vertex in each
 * cell the skin goes through, in the middle of where it crosses the cell's edges.
 */
function sculpt(THREE, field, box, cell) {
  const n = box.map(([a, b]) => Math.ceil((b - a) / cell) + 1);
  const at = (i, j, k) => [box[0][0] + i * cell, box[1][0] + j * cell, box[2][0] + k * cell];
  const id = (i, j, k) => i + n[0] * (j + n[1] * k);
  const value = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) value[id(i, j, k)] = field(at(i, j, k));
  const vertex = new Int32Array(value.length).fill(-1);
  const position = [];
  const normal = [];
  const index = [];
  const corner = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => [c & 1, (c >> 1) & 1, c >> 2]);
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const v = corner.map(([a, b, c]) => value[id(i + a, j + b, k + c)]);
    if (v.every((d) => d > 0) || v.every((d) => d <= 0)) continue;
    const sum = [0, 0, 0];
    let many = 0;
    for (let a = 0; a < 8; a++) for (const step of [1, 2, 4]) {
      const b = a | step;
      if (b === a || v[a] > 0 === v[b] > 0) continue;
      const s = v[a] / (v[a] - v[b]);
      for (const c of [0, 1, 2]) sum[c] += corner[a][c] + (corner[b][c] - corner[a][c]) * s;
      many++;
    }
    const p = at(i, j, k).map((o, c) => o + (sum[c] / many) * cell);
    const e = cell * 0.4;
    const g = [0, 1, 2].map((c) => {
      const [hi, lo] = [[...p], [...p]];
      hi[c] += e;
      lo[c] -= e;
      return field(hi) - field(lo);
    });
    const l = len(...g) || 1;
    vertex[id(i, j, k)] = position.length / 3;
    position.push(...p);
    normal.push(g[0] / l, g[1] / l, g[2] / l);
  }
  // A square across every edge that goes through the skin, between the four cells round it.
  const quad = (a, b, c, d, out) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (out) index.push(a, b, c, a, c, d);
    else index.push(a, c, b, a, d, c);
  };
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const here = value[id(i, j, k)] <= 0;
    if (here !== value[id(i + 1, j, k)] <= 0) quad(vertex[id(i, j - 1, k - 1)], vertex[id(i, j, k - 1)], vertex[id(i, j, k)], vertex[id(i, j - 1, k)], here);
    if (here !== value[id(i, j + 1, k)] <= 0) quad(vertex[id(i - 1, j, k - 1)], vertex[id(i - 1, j, k)], vertex[id(i, j, k)], vertex[id(i, j, k - 1)], here);
    if (here !== value[id(i, j, k + 1)] <= 0) quad(vertex[id(i - 1, j - 1, k)], vertex[id(i, j - 1, k)], vertex[id(i, j, k)], vertex[id(i - 1, j, k)], here);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geo.setIndex(index);
  return geo;
}

// ---- Light --------------------------------------------------------------------------------------------

const vertex = `
  varying vec3 vN, vV, vP;
  void main() {
    vP = position;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalMatrix * normal;
    vV = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;

const fragment = `
  uniform vec3 core, rim;
  uniform float gone, show, time;
  varying vec3 vN, vV, vP;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  void main() {
    // It comes apart in rags, from the back of it on.
    float rag = noise(vP * 2.6) * 0.65 + noise(vP * 7.0) * 0.35;
    float left = rag + vP.z * 0.1 - gone * 1.35 + 0.12;
    if (left < 0.0) discard;
    vec3 n = normalize(vN), v = normalize(vV);
    float face = abs(dot(n, v));
    float edge = pow(1.0 - face, 1.7);
    // Light runs out through its fur, away from the face.
    float a = atan(vP.y + 0.1, vP.x), r = length(vP.xy);
    float fur = noise(vec3(a * 11.0, r * 1.6 - time * 0.09, vP.z * 1.5)) * 0.7 + noise(vec3(a * 27.0, r * 3.0 - time * 0.13, 4.0)) * 0.3;
    float lit = 0.5 + 0.5 * dot(n, normalize(vec3(-0.35, 0.75, 0.55)));
    vec3 c = core * (0.12 + 0.5 * lit * lit + 0.55 * smoothstep(0.5, 0.95, fur) * smoothstep(0.35, 1.1, r));
    c += rim * edge * 1.7;
    c += rim * 2.4 * (1.0 - smoothstep(0.0, 0.09, left)) * step(0.01, gone);
    gl_FragColor = vec4(c * show, (0.62 + 0.3 * edge) * show);
  }`;

export class Apparition {
  constructor(THREE, scene) {
    this.THREE = THREE;
    this.scene = scene;
    const cell = 0.085;
    const shapes = {
      head: sculpt(THREE, head, [[-1.6, 1.6], [-1.3, 1.6], [-1.0, 1.3]], cell),
      jaw: sculpt(THREE, jaw, [[-0.8, 0.8], [-0.8, 0.4], [-0.4, 1.2]], cell),
      paw: sculpt(THREE, paw, [[-0.8, 0.8], [-2.0, 0.95], [-1.0, 0.6]], cell),
      fang: new THREE.ConeGeometry(0.075, 0.36, 10).translate(0, -0.18, 0).rotateX(PI),
      claw: this.hook(),
      eye: this.almond(),
      pupil: new THREE.CircleGeometry(1, 20).scale(0.035, 0.15, 1),
      slash: this.crescent(),
    };
    shapes.fang.rotateX(PI);
    this.shapes = shapes;
    this.cats = Array.from({ length: POOL }, () => this.build());
  }

  /** A claw, curved, along +y. */
  hook() {
    const { THREE } = this;
    const path = new THREE.CatmullRomCurve3([[0, 0, 0], [0, 0.16, 0.05], [0, 0.3, 0.16], [0, 0.36, 0.3]].map((p) => new THREE.Vector3(...p)));
    const geo = new THREE.TubeGeometry(path, 10, 0.06, 8);
    const at = geo.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const ring = Math.floor(i / 9) / 10;
      const mid = path.getPointAt(ring);
      const k = 1 - ring ** 1.4;
      at.setXYZ(i, mid.x + (at.getX(i) - mid.x) * k, mid.y + (at.getY(i) - mid.y) * k, mid.z + (at.getZ(i) - mid.z) * k);
    }
    return geo;
  }

  almond() {
    const { THREE } = this;
    const s = new THREE.Shape();
    s.moveTo(-0.27, -0.04);
    s.quadraticCurveTo(-0.02, 0.22, 0.29, 0.07);
    s.quadraticCurveTo(0.06, -0.19, -0.27, -0.04);
    return new THREE.ShapeGeometry(s, 16);
  }

  /** What a claw leaves in the air: a thin curved cut. */
  crescent() {
    const { THREE } = this;
    const pos = [];
    const index = [];
    const n = 26;
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const a = lerp(-1.05, 1.05, k);
      const thick = 0.075 * Math.sin(PI * k) ** 0.8;
      for (const r of [1 - thick, 1 + thick * 0.35]) pos.push(Math.cos(a) * r, Math.sin(a) * r, 0);
      if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(index);
    return geo;
  }

  build() {
    const { THREE, shapes } = this;
    const uniforms = {
      core: { value: new THREE.Color(0x7a5cff).multiplyScalar(1.1) }, rim: { value: new THREE.Color(0xe4dcff).multiplyScalar(1.5) },
      gone: { value: 0 }, show: { value: 1 }, time: { value: 0 },
    };
    // (Its alpha stays out of the picture's, which marks the wet floor.)
    const over = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
    const skin = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms, ...over });
    const bright = (hex, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), toneMapped: false, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const mats = { skin, tooth: bright(0xffffff, 2), iris: bright(0xffd23a, 3.4), pupil: bright(0x12081e, 1), slash: bright(0xf0eaff, 2.6) };
    const root = new THREE.Group();
    root.visible = false;
    this.scene.add(root);
    const add = (parent, geo, material, [x, y, z] = [0, 0, 0], order = 5.2) => {
      const m = new THREE.Mesh(geo, material);
      m.position.set(x, y, z);
      m.frustumCulled = false;
      m.renderOrder = order;
      parent.add(m);
      return m;
    };
    const face = new THREE.Group();
    root.add(face);
    add(face, shapes.head, skin);
    const jawAt = new THREE.Group();
    jawAt.position.set(0, -0.42, 0.18);
    face.add(jawAt);
    add(jawAt, shapes.jaw, skin);
    const eyes = [-1, 1].map((s) => {
      const eye = new THREE.Group();
      eye.position.set(s * 0.41, 0.17, 0.83);
      eye.rotation.set(-0.05, s * 0.32, s * 0.26);
      eye.scale.x = s;
      face.add(eye);
      add(eye, shapes.eye, mats.iris, [0, 0, 0], 5.3);
      add(eye, shapes.pupil, mats.pupil, [0.0, 0.01, 0.01], 5.4);
      add(face, shapes.fang, mats.tooth, [s * 0.21, -0.4, 0.92], 5.3).rotation.z = s * 0.06;
      const low = add(jawAt, shapes.fang, mats.tooth, [s * 0.31, 0.0, 0.72], 5.3);
      low.rotation.x = PI;
      low.scale.set(0.75, 0.52, 0.75);
      return eye;
    });
    const paws = [-1, 1].map((s) => {
      const arm = new THREE.Group();
      root.add(arm);
      add(arm, shapes.paw, skin);
      for (const [x, y] of [[-0.36, 0.56], [-0.13, 0.7], [0.13, 0.7], [0.36, 0.56]]) add(arm, shapes.claw, mats.tooth, [x, y, 0.18], 5.3).scale.setScalar(1.25);
      const cuts = new THREE.Group();
      root.add(cuts);
      for (const [i, r] of [1.5, 1.72, 1.95, 2.15].entries()) {
        const c = add(cuts, shapes.slash, mats.slash, [0, 0, 0.7 + i * 0.02], 5.6);
        c.scale.set(r, r, 1);
      }
      return { arm, cuts, s };
    });
    return { root, face, jaw: jawAt, eyes, paws, mats, uniforms, age: -1 };
  }

  reset() {
    for (const c of this.cats) {
      c.age = -1;
      c.root.visible = false;
    }
  }

  /** Once, too small to see, so that the graphics card has it ready. */
  warm() {
    for (const c of this.cats) {
      c.root.visible = true;
      c.root.scale.setScalar(1e-4);
      for (const { cuts } of c.paws) cuts.visible = true;
    }
  }

  /** Out of a box at (x, y) (scene) that reached `reach` wu, the way he faces; `k`: how much of a box it was. */
  leap({ x, y, reach, facing, k }) {
    const c = this.cats.reduce((a, b) => (b.age < 0 || (a.age >= 0 && b.age > a.age) ? b : a));
    Object.assign(c, { age: 0, x, y, facing, size: reach * lerp(0.44, 0.52, k), life: LIFE * lerp(0.75, 1, k) });
  }

  step(p) {
    for (const c of this.cats) {
      if (c.age < 0) continue;
      if (++c.age >= c.life) {
        c.age = -1;
        c.root.visible = false;
        continue;
      }
      // It ends as sparks.
      const k = c.age / c.life;
      if (k < 0.4) continue;
      const color = c.uniforms.rim.value;
      for (let i = 0; i < 7; i++) {
        const a = Math.random() * PI * 2;
        const r = c.size * (0.5 + Math.random() * 1.1);
        p.emit(p.spark, { x: c.x + Math.cos(a) * r, y: c.y + c.size * 0.2 + Math.sin(a) * r * 0.8, z: 20, vx: Math.cos(a) * 1.4, vy: Math.sin(a) + 1.4, from: 1.6 + Math.random() * 2.6, to: 0.6, life: 20 + Math.random() * 26, color, drag: 0.96, gravity: -0.03, flutter: 0.14, rise: 3, fade: 0.8 });
      }
    }
  }

  draw(alpha, t) {
    for (const c of this.cats) {
      c.root.visible = c.age >= 0;
      if (c.age < 0) continue;
      const age = c.age + alpha;
      const k = age / c.life;
      const { root, face, jaw, eyes, paws, uniforms: u, mats } = c;
      // Out of the box, too big at first, and at whoever is looking.
      const out = clamp(age / 5, 0, 1);
      const big = age < 5 ? 1.16 * (1 - (1 - out) ** 3) : 1 + 0.16 * Math.exp(-(age - 5) * 0.35) * Math.cos((age - 5) * 0.7);
      const size = c.size * lerp(0.08, 1, big) * (1 + 0.1 * k);
      const f = c.facing;
      root.scale.setScalar(size);
      root.position.set(c.x + f * lerp(24, 10, out), c.y + c.size * lerp(0, 0.36, out), lerp(0, 34, out) - size * 0.35);
      root.rotation.set(lerp(0.5, 0.06, smooth(out)), f * lerp(0.9, 0.34, smooth(out)), f * -0.05 + 0.03 * Math.sin(age * 0.5));
      // Roars, and shakes with it.
      const roar = smooth(clamp((age - 1) / 5, 0, 1)) * (1 - 0.5 * smooth(clamp((k - 0.62) / 0.3, 0, 1)));
      jaw.rotation.x = 0.1 + 0.74 * roar + 0.05 * Math.sin(age * 2.1) * roar;
      jaw.position.y = -0.42 - 0.12 * roar;
      face.rotation.set(-0.2 * roar + 0.02 * Math.sin(age * 2.7), 0.03 * Math.sin(age * 1.9), 0);
      for (const e of eyes) e.scale.y = 1 - 0.25 * roar;
      // One paw across, and then the other.
      for (const { arm, cuts, s } of paws) {
        const lead = s === f ? 0 : 5;
        const w = clamp((age - 3 - lead) / 7, 0, 1);
        const swipe = w < 0.4 ? -smooth(w / 0.4) * 0.35 : lerp(-0.35, 1, smooth((w - 0.4) / 0.6));
        arm.position.set(s * lerp(1.75, 1.15, clamp(swipe, 0, 1)), lerp(0.5, -0.35, clamp(swipe, 0, 1)) - 0.2, lerp(0.1, 0.85, clamp(swipe + 0.35, 0, 1)));
        arm.rotation.set(lerp(-0.25, 0.7, clamp(swipe, 0, 1)), s * -0.3, s * lerp(-0.62, 0.5, clamp(swipe + 0.35, 0, 1)));
        arm.scale.setScalar(0.62 + 0.3 * out);
        const cutting = clamp((age - 6 - lead) / 4, 0, 1);
        const fading = clamp((age - 10 - lead) / 12, 0, 1);
        cuts.visible = cutting > 0 && fading < 1;
        // They follow the claws down.
        const turn = -0.3 + 0.75 * (1 - smooth(cutting));
        cuts.rotation.z = s > 0 ? turn : PI - turn;
        cuts.position.set(s * -0.35, -0.1, 0.4);
        cuts.children.forEach((m, i) => m.scale.setScalar((1.45 + i * 0.22) * (0.9 + 0.1 * cutting)));
      }
      mats.slash.opacity = clamp(1 - (age - 8) / 14, 0, 1);
      // Its eyes are the last of it to go.
      mats.tooth.opacity = 1 - smooth(clamp((k - 0.5) / 0.22, 0, 1));
      mats.iris.opacity = mats.pupil.opacity = 1 - smooth(clamp((k - 0.78) / 0.2, 0, 1));
      u.gone.value = smooth(clamp((k - 0.4) / 0.58, 0, 1));
      u.show.value = 1;
      u.time.value = t;
    }
  }
}
