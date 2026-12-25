// Getting the graphics card ready before the fight. A browser only builds the program for a material,
// and only sends a shape or a texture over, when it is first drawn, and either can hold the picture up
// for a tenth of a second or more. So everything there is, shown or not, is drawn once on the loading
// screen, into a corner too small to cost anything. Cosmetic only.

/** Every texture and material to be found in `x` (a material, or lists and tables of them). */
function find(x, textures, materials) {
  if (!x || typeof x !== 'object') return;
  if (x.isTexture) return textures.add(x);
  if (x.isMaterial) {
    materials.add(x);
    for (const v of Object.values(x)) if (v?.isTexture) textures.add(v);
  } else if (Array.isArray(x) || Object.getPrototypeOf(x) === Object.prototype) for (const v of Object.values(x)) find(v, textures, materials);
}

/**
 * Draw all of `view`'s scene once, whether it shows or not, with what only turns up later:
 * `spares`, { objects, materials } not in the scene yet, and `bodies`, whose materials go
 * see-through at times. Resolves once the programs are built.
 */
export async function warm(THREE, view, { objects = [], materials = [], bodies = [] } = {}) {
  const { renderer, scene, camera, post } = view;
  const { main } = post.targets;
  const textures = new Set();
  const loose = new Set();
  find(materials, textures, loose);
  for (const t of textures) renderer.initTexture(t);

  const extra = new THREE.Group();
  extra.add(...objects);
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const add = (bit) => {
    bit.castShadow = bit.receiveShadow = true;
    extra.add(bit);
  };
  for (const m of loose) add(new THREE.Mesh(unit, m));
  // One of each sort of shadow, too. All shadows are drawn with one material, whose program three.js
  // only looks at again when the sort of mesh changes, hence one sort after the other.
  for (const side of [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide]) {
    const m = new THREE.MeshStandardMaterial({ side });
    add(new THREE.InstancedMesh(unit, m, 1));
    add(new THREE.Mesh(unit, m));
  }
  add(new THREE.InstancedMesh(unit, extra.children[0].material, 1));
  scene.add(extra);

  const back = [];
  const set = (o, key, value) => {
    if (o[key] === value) return;
    const was = o[key];
    back.push(() => (o[key] = was));
    o[key] = value;
  };
  // The number of lights is part of every program, so those stay as they are.
  const lights = new Set();
  scene.traverseVisible((o) => o.isLight && lights.add(o));
  scene.traverse((o) => {
    if (o.isLight) return set(o, 'visible', lights.has(o));
    set(o, 'visible', true);
    set(o, 'frustumCulled', false);
    if (o.isInstancedMesh && o.count === 0) set(o, 'count', 1);
    if (o.geometry?.isInstancedBufferGeometry && o.geometry.instanceCount === 0) set(o.geometry, 'instanceCount', 1);
  });
  const solid = new Set();
  for (const b of bodies) b.traverse((o) => [o.material ?? []].flat().forEach((m) => !m.transparent && solid.add(m)));
  const seeThrough = (on) => {
    for (const m of solid) {
      m.transparent = on;
      m.needsUpdate = true;
    }
  };

  const scissor = main.scissor.clone();
  main.scissor.set(0, 0, 8, 8);
  main.scissorTest = true;
  const all = async () => {
    renderer.setRenderTarget(main);
    // Several at a time, and off to one side, where the browser can.
    await renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(main);
    renderer.render(scene, camera);
  };
  try {
    seeThrough(true);
    await all();
    seeThrough(false);
    await all();
    post.warm();
  } finally {
    main.scissor.copy(scissor);
    main.scissorTest = false;
    for (const undo of back.reverse()) undo();
    scene.remove(extra);
    unit.dispose();
    renderer.setRenderTarget(null);
  }
}
