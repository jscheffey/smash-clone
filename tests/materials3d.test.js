// What the 3D fighters are made of: every region of every model has a stuff of its own, the files carry
// where light can't get at (tools/shade.js), and the shader patch fits the Three.js it is written for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readGlb } from '../js/model3d.js';
import { KINDS, MOST, dress, dressPlain, kindsOf, numbers } from '../js/materials3d.js';
import { MODELS_3D } from '../js/models3d.js';
import * as THREE from '../js/vendor/three.module.js';

const load = (spec) => {
  const b = readFileSync(new URL(`../assets/${spec.url.pathname.split('/').pop()}`, import.meta.url));
  return readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};

for (const spec of Object.values(MODELS_3D)) {
  const { json, accessor } = load(spec);
  const prim = json.meshes[0].primitives[0];
  const { regions } = json.extras;

  test(`${spec.name}: every region is made of something`, () => {
    assert.ok(regions.length <= MOST);
    kindsOf(regions, spec.stuff).forEach((kind, i) => assert.ok(KINDS[kind], `${regions[i]}: ${kind}`));
    for (const region of Object.keys(spec.stuff ?? {})) assert.ok(regions.includes(region), `no region ${region}`);
  });

  test(`${spec.name}: the file says where his creases and shadows are (node tools/shade.js after a rebuild)`, () => {
    const shade = accessor(prim.attributes._REGION).array;
    const count = shade.length / 4;
    const share = (byte, yes) => {
      let n = 0;
      for (let v = 0; v < count; v++) if (yes(shade[v * 4 + byte])) n++;
      return n / count;
    };
    // Most of him is out in the open; armpits, collars and the like aren't.
    assert.ok(share(1, (b) => b > 200) > 0.6 && share(1, (b) => b < 150) > 0.03, 'open');
    // Creases and edges both, and neither everywhere.
    assert.ok(share(2, (b) => b < 90) > 0.05 && share(2, (b) => b > 165) > 0.05 && share(2, (b) => b > 90 && b < 165) > 0.3, 'relief');
    assert.ok(share(3, (b) => b > 100) > 0.01 && share(3, (b) => b < 40) > 0.4, 'thin');
  });
}

test('hair is combed, and not all one way', () => {
  for (const key of ['slugger', 'professor', 'brawler']) {
    const { json, accessor } = load(MODELS_3D[key]);
    const prim = json.meshes[0].primitives[0];
    const region = accessor(prim.attributes._REGION).array;
    const colour = accessor(prim.attributes.COLOR_0).array;
    const kinds = kindsOf(json.extras.regions, MODELS_3D[key].stuff);
    const ways = new Set();
    for (let v = 0; v < region.length / 4; v++) if (kinds[region[v * 4]] === 'hair') ways.add(colour[v * 4 + 3] >> 5);
    assert.ok(ways.size >= 4, `${key}: ${ways.size} of 8 ways`);
  }
});

test('a kind is ten numbers the shader can take', () => {
  for (const kind of [...Object.keys(KINDS), null]) {
    const n = numbers(kind);
    assert.deepEqual(n.map((g) => g.length), [4, 4, 2]);
    assert.ok(n.flat().every(Number.isFinite), kind);
    assert.ok(n[1][0] >= 0, `${kind}: no such pattern`);
  }
});

test('the patch finds every place in the shader that it hangs on', () => {
  for (const material of [dress(THREE, new THREE.MeshStandardMaterial({ vertexColors: true }), ['skin', 'hair']), dressPlain(THREE, new THREE.MeshStandardMaterial(), 'wood')]) {
    const lib = THREE.ShaderLib.standard;
    const shader = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    material.onBeforeCompile(shader);
    for (const mark of ['vRestN = normal;']) assert.ok(shader.vertexShader.includes(mark), mark);
    for (const mark of ['float down =', 'roughnessFactor *=', 'metalnessFactor = max', 'int kind = int', '#define RE_Direct RE_Direct_Dressed', 'vec3 around =']) assert.ok(shader.fragmentShader.includes(mark), mark);
    // Whatever patches it next (marks.js, standout.js) must still find these.
    for (const chunk of ['color_fragment', 'roughnessmap_fragment', 'opaque_fragment']) assert.ok(shader.fragmentShader.includes(`#include <${chunk}>`), chunk);
    assert.ok(shader.vertexShader.includes('#include <begin_vertex>'));
  }
  // Fighters and props are two programs, not one each.
  assert.equal(dressPlain(THREE, new THREE.MeshStandardMaterial(), 'wood').customProgramCacheKey(), dressPlain(THREE, new THREE.MeshStandardMaterial(), 'gold').customProgramCacheKey());
});
