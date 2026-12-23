// Juice in the air, drawn as liquid (juicegauge.js; ?render=3d only). A stream is one skin along a
// path, swelling in pulses that travel outward, with a rounded head and a tail that thins as it
// breaks off; drops are stretched along the way they fly. Cosmetic.

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const RINGS = 48;
const SIDES = 10;

/**
 * The outline of a stream from `tail` to `head` (both 0–1 along its path): RINGS of { u, r, s }, `u`
 * along the path, `r` the radius there and `s` the distance from the nozzle. `r0` and `r1` are the
 * thickness at the nozzle and at full reach, `length` the path's length, `time` in steps.
 */
export function streamRings({ tail, head, r0, r1, length, time }) {
  const rings = [];
  for (let i = 0; i < RINGS; i++) {
    // Closer together at both ends, where the shape turns.
    const u = tail + (head - tail) * (0.5 - 0.5 * Math.cos((Math.PI * i) / (RINGS - 1)));
    const s = u * length;
    const base = r0 + (r1 - r0) * u;
    const pulse = 1 + 0.2 * Math.sin(s * 0.13 - time * 1.7) + 0.11 * Math.sin(s * 0.23 - time * 2.9 + 2);
    // The head is a round gob, with a neck drawn thin behind it.
    const ball = base * 1.2;
    const front = Math.max(0, (head - u) * length);
    let r;
    if (front < ball) {
      r = ball * Math.sqrt(1 - (1 - front / ball) ** 2);
    } else {
      const k = clamp((front - ball) / (base * 3), 0, 1); // 0 at the gob, 1 in the body
      r = (ball + (base * pulse - ball) * k) * (1 - 0.32 * Math.sin(Math.PI * k));
    }
    // It leaves him pinched; broken off, it draws out to a point.
    const back = (u - tail) * length;
    const end = tail > 0 ? clamp(back / (base * 4), 0, 1) : clamp(0.45 + back / (base * 3), 0, 1);
    rings.push({ u, s, r: r * end });
  }
  return rings;
}

export class LiquidStream {
  /** `colors`: { juice, shine } as hex. */
  constructor(THREE, material, colors) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RINGS * SIDES * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(RINGS * SIDES * 3), 3));
    const index = [];
    for (let i = 0; i < RINGS - 1; i++) {
      for (let k = 0; k < SIDES; k++) {
        const a = i * SIDES + k;
        const b = i * SIDES + ((k + 1) % SIDES);
        index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
      }
    }
    geo.setIndex(index);
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.juice = new THREE.Color(colors.juice);
    this.shine = new THREE.Color(colors.shine);
  }

  /** Lay the skin along `path(u)` → [x, y, z], shaped by `rings` (streamRings). */
  set(rings, path, time) {
    const pos = this.mesh.geometry.attributes.position;
    const col = this.mesh.geometry.attributes.color;
    rings.forEach((ring, i) => {
      const [x, y, z] = path(ring.u);
      const a = path(ring.u - 0.004);
      const b = path(ring.u + 0.004);
      // Two directions across the stream: one in the plane of the screen, one out of it.
      let [tx, ty, tz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
      [tx, ty, tz] = [tx / tl, ty / tl, tz / tl];
      const sl = Math.sqrt(tx * tx + ty * ty) || 1;
      const [sx, sy] = [ty / sl, -tx / sl];
      const [ux, uy, uz] = [-tz * sy, tz * sx, tx * sy - ty * sx];
      for (let k = 0; k < SIDES; k++) {
        const angle = (k / SIDES) * TAU;
        const c = Math.cos(angle) * ring.r;
        const s = Math.sin(angle) * ring.r;
        const v = i * SIDES + k;
        pos.setXYZ(v, x + sx * c + ux * s, y + sy * c + uy * s, z + uz * s);
        // Bright threads running along it, so it is seen to flow.
        const glint = Math.max(0, Math.sin(ring.s * 0.07 - time * 1.1 + angle * 2)) ** 4 * 0.85;
        const j = this.juice;
        const h = this.shine;
        col.setXYZ(v, j.r + (h.r - j.r) * glint, j.g + (h.g - j.g) * glint, j.b + (h.b - j.b) * glint);
      }
    });
    pos.needsUpdate = true;
    col.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
    this.mesh.visible = true;
  }
}
