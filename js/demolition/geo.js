// Small geometry helpers for the Demolition Site's scene. World units; +y up (the sim's y, negated).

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

/**
 * Draw every still mesh under `group` that shares a material (and shadow settings) as one, to save
 * draw calls. Only for scenery that never moves; instanced meshes are left alone.
 */
export function mergeStatic(THREE, group) {
  group.updateMatrixWorld(true);
  const sets = new Map();
  group.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || Array.isArray(m.material)) return;
    const key = `${m.material.uuid} ${m.castShadow} ${m.receiveShadow} ${m.renderOrder}`;
    if (!sets.has(key)) sets.set(key, []);
    sets.get(key).push(m);
  });
  for (const list of sets.values()) {
    if (list.length < 2) continue;
    const parts = list.map((m) => m.geometry.clone().applyMatrix4(m.matrixWorld));
    const merged = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const size = parts[0].attributes[name].itemSize;
      const data = new Float32Array(parts.reduce((n, g) => n + g.attributes[name].array.length, 0));
      let at = 0;
      for (const g of parts) {
        data.set(g.attributes[name].array, at);
        at += g.attributes[name].array.length;
      }
      merged.setAttribute(name, new THREE.BufferAttribute(data, size));
    }
    const index = [];
    let base = 0;
    for (const g of parts) {
      const n = g.attributes.position.count;
      if (g.index) for (let i = 0; i < g.index.count; i++) index.push(base + g.index.getX(i));
      else for (let i = 0; i < n; i++) index.push(base + i);
      base += n;
      g.dispose();
    }
    merged.setIndex(index);
    const first = list[0];
    const one = mesh(THREE, merged, first.material, 0, 0, 0, { cast: first.castShadow, receive: first.receiveShadow });
    one.renderOrder = first.renderOrder;
    for (const m of list) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    group.add(one);
  }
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
