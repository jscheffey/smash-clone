// The air on a breakable stage, laid over the picture by post.js: haze that the sun and the floodlights
// shine through, with the shadows of whatever stands in the light hanging in it, and a glow round every
// lamp and fire. It is worked out at half the picture's size or less, by following each line of sight
// through the sun's own shadow map. Cosmetic only.
import { fbm } from './textures.js';

export const LAMPS = 8; // how many lamps can have a glow round them at once

/** Slow, smooth noise that repeats: r and g two different ones, b a finer one. Shared by the haze and the smoke. */
export function driftMap(THREE, size = 128) {
  const [a, b, c] = [fbm(71, 4, 4), fbm(83, 4, 4), fbm(97, 12, 3)];
  const data = new Uint8Array(size * size * 4);
  const spread = (v) => Math.max(0, Math.min(255, Math.round((0.5 + (v - 0.5) * 1.7) * 255)));
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) data.set([spread(a(i / size, j / size)), spread(b(i / size, j / size)), spread(c(i / size, j / size)), 255], (j * size + i) * 4);
  }
  const map = new THREE.DataTexture(data, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

/** How the light comes through it. PLACE is post.js's: away(), place() and dither(). */
export const haze = (PLACE) => `
  #include <packing>
  ${PLACE}
  uniform mat4 toWorld, toShadow;
  uniform sampler2D shadow, drift;
  uniform vec3 toSun, sunlight, mist, floodlight;
  uniform vec4 bank; // the floodlights that cast the same shadows: where they stand, and 1 / (how far they carry)²
  uniform vec2 slab; // where along z it starts, toward the camera, and where it ends
  uniform float thick, glow, time;
  uniform int taps;
  uniform vec4 lampAt[${LAMPS}]; // and how big the lamp is
  uniform vec3 lampLight[${LAMPS}];
  varying vec2 vUv;
  float open(vec3 w) {
    vec3 s = (toShadow * vec4(w, 1.0)).xyz;
    if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0 || s.z > 1.0) return 1.0;
    return step(s.z - 0.002, unpackRGBAToDepth(texture2D(shadow, s.xy)));
  }
  void main() {
    float d = away(vUv);
    vec3 eye = toWorld[3].xyz;
    vec3 dir = mat3(toWorld) * vec3((vUv * 2.0 - 1.0) * lens, -1.0); // for each wu into the picture
    float stretch = length(dir);
    vec3 way = dir / stretch;
    float from = max(near, (slab.x - eye.z) / dir.z);
    float to = min(d, (slab.y - eye.z) / dir.z);
    vec3 sum = vec3(0.0);
    if (thick > 0.0 && to > from) {
      float stride = (to - from) / float(taps);
      float t = from + stride * dither(gl_FragCoord.xy);
      float lit = 0.0, near_ = 0.0, all = 0.0;
      for (int i = 0; i < taps; i++) {
        vec3 w = eye + dir * t;
        float n = texture2D(drift, w.xy * 0.0011 + vec2(w.z * 0.0009 - time * 0.00016, w.z * 0.0004 + time * 0.00005)).r;
        float k = (0.3 + 1.4 * n) * (1.0 + smoothstep(-60.0, -700.0, w.y)); // in banks, and thicker down in the pit
        float o = open(w) * k;
        vec3 r = w - bank.xyz;
        lit += o;
        near_ += o / (1.0 + dot(r, r) * bank.w);
        all += k;
        t += stride;
      }
      // It is brightest toward where the light comes from.
      float mu = dot(way, toSun);
      float phase = 0.64 / pow(1.36 - 1.2 * mu, 1.5);
      sum += ((sunlight * lit + floodlight * near_) * phase + mist * all) * stride * stretch * thick;
    }
    // Round a lamp: all the light it sheds along the line of sight, as far as what the line runs into.
    float end = d * stretch;
    for (int i = 0; i < ${LAMPS}; i++) {
      vec3 c = lampLight[i];
      if (c.r + c.g + c.b <= 0.0) continue;
      vec3 q = eye - lampAt[i].xyz;
      float b = dot(way, q);
      float s = 1.0 / sqrt(max(dot(q, q) - b * b, 0.0) + lampAt[i].w * lampAt[i].w);
      sum += c * s * (atan((end + b) * s) - atan(b * s)) * glow;
    }
    gl_FragColor = vec4(min(sum, vec3(12.0)), d);
  }`;

/** Evens out the grain that the haze's few samples leave, but not across an edge (alpha: how far off it is). */
export const evened = `
  uniform sampler2D map;
  uniform vec2 texel;
  varying vec2 vUv;
  void main() {
    vec4 mid = texture2D(map, vUv);
    vec3 sum = vec3(0.0);
    float all = 0.0;
    for (int i = 0; i < 4; i++) {
      for (int j = 0; j < 4; j++) {
        vec4 s = texture2D(map, vUv + texel * (vec2(float(i), float(j)) - 1.5));
        float w = max(0.0, 1.0 - abs(s.a - mid.a) / (16.0 + mid.a * 0.03)) + 1e-4;
        sum += s.rgb * w;
        all += w;
      }
    }
    gl_FragColor = vec4(sum / all, mid.a);
  }`;

/** For the finishing pass: the haze in front of a point \`dist\` off, whose own quarter of a dot it is. */
export const AIR_AT = `
  vec3 airAt(sampler2D air, vec2 uv, float dist) {
    ivec2 size = textureSize(air, 0);
    vec2 p = uv * vec2(size) - 0.5;
    vec2 f = fract(p);
    vec3 sum = vec3(0.0);
    float all = 0.0;
    for (int i = 0; i < 4; i++) {
      ivec2 o = ivec2(i & 1, i >> 1);
      vec4 s = texelFetch(air, clamp(ivec2(floor(p)) + o, ivec2(0), size - 1), 0);
      float w = (o.x == 1 ? f.x : 1.0 - f.x) * (o.y == 1 ? f.y : 1.0 - f.y) + 0.02;
      w /= 4.0 + dist * 0.01 + abs(s.a - dist);
      sum += s.rgb * w;
      all += w;
    }
    return sum / all;
  }`;
