// What a fight leaves on the fighters: soot from a blast, brick or concrete dust from going through
// things, blue from the toilet, and scuffs that build up with damage. The first three wear off. Marks
// works out how much of each there is (pure: it reads events); addMarks paints them on a model.
// Cosmetic only.

export const MARKS = {
  reach: 1.35, // × a blast's radius: this far away it still leaves some soot
  soot: 1 / 560, // of it lost a step,
  dust: 1 / 520,
  wet: 1 / 360,
  slam: 9, // wu/frame: hitting the floor this fast raises some dust,
  engine: 0.8, // and this much soot for coming out of a jet engine
  scuffs: [30, 130], // damage at which they begin, and are all there
  shaken: 0.62, // of the dust still on after each hit
};

// What each thing somebody goes through leaves on them.
const TONES = { wall: [0.36, 0.13, 0.085], deck: [0.4, 0.385, 0.36], bridge: [0.42, 0.42, 0.42] };
const COATS = { wall: 1, deck: 0.9, bridge: 0.5 };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class Marks {
  constructor() {
    this.soot = this.dust = this.wet = this.scuff = 0;
    this.tone = TONES.deck;
    this.puff = 0; // dust knocked off by this step's hit
  }

  coat(kind) {
    const k = COATS[kind];
    if (!k) return;
    if (k > this.dust || TONES[kind] === this.tone) this.dust = Math.max(this.dust, k);
    this.tone = TONES[kind];
  }

  /** One step of fighter `f`, with what happened to everybody (`events`). */
  step(f, events) {
    this.puff = 0;
    this.soot = Math.max(0, this.soot - MARKS.soot);
    this.dust = Math.max(0, this.dust - MARKS.dust);
    this.wet = Math.max(0, this.wet - MARKS.wet);
    const [from, to] = MARKS.scuffs;
    this.scuff = clamp((f.percent - from) / (to - from), 0, 1);
    for (const e of events) {
      if (e.type === 'boom') {
        if (f.invincible > 0) continue;
        const d = Math.sqrt((f.x - e.x) ** 2 + (f.y - f.p.ecbHeight / 2 - e.y) ** 2);
        this.soot = Math.max(this.soot, clamp(1.5 * (1 - d / (e.radius * MARKS.reach)), 0, 1));
      } else if (e.type === 'break' && e.cause === 'smash' && e.by === f.id) this.coat(e.kind);
      else if (e.id !== f.id) continue;
      else if ((e.type === 'bounce' || e.type === 'splat') && (e.strength ?? 0) >= MARKS.slam) {
        if (this.dust < 0.45) {
          this.dust = 0.45;
          this.tone = TONES.deck;
        }
      } else if (e.type === 'spitout') this.soot = Math.max(this.soot, MARKS.engine);
      else if (e.type === 'hit' && this.dust > 0.2) {
        this.puff = this.dust;
        this.dust *= MARKS.shaken;
      }
    }
    if (f.respawnTimer > 0) this.soot = this.dust = this.wet = 0; // as good as new
  }
}

const COMMON = `
  uniform vec4 marks; // soot, dust, wet, scuffs: 0 to 1 each
  uniform vec3 dustTone;
  uniform float faceFrom;
  varying vec3 vSpot;
  float markHash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float markNoise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(markHash(i), markHash(i + vec3(1, 0, 0)), f.x), mix(markHash(i + vec3(0, 1, 0)), markHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(markHash(i + vec3(0, 0, 1)), markHash(i + vec3(1, 0, 1)), f.x), mix(markHash(i + vec3(0, 1, 1)), markHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  // The share of a surface covered, with ragged edges: 0 is none of it, 1 nearly all.
  float markCover(float k, float n) { return smoothstep(0.0, 0.16, k * 1.18 - 0.02 - n) * step(0.001, k); }`;

const PAINT = `
  {
    // (Spread out evenly over 0 to 1, so that covering a share of it covers that share of him.)
    float coarse = smoothstep(0.24, 0.76, markNoise(vSpot * 8.0 + 3.0) * 0.72 + markNoise(vSpot * 21.0) * 0.28);
    float fine = smoothstep(0.24, 0.76, markNoise(vSpot * 19.0 + 7.0) * 0.65 + markNoise(vSpot * 45.0) * 0.35);
    // Smudges: a third of him at the worst.
    float scuffed = markCover(marks.w * 0.36, fine);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.38 + vec3(0.022, 0.014, 0.01), scuffed * 0.72);
    float dusty = markCover(marks.y * 0.9, 1.0 - coarse * 0.8 - fine * 0.2);
    diffuseColor.rgb = mix(diffuseColor.rgb, dustTone * (0.75 + 0.5 * fine), dusty * 0.62);
    float wet = markCover(min(1.0, marks.z * 1.4), 1.0 - coarse);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.13, 0.85) * (0.6 + diffuseColor.rgb), wet * 0.72);
    // Scorched in patches, clothes and limbs: never the whole of him, and a face only smudged.
    float sooty = markCover(min(1.0, marks.x * 1.3) * mix(0.62, 0.08, smoothstep(faceFrom, faceFrom + 0.05, vSpot.y)), coarse);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.027, 0.025), sooty * 0.82);
    markWet = wet;
  }`;

/**
 * Let a skinned `material` take marks: returns the uniforms to keep up to date. `height`: of the model, in
 * its own units; `face`: where its head begins, as a share of that.
 */
export function addMarks(THREE, material, height, face = 0.8) {
  const uniforms = { marks: { value: new THREE.Vector4() }, dustTone: { value: new THREE.Vector3() }, faceFrom: { value: face } };
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey?.() ?? '';
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    // (Where on him, before the skeleton bends it: marks stay put on a moving body.)
    shader.vertexShader = `varying vec3 vSpot;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>\nvSpot = position / ${height.toFixed(3)};`);
    shader.fragmentShader = `${COMMON}\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat markWet = 0.0;\n${PAINT}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, markWet);');
  };
  material.customProgramCacheKey = () => `${key}+marks`;
  material.needsUpdate = true;
  return uniforms;
}

/** Copy `marks` into its uniforms. */
export function paint(uniforms, marks) {
  uniforms.marks.value.set(marks.soot, marks.dust, marks.wet, marks.scuff);
  uniforms.dustTone.value.set(...marks.tone);
}
