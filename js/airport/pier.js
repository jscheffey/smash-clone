// The part of the Airport that comes to bits: the departure lounge (cut open toward the camera), its
// glass, the hanging departures board, the jet bridge, the baggage hall under it, the buggy, and the
// steps by the jet's nose. Follows game.site; all of it slides off to the left when the jet goes.
// Cosmetic only.
import { box, boxBatch, mergeStatic, mesh } from '../demolition/geo.js';
import { canvas, seeded } from '../demolition/textures.js';
import { BUGGY } from './buggy.js';
import { GATE } from './gate.js';

const PI = Math.PI;
const GROUND = -GATE.apron.top;
const BACK = -210; // how deep the lounge goes
const FRONT = 62; // and how far toward the camera its floor comes

const lerp = (a, b, t) => a + (b - a) * t;

function texture(THREE, c, repeat) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

/** The departures board. Everything on it is late. */
function departures(THREE) {
  const c = canvas(640, 300);
  const g = c.getContext('2d');
  g.fillStyle = '#10141c';
  g.fillRect(0, 0, 640, 300);
  g.fillStyle = '#ffb62e';
  g.fillRect(0, 0, 640, 46);
  const font = (size, weight = 600) => (g.font = `${weight} ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`);
  g.fillStyle = '#10141c';
  font(34, 700);
  g.textBaseline = 'middle';
  g.fillText('DEPARTURES', 18, 25);
  const rows = [['05:40', 'PORT TUMBLE', '7', 'BOARDING'], ['05:55', 'GREAT GUTTER', '3', 'DELAYED'], ['06:10', 'SOUTH ELBOW', '9', 'DELAYED'], ['06:25', 'LOWER BACK', '2', 'DELAYED'], ['06:30', 'NEW BRUISE', '7', 'CANCELLED']];
  rows.forEach(([time, to, gate, how], i) => {
    const y = 74 + i * 48;
    if (i % 2) {
      g.fillStyle = 'rgba(255, 255, 255, 0.05)';
      g.fillRect(0, y - 24, 640, 48);
    }
    font(32);
    g.fillStyle = '#ffd98a';
    g.fillText(time, 18, y);
    g.fillStyle = '#f2f4f8';
    g.fillText(to, 122, y);
    g.fillText(gate, 392, y);
    g.fillStyle = how === 'BOARDING' ? '#7ef0a0' : how === 'DELAYED' ? '#ffb62e' : '#ff6a55';
    g.fillText(how, 452, y);
  });
  return texture(THREE, c);
}

export function sign(THREE, text, w, h, back = '#ffb62e', ink = '#10141c') {
  const c = canvas(w * 2, h * 2);
  const g = c.getContext('2d');
  g.fillStyle = back;
  g.fillRect(0, 0, w * 2, h * 2);
  g.fillStyle = ink;
  g.font = `700 ${h * 1.5}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w, h * 1.08, w * 1.8);
  return new THREE.MeshStandardMaterial({ map: texture(THREE, c), emissiveMap: texture(THREE, c), emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.5 });
}

/** Speckled terrazzo, in big tiles. */
function terrazzo(THREE) {
  const c = canvas(512, 512);
  const g = c.getContext('2d');
  const R = seeded(3);
  g.fillStyle = '#a9adb6';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = ['#d9d8d2', '#7f8794', '#c79a78', '#5e6674'][Math.floor(R() * 4)];
    g.globalAlpha = 0.5;
    g.fillRect(R() * 512, R() * 512, 1 + R() * 4, 1 + R() * 3);
  }
  g.globalAlpha = 1;
  g.strokeStyle = 'rgba(40, 46, 60, 0.6)';
  g.lineWidth = 3;
  g.strokeRect(0, 0, 512, 512);
  return texture(THREE, c, [1, 1]);
}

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
    this.m = {
      wall: std(0x7d8aa4, { roughness: 0.85 }),
      dark: std(0x2e3648, { roughness: 0.6 }),
      trim: std(0xd4dae2, { roughness: 0.35, metalness: 0.5 }),
      floor: std(0xffffff, { map: terrazzo(THREE), roughness: 0.26, metalness: 0.05 }),
      carpet: std(0x24566a, { roughness: 1 }),
      seat: std(0x1d2430, { roughness: 0.55 }),
      accent: std(0xffb62e, { roughness: 0.5 }),
      lamp: std(0x302818, { emissive: 0xffdca6, emissiveIntensity: 2.1 }),
      cove: std(0x302818, { emissive: 0xffc888, emissiveIntensity: 1.2 }),
      glass: new THREE.MeshStandardMaterial({ color: 0xa8d4e4, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false }),
      edge: std(0x9fe8e0, { roughness: 0.15, emissive: 0x3f9a94, emissiveIntensity: 0.5 }),
      panel: std(0xc9ced6, { roughness: 0.45, metalness: 0.35 }),
      rubber: std(0x191a1f, { roughness: 0.95 }),
    };
    this.buildLounge();
    this.buildHall();
    this.buildGlass();
    this.buildBoard();
    this.buildBridge();
    this.buildApron();
    this.buildBuggy();
  }

  put(parent, w, h, d, material, x, y, z, opts) {
    const m = box(this.THREE, w, h, d, material, x, y, z, opts);
    parent.add(m);
    return m;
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
    const top = this.put(g, w, 8, depth, m.floor, mid, -4, z);
    const uv = top.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.3, uv.getY(i) * 1.3);
    this.put(g, w, GATE.thick - 8, depth - 6, m.wall, mid, -8 - (GATE.thick - 8) / 2, z - 3);
    this.put(g, w, 5, 3, m.accent, mid, -11, FRONT + 0.5, { cast: false });
    this.put(g, w - 90, 1.4, 74, m.carpet, mid, 0.4, -128, { cast: false });
    // The back wall, with the night's last flight posters and a lit cove along its top.
    this.put(g, w, 96, 8, m.wall, mid, 48, BACK);
    this.put(g, w, 6, 12, m.trim, mid, 96, BACK + 2);
    for (let x = left + 6; x <= right; x += 63) this.put(g, 6, 236, 9, m.trim, x + 0.01, 118, BACK + 2);
    this.put(g, w, 134, 2, m.glass, mid, 164, BACK, { cast: false, receive: false });
    // The roof: only the back half, so that nothing hangs between the fight and the camera.
    const roof = this.put(g, w + 60, 14, 150, m.trim, mid, 243, BACK + 62);
    roof.rotation.x = 0.06;
    this.put(g, w + 20, 6, 120, m.dark, mid, 231, BACK + 64, { cast: false });
    this.put(g, w - 20, 5, 7, m.cove, mid, 226, BACK + 112, { cast: false });
    for (const x of [-440, -350, -260]) {
      this.put(g, 58, 3, 14, m.lamp, x, 226, BACK + 52, { cast: false });
      const light = new THREE.PointLight(0xffcf98, 120, 420, 1);
      light.position.set(x, 190, BACK + 110);
      if (x !== -350) this.lamps.add(light);
    }
    for (const x of [left + 14, right - 14]) this.put(g, 10, 240, 10, m.trim, x, 118, BACK + 90);
    // Rows of seats, backs to the wall.
    for (const x of [-424, -318]) {
      this.put(g, 92, 4, 5, m.trim, x, 13, -138);
      for (const s of [-36, 36]) this.put(g, 4, 13, 26, m.trim, x + s, 6, -138);
      for (let i = -1; i <= 1; i++) {
        this.put(g, 27, 6, 26, m.seat, x + i * 30, 20, -136);
        const back = this.put(g, 27, 30, 5, m.seat, x + i * 30, 37, -151);
        back.rotation.x = -0.2;
      }
    }
    // The gate desk, its sign, and a plant that has seen better days.
    this.put(g, 64, 40, 26, m.dark, -236, 20, -146);
    this.put(g, 70, 4, 32, m.trim, -236, 42, -146);
    this.put(g, 22, 16, 3, m.lamp, -244, 53, -142, { cast: false }).rotation.x = -0.2;
    // (The sign hangs from the roof, and swings in the engine's blast.)
    const hung = (this.sign = new THREE.Group());
    hung.position.set(-268, 224, BACK + 20);
    this.put(hung, 78, 38, 5, m.dark, 0, -46, 0, { cast: false });
    for (const x of [-30, 30]) this.put(hung, 2.5, 28, 2.5, m.trim, x, -14, 0, { cast: false });
    hung.add(mesh(THREE, new THREE.PlaneGeometry(74, 34), sign(THREE, 'GATE 7', 74, 34), 0, -46, 3, { cast: false }));
    this.group.add(hung);
    const leaf = new THREE.MeshStandardMaterial({ color: 0x3f7a4c, roughness: 0.8, side: THREE.DoubleSide });
    g.add(mesh(THREE, new THREE.CylinderGeometry(13, 9, 24, 14), m.panel, -372, 12, -150));
    const plant = (this.plant = new THREE.Group());
    for (let i = 0; i < 9; i++) {
      const l = mesh(THREE, new THREE.ConeGeometry(5, 48, 4), leaf, 0, 18, 0);
      l.rotation.set(Math.cos(i * 2.4) * 0.6, 0, Math.sin(i * 2.4) * 0.6);
      l.translateY(14);
      plant.add(l);
    }
    mergeStatic(THREE, plant);
    plant.position.set(-372, 24, -150);
    this.group.add(plant);
    // Posts holding the pier up.
    for (const x of [left + 26, mid, right - 26]) this.put(g, 26, 206, 26, m.wall, x, -139, -126);
    mergeStatic(THREE, g);
    this.group.add(g);
  }

  /** Under the lounge: the baggage hall and its belt. */
  buildHall() {
    const { THREE, m } = this;
    const g = new THREE.Group();
    const c = GATE.belt;
    const { left, right } = GATE.pier;
    this.put(g, right - left, 204, 8, m.dark, (left + right) / 2, -138, BACK + 30, { cast: false });
    // Strip curtains over the hole it comes out of.
    this.put(g, 8, 130, 90, m.wall, left + 4, -170, -90);
    for (let i = 0; i < 6; i++) this.put(g, 3, 46, 9, m.rubber, c.left - 4, -c.top + 27, -28 + i * 11, { cast: false }).rotation.z = -0.1;
    const w = c.right - c.left;
    const mid = (c.left + c.right) / 2;
    this.put(g, w, 14, 66, m.panel, mid, -c.top - 11, -4);
    for (const z of [-38, 30]) this.put(g, w + 6, 8, 4, m.accent, mid, -c.top - 1, z);
    for (let x = c.left + 14; x < c.right; x += 74) this.put(g, 7, GATE.apron.top - c.top - 16, 58, m.dark, x, GROUND + (GATE.apron.top - c.top - 16) / 2, -4);
    for (const x of [-440, -330]) this.put(g, 52, 4, 8, m.lamp, x, -52, -96, { cast: false });
    const light = new THREE.PointLight(0xffd0a0, 90, 330, 1);
    light.position.set(-380, -90, -30);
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
    this.belt = texture(THREE, slats, [w / 22, 1]);
    const top = mesh(THREE, new THREE.PlaneGeometry(w, 60), new THREE.MeshStandardMaterial({ map: this.belt, roughness: 0.85 }), mid, -c.top + 0.4, -4, { cast: false });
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
      this.put(g, 5, c.pane - 5, depth, m.glass, x, y, z, { cast: false });
      // Its green edge toward the camera, the mullions, a rail with a dotted warning strip.
      this.put(g, 5, c.pane - 5, 2, m.edge, x, y, 40.5, { cast: false });
      for (const pz of [40 - depth / 3, 40 - (2 * depth) / 3]) this.put(g, 8, c.pane, 5, m.trim, x, y, pz);
      this.put(g, 9, 5, depth, m.trim, x, y + c.pane / 2 - 1, z);
      if (j === 0) for (let n = 0; n < 9; n++) this.put(g, 6, 5, 9, m.accent, x, 47, 30 - n * 27, { cast: false });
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
    this.put(g, w, c.thick, 60, m.dark, 0, -c.thick / 2, -8);
    this.put(g, w + 4, 4, 64, m.trim, 0, -2, -8);
    const screen = new THREE.MeshStandardMaterial({ color: 0x000000, emissiveMap: departures(THREE), emissive: 0xffffff, emissiveIntensity: 0.95, roughness: 0.3 });
    const face = mesh(THREE, new THREE.PlaneGeometry(w - 8, 66), screen, 0, -c.thick - 34, -34, { cast: false });
    this.put(g, w, 72, 8, m.dark, 0, -c.thick - 34, -39);
    g.add(face);
    // Hung off the roof, behind the fight.
    for (const s of [-w / 2 + 12, w / 2 - 12]) {
      this.put(g, 3, 74, 3, m.trim, s, 36, -34);
      this.put(g, 4, 5, 60, m.trim, s, 73, -62);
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
      this.put(g, w - 1, 7, 116, m.carpet, x, -3.5, -4);
      this.put(g, w - 1, GATE.thick - 7, 108, m.panel, x, -7 - (GATE.thick - 7) / 2, -4);
      this.put(g, w - 1, 4, 3, m.accent, x, -10, 55, { cast: false });
      // The far side: corrugated, with a strip of windows, and half a roof.
      this.put(g, w - 1, 44, 5, m.panel, x, 22, -62);
      this.put(g, w - 1, 38, 5, m.panel, x, 114, -62);
      this.put(g, w - 1, 52, 2, m.glass, x, 70, -62, { cast: false, receive: false });
      for (let k = 0; k < 5; k++) {
        this.put(g, 5, 44, 5, m.trim, x - w / 2 + 8 + k * 16, 22, -58, { cast: false });
        this.put(g, 5, 38, 5, m.trim, x - w / 2 + 8 + k * 16, 114, -58, { cast: false });
      }
      this.put(g, 6, 134, 8, m.trim, x + w / 2 - 4, 67, -60);
      this.put(g, w - 1, 7, 42, m.trim, x, 135, -44);
      this.put(g, w - 26, 3, 5, m.lamp, x, 130, -28, { cast: false });
      if (i === c.count - 1) {
        // The concertina hood up against the jet.
        for (let k = 0; k < 4; k++) this.put(g, 4, 146 - k * 3, 12, k % 2 ? m.dark : m.rubber, x + w / 2 + 2 + k * 5, 68, -58);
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
    for (const z of [-46, 30]) this.put(leg, 9, 190, 9, m.trim, x, -131, z);
    this.put(leg, 14, 12, 96, m.accent, x, -210, -8);
    for (const z of [-48, 34]) {
      const t = mesh(THREE, new THREE.CylinderGeometry(15, 15, 10, 20), m.rubber, x, GROUND + 15, z);
      t.rotation.x = PI / 2;
      leg.add(t);
    }
    this.bridge[1].add(leg);
  }

  /** Down on the ground: the dolly under the bridge, the steps by the nose. */
  buildApron() {
    const { THREE, m } = this;
    const g = new THREE.Group();
    const wheel = (x, z, r) => {
      const t = mesh(THREE, new THREE.CylinderGeometry(r, r, 8, 18), m.rubber, x, GROUND + r, z);
      t.rotation.x = PI / 2;
      g.add(t);
    };
    const d = GATE.dolly;
    const dx = (d.left + d.right) / 2;
    const dw = d.right - d.left;
    // A cargo box on a low trailer: its lid is what you stand on.
    this.put(g, dw + 12, 8, 70, m.accent, dx, GROUND + 17, -8);
    this.put(g, dw, GATE.apron.top - d.top - 22, 62, m.panel, dx, (GROUND + 21 - d.top) / 2, -8);
    this.put(g, dw + 2, 4, 66, m.trim, dx, -d.top - 2, -8);
    for (let i = -2; i <= 2; i++) this.put(g, 4, GATE.apron.top - d.top - 26, 3, m.trim, dx + i * 21, (GROUND + 21 - d.top) / 2, 24, { cast: false });
    for (const x of [-42, 42]) for (const z of [-38, 24]) wheel(dx + x, z, 12);
    // Boarding steps on a little truck: the platform at their top.
    const s = GATE.steps;
    const sx = (s.left + s.right) / 2;
    const sw = s.right - s.left;
    this.put(g, sw, 6, 66, m.trim, sx, -s.top - 3, -6);
    this.put(g, sw + 26, 16, 52, m.accent, sx + 6, GROUND + 24, -8);
    this.put(g, 44, 30, 46, m.accent, sx - 30, GROUND + 46, -10);
    this.put(g, 30, 18, 48, m.dark, sx - 30, GROUND + 52, -9, { cast: false });
    for (const x of [-36, 40]) for (const z of [-34, 18]) wheel(sx + x, z, 14);
    const n = 9;
    const run = 118;
    for (let i = 0; i < n; i++) this.put(g, run / n + 3, 4, 52, m.trim, s.right + (i + 0.5) * (run / n), -s.top - ((i + 1) * (GATE.apron.top - s.top - 8)) / n, -8);
    const slope = Math.atan2(GATE.apron.top - s.top, run);
    for (const z of [-36, 20]) {
      this.put(g, Math.hypot(run, 112), 9, 4, m.accent, s.right + run / 2, -s.top - 62, z).rotation.z = -slope;
      if (z < 0) this.put(g, Math.hypot(run, 112), 4, 4, m.trim, s.right + run / 2, -s.top - 28, z).rotation.z = -slope;
    }
    this.put(g, 6, 100, 6, m.trim, sx + 20, -180, -30);
    this.put(g, 6, 100, 6, m.trim, sx - 20, -180, -30);
    this.put(g, sw, 4, 4, m.trim, sx, -s.top + 36, -37);
    for (const x of [s.left + 3, sx, s.right - 3]) this.put(g, 4, 36, 4, m.trim, x, -s.top + 18, -37);
    // Cones.
    const cone = new THREE.MeshStandardMaterial({ color: 0xff6a2a, roughness: 0.6 });
    for (const [x, z] of [[-10, 70], [150, 105], [350, 92], [505, 62], [690, -70]]) {
      g.add(mesh(THREE, new THREE.ConeGeometry(8, 28, 14), cone, x, GROUND + 15, z));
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
    const cream = new THREE.MeshStandardMaterial({ color: 0xf0ede4, roughness: 0.4 });
    const { w, h } = BUGGY;
    this.put(body, w, 14, 56, cream, 0, 18, 0);
    this.put(body, w - 4, 5, 58, m.accent, 0, 13, 0);
    this.put(body, 18, 22, 54, cream, w / 2 - 10, 32, 0).rotation.z = 0.25;
    for (const x of [-34, 2]) {
      this.put(body, 26, 7, 50, m.carpet, x, 28, 0);
      this.put(body, 6, 24, 50, m.carpet, x - 13, 42, 0).rotation.z = 0.15;
    }
    for (const x of [-w / 2 + 6, w / 2 - 14]) for (const z of [-25, 25]) this.put(body, 3, h - 26, 3, m.trim, x, 25 + (h - 26) / 2, z);
    this.put(body, w - 4, 4, 58, cream, -3, h - 2, 0);
    const wheel = mesh(THREE, new THREE.TorusGeometry(9, 1.6, 8, 20), m.dark, w / 2 - 28, 42, 10);
    wheel.rotation.set(0, PI / 2, 0.5);
    body.add(wheel);
    for (const z of [-18, 18]) this.put(body, 3, 7, 9, m.lamp, w / 2 + 0.5, 27, z, { cast: false });
    this.put(body, 2, 16, 2, m.trim, -w / 2 + 8, h + 7, 0);
    mergeStatic(THREE, body);
    this.lamp = new THREE.MeshStandardMaterial({ color: 0x40240a, emissive: 0xff9a1c, emissiveIntensity: 0 });
    body.add(mesh(THREE, new THREE.SphereGeometry(5.5, 14, 10), this.lamp, -w / 2 + 8, h + 17, 0, { cast: false }));
    this.wheels = [];
    for (const x of [-34, 36]) for (const z of [-24, 24]) {
      const t = mesh(THREE, new THREE.CylinderGeometry(11, 11, 9, 9), m.rubber, x, 11, z);
      t.rotation.x = PI / 2;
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
