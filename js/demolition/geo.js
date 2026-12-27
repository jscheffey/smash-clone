// Small geometry helpers for the Demolition Site's scene. World units; +y up (the sim's y, negated).
import { fuse } from '../fuse.js';

export { fuse };

/** A box whose textures repeat every `tile` wu on every face, rather than stretching to fit. */
export function tiledBox(THREE, w, h, d, tile = 160, offset = 0) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  // BoxGeometry's faces, four vertices each: +x, -x, +y, -y, +z, -z.
  const sizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let face = 0; face < 6; face++) {
    for (let v = 0; v < 4; v++) {
      const i = face * 4 + v;
      uv.setXY(i, (uv.getX(i) * sizes[face][0]) / tile + offset, (uv.getY(i) * sizes[face][1]) / tile + offset * 0.7);
    }
  }
  return geo;
}

/**
 * A lump broken off something, about one across: `n` points thrown round an egg and wrapped in flat
 * faces. The same `seed` always gives the same one.
 */
export function lump(THREE, n = 15, seed = 5) {
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const points = [];
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const a = i * 2.39996 + next() * 0.9;
    const r = 0.46 + next() * 0.2;
    const w = Math.sqrt(1 - y * y);
    points.push(new THREE.Vector3(Math.cos(a) * w * r * 1.1, y * r * 0.94, Math.sin(a) * w * r));
  }
  // Three of them are a face when all the others are on one side.
  const pos = [];
  const uv = [];
  const e = new THREE.Vector3();
  const f = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) {
        const [a, b, c] = [points[i], points[j], points[k]];
        const out = e.subVectors(b, a).cross(f.subVectors(c, a)).clone().normalize();
        const sides = points.map((p) => (p === a || p === b || p === c ? 0 : f.subVectors(p, a).dot(out)));
        const over = sides.some((d) => d > 1e-6);
        if (over && sides.some((d) => d < -1e-6)) continue;
        const [u, v] = Math.abs(out.y) > 0.6 ? ['x', 'z'] : Math.abs(out.x) > 0.6 ? ['z', 'y'] : ['x', 'y'];
        for (const p of over ? [a, c, b] : [a, b, c]) {
          pos.push(p.x, p.y, p.z);
          uv.push(p[u] * 0.2, p[v] * 0.2);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** A bit of sheet metal torn off something, about one across and up: bent, with ragged edges, and no thickness. */
export function torn(THREE, seed = 11) {
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const geometry = new THREE.PlaneGeometry(1, 1, 4, 5);
  const at = geometry.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i);
    const y = at.getY(i);
    const bite = Math.max(Math.abs(x), Math.abs(y)) > 0.49 ? 1 - 0.42 * next() * next() : 1;
    at.setXYZ(i, x * bite, y * bite, 0.5 - 4 * x * x + 0.5 * y * (next() - 0.2));
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** A mesh that casts and takes shadows, at (x, y, z). */
export function mesh(THREE, geometry, material, x = 0, y = 0, z = 0, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

export const box = (THREE, w, h, d, material, x, y, z, opts) => mesh(THREE, tiledBox(THREE, w, h, d, 160, (x * 0.013 + z * 0.007) % 1), material, x, y, z, opts);

/**
 * A box with its edges rounded off, `r` wide in `n` steps: they are what catches the light on a thing.
 * Its textures repeat every `tile` wu, as tiledBox's.
 */
export function softBox(THREE, w, h, d, r = 1.2, n = 1, tile = 160, offset = 0) {
  r = Math.min(r, w * 0.45, h * 0.45, d * 0.45);
  const seg = n * 2 + 1;
  const geo = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg);
  const { position, normal, uv } = geo.attributes;
  const size = [w, h, d];
  const faces = [[2, 1], [2, 1], [0, 2], [0, 2], [0, 1], [0, 1]]; // which way u and v run on each
  const each = position.count / 6;
  const p = [0, 0, 0];
  const out = [0, 0, 0];
  for (let i = 0; i < position.count; i++) {
    for (let k = 0; k < 3; k++) {
      p[k] = position.getComponent(i, k);
      out[k] = p[k] - Math.sign(p[k]) * (0.5 / seg);
    }
    // Which way the middle of the rounding faces here, and out along it.
    const long = Math.sqrt(out[0] * out[0] + out[1] * out[1] + out[2] * out[2]) || 1;
    for (let k = 0; k < 3; k++) {
      out[k] /= long;
      p[k] = (size[k] / 2 - r) * Math.sign(p[k]) + out[k] * r;
    }
    position.setXYZ(i, ...p);
    normal.setXYZ(i, ...out);
    const [a, b] = faces[Math.floor(i / each)];
    uv.setXY(i, (p[a] / size[a] + 0.5) * (size[a] / tile) + offset, (p[b] / size[b] + 0.5) * (size[b] / tile) + offset * 0.7);
  }
  return geo;
}

/** The same for a whole backdrop that never moves at all: its places are worked out once. */
export function mergeStatic(THREE, group) {
  fuse(THREE, group);
}

/**
 * Many boxes of one material drawn as one: add(x, y, z, w, h, d, rz, ry) as often as wanted, then
 * build(). For lattice, railings and the like, where UVs stretching doesn't show.
 */
export function boxBatch(THREE, material, { cast = false, receive = false } = {}) {
  const items = [];
  return {
    add(x, y, z, w, h, d, rz = 0, ry = 0) {
      items.push([x, y, z, w, h, d, rz, ry]);
      return this;
    },
    /** A bar from (x0, y0, z0) to (x1, y1, z1), `t` thick. */
    bar(x0, y0, z0, x1, y1, z1, t) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const dz = z1 - z0;
      items.push([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.hypot(dx, dy, dz), t, t, Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(-dz, dx)]);
      return this;
    },
    build() {
      const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, items.length);
      const o = new THREE.Object3D();
      o.rotation.order = 'YZX';
      items.forEach(([x, y, z, w, h, d, rz, ry], i) => {
        o.position.set(x, y, z);
        o.rotation.set(0, ry, rz);
        o.scale.set(w, h, d);
        o.updateMatrix();
        inst.setMatrixAt(i, o.matrix);
      });
      inst.castShadow = cast;
      inst.receiveShadow = receive;
      inst.frustumCulled = false;
      return inst;
    },
  };
}

/**
 * Draw everything solid under `object` after what stands nearer (whose order is 0, the fighters' 6), and before the
 * sky (10), so that what they cover costs nothing. `order`: 8 or so, the furthest off the highest.
 */
export function drawLate(object, order) {
  object.traverse((o) => {
    if (o.isMesh && !o.material.transparent) o.renderOrder = order;
  });
}
