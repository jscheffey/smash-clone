// What the supers (js/supers.js) do to the picture on the breakable stages: how each of them can be seen coming,
// where Juice Boy or the siege gun is about to land, how far the Professor's box reaches, what goes off
// when one lands, and the fire behind whoever it landed on. The solid things are superprops3d.js's, and the
// moves themselves are in the fighters' own key poses. Everything is built with the page. Cosmetic only.
import { GADGETS } from '../config.js';
import { inOtherColours, looksLike } from '../figure.js';
import { ALT_GAUGE, COLORS } from '../juicegauge.js';
import { boxGrowth, boxReach } from '../supers.js';
import { Apparition } from './apparition.js';
import { surfaceUnder } from './bodies.js';
import { SLOT_COLORS } from './fighters.js';
import { keepAlpha } from './gear.js';
import { overhead } from './passing.js';

const PI = Math.PI;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (k) => k * k * (3 - 2 * k);
const rand = (a, b) => a + Math.random() * (b - a);
/** The way someone faces, as an angle in the scene (radians). */
const ahead = (facing) => (facing > 0 ? 0 : PI);

const HUSH = 0.17; // how much darker everything gets while one is wound up
const COMET = 80; // steps at the most that whoever took one burns for, in flight
const SPLASH = { life: 30, wide: 178, tall: 132 }; // the crown of juice: steps, and wu

const flatVertex = `
  varying vec2 vAt;
  void main() {
    vAt = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

/** On the floor: a shadow, a ring round where it will hit, and another that closes on it as it comes. */
const markFragment = `
  uniform vec3 color;
  uniform float dark, close, show, time;
  varying vec2 vAt;
  void main() {
    float r = length(vAt), a = atan(vAt.y, vAt.x);
    float edge = fwidth(r) * 1.2;
    float shade = (1.0 - smoothstep(0.25, 0.92, r)) * dark;
    float ring = 1.0 - smoothstep(0.028, 0.028 + edge, abs(r - 0.88));
    float dash = smoothstep(0.42, 0.5, abs(fract(a * 1.2732 + time * 0.012) - 0.5) * 2.0);
    float c = 0.88 + close * 0.9;
    float shut = (1.0 - smoothstep(0.02, 0.02 + edge, abs(r - c))) * step(0.01, close) * (1.0 - close * 0.6);
    float light = max(ring * mix(0.55, 1.0, dash), shut);
    float glow = (1.0 - smoothstep(0.0, 0.3, abs(r - 0.88))) * 0.16;
    float k = clamp(light + glow, 0.0, 1.0);
    gl_FragColor = vec4(mix(vec3(0.03, 0.01, 0.02), color * 1.7, k), max(shade * 0.8, k) * show);
  }`;

/** Down through the air over that place: light that thins out on the way up. */
const shaftFragment = `
  uniform vec3 color;
  uniform float show, time;
  varying vec2 vAt;
  void main() {
    float x = abs(vAt.x), y = vAt.y;
    float side = smoothstep(0.86, 0.98, x) * (1.0 - smoothstep(0.98, 1.0, x));
    float body = (1.0 - x * x) * 0.32;
    float run = 0.75 + 0.25 * sin(y * 26.0 + time * 0.55);
    gl_FragColor = vec4(color * 1.4, (side * 0.6 + body * run) * pow(1.0 - y, 1.7) * show);
  }`;

/** How far the box reaches: a thin line, notched like a dial, and a pulse that runs out to it with every tick. */
const reachFragment = `
  uniform vec3 color;
  uniform float show, beat, wide;
  varying vec2 vAt;
  void main() {
    float r = length(vAt), a = atan(vAt.y, vAt.x);
    float px = 1.0 / wide;
    float line = 1.0 - smoothstep(px * 1.1, px * 2.6, abs(r - 0.96));
    float notch = step(0.86, fract(a * 7.639)) * step(0.9, r) * step(r, 0.96);
    float out_ = 1.0 - beat;
    float run = (1.0 - smoothstep(0.0, 0.13, abs(r - out_ * 0.96))) * beat * step(r, 0.97);
    float fill = smoothstep(0.35, 0.96, r) * step(r, 0.96) * (0.07 + 0.12 * beat);
    float k = max(max(line * (0.55 + 0.45 * beat), notch * 0.5), run * 0.42) + fill;
    if (k < 0.004) discard;
    gl_FragColor = vec4(color * (1.2 + beat), k * show);
  }`;

export class SuperShow {
  constructor(THREE, scene) {
    this.THREE = THREE;
    this.scene = scene;
    const colour = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
    const liquid = ({ juice, drop, shine }) => ({ body: colour(juice, 1.2), edge: colour(shine, 1.3), tail: colour(drop), hex: juice, wet: 1 });
    this.colours = {
      amber: colour(0xff9a30, 2.6), hot: colour(0xffe2a0, 3.2), red: colour(0xff4a12, 2.2), violet: colour(0xb29aff, 2.4), pale: colour(0xe8e0ff, 2.6),
      soot: colour(0x2a2422), juice: liquid(COLORS), berry: liquid(ALT_GAUGE),
    };
    this.slots = SLOT_COLORS.map((c) => colour(c));
    const see = (fragmentShader, uniforms, more = {}) => new THREE.ShaderMaterial({
      vertexShader: flatVertex, fragmentShader, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, extensions: { derivatives: true }, ...more,
    });
    const put = (geo, material, order) => {
      const m = new THREE.Mesh(geo, material);
      m.renderOrder = order;
      m.frustumCulled = false;
      m.visible = false;
      scene.add(m);
      return m;
    };
    // Where something is coming down: one for each of the four, and one for each of their guns.
    const disc = new THREE.PlaneGeometry(4, 4);
    const column = new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0);
    this.marks = Array.from({ length: 6 }, () => {
      const uniforms = { color: { value: new THREE.Color() }, dark: { value: 0 }, close: { value: 0 }, show: { value: 0 }, time: { value: 0 } };
      const floor = put(disc, see(markFragment, uniforms), 2);
      floor.rotation.x = -PI / 2 + 0.05;
      return { uniforms, floor, shaft: put(column, see(shaftFragment, uniforms, { blending: THREE.AdditiveBlending }), 3), key: null };
    });
    this.circles = Array.from({ length: 4 }, () => {
      const uniforms = { color: { value: new THREE.Color() }, show: { value: 0 }, beat: { value: 0 }, wide: { value: 100 } };
      return { uniforms, mesh: put(new THREE.PlaneGeometry(2, 2), see(reachFragment, uniforms, { blending: THREE.AdditiveBlending, depthTest: false }), 6.5) };
    });
    this.crowns = [this.crown(put), this.crown(put)];
    this.cat = new Apparition(THREE, scene);
    for (const o of [...this.marks.flatMap((m) => [m.floor, m.shaft]), ...this.circles.map((c) => c.mesh)]) keepAlpha(THREE, o);
    this.reset();
    // In the very first picture, too small to see: the graphics card gets them all ready then.
    this.fresh = 2;
  }

  /** A crown of liquid thrown up out of a splash: its skin is laid again every step. */
  crown(put) {
    const { THREE } = this;
    const [round, up] = [132, 9];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((round + 1) * up * 3), 3));
    const index = [];
    for (let i = 0; i < round; i++) for (let j = 0; j < up - 1; j++) {
      const a = i * up + j;
      index.push(a, a + up, a + 1, a + up, a + up + 1, a + 1);
    }
    geo.setIndex(index);
    const material = new THREE.MeshStandardMaterial({ roughness: 0.07, transparent: true, opacity: 0.9, side: THREE.DoubleSide, emissiveIntensity: 0.3 });
    const mesh = put(geo, material, 4);
    keepAlpha(THREE, mesh);
    return { mesh, round, up, age: -1, seed: 0 };
  }

  reset() {
    this.clock = 0;
    this.hush = 0; // how dark it should be for whoever is about to
    this.comets = new Map(); // id → { left, look }: whoever was hit by one, on their way
    this.last = new Map(); // id → where Chud's fist was a step ago
    this.beats = new Map(); // id → steps since the box last ticked
    this.lands = null; // the step that the picture last jumped for one of them
    for (const m of this.marks) m.key = null;
    for (const c of this.crowns) c.age = -1;
    this.cat.reset();
    this.hide();
  }

  hide() {
    for (const o of [...this.marks.flatMap((m) => [m.floor, m.shaft]), ...this.circles.map((c) => c.mesh), ...this.crowns.map((c) => c.mesh)]) o.visible = false;
  }

  /** Juice of the colour this one is full of. */
  juice(f, game) {
    return inOtherColours(f, game.fighters) ? this.colours.berry : this.colours.juice;
  }

  // ---- Seeing it come --------------------------------------------------------------------------------

  /** Once per simulation step, before its events. */
  step(game, view) {
    const p = view.particles;
    this.clock++;
    let winding = false;
    for (const f of game.fighters) {
      const move = f.out || f.state !== 'attack' || !f.move?.super ? null : f.move;
      if (!move || f.moveId !== 'super') {
        this.last.delete(f.id);
        continue;
      }
      if (f.hitpause > 0 || f.frozen) continue;
      const art = looksLike(f.p);
      const rig = view.fighters.of(f, game);
      if (f.stateFrame < (move.spend ?? move.deploy?.frame ?? move.box?.fire ?? 0)) winding = true;
      if (f.stateFrame === 1) this.begin(f, p);
      if (art === 'brawler') this.windUp(f, move, rig, view);
      else if (art === 'kettle') this.pumpUp(f, move, game, p);
      else if (art === 'slugger' && f.charging && f.superHeld % 34 === 4) view.swings.shine(f, rig);
      else if (art === 'napoleon' && f.stateFrame === 16) view.swings.shine(f, rig, 'sabre');
      else if (art === 'professor') this.hold(f, move, rig, p);
    }
    this.hush += ((winding ? HUSH : 0) - this.hush) * (winding ? 0.12 : 0.2);
    for (const g of game.gadgets ?? []) if (g.kind === 'siege') this.gun(g, view);
    for (const pr of game.projectiles) if (!pr.dead && pr.kind === 'siegeball') this.ball(pr, view, game);
    for (const pr of game.projectiles) if (!pr.dead && pr.kind === 'wave') this.breaker(pr, game, p);
    this.burn(game, p);
    for (const c of this.crowns) if (c.age >= 0 && ++c.age > SPLASH.life) c.age = -1;
    this.cat.step(p);
  }

  /** The same for all of them: a ring in their own colour goes out over the floor. */
  begin(f, p) {
    const hex = SLOT_COLORS[f.slot % 4];
    p.ring(f.x, -f.y + 3, 24, 150, 20, hex, 0.75, true);
    p.lampAt(f.x, -f.y + 40, 260, { color: this.slots[f.slot % 4], z: 90, keep: 0.93 });
  }

  /** Chud's arm, going round: the fist heats up, throws sparks, and blows the dust about. */
  windUp(f, { spend }, rig, view) {
    const n = f.stateFrame;
    if (n >= spend) return;
    const p = view.particles;
    const { amber, hot, red } = this.colours;
    const at = view.swings.where(f, rig, 'handR');
    if (!at) return;
    const was = this.last.get(f.id) ?? at;
    this.last.set(f.id, at);
    const k = clamp((n - 8) / (spend - 8), 0, 1);
    if (!k) return;
    const [vx, vy] = [at.x - was.x, at.y - was.y];
    p.emit(p.light, { x: at.x, y: at.y, z: at.z + 4, from: 14 + 50 * k, to: 8 + 20 * k, life: 4, color: k > 0.6 ? hot : amber, alpha: 0.25 + 0.55 * k, rise: 0.5, fade: 1, spin: 0 });
    p.lampAt(at.x, at.y, 60 + 420 * k * k, { color: amber, z: 70, of: f });
    if (k > 0.25) {
      p.sparks(at.x, at.y, Math.round(1 + 5 * k), 0.5 + 12 * k, { dir: Math.atan2(vy, vx), spread: 0.4, color: k > 0.6 ? hot : amber, size: 2.4 + 1.4 * k, life: 12 + 12 * k });
    }
    if (k > 0.4) {
      // On fire by now.
      for (const s of [0, 0.5]) {
        p.emit(p.smoke, {
          x: at.x - vx * s + rand(-5, 5), y: at.y - vy * s + rand(-5, 5), z: at.z + rand(-14, 30), vx: vx * 0.1, vy: vy * 0.1 + 0.8, from: 9 + 12 * k, to: 17 + 19 * k, life: rand(9, 17),
          color: this.colours.soot, alpha: 0.75 * k, heat: 0.95 + 0.5 * k, burn: 0.35, drag: 0.9, gravity: -0.06, rise: 1, rag: 0.9,
        });
      }
    }
    if (n % 5 === 0) p.skid(f.x + rand(-14, 14), -f.y, n % 10 ? 1 : -1, 0.2 + k);
    if (k > 0.55 && n % 6 === 0) p.ring(f.x, -f.y + 3, 40 + 60 * k, 130 * k + 30, 10, 0xffb060, 0.28 * k, true);
    if (k > 0.7) view.shake(0.05, 0.22);
    if (n === spend - 5) p.sparks(at.x, at.y, 14, 10, { color: red, size: 3.4 });
  }

  /** Juice Boy with his cap on tight; and then how he goes about up there. */
  pumpUp(f, move, game, p) {
    const n = f.stateFrame;
    const { aloft } = move;
    const look = this.juice(f, game);
    if (n < aloft.from) {
      const k = n / aloft.from;
      const top = -f.y + f.p.ecbHeight * 0.98;
      if (n > 5 && n % 2 === 0) this.drops(p, f.x, top - 6, Math.round(1 + 4 * k), 3 + 5 * k, look, { dir: PI / 2, spread: 1.1 });
      if (n > 10 && n % 3 === 0) {
        p.emit(p.smoke, { x: f.x + rand(-10, 10), y: top, z: 10, vx: rand(-2, 2), vy: rand(2, 4), from: 7, to: 28, life: 20, alpha: 0.4, color: p.colours.smoke, drag: 0.92, rise: 2 });
      }
      if (n % 6 === 0) p.skid(f.x, -f.y, n % 12 ? 1 : -1, 0.3 * k);
      return;
    }
    if (f.aloft === 'rise') {
      // On a column of it.
      const out = overhead(f.y - f.p.ecbHeight);
      this.drops(p, f.x, -f.y - 4, 7, 9, look, { dir: -PI / 2, spread: 0.35, big: 1.5, z: 8 + out });
      p.emit(p.smoke, { x: f.x + rand(-9, 9), y: -f.y - 10, z: out - 6, vx: rand(-1, 1), vy: -3, from: 20, to: 54, life: 26, alpha: 0.42, color: p.colours.smoke, drag: 0.9, rise: 1 });
    } else if (f.aloft === 'hover' && this.clock % 3 === 0) {
      // It drips.
      const floor = surfaceUnder(game.stage, f.x, -40);
      if (floor) this.drops(p, f.x + rand(-26, 26), -floor.top + 330, 1, 1, look, { dir: -PI / 2, spread: 0.2, floor: -floor.top, life: 44 });
    }
  }

  /** Beads of juice from (x, y). */
  drops(p, x, y, n, speed, look, { dir = PI / 2, spread = 0.9, big = 1, floor = null, life = 30, z = 8 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = dir + rand(-spread, spread);
      const s = speed * rand(0.4, 1.15);
      p.emit(p.spark, {
        x: x + rand(-6, 6) * big, y: y + rand(-3, 3), z: z + rand(-22, 22), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(-1.6, 1.8),
        from: rand(4, 9) * big, to: 3, life: life * rand(0.6, 1.2), color: i % 4 ? look.body : look.edge, cool: look.tail, drag: 0.98, gravity: 0.46, stretch: 0.6, floor, rise: 1, fade: 0.4,
      });
    }
  }

  /** The box in his hands lights him up, brighter with every tick. */
  hold(f, { box }, rig, p) {
    const beat = (this.beats.get(f.id) ?? 99) + 1;
    this.beats.set(f.id, beat);
    if (f.boxed === null || !f.charging) return;
    const grown = boxGrowth(box, f.boxed);
    const at = this.boxAt(f, rig);
    const color = this.colours.violet.clone().lerp(this.colours.amber, clamp(grown * 1.25 - 0.25, 0, 1));
    const k = Math.max(0, 1 - beat / 9);
    p.lampAt(at.x, at.y + 6, 60 + 260 * grown + 420 * k * (0.3 + grown), { color, z: 80, of: f });
    if (this.clock % 3 === 0) {
      // Whatever it is gets out through the gap.
      p.emit(p.spark, { x: at.x + rand(-14, 14), y: at.y + 8 + 8 * grown, z: 16, vx: rand(-0.8, 0.8), vy: rand(0.6, 2.2) * (0.6 + grown), from: rand(1.6, 3.2), to: 0.6, life: rand(16, 34), color, drag: 0.97, gravity: -0.02, flutter: 0.12, rise: 3, fade: 0.8 });
    }
  }

  /** Where his box is in the scene. */
  boxAt(f, rig) {
    const root = rig.model?.extra?.sealed?.root;
    if (!root?.visible) return { x: f.x + f.facing * 24, y: -f.y + f.p.ecbHeight * 0.55 };
    const at = root.getWorldPosition((this.v ??= new this.THREE.Vector3()));
    return { x: at.x, y: at.y };
  }

  /** The siege gun: its fuse, and what leaks out of it before it goes. */
  gun(g, view) {
    if (g.fired) return;
    const p = view.particles;
    const { warn, muzzleX, muzzleY } = GADGETS.siege;
    const near = clamp(1 - g.fuse / warn, 0, 1);
    const spark = view.gear.shown.get(g.id)?.userData.spark;
    if (spark && g.age % 2 === 0) {
      const at = spark.getWorldPosition((this.v ??= new this.THREE.Vector3()));
      p.sparks(at.x, at.y, 1 + Math.round(3 * near), 3.4 + 5 * near, { dir: PI / 2, spread: 1.2, size: 2.4, life: 15 });
      if (g.age % 6 === 0) p.emit(p.smoke, { x: at.x, y: at.y + 6, z: 4, vx: rand(-0.4, 0.4), vy: 1.4, from: 5, to: 20, life: 30, alpha: 0.36, color: p.colours.smoke, drag: 0.97, rise: 3 });
    }
    if (!near) return;
    const [x, y] = [g.x + g.facing * muzzleX, -g.y - muzzleY];
    p.lampAt(x + g.facing * 24, y, 90 + 520 * near * near, { color: this.colours.amber, z: 60, of: g });
    p.emit(p.smoke, { x, y, z: 8, vx: g.facing * rand(1, 3 + 3 * near), vy: rand(0.2, 1.4), from: 7, to: 30, life: 22, alpha: 0.4, heat: 0.7 * near, burn: 0.3, color: this.colours.soot, drag: 0.93, gravity: -0.03, rise: 1 });
    if (g.groundId && this.clock % 3 === 0) p.skid(g.x - g.facing * 40, -g.y - g.h / 2, -g.facing, near);
    view.shake(0.03 + 0.05 * near, 0.32);
  }

  /** What it fired: a comet of its own. */
  ball(pr, view, game) {
    const p = view.particles;
    const { hot, soot } = this.colours;
    const dir = Math.atan2(-pr.vy, pr.vx);
    for (const s of [0, 0.35, 0.7]) {
      p.emit(p.smoke, {
        x: pr.x - pr.vx * s, y: -pr.y + pr.vy * s, z: rand(-16, 6), vx: pr.vx * 0.2, vy: rand(-0.6, 0.9), from: rand(22, 32), to: rand(36, 58), life: rand(16, 32),
        color: soot, alpha: 0.7, heat: 1.35, burn: 0.34, drag: 0.92, gravity: -0.03, rise: 1, rag: 0.85,
      });
    }
    p.sparks(pr.x, -pr.y, 3, 9, { dir: dir + PI, spread: 0.7, color: hot, size: 3.2 });
    if (pr.age % 4 === 1) p.ring(pr.x, -pr.y, 26, 92, 12, 0xffe0b0, 0.4, false, dir);
    p.lampAt(pr.x, -pr.y, 620, { color: this.colours.amber, z: 90, of: pr });
    if (pr.age % 3 === 0 && surfaceUnder(game.stage, pr.x, pr.y)?.top < pr.y + 90) p.skid(pr.x, -pr.y - pr.h / 2, -Math.sign(pr.vx), 1);
  }

  /** The wave runs along the floor, throwing it up. */
  breaker(pr, game, p) {
    const by = game.fighters.find((f) => f.id === pr.owner);
    if (!by) return;
    const dir = Math.sign(pr.vx) || 1;
    this.drops(p, pr.x + dir * 16, -pr.y + 8, 2, 6, this.juice(by, game), { dir: PI / 2 - dir * 0.5, spread: 0.6, big: 0.8, life: 20 });
  }

  /** Whoever took one burns all the way. */
  burn(game, p) {
    for (const [id, c] of this.comets) {
      const f = game.fighters.find((o) => o.id === id);
      if (!f || f.out || f.state !== 'hitstun' || --c.left <= 0) {
        this.comets.delete(id);
        continue;
      }
      if (f.hitpause > 0 || f.frozen) continue;
      const speed = Math.hypot(f.vx, f.vy);
      const k = clamp((speed - 3) / 14, 0, 1) * clamp(c.left / 20, 0, 1);
      if (k <= 0) continue;
      const mid = f.p.ecbHeight * 0.5;
      for (const s of [0, 0.5]) {
        const [x, y] = [f.x - f.vx * s, -f.y + mid + f.vy * s];
        if (c.look.wet) {
          this.drops(p, x, y, 2, 4, c.look, { dir: Math.atan2(f.vy, -f.vx), spread: 0.7, big: 1.1 });
          continue;
        }
        p.emit(p.smoke, {
          x: x + rand(-8, 8), y: y + rand(-14, 14), z: rand(-24, -4), vx: f.vx * 0.22, vy: -f.vy * 0.22, from: rand(16, 24) * (0.6 + 0.5 * k), to: rand(24, 42) * (0.6 + 0.6 * k), life: rand(14, 28),
          color: this.colours.soot, alpha: 0.65 * (0.4 + 0.6 * k), heat: 1.25 * (0.5 + 0.5 * k), burn: 0.34, tint: c.look.tint ?? null, drag: 0.9, gravity: -0.03, rise: 1, rag: 0.9,
        });
      }
      p.sparks(f.x, -f.y + mid, 1 + Math.round(3 * k), 4 + 5 * k, { dir: Math.atan2(f.vy, -f.vx), spread: 0.6, color: c.look.edge, size: 3 });
      p.lampAt(f.x, -f.y + mid, 420 * k, { color: c.look.body, z: 70, of: c });
    }
  }

  // ---- What goes off ---------------------------------------------------------------------------------

  handle(e, view, game) {
    const p = view.particles;
    const x = e.x ?? 0;
    const y = -(e.y ?? 0);
    const f = () => game.fighters.find((o) => o.id === e.id);
    switch (e.type) {
      case 'hit':
        if (e.super || e.item === 'siege') this.landed(e, view, game);
        break;
      case 'super': {
        const by = f();
        if (by && looksLike(by.p) === 'brawler') this.letGo(by, view);
        break;
      }
      case 'flop': {
        // Over he goes.
        const by = f();
        if (!by) break;
        p.skid(by.x, -by.y, -by.facing, 1.2);
        p.dust(by.x, -by.y, 8, 3, 16, { alpha: 0.4 });
        break;
      }
      case 'blastoff': {
        const by = f();
        if (!by) break;
        const look = this.juice(by, game);
        const at = -by.y - 40;
        this.drops(p, by.x, at + 6, 46, 15, look, { spread: 1.35, big: 1.3 });
        p.ring(by.x, at + 6, 20, 210, 18, look.hex, 0.75, true);
        p.ring(by.x, at + 60, 10, 110, 12, 0xffffff, 0.5, false, PI / 2);
        p.dust(by.x, at, 16, 7, 24, { alpha: 0.5 });
        p.flash(by.x, at + 14, 130, look.edge, 7);
        p.lampAt(by.x, at + 30, 700, { color: look.body, keep: 0.86 });
        view.debris.explode(by.x, at, 110, 7);
        view.shake(0.5);
        view.wave(by.x, at + 30, 0.018);
        break;
      }
      case 'splashdown': {
        const by = f();
        if (by) this.splash(by, view, game);
        break;
      }
      case 'gadgetland':
        if (e.kind !== 'siege') break;
        p.dust(x, y, 22, 8.5, 30, { alpha: 0.55, up: 0.4 });
        p.ring(x, y + 4, 40, 300, 20, 0xffe0b8, 0.6, true);
        p.sparks(x, y + 6, 26, 11, { dir: PI / 2, spread: 1.4 });
        p.crumble(x, y + 12, 150, 20, p.colours.concrete, 5);
        view.debris.explode(x, y, 190, 9);
        view.debris.crumbs(x, y + 10, 0, 0, 7, 12, 'rubble', [4, 10]);
        view.shake(0.78);
        view.wave(x, y, 0.026);
        view.zoom(x, y + 30, 0.09, 40);
        break;
      case 'gadgethit':
        if (e.kind !== 'siege') break;
        p.sparks(x, y, 18, 10, { dir: e.dir > 0 ? 0.5 : PI - 0.5, spread: 0.8, size: 3.6 });
        p.star(x, y, 40, 7);
        view.shake(0.14);
        break;
      case 'siegewarn':
        p.flash(x + e.facing * GADGETS.siege.muzzleX, y - GADGETS.siege.muzzleY, 120, this.colours.amber, 9);
        break;
      case 'cannonfire':
        if (e.siege) this.fire(e, view);
        break;
      case 'boxtick':
        this.beats.set(e.id, 0);
        break;
      case 'boxblast':
        this.opened(e, view, game);
        break;
      default:
    }
  }

  /** Something this big has to be seen by everybody, but only once a step however many it hit. */
  jolt(view, x, y, { flash = 0.08, blur = 0.017, wave = 0.032, zoom = 0.13, life = 44, shake = 0.7 } = {}) {
    if (this.lands === this.clock) return false;
    this.lands = this.clock;
    if (!view.steadied) view.flashAmount = Math.max(view.flashAmount, flash);
    view.aberration = Math.max(view.aberration, blur);
    view.wave(x, y, wave);
    view.zoom(x, y, zoom, life);
    view.shake(shake);
    return true;
  }

  /** One of them has landed on somebody. */
  landed(e, view, game) {
    const p = view.particles;
    const c = this.colours;
    const by = game.fighters.find((o) => o.id === e.by);
    const [x, y] = [e.x, -e.y];
    const a = ((e.angle ?? 45) * PI) / 180;
    const dir = Math.atan2(Math.sin(a), Math.cos(a) * (e.dir || 1));
    const art = by ? looksLike(by.p) : null;
    const wet = art === 'kettle';
    const look = wet ? this.juice(by, game) : art === 'professor' ? { body: c.violet, edge: c.pale, tint: c.violet } : { body: c.amber, edge: c.hot };
    this.comets.set(e.id, { left: COMET, look });
    p.star(x, y, 92, 10, look.edge);
    if (wet || art === 'professor') return; // (theirs is one big thing for everybody: splash and opened)
    this.jolt(view, x, y);
    // Everything there is, the way they are about to go.
    p.flash(x, y, 330, c.amber, 8);
    p.flash(x, y, 150, c.pale, 5);
    p.play('blast', x, y, { size: 230, heat: 1.12, pace: 1.6, z: -26, alpha: 0.85 });
    p.play('jet', x - Math.cos(dir) * 20, y - Math.sin(dir) * 20, { size: 330, dir, heat: 1.1, pace: 1.9, z: -30, alpha: 0.85 });
    p.ring(x, y, 24, 330, 20, 0xffc070, 0.85, false, dir);
    p.ring(x, y, 16, 210, 15, 0xffffff, 0.8);
    p.ring(x + Math.cos(dir) * 70, y + Math.sin(dir) * 70, 12, 180, 17, 0xffa040, 0.7, false, dir);
    p.sparks(x, y, 44, 21, { dir, spread: 0.7, color: c.hot, size: 4, life: 34 });
    p.sparks(x, y, 26, 13, { color: c.amber, size: 3.4, life: 36 });
    for (let i = 0; i < 10; i++) {
      // Spears of light through it.
      const way = dir + rand(-0.35, 0.35) + (i % 4 ? 0 : PI);
      const s = rand(16, 34);
      p.emit(p.light, { x, y, z: 34, vx: Math.cos(way) * s, vy: Math.sin(way) * s, from: rand(8, 15), to: 2, life: rand(9, 15), color: i % 2 ? c.hot : p.colours.white, stretch: 6, drag: 0.84, alpha: 0.7, rise: 0.5, fade: 0.9 });
    }
    p.emit(p.light, { x, y, z: 42, from: 30, to: 8, long: 16, rot: 0, spin: 0, life: 11, color: c.hot, alpha: 0.6, rise: 0.5, fade: 1 });
    p.embers(x, y, 16, 60, c.amber);
    p.lampAt(x, y, 1700, { color: c.amber, z: 110, keep: 0.89 });
    view.debris.explode(x, y - 20, 200, 10);
  }

  /** Chud lets go of it. */
  letGo(f, view) {
    const p = view.particles;
    const dir = ahead(f.facing);
    const y = -f.y + f.p.ecbHeight * 0.5;
    p.play('jet', f.x - f.facing * 26, y, { size: 160, dir: dir + PI, heat: 1.05, pace: 1.9, z: -30, alpha: 0.85 });
    p.ring(f.x + f.facing * 26, y, 14, 150, 13, 0xffd0a0, 0.7, false, dir);
    p.skid(f.x - f.facing * 20, -f.y, -f.facing, 1.6);
    p.dust(f.x - f.facing * 24, -f.y, 12, 6, 22, { alpha: 0.5 });
    p.sparks(f.x + f.facing * 40, y, 22, 15, { dir, spread: 0.5, color: this.colours.hot, size: 3.6 });
    view.shake(0.3);
    view.wave(f.x + f.facing * 40, y, 0.012);
  }

  /** Juice Boy is back. */
  splash(f, view, game) {
    const p = view.particles;
    const look = this.juice(f, game);
    const [x, y] = [f.x, -f.y];
    const crown = this.crowns.reduce((a, b) => (b.age < 0 || (a.age >= 0 && b.age > a.age) ? b : a));
    Object.assign(crown, { age: 0, x, y, seed: rand(0, 9) });
    crown.mesh.material.color.copy(look.body);
    crown.mesh.material.emissive.setHex(look.hex);
    this.jolt(view, x, y + 20, { flash: 0.05, shake: 0.95, zoom: 0.12 });
    this.drops(p, x, y + 10, 64, 19, look, { spread: 1.15, big: 1.45, life: 46 });
    this.drops(p, x, y + 6, 40, 13, look, { spread: 1.5, life: 34, z: 40 });
    p.ring(x, y + 4, 40, 380, 24, look.hex, 0.9, true);
    p.ring(x, y + 26, 30, 250, 16, 0xffffff, 0.55);
    p.flash(x, y + 20, 260, look.body, 9);
    p.dust(x, y, 20, 9, 28, { alpha: 0.45, up: 0.3 });
    for (let i = 0; i < 14; i++) {
      // A mist of it, that hangs about.
      p.emit(p.smoke, { x: x + rand(-70, 70), y: y + rand(4, 60), z: rand(-40, 30), vx: rand(-4, 4), vy: rand(0.5, 4), from: 22, to: rand(60, 110), life: rand(26, 50), alpha: 0.26, color: look.tail, drag: 0.92, gravity: 0.02, rise: 2 });
    }
    p.lampAt(x, y + 60, 1200, { color: look.body, z: 110, keep: 0.9 });
    view.debris.explode(x, y, 260, 13);
    view.debris.crumbs(x, y + 16, 0, 0, 9, 14, 'rubble', [4, 11]);
  }

  /** The siege gun goes off, both ends of it. */
  fire(e, view) {
    const p = view.particles;
    const c = this.colours;
    const [x, y, way] = [e.x, -e.y, e.facing];
    const dir = ahead(way);
    const breech = x - way * (GADGETS.siege.muzzleX + 62);
    this.jolt(view, x, y, { shake: 0.9, zoom: 0.11, flash: 0.09 });
    p.flash(x, y, 420, c.amber, 9);
    p.flash(x, y, 190, p.colours.white, 6);
    p.play('jet', x, y, { size: 470, dir, heat: 1.15, pace: 1.25, z: -20 });
    for (const side of [-1, 1]) p.play('jet', x, y, { size: 250, dir: dir + side * 0.42, heat: 1.05, pace: 1.5, z: side * 20 - 24, since: -2, flip: side > 0 });
    p.play('jet', breech, y - 4, { size: 300, dir: dir + PI, heat: 1.05, pace: 1.35, z: -26 });
    p.flash(breech, y, 190, c.amber, 7);
    for (const [at, to] of [[24, 210], [90, 150]]) p.ring(x + way * at, y, 24, to, 18, 0xffd8a0, 0.8, false, dir);
    p.sparks(x, y, 46, 22, { dir, spread: 0.4, color: c.hot, size: 3.6, life: 30 });
    p.sparks(breech, y, 24, 15, { dir: dir + PI, spread: 0.6, color: c.hot });
    for (let i = 0; i < 16; i++) {
      const k = Math.random();
      p.emit(p.smoke, { x: x + way * 20 * k, y: y + rand(-10, 10), z: rand(-30, 30), vx: way * (3 + 15 * k), vy: rand(-1, 2.4), from: 18, to: rand(60, 110), life: rand(36, 70), alpha: 0.5, color: p.colours.smoke, drag: 0.88, gravity: -0.02, rise: 3 });
    }
    p.dust(x - way * 60, y - 46, 20, 8, 26, { alpha: 0.5 });
    p.lampAt(x + way * 60, y, 2000, { color: c.amber, z: 110, keep: 0.88 });
    view.debris.explode(x, y - 20, 190, 9);
    view.debris.explode(breech, y - 20, 150, 8);
  }

  /** The lid is off, one way or the other. */
  opened(e, view, game) {
    const p = view.particles;
    const c = this.colours;
    const [x, y, reach] = [e.x, -e.y, e.reach];
    const k = reach / 235;
    const by = game.fighters.find((o) => o.id === e.owner);
    this.jolt(view, x, y, { flash: 0.05 + 0.07 * k, shake: 0.35 + 0.5 * k, zoom: 0.05 + 0.08 * k, wave: 0.018 + 0.018 * k });
    view.debris.explode(x, y - 20, reach, 6 + 8 * k);
    if (e.bad) {
      // In his face.
      p.play('blast', x, y - 10, { size: reach * 3, heat: 1.05, pace: 1.1 });
      p.flash(x, y, reach * 2.4, c.amber, 7);
      p.ring(x, y, 20, reach * 1.1, 16, 0xffb070, 0.8);
      p.sparks(x, y, 50, 16, { color: c.hot, life: 36 });
      for (let i = 0; i < 12; i++) p.emit(p.smoke, { x: x + rand(-20, 20), y: y + rand(-20, 30), z: rand(-20, 24), vx: rand(-3, 3), vy: rand(0.5, 4), from: 22, to: rand(60, 100), life: rand(50, 90), alpha: 0.6, color: c.soot, drag: 0.93, gravity: -0.03, rise: 3 });
      p.embers(x, y, 14, 60);
      p.lampAt(x, y, 1500, { color: c.amber, z: 100, keep: 0.88 });
      if (by) view.fighters.of(by, game).marks.soot = 1;
      return;
    }
    p.flash(x, y, reach * 2.1, c.violet, 9);
    p.flash(x, y, reach, c.pale, 6);
    p.ring(x, y, 20, reach * 1.08, 15, 0xd8ccff, 0.95);
    p.ring(x, y, 10, reach * 0.8, 20, 0xffffff, 0.6);
    p.ring(x, y - 30, 40, reach * 1.2, 20, 0xb9a2ff, 0.6, true);
    p.sparks(x, y, Math.round(30 + 50 * k), 12 + 14 * k, { color: c.pale, life: 34, size: 3.4 });
    p.lampAt(x, y, 700 + 1500 * k, { color: c.violet, z: 120, keep: 0.92 });
    this.cat.leap({ x, y, reach, facing: by?.facing ?? 1, k });
  }

  // ---- Drawing ---------------------------------------------------------------------------------------

  draw(game, view, alpha, t) {
    if (this.fresh && --this.fresh) {
      // (the first picture of all: see the constructor)
      for (const o of [...this.marks.flatMap((m) => [m.floor, m.shaft]), ...this.circles.map((c) => c.mesh), ...this.crowns.map((c) => c.mesh)]) {
        o.visible = true;
        o.scale.setScalar(1e-4);
      }
      this.cat.warm();
      return;
    }
    this.hide();
    let used = 0;
    for (const f of game.fighters) {
      const where = f.out ? null : f.aloft;
      if (!where) continue;
      const x = lerp(f.prevX, f.x, alpha);
      const { from, rise } = f.move.aloft;
      const up = clamp((f.stateFrame + alpha - from) / rise, 0, 1);
      const falling = where === 'fall';
      const floor = surfaceUnder(game.stage, x, Math.max(f.y, -40)); // (planks don't hold him)
      if (!floor) continue;
      const far = falling ? clamp((floor.top - f.y) / f.move.aloft.height, 0, 1) : 1;
      this.mark(used++, { x, y: -floor.top, r: 82, slot: f.slot, dark: (0.35 + 0.65 * (1 - far)) * up, close: falling ? far : 0, show: up, shaft: falling ? 1 : 0.55, t });
    }
    for (const g of game.gadgets ?? []) {
      if (g.kind !== 'siege' || g.groundId || g.fired || used >= this.marks.length) continue;
      const floor = surfaceUnder(game.stage, g.x, Math.max(g.y, -20));
      const by = game.fighters.find((f) => f.id === g.owner);
      if (!floor) continue;
      const far = clamp((floor.top - g.y - g.h / 2) / 300, 0, 1);
      this.mark(used++, { x: g.x, y: -floor.top, r: 66, slot: by?.slot ?? 0, dark: 1 - 0.7 * far, close: far, show: clamp(g.age / 5, 0, 1), shaft: 0.7, t });
    }
    let n = 0;
    for (const f of game.fighters) {
      const move = f.out || f.state !== 'attack' ? null : f.move;
      if (!move?.box || f.boxed === null || n >= this.circles.length) continue;
      const { mesh, uniforms: u } = this.circles[n++];
      const reach = boxReach(move.box, f.boxed);
      const grown = boxGrowth(move.box, f.boxed);
      const beat = Math.max(0, 1 - ((this.beats.get(f.id) ?? 99) + alpha) / 11);
      mesh.visible = true;
      mesh.position.set(f.x, -f.y + f.p.ecbHeight / 2, 30);
      mesh.scale.setScalar(reach / 0.96);
      u.color.value.copy(this.colours.violet).lerp(this.colours.amber, clamp(grown * 1.25 - 0.25, 0, 1)).multiplyScalar(0.5);
      u.show.value = clamp((f.boxed + alpha) / 10, 0, 1) * (0.4 + 0.2 * grown);
      u.beat.value = beat;
      u.wide.value = reach;
    }
    for (const c of this.crowns) if (c.age >= 0) this.lay(c, c.age + alpha);
    this.cat.draw(alpha, t);
  }

  /** The `i`th mark, on the floor at (x, y). */
  mark(i, { x, y, r, slot, dark, close, show, shaft, t }) {
    const m = this.marks[i];
    if (!m) return;
    const { uniforms: u, floor } = m;
    floor.visible = m.shaft.visible = true;
    floor.position.set(x, y + 1.6, 0);
    floor.scale.set(r / 0.88, 44 / 0.88, 1); // (as deep as the floor is)
    m.shaft.position.set(x, y, -30);
    m.shaft.scale.set(r * 0.98, 150 + 190 * shaft, 1);
    u.color.value.copy(this.slots[slot % 4]);
    u.dark.value = dark;
    u.close.value = close;
    u.show.value = show;
    u.time.value = t;
  }

  /** A crown's skin, `age` steps after the splash: up and out, its rim running into fingers, and down again. */
  lay({ mesh, round, up, x, y, seed }, age) {
    const at = mesh.geometry.attributes.position;
    const k = age / SPLASH.life;
    const wide = SPLASH.wide * (0.2 + 0.8 * (1 - (1 - k) ** 2.4));
    const tall = SPLASH.tall * Math.sin(PI * clamp(k * 1.02, 0, 1) ** 0.62);
    for (let i = 0; i <= round; i++) {
      const a = ((i % round) / round) * PI * 2;
      // Fat round fingers, no two as long.
      const finger = 0.5 + (0.62 + 0.26 * Math.sin(a * 4 + seed * 3)) * (0.5 + 0.5 * Math.sin(a * 11 + seed)) ** 1.6;
      for (let j = 0; j < up; j++) {
        const v = j / (up - 1);
        const out = wide * (0.56 + 0.44 * v ** 1.5) * (1 + 0.05 * Math.sin(a * 6 + seed + age * 0.3));
        const high = tall * v * lerp(1, finger, smooth(clamp((v - 0.35) / 0.65, 0, 1)));
        at.setXYZ(i * up + j, Math.cos(a) * out, high, Math.sin(a) * out * 0.42);
      }
    }
    at.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.visible = true;
    mesh.scale.setScalar(1);
    mesh.position.set(x, y, 0);
    mesh.material.opacity = 0.9 * clamp((1 - k) * 3.5, 0, 1);
  }
}
