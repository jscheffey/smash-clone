// The sky and the city behind the Demolition Site: painted by their own shaders so that the haze is
// lit by the low sun, the towers' sides catch it, and their windows come on one by one as night
// falls (daylight.js says how far on it is). Cosmetic only.
import { FACADE, seeded } from './textures.js';

/** Where the sun goes down, flat along the ground (the scene: +x right, -z away). */
const SUNSET = [-0.4, -0.917];
const WINDOW = 24; // wu from one window, or floor, to the next
export const GROUND = -620; // what the towers stand on; the streets nearer in are higher (blocks.js)

/** The uniforms every backdrop shader shares: set once per frame by world.js. */
export function backdropUniforms(THREE) {
  const c = () => ({ value: new THREE.Color() });
  return {
    top: c(), mid: c(), horizon: c(), glow: c(), hazeWarm: c(), hazeCool: c(), cityLight: c(),
    sunDir: { value: new THREE.Vector3(SUNSET[0], 0.07, SUNSET[1]) },
    disc: { value: 1 }, stars: { value: 0 }, haze: { value: 1 }, citySun: { value: 1 }, lit: { value: 0.2 }, windowsPower: { value: 1 },
    time: { value: 0 },
    cover: { value: 0 }, flash: { value: 0 }, flashAt: { value: new THREE.Vector3(0, 0.2, -1) }, // the storm (world.js)
    high: { value: 0 }, // 0 on the ground, 1 above the clouds (the Airport's jet)
  };
}

export const sunDirection = (y) => {
  const len = Math.sqrt(SUNSET[0] * SUNSET[0] + SUNSET[1] * SUNSET[1] + y * y);
  return [SUNSET[0] / len, y / len, SUNSET[1] / len];
};

export const NOISE = `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }`;

export function sky(THREE, uniforms) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 top, mid, horizon, glow, sunDir, hazeWarm, hazeCool, flashAt;
      uniform float disc, stars, time, cover, flash, high;
      varying vec3 vDir;
      ${NOISE}
      float clouds(vec2 p) { return noise(p) * 0.5 + noise(p * 2.1 + 3.7) * 0.27 + noise(p * 4.7 + 9.1) * 0.15 + noise(p * 11.0) * 0.08; }
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.2, 1.0);
        float near = max(dot(d, sunDir), 0.0);
        float side = pow(max(dot(normalize(d.xz), normalize(sunDir.xz)), 0.0), 5.0);
        // The afterglow hugs the horizon and is strongest where the sun went down.
        vec3 low = mix(mix(mid, horizon, 0.42), horizon, side);
        vec3 c = mix(low, mid, smoothstep(0.0, mix(0.2, 0.15, high), h));
        c = mix(c, top, smoothstep(mix(0.12, 0.05, high), mix(0.52, 0.36, high), h));
        // From high up the world below lies in blue haze.
        c = mix(c, hazeCool * 0.55, high * smoothstep(-0.1, -0.45, d.y));
        float above = smoothstep(-0.02, 0.012, d.y);
        c += glow * (pow(near, 60.0) * 0.7 + pow(near, 9.0) * 0.3) * max(disc, 0.25);
        // The sun itself: small, and too bright to look at, in a glow of its own.
        c += glow * (vec3(1.5, 1.15, 0.8) * smoothstep(0.99978, 0.99988, near) * 16.0 + vec3(1.2, 1.0, 0.8) * (pow(near, 2600.0) * 2.4 + pow(near, 420.0) * 0.55)) * disc * above;
        if (stars > 0.0 && d.y > 0.03) {
          vec2 p = d.xy / (0.35 - d.z) * 260.0;
          float s = hash(floor(p));
          vec2 q = fract(p) - 0.5;
          float twinkle = 0.7 + 0.3 * sin(time * 0.03 + s * 900.0);
          c += vec3(0.8, 0.88, 1.0) * step(0.988, s) * smoothstep(0.3, 0.0, length(q)) * (0.3 + 0.7 * hash(floor(p) + 5.0)) * twinkle * stars * smoothstep(0.03, 0.2, d.y) * 1.4;
        }
        // Long evening clouds: two decks of them, lit from underneath by the sun.
        vec2 p = vec2(d.x, d.z) / (d.y + 0.14);
        float drift = time * 0.00012;
        float a = smoothstep(0.5, 0.74, clouds(vec2(p.x * 1.1 + drift, p.y * 3.4)));
        float b = smoothstep(0.52, 0.8, clouds(vec2(p.x * 2.6 - drift * 2.0, p.y * 9.0) + 17.0));
        float band = smoothstep(0.015, 0.09, h) * (1.0 - smoothstep(0.26, 0.5, h));
        vec3 dark = mix(mid, top, 0.45) * 0.85;
        vec3 fire = mix(horizon * 0.8, glow * 1.5, side);
        c = mix(c, mix(dark, fire, 0.2 + 0.65 * pow(near, 2.5)), a * band * 0.72 * (1.0 - high));
        c = mix(c, mix(dark * 1.2, fire * 1.15, 0.35 + 0.6 * side), b * band * (0.5 - 0.28 * high));
        if (cover > 0.0 && d.y > -0.06) {
          // The storm: a low ceiling of heavy cloud, seen from underneath, that comes over from the left.
          vec2 q = d.xz / (max(d.y, 0.0) + 0.2) * 1.1 + vec2(-time * 0.0011, time * 0.0003);
          vec2 push = vec2(noise(q * 1.7 + 3.1), noise(q * 1.7 + 8.7)) - 0.5;
          float n = clouds(q * 1.15 + push * 0.9) * 0.64 + clouds(q * 3.1 + push * 2.2 + 5.0) * 0.36;
          float deck = smoothstep(0.0, 0.3, n - 0.74 + cover * 2.2 - 0.66 - d.x * 0.6);
          float belly = smoothstep(0.34, 0.68, n);
          float low_ = 1.0 - smoothstep(0.0, 0.36, d.y);
          vec3 grey = mix(mix(mid, top, 0.45) * 0.62, top * 0.42, belly);
          // The last of the sun, or the city, on the undersides of it.
          grey += (mix(horizon, glow, side) * (0.12 + 0.5 * side * side) + hazeWarm * 0.9) * low_ * (1.0 - 0.85 * belly);
          float near_ = max(dot(d, flashAt), 0.0);
          grey += vec3(0.5, 0.64, 1.0) * flash * (pow(near_, 60.0) * (0.35 + 1.5 * (1.0 - belly)) + pow(near_, 9.0) * (0.05 + 0.2 * (1.0 - belly)) + 0.02);
          c = mix(c, grey, deck);
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), material);
  dome.frustumCulled = false;
  dome.renderOrder = 10; // the last of the solid things: only where nothing covers it
  return dome;
}

/** The haze between here and there: warm toward the sunset, thicker low down. (Stepping back from it all adds little.) */
export const HAZE = `
  uniform vec3 hazeWarm, hazeCool, sunDir;
  uniform float haze;
  vec3 hazed(vec3 c, vec3 world) {
    vec3 d = world - cameraPosition;
    float far = length(d) - 0.85 * max(length(cameraPosition) - 1300.0, 0.0);
    float side = pow(max(dot(normalize(d.xz), normalize(sunDir.xz)), 0.0), 7.0);
    float thick = 1.0 - exp(-max(far - 1700.0, 0.0) / mix(2100.0, 3700.0, smoothstep(-300.0, 900.0, world.y)));
    return mix(c, mix(hazeCool, hazeWarm, side), clamp(thick * haze, 0.0, 0.95));
  }`;

/** The low sun only gets to the upper floors: down between the houses it is evening already. */
export const SUNLIT = `
  float sunlit(vec3 w) { return smoothstep(-320.0, 40.0, w.y + 90.0 * noise(w.xz * 0.004) - 45.0); }`;

export const WORLD_VERTEX = `
  varying vec2 vUv;
  varying vec3 vN, vW;
  void main() {
    vUv = uv;
    vN = mat3(modelMatrix) * normal;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

/** A tower's walls: `style` groups its lit windows (along a floor in offices, singly in homes). */
function walls(THREE, uniforms, maps, { group, glass }) {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms, map: { value: maps.map }, lamps: { value: maps.lamps }, group: { value: group }, glass: { value: glass } },
    vertexShader: WORLD_VERTEX,
    fragmentShader: `
      uniform sampler2D map, lamps;
      uniform vec3 cityLight, glow, top, horizon;
      uniform float citySun, lit, windowsPower, group, glass;
      varying vec2 vUv;
      varying vec3 vN, vW;
      ${NOISE}
      ${HAZE}
      ${SUNLIT}
      void main() {
        vec4 wall = texture2D(map, vUv);
        vec3 n = normalize(vN);
        vec3 eye = normalize(vW - cameraPosition);
        float open = sunlit(vW);
        float sun = max(dot(n, normalize(vec3(sunDir.x, max(sunDir.y, 0.02), sunDir.z))), 0.0) * open;
        vec3 c = wall.rgb * (cityLight * (1.4 + 0.5 * n.y) * (0.6 + 0.4 * smoothstep(-340.0, -200.0, vW.y)) + glow * sun * citySun * 5.0);
        // The panes give back the sky, and the sun itself off the sides that face it.
        vec3 r = reflect(eye, n);
        vec3 lamp = texture2D(lamps, vUv).rgb;
        float pane = 1.0 - smoothstep(0.04, 0.16, lamp.g);
        vec3 seen = mix(horizon * 0.55, top, smoothstep(-0.05, 0.45, r.y));
        c = mix(c, seen, (1.0 - pane) * glass * (0.25 + 0.75 * pow(1.0 - abs(dot(n, eye)), 3.0)));
        c += glow * pow(max(dot(r, sunDir), 0.0), 26.0) * (1.0 - pane) * citySun * 5.0 * open;
        // Every window has its own time to come on. The lower floors and the houses close by, which are what the
        // fighters are seen against, stay dimmer, so that nobody is lost among the lights.
        float calm = mix(1.0, smoothstep(-420.0, 420.0, vW.y) * 0.7 + 0.3, smoothstep(0.2, 0.42, lit)) * mix(0.4, 1.0, smoothstep(1900.0, 3100.0, length(vW.xz)));
        vec2 cell = floor(vUv * vec2(${FACADE.cols}.0, ${FACADE.rows}.0));
        float when = hash(vec2(floor(cell.x / group), cell.y) + 0.17) * 0.75 + hash(cell + 3.1) * 0.25;
        c += lamp * smoothstep(when - 0.02, when + 0.02, lit) * windowsPower * calm * (0.35 + 0.65 * hash(cell + 7.7));
        gl_FragColor = vec4(hazed(c, vW), 1.0);
      }`,
  });
}

/** Plain far-off stuff: roofs, tanks, masts, the bridge. Without a `color`, each corner has its own (`tint`). */
export function plain(THREE, uniforms, color = null) {
  return new THREE.ShaderMaterial({
    uniforms: color === null ? uniforms : { ...uniforms, color: { value: new THREE.Color(color) } },
    vertexShader: color === null ? WORLD_VERTEX.replace('void main() {', 'attribute vec3 tint; varying vec3 color; void main() { color = tint;') : WORLD_VERTEX,
    fragmentShader: `
      ${color === null ? 'varying' : 'uniform'} vec3 color;
      uniform vec3 cityLight, glow;
      uniform float citySun;
      varying vec2 vUv;
      varying vec3 vN, vW;
      ${NOISE}
      ${HAZE}
      ${SUNLIT}
      void main() {
        vec3 n = normalize(vN);
        float sun = max(dot(n, normalize(vec3(sunDir.x, 0.25, sunDir.z))), 0.0) * sunlit(vW);
        gl_FragColor = vec4(hazed(color * (cityLight * (1.35 + 0.4 * n.y) + glow * sun * citySun * 5.0), vW), 1.0);
      }`,
  });
}

/**
 * Small lights a long way off (aircraft beacons, street lamps, traffic): brighter as it darkens. Each is { at, color,
 * size, blink, speed, half, along }: traffic runs along x, `half` either way of the middle, or along z either way of `along`.
 */
export function farLights(THREE, uniforms, list) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((l) => l.at), 3));
  geo.setAttribute('tint', new THREE.Float32BufferAttribute(list.flatMap((l) => l.color), 3));
  // Its size (wu), blink rate, and for traffic how fast it runs and the road's half length (less than nothing: along z).
  geo.setAttribute('kind', new THREE.Float32BufferAttribute(list.flatMap((l) => [l.size, l.blink ?? 0, l.speed ?? 0, (l.half ?? 0) * (l.along === undefined ? 1 : -1)]), 4));
  geo.setAttribute('along', new THREE.Float32BufferAttribute(list.map((l) => l.along ?? 0), 1));
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: { ...uniforms, tall: { value: 720 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 tint;
      attribute vec4 kind;
      attribute float along;
      uniform float time, lit, tall;
      varying vec3 vC;
      void main() {
        vec3 p = position;
        if (kind.w > 0.0) p.x = mod(p.x + kind.w + time * kind.z, kind.w * 2.0) - kind.w;
        else if (kind.w < 0.0) p.z = along + mod(p.z - along - kind.w + time * kind.z, -kind.w * 2.0) + kind.w;
        float on = kind.y > 0.0 ? smoothstep(0.6, 0.95, sin(time * kind.y + p.x)) : 1.0;
        vC = tint * on * smoothstep(0.1, 0.55, lit);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = max(1.5, kind.x * projectionMatrix[1][1] * tall * 0.5 / -mv.z);
      }`,
    fragmentShader: `
      varying vec3 vC;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vC * pow(max(1.0 - d, 0.0), 1.6), 1.0);
      }`,
  }));
  points.frustumCulled = false;
  points.renderOrder = 1;
  return points;
}

/** Whole windows across and up each side of a block `w` × `h` × `d`, `pane` apart; `shift` picks another floor. */
function facade(THREE, geo, w, h, d, shift, pane) {
  const uv = geo.attributes.uv;
  const floors = Math.max(1, Math.round(h / pane)) / FACADE.rows;
  // BoxGeometry's faces, four vertices each: +x, -x, +y, -y, +z, -z.
  [d, d, 0, 0, w, w].forEach((side, face) => {
    const across = Math.max(2, Math.round(side / pane)) / FACADE.cols;
    for (let i = face * 4; i < face * 4 + 4; i++) {
      if (side) uv.setXY(i, uv.getX(i) * across + (face % 3) * 5, uv.getY(i) * floors + shift);
      else uv.setXY(i, 0.001, 0.001);
    }
  });
  return geo;
}

/**
 * What a cityscape is built from: walls with windows (`styles`), plain stuff, and how to put them up in its `group`
 * (of the moment). `lights` collects the small lights far off, to be drawn together (farLights).
 */
export function cityKit(THREE, mats, uniforms) {
  const styles = [
    ['#5a5270', '#ffd58a', 'office', { group: 3, glass: 0.5 }],
    ['#4b5078', '#e4ecff', 'office', { group: 4, glass: 0.6 }],
    ['#7a6070', '#ffc46b', 'homes', { group: 1, glass: 0.35 }],
    ['#5e4a66', '#ffe0ae', 'homes', { group: 1, glass: 0.35 }],
    ['#4a5c88', '#cfe6ff', 'glass', { group: 4, glass: 1 }],
  ].map(([wall, lit, style, how], i) => walls(THREE, uniforms, mats.windows(60 + i, wall, lit, style), how));
  const roof = plain(THREE, uniforms, 0x4a4260);
  const steel = plain(THREE, uniforms, 0x6a5a70);
  const kit = { group: new THREE.Group(), styles, roof, steel, lights: [] };
  const add = (geo, material, x, y, z, turn = 0) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.rotation.y = turn;
    kit.group.add(m);
    return m;
  };
  const block = (w, h, d, x, y, z, material = roof) => add(new THREE.BoxGeometry(w, h, d), material, x, y + h / 2, z);
  /** A box with windows all round, standing at (x, y, z). `taper`: how much of its width is left at the top. */
  const tier = (w, h, d, x, y, z, material, shift, taper = 1, pane = WINDOW) => {
    const geo = facade(THREE, new THREE.BoxGeometry(w, h, d), w, h, d, shift, pane);
    if (taper !== 1) {
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * taper, p.getY(i), p.getZ(i) * taper);
      geo.computeVertexNormals();
    }
    add(geo, material, x, y + h / 2, z);
  };
  return Object.assign(kit, { add, block, tier });
}

/** The city: three rows of towers with roofs, tanks and masts, some landmarks, a bridge, traffic. */
export function city(THREE, uniforms, kit) {
  const R = seeded(77);
  const { styles, roof, steel, lights, add, block, tier } = kit;
  const red = [3.2, 0.5, 0.35];
  const ground = GROUND;
  const beacon = (x, y, z) => lights.push({ at: [x, y, z], color: red, size: 34, blink: 0.05 + R() * 0.02 });

  const tower = (x, z, w, h, far) => {
    const material = styles[Math.floor(R() * styles.length)];
    const shift = Math.floor(R() * FACADE.rows) / FACADE.rows;
    let top = ground;
    const tiers = h > 640 && R() < 0.6 ? (R() < 0.35 ? 3 : 2) : 1;
    for (let k = 0; k < tiers; k++) {
      const th = k === 0 ? h * (tiers === 1 ? 1 : 0.7) : h * (tiers === 2 ? 0.3 : 0.15);
      tier(w, th, w * 0.7, x, top, z, material, shift);
      top += th;
      add(new THREE.BoxGeometry(w + 10, 12, w * 0.7 + 10), roof, x, top + 6, z);
      if (k < tiers - 1) w *= 0.68;
    }
    top += 12;
    const kind = R();
    if (kind < 0.24 && far < 0.65) {
      const at = x + (R() - 0.5) * w * 0.4;
      for (const [lx, lz] of [[-20, -20], [20, -20], [-20, 20], [20, 20]]) block(5, 34, 5, at + lx, top, z + lz);
      add(new THREE.CylinderGeometry(30, 30, 50, 10), roof, at, top + 59, z);
      add(new THREE.ConeGeometry(34, 22, 10), roof, at, top + 95, z);
    } else if (kind < 0.55) {
      block(w * 0.34, 34 + R() * 30, w * 0.3, x - w * 0.18, top, z);
      block(w * 0.2, 18 + R() * 20, w * 0.2, x + w * 0.24, top, z);
    } else if (kind < 0.8) {
      const mast = 70 + R() * 170;
      block(6, mast, 6, x, top, z);
      block(26, 4, 4, x, top + mast * 0.6, z);
      if (mast > 120) beacon(x, top + mast + 4, z);
    }
  };

  // Near, middle and far rows. The near one is low in the middle, so there is depth to look into.
  for (let n = 0; n < 22; n++) {
    const x = -2700 + n * 257 + (R() - 0.5) * 120;
    const side = Math.min(1, Math.abs(x) / 1700);
    tower(x, -2350 - R() * 350, 170 + R() * 130, 240 + side * side * 520 + R() * 210, 0);
  }
  for (let n = 0; n < 30; n++) {
    const x = -3500 + n * 241 + (R() - 0.5) * 160;
    tower(x, -3150 - R() * 500, 150 + R() * 190, 420 + R() * R() * 760, 0.45);
  }
  for (let n = 0; n < 34; n++) {
    const x = -4700 + n * 285 + (R() - 0.5) * 200;
    tower(x, -4300 - R() * 900, 190 + R() * 220, 560 + R() * R() * 1150, 1);
  }

  // Landmarks, each a shape of its own on the skyline.
  // A tapering needle.
  tier(270, 1150, 250, 640, ground, -4050, styles[4], 0.2, 0.5);
  tier(130, 300, 120, 640, ground + 1150, -4050, styles[4], 0.4, 0.25);
  block(8, 260, 8, 640, ground + 1440, -4050, steel);
  beacon(640, ground + 1704, -4050);
  // Twin slabs joined by a bridge near the top.
  for (const x of [-560, -330]) {
    tier(130, 1010, 190, x, ground, -3850, styles[1], 0.1);
    block(100, 30, 140, x, ground + 1010, -3850);
  }
  block(110, 34, 90, -445, ground + 760, -3850, steel);
  // A round one with a crown.
  const drum = new THREE.CylinderGeometry(120, 130, 860, 24, 1, true);
  const uv = drum.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, (uv.getY(i) * 36) / FACADE.rows);
  add(drum, styles[1], 1330, ground + 430, -3500);
  add(new THREE.CylinderGeometry(132, 132, 16, 24), roof, 1330, ground + 868, -3500);
  add(new THREE.CylinderGeometry(70, 96, 70, 24), steel, 1330, ground + 910, -3500);
  add(new THREE.SphereGeometry(62, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), steel, 1330, ground + 945, -3500);
  beacon(1330, ground + 1014, -3500);

  // A suspension bridge out past the towers on the right.
  const deckY = ground + 330;
  const z = -5200;
  const piers = [900, 2700];
  block(7400, 26, 40, 900, deckY, z, steel);
  for (const x of piers) {
    for (const dz of [-16, 16]) block(34, 900, 20, x, ground, z + dz, steel);
    block(34, 40, 60, x, ground + 860, z, steel);
    block(34, 24, 60, x, ground + 620, z, steel);
    beacon(x, ground + 915, z);
  }
  const cable = (x) => {
    const span = piers[1] - piers[0];
    const u = (((x - piers[0]) % span) + span) % span / span;
    return deckY + 40 + 510 * (2 * u - 1) * (2 * u - 1);
  };
  for (let x = -600; x < 4200; x += 60) {
    const y0 = cable(x);
    const y1 = cable(x + 60);
    const link = add(new THREE.BoxGeometry(Math.sqrt(3600 + (y1 - y0) * (y1 - y0)) + 2, 9, 9), steel, x + 30, (y0 + y1) / 2, z);
    link.rotation.z = Math.atan2(y1 - y0, 60);
    block(3, y0 - deckY, 3, x, deckY, z, steel);
    lights.push({ at: [x, y0 + 8, z + 10], color: [2.4, 1.7, 0.9], size: 22 });
  }

  // Headlamps one way and tail lamps the other, over the bridge.
  const traffic = (y, depth, half, n, speed, size) => {
    for (let i = 0; i < n; i++) {
      const away = i % 2;
      const x = (R() * 2 - 1) * half;
      const v = (away ? -1 : 1) * speed * (0.75 + R() * 0.4);
      for (const dx of [0, size * 0.55]) lights.push({ at: [x + dx, y, depth + (away ? -14 : 14)], color: away ? [2.6, 0.25, 0.16] : [2.6, 2.3, 1.7], size, speed: v, half });
    }
  };
  traffic(deckY + 34, z + 26, 2600, 36, 4.2, 20);
}
