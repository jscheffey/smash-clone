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

/** A mesh that casts and takes shadows, at (x, y, z). */
export function mesh(THREE, geometry, material, x = 0, y = 0, z = 0, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

export const box = (THREE, w, h, d, material, x, y, z, opts) => mesh(THREE, tiledBox(THREE, w, h, d, 160, (x * 0.013 + z * 0.007) % 1), material, x, y, z, opts);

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
