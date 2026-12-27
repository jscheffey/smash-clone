// Smoke, dust and fire on a breakable stage: film of the real thing, as near as a simulation gets to it
// (footage.js), lit here by the sun, the sky, the floodlights and whatever is burning nearby. Puffs are one
// of a few kinds, each coming apart over its life; fire.js has the bigger shows. They and the soft glows are
// drawn into a picture of their own, half the size (post.js lays it over the fight), fading out where they
// meet something solid. Cosmetic only.
import { PUFFS, SHEETS } from './films.js';

export const REACH = 3; // how many lamps light the smoke

/** What a bit of smoke or light needs to fade into what is behind it: a manual depth test, as its picture has no depth. */
export const SOLID = `
  uniform sampler2D depth;
  uniform vec4 frame; // 1 / width, 1 / height, near, far
  varying float vAway;
  // Gone within so far of something solid (soft). It may bulge out toward the camera.
  float clear_(float soft, float bulge) {
    float z = texture2D(depth, gl_FragCoord.xy * frame.xy).x * 2.0 - 1.0;
    float d = 2.0 * frame.z * frame.w / (frame.w + frame.z - z * (frame.w - frame.z));
    return clamp((d - vAway + bulge) / soft, 0.0, 1.0) * smoothstep(60.0, 160.0, vAway);
  }`;

/** A card that faces the camera: `at` where on it (-0.5..0.5), from the point it is held by. */
export const PLACE = `
  attribute vec3 iPos;
  attribute vec3 iShape; // width, height, rotation
  varying float vAway;
  vec4 placed(vec2 at, out vec2 turn) {
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    turn = vec2(cos(iShape.z), sin(iShape.z));
    vec2 q = at * iShape.xy;
    mv.xy += vec2(q.x * turn.x - q.y * turn.y, q.x * turn.y + q.y * turn.x);
    vAway = -mv.z;
    return projectionMatrix * mv;
  }`;

/** What lights a card, worked out at its corners: the lamps, and whether the sun gets there. */
export const LIGHTS = `
  uniform vec4 lampAt[${REACH}];
  uniform vec3 lampLight[${REACH}];
  uniform mat4 toShadow;
  uniform sampler2D shadow;
  varying vec3 vLamp, vLampWay;
  varying float vSunny;
  #include <packing>
  void lights(vec3 at) {
    vLamp = vec3(0.0);
    vLampWay = vec3(0.0, 0.0, 1e-3);
    for (int i = 0; i < ${REACH}; i++) {
      vec3 to = lampAt[i].xyz - at;
      float d = length(to);
      float k = pow(clamp(1.0 - pow(d / lampAt[i].w, 4.0), 0.0, 1.0), 2.0) / max(d, 24.0);
      vLamp += lampLight[i] * k;
      vLampWay += (viewMatrix * vec4(to / max(d, 1.0), 0.0)).xyz * (k * (lampLight[i].r + lampLight[i].g + lampLight[i].b) + 1e-6);
    }
    vLampWay = normalize(vLampWay);
    vec3 s = (toShadow * vec4(at, 1.0)).xyz;
    vSunny = s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0 ? 1.0 : mix(0.25, 1.0, step(s.z - 0.012, unpackRGBAToDepth(textureLod(shadow, s.xy, 0.0))));
  }`;

/**
 * The light on filmed smoke. It was filmed lit from four sides: `s` is which side the light favours (r across, g up),
 * how much gets there (b) and how thick it is (a). How it looks lit from in front or behind follows from how thick it is.
 */
export const LIT = `
  uniform vec3 toSun, sunlight, toFront, frontlight, skylight, groundlight; // (ways are in the camera's own terms)
  varying vec2 vTurn;
  varying float vFlip; // -1: the film is shown the other way round
  varying vec3 vLamp, vLampWay;
  varying float vSunny;
  float from(vec3 way, vec4 s, vec2 side) {
    vec3 v = vec3(dot(way.xy, vTurn) * vFlip, way.y * vTurn.x - way.x * vTurn.y, way.z), w = v * v;
    return s.b * (w.x * (1.0 + sign(v.x) * side.x) + w.y * (1.0 + sign(v.y) * side.y)) + w.z * (v.z > 0.0 ? 1.0 - 0.29 * s.a : sqrt(sqrt(max(0.0, 1.0 - s.a))));
  }
  vec3 lit(vec4 s) {
    vec2 side = (s.rg * 255.0 - 128.0) / 127.0;
    float up = side.y * vTurn.x + side.x * vFlip * vTurn.y;
    vec3 light = mix(groundlight, skylight, up * 0.5 + 0.5) * s.b;
    light += frontlight * from(toFront, s, side) + sunlight * (vSunny * from(toSun, s, side)) + vLamp * (0.2 + 0.8 * from(vLampWay, s, side));
    return light * 0.318;
  }
  // White hot, yellow, orange, a deep red, out: it dims faster than it changes colour.
  vec3 fire(float t) {
    float u = t * t;
    return u * (1.84 + 2.07 * min(u, 1.1)) * vec3(1.0, min(1.0, 0.085 + 0.56 * u), min(1.0, 0.006 + 0.24 * u * u));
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
    gl_Position = placed(position.xy, turn);
  }`;
const glowFragment = `
  ${SOLID}
  uniform sampler2D map;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vec4 t = texture2D(map, vUv);
    float a = t.a * vColor.a * clear_(14.0, 0.0);
    if (a < 0.003) discard;
    gl_FragColor = vec4(t.rgb * vColor.rgb * a, 0.0);
  }`;

const { cols, rows } = SHEETS.smoke;
const smokeVertex = `
  ${PLACE}
  ${LIGHTS}
  attribute vec4 iColor;
  attribute vec4 iHeat; // what it glows like (a colour, or none: fire), how hot it is
  attribute vec3 iLife; // how far gone (0..1), which it is (0..1), how ragged it gets
  varying vec4 vUvs; // where it is in the frame before and the one after
  varying vec2 vTurn;
  varying vec4 vColor, vHeat;
  varying vec2 vLife;
  varying float vFlip, vBetween;
  void main() {
    vColor = iColor;
    vHeat = iHeat;
    vLife = iLife.xz;
    gl_Position = placed(position.xy, vTurn);
    lights(iPos);
    float which = iLife.y * ${PUFFS.kinds}.0;
    vFlip = fract(which) < 0.5 ? 1.0 : -1.0;
    vec2 at = vec2(position.x * vFlip, position.y) + 0.5;
    float f = min(iLife.x, 0.999) * ${PUFFS.frames - 1}.0;
    vBetween = fract(f);
    vec2 n = floor(min(which, ${PUFFS.kinds}.0 - 0.001)) * ${PUFFS.frames}.0 + floor(f) + vec2(0.0, 1.0);
    vec2 row = floor(n / ${cols}.0);
    vUvs = vec4(vec2(n.x - row.x * ${cols}.0, row.x) + at, vec2(n.y - row.y * ${cols}.0, row.y) + at) / vec4(${cols}.0, ${rows}.0, ${cols}.0, ${rows}.0);
  }`;
const smokeFragment = `
  ${SOLID}
  ${LIT}
  uniform sampler2D puffs;
  varying vec4 vUvs, vColor, vHeat;
  varying vec2 vLife;
  varying float vBetween;
  void main() {
    vec4 s = mix(texture2D(puffs, vUvs.xy), texture2D(puffs, vUvs.zw), vBetween);
    float gone = vLife.x * vLife.y * 0.6; // it wears through, thinnest first
    float a = clamp((s.a - gone) / (1.0 - gone), 0.0, 1.0) * vColor.a * clear_(26.0, 0.0);
    if (a < 0.004) discard;
    vec3 c = vColor.rgb * lit(s);
    if (vHeat.w > 0.0) {
      float hot = vHeat.w * (0.35 + 0.65 * s.a) * (0.6 + 0.6 * s.b);
      vec3 glow = vHeat.r + vHeat.g + vHeat.b > 0.0 ? vHeat.rgb * smoothstep(0.1, 0.9, hot) * hot : fire(hot);
      c = c * (1.0 - clamp(hot * 1.3 - 0.35, 0.0, 1.0)) + glow;
    }
    gl_FragColor = vec4(c * a, a);
  }`;

/** What the smoke and the soft lights share with the rest of the picture; view.js and post.js keep it up to date. */
export function smokeUniforms(THREE, drift, film) {
  const v3 = () => ({ value: new THREE.Vector3() });
  const colour = () => ({ value: new THREE.Color(0) });
  return {
    depth: { value: null }, frame: { value: new THREE.Vector4(1, 1, 10, 20000) },
    drift: { value: drift }, puffs: { value: film.smoke }, flames: { value: film.fire }, heat: { value: film.heat }, shadow: { value: null }, toShadow: { value: new THREE.Matrix4() },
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

/** The material of smoke of any kind, whose colour comes multiplied by how much of it there is. */
export const smokeMaterial = (THREE, shared, vertexShader = smokeVertex, fragmentShader = smokeFragment) => new THREE.ShaderMaterial({
  uniforms: shared, vertexShader, fragmentShader,
  transparent: true, depthTest: false, depthWrite: false,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
});
