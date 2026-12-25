// How the things a fighter can pick up look (props.js): the blocks, lumps of wall and floor and the
// steel beam, and how they and the fuel drums hang from somebody's hands, lag, spin through the air
// and come to rest. Follows game.site; cosmetic only.
import { looksLike } from '../figure.js';
import { bodyInReach } from './lug.js';
import { box, boxBatch, fuse, mesh } from './geo.js';
import { prism } from './pieces.js';
import { PROPS, allProps, inReach } from './props.js';
import { ORDER } from './standout.js';
import { seeded } from './textures.js';

const PI = Math.PI;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Where the hands go on each, about its middle: [near, far]. `up` while it is over his head, `low`
 * while it comes off (or goes onto) the floor. He turns to the camera under it (heaves.js), so up there
 * they are at its two ends, wide of his face.
 */
const GRIPS = {
  drum: { up: [[-15, -19, 4], [15, -19, 4]], low: [[0, -4, 17], [0, -4, -17]] },
  block: { up: [[-21, -11, 2], [21, -11, 2]], low: [[0, -6, 15], [0, -6, -15]] },
  brick: { up: [[-22, -13, 4], [22, -13, 4]], low: [[0, -6, 17], [0, -6, -17]] },
  slab: { up: [[-24, -9, 4], [24, -9, 4]], low: [[0, -5, 21], [0, -5, -21]] },
  beam: { up: [[-25, -8, 4], [25, -8, 4]], low: [[15, -4, 9], [-15, -4, -9]] },
  bowl: { up: [[-8, -15, 4], [8, -15, 4]], low: [[2, -4, 13], [2, -4, -13]] },
  // The airport's (../airport/).
  suitcase: { up: [[-21, -14, 4], [21, -14, 4]], low: [[0, 2, 12], [0, 2, -12]] },
  carryon: { up: [[-14, -18, 4], [14, -18, 4]], low: [[0, 2, 12], [0, 2, -12]] },
  vending: { up: [[-21, -40, 4], [21, -40, 4]], low: [[0, -14, 22], [0, -14, -22]] },
};

/** How much lower than the match has it a thing overhead is drawn, so that these arms reach it (wu). */
export const DIP = { kettle: 8, slugger: 4, napoleon: 3, professor: 11 };

/** What `f` could lift now, thing or person: { x, y, w, key }, or null. */
function within(game, f) {
  const v = bodyInReach(game, f);
  if (v) return { x: v.x, y: v.y, w: 74, key: null };
  const q = inReach(game, f);
  return q && { x: q.x, y: q.y, w: PROPS[q.kind].w, key: q.key };
}

/** Turns it takes in the air per wu it covers, and what it may come to rest on (radians apart). */
const SPIN = { drum: [0.021, PI * 2], block: [0.017, PI], brick: [0.015, PI], slab: [0.013, PI], beam: [0.022, PI], bowl: [0.02, PI * 2], suitcase: [0.02, PI], carryon: [0.022, PI], vending: [0.011, PI * 2] };

/**
 * Lying about, they keep behind the line the fighters fight on, so that nobody's legs are lost in
 * them; in somebody's hands or in the air they are on it.
 */
const BEHIND = -48;

export class Lumps {
  constructor(THREE, mats, scene, barrels) {
    this.THREE = THREE;
    this.mats = mats;
    this.scene = scene;
    this.behind = BEHIND;
    this.barrels = barrels; // the drums, from pieces.js
    this.block = mats.concrete.clone();
    this.block.color.set(0xcfd2d6);
    this.china = new THREE.MeshStandardMaterial({ color: 0xf6f5f0, roughness: 0.18 });
    this.shown = new Map(); // key → how it is just now
    this.rings = new Map(); // fighter id → the ring round what they could pick up
    this.at = new THREE.Vector3();
  }

  reset() {
    for (const v of this.shown.values()) if (v.own) this.scene.remove(v.group);
    for (const r of this.rings.values()) this.scene.remove(r);
    this.shown.clear();
    this.rings.clear();
  }

  // ---- Shapes ---------------------------------------------------------------------------------

  build(q) {
    const { THREE, mats } = this;
    const { w, h } = PROPS[q.kind];
    const R = seeded(600 + Number(q.key.replace(/\D/g, '')) * 13);
    const group = new THREE.Group();
    const add = (bw, bh, bd, material, x, y, z) => group.add(box(THREE, bw, bh, bd, material, x, y, z));
    if (q.kind === 'block') {
      // A hollow building block, its two holes toward the camera.
      const d = 27;
      for (const y of [-h / 2 + 3.2, h / 2 - 3.2]) add(w, 6.4, d, this.block, 0, y, 0);
      for (const x of [-w / 2 + 3, 0, w / 2 - 3]) add(x ? 6 : 5, h - 12, d, this.block, x, 0, 0);
      add(w - 8, h - 12, 2, mats.concreteDark, 0, 0, -d / 2 + 4);
    } else if (q.kind === 'brick') {
      // Torn out of the wall: a few rows still stuck together, ragged at the ends.
      const rows = 4;
      const rh = h / rows;
      const color = new THREE.Color();
      const bricks = boxBatch(THREE, mats.brick, { cast: true, receive: true });
      const tones = [];
      for (let row = 0; row < rows; row++) {
        const from = -w / 2 + R() * 9;
        const to = w / 2 - R() * 9;
        const n = row % 2 ? 2 : 3;
        for (let i = 0; i < n; i++) {
          for (const z of [-9, 9]) {
            const bw = (to - from) / n - 1.4;
            bricks.add(from + ((to - from) * (i + 0.5)) / n, -h / 2 + rh * (row + 0.5), z + (R() - 0.5) * 5, bw, rh - 1.3, 16.5);
            tones.push([0.62 + R() * 0.34, R()]);
          }
        }
      }
      const drawn = bricks.build();
      tones.forEach(([k, warm], i) => drawn.setColorAt(i, color.setRGB(k, k * (0.92 + warm * 0.14), k * (0.88 + warm * 0.2))));
      group.add(drawn);
      add(w - 13, h - 3, 33, mats.mortar, 0, 0, 0);
    } else if (q.kind === 'slab') {
      // A jagged piece of the floor, with the bar that ran through it.
      const j = (k) => (R() - 0.5) * k;
      const ring = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
      const corners = [
        ...ring.map(([x, z]) => [(x * w) / 2 + j(9), h / 2, z * 20 + j(8)]),
        ...ring.map(([x, z]) => [(x * w) / 2.3 + j(12), -h / 2, z * 18 + j(8)]),
      ];
      group.add(mesh(THREE, prism(THREE, corners, [0, 0, 0]), [mats.concrete, mats.rubble]));
      for (const z of [-9, 8]) {
        const bar = mesh(THREE, new THREE.CylinderGeometry(1.2, 1.2, w + 26, 6), mats.rebar, j(6), j(6), z);
        bar.rotation.z = PI / 2 + j(0.16);
        group.add(bar);
      }
    } else if (q.kind === 'bowl') {
      // Seen from the side: the cistern behind, the lid leaning on it.
      const { china } = this;
      const foot = new THREE.CylinderGeometry(7, 9.5, 15, 20);
      group.add(mesh(THREE, foot, china, 3, -h / 2 + 7.5, 0));
      const profile = [[0, -11], [6, -10], [10, -5], [12, 2], [12.4, 4], [10.4, 4], [9.6, 1], [6, -5], [0, -6.5]].map(([r, y]) => new THREE.Vector2(r, y));
      const basin = mesh(THREE, new THREE.LatheGeometry(profile, 28), china, 5, 1, 0);
      basin.scale.x = 1.14;
      group.add(basin);
      const seat = mesh(THREE, new THREE.TorusGeometry(10.4, 2, 8, 28), mats.black, 5, 6, 0);
      seat.rotation.x = PI / 2;
      seat.scale.set(1.14, 1, 0.7);
      group.add(seat);
      const lid = mesh(THREE, new THREE.CylinderGeometry(11.4, 11.4, 2, 28), mats.black, -5.4, 16, 0);
      lid.rotation.z = PI / 2 + 0.16;
      group.add(lid);
      add(9, 21, 24, china, -12.4, 7, 0);
      add(11, 2.6, 26, china, -12.4, 18, 0);
      group.add(mesh(THREE, new THREE.CylinderGeometry(1.8, 1.8, 2, 10), mats.steelGrey, -12.4, 20, 5));
    } else if (this.buildOwn(q, group, add, R)) {
      // Another stage's.
    } else {
      for (const y of [-h / 2 + 1.6, h / 2 - 1.6]) add(w, 3.2, 20, mats.steelRed, 0, y, 0);
      add(w - 1, h - 6, 4, mats.steelRed, 0, 0, 0);
      for (const x of [-w / 2 + 10, w / 2 - 10]) add(3, h - 6, 17, mats.steelRed, x, 0, 0);
    }
    this.scene.add(fuse(THREE, group));
    return group;
  }

  /** Another stage's kinds of thing: build it into `group` with `add` and say so. */
  buildOwn() {
    return false;
  }

  // ---- Movement -------------------------------------------------------------------------------

  /** One simulation step. `events`: this step's; `particles` for what comes off a thrown one. */
  step(game, particles) {
    const st = game.site;
    const live = new Set();
    for (const q of allProps(st)) {
      if (q.state === 'gone') continue;
      live.add(q.key);
      let v = this.shown.get(q.key);
      if (!v) {
        const barrel = q.kind === 'drum' ? this.barrels[Number(q.key.slice(6))] : null;
        v = { group: barrel ? barrel.group : this.build(q), own: !barrel, kind: q.kind, x: q.x, y: q.y, z: this.behind, angle: 0, turn: 0, lag: 0, slip: 0, dip: 0 };
        v.prev = { x: q.x, y: q.y, z: this.behind, angle: 0 };
        this.shown.set(q.key, v);
      }
      this.move(q, v, game, particles);
    }
    for (const [key, v] of this.shown) {
      if (live.has(key)) continue;
      if (v.own) this.scene.remove(v.group);
      this.shown.delete(key);
    }
  }

  move(q, v, game, particles) {
    v.prev = { x: v.x, y: v.y, z: v.z, angle: v.angle };
    const holder = q.state === 'held' ? game.fighters.find((f) => f.id === q.by) : null;
    if (holder?.frozen) return;
    const up = holder ? clamp((holder.y - q.y) / holder.p.ecbHeight, 0, 1) : 0;
    v.dip += ((DIP[holder && looksLike(holder.p)] ?? 0) * up * up - v.dip) * (holder ? 0.4 : 0.25);
    v.x = q.x;
    v.y = q.y + (q.state === 'idle' ? 0 : v.dip);
    v.state = q.state;
    const flying = q.state === 'thrown' || (q.state === 'falling' && Math.abs(q.vx) + Math.abs(q.vy) > 6);
    v.z += ((holder || flying ? 0 : this.behind) - v.z) * (holder ? 0.26 : flying ? 0.5 : 0.12);
    const [rate, rest] = SPIN[q.kind];
    const level = Math.round(v.angle / rest) * rest;
    if (holder) {
      // Over his head it wants to stay where it was: it tips back as he sets off and on past him as
      // he stops, and never sits quite still.
      const pull = holder.vx - v.slip;
      v.slip = holder.vx;
      const heavy = PROPS[q.kind].load * 2.4;
      const goal = level + Math.sin(game.frame * 0.13 + holder.slot) * 0.05 * heavy + clamp(-pull * 0.05, -0.3, 0.3) + holder.vx * 0.012;
      const lifting = holder.move?.heave ? { lift: 0.12, setdown: 0.2, hurl: 0.35, hurlUp: 0, hurlDown: 0.3 }[holder.moveId] ?? 0 : 0;
      v.turn += (goal - holder.facing * lifting * Math.min(1, holder.stateFrame / 12) - v.angle) * 0.16 - v.turn * 0.42;
      v.angle += v.turn;
      v.thrower = holder.facing;
    } else if (q.state === 'thrown') {
      v.slip = 0;
      const way = Math.abs(q.vx) > 2 ? Math.sign(q.vx) : v.thrower ?? 1;
      // It gathers its spin as it leaves the hands.
      v.turn += (-way * rate * Math.max(9, Math.abs(q.vx) + Math.abs(q.vy) * 0.4) - v.turn) * 0.4;
      v.angle += v.turn;
      this.trail(q, game, particles);
    } else if (q.state === 'falling') {
      v.slip = 0;
      v.turn += (-(Math.sign(q.vx) || 1) * Math.min(0.16, Math.abs(q.vx) * rate) - v.turn) * 0.12;
      v.angle += v.turn;
      // Coming to rest: over onto the flat it is nearest to.
      if (Math.abs(q.vy) < 4) v.angle += (Math.round(v.angle / rest) * rest - v.angle) * 0.3;
    } else {
      v.slip = v.turn = 0;
      v.angle += (level - v.angle) * 0.45;
      if (q.fuse > 0) v.angle = level + Math.sin(game.frame * 1.7) * 0.09;
    }
  }

  /** Dust off a lump, sparks from a lit drum's cap. */
  trail(q, game, particles) {
    const y = -(q.y - PROPS[q.kind].h / 2);
    if (q.kind === 'drum') particles.sparks(q.x - q.vx * 0.6, y + 14, 3, 3.4, { life: 18, size: 3 });
    else if (game.frame % 3 === 0) particles.dust(q.x - q.vx, y, 1, 1.2, 7, { alpha: 0.3, up: 0.1, life: 18 });
  }

  // ---- Drawing --------------------------------------------------------------------------------

  /** `mine`: the ids of the fighters played at this screen, who get a ring round what is in reach. */
  draw(game, alpha, mine, colors) {
    for (const [, v] of this.shown) {
      const { h } = PROPS[v.kind];
      const angle = lerp(v.prev.angle, v.angle, alpha);
      v.group.visible = true;
      // On the floor it turns about its corner, not through it.
      const corner = v.state === 'idle' || v.state === 'fused' || v.state === 'falling' ? this.stick(v.kind, angle) : 0;
      v.group.position.set(lerp(v.prev.x, v.x, alpha), -lerp(v.prev.y, v.y, alpha) + h / 2 + corner, lerp(v.prev.z, v.z, alpha));
      v.group.rotation.z = angle;
      // In or near somebody's hands it is drawn with the fighters, or his fingers show through it.
      const order = v.z > this.behind * 0.8 ? ORDER : 0;
      if (v.order !== order) {
        v.order = order;
        v.group.traverse((o) => (o.renderOrder = order));
      }
    }
    for (const f of game.fighters) {
      const q = mine.includes(f.id) && !f.out && !f.carry && !f.lugs && f.grounded && game.phase === 'play' ? within(game, f) : null;
      let ring = this.rings.get(f.id);
      if (!q) {
        if (ring) ring.visible = false;
        continue;
      }
      if (!ring) {
        const { THREE } = this;
        ring = new THREE.Mesh(
          new THREE.RingGeometry(0.86, 1, 48),
          new THREE.MeshBasicMaterial({ color: colors[f.slot % colors.length], transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }),
        );
        ring.rotation.x = -PI / 2;
        ring.renderOrder = 3;
        this.scene.add(ring);
        this.rings.set(f.id, ring);
      }
      ring.visible = true;
      const beat = 0.5 + 0.5 * Math.sin((game.frame + alpha) * 0.16);
      ring.scale.set(q.w * 0.5 + 13 + beat * 3, 27 + beat * 3, 1);
      ring.position.set(q.x, -q.y + 2, q.key ? this.shown.get(q.key)?.z ?? 0 : 0);
      ring.material.opacity = 0.55 + 0.35 * beat;
    }
  }

  /** How far a w × h box turned by `angle` must rise to stand on its lowest corner. */
  stick(kind, angle) {
    const { w, h } = PROPS[kind];
    return Math.abs(Math.sin(angle)) * (w / 2) + Math.abs(Math.cos(angle)) * (h / 2) - h / 2;
  }

  /** Where `f`'s hands go on the prop `key`, as last drawn: { near, far } (scene), or null. */
  hands(f, key) {
    const v = this.shown.get(key);
    if (!v) return null;
    const g = GRIPS[v.kind];
    // From round its sides to underneath as it goes up.
    const height = clamp((f.y - v.y + v.dip) / (f.p.ecbHeight + 2), 0, 1);
    const k = clamp((height - 0.45) / 0.45, 0, 1);
    v.group.updateMatrixWorld(true);
    // (A drum that landed the other way up still has its underside down.)
    const over = Math.cos(v.angle) < 0 ? -1 : 1;
    const spot = (i) => {
      const [a, b] = [g.low[i], g.up[i]];
      const p = [0, 1, 2].map((n) => lerp(a[n], b[n], k));
      return new this.THREE.Vector3(p[0] * f.facing * over, p[1] * over, p[2]).applyMatrix4(v.group.matrixWorld);
    };
    return { near: spot(0), far: spot(1) };
  }
}
