// What the 3D fighters are made of. A model is one mesh with one material, painted corner by corner; this
// is how that material knows skin from denim from gold: each corner's region (`_REGION` in the model's
// file) has a kind of stuff below, and the three bytes beside it say where light can't get at (tools/
// shade.js: open, relief, thin). dress() is for a fighter's skinned mesh, dressPlain() for a prop made of
// one thing. Cosmetic, for every 3D page; the tables are pure.

/** Patterns, by number in the shader. */
const PATTERNS = ['none', 'weave', 'twill', 'knit', 'rib', 'mesh', 'grain', 'pores', 'strands', 'felt', 'wood'];

/**
 * rough, metal: as any PBR material. soft: how far light goes in, 0 to 1 (skin; a translucent jug). fuzz:
 * fibres that catch the light round the edge. pattern: [which, how many to a model unit (a fighter is 2
 * tall), how deep]. crease: how much darker down in a crease, worn: how much paler out on an edge.
 */
export const KINDS = {
  skin: { rough: 0.52, soft: 1, fuzz: 0.1, pattern: ['pores', 210, 0.05], crease: 0.34, worn: 0.06 },
  lip: { rough: 0.36, soft: 0.4, crease: 0.3 },
  hair: { rough: 0.5, soft: 0.2, fuzz: 0.2, pattern: ['strands', 120, 0.4], crease: 0.9, worn: 0.15 },
  eye: { rough: 0.05, crease: 0.35 },
  teeth: { rough: 0.16, soft: 0.5, crease: 0.6 },
  inside: { rough: 0.6, crease: 0.8 },
  cotton: { rough: 0.92, fuzz: 0.45, pattern: ['weave', 170, 0.18], crease: 0.62, worn: 0.12 },
  denim: { rough: 0.86, fuzz: 0.3, pattern: ['twill', 120, 0.3], crease: 0.8, worn: 0.7 },
  wool: { rough: 1, fuzz: 0.9, pattern: ['felt', 120, 0.3], crease: 0.8, worn: 0.2 },
  knit: { rough: 1, fuzz: 1, pattern: ['knit', 34, 0.5], crease: 0.85, worn: 0.2 },
  rib: { rough: 1, fuzz: 0.8, pattern: ['rib', 84, 0.36], crease: 0.8, worn: 0.2 },
  jersey: { rough: 0.68, fuzz: 0.35, pattern: ['mesh', 84, 0.24], crease: 0.7, worn: 0.12 },
  satin: { rough: 0.36, fuzz: 0.3, crease: 0.75, worn: 0.25 },
  leather: { rough: 0.42, pattern: ['grain', 90, 0.22], crease: 0.8, worn: 0.45 },
  suede: { rough: 0.95, fuzz: 0.6, pattern: ['felt', 170, 0.12], crease: 0.7, worn: 0.3 },
  polished: { rough: 0.24, pattern: ['grain', 60, 0.08], crease: 0.8, worn: 0.35 },
  rubber: { rough: 0.8, crease: 0.7, worn: 0.1 },
  gold: { rough: 0.26, metal: 1, crease: 0.9, worn: 0.2 },
  jug: { rough: 0.3, soft: 0.8, crease: 0.55, worn: 0.3 },
  cap: { rough: 0.42, soft: 0.2, crease: 0.8, worn: 0.25 },
  wood: { rough: 0.36, pattern: ['wood', 24, 0.3] },
};

/** What each region is, by its name; a fighter's `stuff` in models3d.js has the last word. */
export const REGIONS = {
  skin: 'skin', hand: 'skin', crease: 'skin', lid: 'skin', lip: 'lip',
  hair: 'hair', brow: 'hair', beard: 'hair', stache: 'hair',
  eye: 'eye', iris: 'eye', pupil: 'eye', glint: 'eye',
  teeth: 'teeth', toothgap: 'inside', mouth: 'inside', tongue: 'lip', gum: 'lip',
  jacket: 'wool', trim: 'rib', stripe: 'rib', sleeve: 'cotton', tee: 'cotton', shirt: 'cotton', wrap: 'cotton',
  jeans: 'denim', belt: 'leather', gold: 'gold', star: 'polished', buckle: 'gold', button: 'gold', stud: 'gold',
  shoe: 'leather', shoewhite: 'leather', sole: 'rubber', lace: 'cotton', glove: 'leather', glovedark: 'leather',
};

const PLAIN = { rough: 0.72, metal: 0, soft: 0, fuzz: 0, pattern: ['none', 1, 0], crease: 0.6, worn: 0 };

/** A kind's twelve numbers, as the shader takes them: three groups of four. */
export function numbers(kind) {
  const k = { ...PLAIN, ...KINDS[kind] };
  const [name, many, deep] = k.pattern;
  return [[k.rough, k.metal, k.soft, k.fuzz], [PATTERNS.indexOf(name), many, deep, kind === 'eye' ? 1 : 0], [k.crease, k.worn]];
}

/** The kind of every region of a model, in the file's order. */
export const kindsOf = (regions, own = {}) => regions.map((r) => own[r] ?? REGIONS[r] ?? null);

export const MOST = 32; // regions to a model

/** How wet everybody is, 0 to 1: shared by every material here. Only the Demolition Site's storm sets it. */
export const SOAK = { value: 0 };

const VERTEX = `
#ifdef DRESS_ONE
  uniform vec4 stuffA, stuffB;
  uniform vec2 stuffC;
  uniform vec4 stuffAlong; // which way its grain runs, and model units to one of its own
#else
  attribute vec4 shade; // region, open, relief, thin
  uniform vec4 stuffA[${MOST}];
  uniform vec4 stuffB[${MOST}];
  uniform vec2 stuffC[${MOST}];
#endif
flat varying vec4 vStuffA;
flat varying vec4 vStuffB;
flat varying vec2 vStuffC;
varying vec3 vShade;
varying vec3 vRest;
varying vec3 vRestN;
varying vec3 vStrand, vCombed;`;

const PLACE = `
#ifdef DRESS_ONE
  vStuffA = stuffA;
  vStuffB = stuffB;
  vStuffC = stuffC;
  vShade = vec3(1.0, 0.5, 0.0);
  vRest = position * stuffAlong.w;
  vCombed = stuffAlong.xyz;
  vStrand = normalMatrix * vCombed;
#else
  int stuff = int(shade.x * 255.0 + 0.5);
  vStuffA = stuffA[stuff];
  vStuffB = stuffB[stuff];
  vStuffC = stuffC[stuff];
  vShade = shade.yzw;
  vRest = position;
  // Which way his hair is combed here: an angle from straight up along the surface (tools/shade.js).
  vec3 upward = normalize(vec3(0.0, 1.0, 1e-5) - normal * normal.y);
  float comb = color.a * 6.2832;
  vCombed = upward * cos(comb) + cross(normal, upward) * sin(comb);
  vStrand = normalMatrix * (skinMatrix * vec4(vCombed, 0.0)).xyz;
#endif
  vRestN = normal;`;

const COMMON = `
#define DRESSED
flat varying vec4 vStuffA; // rough, metal, soft, fuzz
flat varying vec4 vStuffB; // pattern, how many, how deep, an eye
flat varying vec2 vStuffC; // crease, worn
varying vec3 vShade;
varying vec3 vRest;
varying vec3 vRestN;
varying vec3 vStrand, vCombed;
uniform float soak;
float dressSoft, dressFuzz, dressThin, dressPit, dressHair, dressOpen;
vec3 dressStrand;

float stuffHash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float stuffNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(stuffHash(i), stuffHash(i + vec3(1, 0, 0)), f.x), mix(stuffHash(i + vec3(0, 1, 0)), stuffHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(stuffHash(i + vec3(0, 0, 1)), stuffHash(i + vec3(1, 0, 1)), f.x), mix(stuffHash(i + vec3(0, 1, 1)), stuffHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

// How high the surface stands, 0 to 1, at \`u\` threads along and up.
float weaveAt(int kind, vec2 u) {
  if (kind == 1) { // over one, under one
    vec2 f = fract(u) - 0.5;
    float over = mod(floor(u.x) + floor(u.y), 2.0);
    return over > 0.5 ? cos(f.x * 3.1416) * (0.75 + 0.25 * cos(f.y * 6.2832)) : cos(f.y * 3.1416) * (0.75 + 0.25 * cos(f.x * 6.2832));
  }
  if (kind == 2) { // twill: slanting ridges, nicked across
    float r = fract(u.x + u.y * 0.62);
    return (0.5 - 0.5 * cos(r * 6.2832)) * (0.8 + 0.2 * cos(u.y * 6.2832));
  }
  if (kind == 3) { // stocking stitch: columns of Vs
    float x = fract(u.x) - 0.5;
    float y = u.y * 1.25 - abs(x) * 1.3;
    return (0.55 + 0.45 * cos(y * 6.2832)) * (1.0 - 0.9 * pow(abs(x) * 2.0, 6.0)) * (1.0 - 0.55 * smoothstep(0.1, 0.0, abs(x)));
  }
  if (kind == 4) return pow(abs(sin(u.x * 3.1416)), 0.7); // ribs
  if (kind == 5) { // little holes, every other row between those above
    vec2 g = vec2(u.x + 0.5 * mod(floor(u.y), 2.0), u.y);
    return smoothstep(0.16, 0.3, length(fract(g) - 0.5));
  }
  return 0.5;
}
float stuffHeight(int kind, vec3 p, vec3 w) {
  if (kind == 6) return 0.6 * stuffNoise(p) + 0.4 * abs(stuffNoise(p * 2.3 + 5.0) * 2.0 - 1.0);
  if (kind == 7) return stuffNoise(p);
  if (kind == 8 || kind == 10) return 0.6 * stuffNoise(p) + 0.4 * stuffNoise(p * 2.7);
  if (kind == 9) return 0.5 * stuffNoise(p * vec3(1.0, 0.45, 1.0)) + 0.5 * stuffNoise(p.zxy * vec3(0.9, 0.4, 0.9) + 3.0);
  return weaveAt(kind, p.zy) * w.x + weaveAt(kind, p.xz) * w.y + weaveAt(kind, p.xy) * w.z;
}`;

// Before the lights: what is here, its pattern, and the wear in its creases and on its edges.
const PAINT = `
{
  float down = saturate(1.0 - vShade.y * 2.0);
  float out1 = saturate(vShade.y * 2.0 - 1.0);
  // From across the stage a face is a few dots wide, and every line in it would make it look dirty.
  float close = smoothstep(0.013, 0.004, 0.5 * (length(dFdx(vRest)) + length(dFdy(vRest))));
  down *= mix(mix(0.75, 0.3, vStuffA.z), 1.0, close);
  dressOpen = vShade.x;
  if (vStuffB.w > 0.5) { // (eyes stay clear, deep as they lie)
    down = 0.0;
    dressOpen = 1.0;
  }
  dressSoft = vStuffA.z;
  dressFuzz = vStuffA.w;
  dressThin = vShade.z;
  dressHair = vStuffB.x > 7.5 && vStuffB.x < 8.5 ? 1.0 : 0.0;
  dressPit = mix(min(dressOpen, 1.0 - 0.55 * down), 1.0, 0.5 * dressSoft);
  // Deeper in a crease, rather than greyer; paler where it is rubbed.
  vec3 deep = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.35)) * 0.62;
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(deep, diffuseColor.rgb * vec3(0.78, 0.5, 0.44), dressSoft), down * vStuffC.x);
  float level = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (1.0 + 0.5 * (1.0 - level)) + 0.05 * vec3(0.9, 0.95, 1.0), out1 * vStuffC.y);
  // Soaked cloth and hair go darker and deeper; skin only shines.
  float drinks = soak * (1.0 - dressSoft) * (1.0 - vStuffA.y) * smoothstep(0.3, 0.8, vStuffA.x) * (1.0 - vStuffB.w);
  diffuseColor.rgb = mix(diffuseColor.rgb, pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.2)) * 0.62, drinks);
  dressFuzz *= 1.0 - 0.8 * soak;
  // Blood near the surface where he is thin.
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.1, 0.82, 0.76), dressSoft * dressThin * 0.5);
}
`;

const PATTERN = `
{
  int kind = int(vStuffB.x + 0.5);
  if (kind > 0) {
    vec3 p = vRest * vStuffB.y;
    if (kind == 8 || kind == 10) {
      // Drawn out along the locks, or the grain.
      vec3 along = normalize(vCombed);
      p -= along * dot(vRest - vec3(0.0, 0.7, 0.0), along) * vStuffB.y * 0.92;
    }
    vec3 px = dFdx(p), py = dFdy(p);
    // Too fine for the picture's own dots it is left out, or it would crawl (and stitches would look like dots themselves).
    float near = 1.0 - smoothstep(kind == 3 ? 0.1 : 0.28, kind == 3 ? 0.4 : 0.75, max(length(px), length(py)) * (kind == 8 ? 0.6 : 1.0));
    if (near > 0.01) {
      vec3 w = pow(abs(normalize(vRestN)), vec3(6.0));
      w /= w.x + w.y + w.z;
      float h = stuffHeight(kind, p, w);
      vec2 dh = vec2(stuffHeight(kind, p + px, w) - h, stuffHeight(kind, p + py, w) - h) * near * vStuffB.z;
      vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
      // (Slopes are measured in its own threads, so that they are as deep near to as far off.)
      float grid = max(1e-6, 0.5 * (length(sx) / max(1e-6, length(px)) + length(sy) / max(1e-6, length(py))));
      vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
      float det = dot(sx, r1) * faceDirection;
      vec3 slope = sign(det) * (dh.x * r1 + dh.y * r2) * grid;
      normal = normalize(abs(det) * normal - slope);
      diffuseColor.rgb *= 1.0 - (1.0 - h) * 0.55 * near * vStuffB.z;
    }
  }
  dressStrand = normalize(vStrand - normal * dot(normal, vStrand) + vec3(1e-4, 0.0, 0.0));
}
`;

const LIGHT = `
void RE_Direct_Dressed( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  float turned = dot(geometryNormal, directLight.direction);
  float dotNL = saturate(turned);
  // Into a crease only light from straight ahead of it gets.
  float into = saturate(dotNL + 2.0 * dressPit * dressPit - 0.98);
  vec3 light = directLight.color * into;
  // Red goes further round a soft thing than blue.
  vec3 round = pow(vec3(dotNL), mix(vec3(1.0), vec3(0.7, 1.04, 1.12), dressSoft));
  reflectedLight.directDiffuse += light * round * BRDF_Lambert(material.diffuseColor);
  float through = dressSoft * dressThin * (0.35 * saturate(-turned) + pow(saturate(dot(geometryViewDir, -normalize(directLight.direction + geometryNormal * 0.35))), 3.0));
  reflectedLight.directDiffuse += directLight.color * through * vec3(1.0, 0.36, 0.2) * BRDF_Lambert(material.diffuseColor);
  float edgeOn = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
  if (dressHair > 0.5) {
    // Hair shines in a band across its strands: one its own light, one its own colour.
    vec3 halfway = normalize(directLight.direction + geometryViewDir);
    float a = dot(normalize(dressStrand + geometryNormal * 0.1), halfway);
    float b = dot(normalize(dressStrand - geometryNormal * 0.16), halfway);
    float sa = sqrt(max(0.0, 1.0 - a * a)), sb = sqrt(max(0.0, 1.0 - b * b));
    vec3 shine = vec3(0.05) * pow(sa, 90.0) + (material.diffuseColor * 0.5 + 0.012) * pow(sb, 22.0);
    reflectedLight.directSpecular += light * saturate(turned * 0.7 + 0.3) * shine * 1.6;
  } else {
    reflectedLight.directSpecular += light * dotNL * BRDF_GGX(directLight.direction, geometryViewDir, geometryNormal, material);
  }
  reflectedLight.directSpecular += light * saturate(turned * 0.6 + 0.4) * dressFuzz * edgeOn * edgeOn * edgeOn * (material.diffuseColor * 0.32 + 0.012);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Dressed
`;

const AFTER = `
{
  float seen = saturate(dot(geometryNormal, geometryViewDir));
  float open = dressOpen * dressOpen;
  vec3 around = pow(vec3(open), mix(vec3(1.0), vec3(0.3, 0.6, 0.7), dressSoft));
  vec3 fill = reflectedLight.indirectDiffuse;
  reflectedLight.indirectDiffuse = fill * around * (1.0 - 0.35 * (1.0 - dressPit)) + fill * dressFuzz * pow(1.0 - seen, 3.0) * 0.55 * open;
  reflectedLight.indirectSpecular *= saturate(pow(seen + open, exp2(-16.0 * material.roughness - 1.0)) - 1.0 + open) * dressPit * mix(1.0, 0.45, dressHair);
}
`;

function patch(material, uniforms, one) {
  const before = material.onBeforeCompile;
  const key = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey() : '';
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms, { soak: SOAK });
    const define = one ? '#define DRESS_ONE\n' : '';
    shader.vertexShader = `${define}${VERTEX}\n${shader.vertexShader}`.replace('#include <project_vertex>', `${PLACE}\n#include <project_vertex>`);
    shader.fragmentShader = `${COMMON}\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.a = opacity;\n${PAINT}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= vStuffA.x * (1.0 - 0.52 * soak);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = max(metalnessFactor, vStuffA.y);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${PATTERN}`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${LIGHT}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${AFTER}`);
  };
  material.customProgramCacheKey = () => `${key}dressed${one ? '1' : ''}`;
  material.needsUpdate = true;
  return material;
}

/** Make a fighter's skinned `material` what his `regions` are. `own`: his entry's `stuff`, { region: kind }. */
export function dress(THREE, material, regions, own) {
  const all = Array.from({ length: MOST }, (_, i) => numbers(kindsOf(regions, own)[i]));
  material.roughness = 1; // (the shader multiplies this by each region's own)
  return patch(material, {
    stuffA: { value: all.map((n) => new THREE.Vector4(...n[0])) },
    stuffB: { value: all.map((n) => new THREE.Vector4(...n[1])) },
    stuffC: { value: all.map((n) => new THREE.Vector2(...n[2])) },
  }, false);
}

/**
 * Make a prop's `material` all of one `kind`. `along`: which way its grain or hair runs; `unit`: model units
 * to one of its own (its threads are as fine as his).
 */
export function dressPlain(THREE, material, kind, { along = [0, 1, 0], unit = 1 } = {}) {
  const [a, b, c] = numbers(kind);
  material.roughness = 1;
  return patch(material, {
    stuffA: { value: new THREE.Vector4(...a) },
    stuffB: { value: new THREE.Vector4(...b) },
    stuffC: { value: new THREE.Vector2(...c) },
    stuffAlong: { value: new THREE.Vector4(...along, unit) },
  }, true);
}
