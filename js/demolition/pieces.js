// Everything on the Demolition Site that can break, drawn while it is whole, and the shapes it
// breaks into (debris.js throws them about). Follows game.site; cosmetic only.
import { box, boxBatch, fuse, mesh, tiledBox } from './geo.js';
import { SITE, pieceRects } from './site.js';
import { seeded, wet } from './textures.js';

const DECK_Z = { back: -120, front: 70 };
const WALL_Z = { back: -90, front: 50 };
const PLANK_Z = { back: -55, front: 45 };

/** The fallen beams come to rest with their front along the fighters' line, not across it. */
export const loadDepth = (load) => (load.state === 'hung' ? 0 : -34 * Math.max(0, Math.min(1, load.y / 200)));

const damageStage = (hp, max) => {
  const lost = 1 - hp / max;
  return lost < SITE.crackFrom ? -1 : Math.min(2, Math.floor(((lost - SITE.crackFrom) / (1 - SITE.crackFrom)) * 3));
};

/** A flat overlay for cracks: `face` 'front' (facing the camera), 'top', or 'side' (facing ±x). */
function overlay(THREE, w, h, face, material) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  if (face === 'top') m.rotation.x = -Math.PI / 2;
  if (face === 'side') m.rotation.y = Math.PI / 2;
  m.visible = false;
  return m;
}

/**
 * A slab cut into jagged prisms that fill it exactly: { geometry (about its own middle), points
 * (its corners, for the collider), at: [x, y, z] }. chunkMesh trades the geometry for a bone.
 */
function fracture(THREE, x0, x1, y0, y1, z0, z1, nx, nz, seed) {
  const R = seeded(seed);
  const grid = (jx, jz) => {
    const out = [];
    for (let i = 0; i <= nx; i++) {
      out.push([]);
      for (let j = 0; j <= nz; j++) {
        const x = x0 + ((x1 - x0) * i) / nx + (i > 0 && i < nx ? (R() - 0.5) * jx : 0);
        const z = z0 + ((z1 - z0) * j) / nz + (j > 0 && j < nz ? (R() - 0.5) * jz : 0);
        out[i].push([x, z]);
      }
    }
    return out;
  };
  const top = grid(((x1 - x0) / nx) * 0.7, ((z1 - z0) / nz) * 0.7);
  const low = grid(((x1 - x0) / nx) * 0.7, ((z1 - z0) / nz) * 0.7);
  const chunks = [];
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const ring = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]];
      const corners = [
        ...ring.map(([a, b]) => [top[a][b][0], y1, top[a][b][1]]),
        ...ring.map(([a, b]) => [low[a][b][0], y0, low[a][b][1]]),
      ];
      const mid = corners.reduce((s, c) => [s[0] + c[0] / 8, s[1] + c[1] / 8, s[2] + c[2] / 8], [0, 0, 0]);
      const local = corners.map((c) => [c[0] - mid[0], c[1] - mid[1], c[2] - mid[2]]);
      chunks.push({ geometry: prism(THREE, local, mid), points: new Float32Array(local.flat()), at: mid });
    }
  }
  return chunks;
}

/** An eight-cornered block (corners 0-3 the top ring, 4-7 the bottom). Group 0: top; 1: the rest. */
export function prism(THREE, c, mid) {
  const position = [];
  const uv = [];
  const face = (a, b, d, e, plane) => {
    for (const k of [a, b, d, a, d, e]) {
      position.push(...c[k]);
      const [x, y, z] = [c[k][0] + mid[0], c[k][1] + mid[1], c[k][2] + mid[2]];
      uv.push((plane === 'x' ? z : x) / 160, (plane === 'y' ? z : y) / 160);
    }
  };
  face(0, 1, 2, 3, 'y');
  face(7, 6, 5, 4, 'y');
  face(1, 5, 6, 2, 'z');
  face(3, 7, 4, 0, 'z');
  face(0, 4, 5, 1, 'x');
  face(2, 6, 7, 3, 'x');
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  geo.addGroup(0, 6, 0);
  geo.addGroup(6, 30, 1);
  return geo;
}

/**
 * All the slabs' chunks as one mesh, each moved by a bone of its own (`chunk.bone.matrixWorld`; at
 * nothing it doesn't show): a deck in a hundred pieces is drawn at once.
 */
function chunkMesh(THREE, chunks, materials) {
  const data = { position: [], normal: [], uv: [] };
  const joint = [];
  const sizes = { position: 3, normal: 3, uv: 2 };
  const geo = new THREE.BufferGeometry();
  materials.forEach((_, g) => {
    const first = joint.length;
    chunks.forEach((c, i) => {
      const { start, count } = c.geometry.groups[g];
      for (const [name, size] of Object.entries(sizes)) data[name].push(...c.geometry.attributes[name].array.slice(start * size, (start + count) * size));
      for (let k = 0; k < count; k++) joint.push(i);
    });
    geo.addGroup(first, joint.length - first, g);
  });
  for (const [name, size] of Object.entries(sizes)) geo.setAttribute(name, new THREE.Float32BufferAttribute(data[name], size));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joint.flatMap((i) => [i, 0, 0, 0]), 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(joint.flatMap(() => [1, 0, 0, 0]), 4));
  for (const c of chunks) {
    c.bone = new THREE.Bone();
    c.bone.matrixWorld.makeScale(0, 0, 0);
    c.geometry.dispose();
    delete c.geometry;
  }
  const all = new THREE.SkinnedMesh(geo, materials);
  all.bind(new THREE.Skeleton(chunks.map((c) => c.bone), chunks.map(() => new THREE.Matrix4())), new THREE.Matrix4());
  all.castShadow = all.receiveShadow = true;
  all.frustumCulled = false;
  all.visible = false;
  return all;
}

/** The bricks of one course of a wall, in the scene: running bond along both faces you can see. */
function courseBricks(side, j) {
  const rect = pieceRects.wall(side, j);
  const bricks = [];
  const R = seeded(300 + j * 17 + (side > 0 ? 7 : 0));
  const rows = 6;
  const h = SITE.wall.course / rows;
  const y0 = -rect.bottom;
  const depth = WALL_Z.front - WALL_Z.back;
  for (let row = 0; row < rows; row++) {
    const odd = row % 2;
    const zs = odd ? [0, 14, 42, 70, 98, 126, depth] : [0, 28, 56, 84, 112, depth];
    const xs = odd ? [0, rect.right - rect.left] : [0, (rect.right - rect.left) / 2, rect.right - rect.left];
    for (let a = 0; a < xs.length - 1; a++) {
      for (let b = 0; b < zs.length - 1; b++) {
        bricks.push({
          x: rect.left + (xs[a] + xs[a + 1]) / 2,
          y: y0 + h * (row + 0.5),
          z: WALL_Z.back + (zs[b] + zs[b + 1]) / 2,
          w: xs[a + 1] - xs[a] - 1.3,
          h: h - 1.3,
          d: zs[b + 1] - zs[b] - 1.3,
          shade: 0.78 + R() * 0.34,
          warm: R(),
        });
      }
    }
  }
  return bricks;
}

export class Pieces {
  constructor(THREE, mats, scene) {
    this.THREE = THREE;
    this.mats = mats;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.buildBase();
    this.buildDeck();
    this.buildWalls();
    this.buildPlanks();
    this.buildLoad();
    this.buildBarrels();
    this.frame = 0;
  }

  buildBase() {
    const { THREE, mats } = this;
    const b = SITE.base;
    const w = b.right - b.left;
    this.group.add(box(THREE, w, b.thick, 210, wet(mats.concreteDark.clone(), { edge: -b.top }), 0, -b.top - b.thick / 2, -25));
    this.group.add(mesh(THREE, tiledBox(THREE, w, 9, 2, 36), mats.stripes, 0, -b.top - 12, 81));
    const bolts = boxBatch(THREE, mats.black);
    for (let x = b.left + 20; x < b.right; x += 60) bolts.add(x, -b.top - b.thick + 20, 81, 9, 9, 3);
    this.group.add(bolts.build());
  }

  buildDeck() {
    const { THREE, mats } = this;
    const d = SITE.deck;
    const depth = DECK_Z.front - DECK_Z.back;
    const z = (DECK_Z.front + DECK_Z.back) / 2;
    const top = mats.concrete.clone();
    top.color.set(0xe8e2d8);
    // Rained on earlier: the slabs are wet while they lie there (the pieces they break into are not).
    const floor = wet(top.clone());
    const side = wet(mats.concrete.clone());
    this.deck = [];
    this.chunks = [];
    for (let i = 0; i < d.count; i++) {
      const x = d.left + d.width * (i + 0.5);
      const slab = new THREE.Group();
      const body = mesh(THREE, tiledBox(THREE, d.width - 0.8, d.thick, depth, 160, i * 0.37), [side, side, floor, side, side, side], x, -d.thick / 2, z);
      slab.add(body);
      slab.add(mesh(THREE, tiledBox(THREE, d.width - 0.8, 8, 2, 32), mats.stripes, x, -d.thick + 7, DECK_Z.front + 0.6));
      slab.add(box(THREE, d.width - 0.8, 5, 4, mats.steelGrey, x, -2.6, DECK_Z.front + 0.4));
      const front = overlay(THREE, d.width, d.thick, 'front', mats.cracks[0]);
      front.position.set(x, -d.thick / 2, DECK_Z.front + 2.2);
      const up = overlay(THREE, d.width, 150, 'top', mats.cracks[0]);
      up.position.set(x, 0.35, -10);
      this.group.add(fuse(THREE, slab), front, up);
      this.deck.push({ slab, cracks: [front, up] });
      this.chunks.push(fracture(THREE, x - d.width / 2, x + d.width / 2, -d.thick, 0, DECK_Z.back, DECK_Z.front, 5, 4, 900 + i));
    }
    this.chunkMesh = chunkMesh(THREE, this.chunks.flat(), [top, mats.rubble]);
    this.group.add(this.chunkMesh);
    // Reinforcing bar left sticking out of a broken edge.
    this.rebar = [];
    for (let k = 0; k <= d.count; k++) {
      const R = seeded(500 + k);
      const bars = new THREE.Group();
      for (let n = 0; n < 9; n++) {
        const len = 8 + R() * 24;
        const bar = mesh(THREE, new THREE.CylinderGeometry(1.3, 1.3, len, 6), mats.rebar, len / 2 - 1, -d.thick * (0.25 + 0.55 * R()), DECK_Z.back + 14 + n * 20 + R() * 8);
        bar.rotation.z = Math.PI / 2 + (R() - 0.5) * 0.9;
        bar.rotation.y = (R() - 0.5) * 0.5;
        bars.add(bar);
      }
      fuse(THREE, bars);
      bars.position.x = d.left + d.width * k;
      bars.visible = false;
      this.group.add(bars);
      this.rebar.push(bars);
    }
  }

  buildWalls() {
    const { THREE, mats } = this;
    this.walls = { wallL: [], wallR: [] };
    this.bricks = { wallL: [], wallR: [] };
    const all = [];
    for (const [name, side] of [['wallL', -1], ['wallR', 1]]) {
      for (let j = 0; j < SITE.wall.courses; j++) {
        const list = courseBricks(side, j);
        this.bricks[name].push(list);
        all.push({ name, j, list });
      }
    }
    const count = all.reduce((n, c) => n + c.list.length, 0);
    const bricks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mats.brick, count);
    bricks.castShadow = bricks.receiveShadow = true;
    bricks.frustumCulled = false;
    const color = new THREE.Color();
    let n = 0;
    for (const { name, j, list } of all) {
      const rect = pieceRects.wall(name === 'wallL' ? -1 : 1, j);
      const x = (rect.left + rect.right) / 2;
      const y = -(rect.top + rect.bottom) / 2;
      const w = rect.right - rect.left;
      const h = rect.bottom - rect.top;
      const depth = WALL_Z.front - WALL_Z.back;
      const core = { at: [x, y, (WALL_Z.front + WALL_Z.back) / 2], size: [w - 3, h, depth - 3] };
      const course = new THREE.Group();
      if (j === SITE.wall.courses - 1) course.add(box(THREE, w + 5, 6, depth + 5, mats.steelYellow, x, -rect.top - 2.5, (WALL_Z.front + WALL_Z.back) / 2));
      const front = overlay(THREE, w, h, 'front', mats.cracks[0]);
      front.position.set(x, y, WALL_Z.front + 1);
      const inner = overlay(THREE, depth, h, 'side', mats.cracks[0]);
      const face = name === 'wallL' ? rect.right + 1 : rect.left - 1;
      inner.position.set(face, y, (WALL_Z.front + WALL_Z.back) / 2);
      if (name === 'wallR') inner.rotation.y = -Math.PI / 2;
      this.group.add(course, front, inner);
      this.walls[name].push({ course, cracks: [front, inner], first: n, list, core });
      for (const b of list) {
        bricks.setColorAt(n, this.brickColor(b, color));
        n++;
      }
    }
    this.brickMesh = bricks;
    // The mortar between them: a block to a course.
    this.coreMesh = new THREE.InstancedMesh(bricks.geometry, mats.mortar, all.length);
    this.coreMesh.castShadow = this.coreMesh.receiveShadow = true;
    this.coreMesh.frustumCulled = false;
    this.group.add(bricks, this.coreMesh);
    this.wallShown = {};
  }

  brickColor(b, color = new this.THREE.Color()) {
    return color.setRGB(b.shade, b.shade * (0.92 + b.warm * 0.14), b.shade * (0.88 + b.warm * 0.2));
  }

  showCourse(name, j, on) {
    const course = this.walls[name][j];
    course.course.visible = on;
    const o = new this.THREE.Object3D();
    course.list.forEach((b, i) => {
      o.position.set(b.x, b.y, b.z);
      o.scale.set(b.w, b.h, b.d).multiplyScalar(on ? 1 : 0);
      o.updateMatrix();
      this.brickMesh.setMatrixAt(course.first + i, o.matrix);
    });
    this.brickMesh.instanceMatrix.needsUpdate = true;
    o.position.set(...course.core.at);
    o.scale.set(...course.core.size).multiplyScalar(on ? 1 : 0);
    o.updateMatrix();
    this.coreMesh.setMatrixAt((name === 'wallL' ? 0 : SITE.wall.courses) + j, o.matrix);
    this.coreMesh.instanceMatrix.needsUpdate = true;
  }

  buildPlanks() {
    const { THREE, mats } = this;
    const c = SITE.plank;
    const depth = (PLANK_Z.front - PLANK_Z.back) / 3;
    this.planks = c.spans.map(([left, right], i) => {
      const group = new THREE.Group();
      const R = seeded(700 + i);
      const boards = [];
      for (let n = 0; n < 3; n++) {
        const z = PLANK_Z.back + depth * (n + 0.5);
        const board = box(THREE, right - left - R() * 5, c.thick, depth - 1.6, mats.wood, (left + right) / 2 + (R() - 0.5) * 3, -c.top - c.thick / 2, z);
        group.add(board);
        boards.push({ left, right, y: -c.top - c.thick / 2, z, d: depth - 1.6, cut: 0.3 + R() * 0.4 });
      }
      for (const x of [left + 7, right - 7]) group.add(box(THREE, 9, c.thick + 3, PLANK_Z.front - PLANK_Z.back + 4, mats.steelGrey, x, -c.top - c.thick / 2, (PLANK_Z.front + PLANK_Z.back) / 2));
      const cracks = overlay(THREE, right - left, c.thick, 'front', mats.cracks[0]);
      cracks.position.set((left + right) / 2, -c.top - c.thick / 2, PLANK_Z.front + 1);
      // Everything on it turns about the middle of its top, as it gives (sway.js).
      const cx = (left + right) / 2;
      group.add(cracks);
      for (const child of group.children) child.position.set(child.position.x - cx, child.position.y + c.top, child.position.z);
      fuse(THREE, group, [cracks]);
      group.position.set(cx, -c.top, 0);
      // The cables it hangs from stay (cut short) when it goes.
      const cables = [left + 7, right - 7].map((x) => {
        const cable = mesh(THREE, new THREE.CylinderGeometry(1.2, 1.2, 1, 6), mats.black, x, 0, PLANK_Z.back + 3);
        this.group.add(cable);
        return cable;
      });
      this.group.add(group);
      return { group, cracks: [cracks], boards, cables, left, right, cx };
    });
  }

  buildLoad() {
    const { THREE, mats } = this;
    const c = SITE.load;
    const group = new THREE.Group();
    const w = c.halfW * 2;
    const R = seeded(41);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        const y = -c.thick / 4 + row * (c.thick / 2);
        const z = -46 + col * 31;
        const len = w - R() * 6;
        const x = (R() - 0.5) * 5;
        group.add(box(THREE, len, 3, 26, mats.steelRed, x, y + 6.5, z));
        group.add(box(THREE, len, 3, 26, mats.steelRed, x, y - 6.5, z));
        group.add(box(THREE, len, 11, 5, mats.steelRed, x, y, z));
      }
    }
    for (const x of [-56, 56]) {
      group.add(box(THREE, 9, 3, 96, mats.steelYellow, x, c.thick / 2 + 1.5, -15));
      group.add(box(THREE, 9, c.thick + 4, 3, mats.steelYellow, x, 0, 30));
    }
    this.group.add(fuse(THREE, group));
    this.load = group;
    const top = -c.top;
    const hook = top + 74;
    this.sling = new THREE.Group();
    for (let i = 0; i < 2; i++) this.sling.add(mesh(THREE, new THREE.CylinderGeometry(1.5, 1.5, 1, 6), mats.black, 0, 0, -15));
    this.group.add(this.sling);
    // The sling moves with the beams; the hoist cable swings from far above.
    this.cable = mesh(THREE, new THREE.CylinderGeometry(1.5, 1.5, 1, 6), mats.black, 0, 0, -15);
    this.block = box(THREE, 14, 18, 10, mats.steelYellow, 0, hook, -15);
    this.hoist = new THREE.Group();
    this.hoist.add(this.cable, this.block);
    this.group.add(this.hoist);
    this.hook = hook;
  }

  /** Stretch `cable` (a unit cylinder) from (x0, y0) up to (x1, y1). */
  string(cable, x0, y0, x1, y1) {
    cable.position.x = (x0 + x1) / 2;
    cable.position.y = (y0 + y1) / 2;
    cable.scale.y = Math.hypot(x1 - x0, y1 - y0);
    cable.rotation.z = Math.atan2(x0 - x1, y1 - y0);
  }

  buildBarrels() {
    const { THREE, mats } = this;
    const c = SITE.barrel;
    const stripe = mats.stripes.clone();
    stripe.map = mats.stripeMap.clone();
    stripe.map.repeat.set(3, 1);
    stripe.map.needsUpdate = true;
    this.barrels = SITE.barrelSpots.map(() => {
      const group = new THREE.Group();
      const shell = mats.steelRed.clone();
      shell.color.set(0xff6a4a);
      const body = mesh(THREE, new THREE.CylinderGeometry(c.w / 2 - 1, c.w / 2 - 1, c.h, 24), shell);
      group.add(body);
      group.add(mesh(THREE, new THREE.CylinderGeometry(c.w / 2 - 0.4, c.w / 2 - 0.4, 12, 24, 1, true), stripe));
      for (const y of [c.h / 2 - 2, c.h / 2 - 14, -c.h / 2 + 14, -c.h / 2 + 2]) {
        const hoop = mesh(THREE, new THREE.TorusGeometry(c.w / 2 - 0.6, 1.5, 8, 24), mats.black, 0, y, 0);
        hoop.rotation.x = Math.PI / 2;
        group.add(hoop);
      }
      group.add(mesh(THREE, new THREE.CylinderGeometry(4, 4, 3, 10), mats.black, 7, c.h / 2 + 1, 4));
      this.group.add(fuse(THREE, group));
      const rope = mesh(THREE, new THREE.CylinderGeometry(1.4, 1.4, 1, 6), mats.black);
      this.group.add(rope);
      return { group, shell, rope };
    });
  }

  crack(pieces, stage) {
    for (const m of pieces) {
      m.visible = stage >= 0;
      if (stage >= 0) m.material = this.mats.cracks[stage];
    }
  }

  /** Show the site as `st` (game.site) has it. `alpha` smooths what moves between two steps. */
  sync(st, frame, alpha = 1, hang = null) {
    const d = SITE.deck;
    this.deck.forEach((piece, i) => {
      const hp = st.deck[i];
      piece.slab.visible = hp > 0;
      this.crack(piece.cracks, hp > 0 ? damageStage(hp, d.hp) : -1);
    });
    this.rebar.forEach((bars, k) => {
      const left = k > 0 && st.deck[k - 1] > 0;
      const right = k < d.count && st.deck[k] > 0;
      bars.visible = k > 0 && k < d.count && left !== right;
      bars.scale.x = left ? 1 : -1;
    });
    for (const name of ['wallL', 'wallR']) {
      this.walls[name].forEach((piece, j) => {
        const hp = st[name][j];
        const on = hp > 0;
        if (this.wallShown[`${name}${j}`] !== on) {
          this.wallShown[`${name}${j}`] = on;
          this.showCourse(name, j, on);
        }
        this.crack(piece.cracks, on ? damageStage(hp, SITE.wall.hp) : -1);
      });
    }
    this.planks.forEach((piece, i) => {
      const hp = st.planks[i];
      piece.group.visible = hp > 0;
      this.crack(piece.cracks, hp > 0 ? damageStage(hp, SITE.plank.hp) : -1);
      const give = (hp > 0 && hang?.of(`plank${i}`, alpha)) || { x: 0, y: 0, lean: 0 };
      piece.group.position.set(piece.cx + give.x, -SITE.plank.top - give.y, 0);
      piece.group.rotation.z = -Math.atan(give.lean);
      piece.cables.forEach((cable, k) => {
        const x = k ? piece.right - 7 : piece.left + 7;
        if (hp > 0) this.string(cable, x + give.x, -SITE.plank.top - give.y - give.lean * (x - piece.cx), x, 960);
        else this.string(cable, x, -SITE.plank.top + 230 + k * 60, x, 960);
      });
    });

    const load = st.load;
    const y = load.y - (load.state === 'falling' ? load.vy * (1 - alpha) : 0);
    // One cable goes first, so it comes down tilting; landing, it bounces and rocks to rest.
    if (load.state === 'hung') this.loadFell = this.loadLanded = null;
    if (load.state === 'falling') this.loadFell ??= frame;
    if (load.state === 'rest') this.loadLanded ??= frame;
    let bounce = 0;
    let tilt = 0;
    if (load.state === 'falling') tilt = Math.min(0.2, (frame + alpha - this.loadFell) * 0.007);
    else if (load.state === 'rest') {
      const t = Math.max(0, frame + alpha - this.loadLanded);
      bounce = 22 * Math.exp(-t / 16) * Math.abs(Math.sin(t * 0.17));
      tilt = 0.012 + 0.16 * Math.exp(-t / 22) * Math.cos(t * 0.21);
    }
    const give = (load.state === 'hung' && hang?.of('load', alpha)) || { x: 0, y: 0, lean: 0 };
    tilt -= Math.atan(give.lean);
    this.load.position.set(load.x + give.x, -y - SITE.load.thick / 2 + bounce - give.y, loadDepth(load));
    this.load.rotation.z = tilt;
    this.sling.visible = load.state === 'hung';
    const hook = this.hook - give.y;
    this.sling.children.forEach((line, k) => {
      // From where it is shackled on the tilted bundle up to the hook.
      const x = k ? 56 : -56;
      const up = SITE.load.thick / 2 + 2;
      const at = this.load.position;
      this.string(line, at.x + x * Math.cos(tilt) - up * Math.sin(tilt), at.y + x * Math.sin(tilt) + up * Math.cos(tilt), give.x, hook);
    });
    this.block.position.set(give.x, hook, -15);
    this.string(this.cable, give.x, hook, 0, 960);

    st.barrels.forEach((b, i) => {
      const view = this.barrels[i];
      // (Where it is, and which way up, is lumps.js's.)
      view.group.visible = b.state !== 'gone';
      const by = b.y - (b.state === 'lowering' ? b.vy * (1 - alpha) : 0);
      const fused = b.fuse > 0;
      const blink = fused && Math.floor(frame / Math.max(2, b.fuse / 4)) % 2 === 0;
      view.shell.emissive.setHex(fused ? (blink ? 0xff7a20 : 0x551100) : 0x000000);
      view.shell.emissiveIntensity = blink ? 2.4 : 1;
      view.rope.visible = b.state === 'lowering';
      if (view.rope.visible) {
        const top = -by + SITE.barrel.h;
        view.rope.scale.y = 960 - top;
        view.rope.position.set(b.x, (960 + top) / 2, view.group.position.z);
      }
    });
  }
}
