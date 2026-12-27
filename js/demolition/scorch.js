// Soot burnt into the floor where fuel went up on it: a few flat marks, the oldest making way for a new one.
// Cosmetic only.
import { canvas, seeded, texture } from './textures.js';

const DEEP = 176; // wu, front to back
const HIGH = 0.7; // above the floor

/** Soot thrown outward from the middle: thick there, streaked and spotted further out. White: how much of it there is. */
function sootMap(THREE) {
  const c = canvas(256, 256);
  const ctx = c.getContext('2d');
  const R = seeded(71);
  const blot = (x, y, r, a) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  blot(128, 128, 100, 0.9);
  for (let i = 0; i < 46; i++) {
    const a = R() * Math.PI * 2;
    const long = 58 + 58 * R();
    ctx.setTransform(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 128, 128);
    const g = ctx.createLinearGradient(16, 0, long, 0);
    g.addColorStop(0, `rgba(255,255,255,${0.12 + 0.3 * R()})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(10, -3);
    ctx.lineTo(long, -2 - 9 * R());
    ctx.lineTo(long, 2 + 9 * R());
    ctx.lineTo(10, 3);
    ctx.fill();
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (let i = 0; i < 150; i++) {
    const a = R() * Math.PI * 2;
    const r = 30 + 84 * Math.sqrt(R());
    blot(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 2 + 12 * R() * R(), 0.1 + 0.4 * R() * (1 - r / 128));
  }
  return texture(THREE, c);
}

export class Scorches {
  constructor(THREE, scene, n = 5) {
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const map = sootMap(THREE);
    this.next = 0;
    this.list = Array.from({ length: n }, () => {
      // (Its alpha stays out of the picture's, which marks the wet floor.)
      const material = new THREE.MeshBasicMaterial({
        map, color: 0x0c0a09, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
        blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      });
      const mesh = new THREE.Mesh(geo, material);
      mesh.visible = false;
      mesh.renderOrder = 1;
      scene.add(mesh);
      return { mesh, full: 0 };
    });
  }

  reset() {
    for (const s of this.list) s.mesh.visible = false;
  }

  /** Burn one in at (x, y), on a floor that runs from `left` to `right`. */
  burn(x, y, left, right) {
    const half = Math.min(150, x - left, right - x);
    if (half < 30) return;
    const s = this.list[this.next];
    this.next = (this.next + 1) % this.list.length;
    s.mesh.position.set(x, y + HIGH, -22);
    s.mesh.scale.set(half * 2 * (Math.random() < 0.5 ? -1 : 1), 1, DEEP);
    s.mesh.visible = true;
    s.mesh.material.opacity = 0;
    s.full = 0.86;
  }

  /** The floor between x0 and x1 has gone. */
  clear(x0, x1) {
    for (const { mesh } of this.list) if (Math.abs(mesh.position.x - (x0 + x1) / 2) < (x1 - x0 + Math.abs(mesh.scale.x)) / 2) mesh.visible = false;
  }

  step() {
    for (const { mesh, full } of this.list) if (mesh.visible) mesh.material.opacity += (full - mesh.material.opacity) * 0.12;
  }
}
