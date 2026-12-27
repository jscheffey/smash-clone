// Everything at the Airport that never breaks and isn't the jet or the pier: the sky, the ground that
// goes by underneath, the terminal and the parked jets, the runway's lights and the hills. (The clouds
// are clouds.js's.)
// The jet never moves (gate.js), so all of this does: `gone` to the left, `up` down. Cosmetic only.
import { backdropUniforms, sky } from '../demolition/city.js';
import { drawLate } from '../demolition/geo.js';
import { environment, paintBackdrop } from '../demolition/world.js';
import { CLOUDS, Clouds, EYE, inside } from './clouds.js';
import { NOISE, hills, mist, noiseOf, runwayLights, wayside } from './fields.js';
import { GATE } from './gate.js';
import { morning, morningLight } from './morning.js';
import { terminal } from './terminal.js';

// From the scene toward the light that casts the shadows (behind and to the left, where the sun comes
// up) and toward the one that lights what is turned to the camera, as on the Demolition Site.
const SUN = [-0.62, 0.46, -0.64];
const FRONT = [-0.3, 0.6, 0.74];
const GROUND = -GATE.apron.top;

/** The airfield: concrete stands, then taxiway, grass and runway, painted by place so that it can slide. */
function ground(THREE, uniforms) {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { noiseMap: noiseOf(THREE) });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vPlace;
        uniform float gone, rush;
        ${NOISE}
        float line(float d, float w) { float a = fwidth(d) + 0.6; return 1.0 - smoothstep(w - a, w + a, abs(d)); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 at = vec2(vPlace.x + gone, vPlace.z);
        float far = smoothstep(1500.0, 5200.0, length(vPlace.xz));
        float mottled = aField(at * vec2(0.006, 0.011));
        float grain = aNoise(at * vec2(0.35, 0.5));
        float out_ = smoothstep(1500.0, 1640.0, at.x);           // off the stands, onto tarmac
        vec3 slab = vec3(0.17, 0.176, 0.19) * (0.75 + 0.5 * mottled) * (0.93 + 0.14 * grain);
        vec3 tar = vec3(0.085, 0.09, 0.105) * (0.75 + 0.5 * mottled) * (0.85 + 0.3 * grain);
        vec3 c = mix(slab, tar, out_);
        // The joints between the slabs smear away as it speeds up.
        vec2 q = abs(fract(at / vec2(260.0, 230.0)) - 0.5);
        float joint = max(1.0 - smoothstep(0.0, 0.008, 0.5 - q.x), 1.0 - smoothstep(0.0, 0.009, 0.5 - q.y));
        c *= 1.0 - 0.4 * joint * (1.0 - out_) * (1.0 - far);
        // Stand markings: the line the nose wheel follows, the stop bar and the engine's keep-out box.
        vec3 yellow = vec3(0.78, 0.5, 0.05);
        float stand = 1.0 - smoothstep(1200.0, 1500.0, at.x);
        float worn = 0.55 + 0.45 * aNoise(at * 0.09);
        c = mix(c, yellow, line(at.y - 0.0, 3.5) * step(-60.0, at.x) * worn * 0.85);
        c = mix(c, yellow, line(at.x - 470.0, 5.0) * step(abs(at.y), 70.0) * worn * 0.85);
        vec2 boxed = vec2(abs(at.x - 90.0) - 170.0, abs(at.y - 0.0) - 175.0);
        float rim = max(boxed.x, boxed.y);
        c = mix(c, vec3(0.62, 0.07, 0.04), line(rim, 4.0) * worn * stand * 0.8);
        float hatch = step(0.5, fract((at.x + at.y) / 46.0)) * step(-34.0, rim) * step(rim, -6.0);
        c = mix(c, vec3(0.62, 0.07, 0.04), hatch * worn * 0.42);
        // The runway: edge lines, a dashed middle, rubber where wheels touch down.
        float strip = smoothstep(2900.0, 3000.0, at.x);
        vec3 white = vec3(0.74, 0.75, 0.76) * worn;
        float dash = mix(step(fract(at.x / 620.0), 0.56), 0.56, rush);
        c = mix(c, white, line(at.y + 40.0, 9.0) * dash * strip);
        c = mix(c, white, max(line(at.y + 430.0, 7.0), line(at.y - 330.0, 7.0)) * strip);
        c *= 1.0 - 0.35 * strip * (1.0 - smoothstep(20.0, 90.0, abs(abs(at.y + 40.0) - 70.0))) * mottled;
        // Grass on the far side, mown in stripes, with longer and drier patches in it, and flowers where nobody mows.
        float g = smoothstep(1650.0, 1760.0, at.x) * (1.0 - smoothstep(-520.0, -500.0, at.y));
        float lush = aField(at * vec2(0.004, 0.009) + 3.0), rough = aField(at * vec2(0.0016, 0.0042) + 11.0);
        if (g > 0.0) {
          vec3 grass = mix(vec3(0.045, 0.1, 0.03), vec3(0.15, 0.18, 0.05), lush) * (0.7 + 0.6 * mix(grain, 0.5, far));
          grass *= 0.86 + 0.3 * smoothstep(0.46, 0.54, abs(fract(at.y / 310.0) - 0.5) * 2.0);
          float wild = smoothstep(0.55, 0.7, rough) * smoothstep(-900.0, -1000.0, at.y);
          grass = mix(grass, vec3(0.2, 0.19, 0.07), wild * 0.6);
          grass = mix(grass, vec3(0.6, 0.5, 0.3), wild * step(0.95, aHash(floor(at / vec2(9.0, 15.0)))) * (1.0 - far) * (1.0 - rush) * 0.8);
          c = mix(c, grass, g);
        }
        diffuseColor.rgb = c;
        // It rained in the night. (At speed the puddles are long streaks.)
        vec2 low = at * vec2(0.0058, 0.0105) + 7.3;
        vec2 swept = low * vec2(0.06, 1.0);
        float hollow = mix(aSmooth(low) * 0.6 + aSmooth(low * 2.1 + 5.2) * 0.26 + aSmooth(low * 6.3 + 1.7) * 0.14, aSmooth(swept) * 0.6 + aSmooth(swept * 2.7 + 5.2) * 0.4, rush);
        float pool = smoothstep(0.525, 0.575, hollow) * (1.0 - g) * (1.0 - far) * (1.0 - 0.7 * out_);
        float damp = smoothstep(0.3, 0.55, hollow) * (1.0 - g) * (1.0 - far);
        diffuseColor.rgb *= 1.0 - 0.4 * damp - 0.12 * pool;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(0.92, 0.5, damp), 0.14, pool);')
      // The low sun in the wet is a glow, not a hole burnt in the picture.
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(0.4, 0.32, 0.26));')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float graze = 1.0 - max(dot(normalize(vViewPosition), normal), 0.0);
        gl_FragColor.a = 1.0 - (pool * 0.92 + damp * (1.0 - pool) * 0.34) * (0.12 + 0.88 * pow(graze, 2.4));`);
  };
  material.customProgramCacheKey = () => 'airfield';
  const m = new THREE.Mesh(new THREE.PlaneGeometry(26000, 12000), material);
  m.rotation.x = -Math.PI / 2;
  m.position.set(0, GROUND, -4900);
  m.receiveShadow = true;
  return m;
}

/**
 * Build the backdrop into `scene`. Returns { group (what stands at the gate: slides off with it), sun,
 * update(clock, leaves, time, roll), sunDir, shafts, night }. `roll`: { gone, up, v } as drawn.
 */
export function buildWorld(THREE, renderer, scene, mats) {
  const uniforms = backdropUniforms(THREE);
  scene.add(sky(THREE, uniforms));
  scene.fog = new THREE.Fog(new THREE.Color(0x6a6c9c), 1500, 8200);
  // What shiny things reflect: wet concrete under a dark sky, with the lounge and the lamps over the stands
  // in it; then the runway; then the tops of the clouds.
  const early = environment(THREE, renderer, morningLight(0.12), false, {
    floor: [[0.05, 0.05, 0.08], [0.62, 0.42, 0.44]],
    strips: [[-55, 14, 18, 40, 12, 0xffc48a, 2.4], [10, 9, -60, 110, 5, 0xffc27a, 1.6], [20, 34, 52, 90, 3, 0xfff0dc, 5]],
  });
  const day = environment(THREE, renderer, morningLight(0.72), false, { floor: [[0.09, 0.1, 0.1], [0.95, 0.72, 0.5]], strips: [[20, 34, 52, 90, 3, 0xffffff, 4]] });
  const aloft = environment(THREE, renderer, morningLight(1), false, { floor: [[0.46, 0.44, 0.6], [1.15, 0.84, 0.66]], high: 1 });

  const ambient = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.position.set(...SUN.map((v) => v * 1600));
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -780, right: 780, top: 660, bottom: -640, near: 300, far: 2900 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 1.4;
  const front = new THREE.DirectionalLight(0xffffff, 2);
  front.position.set(...FRONT);
  const rim = new THREE.DirectionalLight(0xffffff, 1.7);
  rim.position.set(0.7, 0.45, -0.75);
  scene.add(ambient, sun, front, rim);

  const slide = { gone: { value: 0 }, rush: { value: 0 } };
  const field = ground(THREE, slide);
  scene.add(field);
  const group = new THREE.Group();
  scene.add(group);
  const gates = terminal(THREE, mats, group);
  const passing = wayside(THREE, mats, scene);
  const strip = runwayLights(THREE, scene);
  const range = hills(THREE, scene);
  const banks = mist(THREE, scene, slide, uniforms);
  const clouds = new Clouds(THREE, scene, uniforms);
  for (const p of passing) drawLate(p.object, 7);
  drawLate(group, 8);
  drawLate(field, 9);
  drawLate(range, 9.5);

  const air = { sun, sunlight: [0, 0, 0], bank: { at: [0, 0, 0], reach: 1, light: [0, 0, 0] }, thick: 0, glow: 0, mist: [0, 0, 0], slab: [30, -640], lamps: gates.lamps };
  const world = { group, sun, sunDir: uniforms.sunDir.value, shafts: 0, night: 0.6, k: 0, lights: { sun, front, ambient }, air, clouds, light: null, ripples: 0.3, crisp: 0 };
  world.update = (clock, leaves, time, { gone, up, v }) => {
    const k = morning(clock, leaves, up);
    const light = (world.light = morningLight(k));
    paintBackdrop(uniforms, light);
    uniforms.time.value = time + gone * 0.2;
    uniforms.high.value = Math.max(0, Math.min(1, (up - 300) / 900));
    ambient.color.setRGB(...light.sky);
    ambient.groundColor.setRGB(...light.ground);
    ambient.intensity = light.ambient;
    sun.color.setRGB(...light.back);
    sun.intensity = light.backPower;
    front.color.setRGB(...light.key);
    front.intensity = light.keyPower;
    rim.color.setRGB(...light.rim);
    rim.intensity = light.rimPower;
    scene.fog.color.setRGB(...light.hazeCool.map((c, i) => c * 0.6 + light.hazeWarm[i] * 0.4));
    // (Changed where nobody sees it: as the sun comes up, and in the thick of the clouds.)
    scene.environment = up > 700 ? aloft : k < 0.4 ? early : day;
    scene.environmentIntensity = light.env;
    // Lamps are bright at dawn and pale by day.
    const dark = Math.max(0, 1 - 1.5 * k);
    gates.power.value = 0.34 + 0.66 * dark;
    gates.bulbs.emissiveIntensity = 0.5 + 5.5 * dark;
    gates.eaves.emissiveIntensity = 0.3 + 1.6 * dark;
    gates.beacon.emissiveIntensity = Math.max(0, Math.sin(time * 0.045)) ** 6 * 9;
    for (const l of gates.lamps) {
      l.at[0] = l.x - gone;
      l.at[1] = l.y - up;
      l.power = gone < 1500 ? 150 * dark : 0;
    }

    slide.gone.value = gone;
    slide.rush.value = Math.max(0, Math.min(1, (v - 9) / 12));
    field.position.y = GROUND - up;
    // Once they are in the clouds nothing of the ground is to be seen again.
    const deep = inside(up - GROUND + EYE);
    const below = up - GROUND + EYE < CLOUDS.low + 420;
    field.visible = below;
    group.position.set(-gone, -up, 0);
    group.visible = gone < 7000;
    range.position.set(-gone * 0.03, GROUND - up * 0.35, 0);
    range.visible = below;
    for (const p of passing) {
      const x = ((((p.x - gone) % p.span) + p.span) % p.span) - p.span / 2;
      p.object.visible = below && x + gone > p.from;
      p.object.position.x = x;
      p.object.position.y = GROUND - up;
    }
    strip(gone, up);
    banks(up, below && gone > 200 ? 0.85 : 0, time);
    air.sunlight = light.back.map((v) => v * light.backPower);
    // In the thick of the clouds there is as much of them this side of the fight's backdrop.
    air.thick = light.thick + 0.00016 * deep;
    air.glow = 0.0006;
    air.mist = light.hazeCool.map((v, i) => (v + light.hazeWarm[i]) * 0.5 * light.misty * (1 + 0.3 * deep));
    world.crisp = 0.75 * uniforms.high.value;
    world.shafts = light.shafts;
    world.night = Math.max(0, 0.75 - 1.4 * k);
    world.k = k;
  };
  world.update(0, 2820, 0, { gone: 0, up: 0, v: 0 });
  return world;
}
