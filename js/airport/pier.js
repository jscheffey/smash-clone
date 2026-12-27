// The part of the Airport that comes to bits: the departure lounge (cut open toward the camera), its
// glass, the hanging departures board, the jet bridge, the baggage hall under it, the buggy, and the
// steps by the jet's nose. Follows game.site; all of it slides off to the left when the jet goes.
// Cosmetic only.
import { box, mergeStatic, mesh, softBox } from '../demolition/geo.js';
import { canvas, polished } from '../demolition/textures.js';
import { BUGGY } from './buggy.js';
import { GATE } from './gate.js';
import { departures, hallWall, oak, posters, ribs, sign, terrazzo, texture } from './prints.js';

const PI = Math.PI;
const GROUND = -GATE.apron.top;
const BACK = -210; // how deep the lounge goes
const FRONT = 62; // and how far toward the camera its floor comes

const lerp = (a, b, t) => a + (b - a) * t;

export class Pier {
  constructor(THREE, mats, scene) {
    this.THREE = THREE;
    this.mats = mats;
    const group = (this.group = new THREE.Group());
    // Its lights go along with it but never out: a change in how many there are would have every
    // material built anew, all at once, just as the jet leaves.
    this.lamps = new THREE.Group();
    scene.add(group, this.lamps);
    const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });
    const ribbed = ribs(THREE);
    this.m = {
      wall: std(0x7b8498, { roughness: 0.85 }),
      beam: std(0x3a4252, { roughness: 0.42, metalness: 0.7 }), // painted steel
      dark: std(0x232936, { roughness: 0.5, metalness: 0.2 }),
      bronze: std(0x4a4038, { roughness: 0.34, metalness: 0.85 }), // window frames
      trim: std(0xd8dde4, { roughness: 0.22, metalness: 0.9 }), // brushed metal
      floor: polished(std(0xffffff, { map: terrazzo(THREE), roughness: 0.2, metalness: 0.02 }), 0.85),
      oak: std(0xffffff, { ...oak(THREE), roughness: 0.5 }),
      carpet: std(0x1d4a5c, { roughness: 1 }),
      seat: std(0x222a36, { roughness: 0.42 }),
      accent: std(0xffb62e, { roughness: 0.42 }),
      edgeLight: std(0x3a2408, { emissive: 0xffa53a, emissiveIntensity: 1.5 }),
      lamp: std(0x302818, { emissive: 0xffdca6, emissiveIntensity: 3.2 }),
      cove: std(0x302818, { emissive: 0xffc07a, emissiveIntensity: 2 }),
      glass: new THREE.MeshStandardMaterial({ color: 0xa8d4e4, roughness: 0.03, metalness: 0.1, transparent: true, opacity: 0.2, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false }),
      edge: std(0x62aca6, { roughness: 0.12, emissive: 0x2a7c78, emissiveIntensity: 0.3 }),
      panel: std(0xc9ced6, { roughness: 0.42, metalness: 0.4, bumpMap: ribbed, bumpScale: 2.4 }),
      laminate: std(0xd9d6cf, { roughness: 0.36 }),
      rubber: std(0x191a1f, { roughness: 0.95 }),
      red: std(0xc4301f, { roughness: 0.35 }),
      pipe: std(0xb86a34, { roughness: 0.4, metalness: 0.6 }),
    };
    this.buildLounge();
    this.buildHall();
    this.buildGlass();
    this.buildBoard();
    this.buildBridge();
    this.buildApron();
    this.buildBuggy();
  }

  /** A box; whatever is big enough for it to show has its edges rounded off a little (`soft`, wu). */
  put(parent, w, h, d, material, x, y, z, { soft = 1.1, steps = 1, ...opts } = {}) {
    const { THREE } = this;
    const m = Math.min(w, h, d) > 3 ? mesh(THREE, softBox(THREE, w, h, d, soft, steps, 160, (x * 0.013 + z * 0.007) % 1), material, x, y, z, opts) : box(THREE, w, h, d, material, x, y, z, opts);
    parent.add(m);
    return m;
  }

  /** A big window: one sheet, not a box, or its front and its back would both be painted, one over the other. */
  pane(parent, w, h, x, y, z) {
    parent.add(mesh(this.THREE, new this.THREE.PlaneGeometry(w, h), this.m.glass, x, y, z, { cast: false, receive: false }));
  }

  /** A round bar from (x0, y0, z0) to (x1, y1, z1). */
  bar(parent, [x0, y0, z0], [x1, y1, z1], r, material, opts) {
    const { THREE } = this;
    const way = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0);
    const m = mesh(THREE, new THREE.CylinderGeometry(r, r, way.length(), 12), material, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, opts);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize());
    parent.add(m);
    return m;
  }

  /** The deck's edge toward the camera: a steel beam with a line of light under its lip, from x `a` to `b`. */
  edging(parent, a, b, front) {
    const { m } = this;
    const mid = (a + b) / 2;
    const w = b - a;
    this.put(parent, w, 4, 9, m.beam, mid, -10.5, front - 4);
    this.put(parent, w, 18, 4, m.dark, mid, -21, front - 12);
    this.put(parent, w, 4.5, 11, m.beam, mid, -33.6, front - 5);
    const n = Math.max(1, Math.round(w / 34));
    for (let i = 0; i <= n; i++) this.put(parent, 2.6, 19, 7, m.beam, a + 2 + ((w - 4) * i) / n, -21.6, front - 7.5, { cast: false });
    this.put(parent, w - 1, 1.6, 2, m.edgeLight, mid, -13.2, front - 1.4, { cast: false });
  }

  // ---- The lounge -----------------------------------------------------------------------------

  buildLounge() {
    const { THREE, m } = this;
    const g = new THREE.Group();
    const { left, right } = GATE.pier;
    const mid = (left + right) / 2;
    const w = right - left;
    const depth = FRONT - BACK;
    const z = (FRONT + BACK) / 2;
    const top = this.put(g, w, 8, depth, m.floor, mid, -4, z, { soft: 1.6 });
    const uv = top.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.65, uv.getY(i) * 0.65);
    this.put(g, w - 2, GATE.thick - 9, depth - 26, m.dark, mid, -8 - (GATE.thick - 8) / 2, z - 12);
    this.edging(g, left, right, FRONT);
    this.put(g, w - 90, 1.4, 74, m.carpet, mid, 0.4, -128, { cast: false });
    this.wallAndRoof(g, left, right);
    this.furniture(g);
    // Posts holding the pier up, painted where a truck might back into them.
    for (const x of [left + 26, mid, right - 26]) {
      this.put(g, 24, 206, 24, this.mats.concrete, x, -139, -126, { soft: 2.4 });
      g.add(mesh(THREE, softBox(THREE, 26, 30, 26, 2, 1, 44), this.mats.stripes, x, GROUND + 15, -126));
    }
    mergeStatic(THREE, g);
    this.group.add(g);
    for (const [x, y, z, power] of [[-372, 192, -66, 270], [-112, 122, -48, 110]]) {
      const light = new THREE.PointLight(0xffc68a, power, 460, 1);
      light.position.set(x, y, z);
      this.lamps.add(light);
    }
  }

  /** The back of it: oak battens with the travel posters on them, tall windows over that, and a roof of oak slats that lifts toward you. */
  wallAndRoof(g, left, right) {
    const { THREE, m } = this;
    const mid = (left + right) / 2;
    const w = right - left;
    this.put(g, w, 96, 6, m.dark, mid, 48, BACK - 1);
    const wood = (parent, l, h, d, x, y, z, upright) => {
      const b = this.put(parent, upright ? h : l, upright ? l : h, d, m.oak, x, y, z, { soft: 0.8, cast: !upright });
      const uv = b.geometry.attributes.uv;
      // The grain runs along it, and no two are cut from the same piece.
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (upright ? uv.getY(i) : uv.getX(i)) * 1.2 + x * 0.37, (upright ? uv.getX(i) : uv.getY(i)) * 0.9 + x * 0.19 + z * 0.23);
    };
    for (let x = left + 9; x < right - 4; x += 8.2) wood(g, 88, 5.6, 5, x, 48, BACK + 4, true);
    this.put(g, w, 7, 14, m.bronze, mid, 96, BACK + 3);
    this.put(g, w - 14, 2, 3, m.cove, mid, 91.4, BACK + 9.6, { cast: false });
    this.put(g, w, 6, 8, m.bronze, mid, 3, BACK + 5);
    const print = posters(THREE);
    const bill = new THREE.MeshStandardMaterial({ map: print, emissiveMap: print, emissive: 0xffffff, emissiveIntensity: 0.62, roughness: 0.25 });
    [-476, -371, -306, -211].forEach((x, i) => {
      this.put(g, 45, 65, 4, m.bronze, x, 50, BACK + 9, { cast: false });
      const sheet = mesh(THREE, new THREE.PlaneGeometry(40, 60), bill, x, 50, BACK + 11.4, { cast: false });
      const uv = sheet.geometry.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setX(k, (uv.getX(k) + i) / 4);
      g.add(sheet);
    });
    // The windows' frames.
    for (let x = left + 6; x <= right; x += 63) this.put(g, 4, 138, 10, m.bronze, x + 0.01, 166, BACK + 2);
    this.put(g, w, 3.4, 8, m.bronze, mid, 178, BACK + 2);
    this.pane(g, w, 134, mid, 164, BACK + 1);
    // (Only the back half, so that nothing hangs between the fight and the camera.)
    const roof = new THREE.Group();
    roof.position.set(mid, 245, BACK + 62);
    roof.rotation.x = -0.17;
    const deep = 156;
    this.put(roof, w + 64, 6, deep, m.beam, 0, 5, 0);
    for (let x = -w / 2 - 20; x < w / 2 + 24; x += 22) this.put(roof, 1.6, 4, deep - 2, m.beam, x, 9, 0, { cast: false });
    this.put(roof, w + 66, 13, 4, m.bronze, 0, 2, deep / 2);
    this.put(roof, w + 60, 1.4, 1.6, m.cove, 0, -5.4, deep / 2 + 0.6, { cast: false });
    for (const s of [-1, 1]) this.put(roof, 4, 13, deep, m.bronze, s * (w / 2 + 32), 2, 0);
    for (let z = -deep / 2 + 9, i = 0; z < deep / 2 - 5; z += 11, i++) {
      if (i % 5 === 2) {
        // A long lamp in place of a slat.
        this.put(roof, w + 10, 2, 4, m.cove, 0, 0.5, z, { cast: false });
        for (const x of [-85, 5, 95]) this.put(roof, 62, 2.4, 7, m.lamp, x, -1.2, z, { cast: false });
      } else wood(roof, w + 54, 8, 6.4, 0, -2.4, z, false);
    }
    g.add(roof);
    for (const x of [left + 14, right - 14]) {
      this.bar(g, [x, 0, BACK + 92], [x, 250, BACK + 92], 4.4, m.bronze);
      for (const s of [-1, 1]) this.bar(g, [x, 196, BACK + 92], [x + s * 26, 246, BACK + 80], 2.4, m.bronze);
    }
  }

  furniture(g) {
    const { THREE, m } = this;
    // Rows of seats, backs to the wall.
    for (const x of [-424, -318]) {
      this.bar(g, [x - 46, 13, -138], [x + 46, 13, -138], 2.4, m.trim);
      for (const s of [-34, 34]) {
        this.bar(g, [x + s, 12, -138], [x + s, 2, -126], 1.7, m.trim);
        this.bar(g, [x + s, 12, -138], [x + s, 2, -152], 1.7, m.trim);
      }
      for (let i = -1; i <= 1; i++) {
        this.put(g, 27, 7, 27, m.seat, x + i * 30, 20, -135, { soft: 3, steps: 2 });
        this.put(g, 27, 31, 5.5, m.seat, x + i * 30, 38, -151, { soft: 2.6, steps: 2 }).rotation.x = -0.2;
        if (i < 1) this.bar(g, [x + i * 30 + 15, 31, -146], [x + i * 30 + 15, 31, -124], 1.5, m.trim);
      }
    }
    // The gate desk, its sign, and a plant that has seen better days.
    this.put(g, 64, 38, 26, m.oak, -236, 19, -146, { soft: 3, steps: 2 });
    this.put(g, 72, 4, 34, m.trim, -236, 41, -146, { soft: 1.8 });
    this.put(g, 58, 2, 1.6, m.cove, -236, 6, -132.4, { cast: false });
    this.put(g, 22, 15, 2, m.lamp, -244, 54, -142, { cast: false }).rotation.x = -0.2;
    this.bar(g, [-244, 42, -145], [-244, 50, -143], 1.4, m.trim);
    // (The sign hangs from the roof, and swings in the engine's blast.)
    const hung = (this.sign = new THREE.Group());
    hung.position.set(-268, 226, BACK + 20);
    this.put(hung, 82, 42, 6, m.dark, 0, -46, 0, { cast: false, soft: 2 });
    for (const x of [-30, 30]) this.bar(hung, [x, -26, 0], [x, 4, 0], 1, m.trim, { cast: false });
    hung.add(mesh(THREE, new THREE.PlaneGeometry(76, 36), sign(THREE, 'GATE 7', 76, 36), 0, -46, 3.2, { cast: false }));
    this.group.add(hung);
    const leaf = new THREE.MeshStandardMaterial({ color: 0x3f7a4c, roughness: 0.5, side: THREE.DoubleSide });
    const pot = new THREE.LatheGeometry([[0.1, 0], [9, 0], [13, 21], [14.4, 22], [14.4, 25], [12, 25], [11.6, 21], [0.1, 21]].map(([a, b]) => new THREE.Vector2(a, b)), 26);
    g.add(mesh(THREE, pot, m.laminate, -372, 0, -150));
    const plant = (this.plant = new THREE.Group());
    for (let i = 0; i < 17; i++) {
      // A long leaf that bends over under its own weight.
      const [long, wide, droop] = [44 + ((i * 7) % 5) * 7, 4.6 + (i % 3), 0.5 + ((i * 3) % 7) * 0.16];
      const pts = [];
      const index = [];
      const n = 7;
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const a = 0.12 + droop * t * t;
        const half = wide * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.9)) * 0.5 + 0.15;
        const [out, up] = [Math.sin(a) * long * t, Math.cos(a) * long * t];
        pts.push(out, up, -half, out + 0.6, up - half * 0.35, 0, out, up, half);
        if (k < n) index.push(...[0, 1].flatMap((j) => [k * 3 + j, k * 3 + 3 + j, k * 3 + 1 + j, k * 3 + 1 + j, k * 3 + 3 + j, k * 3 + 4 + j]));
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      geo.setIndex(index);
      geo.computeVertexNormals();
      plant.add(mesh(THREE, geo, leaf, 0, 0, 0)).children.at(-1).rotation.y = i * 2.4;
    }
    mergeStatic(THREE, plant);
    plant.position.set(-372, 22, -150);
    this.group.add(plant);
    // Posts with a belt between them, a bin, and a notice that comes too late for most.
    const posts = [[-300, -98], [-262, -92], [-224, -98]];
    posts.forEach(([x, z], i) => {
      this.bar(g, [x, 0, z], [x, 34, z], 1.7, m.trim);
      g.add(mesh(THREE, new THREE.CylinderGeometry(8, 9, 2, 22), m.trim, x, 1, z));
      if (i) this.put(g, 38, 3, 0.8, m.red, (x + posts[i - 1][0]) / 2, 31, (z + posts[i - 1][1]) / 2, { cast: false }).rotation.y = i === 1 ? -0.156 : 0.156;
    });
    g.add(mesh(THREE, new THREE.CylinderGeometry(9, 8, 32, 22), m.trim, -486, 16, -166), mesh(THREE, new THREE.TorusGeometry(8.6, 1, 8, 24), m.dark, -486, 32, -166).rotateX(PI / 2));
    for (const s of [-1, 1]) this.put(g, 15, 25, 1.4, m.accent, -402, 12, -92 + s * 4.6, { soft: 0.5 }).rotation.x = s * -0.34;
  }

  /** Under the lounge: the baggage hall and its belt. */
  buildHall() {
    const { THREE, m } = this;
    const g = new THREE.Group();
    const c = GATE.belt;
    const { left, right } = GATE.pier;
    const W = right - left;
    const wall = new THREE.MeshStandardMaterial({ ...hallWall(THREE, W, 204), emissive: 0xffffff, emissiveIntensity: 1.1, roughness: 0.75 });
    this.put(g, W, 204, 6, m.dark, (left + right) / 2, -138, BACK + 28, { cast: false });
    g.add(mesh(THREE, new THREE.PlaneGeometry(W, 204), wall, (left + right) / 2, -138, BACK + 31.4, { cast: false }));
    // Pipes and a tray of cables, slung under the floor.
    for (const [y, z, r, material] of [[-46, -96, 5, m.trim], [-48, -78, 3.4, m.pipe], [-44, -66, 2.4, m.beam]]) {
      this.bar(g, [left + 6, y, z], [right - 4, y, z], r, material);
      for (let x = left + 40; x < right; x += 92) g.add(mesh(THREE, new THREE.CylinderGeometry(r + 1.2, r + 1.2, 4, 14), m.beam, x, y, z).rotateZ(PI / 2));
    }
    this.put(g, W - 8, 4, 18, m.beam, (left + right) / 2, -42, -40);
    // Strip curtains over the hole it comes out of.
    this.put(g, 8, 130, 90, m.wall, left + 4, -170, -90);
    for (let i = 0; i < 6; i++) this.put(g, 3, 46, 9, m.rubber, c.left - 4, -c.top + 27, -28 + i * 11, { cast: false }).rotation.z = -0.1;
    const w = c.right - c.left;
    const mid = (c.left + c.right) / 2;
    this.put(g, w, 14, 66, m.panel, mid, -c.top - 11, -4);
    for (const z of [-38, 30]) this.put(g, w + 6, 8, 4, m.accent, mid, -c.top - 1, z);
    for (let x = c.left + 14; x < c.right; x += 74) this.put(g, 7, GATE.apron.top - c.top - 16, 58, m.dark, x, GROUND + (GATE.apron.top - c.top - 16) / 2, -4);
    this.bar(g, [c.right - 12, -c.top - 11, 30], [c.right - 12, -c.top - 11, 34], 5, m.red);
    for (const x of [-440, -330, -240]) {
      this.put(g, 52, 3.4, 9, m.lamp, x, -52, -96, { cast: false });
      this.put(g, 56, 5, 13, m.dark, x, -49, -96, { cast: false });
    }
    const light = new THREE.PointLight(0xffc890, 170, 360, 1);
    light.position.set(-370, -86, -40);
    this.lamps.add(light);
    mergeStatic(THREE, g);
    this.group.add(g);
    // The rubber itself, in slats, so that you can see it run.
    const slats = canvas(64, 16);
    const p = slats.getContext('2d');
    p.fillStyle = '#23252c';
    p.fillRect(0, 0, 64, 16);
    p.fillStyle = '#3c404a';
    p.fillRect(0, 0, 56, 16);
    p.fillStyle = '#4b505c';
    p.fillRect(2, 0, 5, 16);
    this.belt = texture(THREE, slats, { repeat: [w / 22, 1] });
    const top = mesh(THREE, new THREE.PlaneGeometry(w, 60), new THREE.MeshStandardMaterial({ map: this.belt, roughness: 0.6 }), mid, -c.top + 0.4, -4, { cast: false });
    top.rotation.x = -PI / 2;
    this.group.add(top);
  }

  buildGlass() {
    const { THREE, m } = this;
    const c = GATE.glass;
    const depth = 40 - BACK;
    const z = (40 + BACK) / 2;
    this.glass = c.at.map((x) => Array.from({ length: c.panes }, (_, j) => {
      const g = new THREE.Group();
      const y = c.pane * (j + 0.5);
      this.put(g, 4, c.pane - 5, depth, m.glass, x, y, z, { cast: false, soft: 0.4 });
      // Its green edge toward the camera, the frames, a rail with a dotted warning strip.
      this.put(g, 4, c.pane - 5, 2, m.edge, x, y, 40.5, { cast: false });
      for (const pz of [40 - depth / 3, 40 - (2 * depth) / 3]) this.put(g, 6, c.pane, 5, m.bronze, x, y, pz);
      this.put(g, 7, 4.4, depth, m.bronze, x, y + c.pane / 2 - 1, z);
      if (j === 0) for (let n = 0; n < 9; n++) this.put(g, 5, 4, 9, m.accent, x, 47, 30 - n * 27, { cast: false });
      for (const s of [-1, 1]) g.add(mesh(THREE, new THREE.CylinderGeometry(3, 3, 7, 14), m.trim, x, y + s * (c.pane / 2 - 10), 33, { cast: false }).rotateZ(PI / 2));
      mergeStatic(THREE, g);
      const cracked = new THREE.Mesh(new THREE.PlaneGeometry(depth, c.pane), this.mats.cracks[2]);
      cracked.rotation.y = -PI / 2;
      cracked.position.set(x - 3, y, z);
      cracked.visible = false;
      g.add(cracked);
      g.userData.cracked = cracked;
      this.group.add(g);
      return g;
    }));
  }

  buildBoard() {
    const { THREE, m } = this;
    const c = GATE.board;
    const w = c.right - c.left;
    const x = (c.left + c.right) / 2;
    const g = (this.board = new THREE.Group());
    g.position.set(x, -c.top, 0);
    this.put(g, w, c.thick, 60, m.dark, 0, -c.thick / 2, -8, { soft: 2 });
    this.put(g, w + 4, 3.4, 64, m.trim, 0, -1.7, -8);
    this.put(g, w - 6, 1.4, 1.6, m.edgeLight, 0, -c.thick + 1, 21.4, { cast: false });
    const map = departures(THREE);
    const screen = new THREE.MeshStandardMaterial({ color: 0x000000, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 1.25, roughness: 0.18 });
    const face = mesh(THREE, new THREE.PlaneGeometry(w - 8, 66), screen, 0, -c.thick - 34, -33.6, { cast: false });
    this.put(g, w, 74, 8, m.dark, 0, -c.thick - 34, -39, { soft: 2 });
    g.add(face);
    // Hung off the roof, behind the fight.
    for (const s of [-w / 2 + 12, w / 2 - 12]) {
      this.bar(g, [s, 0, -34], [s, 74, -34], 1.7, m.trim);
      this.bar(g, [s, 74, -34], [s, 80, -92], 1.7, m.trim);
    }
    mergeStatic(THREE, g);
    this.group.add(g);
  }

  /** The bridge, cut open like the lounge: in two lengths, each its own. */
  buildBridge() {
    const { THREE, m } = this;
    const c = GATE.bridge;
    this.bridge = Array.from({ length: c.count }, (_, i) => {
      const g = new THREE.Group();
      const w = c.width;
      const x = c.left + (i + 0.5) * w;
      const [a, b] = [x - w / 2 + 0.5, x + w / 2 - 0.5];
      this.put(g, w - 1, 7, 116, m.carpet, x, -3.5, -4);
      this.put(g, w - 1, GATE.thick - 9, 92, m.dark, x, -8 - (GATE.thick - 8) / 2, -10);
      this.edging(g, a, b, 55);
      // The far side: laminate below, a long window, a panel over it, and half a roof.
      this.put(g, w - 1, 46, 5, m.laminate, x, 23, -62);
      this.put(g, w - 1, 30, 5, m.laminate, x, 118, -62);
      this.pane(g, w - 1, 58, x, 75, -61);
      for (const y of [46, 104]) this.put(g, w - 1, 3.4, 9, m.bronze, x, y, -61);
      for (let k = 0; k < 3; k++) this.put(g, 3.4, 60, 8, m.bronze, a + 5 + k * (w / 2 - 5), 75, -61);
      for (let k = 0; k < 4; k++) this.put(g, 1.2, 40, 1.4, m.bronze, a + 12 + k * 18.6, 22, -59, { cast: false });
      this.put(g, w - 1, 5, 7, m.bronze, x, 3, -58);
      this.bar(g, [a, 41, -53], [b, 41, -53], 2, m.trim);
      this.put(g, 6, 136, 10, m.beam, b - 3, 68, -60);
      this.put(g, w - 1, 6, 50, m.beam, x, 137, -44);
      this.put(g, w - 2, 3, 40, m.laminate, x, 133, -42, { cast: false });
      this.put(g, w - 20, 2.4, 6, m.lamp, x, 131, -34, { cast: false });
      if (i === c.count - 1) {
        // The concertina hood up against the jet.
        for (let k = 0; k < 4; k++) this.put(g, 4.4, 146 - k * 3, 12, k % 2 ? m.dark : m.rubber, x + w / 2 + 2 + k * 5, 68, -58);
      }
      mergeStatic(THREE, g);
      const cracked = new THREE.Mesh(new THREE.PlaneGeometry(w, 110), this.mats.cracks[1]);
      cracked.rotation.x = -PI / 2;
      cracked.position.set(x, 0.8, -4);
      cracked.visible = false;
      g.add(cracked);
      g.userData.cracked = cracked;
      this.group.add(g);
      return g;
    });
    // The leg it drives about on goes with the outer length.
    const leg = new THREE.Group();
    const x = c.left + c.width * 1.4;
    for (const z of [-46, 30]) {
      this.bar(leg, [x, -36, z], [x, -150, z], 6, m.beam);
      this.bar(leg, [x, -146, z], [x, -210, z], 4, m.trim);
    }
    this.put(leg, 14, 12, 96, m.accent, x, -210, -8, { soft: 2 });
    leg.add(mesh(THREE, softBox(THREE, 16, 9, 97, 1, 1, 44), this.mats.stripes, x, -198, -8));
    for (const z of [-48, 34]) {
      const t = mesh(THREE, this.tyre(15, 10), m.rubber, x, GROUND + 15, z);
      t.rotation.x = PI / 2;
      leg.add(t);
    }
    mergeStatic(THREE, leg);
    this.bridge[1].add(leg);
  }

  /** A tyre with round shoulders, `r` high and `wide`, lying on its side. */
  tyre(r, wide) {
    const h = wide / 2;
    return new this.THREE.LatheGeometry([[r * 0.5, -h * 0.7], [r * 0.8, -h], [r * 0.95, -h * 0.8], [r, -h * 0.4], [r, h * 0.4], [r * 0.95, h * 0.8], [r * 0.8, h], [r * 0.5, h * 0.7], [0.1, h * 0.6]].map(([a, b]) => new this.THREE.Vector2(a, b)), 22);
  }

  /** Down on the ground: the dolly under the bridge, the steps by the nose. */
  buildApron() {
    const { THREE, m } = this;
    const g = new THREE.Group();
    const wheel = (x, z, r) => {
      const t = mesh(THREE, this.tyre(r, 8), m.rubber, x, GROUND + r, z);
      t.rotation.x = PI / 2;
      const hub = mesh(THREE, new THREE.CylinderGeometry(r * 0.5, r * 0.5, 7, 14), m.trim, x, GROUND + r, z, { cast: false });
      hub.rotation.x = PI / 2;
      g.add(t, hub);
    };
    const d = GATE.dolly;
    const dx = (d.left + d.right) / 2;
    const dw = d.right - d.left;
    // A cargo box on a low trailer: its lid is what you stand on.
    this.put(g, dw + 12, 8, 70, m.accent, dx, GROUND + 17, -8, { soft: 2 });
    this.put(g, dw, GATE.apron.top - d.top - 22, 62, m.panel, dx, (GROUND + 21 - d.top) / 2, -8, { soft: 2.4 });
    this.put(g, dw + 2, 4, 66, m.trim, dx, -d.top - 2, -8);
    for (const s of [-1, 1]) this.put(g, 4, GATE.apron.top - d.top - 22, 64, m.trim, dx + s * (dw / 2 - 1.4), (GROUND + 21 - d.top) / 2, -8);
    this.put(g, 34, 17, 1.2, m.red, dx + 22, -d.top - 22, 23.8, { cast: false });
    for (const x of [-42, 42]) for (const z of [-38, 24]) wheel(dx + x, z, 12);
    // Boarding steps on a little truck: the platform at their top.
    const s = GATE.steps;
    const sx = (s.left + s.right) / 2;
    const sw = s.right - s.left;
    this.put(g, sw, 6, 66, m.trim, sx, -s.top - 3, -6);
    this.put(g, sw + 26, 16, 52, m.accent, sx + 6, GROUND + 24, -8, { soft: 3, steps: 2 });
    this.put(g, 44, 30, 46, m.accent, sx - 30, GROUND + 46, -10, { soft: 5, steps: 2 });
    this.put(g, 30, 16, 47, m.dark, sx - 30, GROUND + 52, -9, { cast: false });
    for (const x of [-36, 40]) for (const z of [-34, 18]) wheel(sx + x, z, 14);
    const n = 9;
    const run = 118;
    for (let i = 0; i < n; i++) this.put(g, run / n + 3, 4, 52, m.trim, s.right + (i + 0.5) * (run / n), -s.top - ((i + 1) * (GATE.apron.top - s.top - 8)) / n, -8);
    const slope = Math.atan2(GATE.apron.top - s.top, run);
    for (const z of [-36, 20]) {
      this.put(g, Math.hypot(run, 112), 9, 4, m.accent, s.right + run / 2, -s.top - 62, z).rotation.z = -slope;
      if (z < 0) this.bar(g, [s.right, -s.top + 34, z], [s.right + run, -s.top - 78, z], 1.8, m.trim);
    }
    for (const x of [-20, 20]) this.bar(g, [sx + x, -130, -30], [sx + x, -230, -30], 3, m.trim);
    this.bar(g, [s.left, -s.top + 36, -37], [s.right, -s.top + 36, -37], 1.8, m.trim);
    for (const x of [s.left + 3, sx, s.right - 3]) this.bar(g, [x, -s.top, -37], [x, -s.top + 36, -37], 1.6, m.trim);
    // Cones, each with a bright band.
    const cone = new THREE.MeshStandardMaterial({ color: 0xff5a1c, roughness: 0.5 });
    for (const [x, z] of [[-10, 70], [150, 105], [350, 92], [505, 62], [690, -70]]) {
      g.add(mesh(THREE, new THREE.CylinderGeometry(1.6, 8, 28, 16), cone, x, GROUND + 15, z), mesh(THREE, new THREE.CylinderGeometry(4.2, 6, 7, 16), m.laminate, x, GROUND + 16, z, { cast: false }));
      this.put(g, 20, 3, 20, cone, x, GROUND + 1.5, z);
    }
    mergeStatic(THREE, g);
    this.group.add(g);
  }

  /** The courtesy buggy: a flat thing with a bench, a canopy and a lamp on a stalk. */
  buildBuggy() {
    const { THREE, m } = this;
    const g = (this.buggy = new THREE.Group());
    const body = new THREE.Group();
    const cream = new THREE.MeshStandardMaterial({ color: 0xf0ede4, roughness: 0.26 });
    const { w, h } = BUGGY;
    this.put(body, w, 15, 56, cream, 0, 18, 0, { soft: 5, steps: 2 });
    this.put(body, w + 1, 3.4, 57.4, m.accent, 0, 15, 0, { soft: 1.6 });
    this.put(body, 21, 25, 54, cream, w / 2 - 11, 31, 0, { soft: 7, steps: 3 }).rotation.z = 0.25;
    for (const x of [-34, 2]) {
      this.put(body, 27, 8, 50, m.carpet, x, 28, 0, { soft: 3, steps: 2 });
      this.put(body, 7, 25, 50, m.carpet, x - 13, 42, 0, { soft: 3, steps: 2 }).rotation.z = 0.15;
    }
    for (const x of [-w / 2 + 6, w / 2 - 14]) for (const z of [-25, 25]) this.bar(body, [x, 25, z], [x, h - 2, z], 1.6, m.trim);
    this.put(body, w - 4, 5, 58, cream, -3, h - 2.4, 0, { soft: 2.2, steps: 2 });
    this.put(body, 4, 6, 50, m.trim, w / 2 + 1, 13, 0, { soft: 2, steps: 2 });
    const wheel = mesh(THREE, new THREE.TorusGeometry(9, 1.6, 8, 20), m.dark, w / 2 - 28, 42, 10);
    wheel.rotation.set(0, PI / 2, 0.5);
    body.add(wheel);
    this.bar(body, [w / 2 - 28, 42, 10], [w / 2 - 18, 30, 10], 1.4, m.dark);
    for (const z of [-18, 18]) body.add(mesh(THREE, new THREE.SphereGeometry(4.6, 14, 10), m.lamp, w / 2 - 0.6, 29, z, { cast: false }));
    this.put(body, 2, 16, 2, m.trim, -w / 2 + 8, h + 7, 0);
    mergeStatic(THREE, body);
    this.lamp = new THREE.MeshStandardMaterial({ color: 0x40240a, emissive: 0xff9a1c, emissiveIntensity: 0 });
    body.add(mesh(THREE, new THREE.SphereGeometry(5.5, 14, 10), this.lamp, -w / 2 + 8, h + 17, 0, { cast: false }));
    this.wheels = [];
    for (const x of [-34, 36]) for (const z of [-24, 24]) {
      const t = mesh(THREE, this.tyre(11, 9), m.rubber, x, 11, z);
      t.rotation.x = PI / 2;
      const cap = mesh(THREE, new THREE.CylinderGeometry(5.4, 5.4, 8, 5), m.trim, 0, 0, 0, { cast: false });
      t.add(cap);
      body.add(t);
      this.wheels.push(t);
    }
    g.add(body);
    this.body = body;
    this.group.add(g);
  }

  // ---- Each frame -------------------------------------------------------------------------------

  /** Match the state, `alpha` through the last step. `gone`, `up`: where the airport is drawn. `gust`: 0..1, the blast in the lounge. */
  sync(st, frame, alpha, { gone, up }, gust = 0) {
    // (The buggy goes along with the airport: only its own driving is between two steps.)
    this.group.visible = gone < 1900;
    if (!this.group.visible) return;
    this.group.position.set(-gone, -up, 0);
    this.lamps.position.copy(this.group.position);
    const t = frame + alpha;
    const blowing = st.engine.mode === 'pull';
    this.sign.rotation.z = -gust * (0.42 + 0.16 * Math.sin(t * 0.19));
    this.plant.rotation.z = gust * (0.85 + 0.12 * Math.sin(t * 0.55));
    st.glass.forEach((panes, side) => panes.forEach((hp, j) => {
      const g = this.glass[side][j];
      g.visible = hp > 0;
      g.userData.cracked.visible = hp > 0 && hp < GATE.glass.hp;
      // It rattles in its frame while the engine blows at it.
      g.position.x = side && blowing ? Math.sin(t * 2.9 + j * 2) * (0.5 + 1.3 * (1 - hp / GATE.glass.hp)) : 0;
    }));
    st.bridge.forEach((hp, i) => {
      const g = this.bridge[i];
      g.visible = hp > 0;
      g.userData.cracked.visible = hp > 0 && hp < GATE.bridge.hp * 0.6;
    });
    this.board.visible = st.board > 0;
    if (st.roll.mode !== 'roll') this.belt.offset.x = -(((frame + alpha) * GATE.belt.speed) / 22) % 1;
    this.drawBuggy(st.buggy, frame + alpha, alpha, st.buggy.mode === 'fall' ? gone : st.roll.gone);
  }

  drawBuggy(b, t, alpha, gone) {
    // Parked it stands back from the fight; when it goes, it pulls out into the lane.
    const out = b.mode === 'parked' ? 0 : b.mode === 'warn' ? Math.min(1, (b.t / BUGGY.warn) * 1.4) : 1;
    const z = lerp(-84, 0, out * out * (3 - 2 * out));
    const back = b.mode === 'go' || b.mode === 'fall' ? 1 - alpha : 0;
    const shake = b.mode === 'warn' ? Math.sin(t * 2.6) * 1.2 * out : 0;
    const wreck = b.mode === 'wreck';
    this.buggy.position.set(b.x + gone - b.vx * back, -(b.y - b.vy * back) + shake, z);
    const tip = b.mode === 'fall' ? -Math.min(0.5, b.t * 0.028) : wreck ? 0.05 : 0;
    this.body.rotation.z = tip + (b.mode === 'go' ? Math.min(0.07, b.t * 0.004) * Math.sin((b.t + alpha) * 0.5) : 0);
    this.lamp.emissiveIntensity = b.mode === 'warn' || b.mode === 'go' ? (Math.sin(t * 0.42) > 0 ? 7 : 0.4) : wreck ? (Math.sin(t * 0.9) > 0.6 ? 2 : 0) : 0;
    if (b.mode === 'go') for (const w of this.wheels) w.rotation.y = -t * 0.8;
  }
}
