// The neighbourhood round the Demolition Site: streets on a grid, houses on the blocks between them, roofs with
// their tanks and skylights, trees, parked cars, lamps and traffic, out to where the towers stand (city.js), and
// more towers on either side for when the camera swings round. Built once, drawn as a handful of meshes in the
// city's own light and haze. Cosmetic only.
import { fuse } from './geo.js';
import { GROUND, HAZE, NOISE, WORLD_VERTEX, farLights, plain } from './city.js';
import { seeded } from './textures.js';

export const STREET = -340; // how high the streets are
const AVENUE = 2800 / 6; // from one avenue (they run away from us) to the next
const BLOCK = 430; // from one street (across) to the next
const FIRST = -1262; // the street behind the site
const SITE = { x: 1300, back: -1196, front: 2600 }; // the site's own ground, fenced off
const ROAD = { half: 44, middle: 62, walk: 13 }; // half the width of a road, of the avenue in the middle, and a pavement

/** Boxes, drums and the like, each of its own colour, as one mesh. */
class Paint {
  constructor(THREE) {
    this.THREE = THREE;
    this.color = new THREE.Color();
    this.at = [];
    this.out = [];
    this.tint = [];
  }

  /** Four corners, anticlockwise as seen from outside. */
  quad(a, b, c, d, color, normal) {
    const { r, g, b: blue } = this.color.set(color);
    for (const p of [a, b, c, a, c, d]) {
      this.at.push(...p);
      this.out.push(...normal);
      this.tint.push(r, g, blue);
    }
  }

  /** A box whose foot is at (x, y, z); `turn` about its upright, `top` another colour for its lid. */
  box(x, y, z, w, h, d, color, { turn = 0, top = color } = {}) {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const p = (sx, sy, sz) => {
      const [lx, lz] = [(sx * w) / 2, (sz * d) / 2];
      return [x + lx * cos + lz * sin, y + (sy > 0 ? h : 0), z - lx * sin + lz * cos];
    };
    this.quad(p(-1, 0, 1), p(1, 0, 1), p(1, 1, 1), p(-1, 1, 1), color, [sin, 0, cos]);
    this.quad(p(1, 0, -1), p(-1, 0, -1), p(-1, 1, -1), p(1, 1, -1), color, [-sin, 0, -cos]);
    this.quad(p(1, 0, 1), p(1, 0, -1), p(1, 1, -1), p(1, 1, 1), color, [cos, 0, -sin]);
    this.quad(p(-1, 0, -1), p(-1, 0, 1), p(-1, 1, 1), p(-1, 1, -1), color, [-cos, 0, sin]);
    this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), top, [0, 1, 0]);
  }

  /** A flat roof at height y with a wall `h` high round it, `t` thick. */
  roof(x, y, z, w, d, h, t, wall, floor) {
    const [a, b] = [w / 2, d / 2];
    this.box(x, y, z + b - t / 2, w, h, t, wall);
    this.box(x, y, z - b + t / 2, w, h, t, wall);
    this.box(x - a + t / 2, y, z, t, h, d - 2 * t, wall);
    this.box(x + a - t / 2, y, z, t, h, d - 2 * t, wall);
    this.quad([x - a, y + 1, z + b], [x + a, y + 1, z + b], [x + a, y + 1, z - b], [x - a, y + 1, z - b], floor, [0, 1, 0]);
  }

  /** A drum, or with nothing left at the top a cone: `r0` wide at the foot, `r1` at the top. */
  drum(x, y, z, r0, r1, h, color, n = 9) {
    const { r, g, b } = this.color.set(color);
    for (let i = 0; i < n; i++) {
      const [a0, a1] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
      const on = (a, radius, up) => [x + Math.cos(a) * radius, y + up, z + Math.sin(a) * radius];
      const lean = (r0 - r1) / h;
      const long = Math.sqrt(1 + lean * lean);
      const way = (a) => [Math.cos(a) / long, lean / long, Math.sin(a) / long];
      const add = (p, normal) => {
        this.at.push(...p);
        this.out.push(...normal);
        this.tint.push(r, g, b);
      };
      const [n0, n1] = [way(a0), way(a1)];
      add(on(a1, r0, 0), n1);
      add(on(a0, r0, 0), n0);
      add(on(a0, r1, h), n0);
      if (!r1) continue;
      add(on(a1, r0, 0), n1);
      add(on(a0, r1, h), n0);
      add(on(a1, r1, h), n1);
      add([x, y + h, z], [0, 1, 0]);
      add(on(a1, r1, h), [0, 1, 0]);
      add(on(a0, r1, h), [0, 1, 0]);
    }
  }

  build(material) {
    const geo = new this.THREE.BufferGeometry();
    const set = (name, list, size) => geo.setAttribute(name, new this.THREE.Float32BufferAttribute(list, size));
    set('position', this.at, 3);
    set('normal', this.out, 3);
    set('tint', this.tint, 3);
    return new this.THREE.Mesh(geo, material);
  }
}

/** The ground between it all: roads with their markings, pavements, yards, the pools of light under the lamps, and wet where it is worn. */
function streets(THREE, uniforms) {
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: WORLD_VERTEX,
    fragmentShader: `
      uniform vec3 cityLight, glow, horizon, top;
      uniform float citySun, lit, windowsPower, cover;
      varying vec3 vW;
      ${NOISE}
      ${HAZE}
      float within(float d, float reach, float soft) { return 1.0 - smoothstep(reach - soft, reach + soft, d); }
      // The light of a row of lamps \`apart\` from each other, \`off\` from it and \`on\` along it.
      float pool(float off, float on, float apart) {
        float d = (fract(on / apart) - 0.5) * apart;
        return exp(-(off * off + d * d) / 1500.0);
      }
      void main() {
        vec2 p = vec2(vW.x, vW.z - ${FIRST.toFixed(1)});
        float soft = 0.5 + 0.7 * max(fwidth(p.x), fwidth(p.y));
        vec2 k = floor(p / vec2(${AVENUE}, ${BLOCK}.0) + 0.5);
        vec2 a = abs(p - k * vec2(${AVENUE}, ${BLOCK}.0));
        float wide = abs(k.x) < 0.5 ? ${ROAD.middle}.0 : ${ROAD.half}.0;
        float av = within(a.x, wide, soft), st = within(a.y, ${ROAD.half}.0, soft);
        float road = max(av, st);
        float walk = max(within(a.x, wide + ${ROAD.walk}.0, soft), within(a.y, ${ROAD.half + ROAD.walk}.0, soft));
        float grain = noise(p * 0.045);
        vec3 yard = mix(vec3(0.05, 0.052, 0.05), vec3(0.1, 0.085, 0.08), hash(floor(p / vec2(${AVENUE}, ${BLOCK}.0)))) * (0.7 + 0.6 * grain);
        vec3 c = mix(mix(yard, vec3(0.17, 0.16, 0.17), walk), vec3(0.036, 0.036, 0.044) * (0.75 + 0.5 * grain), road);
        // Lines down the middle, and stripes where people cross.
        float runs = av * (1.0 - st), crosses = st * (1.0 - av);
        float paint = step(0.5, fract(p.y / 44.0)) * within(a.x, 1.6, soft) * runs + step(0.5, fract(p.x / 44.0)) * within(a.y, 1.6, soft) * crosses;
        paint += within(abs(a.y - ${ROAD.half + 12}.0), 7.0, soft) * step(0.5, fract(p.x / 11.0)) * runs + within(abs(a.x - wide - 12.0), 7.0, soft) * step(0.5, fract(p.y / 11.0)) * crosses;
        c = mix(c, vec3(0.42), clamp(paint, 0.0, 1.0) * 0.75 / (1.0 + soft * 0.25));
        float lamps = max(pool(a.x - wide - 4.0, p.y, ${(BLOCK / 4).toFixed(1)}) * (1.0 - st), pool(a.y - ${ROAD.half + 4}.0, p.x, ${(AVENUE / 4).toFixed(4)}) * (1.0 - av));
        vec3 warm = vec3(2.6, 1.45, 0.62) * lamps * smoothstep(0.12, 0.4, lit) * windowsPower;
        vec3 light = cityLight * 1.7 + warm;
        c *= light;
        // Wet, it gives back the sky low down ahead, the sun's own path and the lamps.
        float wet = mix(0.3, 1.0, road) * smoothstep(0.62, 0.35, noise(p * 0.011) * 0.65 + noise(p * 0.05 + 7.0) * 0.35 - cover * 0.4);
        vec3 eye = normalize(vW - cameraPosition);
        vec3 n = normalize(vec3((noise(p * 0.21) - 0.5) * 0.05, 1.0, (noise(p * 0.21 + 9.0) - 0.5) * 0.05));
        vec3 r = reflect(eye, n);
        vec3 seen = mix(horizon * 0.6, top, smoothstep(0.0, 0.5, r.y)) + glow * pow(max(dot(r, sunDir), 0.0), 60.0) * citySun * 5.0 + warm * 0.5;
        float back = 1.0 - max(dot(-eye, n), 0.0);
        c = mix(c, seen, (0.05 + 0.95 * back * back * back * back) * mix(0.12, 0.85, wet));
        gl_FragColor = vec4(hazed(c, vW), 1.0);
      }`,
  });
  // All round the site, whose own ground is the excavation (world.js).
  const far = 8600;
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const put = (x0, x1, z0, z1) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set((x0 + x1) / 2, STREET, (z0 + z1) / 2);
    m.scale.set(x1 - x0, 1, z1 - z0);
    return m;
  };
  return [put(-far, far, -far, SITE.back), put(-far, -SITE.x, SITE.back, SITE.front), put(SITE.x, far, SITE.back, SITE.front)];
}

const WALLS = ['#5d4a55', '#6b5358', '#4d4a63', '#75605c', '#514456'];
const CARS = ['#8a2f2a', '#c9c2b8', '#2c3a55', '#1d1d24', '#5b6a70', '#b07a2c', '#6d7f8c'];

const ASIDE = 0.8; // radians off straight ahead (from where the camera mostly is) that the sides begin

/**
 * Everything, in one group. `kit`: cityKit's, with the towers behind (city.js) already put up in its group. Its
 * `look(turn, half)` leaves out the sides for a camera turned so far left, seeing `half` radians either way.
 */
export function neighbourhood(THREE, uniforms, kit) {
  const R = seeded(311);
  const pick = (list) => list[Math.floor(R() * list.length)];
  const { styles, lights, tier } = kit;
  // What is behind the fight, and what is only seen when the camera swings round to one side or the other.
  const parts = [kit.group, new THREE.Group(), new THREE.Group()].map((group) => ({ group, paint: new Paint(THREE) }));
  let paint;
  const at = (x, z) => {
    const aside = Math.atan2(Math.abs(x), 1100 - z) > ASIDE;
    const part = parts[aside ? (x < 0 ? 1 : 2) : 0];
    kit.group = part.group;
    paint = part.paint;
  };

  /** A house on a lot: `pane` from one floor to the next. */
  const house = (x, z, w, d, h, pane) => {
    at(x, z);
    const style = R() < 0.62 ? styles[2 + Math.floor(R() * 2)] : pick(styles);
    tier(w, h, d, x, STREET, z, style, Math.floor(R() * 32) / 32, 1, pane);
    const wall = pick(WALLS);
    const y = STREET + h;
    paint.roof(x, y, z, w + 5, d + 5, 7, 4, wall, R() < 0.5 ? '#38343f' : '#4c454a');
    const inside = (size, room) => (R() - 0.5) * Math.max(0, room - size - 12);
    // What there is on roofs: the stairs' head, boxes, a skylight, a tank on legs.
    if (w > 70) paint.box(x + inside(26, w), y, z + inside(30, d), 26, 24, 30, wall);
    for (let i = 0; i < 3; i++) if (R() < 0.6) paint.box(x + inside(18, w), y, z + inside(16, d), 12 + R() * 9, 7 + R() * 8, 12 + R() * 8, '#6f6c76');
    if (R() < 0.42 && w > 60) {
      const [tx, tz] = [x + inside(34, w), z + inside(34, d)];
      for (const [lx, lz] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) paint.box(tx + lx, y, tz + lz, 3, 22, 3, '#2c2830');
      paint.drum(tx, y + 22, tz, 15, 15, 26, '#7a5a44');
      paint.drum(tx, y + 48, tz, 17, 0, 12, '#4a3a38');
    } else if (R() < 0.3) paint.box(x + inside(4, w), y, z + inside(4, d), 2.5, 46 + R() * 40, 2.5, '#2c2830');
  };

  const tree = (x, z, size) => {
    at(x, z);
    paint.box(x, STREET, z, 3, size, 3, '#30242a');
    const leaf = pick(['#3d4a34', '#4a4f30', '#5e4a2c', '#36452f']);
    paint.drum(x, STREET + size * 0.6, z, size * 0.34, size * 0.52, size * 0.5, leaf, 7);
    paint.drum(x, STREET + size * 1.1, z, size * 0.52, size * 0.16, size * 0.5, leaf, 7);
  };

  const car = (x, z, along) => {
    at(x, z);
    const color = pick(CARS);
    const [long, wide] = [44, 19];
    const size = (l, w) => (along ? [w, l] : [l, w]);
    const [w0, d0] = size(long, wide);
    const [w1, d1] = size(long * 0.54, wide * 0.84);
    paint.box(x, STREET + 3, z, w0, 9, d0, color);
    paint.box(x, STREET + 12, z, w1, 7, d1, '#15161c', { top: color });
  };

  const lampAt = (x, z) => {
    if (inSite(x, z, 4)) return;
    at(x, z);
    paint.box(x, STREET, z, 2.4, 44, 2.4, '#26232b');
    lights.push({ at: [x, STREET + 47, z], color: [2.3, 1.35, 0.6], size: 15 });
  };

  // The blocks. In the middle, behind the site, they stay low: the skyline is over them.
  for (let i = -13; i < 13; i++) {
    for (let k = -8; k < 3; k++) {
      const x0 = i * AVENUE + (i === 0 ? ROAD.middle : ROAD.half) + ROAD.walk;
      const x1 = (i + 1) * AVENUE - (i === -1 ? ROAD.middle : ROAD.half) - ROAD.walk;
      const z1 = FIRST - k * BLOCK - ROAD.half - ROAD.walk;
      const z0 = FIRST - (k + 1) * BLOCK + ROAD.half + ROAD.walk;
      const x = (x0 + x1) / 2;
      if (inSite(x, (z0 + z1) / 2, 0)) continue;
      const out = Math.max(0, Math.abs(x) - 1400) / 1000; // how far to the side
      const pane = Math.max(26, 44 - 7 * Math.max(0, k) - 5 * out);
      const most = Math.abs(x) < 1500 && k >= 0 ? 235 : 300;
      const lots = R() < 0.4 ? 2 : 3;
      if (k > 1 && R() < 0.5) continue; // (the first of the towers stand here)
      // Two rows of houses, back to back; now and then a yard with trees instead of one.
      for (const [near, far] of [[z1, (z0 + z1) / 2 + 12], [(z0 + z1) / 2 - 12, z0]]) {
        for (let n = 0; n < lots; n++) {
          const w = (x1 - x0) / lots;
          const cx = x0 + (n + 0.5) * w;
          if (R() < 0.12) {
            for (let t = 0; t < 5; t++) tree(cx + (R() - 0.5) * w * 0.8, near + (far - near) * R(), 44 + R() * 26);
            continue;
          }
          const floors = Math.round((90 + R() * (most - 90) + 90 * out * R()) / pane);
          const deep = (near - far) * (0.8 + 0.2 * R());
          house(cx, near - deep / 2, w - (R() < 0.3 ? 8 : 0), deep, floors * pane, pane);
        }
      }
    }
  }

  // Lamps down both sides of every road, trees along the avenue in the middle, cars parked and moving.
  for (let k = -8; k <= 3; k++) {
    const z = FIRST - k * BLOCK;
    for (let n = -52; n < 52; n++) {
      const x = (n + 0.5) * (AVENUE / 4);
      if (Math.abs(x) > (k < 0 ? 4200 : 3600)) continue;
      for (const side of [-1, 1]) lampAt(x, z + side * (ROAD.half + 4));
      if (R() < 0.5 && !inSite(x, z, 60)) car(x + R() * 40, z + (R() < 0.5 ? -1 : 1) * (ROAD.half - 12), false);
    }
    for (let n = 0; n < 26; n++) {
      const away = n % 2;
      if (k < 0) continue; // (the site is in the way)
      traffic([(R() * 2 - 1) * 3400, STREET + 6, z + (away ? -16 : 16)], away, { half: 3400 });
    }
  }
  for (let i = -9; i <= 9; i++) {
    const x = i * AVENUE;
    const wide = i ? ROAD.half : ROAD.middle;
    for (let n = -14; n < 34; n++) {
      const z = FIRST - (n + 0.5) * (BLOCK / 4);
      if (z < -2560 || z > 2100) continue;
      for (const side of [-1, 1]) {
        lampAt(x + side * (wide + 4), z);
        if (!i && z < SITE.back) tree(side * (wide + 8), z + 40, 46 + R() * 14);
      }
      if (R() < 0.4 && !inSite(x, z, 60)) car(x + (R() < 0.5 ? -1 : 1) * (wide - 12), z + R() * 30, true);
    }
    if (inSite(x, 0, 60) && i) continue;
    // Along the avenues: from the first street to the towers in the middle, the whole way beside the site.
    const [from, to] = Math.abs(x) < SITE.x ? [-3900, -1240] : [-3900, 2100];
    for (let n = 0; n < (i ? 10 : 22); n++) {
      const away = n % 2;
      traffic([x + (away ? 1 : -1) * (i ? 16 : 24), STREET + 6, from + (to - from) * R()], away, { half: (to - from) / 2, along: (from + to) / 2 });
    }
  }
  function traffic([x, y, z], away, road) {
    const speed = (away ? -1 : 1) * 3 * (0.75 + R() * 0.4);
    const side = road.along === undefined ? [0, 5] : [6, 0]; // a pair of lamps, one beside the other
    for (const s of [-1, 1]) lights.push({ at: [x + s * side[0], y, z + s * side[1]], color: away ? [2.4, 0.22, 0.14] : [2.4, 2.1, 1.5], size: 12, speed, ...road });
  }

  // Towers on either side, closing the ring that the three rows behind begin.
  for (const side of [-1, 1]) {
    for (let n = 0; n < 46; n++) {
      const a = 0.86 + n * 0.028 + R() * 0.02;
      const r = 3500 + (n % 3) * 800 + R() * 500;
      const [w, h] = [170 + R() * 190, 480 + (n % 3) * 170 + R() * R() * 720];
      const [x, z] = [side * Math.sin(a) * r, -Math.cos(a) * r];
      at(x, z);
      const style = pick(styles);
      const shift = Math.floor(R() * 32) / 32;
      const two = h > 760 && R() < 0.6;
      const h0 = two ? h * 0.7 : h;
      tier(w, h0, w * 0.75, x, GROUND, z, style, shift);
      paint.box(x, GROUND + h0, z, w + 10, 12, w * 0.75 + 10, '#4a4260');
      if (two) {
        tier(w * 0.66, h * 0.3, w * 0.5, x, GROUND + h0, z, style, shift);
        paint.box(x, GROUND + h, z, w * 0.66 + 10, 12, w * 0.5 + 10, '#4a4260');
      }
      paint.box(x - w * 0.12, GROUND + h + 12, z, w * 0.3, 30 + R() * 30, w * 0.26, '#4a4260');
    }
  }

  // The fence round the site: painted boards, a rail along the top.
  const boards = (x0, z0, x1, z1) => {
    const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 60);
    const turn = Math.atan2(-(z1 - z0), x1 - x0);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const [x, z] = [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t];
      at(x, z);
      paint.box(x, STREET, z, 58, 62, 4, i % 9 === 4 ? '#c9c2b8' : '#2f5a63', { turn });
    }
  };
  boards(-SITE.x, SITE.back, SITE.x, SITE.back);
  boards(-SITE.x - 6, SITE.back, -SITE.x - 6, 1500);
  boards(SITE.x + 6, 1500, SITE.x + 6, SITE.back);

  // And the sides of the pit under it, held back by sheet piling as the back is (world.js).
  for (const side of [-1, 1]) {
    at(side * SITE.x, 1000);
    for (let i = 0; i < 97; i++) paint.box(side * (SITE.x + (i % 2 ? 0 : 7)), -980, -660 + i * 34, 7, 640, 34, i % 2 ? '#6e564c' : '#5e4941');
    for (const y of [-420, -620, -820]) paint.box(side * (SITE.x - 12), y - 9, 950, 18, 18, 3220, '#7c6456');
  }

  const painted = plain(THREE, uniforms);
  const [behind, left, right] = parts.map((part) => fuse(THREE, part.group).add(part.paint.build(painted)));
  const all = new THREE.Group().add(behind, left, right, ...streets(THREE, uniforms), farLights(THREE, uniforms, lights));
  all.look = (turn, half) => {
    left.visible = turn + half > ASIDE - 0.08;
    right.visible = half - turn > ASIDE - 0.08;
  };
  return all;
}

/** Whether (x, z) is on the site's own ground, or within `room` of it. */
function inSite(x, z, room) {
  return Math.abs(x) < SITE.x + room && z > SITE.back - room;
}
