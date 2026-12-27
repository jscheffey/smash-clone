// Smoke, dust and fire on a breakable stage: clouds heaped up out of round billows, lit by the sun, the
// sky and whatever is burning nearby, that glow while they are hot and come apart into wisps as they
// thin out. They and the soft glows are drawn into a picture of their own, half the size (post.js lays
// it over the fight), fading out where they meet something solid. Cosmetic only.
import { seeded } from './textures.js';

export const REACH = 3; // how many lamps light the smoke

/** What a bit of smoke or light needs to fade into what is behind it: a manual depth test, as its picture has no depth. */
const SOLID = `
  uniform sampler2D depth;
  uniform vec4 frame; // 1 / width, 1 / height, near, far
  varying float vAway;
  float clear_(float soft) {
    float z = texture2D(depth, gl_FragCoord.xy * frame.xy).x * 2.0 - 1.0;
    float d = 2.0 * frame.z * frame.w / (frame.w + frame.z - z * (frame.w - frame.z));
    return clamp((d - vAway) / soft, 0.0, 1.0) * smoothstep(60.0, 160.0, vAway);
  }`;

const PLACE = `
  attribute vec3 iPos;
  attribute vec3 iShape; // width, height, rotation
  varying float vAway;
  vec4 placed(out vec2 turn) {
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    turn = vec2(cos(iShape.z), sin(iShape.z));
    vec2 q = position.xy * iShape.xy;
    mv.xy += vec2(q.x * turn.x - q.y * turn.y, q.x * turn.y + q.y * turn.x);
    vAway = -mv.z;
    return projectionMatrix * mv;
  }`;

const glowVertex = `
  ${PLACE}
  attribute vec4 iColor;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vUv = uv;
    vColor = iColor;
    vec2 turn;
    gl_Position = placed(turn);
  }`;
const glowFragment = `
  ${SOLID}
  uniform sampler2D map;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vec4 t = texture2D(map, vUv);
    float a = t.a * vColor.a * clear_(14.0);
    if (a < 0.003) discard;
    gl_FragColor = vec4(t.rgb * vColor.rgb * a, 0.0);
  }`;

const smokeVertex = `
  ${PLACE}
  attribute vec4 iColor;
  attribute vec4 iHeat; // what it glows like (a colour, or none: fire), how hot it is
  attribute vec3 iLife; // how far gone (0..1), which it is (0..1), how ragged it gets
  uniform vec4 lampAt[${REACH}];
  uniform vec3 lampLight[${REACH}];
  uniform mat4 toShadow;
  uniform sampler2D shadow;
  varying vec2 vUv, vTurn;
  varying vec4 vColor, vHeat;
  varying vec3 vLife, vLamp, vLampWay;
  varying float vSunny;
  #include <packing>
  void main() {
    vUv = uv;
    vColor = iColor;
    vHeat = iHeat;
    vLife = iLife;
    gl_Position = placed(vTurn);
    vLamp = vec3(0.0);
    vLampWay = vec3(0.0, 0.0, 1e-3);
    for (int i = 0; i < ${REACH}; i++) {
      vec3 to = lampAt[i].xyz - iPos;
      float d = length(to);
      float k = pow(clamp(1.0 - pow(d / lampAt[i].w, 4.0), 0.0, 1.0), 2.0) / max(d, 24.0);
      vLamp += lampLight[i] * k;
      vLampWay += (viewMatrix * vec4(to / max(d, 1.0), 0.0)).xyz * (k * (lampLight[i].r + lampLight[i].g + lampLight[i].b) + 1e-6);
    }
    vLampWay = normalize(vLampWay);
    vec3 s = (toShadow * vec4(iPos, 1.0)).xyz;
    vSunny = s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0 ? 1.0 : mix(0.25, 1.0, step(s.z - 0.012, unpackRGBAToDepth(textureLod(shadow, s.xy, 0.0))));
  }`;
const smokeFragment = `
  ${SOLID}
  uniform sampler2D map, drift;
  uniform vec3 toSun, sunlight, toFront, frontlight, skylight, groundlight; // (ways are in the camera's own terms)
  varying vec2 vUv, vTurn;
  varying vec4 vColor, vHeat;
  varying vec3 vLife, vLamp, vLampWay;
  varying float vSunny;
  // White hot, orange, a dull red, out.
  vec3 fire(float t) {
    return vec3(smoothstep(0.12, 0.62, t) * 4.6, pow(smoothstep(0.26, 1.0, t), 1.7) * 3.4, pow(smoothstep(0.55, 1.25, t), 2.0) * 2.2);
  }
  void main() {
    float old = vLife.x;
    // It turns over as it goes: the billows are pushed about by slow noise, more the older it is.
    vec2 push = texture2D(drift, vUv * 0.55 + vLife.y * 7.3 + vec2(0.0, -0.3 * old)).rg - 0.5;
    vec2 q = clamp(vUv + push * (0.1 + 0.26 * old), 0.004, 0.996);
    float which = floor(vLife.y * 3.999);
    vec4 t = texture2D(map, (vec2(mod(which, 2.0), floor(which * 0.5)) + q) * 0.5);
    float gone = old * vLife.z;
    float a = smoothstep(gone, gone + 0.42, t.a) * vColor.a * clear_(26.0);
    if (a < 0.004) discard;
    vec2 xy = t.rg * 2.0 - 1.0;
    vec3 n = vec3(xy.x * vTurn.x - xy.y * vTurn.y, xy.x * vTurn.y + xy.y * vTurn.x, sqrt(max(0.05, 1.0 - dot(xy, xy))));
    float deep = 0.45 + 0.55 * t.b; // darker down between the billows
    vec3 light = mix(groundlight, skylight, n.y * 0.5 + 0.5) * deep;
    light += frontlight * (dot(n, toFront) * 0.4 + 0.6) * deep;
    // The sun is behind it: the side toward it is lit, and the thin edges shine.
    float thin = 1.0 - t.a;
    float ahead = pow(max(0.0, toSun.z * -1.0), 2.0);
    light += sunlight * vSunny * (pow(max(0.0, dot(n, toSun) * 0.6 + 0.4), 1.5) * deep + thin * thin * ahead * 1.6);
    light += vLamp * (max(0.0, dot(n, vLampWay) * 0.6 + 0.4) * deep + 0.18);
    vec3 c = vColor.rgb * light * 0.318;
    float hot = vHeat.w * (0.35 + 0.85 * t.a) * (0.72 + 0.56 * t.b);
    vec3 glow = vHeat.r + vHeat.g + vHeat.b > 0.0 ? vHeat.rgb * smoothstep(0.1, 0.9, hot) * hot : fire(hot);
    float flame = clamp(hot * 1.3 - 0.35, 0.0, 1.0);
    c = c * (1.0 - flame) + glow;
    // (Flame hides little of what is behind it: it adds its own light.)
    gl_FragColor = vec4(c * a, a * (1.0 - 0.55 * flame));
  }`;

/**
 * Four puffs, two by two, each heaped up out of balls: which way its surface faces (r, g), how far out it
 * stands (b), how thick it is (a).
 */
function billows(THREE, seed) {
  const N = 128;
  const R = seeded(seed);
  const data = new Uint8Array(N * 2 * N * 2 * 4);
  for (let tile = 0; tile < 4; tile++) {
    const balls = [];
    const ball = (spread, r0, r1, lift) => {
      const a = R() * Math.PI * 2;
      const d = Math.sqrt(R()) * spread;
      const r = (r0 + R() * (r1 - r0)) * (1 - 0.45 * d / 0.36);
      balls.push([0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d, lift * (1 - (d / 0.4) ** 2) + (R() - 0.5) * 0.08, r]);
    };
    for (let i = 0; i < 16; i++) ball(0.2, 0.14, 0.22, 0.02);
    for (let i = 0; i < 46; i++) ball(0.31, 0.06, 0.12, 0.12);
    for (let i = 0; i < 110; i++) ball(0.35, 0.028, 0.06, 0.2);
    const tx = (tile % 2) * N;
    const ty = (tile >> 1) * N;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = (i + 0.5) / N;
        const y = (j + 0.5) / N;
        let top = -1;
        let nx = 0;
        let ny = 0;
        let thick = 0;
        for (const [bx, by, bz, r] of balls) {
          const dx = x - bx;
          const dy = y - by;
          const h2 = r * r - dx * dx - dy * dy;
          if (h2 <= 0) continue;
          const h = Math.sqrt(h2);
          thick += h * 2;
          if (bz + h > top) {
            top = bz + h;
            nx = dx / r;
            ny = dy / r;
          }
        }
        const out = Math.sqrt((x - 0.5) ** 2 + (y - 0.5) ** 2);
        const rim = Math.max(0, Math.min(1, (0.49 - out) * 14));
        // Leaning outward as a whole, with the balls' own shape on top.
        const k = ((ty + j) * N * 2 + tx + i) * 4;
        data[k] = 128 + 127 * Math.max(-1, Math.min(1, nx * 0.62 + (x - 0.5) * 1.1));
        data[k + 1] = 128 + 127 * Math.max(-1, Math.min(1, ny * 0.62 + (y - 0.5) * 1.1));
        data[k + 2] = 255 * Math.max(0, Math.min(1, (top + 0.02) * 2.9));
        data[k + 3] = 255 * rim * (1 - Math.exp(-thick * 1.7));
      }
    }
  }
  const map = new THREE.DataTexture(data, N * 2, N * 2);
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

/** What the smoke and the soft lights share with the rest of the picture; view.js and post.js keep it up to date. */
export function smokeUniforms(THREE, drift) {
  const v3 = () => ({ value: new THREE.Vector3() });
  const colour = () => ({ value: new THREE.Color(0) });
  return {
    depth: { value: null }, frame: { value: new THREE.Vector4(1, 1, 10, 20000) },
    drift: { value: drift }, shadow: { value: null }, toShadow: { value: new THREE.Matrix4() },
    toSun: v3(), sunlight: colour(), toFront: v3(), frontlight: colour(), skylight: colour(), groundlight: colour(),
    lampAt: { value: Array.from({ length: REACH }, () => new THREE.Vector4(0, 0, 0, 1)) },
    lampLight: { value: Array.from({ length: REACH }, () => new THREE.Color(0)) },
  };
}

/** The material of a sheet of glows. (Light adds to a picture; how much is hidden, its alpha, stays as it was.) */
export const glowMaterial = (THREE, map, shared) => new THREE.ShaderMaterial({
  uniforms: { map: { value: map }, depth: shared.depth, frame: shared.frame },
  vertexShader: glowVertex, fragmentShader: glowFragment,
  transparent: true, depthTest: false, depthWrite: false,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
});

/** The material of the smoke, whose colour comes multiplied by how much of it there is. */
export const smokeMaterial = (THREE, shared) => new THREE.ShaderMaterial({
  uniforms: { map: { value: billows(THREE, 5) }, ...shared },
  vertexShader: smokeVertex, fragmentShader: smokeFragment,
  transparent: true, depthTest: false, depthWrite: false,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
});
