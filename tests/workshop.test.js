import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { workshop } from '../src/workshop.js';

function bench(t) {
  const material = new THREE.MeshStandardMaterial();
  t.after(() => material.dispose());
  const root = new THREE.Group();
  function addMesh(parent, geometry, material, x = 0, y = 0, z = 0) {
    t.after(() => geometry.dispose());
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  return { root, material, ...workshop(addMesh) };
}

test('the rounded tabletop has two closed lit sides, outward edges and continuous grain', t => {
  const { root, material, slab } = bench(t);
  const table = slab(root, 0.948, 0.049, 0.948, 0.079, 0.011, material, 0, 0.8175, 0, 6);
  const { position, normal, uv } = table.geometry.attributes;
  const indices = table.geometry.index;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const center = new THREE.Vector3(), face = new THREE.Vector3();
  for (let i = 0; i < indices.count; i += 3) {
    a.fromBufferAttribute(position, indices.getX(i));
    b.fromBufferAttribute(position, indices.getX(i + 1));
    c.fromBufferAttribute(position, indices.getX(i + 2));
    center.copy(a).add(b).add(c).divideScalar(3);
    face.crossVectors(b.sub(a), c.sub(a));
    assert.ok(face.dot(center) > 0, 'no inverted or collapsed triangle');
  }
  for (let i = 0; i < position.count; i++) {
    assert.ok(Math.abs(a.fromBufferAttribute(normal, i).length() - 1) < 1e-6);
    assert.ok(Math.abs(uv.getX(i) - (position.getX(i) / 0.948 + 0.5)) < 1e-6);
    assert.ok(Math.abs(uv.getY(i) - (0.5 - position.getZ(i) / 0.948)) < 1e-6);
  }
  assert.ok(Math.abs(new THREE.Box3().setFromObject(table).max.y - 0.842) < 1e-6);
});

test('splayed and tapered joinery connects the specified supports', t => {
  const { root, material, post } = bench(t);
  const base = [0.217, 0.016, -0.246], seat = [0.189, 0.41, -0.188];
  const member = post(root, base, seat, 0.014, material, 0.023);
  const { height } = member.geometry.parameters;
  for (const [point, side] of [[base, -1], [seat, 1]]) {
    const center = member.localToWorld(new THREE.Vector3(0, height * side / 2, 0));
    assert.ok(center.distanceTo(new THREE.Vector3(...point)) < 1e-6);
  }
});
