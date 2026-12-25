import assert from 'node:assert/strict';
import test from 'node:test';
import { fuse } from '../js/fuse.js';
import * as THREE from '../js/vendor/three.module.js';

const red = new THREE.MeshBasicMaterial();
const blue = new THREE.MeshBasicMaterial();
const box = (material, x = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), material);
  m.position.x = x;
  return m;
};
const bounds = (o) => {
  const b = new THREE.Box3().setFromObject(o);
  return [b.min.toArray(), b.max.toArray()].flat().map((v) => Math.round(v * 1e4) / 1e4);
};
const triangles = (o) => {
  let n = 0;
  o.traverse((m) => m.isMesh && (n += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3));
  return n;
};

test('parts that share a material become one mesh, in the same place', () => {
  const root = new THREE.Group();
  root.position.set(5, 0, 0);
  const arm = new THREE.Group();
  arm.position.y = 10;
  arm.rotation.z = Math.PI / 2;
  arm.add(box(red, 4), box(blue, 8));
  root.add(box(red), box(red, 3), arm);
  root.updateWorldMatrix(true, true);
  const [before, count] = [bounds(root), triangles(root)];
  fuse(THREE, root);
  const left = [];
  root.traverse((o) => o.isMesh && left.push(o.material));
  assert.equal(left.length, 2);
  assert.deepEqual(new Set(left), new Set([red, blue]));
  root.updateWorldMatrix(true, true);
  assert.deepEqual(bounds(root), before);
  assert.equal(triangles(root), count);
});

test('what still has to move on its own is left alone', () => {
  const root = new THREE.Group();
  const wheel = box(red, 6);
  const many = new THREE.InstancedMesh(new THREE.BoxGeometry(), red, 4);
  const hidden = box(red, 9);
  hidden.visible = false;
  root.add(box(red), box(red, 3), wheel, many, hidden);
  fuse(THREE, root, [wheel]);
  assert.equal(root.children.length, 4);
  for (const o of [wheel, many, hidden]) assert.equal(o.parent, root);
});

test('a mirrored part still faces outward', () => {
  const root = new THREE.Group();
  const half = box(red, 5);
  half.scale.x = -1;
  root.add(box(red), half);
  fuse(THREE, root);
  const { index, attributes: { position, normal } } = root.children[0].geometry;
  const [a, b, c, n] = Array.from({ length: 4 }, () => new THREE.Vector3());
  for (let i = 0; i < index.count; i += 3) {
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(position, index.getX(i + k)));
    n.fromBufferAttribute(normal, index.getX(i));
    assert.ok(b.sub(a).cross(c.sub(a)).dot(n) > 0);
  }
});
