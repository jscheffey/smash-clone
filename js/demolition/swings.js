// The trails attacks leave on the Demolition Site: a streaked, torn arc off whatever does the
// hitting (a fist, a knee, the bat, a whole body), in the fighter's own colours, thin on a tap and
// broad on a haymaker, and a glint at the end of a big wind-up. Cosmetic only: reads the game.
//
// The limb is posed several times within each simulation step, so a fist that crosses a third of the
// screen in one step still leaves its true curve, at any refresh rate. Everything shares one mesh.
import { layoutOf, looksLike } from '../figure.js';
import { overhead } from './passing.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (lo, hi, v) => {
  const k = clamp((v - lo) / (hi - lo), 0, 1);
  return k * k * (3 - 2 * k);
};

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

/** What can hit: the joint it swings from and the end that lands. */
export const TIPS = {
  handR: ['foreArmR', 'fingersR'],
  handL: ['foreArmL', 'fingersL'],
  footR: ['shinR', 'footR'],
  footL: ['shinL', 'footL'],
  kneeR: ['thighR', 'shinR'],
  kneeL: ['thighL', 'shinL'],
  head: ['chest', 'head'],
  body: ['hips', 'chest'],
  belt: ['hips', 'belt'],
  bat: ['handR', 'bat'],
  sabre: ['handR', 'sabre'],
  flag: ['handR', 'flag'],
  bow: ['handR', 'bow'],
  bob: ['handR', 'bob'],
  moon: ['hips', 'moon'],
  otherMoon: ['hips', 'otherMoon'],
  hair: ['chest', 'hair'],
};
/** Ends that are no joint of the model but part of something it holds (`model.extra`). */
const HELD = {
  belt: (x) => x.buckle, bat: (x) => x.tip, sabre: (x) => x.tip, bow: (x) => x.tip, flag: (x) => x.top, bob: (x) => x.bob,
  moon: (x) => x.balls?.[0], otherMoon: (x) => x.balls?.[1], hair: (x) => x.shock?.ends,
};
/** How thick each of them is (model units): who strikes with it is drawn up against whom (fighters.js `land`). */
const THICK = {
  handR: 0.12, handL: 0.12, footR: 0.15, footL: 0.15, kneeR: 0.14, kneeL: 0.14, head: 0.34, body: 0.33, belt: 0.1, bat: 0.065, sabre: 0.04, flag: 0.06, bow: 0.03,
  bob: 0.17, moon: 0.15, otherMoon: 0.15, hair: 0.16,
};
/** ...and those of one fighter that are not like the others'; a move of its own: `fighter.move`. */
const STOUTER = { kettle: { body: 0.46, head: 0.24 }, 'kettle.uair': { head: 0.62 } }; // (the last: his cap has a crown of juice round it by then)

/** What each attack hits with. A `body` or a `belt` leaves its streak through the world, not off a limb. */
export const HITS_WITH = {
  brawler: {
    jab: ['handL'],
    side: ['handR'],
    up: ['handR'],
    down: ['footR'],
    nair: ['footR', 'footL'],
    fair: ['belt'],
    bair: ['footL'],
    uair: ['footR', 'footL'],
    dair: ['footR', 'footL'],
    sspecial: ['body'],
    shoulderDash: ['body'],
    uspecial: ['handR', 'body'],
    dspecial: ['body'],
    super: ['handR'],
    ledgeAttack: ['footR'],
  },
  kettle: {
    jab: ['handR'],
    side: ['handR'],
    up: ['head'],
    down: ['footR', 'footL'],
    nair: ['handR', 'handL'],
    fair: ['footR'],
    bair: ['footR'],
    uair: ['head'],
    dair: ['footR', 'footL'],
    sspecial: ['body'],
    dspecial: ['body'],
    super: ['body'],
    ledgeAttack: ['head'],
  },
  slugger: {
    jab: ['bat'],
    side: ['bat'],
    up: ['bat'],
    down: ['bat'],
    nair: ['bat'],
    fair: ['bat'],
    bair: ['bat'],
    uair: ['bat'],
    dair: ['bat'],
    nspecial: ['bat'],
    sspecial: ['bat'],
    uspecial: ['bat'],
    super: ['bat'],
    ledgeAttack: ['bat'],
    fthrow: ['bat'],
    bthrow: ['bat'],
    uthrow: ['bat'],
    dthrow: ['bat'],
  },
  napoleon: {
    jab: ['handR'],
    side: ['sabre'],
    up: ['flag'],
    down: ['footR'],
    stamps: ['footR', 'footL'],
    nair: ['handR', 'handL', 'footR', 'footL'],
    fair: ['sabre'],
    bair: ['footR', 'footL'],
    uair: ['head'],
    headbutt: ['head'],
    dair: ['body'],
    sspecial: ['body'],
    uspecial: ['body'],
    riposte: ['handR'],
    ledgeAttack: ['sabre'],
  },
  professor: {
    jab: ['handR', 'handL'],
    side: ['bob'],
    nair: ['moon', 'otherMoon'],
    fair: ['bow'],
    bair: ['hair'],
    dair: ['body'],
    ledgeAttack: ['footR'],
  },
};
/** Moves that leave no trail: there is enough to see as it is. */
const BARE = { kettle: ['uair'] };
/** ...and what else of theirs counts as having struck, for whom they are drawn up against. */
const TOUCHES = { slugger: { nair: ['footR', 'footL'] }, kettle: { nair: ['body', 'footR', 'footL'], up: ['body'] } };

/** Trail colours: the hot edge, the body, and the thin end; `wet` ones hold together like liquid. */
const LOOKS = {
  brawler: { edge: 0xb4ffec, body: 0x14c9ac, tail: 0x0a5f86, wet: 0 },
  brawlerAlt: { edge: 0xffd9a0, body: 0xff6a14, tail: 0xa82a12, wet: 0 },
  kettle: { edge: 0xffe27a, body: 0xff8a08, tail: 0xd94800, wet: 1 },
  kettleAlt: { edge: 0xffb0e4, body: 0xe0329a, tail: 0x7a1fb0, wet: 1 },
  slugger: { edge: 0xffcf4a, body: 0x7a3df0, tail: 0x41189c, wet: 0 },
  sluggerAlt: { edge: 0xd2f0ff, body: 0x2f8fff, tail: 0x123f9c, wet: 0 },
  napoleon: { edge: 0xffe9a8, body: 0x3f6fe0, tail: 0x1d2f86, wet: 0 },
  napoleonAlt: { edge: 0xffe9a8, body: 0xd8324a, tail: 0x7a1226, wet: 0 },
  professor: { edge: 0xf4eeff, body: 0x9a7bff, tail: 0x3c2a9c, wet: 0 },
  professorAlt: { edge: 0xe8fbff, body: 0x35b4e8, tail: 0x155a9c, wet: 0 },
  juiced: { edge: 0xffb060, body: 0xff2a1c, tail: 0x8c0a14, wet: 0 }, // the Slugger on the Juice
  hot: { edge: 0xfff2c0, body: 0xff7a14, tail: 0xb81e08, wet: 0 }, // Chud's super, once the arm is going round
  gold: { edge: 0xffffff, body: 0xffa416, tail: 0xd8400a, wet: 0 }, // and the Slugger's
  star: { edge: 0xfffbe0, body: 0xffc93a, tail: 0xe8860e, wet: 0 }, // off Chud's belt buckle
  shock: { edge: 0xffffff, body: 0x8fd0ff, tail: 0x3a5ae8, wet: 0 }, // and out of the Professor's hair
};
/** Supers whose trail isn't in the fighter's own colours. */
const BLAZING = { brawler: 'hot', slugger: 'gold' };
/** Tips with a colour of their own, whoever's they are. */
const OWN = { belt: 'star', hair: 'shock' };

const SUB = 4; // times the limb is posed within one step
const WHIP = { round: 0.3, along: 12 }; // ...and how far it goes from one to the next when all of them does at once (radians, wu)
const STILL = { x: 0, y: 0 };
const BEFORE = 5; // steps of the wind-up's end that count as the swing...
const EARLY = { brawler: { super: 50, fair: 2 } }; // (an arm going round leaves one all along; hips drawn back leave none)
const AFTER = 5; // ...and of the follow-through
const SLOW = [5, 2.5]; // moving this far a step (wu) or less leaves nothing (a tap, a haymaker)...
const FAST = [16, 10]; // ...and from here up, everything
const SECTIONS = 480; // cross-sections in the mesh, for everyone at once
const ACROSS = [0, 0.18, 0.55, 1]; // vertices over each one, from the leading edge in
const GLINT = 14; // steps before a big hit lands that it glints
const GLINT_LIFE = 10;
const BEHIND = 14; // wu: trails hang behind the fighters, never over them...
const OVER = { z: 18, from: 1, to: 9 }; // ...but for the one off Chud's belt: a comet's tail over his near hip, that begins this far behind the star

const vertex = `
  attribute vec4 iTrail; // along (wu), across (0 leading edge .. 1 inner), life left, strength
  attribute vec3 iEdge, iBody, iTail;
  attribute vec2 iKind; // liquid?, and 0 a wake to 1 a blade
  varying vec4 vTrail;
  varying vec3 vEdge, vBody, vTail;
  varying vec2 vKind;
  void main() {
    vTrail = iTrail;
    vEdge = iEdge;
    vBody = iBody;
    vTail = iTail;
    vKind = iKind;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const fragment = `
  varying vec4 vTrail;
  varying vec3 vEdge, vBody, vTail;
  varying vec2 vKind;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    float along = vTrail.x, left = vTrail.z, strength = vTrail.w, wetness = vKind.x;
    // A blade is hot along its leading edge; a wake is hot down the middle.
    float across = vTrail.y;
    float v = mix(abs(across - 0.5) * 2.0, across, vKind.y);
    // Air tears into long thin streaks; juice into a few fat, wobbling ones.
    float air = noise(vec2(along * 0.012, across * 13.0)) * 0.6 + noise(vec2(along * 0.035, across * 31.0)) * 0.4;
    float wet = noise(vec2(along * 0.035, across * 4.0)) * 0.75 + noise(vec2(along * 0.09, across * 9.0)) * 0.25;
    float n = mix(air, wet, wetness);
    // It is torn away from the tail and from the inside, the leading edge last.
    float gone = (1.0 - left) * 1.1 + v * mix(0.62, 0.42, wetness) - 0.1;
    float body = smoothstep(gone - mix(0.22, 0.05, wetness), gone + mix(0.3, 0.07, wetness), n + 0.1);
    float lead = mix(0.0, 0.09, vKind.y);
    float edge = (1.0 - smoothstep(0.02, mix(0.13, 0.17, wetness), abs(v - lead))) * smoothstep(0.15, 0.8, left);
    float rim = mix(1.0, smoothstep(0.0, 0.07, across), vKind.y) * (1.0 - smoothstep(0.75, 1.0, v));
    float a = max(body * mix(0.78, 0.94, wetness), edge * 0.95) * rim * strength;
    if (a < 0.01) discard;
    vec3 c = mix(vTail, vBody, smoothstep(0.05, 0.6, left));
    c = mix(c, vEdge, clamp(edge + smoothstep(0.62, 0.95, n) * 0.5 * left, 0.0, 1.0));
    // Light sits along a ridge of liquid.
    c += wetness * vEdge * 0.4 * smoothstep(0.62, 0.72, wet) * (1.0 - smoothstep(0.72, 0.86, wet));
    gl_FragColor = vec4(c, a);
  }`;

/** Which ends of `f` to follow in the move it is doing: names from TIPS. */
export function tipsFor(f) {
  const table = HITS_WITH[looksLike(f.p)] ?? HITS_WITH.brawler;
  return table[f.moveId] ?? [];
}

/**
 * The cross-section of a trail where the tip goes by at (vx, vy), its limb (`reach` long) running
 * back toward the pivot by (bx, by) on screen: the two sides, as offsets from the tip, and how much
 * of a `blade` it is. Swung across its own length a limb cuts a blade from the tip inward (1);
 * thrust along it (a straight punch) or swung toward the camera it leaves a wake about the tip (0),
 * thinner, and the same either way up, so it can turn over there unseen.
 */
export function section(vx, vy, bx, by, reach, width) {
  const v = Math.hypot(vx, vy) || 1;
  let nx = -vy / v;
  let ny = vx / v;
  const square = (nx * bx + ny * by) / (reach || 1); // how squarely it swings, -1..1
  if (square < 0) [nx, ny] = [-nx, -ny];
  const blade = smooth(0.2, 0.7, Math.abs(square));
  const w = width * (0.72 + 0.28 * blade);
  const out = w * (0.5 - 0.4 * blade);
  return { blade, ox: -nx * out, oy: -ny * out, ix: nx * (w - out), iy: ny * (w - out) };
}

/** A four-pointed glint. */
function glintTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.translate(64, 64);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 30);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-64, -64, 128, 128);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const r = i % 2 ? 4 : i % 4 ? 38 : 62;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Swings {
  constructor(THREE, scene) {
    this.THREE = THREE;
    this.scene = scene;
    this.v = new THREE.Vector3();
    this.fighters = new Map(); // id → { clock, move, trails: [{ samples, … }], glint }
    this.looks = Object.fromEntries(
      Object.entries(LOOKS).map(([k, l]) => [k, {
        edge: new THREE.Color(l.edge).multiplyScalar(1.5), // hot enough to bloom a little
        body: new THREE.Color(l.body).multiplyScalar(1.15),
        tail: new THREE.Color(l.tail),
        wet: l.wet,
      }]),
    );

    const rows = ACROSS.length;
    const geo = (this.geo = new THREE.BufferGeometry());
    const attr = (name, n) => {
      const a = new THREE.BufferAttribute(new Float32Array(SECTIONS * rows * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      return a;
    };
    this.at = {
      position: attr('position', 3),
      trail: attr('iTrail', 4),
      edge: attr('iEdge', 3),
      body: attr('iBody', 3),
      tail: attr('iTail', 3),
      kind: attr('iKind', 2),
    };
    const index = new THREE.BufferAttribute(new Uint16Array(SECTIONS * (rows - 1) * 6), 1);
    index.setUsage(THREE.DynamicDrawUsage);
    geo.setIndex(index);
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5.7; // over the smoke, under the sparks
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.glintMap = glintTexture(THREE);
    this.spare = this.glintSprite(0xffffff); // never shown: it keeps the glints' program (warm.js)
  }

  reset() {
    for (const id of [...this.fighters.keys()]) this.drop(id);
  }

  /** Forget one fighter's trails. */
  drop(id) {
    const s = this.fighters.get(id);
    if (s?.glint) this.scene.remove(s.glint.sprite);
    this.fighters.delete(id);
  }

  /** The colours of what `f` throws, or of their tip `name` (one of TIPS) if it has some of its own. */
  lookOf(f, rig, name = null) {
    if (OWN[name]) return this.looks[OWN[name]];
    const art = looksLike(f.p);
    if (f.juiceFrames > 0) return this.looks.juiced;
    return this.looks[rig.alt ? `${art}Alt` : art] ?? this.looks.brawler;
  }

  /** Where tip `name` is on the posed model: the end (into `out`) and its limb back to the pivot. */
  tip(rig, name) {
    const { bones, extra } = rig.model;
    const [from, to] = TIPS[name];
    const end = HELD[to] ? extra && HELD[to](extra) : bones[to];
    if (!end) return null;
    const p = end.getWorldPosition(this.v);
    const at = { x: p.x, y: p.y, z: p.z };
    const q = bones[from].getWorldPosition(this.v);
    if (name === 'bat') {
      // The mesh's tip mark is a little inside the end.
      at.x += (at.x - q.x) * 0.06;
      at.y += (at.y - q.y) * 0.06;
    }
    return { ...at, bx: q.x - at.x, by: q.y - at.y };
  }

  /** Once per simulation step for each fighter, after its animation has stepped. */
  step(f, rig, sparks) {
    let s = this.fighters.get(f.id);
    if (!s) this.fighters.set(f.id, (s = { clock: 0, move: null, trails: [], glint: null }));
    if (s.glint && ++s.glint.age > GLINT_LIFE) {
      this.scene.remove(s.glint.sprite);
      s.glint = null;
    }
    if (f.hitpause > 0 || f.frozen) return; // held still with the fighters through a hit's freeze
    s.clock++;
    s.trails = s.trails.filter((t) => (t.samples = t.samples.filter((p) => s.clock - p.t <= t.life)).length > 1 || t.live);

    const swing = f.out || !rig.model ? null : swingWindow(f);
    const fr = f.stateFrame;
    const on = swing && fr >= swing.from - (EARLY[looksLike(f.p)]?.[f.moveId] ?? BEFORE) && fr <= swing.to + AFTER;
    const same = on && s.move && s.move.id === f.moveId && fr >= s.move.frame;
    if (same) s.move.frame = fr;
    else if (on || s.move) {
      for (const t of s.trails) t.live = false;
      s.move = on ? { id: f.moveId, frame: fr, trails: BARE[looksLike(f.p)]?.includes(f.moveId) ? [] : tipsFor(f).map((name) => this.open(f, rig, name, swing.heavy)) } : null;
      if (on) s.trails.push(...s.move.trails);
    }
    // The end of a big wind-up: where it is coming from, just before it comes.
    if (swing && !s.glint && swing.heavy >= 0.45 && fr === swing.from - GLINT && f.moveId !== 'dspecialLand') this.glint(f, rig, s);
    if (!on || !s.move.trails.length) return;

    const L = layoutOf(f);
    const px = f.prevX ?? f.x;
    const py = f.prevY ?? f.y;
    rig.facing.scale.x = f.facing >= 0 ? 1 : -1;
    for (let i = 1; i <= SUB; i++) {
      const a = i / SUB;
      const [across, up] = rig.adrift?.(a) ?? [0, 0];
      const x = px + (f.x - px) * a + across;
      const y = up - (py + (f.y - py) * a);
      rig.root.position.set(x, y, 0);
      rig.model.pose(f, L, a);
      this.sample(rig, s, s.clock - 1 + a, SUB, f.aloft ? overhead(-y - L.height) : 0);
    }
    s.held = { round: rig.round ?? 0, off: rig.off ?? STILL };
    for (const t of s.move.trails) {
      if (t.blaze) this.heat(t, clamp((fr - swing.from + 34) / 26, 0, 1));
      this.shed(t, sparks);
    }
  }

  /** Where all that `f` strikes with is at time `t`, as they are posed: one of the `n` there are of these in a step. `out`: how far toward the camera they are. */
  sample(rig, s, t, n, out) {
    const { x, y } = rig.root.position;
    for (const trail of s.move.trails) {
      const p = this.tip(rig, trail.name);
      if (!p) continue;
      const own = trail.world ? 0 : 1; // a limb's speed is its own, not the runner's
      trail.reach = Math.max(trail.reach, Math.hypot(p.bx, p.by));
      const last = trail.samples[trail.samples.length - 1];
      const now = { t, ...p, out, rx: p.x - own * x, ry: p.y - own * y, speed: 0, along: 0 };
      if (last) {
        now.speed = Math.hypot(now.rx - last.rx, now.ry - last.ry) * n;
        now.along = last.along + now.speed / n;
      }
      trail.samples.push(now);
    }
  }

  /** `f` is up against whoever they have struck, all at once (fighters.js `land`): gone on round to them, or along. The trail goes too. */
  whip(f, rig) {
    const s = this.fighters.get(f.id);
    if (!s?.move?.trails.length) return;
    const { held: from } = s;
    const to = { round: rig.round, off: rig.off };
    const [x, y] = [to.off.x - from.off.x, to.off.y - from.off.y];
    // (Off the ground, a limb's trail goes along with all of them as it is.)
    const goes = rig.leans || s.move.trails.some((t) => t.world);
    const n = Math.ceil(Math.max(Math.abs(to.round - from.round) / WHIP.round, goes ? Math.hypot(x, y) / WHIP.along : 0) - 0.5);
    if (n < 1) return;
    const was = [rig.wasRound, rig.wasOff];
    s.clock++;
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      rig.wasRound = rig.round = from.round + (to.round - from.round) * k;
      rig.wasOff = rig.off = { x: from.off.x + x * k, y: from.off.y + y * k };
      this.stand(f, rig);
      this.sample(rig, s, s.clock - 1 + k, n, 0);
    }
    [rig.wasRound, rig.wasOff] = was;
    s.held = to;
  }

  /** A super's trail turns from his own colours to a blaze: `k` of the way. */
  heat(t, k) {
    const [cool, hot] = t.blaze;
    for (const c of ['edge', 'body', 'tail']) t.look[c].lerpColors(cool[c], hot[c], k);
  }

  /** Where `name` (one of TIPS) of a fighter is now, in the scene, whatever they are doing; null without a model. */
  where(f, rig, name) {
    if (!rig.model) return null;
    this.stand(f, rig);
    return this.tip(rig, name);
  }

  /** Put it where its fighter is now, as they are now. */
  stand(f, rig) {
    const [across, up] = rig.adrift?.(1) ?? [0, 0];
    rig.facing.scale.x = f.facing >= 0 ? 1 : -1;
    rig.root.position.set(f.x + across, up - f.y, 0);
    rig.model.pose(f, layoutOf(f), 1);
  }

  /**
   * What `f` strikes with in the move it is doing, just now: [{ x, y, z, bx, by, r, whole, torso, end }], the end, the way from
   * there back to what it swings from, how thick it is (wu), whether all of it strikes, and only the body (blows.js), and
   * whether that is what the move is about (not one of TOUCHES).
   */
  strokes(f, rig) {
    if (!rig.model) return [];
    this.stand(f, rig);
    const key = looksLike(f.p);
    const ends = tipsFor(f);
    return [...ends, ...(TOUCHES[key]?.[f.moveId] ?? [])].flatMap((name, i) => {
      const p = this.tip(rig, name);
      if (!p) return [];
      const thick = STOUTER[`${key}.${f.moveId}`]?.[name] ?? STOUTER[key]?.[name] ?? THICK[name];
      return [{ x: p.x, y: p.y, z: p.z, bx: p.bx, by: p.by, r: thick * rig.model.unit, whole: name === 'bat', torso: name === 'belt', end: i < ends.length }];
    });
  }

  /** Make the end of what they hold glint, if it isn't glinting. */
  shine(f, rig, name = tipsFor(f)[0]) {
    const s = this.fighters.get(f.id);
    if (s && !s.glint) this.glint(f, rig, s, name);
  }

  open(f, rig, name, heavy) {
    const scale = rig.scale;
    const own = this.lookOf(f, rig, name);
    const blaze = f.move.super && this.looks[BLAZING[looksLike(f.p)]];
    const base = name === 'bat' ? 34 : name === 'sabre' || name === 'bob' ? 28 : name === 'bow' ? 16 : name === 'body' ? 46 : name === 'head' ? 54 : name === 'belt' ? 15 : name === 'hair' ? 38 : 21;
    return {
      name,
      heavy,
      look: blaze ? { ...own, edge: own.edge.clone(), body: own.body.clone(), tail: own.tail.clone() } : own,
      blaze: blaze ? [own, blaze] : null,
      width: base * scale * (0.72 + 0.62 * heavy),
      life: (name === 'body' || name === 'belt' ? 9 : 6) + 7 * heavy, // steps
      slow: SLOW[0] + (SLOW[1] - SLOW[0]) * heavy,
      fast: FAST[0] + (FAST[1] - FAST[0]) * heavy,
      seed: Math.random() * 900,
      samples: [],
      live: true,
      reach: 1, // the limb's length on screen, at its longest
      world: name === 'body' || name === 'belt',
      over: name === 'belt',
    };
  }

  /** Bits thrown off the end of a big swing: drops of juice, or sparks of its colour. */
  shed(t, emit) {
    const p = t.samples[t.samples.length - 1];
    const q = t.samples[t.samples.length - 2];
    if (!p || !q || t.heavy < 0.3 || p.speed < FAST[0]) return;
    const n = Math.round(1 + 3 * t.heavy);
    for (let i = 0; i < n; i++) {
      const k = Math.random();
      emit({ x: q.x + (p.x - q.x) * k, y: q.y + (p.y - q.y) * k, z: p.z, vx: (p.x - q.x) * SUB, vy: (p.y - q.y) * SUB, look: t.look, heavy: t.heavy });
    }
  }

  glintSprite(color) {
    const { THREE } = this;
    const material = new THREE.SpriteMaterial({
      map: this.glintMap, color, transparent: true, depthWrite: false, depthTest: false, fog: false,
      // Light on top of the picture; its alpha marks the wet floor (post.js), so leave that alone.
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    const sprite = new THREE.Sprite(material);
    sprite.renderOrder = 7;
    sprite.visible = false;
    return sprite;
  }

  glint(f, rig, s, name = tipsFor(f)[0]) {
    if (!name) return;
    const sprite = this.glintSprite((f.move?.super && this.looks[BLAZING[looksLike(f.p)]] || this.lookOf(f, rig)).edge);
    this.scene.add(sprite);
    s.glint = { sprite, name, age: 0, size: 50 * rig.scale };
  }

  /** For each fighter once it is posed for this picture: the glint rides on the tip. */
  follow(f, rig, alpha) {
    const s = this.fighters.get(f.id);
    if (!s) return;
    const paused = f.hitpause > 0 || f.frozen;
    s.now = s.clock - (paused ? 0 : 1 - alpha);
    s.x = rig.root.position.x;
    s.y = rig.root.position.y;
    s.z = rig.root.position.z - (rig.out ?? 0); // (each piece of a trail has its own of that)
    const g = s.glint;
    if (!g) return;
    const p = f.move && rig.model ? this.tip(rig, g.name) : null;
    g.sprite.visible = !!p;
    if (!p) return;
    const k = clamp((g.age + alpha) / GLINT_LIFE, 0, 1);
    g.sprite.position.set(p.x, p.y, p.z + 14);
    g.sprite.material.rotation = 0.25 + k * 1.1;
    g.sprite.material.opacity = Math.sin(Math.min(1, k * 1.15) * Math.PI) ** 0.7;
    g.sprite.scale.setScalar(g.size * (0.35 + 0.65 * Math.sin(k * Math.PI)));
  }

  /** Lay every trail into the one mesh. */
  draw() {
    const { position, trail, edge, body, tail, kind } = this.at;
    const index = this.geo.index;
    const rows = ACROSS.length;
    let n = 0; // cross-sections
    let m = 0; // indices
    for (const s of this.fighters.values()) {
      for (const t of s.trails) {
        let prev = false;
        let start = 0; // how far along this stroke began
        const list = t.samples;
        const tip = list[list.length - 1]?.along;
        for (let i = 0; i < list.length && n < SECTIONS; i++) {
          let p = list[i];
          if (p.t > s.now) {
            // The part of a step the picture has got to.
            const o = list[i - 1];
            if (!o || o.t >= s.now) break;
            const k = (s.now - o.t) / (p.t - o.t);
            p = { ...p, t: s.now, rx: o.rx + (p.rx - o.rx) * k, ry: o.ry + (p.ry - o.ry) * k, along: o.along + (p.along - o.along) * k };
          }
          const a = list[Math.max(0, i - 1)];
          const b = list[Math.min(list.length - 1, i + 1)];
          const left = clamp(1 - (s.now - p.t) / t.life, 0, 1);
          const fast = Math.max(a.speed, p.speed, b.speed);
          const [ax, ay, cx, cy] = [p.rx - a.rx, p.ry - a.ry, b.rx - p.rx, b.ry - p.ry];
          const la = Math.hypot(ax, ay);
          const lc = Math.hypot(cx, cy);
          // Doubling back, from a wind-up into the swing, is not one stroke: leave a gap at the turn.
          const straight = la && lc ? smooth(0.1, 0.75, (ax * cx + ay * cy) / (la * lc)) : 1;
          const strength = smooth(t.slow, t.fast, fast) * smooth(0, 0.18, left) * straight * (t.over ? smooth(OVER.from, OVER.to, tip - p.along) : 1);
          if (strength <= 0.01) {
            prev = false;
            continue;
          }
          // Pointed where it starts, and thinning as it goes.
          if (!prev) start = p.along;
          const w = t.width * (0.12 + 0.88 * smooth(-4, 34, p.along - start)) * (0.25 + 0.75 * smooth(0, 0.75, left)) * (0.55 + 0.45 * smooth(t.slow, 30, fast));
          const limb = t.over ? 0 : 1; // (a belt is on no limb: a wake, whichever way it goes)
          const c = section(b.rx - a.rx, b.ry - a.ry, p.bx * limb, p.by * limb, t.reach, w);
          // A limb's trail goes with the fighter; a body's is left hanging where it went.
          const x = t.world ? p.rx : p.rx + s.x;
          const y = t.world ? p.ry : p.ry + s.y;
          const z = (t.over ? OVER.z : Math.min(p.z, 0) - BEHIND) + p.out + (s.z ?? 0);
          for (let j = 0; j < rows; j++) {
            const v = ACROSS[j];
            const at = n * rows + j;
            position.setXYZ(at, x + c.ox + (c.ix - c.ox) * v, y + c.oy + (c.iy - c.oy) * v, z);
            trail.setXYZW(at, p.along + t.seed, v, left, strength * (0.75 + 0.25 * t.heavy));
            edge.setXYZ(at, t.look.edge.r, t.look.edge.g, t.look.edge.b);
            body.setXYZ(at, t.look.body.r, t.look.body.g, t.look.body.b);
            tail.setXYZ(at, t.look.tail.r, t.look.tail.g, t.look.tail.b);
            kind.setXY(at, t.look.wet, c.blade);
            if (prev && j < rows - 1) {
              for (const o of [at - rows, at - rows + 1, at, at - rows + 1, at + 1, at]) index.setX(m++, o);
            }
          }
          prev = true;
          n++;
          if (p.t >= s.now) break;
        }
      }
    }
    this.mesh.visible = m > 0;
    if (!m) return;
    this.geo.setDrawRange(0, m);
    index.needsUpdate = true;
    for (const a of Object.values(this.at)) a.needsUpdate = true;
  }
}
