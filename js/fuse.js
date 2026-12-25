// Drawing many small still parts as one (every 3D page): fewer draw calls for the same picture.

const SIZES = [['position', 3], ['normal', 3], ['uv', 2]];

/** The triangles of `m` drawn with each of its materials: [[material, first, count]]. */
function drawn(m) {
  const { geometry: g, material } = m;
  const all = g.index ? g.index.count : g.attributes.position.count;
  if (!Array.isArray(material)) return [[material, 0, all]];
  return g.groups.map(({ start, count, materialIndex }) => [material[materialIndex], start, Math.min(count, all - start)]);
}

/**
 * Draw every mesh under `root` that shares a material (and shadow settings) as one, to save draw
 * calls. The parts can no longer move against each other, only `root` as a whole; whatever is in
 * `keep`, or under it, stays as it is, and so do instanced and skinned meshes and hidden ones.
 */
export function fuse(THREE, root, keep = []) {
  root.updateWorldMatrix(true, true);
  const home = root.matrixWorld.clone().invert();
  const sets = new Map();
  const gone = new Set();
  const visit = (o) => {
    if (o !== root && (keep.includes(o) || !o.visible)) return;
    for (const child of [...o.children]) visit(child);
    if (!o.isMesh || o === root || o.isInstancedMesh || o.isSkinnedMesh) return;
    if (o.children.some((child) => !gone.has(child))) return;
    for (const [material, start, count] of drawn(o)) {
      const key = `${material.uuid} ${o.castShadow} ${o.receiveShadow} ${o.renderOrder}`;
      if (!sets.has(key)) sets.set(key, { material, first: o, parts: [] });
      sets.get(key).parts.push({ o, start, count });
    }
    gone.add(o);
  };
  visit(root);
  for (const { material, first, parts } of sets.values()) {
    if (parts.length === 1 && first.material === material) {
      if (first.parent !== root) root.attach(first);
      gone.delete(first); // nothing to share with
      continue;
    }
    const data = { position: [], normal: [], uv: [] };
    if (!parts.some(({ o }) => o.geometry.attributes.uv)) delete data.uv;
    const index = [];
    for (const { o, start, count } of parts) {
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld.clone().premultiply(home));
      const flipped = o.matrixWorld.determinant() < 0;
      // Only the corners this part uses, each once.
      const at = new Map();
      const corner = (k) => {
        const i = g.index ? g.index.getX(k) : k;
        if (!at.has(i)) {
          at.set(i, data.position.length / 3);
          for (const [name, size] of SIZES) {
            for (let n = 0; n < size && data[name]; n++) data[name].push(g.attributes[name]?.array[i * size + n] ?? 0);
          }
        }
        return at.get(i);
      };
      for (let k = start; k < start + count; k += 3) {
        const [a, b, c] = [corner(k), corner(k + 1), corner(k + 2)];
        index.push(...(flipped ? [a, c, b] : [a, b, c]));
      }
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    for (const [name, size] of SIZES) if (data[name]) geo.setAttribute(name, new THREE.Float32BufferAttribute(data[name], size));
    geo.setIndex(index);
    const one = new THREE.Mesh(geo, material);
    for (const k of ['castShadow', 'receiveShadow', 'renderOrder', 'frustumCulled']) one[k] = first[k];
    root.add(one);
  }
  for (const o of gone) {
    o.removeFromParent();
    o.geometry.dispose();
  }
  return root;
}
