// How the airport's things to throw look: suitcases, cabin bags and the vending machine. How they are
// held, spin and land is ../demolition/lumps.js's. Cosmetic only.
import { mesh } from '../demolition/geo.js';
import { Lumps } from '../demolition/lumps.js';
import { PROPS } from '../demolition/props.js';
import { canvas, seeded } from '../demolition/textures.js';

export const CASES = [0xc8452f, 0x2a7f86, 0xe0a32c, 0x5a4a8c, 0x2f5d3f, 0xc86a8a];

/** The front of the machine: rows of bright packets behind glass. */
function shelves(THREE) {
  const c = canvas(184, 336);
  const g = c.getContext('2d');
  const R = seeded(12);
  g.fillStyle = '#182030';
  g.fillRect(0, 0, 184, 336);
  g.fillStyle = '#fff4dc';
  g.fillRect(12, 40, 118, 226);
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i < 5; i++) {
      g.fillStyle = ['#e2452f', '#2a8f96', '#f0b02c', '#6a4aa0', '#3f8a4c', '#f07aa0'][Math.floor(R() * 6)];
      g.fillRect(17 + i * 22, 50 + row * 43, 17, 29);
      g.fillStyle = 'rgba(255, 255, 255, 0.7)';
      g.fillRect(19 + i * 22, 58 + row * 43, 13, 6);
    }
    g.fillStyle = '#5a6272';
    g.fillRect(12, 80 + row * 43, 118, 4);
  }
  g.fillStyle = '#ff7a4d';
  g.fillRect(0, 0, 184, 32);
  g.fillStyle = '#fff';
  g.font = '700 28px "Barlow Condensed", "Arial Narrow", sans-serif';
  g.textAlign = 'center';
  g.fillText('SNACKS', 92, 26);
  g.fillStyle = '#0c1018';
  g.fillRect(30, 282, 92, 34);
  g.fillStyle = '#7ef0a0';
  g.fillRect(142, 80, 28, 16);
  g.fillStyle = '#8a93a6';
  for (let i = 0; i < 9; i++) g.fillRect(142 + (i % 3) * 10, 106 + Math.floor(i / 3) * 12, 7, 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Luggage extends Lumps {
  constructor(THREE, mats, scene) {
    super(THREE, mats, scene, []);
    this.behind = -34; // (further back they would hang over the curve of the jet)
    const std = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    this.shell = CASES.map((c) => std(c, 0.42, 0.05));
    this.trim = std(0x23262e, 0.6);
    this.steel = std(0xcfd6de, 0.3, 0.8);
    const front = shelves(THREE);
    this.machine = std(0xd23f2c, 0.4, 0.2);
    this.front = new THREE.MeshStandardMaterial({ map: front, emissiveMap: front, emissive: 0xffffff, emissiveIntensity: 0.7, roughness: 0.2 });
  }

  buildOwn(q, group, add, R) {
    const { THREE } = this;
    const { w, h } = PROPS[q.kind];
    if (q.kind === 'vending') {
      add(w, h - 5, 40, this.machine, 0, 2, 0);
      add(w - 6, 5, 34, this.trim, 0, -h / 2 + 2.5, 0);
      group.add(mesh(THREE, new THREE.PlaneGeometry(w - 3, h - 8), this.front, 0, 2, 20.6, { cast: false }));
      return true;
    }
    const n = Number(q.key.replace(/\D/g, ''));
    const shell = this.shell[(n * 5 + (q.kind === 'carryon' ? 2 : 0)) % this.shell.length];
    const d = q.kind === 'suitcase' ? 20 : 22;
    const foot = q.kind === 'carryon' ? 4 : 0;
    // A rounded shell with ribs pressed into it, a zip round the middle, corners, and a handle.
    const r = 5;
    const shape = new THREE.Shape();
    const [hw, hh] = [w / 2 - 1, (h - foot) / 2 - 2];
    shape.moveTo(-hw + r, -hh);
    for (const [x, y] of [[hw, -hh], [hw, hh], [-hw, hh], [-hw, -hh]]) {
      const [nx, ny] = [x > 0 ? 1 : -1, y > 0 ? 1 : -1];
      const across = nx * ny < 0;
      shape.lineTo(x - (across ? nx * r : 0), y - (across ? 0 : ny * r));
      shape.quadraticCurveTo(x, y, x - (across ? 0 : nx * r), y - (across ? ny * r : 0));
    }
    const body = new THREE.ExtrudeGeometry(shape, { depth: d - 4, bevelSize: 1.6, bevelThickness: 2, bevelSegments: 2, curveSegments: 4 });
    body.translate(0, foot / 2, -(d - 4) / 2);
    group.add(mesh(THREE, body, shell));
    for (let i = -2; i <= 2; i++) {
      if (q.kind === 'suitcase') add(2.4, h - 12, d + 1.6, shell, i * 7.4, 0, 0);
      else add(w - 9, 2.2, d + 1.6, shell, 0, foot / 2 + i * 6.4, 0);
    }
    add(w + 1.4, h - foot - 4, 1.6, this.trim, 0, foot / 2, 0);
    if (q.kind === 'suitcase') {
      for (const x of [-7, 7]) add(2.4, 6, 3, this.trim, x, h / 2, 0);
      add(16, 2.6, 4, this.trim, 0, h / 2 + 3, 0);
    } else {
      for (const x of [-6, 6]) add(1.6, 16, 1.6, this.steel, x, h / 2 + 6, -5);
      add(15, 3, 4, this.trim, 0, h / 2 + 14, -5);
      for (const x of [-w / 2 + 5, w / 2 - 5]) for (const z of [-6, 6]) add(5, 5, 4, this.trim, x, -h / 2 + 2.5, z);
    }
    // A sticker or a tag from somewhere.
    if (R() < 0.7) add(9, 6, 0.6, this.steel, (R() - 0.5) * w * 0.4, (R() - 0.5) * h * 0.3, d / 2 + 1);
    return true;
  }
}
