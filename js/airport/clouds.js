// The clouds the jet climbs through: a layer of heaped-up cloud, lit through and through by the low
// sun, first a ceiling over the airfield, then all round, then a white sea far below. Each line of sight is
// followed through it (ray marching), in a picture a third of the size, which is then laid behind
// everything solid. Only while the jet is off the ground: before that it costs nothing. Cosmetic only.
import { seeded } from '../demolition/textures.js';

export const CLOUDS = {
  low: 760, // wu over the ground: the layer's underside
  sea: 900, // how thick it mostly is
  high: 4300, // and the highest tops of the towers in it
  from: 300, // no clouds before the jet's roof is so far up (at the gate it is at 240: gate.js)
  reach: 17000, // how far off they are still drawn
};
export const EYE = 160; // about how far over the jet's back the camera is

/** How deep in them the jet is, `up` wu off the ground: 0 to 1. */
export function inside(up) {
  const { low, sea } = CLOUDS;
  const t = Math.max(0, Math.min(1, (up - low + 120) / 260)) * Math.max(0, Math.min(1, (low + sea * 0.8 - up) / 260));
  return t * t * (3 - 2 * t);
}

/** What the clouds are heaped up of, in a block that repeats: soft noise (r), and round lumps, coarse (g) and fine (b). */
function lumps(THREE, size = 40) {
  const R = seeded(77);
  const cells = (n) => Array.from({ length: n * n * n }, () => [R(), R(), R()]);
  const wrap = (v, n) => ((v % n) + n) % n;
  // How far it is to the nearest of some points strewn about, one to a cell.
  const round = (n) => {
    const at = cells(n);
    return (x, y, z) => {
      const [px, py, pz] = [x * n, y * n, z * n];
      const [i, j, k] = [Math.floor(px), Math.floor(py), Math.floor(pz)];
      let best = 9;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const p = at[(wrap(i + a, n) * n + wrap(j + b, n)) * n + wrap(k + c, n)];
        const dx = i + a + p[0] - px;
        const dy = j + b + p[1] - py;
        const dz = k + c + p[2] - pz;
        best = Math.min(best, dx * dx + dy * dy + dz * dz);
      }
      return Math.max(0, 1 - Math.sqrt(best));
    };
  };
  const smooth = (n) => {
    const at = Array.from({ length: n * n * n }, () => R());
    const get = (i, j, k) => at[(wrap(i, n) * n + wrap(j, n)) * n + wrap(k, n)];
    const s = (t) => t * t * (3 - 2 * t);
    return (x, y, z) => {
      const [px, py, pz] = [x * n, y * n, z * n];
      const [i, j, k] = [Math.floor(px), Math.floor(py), Math.floor(pz)];
      const [u, v, w] = [s(px - i), s(py - j), s(pz - k)];
      const row = (b, c) => get(i, b, c) * (1 - u) + get(i + 1, b, c) * u;
      return (row(j, k) * (1 - v) + row(j + 1, k) * v) * (1 - w) + (row(j, k + 1) * (1 - v) + row(j + 1, k + 1) * v) * w;
    };
  };
  const [n1, n2] = [smooth(4), smooth(9)];
  const [w1, w2, w3] = [round(4), round(8), round(14)];
  const data = new Uint8Array(size * size * size * 4);
  let o = 0;
  for (let k = 0; k < size; k++) for (let j = 0; j < size; j++) for (let i = 0; i < size; i++, o += 4) {
    const [x, y, z] = [(i + 0.5) / size, (j + 0.5) / size, (k + 0.5) / size];
    data[o] = 255 * (0.65 * n1(x, y, z) + 0.35 * n2(x, y, z));
    data[o + 1] = 255 * (0.7 * w1(x, y, z) + 0.3 * w2(x, y, z));
    data[o + 2] = 255 * (0.55 * w2(x, y, z) + 0.45 * w3(x, y, z));
    data[o + 3] = 255;
  }
  const map = new THREE.Data3DTexture(data, size, size, size);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.wrapS = map.wrapT = map.wrapR = THREE.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}

const marched = `
  precision highp sampler3D;
  uniform sampler3D lumps;
  uniform vec3 eye, toSun, sunlight, skylight, shade, mid, horizon, glow, sunDir;
  uniform mat4 unproject; // from the picture to where it looks
  uniform float gone, up, calm, beyond; // calm: how thick the layer is as a whole, coming in as the jet leaves the ground
  uniform int taps;
  varying vec2 vUv;
  const float LOW = ${CLOUDS.low.toFixed(1)}, HIGH = ${CLOUDS.high.toFixed(1)}, REACH = ${CLOUDS.reach.toFixed(1)};

  // (Heights are over the ground; along, the clouds stay where they are and we go by.)
  // Mostly a sea with a low swell, and here and there a tower heaped up out of it: how thick it is at p.
  float topAt(vec3 p) {
    vec2 wide = texture(lumps, vec3(p.x * 0.000074, 0.31, p.z * 0.000083)).rg;
    float heap = smoothstep(0.40, 0.66, wide.r * 0.55 + wide.g * 0.45);
    return mix(${CLOUDS.sea.toFixed(1)}, HIGH - LOW, heap * heap);
  }
  // How far into cloud p is, 0 or less where there is none.
  float body(vec3 p, float top) {
    float h = p.y - LOW;
    float y = h / top;
    if (h <= 0.0 || y >= 1.0) return 0.0;
    vec2 q = texture(lumps, vec3(p.x, p.y * 1.1, p.z) * 0.00036).rg;
    float d = q.g * 0.78 + q.r * 0.42 - mix(0.3, 0.98, y * y * (0.6 + 0.4 * y));
    return d * smoothstep(0.0, 130.0, h) - (1.0 - calm) * 0.4;
  }
  // ...and how thick it is there, its fringes picked out.
  float fringed(vec3 p, float d) {
    vec2 e = texture(lumps, vec3(p.x, p.y, p.z) * 0.00125 + 0.4).gb;
    d -= ((1.0 - e.y) * 0.24 + (1.0 - e.x) * 0.14) * (1.0 - min(1.0, d * 1.3));
    return clamp(d * 4.5, 0.0, 1.0);
  }

  float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

  void main() {
    vec4 a = unproject * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    vec3 way = normalize(a.xyz / a.w - eye);
    vec3 from = vec3(eye.x + gone, eye.y + up, eye.z);
    // In where the line of sight comes into the layer, and out where it leaves it.
    float t0 = beyond, t1 = REACH;
    float ta = (LOW - from.y) / way.y, tb = (HIGH - from.y) / way.y;
    if (abs(way.y) < 1e-4) { ta = from.y > LOW && from.y < HIGH ? -1.0 : 1e9; tb = 1e9; }
    t0 = max(t0, min(ta, tb));
    t1 = min(t1, max(ta, tb));
    vec3 sum = vec3(0.0);
    float through = 1.0;
    if (t1 > t0) {
      float mu = max(0.0, dot(way, toSun));
      // Forward through the thin edges, a little back off the faces.
      float phase = 0.32 + 0.6 * pow(0.5 + 0.5 * mu, 6.0) + 1.6 * pow(mu, 30.0);
      // Far off they are the colour of the sky at the horizon behind them (../demolition/city.js).
      float side = pow(max(dot(normalize(way.xz), normalize(sunDir.xz)), 0.0), 5.0), near = max(dot(way, sunDir), 0.0);
      vec3 haze = mix(mix(mid, horizon, 0.42), horizon, side) + glow * (pow(near, 60.0) * 0.7 + pow(near, 9.0) * 0.3);
      float t = t0;
      float k = dither(gl_FragCoord.xy);
      bool within = false;
      int clear_ = 0;
      float big = max(70.0, t * 0.055);
      t += big * k;
      for (int i = 0; i < taps; i++) {
        if (t > t1) break;
        vec3 p = from + way * t;
        big = max(70.0, t * 0.055);
        if (!within) {
          // Long strides until there is some...
          if (body(p, topAt(p)) > 0.0) { within = true; clear_ = 0; t -= big * 0.72; }
          else t += big;
          continue;
        }
        // ...then short ones through it.
        float dt = big * 0.36;
        float top = topAt(p);
        float d = body(p, top);
        if (d > 0.0) d = fringed(p, d);
        if (d <= 0.004) {
          if (++clear_ > 4) within = false;
          t += dt;
          continue;
        }
        clear_ = 0;
        // Thinner close by, so that you can see there is something in there.
        float thick = d * dt * 0.0105 * (0.22 + 0.78 * smoothstep(700.0, 3200.0, t)) * (1.0 - smoothstep(REACH * 0.7, REACH, t));
        // How much cloud there is between here and the sun: a look at two places on the way, and the rest by how deep down it is.
        float s = clamp(body(p + toSun * 130.0, top) * 4.5, 0.0, 1.0) * 0.9 + clamp(body(p + toSun * 620.0, top) * 4.5, 0.0, 1.0) * 1.6 + max(0.0, 0.7 - (p.y - LOW) / top) * 0.8;
        float h = clamp((p.y - LOW) / 1500.0, 0.0, 1.0);
        vec3 light = sunlight * phase * (exp(-s * 1.7) + 0.09 * exp(-s * 0.35)) * (0.45 + 0.55 * smoothstep(0.0, 0.35, d));
        light += mix(shade, skylight, 0.1 + 0.9 * h) * (1.0 - 0.55 * d);
        light = mix(haze, light, exp(-t * t * 1.1e-8));
        float held = exp(-thick);
        sum += through * (1.0 - held) * light;
        through *= held;
        if (through < 0.015) { through = 0.0; break; }
        t += dt;
      }
    }
    gl_FragColor = vec4(sum, 1.0 - through);
  }`;

// The grain of the few samples, evened out.
const evened = `
  uniform sampler2D map;
  uniform vec2 texel;
  uniform float share; // how much of the picture was used, across and up
  varying vec2 vUv;
  void main() {
    vec4 sum = vec4(0.0);
    vec2 at = vUv * share, most = vec2(share) - texel * 0.5;
    for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) sum += texture2D(map, min(at + texel * (vec2(float(i), float(j)) - 1.5), most));
    gl_FragColor = sum / 16.0;
  }`;

// Shreds of it that go by close at hand, on a few sheets about the fight.
const shreds = `
  precision highp sampler3D;
  uniform sampler3D lumps;
  uniform sampler2D depth;
  uniform vec4 frame; // 1 / width, 1 / height, near, far
  uniform vec3 tone, bright;
  uniform float gone, up, much, seed;
  varying vec3 vW;
  varying float vAway;
  void main() {
    vec2 p = vec2(vW.x + gone, vW.y + up);
    float n = texture(lumps, vec3(p.x * 0.00016, p.y * 0.0009, seed)).r * 0.62 + texture(lumps, vec3(p.x * 0.0005 + 0.3, p.y * 0.0021, seed + 0.4)).r * 0.38;
    float z = texture2D(depth, gl_FragCoord.xy * frame.xy).x * 2.0 - 1.0;
    float d = 2.0 * frame.z * frame.w / (frame.w + frame.z - z * (frame.w - frame.z));
    float a = smoothstep(0.47, 0.72, n) * much * clamp((d - vAway) / 90.0, 0.0, 1.0);
    if (a < 0.004) discard;
    gl_FragColor = vec4(mix(tone, bright, smoothstep(0.5, 0.75, n)) * a, a);
  }`;

const FLAT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export class Clouds {
  /** `scene`: they are laid in it, behind all there is. `sky`: the backdrop's uniforms (city.js). */
  constructor(THREE, scene, sky) {
    this.THREE = THREE;
    const target = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.raw = target();
    this.done = target();
    const v3 = () => ({ value: new THREE.Vector3() });
    this.u = {
      lumps: { value: lumps(THREE) }, eye: v3(), toSun: v3(), sunlight: v3(), skylight: v3(), shade: v3(), beyond: { value: 420 },
      mid: sky.mid, horizon: sky.horizon, glow: sky.glow, sunDir: sky.sunDir,
      unproject: { value: new THREE.Matrix4() }, gone: { value: 0 }, up: { value: 0 }, calm: { value: 0 }, taps: { value: 32 },
    };
    const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: FLAT, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    this.march = pass(marched, this.u);
    this.even = pass(evened, { map: { value: this.raw.texture }, texel: { value: new THREE.Vector2() }, share: { value: 1 } });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.march);
    this.quad.frustumCulled = false;
    this.flat = new THREE.Camera();
    // Laid over the sky, and under everything else, as far off as can be. (How wet the floor is, the picture's alpha, stays as it was.)
    this.sheet = new THREE.Mesh(this.quad.geometry, new THREE.ShaderMaterial({
      uniforms: { map: { value: this.done.texture } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.99999, 1.0); }',
      fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main() { gl_FragColor = texture2D(map, vUv); }',
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }));
    this.sheet.frustumCulled = false;
    this.sheet.renderOrder = -3;
    this.sheet.visible = false;
    scene.add(this.sheet);
    this.tones = { tone: v3(), bright: v3() };
    this.shreds = [];
  }

  /** The shreds, in with the smoke (`haze`, whose uniforms `shared` are: particles.js). */
  near(haze, shared) {
    const { THREE, u } = this;
    this.shreds = [[-230, 0.55], [-120, 0.46], [215, 0.12]].map(([z, most], i) => {
      const much = { value: 0 };
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3200, 1800), new THREE.ShaderMaterial({
        uniforms: { lumps: u.lumps, gone: u.gone, up: u.up, ...this.tones, much, seed: { value: 0.13 + i * 0.29 }, depth: shared.depth, frame: shared.frame },
        vertexShader: 'varying vec3 vW; varying float vAway; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 v = viewMatrix * w; vAway = -v.z; gl_Position = projectionMatrix * v; }',
        fragmentShader: shreds, transparent: true, depthTest: false, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      }));
      m.frustumCulled = false;
      m.visible = false;
      m.renderOrder = i < 2 ? -2 : 5;
      m.position.z = z;
      m.userData = { much, most };
      haze.add(m);
      return m;
    });
  }

  /** `detail`: how good a picture, 0 to 2, `w` × `h` dots. */
  resize(w, h, detail) {
    const k = [0.2, 0.26, 0.32][detail];
    this.raw.setSize(Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k)));
    this.done.setSize(this.raw.width, this.raw.height);
    this.even.uniforms.texel.value.set(1 / this.raw.width, 1 / this.raw.height);
    this.u.taps.value = [32, 50, 66][detail];
  }

  /** Before the scene is drawn. `light`: morningLight(); `sunDir`: where the sun stands in the sky; `gone`: how far the jet has come, `up`: how far over the ground y = 0 is. */
  draw(renderer, camera, { light, sunDir, gone, up }) {
    this.sheet.visible = up > CLOUDS.from;
    const deep = this.sheet.visible ? Math.max(inside(up + EYE), 0.5 * inside(up + EYE - 700)) : 0;
    for (const m of this.shreds) {
      m.visible = deep > 0.02;
      m.userData.much.value = deep * m.userData.most;
      m.position.x = camera.position.x;
      m.position.y = camera.position.y;
    }
    if (!this.sheet.visible) return;
    const { u } = this;
    u.eye.value.copy(camera.position);
    u.unproject.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    u.gone.value = gone;
    u.up.value = up;
    u.calm.value = Math.min(1, (up - CLOUDS.from) / 340);
    // It lights them from low down, but never quite level, or they would all lie in each other's shadow.
    u.toSun.value.copy(sunDir);
    u.toSun.value.y = Math.max(u.toSun.value.y, 0.16);
    u.toSun.value.normalize();
    const set = (into, rgb, k) => into.value.set(rgb[0] * k, rgb[1] * k, rgb[2] * k);
    set(u.sunlight, light.back, light.backPower * 0.62);
    set(u.skylight, light.sky, light.ambient * 0.42);
    set(u.shade, light.hazeCool, 0.24);
    const { tone, bright } = this.tones;
    tone.value.copy(u.shade.value).multiplyScalar(1.5).addScaledVector(u.skylight.value, 0.4);
    bright.value.copy(u.skylight.value).multiplyScalar(0.75).addScaledVector(u.sunlight.value, 0.17);
    u.beyond.value = Math.max(420, camera.position.z + 60);
    // In the thick of them there is nothing sharp to be seen, and every line of sight is a long one: fewer dots will do.
    const share = 1 - 0.36 * inside(up + EYE);
    this.even.uniforms.share.value = share;
    this.raw.viewport.set(0, 0, Math.round(this.raw.width * share), Math.round(this.raw.height * share));
    this.pass(renderer, this.march, this.raw);
    this.pass(renderer, this.even, this.done);
  }

  /** All of it once, into a corner (../demolition/warm.js). `smoke` draws the smoke's own picture. */
  warm(renderer, smoke) {
    this.raw.scissor.set(0, 0, 4, 4);
    this.raw.scissorTest = true;
    this.pass(renderer, this.march, this.raw);
    this.raw.scissorTest = false;
    this.pass(renderer, this.even, this.done);
    for (const m of this.shreds) m.visible = true;
    smoke();
    for (const m of this.shreds) m.visible = false;
  }

  pass(renderer, material, target) {
    this.quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(this.quad, this.flat);
    renderer.setRenderTarget(null);
  }
}
