// The ?render=3d "juice": smear trails behind attacking limbs and cartoon dust puffs for jumps,
// landings, dashes, running, bounces and launches. Cosmetic only: reads the game and the fighter
// rigs, never changes them. Trails are sampled per drawn frame but aged in simulation frames, so
// they look the same at any refresh rate, and they hold still through hit-pause.
import { layoutOf } from './figure.js';
import { drawRallyHeat } from './render.js';

const SLOT_COLORS = [0xff4d6d, 0x3da5ff, 0xffc93c, 0x4be07a];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (lo, hi, v) => {
  const k = clamp((v - lo) / (hi - lo), 0, 1);
  return k * k * (3 - 2 * k);
};

const MAX_POINTS = 160; // ribbon points per trail, after smoothing
const SLOW = 3; // a limb tip moving this far in a step (wu) or less leaves no smear...
const FAST = 9; // ...and from here up a solid one
const MIN_STREAK = 46; // shorter smears (a jab) are drawn out to this length (wu)
const SUBDIVIDE = 6; // points drawn between two samples, along an arc about the shoulder or hip
const MAX_PUFFS = 140;
// Moves that carry the whole body: their trails follow movement through the world, not just the
// limb's own swing.
const BODY_MOVES = new Set(['dash', 'rise', 'slam']);
// A skinned model's limbs (every model uses these bone names): the pivot an arc turns about, and the tip.
const BONES = [['upperArmR', 'fingersR'], ['upperArmL', 'fingersL'], ['thighR', 'footR'], ['thighL', 'footL']];

const HEAT_SIZE = 200; // wu square of glow round a size-1 fighter
const HEAT_PIXELS = 256;

/**
 * Rally heat: the 2D renderer's own glow (drawRallyHeat), on a card behind the fighter's rig, so
 * the model stands in front of them as the 2D art does. A child of the rig's root (at its feet).
 */
export class HeatCard {
  constructor(THREE) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = HEAT_PIXELS;
    this.ctx = canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false, toneMapped: false }),
    );
    this.mesh.userData.texture = this.texture; // disposed with the rig
  }

  /** Paint this frame's glow. */
  update(f, alpha, t) {
    const L = f.kind === 'dummy' ? null : layoutOf(f);
    const size = HEAT_SIZE * (L ? Math.max(0.7, L.height / 78) : 1);
    const centre = L ? L.centreY : -40;
    const k = HEAT_PIXELS / size;
    const x = f.prevX + (f.x - f.prevX) * alpha;
    const y = f.prevY + (f.y - f.prevY) * alpha + centre;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, HEAT_PIXELS, HEAT_PIXELS);
    this.ctx.setTransform(k, 0, 0, k, HEAT_PIXELS / 2 - x * k, HEAT_PIXELS / 2 - y * k);
    drawRallyHeat(this.ctx, f, alpha, t);
    this.texture.needsUpdate = true;
    this.mesh.scale.set(size, size, 1);
    this.mesh.position.set(0, -centre, -40);
  }
}

/**
 * The part of `f`'s current move that swings: { from, to } in state frames and `heavy` (0 a tap,
 * 1 the biggest hits), or null if it isn't swinging anything.
 */
export function swingWindow(f) {
  const move = f.move;
  if (!move || f.charging) return null;
  const boxes = move.hitboxes ?? [];
  if (boxes.length) {
    const damage = Math.max(...boxes.map((h) => h.damage ?? 0));
    return {
      from: Math.min(...boxes.map((h) => h.frames[0])),
      to: Math.max(...boxes.map((h) => h.frames[1])),
      heavy: clamp((damage - 4) / 11, 0, 1),
    };
  }
  if (move.release !== undefined) return { from: move.release, to: move.release + 2, heavy: 0.6 };
  return null;
}

/**
 * The line's strokes: each unbroken run of steps the limb moved fast enough to smear, smoothed
 * into an arc about its pivot. A strike is often a single step, so the speed that matters is
 * the one that got the limb *to* a sample.
 */
export function strokesOf(samples) {
  const strokes = [];
  let open = null;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    if (a.id !== b.id || b.speed <= SLOW) {
      open = null;
      continue;
    }
    if (!open) strokes.push((open = { points: [], strength: 0, age: b.age }));
    open.strength = Math.max(open.strength, smooth(SLOW, FAST, b.speed));
    const ra = Math.hypot(a.x - a.px, a.y - a.py);
    const rb = Math.hypot(b.x - b.px, b.y - b.py);
    const from = Math.atan2(a.y - a.py, a.x - a.px);
    let turn = Math.atan2(b.y - b.py, b.x - b.px) - from;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn)); // the short way round
    // A near half-turn seen side-on is mostly a sideways swing: flatten it toward the chord.
    const bulge = clamp(1 - (Math.abs(turn) - 1.2) / 2.2, 0.4, 1);
    for (let j = open.points.length ? 1 : 0; j <= SUBDIVIDE; j++) {
      const k = j / SUBDIVIDE;
      const angle = from + turn * k;
      const r = ra + (rb - ra) * k;
      const px = a.px + (b.px - a.px) * k;
      const py = a.py + (b.py - a.py) * k;
      const cx = a.x + (b.x - a.x) * k;
      const cy = a.y + (b.y - a.y) * k;
      open.points.push({
        x: cx + (px + Math.cos(angle) * r - cx) * bulge,
        y: cy + (py + Math.sin(angle) * r - cy) * bulge,
        z: a.z + (b.z - a.z) * k,
        px,
        py,
        c: a.c + (b.c - a.c) * k,
      });
    }
  }
  for (const { points } of strokes) {
    let length = 0;
    for (let i = 1; i < points.length; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    const short = MIN_STREAK - length;
    if (short <= 0) continue;
    // Draw the tail out straight behind, so a quick jab still leaves a streak you can see.
    const [a, b] = points;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const ux = (a.x - b.x) / len;
    const uy = (a.y - b.y) / len;
    for (let j = 1; j <= SUBDIVIDE; j++) {
      const d = (short * j) / SUBDIVIDE;
      points.unshift({ ...a, x: a.x + ux * d, y: a.y + uy * d });
    }
  }
  return strokes;
}

/** A cartoon puff: a clump of round lobes, shaded underneath. */
function puffTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const lobes = [[64, 70, 34], [36, 76, 24], [92, 76, 25], [48, 48, 26], [80, 46, 24], [64, 88, 24]];
  ctx.fillStyle = '#c9c0c4';
  for (const [x, y, r] of lobes) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  for (const [x, y, r] of lobes) {
    ctx.beginPath();
    ctx.arc(x, y - 6, r * 0.82, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Fx3D {
  constructor(THREE, scene) {
    this.THREE = THREE;
    this.scene = scene;
    this.puffTex = puffTexture(THREE);
    this.puffs = []; // live puffs
    this.spare = []; // sprites to reuse
    this.rings = [];
    this.trails = new Map(); // fighter id → trail state
    this.last = new Map(); // fighter id → { state, facing, vx } of the step before
    this.tint = '#f4ece4';
    this.vec = new THREE.Vector3();
    this.colors = SLOT_COLORS.map((c) => new THREE.Color(c));
  }

  reset() {
    for (const p of this.puffs) this.release(p);
    this.puffs = [];
    for (const r of this.rings) this.dropRing(r);
    this.rings = [];
    for (const id of [...this.trails.keys()]) this.dropTrails(id);
    this.last.clear();
  }

  // ---- Dust -----------------------------------------------------------------------------------

  /** One puff. Positions and speeds are in the scene's coordinates (+y up). */
  puff({ x, y, z = 8, vx = 0, vy = 0, size = 16, life = 22, alpha = 0.72, color = this.tint }) {
    if (this.puffs.length >= MAX_PUFFS) this.release(this.puffs.shift());
    let sprite = this.spare.pop();
    if (!sprite) {
      sprite = new this.THREE.Sprite(new this.THREE.SpriteMaterial({ map: this.puffTex, transparent: true, depthWrite: false, toneMapped: false }));
    }
    sprite.material.color.set(color);
    sprite.material.rotation = (Math.random() - 0.5) * 0.9;
    sprite.position.set(x, y, z);
    this.scene.add(sprite);
    this.puffs.push({ sprite, vx, vy, size, life, age: 0, alpha });
    this.drawPuff(this.puffs[this.puffs.length - 1]);
  }

  release(p) {
    this.scene.remove(p.sprite);
    this.spare.push(p.sprite);
  }

  drawPuff(p) {
    const k = p.age / p.life;
    // Pop out fast, then swell slowly while fading.
    p.sprite.scale.setScalar(p.size * (0.55 + 0.45 * Math.min(1, p.age / 5) + 0.5 * k));
    p.sprite.material.opacity = p.alpha * Math.min(1, (1 - k) * 1.7);
  }

  /** `n` puffs kicked out both ways along the floor at (x, y). */
  burst(x, y, n, speed, size, life) {
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      const v = speed * (0.35 + Math.random() * 0.75);
      this.puff({
        x: x + side * (6 + Math.random() * 10),
        y: y + size * 0.3 + Math.random() * 4,
        z: (Math.random() - 0.3) * 34,
        vx: side * v,
        vy: Math.random() * speed * 0.28,
        size: size * (0.7 + Math.random() * 0.6),
        life: Math.round(life * (0.8 + Math.random() * 0.4)),
      });
    }
  }

  ring(x, y, grow, life, opacity = 0.75) {
    const { THREE } = this;
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(14, 19, 32),
      new THREE.MeshBasicMaterial({ color: this.tint, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y + 1.5, 0);
    this.scene.add(mesh);
    this.rings.push({ mesh, grow, life, age: 0, opacity });
  }

  dropRing(r) {
    this.scene.remove(r.mesh);
    r.mesh.geometry.dispose();
    r.mesh.material.dispose();
  }

  /** Once per simulation step: age the dust, then raise more for this step's events and movement. */
  step(game, events) {
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      if (++p.age >= p.life) {
        this.release(p);
        this.puffs.splice(i, 1);
        continue;
      }
      p.sprite.position.x += p.vx;
      p.sprite.position.y += p.vy;
      p.vx *= 0.87;
      p.vy = p.vy * 0.87 + 0.05;
      this.drawPuff(p);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      if (++r.age >= r.life) {
        this.dropRing(r);
        this.rings.splice(i, 1);
        continue;
      }
      r.mesh.scale.addScalar(r.grow);
      r.mesh.material.opacity = r.opacity * (1 - r.age / r.life);
    }
    for (const e of events) this.onEvent(e, game);
    for (const f of game.fighters) if (!f.out) this.onMovement(f, game.frame);
  }

  onEvent(e, game) {
    const x = e.x;
    const y = -(e.y ?? 0);
    if (e.type === 'jump' || e.type === 'shorthop') {
      this.burst(x, y, 7, 3.2, 17, 22);
      this.ring(x, y, 0.16, 14);
    } else if (e.type === 'doublejump') {
      // Nothing to push off: a ring of air under the feet and a couple of wisps.
      this.ring(x, y, 0.22, 18, 0.9);
      for (const side of [-1, 1]) this.puff({ x: x + side * 9, y: y - 4, vx: side * 1.2, vy: -2.2, size: 14, life: 18, alpha: 0.7 });
    } else if (e.type === 'land') {
      const k = clamp((e.speed ?? 8) / 12, 0.45, 1.5);
      this.burst(x, y, Math.round(5 + 6 * k), 3.5 + 3.5 * k, 12 + 10 * k, 13 + 8 * k);
      if (k > 0.95) this.ring(x, y, 0.3 * k, 16);
    } else if (e.type === 'bounce') {
      // A body hitting a surface: the harder, the bigger the cloud.
      const k = clamp((e.strength ?? 8) / 12, 0.5, 1.8);
      for (let i = 0; i < Math.round(8 + 6 * k); i++) {
        const along = (Math.random() - 0.5) * 2;
        const out = Math.random();
        this.puff({
          x: x + (e.ny ? along * 14 : 0),
          y: y + (e.ny ? e.ny < 0 ? 6 : -6 : 30 + along * 20),
          z: (Math.random() - 0.3) * 34,
          vx: e.ny ? along * 6 * k : e.nx * out * 5 * k,
          vy: e.ny ? -e.ny * out * 3 * k : along * 5 * k,
          size: (15 + Math.random() * 14) * k,
          life: Math.round(22 + 12 * k),
        });
      }
    } else if (e.type === 'roll') {
      this.burst(x, y, 5, 2.4, 15, 20);
    } else if (e.type === 'quake') {
      // The Slugger's bat into the ground: a wall of dust both ways.
      const at = x + (e.facing ?? 1) * 46;
      this.burst(at, y, 20, 8.5, 26, 30);
      this.ring(at, y, 0.6, 22);
    } else if (e.type === 'roar') {
      this.burst(x, y, 12, 6, 18, 22);
      this.ring(x, y, 0.55, 22);
    } else if (e.type === 'splat') {
      const f = game.fighters.find((g) => g.id === e.id);
      const mid = f ? layoutOf(f).centreY : -36;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        this.puff({ x, y: y - mid, vx: Math.cos(a) * 3, vy: Math.sin(a) * 4, size: 22, life: 26 });
      }
    }
  }

  /** Dust from feet: the burst of a dash, the skid of a turn, running, and a launch's smoke. */
  onMovement(f, frame) {
    const was = this.last.get(f.id);
    this.last.set(f.id, { state: f.state, facing: f.facing });
    const x = f.x;
    const y = -f.y;
    if (f.hitpause > 0 || f.frozen) return;
    if (f.grounded && f.move && Math.abs(f.vx) >= 4 && frame % 2 === 0) {
      // Charging along the floor in an attack (the Tackle).
      const back = -Math.sign(f.vx);
      this.puff({ x: x + back * 16, y: y + 6 + Math.random() * 6, z: (Math.random() - 0.3) * 30, vx: back * (1 + Math.random() * 2), vy: Math.random(), size: 14 + Math.random() * 10, life: 20 });
    }
    if (f.grounded && f.state === 'run') {
      const back = -f.facing;
      if (!was || was.state !== 'run' || was.facing !== f.facing) {
        const turned = was?.state === 'run';
        for (let i = 0; i < (turned ? 7 : 5); i++) {
          this.puff({
            x: x + back * (8 + Math.random() * 12),
            y: y + 6 + Math.random() * 6,
            z: (Math.random() - 0.3) * 30,
            vx: back * (1.5 + Math.random() * 3.5),
            vy: Math.random() * 1.4,
            size: 13 + Math.random() * 10,
            life: 18 + Math.floor(Math.random() * 8),
          });
        }
      } else if (Math.abs(f.vx) >= 3 && (frame + f.slot * 3) % 6 === 0) {
        this.puff({ x: x + back * 14, y: y + 5, z: (Math.random() - 0.5) * 20, vx: back * (0.5 + Math.random()), vy: 0.5, size: 10 + Math.random() * 5, life: 16, alpha: 0.7 });
      }
    }
    const speed = Math.sqrt(f.vx * f.vx + f.vy * f.vy);
    if (f.state === 'hitstun' && !f.grounded && speed >= 7) {
      const mid = layoutOf(f).centreY;
      this.puff({
        x: x - f.vx * 0.8 + (Math.random() - 0.5) * 14,
        y: y - mid + f.vy * 0.8 + (Math.random() - 0.5) * 14,
        z: -14,
        vy: 0.3,
        size: 13 + Math.min(20, speed),
        life: 20,
        alpha: 0.6,
      });
    }
  }

  // ---- Smear trails ---------------------------------------------------------------------------

  /** The limb tips to follow this frame, in scene coordinates, each with its pivot. */
  sources(f, rig, fr, swing) {
    if (rig.model) {
      const { bones, extra } = rig.model;
      // Hands and feet, and whatever else the model swings (the Slugger's bat).
      const limbs = BONES.filter(([a, b]) => bones[a] && bones[b]).map(([a, b]) => [bones[a], bones[b]]);
      return [...limbs, ...(extra?.smears?.() ?? [])].map(([from, to]) => {
        const pivot = from.getWorldPosition(this.vec);
        const [px, py] = [pivot.x, pivot.y];
        const tip = to.getWorldPosition(this.vec);
        return { px, py, x: tip.x, y: tip.y, z: tip.z };
      });
    }
    // The block fighters' arms don't reach their hitboxes, so their smear is a crescent swung
    // through the hitbox itself.
    const boxes = f.move.hitboxes;
    if (!boxes?.length) return [];
    const box = boxes.find((h) => fr < h.frames[1]) ?? boxes[boxes.length - 1];
    const centre = layoutOf(f).centreY;
    const root = rig.root.position;
    const dx = box.x * f.facing;
    const dy = -(box.y - centre);
    const reach = Math.max(34, Math.sqrt(dx * dx + dy * dy) + (box.w ?? 0) * 0.25);
    const aim = Math.atan2(dy, dx);
    const turn = Math.abs(Math.cos(aim)) > 0.3 ? Math.sign(Math.cos(aim)) : f.facing;
    const k = smooth(swing.from - 4, swing.from + 1.5, fr);
    const a = aim + turn * (1.9 - 2.25 * k);
    const px = root.x;
    const py = root.y - centre;
    return [{ px, py, x: px + Math.cos(a) * reach, y: py + Math.sin(a) * reach, z: 36 * rig.scale }];
  }

  /** Call for each fighter after it has been posed. `t` is the drawn time in simulation frames. */
  trail(f, rig, t) {
    let tr = this.trails.get(f.id);
    if (!tr) this.trails.set(f.id, (tr = { t, clock: 0, lines: [], swing: null }));
    let dt = t - tr.t;
    tr.t = t;
    if (dt < 0 || dt > 20) {
      for (const line of tr.lines) line.samples = [];
      dt = 0;
    }
    const paused = f.hitpause > 0 || f.frozen;
    if (!paused) tr.clock += dt;

    const swing = f.out ? null : swingWindow(f);
    const fr = f.stateFrame + (paused ? 0 : clamp(t - Math.floor(t), 0, 1));
    const live = swing && fr >= swing.from - 4 && fr <= swing.to + 3;
    if (live && !paused && dt > 0) {
      const id = `${f.move.pose}:${Math.round(t - f.stateFrame)}`; // one ribbon per swing
      const world = BODY_MOVES.has(f.move.pose) || !rig.model;
      const rootX = world ? 0 : rig.root.position.x;
      const rootY = world ? 0 : rig.root.position.y;
      const age = 5 + 5 * swing.heavy;
      this.sources(f, rig, fr, swing).forEach((s, i) => {
        const line = tr.lines[i] ?? (tr.lines[i] = this.makeLine(f.slot));
        const prev = line.samples[line.samples.length - 1];
        const rx = s.x - rootX;
        const ry = s.y - rootY;
        const moved = prev && prev.id === id ? Math.hypot(rx - prev.rx, ry - prev.ry) / Math.max(0.25, tr.clock - prev.c) : 0;
        line.samples.push({ ...s, rx, ry, c: tr.clock, id, speed: moved, age });
        line.width = (15 + 10 * swing.heavy) * rig.scale;
      });
    }
    // Only the limb doing the hitting smears (and a second if it's doing nearly as much, as in a
    // spin): the one that is fast and ends up near where the move lands, not the arm pulling back.
    const hit = live ? this.hitPoint(f, rig, fr) : null;
    for (const line of tr.lines) {
      line.samples = line.samples.filter((s) => tr.clock - s.c <= s.age + 1);
      const end = line.samples[line.samples.length - 1];
      const peak = line.samples.reduce((m, s) => Math.max(m, s.speed), 0);
      if (hit && end) line.near = 1 / (1 + Math.hypot(end.x - hit.x, end.y - hit.y) / (30 * rig.scale));
      line.score = peak * (line.near ?? 1);
    }
    const [first, second] = [...tr.lines].sort((a, b) => b.score - a.score);
    const shown = [first, second && second.score >= first.score * 0.75 ? second : null];
    for (const line of tr.lines) this.ribbon(line, tr.clock, shown.includes(line));
  }

  /** The centre of the hitbox the current move is reaching for, in scene coordinates. */
  hitPoint(f, rig, fr) {
    const boxes = f.move.hitboxes;
    if (!boxes?.length) return null;
    const box = boxes.find((h) => fr < h.frames[1]) ?? boxes[boxes.length - 1];
    return { x: rig.root.position.x + box.x * f.facing, y: rig.root.position.y - box.y };
  }

  makeLine(slot) {
    const { THREE } = this;
    const geo = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(MAX_POINTS * 3 * 3), 3);
    const color = new THREE.BufferAttribute(new Float32Array(MAX_POINTS * 3 * 4), 4);
    position.setUsage(THREE.DynamicDrawUsage);
    color.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', position);
    geo.setAttribute('color', color);
    // Three points across the ribbon (leading edge, body, fading edge): two quads per step.
    const index = [];
    for (let i = 0; i < MAX_POINTS - 1; i++) {
      for (const k of [0, 1]) {
        const a = i * 3 + k;
        index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
      }
    }
    geo.setIndex(index);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 10;
    this.scene.add(mesh);
    return { mesh, samples: [], width: 14, color: this.colors[slot % this.colors.length], peak: 0 };
  }

  /** Lay the tapered ribbon along a line's strokes. */
  ribbon(line, clock, show) {
    const { mesh } = line;
    mesh.visible = false;
    if (!show) return;
    const pos = mesh.geometry.attributes.position;
    const col = mesh.geometry.attributes.color;
    const c = line.color;
    let n = 0;
    let any = 0;
    const vertex = (x, y, z, r, g, b, a) => {
      pos.setXYZ(n, x, y, z);
      col.setXYZW(n, r, g, b, a);
      n++;
    };
    for (const stroke of strokesOf(line.samples)) {
      const list = stroke.points.slice(-MAX_POINTS);
      if (n + (list.length + 2) * 3 > MAX_POINTS * 3) break;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        const before = list[Math.max(0, i - 1)];
        const after = list[Math.min(list.length - 1, i + 1)];
        let dx = after.x - before.x;
        let dy = after.y - before.y;
        const len = Math.hypot(dx, dy) || 1;
        dx /= len;
        dy /= len;
        let nx = -dy;
        let ny = dx;
        if (nx * (p.px - p.x) + ny * (p.py - p.y) < 0) [nx, ny] = [-nx, -ny]; // thicken inward
        const u = i / (list.length - 1); // 0 the tail of the stroke, 1 the limb
        const fade = clamp(1 - (clock - p.c) / stroke.age, 0, 1);
        const w = line.width * (0.2 + 0.8 * u) * fade ** 0.5;
        const alpha = fade ** 0.8 * stroke.strength * smooth(0, 0.45, u);
        any = Math.max(any, alpha);
        // Across the ribbon: a white leading edge, the body in the player's colour, a soft edge.
        const across = [
          [-0.4, 1, 1, 1, 0.95],
          [0.15, 0.4 + 0.6 * c.r, 0.4 + 0.6 * c.g, 0.4 + 0.6 * c.b, 0.75],
          [0.85, c.r, c.g, c.b, 0],
        ];
        // A blank point at each end, so one stroke doesn't stretch across to the next.
        const blank = () => {
          for (const [off] of across) vertex(p.x + nx * w * off, p.y + ny * w * off, p.z, 1, 1, 1, 0);
        };
        if (i === 0) blank();
        for (const [off, r, g, b, a] of across) vertex(p.x + nx * w * off, p.y + ny * w * off, p.z, r, g, b, a * alpha);
        if (i === list.length - 1) blank();
      }
    }
    if (any <= 0.04) return;
    pos.needsUpdate = true;
    col.needsUpdate = true;
    mesh.geometry.setDrawRange(0, (n / 3 - 1) * 12);
    mesh.visible = true;
  }

  dropTrails(id) {
    for (const { mesh } of this.trails.get(id)?.lines ?? []) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.trails.delete(id);
  }
}
