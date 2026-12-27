// The storm as it is seen (storm.js says how strong it is): rain that hangs about wherever the camera
// looks, crowns of water where it lands on the floor, drips off the floor's edge, and lightning. The
// graphics card works it all out from the time, so it costs next to nothing a step. It is drawn with
// the smoke, in the picture half the size that post.js lays over the fight. Cosmetic only.
import { SITE } from './site.js';
import { seeded } from './textures.js';
import { glare, gust, lastStrike, thunderAfter, weather } from './storm.js';

const BOX = [2600, 1500]; // wu across and up: the block of rain that is repeated for ever
const DEPTH = [-620, 250]; // from the furthest to the nearest of it
const FALL = 23; // wu a step
const SLANT = 10; // and across, in the strongest wind
const MANY = { rain: [1600, 3800, 7000], splashes: [220, 520, 900], drips: [30, 60, 110] }; // by how good a picture it is (0..2)
const FLOOR = { back: -112, front: 66 }; // the depth of the floor that is rained on
const EDGE = SITE.deck.count; // slabs

const COMMON = `
  attribute vec4 iSeed;
  uniform float time, flash;
  uniform float across; // how big a dot of the picture is a wu away
  uniform vec4 bankAt[2]; // the floodlights, and how far they carry
  uniform vec3 bankLight[2];
  uniform vec3 skylight;
  uniform float slabs[${EDGE}]; // which of the deck's are still there
  varying vec2 vUv;
  varying vec3 vLight;
  varying float vAway;
  // Water shows by the light that comes through it from behind: in the beams of the floodlights, most of all.
  vec3 lit(vec3 w) {
    vec3 c = skylight + vec3(0.62, 0.76, 1.0) * flash * 1.6;
    for (int i = 0; i < 2; i++) {
      vec3 off = w - bankAt[i].xyz;
      float d = length(off);
      float beam = smoothstep(0.55, 0.97, dot(off / max(d, 1.0), normalize(vec3(0.0, -40.0, 40.0) - bankAt[i].xyz)));
      c += bankLight[i] * (0.12 + beam) / (1.0 + d * d / (bankAt[i].w * bankAt[i].w));
    }
    return c;
  }
  bool slabAt(float x) {
    float n = floor((x - ${SITE.deck.left.toFixed(1)}) / ${SITE.deck.width.toFixed(1)});
    return n >= 0.0 && n < ${EDGE}.0 && slabs[int(n)] > 0.5;
  }
  float rand(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  const vec4 NOWHERE = vec4(0.0, 0.0, -2.0, 1.0);
  // A streak from w along way (a unit), long_ wu: never so narrow that it would come out as steps.
  vec4 streak(vec3 w, vec3 way, float long_, float wide, out float thin) {
    vec4 a = viewMatrix * vec4(w, 1.0);
    vec3 along = (viewMatrix * vec4(way, 0.0)).xyz;
    float broad = max(wide, 2.2 * -a.z * across);
    thin = wide / broad;
    vec3 side = normalize(cross(along, vec3(0.0, 0.0, 1.0)));
    a.xyz += along * position.y * long_ + side * position.x * broad;
    vAway = -a.z;
    return projectionMatrix * a;
  }`;

const RAIN = `
  ${COMMON}
  uniform vec2 gone, slant;
  uniform vec3 at;
  void main() {
    vUv = uv;
    float quick = 0.8 + 0.4 * iSeed.w;
    float which = fract(iSeed.w * 57.31); // most of it is faint, a drop here and there catches the light
    vec2 box = vec2(${BOX.map((v) => v.toFixed(1)).join(', ')});
    vec2 p = mod(iSeed.xy * box + gone * quick - at.xy + box * 0.5, box) - box * 0.5 + at.xy;
    vec3 w = vec3(p, mix(${DEPTH[0].toFixed(1)}, ${DEPTH[1].toFixed(1)}, iSeed.z));
    // None of it falls under the floor.
    if (w.y < 0.0 && w.z > ${(FLOOR.back - 14).toFixed(1)} && w.z < ${(FLOOR.front + 6).toFixed(1)} && slabAt(w.x)) { gl_Position = NOWHERE; return; }
    float thin;
    vec2 way = slant * quick;
    gl_Position = streak(w, vec3(normalize(way), 0.0), length(way) * (1.4 + 1.6 * fract(which * 7.7)), 0.8 + 0.5 * which, thin);
    vLight = lit(w) * thin * (0.05 + 0.34 * which * which * which * which) * smoothstep(90.0, 420.0, vAway);
  }`;

const DRIPS = `
  ${COMMON}
  void main() {
    vUv = uv;
    float every = 46.0 + 70.0 * iSeed.w;
    float turn = time / every + iSeed.z * 9.0;
    float x = mix(${SITE.deck.left.toFixed(1)}, ${(SITE.deck.left + SITE.deck.count * SITE.deck.width).toFixed(1)}, iSeed.x) + 5.0 * (rand(vec2(floor(turn), iSeed.y)) - 0.5);
    float age = fract(turn) * every - 14.0 * iSeed.y; // it hangs on for a bit first
    float y = -${(SITE.deck.thick + 2).toFixed(1)} - 0.42 * age * age * 0.5;
    if (age < 0.0 || y < -${(SITE.base.top + 20).toFixed(1)} || !slabAt(x)) { gl_Position = NOWHERE; return; }
    float thin;
    vec3 w = vec3(x, y, iSeed.y > 0.3 ? 71.0 : 40.0 * iSeed.y);
    gl_Position = streak(w, vec3(0.0, -1.0, 0.0), 3.0 + 0.8 * age, 0.9, thin);
    vLight = lit(w) * thin * 0.55;
  }`;

const FALLING = `
  varying vec2 vUv;
  varying vec3 vLight;
  void main() {
    // Brightest in the middle, gone at either end.
    float a = clear_(10.0) * smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.5, vUv.y) * smoothstep(0.5, 0.0, abs(vUv.x - 0.5)) * 1.7;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vLight * a, 0.0);
  }`;

const SPLASHES = `
  ${COMMON}
  varying float vOld, vLot;
  void main() {
    vUv = uv;
    vLot = iSeed.x * 2.0 - 1.0;
    float every = 9.0 + 6.0 * iSeed.w;
    float turn = time / every + iSeed.z * 7.0;
    float n = floor(turn);
    vOld = fract(turn);
    float x = mix(-${(-SITE.deck.left + 40).toFixed(1)}, ${(-SITE.deck.left + 40).toFixed(1)}, rand(vec2(n * 0.137 + iSeed.x, iSeed.y)));
    float z = mix(${FLOOR.back.toFixed(1)}, ${FLOOR.front.toFixed(1)}, rand(vec2(iSeed.y + n * 0.071, iSeed.x)));
    float y = 0.0;
    if (!slabAt(x)) {
      y = -${SITE.base.top.toFixed(1)};
      if (abs(x) > ${SITE.base.right.toFixed(1)}) { gl_Position = NOWHERE; return; }
    }
    vec3 w = vec3(x, y, z);
    float big = 0.35 + 0.75 * iSeed.w * iSeed.w * iSeed.w;
    vec4 a = viewMatrix * vec4(w, 1.0);
    a.xy += vec2(position.x * (5.0 + 11.0 * vOld), (position.y + 0.5) * (9.0 - 4.0 * vOld)) * big;
    vAway = -a.z - 6.0;
    gl_Position = projectionMatrix * a;
    vLight = lit(w) * 0.27 * smoothstep(3200.0, 700.0, vAway);
  }`;

const CROWN = `
  varying vec2 vUv;
  varying vec3 vLight;
  varying float vOld, vLot;
  void main() {
    // Two sprays leaning out from where it hit, and a last bit of mist over the middle.
    float u = abs(vUv.x - 0.5) * 2.0;
    float lean = (vUv.x > 0.5 ? 1.0 : -1.0) * vLot;
    float spray = smoothstep(0.34, 0.0, abs(u - 0.2 - (0.5 + 0.3 * lean) * vUv.y)) * smoothstep(1.0 - 0.3 * lean, 0.1, vUv.y) * 0.8;
    float foot = smoothstep(0.45, 0.0, vUv.y) * smoothstep(1.0, 0.1, u) * 0.7;
    float a = (spray + foot) * (1.0 - vOld) * smoothstep(0.0, 0.12, vUv.y + 0.06) * clear_(6.0);
    if (a < 0.01) discard;
    gl_FragColor = vec4(vLight * a, 0.0);
  }`;

const BOLT = `
  attribute vec3 iFrom, iTo;
  attribute float iThick;
  uniform float broad; // how wide its glow is, as a share of how far off it is
  varying vec2 vUv;
  varying float vAway, vThick;
  void main() {
    vec4 a = viewMatrix * vec4(iFrom, 1.0);
    vec4 b = viewMatrix * vec4(iTo, 1.0);
    vec2 along = normalize(b.xy - a.xy + vec2(1e-3, 0.0));
    float half_ = -a.z * broad;
    // (Its ends run past the joints, so that no gap shows at a corner.)
    vec4 p = mix(a, b, position.y + 0.5);
    p.xy += along * position.y * half_ * 0.12 + vec2(along.y, -along.x) * position.x * half_ * 2.0;
    vUv = vec2(position.x * 2.0, position.y);
    vAway = -p.z;
    vThick = iThick;
    gl_Position = projectionMatrix * p;
  }`;
const BOLT_LIGHT = `
  uniform float power;
  varying vec2 vUv;
  varying float vThick;
  void main() {
    float u = abs(vUv.x);
    float core = smoothstep(0.1 * vThick + 0.03, 0.0, u);
    float glow = pow(max(0.0, 1.0 - u), 3.0) * 0.16 * vThick;
    vec3 c = (vec3(0.8, 0.88, 1.0) * core * 14.0 + vec3(0.35, 0.5, 1.0) * glow * 3.0) * power * clear_(30.0);
    if (c.b < 0.004) discard;
    gl_FragColor = vec4(c, 0.0);
  }`;

const SEEN = `
  uniform sampler2D depth;
  uniform vec4 frame; // 1 / width, 1 / height, near, far
  varying float vAway;
  float clear_(float soft) {
    float z = texture2D(depth, gl_FragCoord.xy * frame.xy).x * 2.0 - 1.0;
    float d = 2.0 * frame.z * frame.w / (frame.w + frame.z - z * (frame.w - frame.z));
    return clamp((d - vAway) / soft, 0.0, 1.0);
  }`;

const JOINTS = 240; // of a bolt, its branches and all
const rand = (a, b) => a + Math.random() * (b - a);

/** The corners of a bolt from `a` to `b`, ragged, with branches that peter out: [from, to, how thick] each. */
export function boltPath(a, b, seed) {
  const R = seeded(seed);
  const out = [];
  const run = (from, to, depth, thick) => {
    let line = [from, to];
    let off = Math.sqrt((to[0] - from[0]) ** 2 + (to[1] - from[1]) ** 2) * 0.13;
    for (let k = 0; k < depth; k++) {
      line = line.flatMap((p, i) => {
        if (!i) return [p];
        const q = line[i - 1];
        return [[(p[0] + q[0]) / 2 + (R() - 0.5) * 2 * off, (p[1] + q[1]) / 2 + (R() - 0.5) * 0.9 * off, (p[2] + q[2]) / 2], p];
      });
      off *= 0.54;
    }
    for (let i = 1; i < line.length; i++) {
      const k = i / line.length;
      out.push([line[i - 1], line[i], thick * (thick < 1 ? 1 - 0.8 * k : 1)]);
      if (thick === 1 && k > 0.1 && k < 0.8 && R() < 0.17) {
        const p = line[i];
        const lean = (R() - 0.5) * 1.5 + Math.sign(R() - 0.5) * 0.4;
        const len = (from[1] - to[1]) * (0.12 + 0.2 * R());
        run(p, [p[0] + lean * len, p[1] - len, p[2]], 4, 0.5);
      }
    }
  };
  run(a, b, 6, 1);
  return out.slice(0, JOINTS);
}

export class Storm {
  /** Into the scene the smoke is drawn from. `particles`: particles.js's; `calm`: whoever watches asked for less motion. */
  constructor(THREE, particles, calm = false) {
    const { haze, shared } = particles;
    this.particles = particles;
    this.calm = calm;
    this.u = {
      time: { value: 0 }, flash: { value: 0 }, across: { value: 0 },
      bankAt: { value: [new THREE.Vector4(), new THREE.Vector4()] }, bankLight: { value: [new THREE.Color(0), new THREE.Color(0)] },
      skylight: { value: new THREE.Color(0) }, slabs: { value: new Array(EDGE).fill(1) },
      gone: { value: new THREE.Vector2() }, slant: { value: new THREE.Vector2(0, -FALL) }, at: { value: new THREE.Vector3() },
      depth: shared.depth, frame: shared.frame,
    };
    const R = seeded(8);
    const plane = new THREE.PlaneGeometry(1, 1);
    const make = (vertexShader, fragmentShader, n, attributes, uniforms = this.u) => {
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = plane.index;
      geo.setAttribute('position', plane.attributes.position);
      geo.setAttribute('uv', plane.attributes.uv);
      for (const [name, size] of Object.entries(attributes)) geo.setAttribute(name, new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * size }, R), size));
      const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms, vertexShader, fragmentShader: SEEN + fragmentShader, transparent: true, depthTest: false, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      }));
      mesh.frustumCulled = false;
      mesh.renderOrder = 7;
      mesh.visible = false;
      haze.add(mesh);
      return mesh;
    };
    const seed = { iSeed: 4 };
    this.rain = make(RAIN, FALLING, MANY.rain[2], seed);
    this.splashes = make(SPLASHES, CROWN, MANY.splashes[2], seed);
    this.drips = make(DRIPS, FALLING, MANY.drips[2], seed);
    this.bolt = make(BOLT, BOLT_LIGHT, JOINTS, { iFrom: 3, iTo: 3, iThick: 1 }, { depth: shared.depth, frame: shared.frame, power: { value: 0 }, broad: { value: 0.02 } });
    this.bolt.renderOrder = 4; // behind the smoke
    this.reset();
  }

  reset() {
    this.now = weather(0, 9999);
    this.time = 0;
    this.wind = 0; // how hard it blows just now, 0 to about 1.4
    this.struck = -1; // which flash of lightning was the last
    this.age = 9999; // steps since it
    this.side = 0;
    this.power = 1;
    this.thunder = 0; // on this step: how loud (main.js plays the sound)
    this.due = []; // [steps to go, how loud]
    this.gone = [0, 0]; // how far the rain has been carried
    this.last = [0, 0];
  }

  /** One simulation step. */
  step(game) {
    // The clock stops with the match; the storm doesn't.
    const clock = game.clock + (game.phase === 'over' ? game.frame - game.overFrame : 0);
    const finale = game.stage.times.jib;
    this.now = weather(clock, finale);
    this.time++;
    this.wind = this.now.wind * gust(this.time);
    this.last = this.gone;
    this.gone = [this.gone[0] + SLANT * this.wind, this.gone[1] - FALL];
    this.age++;
    this.thunder = 0;
    this.due = this.due.filter((d) => {
      if (--d[0] > 0) return true;
      this.thunder = Math.max(this.thunder, d[1]);
      return false;
    });
    this.blow(game);
    const s = lastStrike(clock, finale);
    if (s && s.n !== this.struck) {
      this.struck = s.n;
      if (clock - s.at < 4) {
        const x = s.side * 2600;
        const z = -5400 + 1300 * (1 - s.far);
        this.flash({ side: s.side, power: 0.55 + 0.45 * (1 - s.far), seed: 100 + s.n, from: [x + 500 * (s.far - 0.5), 3300, z], to: [x, 120, z], broad: 0.017 + 0.008 * (1 - s.far) });
        this.due.push([thunderAfter(s.far), 0.35 + 0.4 * (1 - s.far)]);
      }
    }
  }

  /** What the wind takes with it: dust off the floor while that is dry, then sheets of spray; and water off everybody. */
  blow(game) {
    const { particles: p, wind } = this;
    const { rain, soak } = this.now;
    p.wet = soak;
    p.smoke.shove += 0.9 * wind;
    const { deck } = SITE;
    const x = deck.left + Math.random() * deck.count * deck.width;
    const floor = game.site.deck[Math.floor((x - deck.left) / deck.width)] > 0;
    if (floor && soak < 0.3 && Math.random() < (wind - 0.3) * 0.5) {
      p.emit(p.smoke, { x, y: rand(3, 9), z: rand(-90, 50), vx: 6 * wind, vy: rand(0, 0.5), from: 10, to: rand(34, 60), life: rand(34, 56), alpha: 0.2, color: p.colours.dust, drag: 0.99, gravity: -0.006, rise: 10 });
    }
    if (floor && Math.random() < rain * wind * 0.34) {
      p.emit(p.smoke, { x, y: rand(2, 10), z: rand(-100, 60), vx: 8 * wind, vy: rand(0, 0.4), from: rand(16, 26), to: rand(60, 110), life: rand(30, 52), alpha: rand(0.06, 0.13), color: p.colours.mist, drag: 0.995, rise: 9 });
    }
    if (rain < 0.2) return;
    for (const f of game.fighters) {
      if (f.out || f.swallowed) continue;
      const fast = Math.min(1, Math.sqrt(f.vx * f.vx + f.vy * f.vy) / 16);
      if (Math.random() < 0.4 * rain) p.spray(f.x + rand(-0.4, 0.4) * f.p.ecbWidth, -f.y + f.p.ecbHeight * rand(0.86, 1), 1, 2.2, { spread: 1 });
      // It streams off whoever is thrown about.
      if (fast > 0.5 && Math.random() < fast * soak) p.spray(f.x, -f.y + f.p.ecbHeight * rand(0.2, 0.9), 2, 3 * fast, { dir: Math.atan2(f.vy, -f.vx), spread: 0.7 });
    }
  }

  /** Lightning, from `from` to `to`. `side`: where in the sky it is, -1 to 1. */
  flash({ side, power, seed, from, to, broad }) {
    this.age = 0;
    this.side = side;
    this.power = power;
    const { iFrom, iTo, iThick } = this.bolt.geometry.attributes;
    const path = boltPath(from, to, seed);
    path.forEach(([a, b, thick], i) => {
      iFrom.setXYZ(i, ...a);
      iTo.setXYZ(i, ...b);
      iThick.setX(i, thick);
    });
    for (const a of [iFrom, iTo, iThick]) a.needsUpdate = true;
    this.bolt.geometry.instanceCount = path.length;
    this.bolt.material.uniforms.broad.value = broad;
  }

  /** Something here on the site is struck, at (x, y) (scene): a bolt of its own, and the crack at once. */
  strike(x, y, seed = 7) {
    this.flash({ side: -0.4, power: 1, seed, from: [x + 260, 2100, -420], to: [x, y, -20], broad: 0.02 });
    this.due.push([1, 1]);
  }

  /** How bright the sky is with lightning, `alpha` through this step: 0 to 1. */
  glare(alpha = 1) {
    return glare(this.age - 1 + alpha, this.calm) * this.power;
  }

  /** What the light on the site needs to know of it (world.update). */
  light(alpha = 1) {
    return { ...this.now, flash: this.glare(alpha), side: this.side };
  }

  /** `detail`: how good a picture, 0 to 2. `lamps`: the two banks of floodlights, `skylight`: [r, g, b]. */
  draw(alpha, camera, { detail, lamps, skylight, slabs }) {
    const { u } = this;
    const k = this.now.rain;
    const share = (mesh, many, on) => {
      mesh.visible = on > 0.01;
      mesh.geometry.instanceCount = Math.round(many[detail] * on);
    };
    share(this.rain, MANY.rain, k);
    share(this.splashes, MANY.splashes, k * k);
    share(this.drips, MANY.drips, Math.max(k, this.now.soak));
    const flash = this.glare(alpha);
    this.bolt.visible = flash > 0.02 && this.age < 26 && !this.calm;
    this.bolt.material.uniforms.power.value = flash;
    if (!this.rain.visible) return;
    u.time.value = this.time - 1 + alpha;
    u.flash.value = flash;
    u.gone.value.set(this.last[0] + (this.gone[0] - this.last[0]) * alpha, this.last[1] + (this.gone[1] - this.last[1]) * alpha);
    u.slant.value.set(SLANT * this.wind, -FALL);
    u.across.value = (2 / camera.projectionMatrix.elements[5]) * u.frame.value.y;
    lamps.forEach((l, i) => {
      u.bankAt.value[i].set(...l.at, 420);
      u.bankLight.value[i].copy(l.light).multiplyScalar(l.power * 0.0062);
    });
    u.skylight.value.setRGB(...skylight);
    slabs.forEach((hp, i) => (u.slabs.value[i] = hp > 0 ? 1 : 0));
    // The middle of what the camera sees, a little behind the fight.
    const e = camera.matrixWorld.elements;
    const t = (camera.position.z + 150) / Math.max(0.2, e[10]);
    u.at.value.set(camera.position.x - e[8] * t, camera.position.y - e[9] * t, 0);
  }
}
