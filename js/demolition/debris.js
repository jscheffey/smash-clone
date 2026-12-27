// The rubble: every brick, slab of concrete and splinter that comes off the Demolition Site is a
// rigid body in a Rapier world (vendored, js/vendor/rapier.mjs). It is scenery only: the fight
// (game.site) never reads it, so it costs nothing to roll back and may differ between screens.
//
// Positions are given in scene units (wu, +y up); Rapier works in metres.
import { BALL } from './ball.js';
import { lump, torn } from './geo.js';
import { loadDepth } from './pieces.js';
import { SITE, pieceRects } from './site.js';
import { ORDER } from './standout.js';

const M = 45; // wu per metre
const GRAVITY = -34; // m/s², heavy: masonry that hangs in the air reads as foam
const MAX_BODIES = 520;
const SINK = 36; // frames an old piece takes to shrink away
const FLOOR = -1100; // wu: gone below this
const THUD = 6.5; // m/s: a lump that stops from faster than this lands with a puff and a thump
const LINGER = 280; // steps a lump may lie still before it can be cleared away
const LITTER = 55; // loose lumps left lying about once that time is up
const LANE = [-34, 88]; // z between which rubble gets between the fighters and the camera
const CLUTTER = 50; // steps a big chunk, and
const LITTERED = 110; // a brick may lie still there before it crumbles away
const KICK = 2.4; // wu/step: a fighter going faster than this scatters what is at their feet

/** A blow's velocity (sim wu/frame, +y down) as scene m/s. */
const metres = (v) => (v * 60) / M;

export class Debris {
  constructor(THREE, RAPIER, mats, scene) {
    this.THREE = THREE;
    this.R = RAPIER;
    this.scene = scene;
    this.matrix = new THREE.Matrix4();
    this.position = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.scale = new THREE.Vector3();
    this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
    this.pools = this.makePools(mats);
    this.reset();
  }

  /** The kinds of rubble this stage makes, and how many of each at most. */
  makePools(mats) {
    const { THREE } = this;
    const shard = mats.steelRed.clone();
    shard.color.set(0xff6a4a);
    shard.side = THREE.DoubleSide;
    const unit = new THREE.BoxGeometry(1, 1, 1);
    return {
      brick: this.pool(unit, mats.brick, 520),
      rubble: this.pool(lump(THREE), mats.rubble, 420),
      wood: this.pool(unit, mats.wood, 90),
      shard: this.pool(torn(THREE), shard, 80),
      metal: this.pool(unit, mats.steelYellow, 40),
    };
  }

  pool(geometry, material, size) {
    const mesh = new this.THREE.InstancedMesh(geometry, material, size);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = ORDER; // (too small to lose a fighter behind, so none shows through in their colour)
    mesh.instanceMatrix.setUsage(this.THREE.DynamicDrawUsage);
    this.scene.add(mesh);
    return { mesh, size, free: [] };
  }

  /** Throw everything away and start a fresh world. */
  reset() {
    const { THREE } = this;
    for (const b of this.bodies ?? []) this.hide(b);
    this.world?.free();
    this.world = new this.R.World({ x: 0, y: GRAVITY, z: 0 });
    this.bodies = [];
    this.statics = new Map();
    this.fighters = new Map();
    this.ball = null;
    this.crumbled = []; // and what crumbled where it lay: { x, y, z, big }
    this.thuds = []; // this step's hard landings: { x, y, weight 0..1 }
    const white = new THREE.Color(1, 1, 1);
    for (const pool of Object.values(this.pools)) {
      pool.free = [];
      for (let i = pool.size - 1; i >= 0; i--) {
        pool.free.push(i);
        pool.mesh.setMatrixAt(i, this.zero);
        pool.mesh.setColorAt(i, white);
      }
      pool.mesh.instanceMatrix.needsUpdate = true;
      pool.mesh.count = 0; // only the slots in use so far are drawn
    }
  }

  /** A second of rubble falling on rubble, out of sight: the engine's first steps are slow ones. */
  warm() {
    const { R } = this;
    const world = new R.World({ x: 0, y: GRAVITY, z: 0 });
    world.createCollider(R.ColliderDesc.cuboid(5, 0.5, 5));
    const hull = new Float32Array([-1, 1, -1, -1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1, -1, 1, 1, -1, 1, 1, -1, -1].map((v) => v * 0.4));
    for (let i = 0; i < 8; i++) {
      const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation((i % 2) * 0.3, 1 + i, 0));
      world.createCollider(i % 2 ? R.ColliderDesc.convexHull(hull) : R.ColliderDesc.cuboid(0.4, 0.3, 0.4), body);
    }
    for (let i = 0; i < 60; i++) world.step();
    world.free();
  }

  // ---- What the rubble lands on ---------------------------------------------------------------

  setStatic(key, on, x, y, z, hx, hy, hz) {
    const have = this.statics.get(key);
    if (on && !have) {
      const desc = this.R.ColliderDesc.cuboid(hx / M, hy / M, hz / M).setTranslation(x / M, y / M, z / M).setFriction(0.8);
      this.statics.set(key, this.world.createCollider(desc));
    } else if (!on && have) {
      this.world.removeCollider(have, true);
      this.statics.delete(key);
    }
  }

  /** Match the fixed colliders to what still stands. */
  syncSite(st) {
    const slab = (key, on, rect, back, front) =>
      this.setStatic(key, on, (rect.left + rect.right) / 2, -(rect.top + rect.bottom) / 2, (back + front) / 2, (rect.right - rect.left) / 2, (rect.bottom - rect.top) / 2, (front - back) / 2);
    st.deck.forEach((hp, i) => slab(`deck${i}`, hp > 0, pieceRects.deck(i), -120, 70));
    for (const [name, side] of [['wallL', -1], ['wallR', 1]]) st[name].forEach((hp, j) => slab(`${name}${j}`, hp > 0, pieceRects.wall(side, j), -90, 50));
    st.planks.forEach((hp, i) => slab(`plank${i}`, hp > 0, pieceRects.plank(i), -55, 45));
    const { loo } = st;
    if (this.loo && (this.loo !== loo.n || loo.state !== 'stands')) this.setStatic(`loo${this.loo}`, false);
    this.loo = loo.state === 'stands' ? loo.n : 0;
    if (this.loo) slab(`loo${loo.n}`, true, pieceRects.loo(loo), -30, 25);
    const b = SITE.base;
    slab('base', true, { left: b.left, right: b.right, top: b.top, bottom: b.top + b.thick }, -130, 80);
    const load = st.load;
    // The beams move while they fall, so their collider is made anew where they are.
    if (load.state === 'falling') this.setStatic('load', false);
    const z = loadDepth(load);
    slab('load', true, pieceRects.load(load), z - 68, z + 32);
  }

  /** Bodies of the fighters (and the wrecking ball) shoulder the rubble aside. */
  setFighters(list) {
    for (const f of list) {
      this.kick(f.x, f.y, f.vx ?? 0, f.vy ?? 0, f.halfW + 26);
      let body = this.fighters.get(f.id);
      if (!body) {
        body = this.world.createRigidBody(this.R.RigidBodyDesc.kinematicPositionBased().setTranslation(f.x / M, f.y / M, 0));
        const r = f.halfW / M;
        this.world.createCollider(this.R.ColliderDesc.capsule(Math.max(0.05, f.height / 2 / M - r), r), body);
        this.fighters.set(f.id, body);
      }
      this.steer(body, f.x, f.y + f.height / 2, 0);
    }
  }

  /**
   * A fighter tearing through (feet at x, y; vx, vy in scene wu/step) kicks what is loose there
   * off along the way and out toward the front and back of the deck, at whatever depth it lies.
   */
  kick(x, y, vx, vy, reach) {
    const speed = Math.hypot(vx, vy);
    if (speed < KICK) return;
    for (const b of this.bodies) {
      if (b.big) continue; // slabs are too heavy
      const t = b.body.translation();
      const dy = t.y * M - y;
      if (dy < -24 || dy > 40 || Math.abs(t.x * M - x) > reach || Math.abs(t.z * M) > 130) continue;
      const v = b.body.linvel();
      if (Math.abs(v.x) + Math.abs(v.y) > 5) continue; // already on its way
      const out = Math.sign(t.z) || (Math.random() < 0.5 ? -1 : 1);
      b.body.setLinvel({ x: metres(vx) * (0.3 + Math.random() * 0.5), y: 2 + Math.random() * speed * 0.5, z: out * (2 + Math.random() * 5) }, true);
      b.body.setAngvel({ x: (Math.random() - 0.5) * 20, y: (Math.random() - 0.5) * 20, z: (Math.random() - 0.5) * 20 }, true);
    }
  }

  setBall(x, y, on) {
    if (!this.ball) {
      this.ball = this.world.createRigidBody(this.R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 40, 0));
      this.world.createCollider(this.R.ColliderDesc.ball(BALL.radius / M), this.ball);
    }
    this.steer(this.ball, x, on ? y : 2000, 0);
  }

  steer(body, x, y, z) {
    const at = { x: x / M, y: y / M, z: z / M };
    const from = body.translation();
    // A jump across the stage (a respawn) is a teleport, not a shove.
    if (Math.abs(from.x - at.x) + Math.abs(from.y - at.y) > 3) body.setTranslation(at, false);
    else body.setNextKinematicTranslation(at);
  }

  // ---- Rubble ---------------------------------------------------------------------------------

  /**
   * Add a piece. { pool, size: [w, h, d] } draws an instance; { mesh, points } a mesh of its own;
   * { bone, points } a chunk of a slab (pieces.js draws them all as one).
   * at, vel (m/s), spin (rad/s), quat, color.
   */
  spawn({ pool, size, mesh, bone, points, at, vel = [0, 0, 0], spin = [0, 0, 0], quat = null, color = null }) {
    if (this.bodies.length >= MAX_BODIES) this.retire(this.bodies.find((b) => b.sink === 0));
    let index = -1;
    if (pool) {
      const p = this.pools[pool];
      if (!p.free.length) {
        const old = this.bodies.find((b) => b.pool === pool);
        if (old) this.drop(old);
      }
      if (!p.free.length) return;
      index = p.free.pop();
      p.mesh.count = Math.max(p.mesh.count, index + 1);
      if (color) {
        p.mesh.setColorAt(index, color);
        p.mesh.instanceColor.needsUpdate = true;
      }
    }
    const desc = this.R.RigidBodyDesc.dynamic()
      .setTranslation(at[0] / M, at[1] / M, at[2] / M)
      .setLinvel(vel[0], vel[1], vel[2])
      .setAngvel({ x: spin[0], y: spin[1], z: spin[2] })
      .setLinearDamping(0.04)
      .setAngularDamping(0.6);
    if (quat) desc.setRotation(quat);
    const body = this.world.createRigidBody(desc);
    let shape = points && this.R.ColliderDesc.convexHull(points.map((v) => v / M));
    shape ??= this.R.ColliderDesc.cuboid(size[0] / 2 / M, size[1] / 2 / M, size[2] / 2 / M);
    this.world.createCollider(shape.setRestitution(0.06).setFriction(0.8).setDensity(2), body);
    // How much of a thump it makes: a slab's chunk a lot, a brick a little, a crumb none.
    const big = !!(mesh || bone);
    const heft = big ? 1 : pool === 'brick' ? 0.3 : 0;
    const from = [at[0], at[1], at[2], quat?.x ?? 0, quat?.y ?? 0, quat?.z ?? 0, quat?.w ?? 1];
    // `was`, `now`: where it stood before and after the last step (wu, then the turn), to draw it in between.
    const piece = { body, pool, index, mesh, bone, big, size, sink: 0, drawn: false, heft, vy: vel[1], still: 0, was: from, now: from.slice(), rests: false };
    if (mesh) this.scene.add(mesh);
    this.bodies.push(piece);
  }

  retire(piece) {
    if (piece && !piece.sink) piece.sink = SINK;
  }

  drop(piece) {
    this.world.removeRigidBody(piece.body);
    this.hide(piece);
    if (piece.pool) this.pools[piece.pool].free.push(piece.index);
    this.bodies.splice(this.bodies.indexOf(piece), 1);
  }

  /** Out of the picture with it. */
  hide({ mesh, bone, pool, index }) {
    if (mesh) this.scene.remove(mesh);
    else if (bone) bone.matrixWorld.copy(this.zero);
    else {
      this.pools[pool].mesh.setMatrixAt(index, this.zero);
      this.pools[pool].mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** A blast at (x, y): everything loose nearby is flung from it. */
  explode(x, y, radius, power = 13) {
    for (const b of this.bodies) {
      const t = b.body.translation();
      const dx = t.x - x / M;
      const dy = t.y - y / M;
      const dz = t.z;
      const d = Math.hypot(dx, dy, dz) || 0.1;
      const k = 1 - d / ((radius * 1.3) / M);
      if (k <= 0) continue;
      const v = b.body.linvel();
      b.body.setLinvel({ x: v.x + (dx / d) * power * k, y: v.y + (dy / d + 0.45) * power * k, z: v.z + (dz / d) * power * k }, true);
      b.body.setAngvel({ x: (Math.random() - 0.5) * 24 * k, y: (Math.random() - 0.5) * 24 * k, z: (Math.random() - 0.5) * 24 * k }, true);
    }
  }

  /** A handful of crumbs off (x, y, z), going roughly (vx, vy) m/s. */
  crumbs(x, y, z, vx, vy, n, pool = 'rubble', size = [5, 14]) {
    for (let i = 0; i < n; i++) {
      const s = size[0] + Math.random() * (size[1] - size[0]);
      this.spawn({
        pool,
        size: pool === 'wood' ? [s * 2.6, s * 0.35, s * 0.5] : [s, s * (0.6 + Math.random() * 0.4), s * (0.7 + Math.random() * 0.4)],
        at: [x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 24, z + (Math.random() - 0.5) * 60],
        vel: [vx * Math.random() + (Math.random() - 0.5) * 7, vy * Math.random() + Math.random() * 5, (Math.random() - 0.4) * 8],
        spin: [(Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12],
      });
    }
  }

  /** Too much lying about hides feet and looks like a toy box: the oldest of it goes. */
  tidy() {
    const lying = this.bodies.filter((b) => !b.big && !b.sink && b.still > LINGER);
    for (let i = 0; i < lying.length - LITTER; i++) this.retire(lying[i]);
    // And what has come to rest in front of the fighters, small stuff apart, sooner than that.
    for (const b of this.bodies) {
      if (b.sink || b.still < (b.big ? CLUTTER : LITTERED) || (!b.big && b.size[1] < 12)) continue;
      const t = b.body.translation();
      if (t.z * M < LANE[0] || t.z * M > LANE[1]) continue;
      this.retire(b);
      this.crumbled.push({ x: t.x * M, y: t.y * M, z: t.z * M, big: b.big });
    }
  }

  step() {
    this.world.step();
    this.thuds.length = 0;
    this.crumbled.length = 0;
    this.steps = (this.steps ?? 0) + 1;
    if (this.steps % 20 === 0) this.tidy();
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      const asleep = b.body.isSleeping();
      b.still = asleep ? b.still + 1 : 0;
      if (!asleep || !b.rests) this.follow(b);
      b.rests = b.still > 1;
      if (b.heft && !asleep) {
        const vy = b.body.linvel().y;
        if (b.vy < -THUD && vy > b.vy * 0.4) this.thuds.push({ x: b.now[0], y: b.now[1], weight: b.heft * Math.min(1, -b.vy / 14) });
        b.vy = vy;
      }
      if (b.sink && --b.sink === 0) this.drop(b);
      else if (b.now[1] < FLOOR) this.drop(b);
    }
  }

  /** Note where a piece has got to. */
  follow(b) {
    [b.was, b.now] = [b.now, b.was];
    const t = b.body.translation();
    const r = b.body.rotation();
    const { now } = b;
    now[0] = t.x * M;
    now[1] = t.y * M;
    now[2] = t.z * M;
    now[3] = r.x;
    now[4] = r.y;
    now[5] = r.z;
    now[6] = r.w;
    b.drawn = false;
  }

  /** `alpha` of the way through the last step. */
  draw(alpha = 1) {
    for (const b of this.bodies) {
      if (b.drawn && b.rests && !b.sink) continue;
      b.drawn = true;
      const { was, now } = b;
      const k = b.sink ? (b.sink + 1 - alpha) / (SINK + 1) : 1;
      const at = (i) => was[i] + (now[i] - was[i]) * alpha;
      this.position.set(at(0), at(1), at(2));
      // The short way round.
      const near = was[3] * now[3] + was[4] * now[4] + was[5] * now[5] + was[6] * now[6] < 0 ? -1 : 1;
      const turn = (i) => was[i] * near * (1 - alpha) + now[i] * alpha;
      this.quaternion.set(turn(3), turn(4), turn(5), turn(6)).normalize();
      if (b.mesh) {
        b.mesh.position.copy(this.position);
        b.mesh.quaternion.copy(this.quaternion);
        b.mesh.scale.setScalar(k);
      } else {
        if (b.bone) this.scale.setScalar(k);
        else this.scale.set(b.size[0] * k, b.size[1] * k, b.size[2] * k);
        this.matrix.compose(this.position, this.quaternion, this.scale);
        if (b.bone) {
          b.bone.matrixWorld.copy(this.matrix);
          continue;
        }
        const mesh = this.pools[b.pool].mesh;
        mesh.setMatrixAt(b.index, this.matrix);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    if (this.slabs) this.slabs.visible = this.bodies.some((b) => b.bone);
    for (const { mesh } of Object.values(this.pools)) mesh.visible = mesh.count > 0;
  }

  // ---- What a broken piece turns into ----------------------------------------------------------

  /** The velocity a blow gives a bit of rubble at (x, y): most for what is closest to it. */
  fling(e, x, y, z, lift = 3) {
    const bx = e.x;
    const by = -(e.y ?? 0);
    const near = 1 / (1 + Math.hypot(x - bx, y - by, z * 0.5) / 90);
    const jitter = () => Math.random() - 0.5;
    if (e.cause === 'collapse') return [metres(e.vx ?? 0) + jitter() * 2, jitter() * 1.5, jitter() * 2.5];
    if (e.cause === 'boom') {
      const d = Math.hypot(x - bx, y - by, z) || 1;
      const power = 20 * near + 5;
      return [((x - bx) / d) * power + jitter() * 4, ((y - by) / d) * power + lift + Math.random() * 6, (z / d) * power + jitter() * 6];
    }
    const vx = metres(e.vx ?? 0);
    const vy = -metres(e.vy ?? 0);
    const share = 0.25 + near * 0.9;
    return [vx * share * (0.6 + Math.random() * 0.5) + jitter() * 4, vy * share * 0.7 + Math.random() * lift, (z / 40) * 2 + jitter() * 6];
  }

  /**
   * The bricks of a course that just broke (`list` from pieces.js). Few come out of a wall whole:
   * most are snapped short or to stubs, and all are dulled by dust, with mortar coming away.
   */
  breakWall(e, list, color) {
    for (const [i, b] of list.entries()) {
      const snap = Math.random(); // whole, broken or a stub
      const dust = 0.45 + Math.random() * 0.28;
      this.spawn({
        pool: 'brick',
        size: [Math.min(b.w, 22) * (snap < 0.35 ? 1 : snap < 0.75 ? 0.72 : 0.45), b.h * (snap < 0.75 ? 0.92 : 0.75), b.d * (snap < 0.35 ? 0.7 : 0.5)],
        color: color(b).multiplyScalar(dust),
        at: [b.x, b.y, b.z],
        vel: this.fling(e, b.x, b.y, b.z),
        spin: [(Math.random() - 0.5) * 7, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 7],
      });
      if (i % 3 === 0) this.crumbs(b.x, b.y, b.z, metres(e.vx ?? 0) * 0.5, 0, 1, 'rubble', [4, 11]);
    }
  }

  /** A deck slab's chunks (from pieces.js, where `slabs` draws every slab's). */
  breakSlab(e, chunks, slabs) {
    this.slabs = slabs;
    for (const c of chunks) {
      const [x, y, z] = c.at;
      // (Mended and broken again in practice: what is left of the last time goes.)
      const old = this.bodies.find((b) => b.bone === c.bone);
      if (old) this.drop(old);
      const vel = this.fling(e, x, y, z, 1);
      // A slab gives way downward: it sags out of the deck rather than leaping up.
      if (e.cause !== 'boom') vel[1] = Math.min(vel[1], 1.5) - Math.random() * 2;
      // The front half goes over the front of the foundation, the rest against the back of it, so
      // that the fighters are left room between.
      vel[2] = z > -25 ? 4.6 + Math.random() * 2.4 : Math.min(vel[2], 0) - 0.4 - Math.random();
      this.spawn({ bone: c.bone, points: c.points, size: [30, 30, 30], at: c.at, vel, spin: [(Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 2.4] });
    }
  }

  /** A scaffold board snaps: each of its three boards in two, thin and weathered, with splinters. */
  breakPlank(e, boards) {
    for (const b of boards) {
      const cut = b.left + (b.right - b.left) * b.cut;
      for (const [a, c] of [[b.left, cut], [cut, b.right]]) {
        const x = (a + c) / 2;
        const tone = 0.42 + Math.random() * 0.2;
        this.spawn({
          pool: 'wood',
          size: [c - a - 3, 5, b.d * 0.8],
          color: new this.THREE.Color(tone, tone * 0.9, tone * 0.82),
          at: [x, b.y, b.z],
          vel: this.fling(e, x, b.y, b.z, 3),
          spin: [(Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 10],
        });
      }
      this.crumbs(cut, b.y, b.z, metres(e.vx ?? 0) * 0.5, 0, 2, 'wood', [3, 7]);
    }
  }

  /** A drum comes apart. */
  breakBarrel(x, y) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      this.spawn({
        pool: 'shard',
        size: [9 + Math.random() * 9, 14 + Math.random() * 22, 4.5],
        at: [x + Math.cos(a) * 15, y + (Math.random() - 0.5) * 30, Math.sin(a) * 15],
        vel: [Math.cos(a) * (6 + Math.random() * 9), 5 + Math.random() * 10, Math.sin(a) * (6 + Math.random() * 9)],
        spin: [(Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30],
      });
    }
  }
}
