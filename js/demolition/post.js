// The finishing pass: the scene is drawn in HDR, then soft shadow where things meet (ambient
// occlusion), reflections in the wet concrete, a soft blur on the far distance, light shafts from the
// low sun, the haze in the air (air.js), smoke and fire (smoke.js, drawn half size), bloom, film tone
// mapping, grade, vignette and the ripple off an explosion are laid over it. The scene's alpha channel
// says how much of a mirror each point is: 1 none, 0 all (wet() in textures.js); anything see-through
// drawn on top pushes it back to 1.
import { AIR_AT, LAMPS, driftMap, evened, haze } from './air.js';
import { RAIN, RAIN_TIME, RINGS } from './textures.js';

const quad = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

// 13-tap downsample: smooth, without flickering on small bright things.
const down = `
  uniform sampler2D map, over;
  uniform vec2 texel;
  uniform float threshold, laid;
  varying vec2 vUv;
  vec3 at(float x, float y) { return texture2D(map, vUv + texel * vec2(x, y)).rgb; }
  void main() {
    vec3 c = at(0.0, 0.0) * 0.125;
    c += (at(-1.0, 1.0) + at(1.0, 1.0) + at(-1.0, -1.0) + at(1.0, -1.0)) * 0.125;
    c += (at(-2.0, 2.0) + at(2.0, 2.0) + at(-2.0, -2.0) + at(2.0, -2.0)) * 0.03125;
    c += (at(0.0, 2.0) + at(-2.0, 0.0) + at(2.0, 0.0) + at(0.0, -2.0)) * 0.0625;
    if (laid > 0.0) { // (the smoke and fire over it)
      vec4 m = texture2D(over, vUv);
      c = c * (1.0 - m.a) + m.rgb;
    }
    if (threshold > 0.0) {
      float bright = max(c.r, max(c.g, c.b));
      float soft = clamp(bright - threshold + 0.4, 0.0, 0.8);
      soft = soft * soft / 1.6;
      c *= max(soft, bright - threshold) / max(bright, 1e-4);
      c = min(c, vec3(5.0)); // (the sun in a puddle, or a flash, lights up its surroundings, not half the picture)
    }
    gl_FragColor = vec4(c, 1.0);
  }`;

const up = `
  uniform sampler2D map;
  uniform vec2 texel;
  uniform float strength;
  varying vec2 vUv;
  vec3 at(float x, float y) { return texture2D(map, vUv + texel * vec2(x, y)).rgb; }
  void main() {
    vec3 c = at(0.0, 0.0) * 4.0;
    c += (at(-1.0, 0.0) + at(1.0, 0.0) + at(0.0, -1.0) + at(0.0, 1.0)) * 2.0;
    c += at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0);
    gl_FragColor = vec4(c / 16.0 * strength, 1.0);
  }`;

// Where a point of the picture is, seen from the camera.
const PLACE = `
  uniform sampler2D depth;
  uniform vec2 lens; // tangent of half the view, across and up
  uniform float near, far;
  float away(vec2 uv) {
    float z = texture2D(depth, uv).x * 2.0 - 1.0;
    return 2.0 * near * far / (far + near - z * (far - near));
  }
  vec3 place(vec2 uv, float d) { return vec3((uv * 2.0 - 1.0) * lens * d, -d); }
  // Interleaved gradient noise: neighbouring pixels sample differently, and the blur evens it out.
  float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

// How shut in each point is by what is around it, from the depth alone. Red: 1 open .. 0 shut in;
// green: how far off it is, for the blur.
const occlusion = `
  ${PLACE}
  uniform vec2 texel;
  uniform float reach, limit;
  uniform int taps;
  varying vec2 vUv;
  // (Every look at the depth is at the middle of one of its dots: a little off it, and a surface seen at
  // a slant has bands of shade across it.)
  vec2 mid(vec2 uv) { return (floor(uv / texel) + 0.5) * texel; }
  void main() {
    vec2 here = mid(vUv);
    float d = away(here);
    if (d > limit) { gl_FragColor = vec4(1.0, d, 0.0, 1.0); return; }
    vec3 p = place(here, d);
    vec2 dx = vec2(texel.x, 0.0), dy = vec2(0.0, texel.y);
    vec3 r = place(here + dx, away(here + dx)) - p, l = p - place(here - dx, away(here - dx));
    vec3 u = place(here + dy, away(here + dy)) - p, b = p - place(here - dy, away(here - dy));
    vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b));
    vec2 size = reach / d / lens * 0.5;
    float turn = dither(gl_FragCoord.xy) * 6.2832;
    float sum = 0.0;
    for (int i = 0; i < taps; i++) {
      float k = (float(i) + 0.5) / float(taps);
      float a = turn + float(i) * 2.39996;
      vec2 at = mid(here + vec2(cos(a), sin(a)) * size * k);
      vec3 v = place(at, away(at)) - p;
      float vv = dot(v, v);
      float fall = max(0.0, 1.0 - vv / (reach * reach));
      sum += fall * fall * max(0.0, dot(v, n) - 0.5 - d * 0.0008) / (sqrt(vv) + 0.5);
    }
    gl_FragColor = vec4(clamp(1.0 - sum / float(taps) * 9.0, 0.12, 1.0), d, 0.0, 1.0);
  }`;

const smooth4 = `
  uniform sampler2D map;
  uniform vec2 texel;
  varying vec2 vUv;
  void main() {
    vec2 mid = texture2D(map, vUv).rg;
    float sum = 0.0, all = 0.0;
    for (int i = 0; i < 4; i++) {
      for (int j = 0; j < 4; j++) {
        vec2 s = texture2D(map, vUv + texel * (vec2(float(i), float(j)) - 1.5)).rg;
        float w = max(0.0, 1.0 - abs(s.g - mid.g) / 14.0) + 1e-4;
        sum += s.r * w;
        all += w;
      }
    }
    gl_FragColor = vec4(sum / all, mid.g, 0.0, 1.0);
  }`;

// What the wet floor shows: follow the mirrored line of sight through the picture until it runs
// into something. rgb: what it sees, times how much of a mirror the floor is there (alpha).
const mirror = `
  ${PLACE}
  uniform sampler2D scene, over;
  uniform mat4 toWorld;
  uniform int taps;
  uniform float grow; // each stride this much longer than the last
  uniform float laid, rain, rainTime, calm;
  varying vec2 vUv;
  ${RINGS}
  float ripple(vec2 p) { return sin(p.x * 0.09 + sin(p.y * 0.13) * 1.7) * sin(p.y * 0.17 + sin(p.x * 0.05) * 2.3); }
  void main() {
    float wet = 1.0 - texture2D(scene, vUv).a;
    gl_FragColor = vec4(0.0);
    if (wet < 0.02) return;
    float d = away(vUv);
    vec3 p = place(vUv, d);
    vec3 w = (toWorld * vec4(p, 1.0)).xyz;
    vec3 up = vec3(ripple(w.xz) * 0.012 * calm, 1.0, ripple(w.zx * 1.3) * 0.012 * calm);
    if (rain > 0.0) up.xz += rings(w.xz, rainTime) * rain * 0.05;
    vec3 n = normalize((vec4(up, 0.0) * toWorld).xyz); // the inverse of a turn is its transpose
    vec3 r = reflect(normalize(p), n);
    float t = 3.0, step = 5.0, before = 0.0;
    vec2 at = vUv;
    float seen = 0.0;
    for (int i = 0; i < taps; i++) {
      vec3 q = p + r * t;
      if (q.z > -near) break;
      vec2 uv = q.xy / -q.z / lens * 0.5 + 0.5;
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
      at = uv;
      seen = 1.0;
      float gap = -q.z - away(uv);
      if (gap > 0.0 && gap < step * 1.6 + 26.0) {
        // Close in on the edge it crossed.
        float lo = before, hi = t;
        for (int k = 0; k < 4; k++) {
          float m = (lo + hi) * 0.5;
          vec3 s = p + r * m;
          vec2 su = s.xy / -s.z / lens * 0.5 + 0.5;
          if (-s.z - away(su) > 0.0) { hi = m; at = su; } else lo = m;
        }
        break;
      }
      before = t;
      step *= grow;
      t += step;
    }
    vec2 edge = smoothstep(vec2(0.0), vec2(0.06, 0.1), min(at, 1.0 - at));
    float k = wet * seen * edge.x * edge.y;
    vec3 c = min(texture2D(scene, at).rgb, vec3(6.0));
    // Smoke and fire have no depth to run into: they hang about the plane the fight is on.
    float ahead = (mat3(toWorld) * r).z;
    if (laid > 0.0 && w.z > 0.0 && ahead < -0.02) {
      vec3 q = p - r * w.z / ahead;
      vec4 m = texture2D(over, q.xy / -q.z / lens * 0.5 + 0.5);
      c = c * (1.0 - m.a) + min(m.rgb, vec3(6.0));
    }
    gl_FragColor = vec4(c * k, k);
  }`;

// Light shafts: the bright sky round the sun, smeared away from it, so that what stands in front
// leaves a gap in the glow.
const sunlit = `
  ${PLACE}
  uniform sampler2D scene;
  uniform vec2 sun;
  uniform float aspect;
  varying vec2 vUv;
  void main() {
    float open = step(0.99999, texture2D(depth, vUv).x);
    float r = length((vUv - sun) * vec2(aspect, 1.0));
    vec3 c = texture2D(scene, vUv).rgb;
    c *= min(1.0, 2.6 / max(max(c.r, c.g), 1e-3)); // held down without losing its colour
    gl_FragColor = vec4(c * open * exp(-r * r * 9.0), 1.0);
  }`;
const smear = `
  uniform sampler2D map;
  uniform vec2 sun;
  uniform float reach;
  varying vec2 vUv;
  float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  void main() {
    vec2 step = (sun - vUv) * reach / float(TAPS);
    vec2 at = vUv + step * dither(gl_FragCoord.xy);
    vec3 sum = vec3(0.0);
    float w = 1.0, all = 0.0;
    for (int i = 0; i < TAPS; i++) {
      sum += texture2D(map, at).rgb * w;
      all += w;
      w *= 0.955;
      at += step;
    }
    gl_FragColor = vec4(sum / all, 1.0);
  }`;

// What lies out of focus behind the fight, by itself (its share in alpha): nothing sharp may spill
// into the blur round it, or a white head would wear a halo.
const FAR = `
  uniform float focus;
  float unsharp(float d) { return smoothstep(focus + 220.0, focus + 1500.0, d); }`;
const behind = `
  ${PLACE}
  ${FAR}
  uniform sampler2D scene;
  uniform vec2 texel;
  varying vec2 vUv;
  void main() {
    vec4 sum = vec4(0.0);
    for (int i = 0; i < 4; i++) {
      vec2 at = vUv + texel * (vec2(float(i & 1), float(i >> 1)) - 0.5) * 1.5;
      float w = unsharp(away(at));
      sum += vec4(min(texture2D(scene, at).rgb, vec3(9.0)) * w, w);
    }
    gl_FragColor = sum * 0.25;
  }`;
// ...and that through a wide lens: every bright window a disc of light.
const lensed = `
  uniform sampler2D map;
  uniform vec2 radius;
  uniform int taps;
  varying vec2 vUv;
  void main() {
    vec4 sum = texture2D(map, vUv);
    for (int i = 1; i < taps; i++) {
      float r = sqrt(float(i) / float(taps - 1));
      float a = float(i) * 2.39996;
      sum += texture2D(map, vUv + vec2(cos(a), sin(a)) * r * radius);
    }
    gl_FragColor = sum / float(taps);
  }`;

const composite = `
  ${FAR}
  ${AIR_AT}
  uniform sampler2D scene, bloom, soft, depth, shade, glass, rays, air, over;
  uniform float hazy, laid;
  uniform float near, far, dof, exposure, bloomStrength, aberration, time, flash, darken;
  uniform vec4 waves[3]; // centre (uv), radius, strength
  uniform vec4 heats[3]; // air hot enough to bend what is seen through it: its middle (uv), and how far it reaches across and up
  uniform vec4 heatGo[3]; // which way it streams, how strong it is, and how many of the noise's repeats it is high
  uniform sampler2D drift;
  uniform float aspect, shading, mirrors, shafts;
  uniform vec2 sunAt;
  varying vec2 vUv;
  vec3 aces(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }
  // A curve per channel turns every bright orange to yellow and every blue to cyan. Partly follow
  // the brightest channel instead, which keeps the colour, and let only the very bright go white.
  vec3 toned(vec3 x) {
    float peak = max(max(x.r, max(x.g, x.b)), 1e-4);
    float white = aces(vec3(peak)).r;
    vec3 kept = mix(x / peak * white, vec3(white), 0.75 * smoothstep(0.8, 1.0, white) * smoothstep(1.0, 8.0, peak));
    return mix(aces(x), kept, 0.6);
  }
  float away(vec2 at) {
    float z = texture2D(depth, at).x * 2.0 - 1.0;
    return 2.0 * near * far / (far + near - z * (far - near));
  }
  // The smoke's picture is half the size: along an outline it is taken from those of its dots that are as far off as this
  // one, or the smoke behind somebody eats steps into their edge. What is on the very edge is partly them, partly what
  // is behind them: half of each.
  vec4 smokeAt(vec2 uv, float dist) {
    vec4 m = texture2D(over, uv);
    if (m.a + m.g < 0.004) return m;
    vec2 px = 1.0 / vec2(textureSize(depth, 0)), size = vec2(textureSize(over, 0)), at = uv * size - 0.5, f = fract(at);
    float behind = max(max(away(uv + vec2(px.x, 0.0)), away(uv - vec2(px.x, 0.0))), max(away(uv + vec2(0.0, px.y)), away(uv - vec2(0.0, px.y))));
    vec4 four = vec4(floor(at) + 0.5, floor(at) + 1.5) / size.xyxy;
    vec4 off = vec4(away(four.xy), away(four.zy), away(four.xw), away(four.zw));
    vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y) + 0.002;
    vec4 here = w / (4.0 + abs(off - dist)), there = w / (4.0 + abs(off - max(dist, behind)));
    w = 0.5 * (here / dot(here, vec4(1.0)) + there / dot(there, vec4(1.0)));
    return texture2D(over, four.xy) * w.x + texture2D(over, four.zy) * w.y + texture2D(over, four.xw) * w.z + texture2D(over, four.zw) * w.w;
  }
  void main() {
    vec2 uv = vUv;
    for (int i = 0; i < 3; i++) {
      vec4 h = heats[i], go = heatGo[i];
      if (go.z <= 0.0) continue;
      vec2 d = (uv - h.xy) / h.zw;
      float deep = 1.0 - dot(d, d);
      if (deep <= 0.0) continue;
      // (Not whoever stands in front of it.)
      deep *= smoothstep(focus - 10.0, focus + 70.0, away(uv));
      vec2 at = (uv - h.xy) * vec2(aspect, 1.0) / h.w * go.w - fract(go.xy * time);
      uv += (texture2D(drift, at).rg + 0.7 * texture2D(drift, at * 2.4 - fract(go.xy * time)).gr - 0.85) * deep * go.z * vec2(1.0 / aspect, 1.0);
    }
    for (int i = 0; i < 3; i++) {
      vec4 w = waves[i];
      if (w.w <= 0.0) continue;
      vec2 d = (uv - w.xy) * vec2(aspect, 1.0);
      float r = length(d);
      float band = exp(-pow((r - w.z) / 0.035, 2.0));
      uv -= (d / max(r, 1e-4)) * band * w.w * vec2(1.0 / aspect, 1.0);
    }
    vec2 off = (uv - 0.5) * aberration;
    vec3 c = vec3(texture2D(scene, uv + off).r, texture2D(scene, uv).g, texture2D(scene, uv - off).b);
    if (mirrors > 0.0) {
      // Drawn out up and down, as reflections in rough water are.
      vec2 up = vec2(0.0, 1.0 / float(textureSize(glass, 0).y));
      vec4 m = texture2D(glass, uv) * 0.34 + (texture2D(glass, uv + up) + texture2D(glass, uv - up)) * 0.22 + (texture2D(glass, uv + up * 2.2) + texture2D(glass, uv - up * 2.2)) * 0.11;
      c = c * (1.0 - m.a) + m.rgb;
    }
    if (shading > 0.0) {
      // Not on what glows of its own accord.
      float open = mix(texture2D(shade, uv).r, 1.0, smoothstep(2.4, 6.0, max(c.r, max(c.g, c.b))));
      c *= mix(vec3(1.0), mix(vec3(0.1, 0.07, 0.13), vec3(1.0), open), shading);
    }
    float dist = away(uv);
    if (dof > 0.0) {
      vec2 px = 0.75 / vec2(textureSize(soft, 0));
      vec4 s = texture2D(soft, uv + px) + texture2D(soft, uv - px) + texture2D(soft, uv + vec2(px.x, -px.y)) + texture2D(soft, uv + vec2(-px.x, px.y));
      if (s.a > 0.01) c = mix(c, s.rgb / s.a, unsharp(dist) * dof);
    }
    // The glare stays behind the fight, so nobody is lost in it: whoever is in front of the sun has little of it on them.
    float front = 1.0 - smoothstep(focus + 100.0, focus + 500.0, dist);
    float glare = 0.0;
    if (shafts > 0.0) {
      c += texture2D(rays, uv).rgb * shafts * mix(1.0, 0.12, front);
      glare = front * min(1.0, shafts * 8.0) * (1.0 - smoothstep(0.08, 0.42, length((uv - sunAt) * vec2(aspect, 1.0))));
    }
    if (hazy > 0.0) c += airAt(air, uv, dist);
    if (laid > 0.0) {
      vec4 m = smokeAt(uv, dist);
      c = c * (1.0 - m.a) + m.rgb;
    }
    c += texture2D(bloom, uv).rgb * bloomStrength * (1.0 - 0.75 * glare);
    c *= exposure;
    c = toned(c);
    // Grade: a little more colour and contrast, cool shadows and warm lights.
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, 1.1);
    c += vec3(-0.008, 0.0, 0.022) * (1.0 - smoothstep(0.0, 0.5, l));
    c *= mix(vec3(1.0), vec3(1.035, 1.0, 0.955), smoothstep(0.35, 1.0, l));
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.16);
    vec2 v = (vUv - 0.5) * vec2(1.0, 0.9);
    c *= 1.0 - smoothstep(0.28, 0.86, length(v)) * (0.42 + darken);
    // A flash lights up what is there: laid over a night sky it would be a grey fog.
    c = c * (1.0 + 7.0 * flash) + 0.15 * flash;
    c = mix(1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, c * 12.92, step(c, vec3(0.0031308)));
    float grain = fract(sin(dot(vUv * 913.7 + fract(time * 0.017), vec2(12.9898, 78.233))) * 43758.5453);
    c += (grain - 0.5) / 255.0 * 2.5;
    gl_FragColor = vec4(c, 1.0);
  }`;

const LENS = 0.0085; // how wide a point far off is blurred, as a share of the picture's height

export class Post {
  constructor(THREE, renderer) {
    this.THREE = THREE;
    this.renderer = renderer;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(geo);
    this.quad.frustumCulled = false;
    const material = (fragmentShader, uniforms, extra = {}) =>
      new THREE.ShaderMaterial({ vertexShader: quad, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });
    this.over = { value: null }; // the smoke and fire, and whether there are any
    this.laid = { value: 0 };
    this.down = material(down, { map: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: 0 }, over: this.over, laid: { value: 0 } });
    this.up = material(up, { map: { value: null }, texel: { value: new THREE.Vector2() }, strength: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.focus = { value: 900 };
    this.composite = material(composite, {
      scene: { value: null }, bloom: { value: null }, soft: { value: null }, depth: { value: null },
      near: { value: 10 }, far: { value: 20000 }, focus: this.focus, dof: { value: 0.9 },
      exposure: { value: 1.0 }, bloomStrength: { value: 0.34 }, aberration: { value: 0 }, time: { value: 0 },
      flash: { value: 0 }, darken: { value: 0 }, aspect: { value: 16 / 9 },
      waves: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
      heats: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 1, 1)) }, heatGo: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, drift: { value: null },
      shade: { value: null }, glass: { value: null }, rays: { value: null },
      shading: { value: 0 }, mirrors: { value: 0 }, shafts: { value: 0 }, sunAt: { value: new THREE.Vector2() },
      air: { value: null }, hazy: { value: 0 }, over: this.over, laid: this.laid,
    });
    // What the passes that work from depth share.
    this.eye = { depth: { value: null }, lens: { value: new THREE.Vector2() }, near: { value: 10 }, far: { value: 20000 } };
    this.occlusion = material(occlusion, { ...this.eye, texel: { value: new THREE.Vector2() }, reach: { value: 34 }, limit: { value: 2200 }, taps: { value: 12 } });
    this.smooth = material(smooth4, { map: { value: null }, texel: { value: new THREE.Vector2() } });
    this.mirror = material(mirror, { ...this.eye, scene: { value: null }, toWorld: { value: new THREE.Matrix4() }, taps: { value: 26 }, grow: { value: 1.22 }, over: this.over, laid: this.laid, rain: RAIN, rainTime: RAIN_TIME, calm: { value: 1 } });
    this.sunlit = material(sunlit, { ...this.eye, scene: { value: null }, sun: { value: new THREE.Vector2() }, aspect: { value: 1 } });
    this.smear = material(smear, { map: { value: null }, sun: { value: new THREE.Vector2() }, reach: { value: 0.55 } }, { defines: { TAPS: 14 } });
    this.behind = material(behind, { ...this.eye, scene: { value: null }, focus: this.focus, texel: { value: new THREE.Vector2() } });
    this.lensed = material(lensed, { map: { value: null }, radius: { value: new THREE.Vector2() }, taps: { value: 20 } });
    this.drift = driftMap(THREE);
    this.composite.uniforms.drift.value = this.drift;
    this.haze = material(haze(PLACE), {
      ...this.eye, toWorld: { value: new THREE.Matrix4() }, toShadow: { value: new THREE.Matrix4() }, shadow: { value: null }, drift: { value: this.drift },
      toSun: { value: new THREE.Vector3() }, sunlight: { value: new THREE.Color() }, floodlight: { value: new THREE.Color() }, bank: { value: new THREE.Vector4() }, mist: { value: new THREE.Color() }, slab: { value: new THREE.Vector2(170, -640) },
      thick: { value: 0 }, glow: { value: 0 }, time: { value: 0 }, taps: { value: 16 },
      lampAt: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, 0, 0, 1)) }, lampLight: { value: Array.from({ length: LAMPS }, () => new THREE.Color(0)) },
    });
    this.evened = material(evened, { map: { value: null }, texel: { value: new THREE.Vector2() } });
    this.sun = new THREE.Vector3();
    this.samples = 4;
    this.levels = 5;
    this.dof = 0.8;
    this.detail = 2; // 0 plain, 1 some, 2 all of the depth passes
    this.targets = null;
  }

  setQuality({ samples, levels, dof, detail }) {
    this.samples = samples;
    this.levels = levels;
    this.detail = detail;
    // (Numbers the shaders are given, not built into them: changing them costs nothing mid-fight.)
    this.occlusion.uniforms.taps.value = detail > 1 ? 12 : 8;
    this.mirror.uniforms.taps.value = detail > 1 ? 26 : 16;
    this.mirror.uniforms.grow.value = detail > 1 ? 1.22 : 1.42;
    this.dof = dof;
    this.lensed.uniforms.taps.value = detail > 1 ? 22 : 11;
    this.haze.uniforms.taps.value = detail > 1 ? 16 : 12;
    if (this.width) this.resize(this.width, this.height, true);
  }

  /** Size in device pixels. */
  resize(width, height, force = false) {
    if (!force && width === this.width && height === this.height) return;
    const THREE = this.THREE;
    this.width = width;
    this.height = height;
    this.dispose();
    const options = { type: THREE.HalfFloatType, depthBuffer: false };
    const main = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: this.samples });
    main.depthTexture = new THREE.DepthTexture(width, height);
    const chain = [];
    let w = width;
    let h = height;
    for (let i = 0; i < this.levels; i++) {
      w = Math.max(2, w >> 1);
      h = Math.max(2, h >> 1);
      chain.push(new THREE.WebGLRenderTarget(w, h, options));
    }
    const qw = Math.max(2, width >> 2);
    const qh = Math.max(2, height >> 2);
    const half = new THREE.WebGLRenderTarget(Math.max(2, width >> 1), Math.max(2, height >> 1), options);
    const soft = half.clone();
    const small = () => new THREE.WebGLRenderTarget(qw, qh, options);
    const airy = () => (this.detail > 1 ? half.clone() : small());
    const deep = this.detail ? { shade: half.clone(), shadeRaw: half.clone(), glass: half.clone(), rays: small(), raysRaw: small(), air: airy(), airRaw: airy() } : null;
    const over = half.clone();
    this.targets = { main, chain, half, soft, over, deep };
    for (const t of this.all()) this.renderer.initRenderTarget(t);
    this.composite.uniforms.aspect.value = width / height;
  }

  all() {
    const { main, chain, half, soft, over, deep } = this.targets;
    return [main, ...chain, half, soft, over, ...Object.values(deep ?? {})];
  }

  dispose() {
    if (!this.targets) return;
    for (const t of this.all()) t.dispose();
    this.targets = null;
  }

  pass(material, target, clear = true) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    const auto = this.renderer.autoClear;
    this.renderer.autoClear = clear;
    this.renderer.render(this.quad, this.camera);
    this.renderer.autoClear = auto;
  }

  /** Every pass once, wanted now or not (warm.js). */
  warm() {
    const [first] = this.targets.chain; // (none of them reads from this one)
    for (const m of [this.down, this.up, this.occlusion, this.smooth, this.mirror, this.sunlit, this.smear, this.behind, this.lensed, this.haze, this.evened]) this.pass(m, first);
    this.pass(this.composite, null);
  }

  /** Smoke, fire and soft lights (`particles`, particles.js), in a picture of their own. */
  smoke(particles, camera) {
    const { main, over } = this.targets;
    const some = particles.haze.children.some((m) => m.visible);
    this.laid.value = some ? 1 : 0;
    if (!some) return;
    const { depth, frame } = particles.shared;
    depth.value = main.depthTexture;
    frame.value.set(1 / over.width, 1 / over.height, camera.near, camera.far);
    const r = this.renderer;
    const clear = r.getClearAlpha();
    r.setClearAlpha(0);
    r.setRenderTarget(over);
    r.render(particles.haze, camera);
    r.setClearAlpha(clear);
    this.over.value = over.texture;
  }

  /**
   * The haze in the air. `air`: { sun (the light that casts shadows), thick, mist (what it glows with by
   * itself: [r, g, b]), glow (round lamps), slab ([nearest, furthest] z), time, lamps: [{ at: [x, y, z], size,
   * light: Color, power }] }.
   */
  breathe(camera, { sun, sunlight, bank, thick, mist, glow, slab, time, lamps }) {
    const { air, airRaw } = this.targets.deep;
    const u = this.haze.uniforms;
    u.toWorld.value = camera.matrixWorld;
    u.toShadow.value = sun.shadow.matrix;
    u.shadow.value = sun.shadow.map?.texture ?? null;
    u.toSun.value.copy(sun.position).sub(sun.target.position).normalize();
    u.sunlight.value.setRGB(...sunlight);
    u.floodlight.value.setRGB(...bank.light);
    u.bank.value.set(...bank.at, 1 / (bank.reach * bank.reach));
    u.mist.value.setRGB(...mist);
    u.thick.value = thick;
    u.glow.value = glow;
    u.slab.value.set(...slab);
    u.time.value = time;
    for (let i = 0; i < LAMPS; i++) {
      const l = lamps[i];
      if (!l || l.power <= 0) {
        u.lampLight.value[i].setRGB(0, 0, 0);
        continue;
      }
      u.lampAt.value[i].set(...l.at, l.size);
      u.lampLight.value[i].copy(l.light).multiplyScalar(l.power);
    }
    this.pass(this.haze, airRaw);
    this.evened.uniforms.map.value = airRaw.texture;
    this.evened.uniforms.texel.value.set(1 / air.width, 1 / air.height);
    this.pass(this.evened, air);
    const c = this.composite.uniforms;
    c.air.value = air.texture;
    c.hazy.value = 1;
  }

  blit(from, to, threshold = 0) {
    this.down.uniforms.map.value = from.texture;
    this.down.uniforms.texel.value.set(1 / from.width, 1 / from.height);
    this.down.uniforms.threshold.value = threshold;
    this.down.uniforms.laid.value = threshold ? this.laid.value : 0;
    this.pass(this.down, to);
  }

  /** The passes that work from the depth of the scene. `sunDir`: toward the sun, `shafts` 0..1. */
  look(camera, sunDir, shafts) {
    const { main, half, soft, deep } = this.targets;
    const u = this.composite.uniforms;
    const eye = this.eye;
    eye.depth.value = main.depthTexture;
    eye.near.value = camera.near;
    eye.far.value = camera.far;
    eye.lens.value.set(1 / camera.projectionMatrix.elements[0], 1 / camera.projectionMatrix.elements[5]);

    if (u.dof.value > 0) {
      this.behind.uniforms.scene.value = main.texture;
      this.behind.uniforms.texel.value.set(1 / main.width, 1 / main.height);
      this.pass(this.behind, half);
      this.lensed.uniforms.map.value = half.texture;
      this.lensed.uniforms.radius.value.set((LENS * main.height) / main.width, LENS);
      this.pass(this.lensed, soft);
      u.soft.value = soft.texture;
    }

    u.shading.value = u.mirrors.value = u.shafts.value = u.hazy.value = 0;
    if (!deep) return;
    this.occlusion.uniforms.texel.value.set(1 / main.width, 1 / main.height);
    this.pass(this.occlusion, deep.shadeRaw);
    this.smooth.uniforms.map.value = deep.shadeRaw.texture;
    this.smooth.uniforms.texel.value.set(1 / deep.shade.width, 1 / deep.shade.height);
    this.pass(this.smooth, deep.shade);
    u.shade.value = deep.shade.texture;
    u.shading.value = 1;

    this.mirror.uniforms.scene.value = main.texture;
    this.mirror.uniforms.toWorld.value = camera.matrixWorld;
    this.pass(this.mirror, deep.glass);
    u.glass.value = deep.glass.texture;
    u.mirrors.value = 1;

    // The sun, if it is in front of the camera and not far off the edge of the picture.
    const at = this.sun.set(...sunDir).multiplyScalar(8000).add(camera.position).project(camera);
    const x = (at.x + 1) / 2;
    const y = (at.y + 1) / 2;
    const off = Math.max(0, -x, x - 1, -y, y - 1);
    const strength = at.z < 1 ? shafts * Math.max(0, 1 - off / 0.35) : 0;
    if (strength <= 0) return;
    for (const m of [this.sunlit, this.smear]) m.uniforms.sun.value.set(x, y);
    this.sunlit.uniforms.scene.value = main.texture;
    this.sunlit.uniforms.aspect.value = main.width / main.height;
    this.pass(this.sunlit, deep.rays);
    // Twice, the second finer: long smooth shafts for few samples.
    for (const [from, to, reach] of [[deep.rays, deep.raysRaw, 0.8], [deep.raysRaw, deep.rays, 0.12]]) {
      this.smear.uniforms.map.value = from.texture;
      this.smear.uniforms.reach.value = reach;
      this.pass(this.smear, to);
    }
    u.rays.value = deep.rays.texture;
    u.shafts.value = strength * 0.22;
    u.sunAt.value.set(x, y);
  }

  /** `crisp`: how little of what is far off is blurred, 0 (all of it) to 1. `ripples`: how unquiet the puddles are. */
  render(scene, camera, { sunDir = [0, 0, -1], shafts = 0, particles = null, air = null, crisp = 0, ripples = 1 } = {}) {
    const { main, chain } = this.targets;
    this.mirror.uniforms.calm.value = ripples;
    this.composite.uniforms.dof.value = this.dof * (1 - crisp);
    const r = this.renderer;
    r.setRenderTarget(main);
    r.render(scene, camera);
    this.laid.value = 0;
    if (particles) this.smoke(particles, camera);
    this.blit(main, chain[0], 1.3);
    for (let i = 1; i < chain.length; i++) this.blit(chain[i - 1], chain[i]);
    for (let i = chain.length - 1; i > 0; i--) {
      this.up.uniforms.map.value = chain[i].texture;
      this.up.uniforms.texel.value.set(1 / chain[i].width, 1 / chain[i].height);
      this.pass(this.up, chain[i - 1], false);
    }
    const u = this.composite.uniforms;
    this.look(camera, sunDir, shafts);
    if (air && this.detail) this.breathe(camera, air);
    u.scene.value = main.texture;
    u.depth.value = main.depthTexture;
    u.bloom.value = chain[0].texture;
    u.near.value = camera.near;
    u.far.value = camera.far;
    this.pass(this.composite, null);
  }
}
