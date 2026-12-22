import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { staticGeometry } from '../src/staticGeometry.js';

test('a batch preserves painted corners, winding, lighting and raycast positions across transforms', () => {
  const scene = new THREE.Scene(), batches = staticGeometry(scene), model = new THREE.Group();
  model.rotation.y = -Math.PI / 4;
  model.position.set(9, 0.1, 3);
  const solid = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ color: '#996633' }));
  const cloth = new THREE.Mesh(new THREE.IcosahedronGeometry(), new THREE.MeshStandardMaterial({ color: '#4e8167' }));
  cloth.scale.set(-0.34, 0.16, 0.48);
  cloth.rotation.x = 0.43;
  cloth.position.x = 2;
  model.add(solid, cloth);
  const combined = batches.replace('tables', [model]);
  assert.equal(combined.children.length, 1);
  const { geometry } = combined.children[0];
  const { position, normal, color } = geometry.attributes;
  let start = 0;
  for (const item of [solid, cloth]) {
    const matrix = new THREE.Matrix3().getNormalMatrix(item.matrixWorld);
    for (let i = 0; i < item.geometry.attributes.position.count; i++) {
      const expected = new THREE.Vector3().fromBufferAttribute(item.geometry.attributes.position, i).applyMatrix4(item.matrixWorld);
      const n = new THREE.Vector3().fromBufferAttribute(item.geometry.attributes.normal, i).applyNormalMatrix(matrix);
      const tint = new THREE.Color().fromBufferAttribute(color, start);
      assert.equal(tint.getHex(), item.material.color.getHex());
      assert.ok(expected.distanceTo(new THREE.Vector3().fromBufferAttribute(position, start)) < 1e-5);
      assert.ok(n.distanceTo(new THREE.Vector3().fromBufferAttribute(normal, start++)) < 1e-5);
    }
    const ray = new THREE.Raycaster(item.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 2, 0)), new THREE.Vector3(0, -1, 0));
    const source = ray.intersectObject(item)[0], drawn = ray.intersectObject(combined)[0];
    assert.ok(source.point.distanceTo(drawn.point) < 1e-5);
  }
  assert.equal(position.count, start);
  batches.dispose();
});

test('static layers respect cutaways, stock exclusion, texture coordinates and ownership on rebuild', () => {
  const scene = new THREE.Scene(), batches = staticGeometry(scene), base = new THREE.Group();
  const texture = new THREE.Texture(), aoMap = new THREE.Texture();
  aoMap.channel = 1;
  const material = new THREE.MeshStandardMaterial({ map: texture, aoMap });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(), material);
  floor.geometry.setAttribute('uv1', floor.geometry.attributes.uv.clone().setXY(0, 0.33, 0.25));
  const contents = new THREE.Group(), hidden = floor.clone(), cut = new THREE.Group();
  cut.visible = false;
  cut.add(hidden);
  contents.add(floor.clone());
  base.add(floor, cut, contents);
  let sourceReleases = 0, batchReleases = 0;
  for (const resource of [floor.geometry, material, texture]) resource.addEventListener('dispose', () => sourceReleases++);
  const first = batches.replace('room', [base], node => node === contents);
  assert.equal(first.children.length, 1);
  const mesh = first.children[0];
  assert.equal(mesh.material.map, texture);
  assert.deepEqual(mesh.geometry.attributes.uv.array, floor.geometry.attributes.uv.array);
  assert.deepEqual(mesh.geometry.attributes.uv1.array, floor.geometry.attributes.uv1.array);
  mesh.geometry.addEventListener('dispose', () => batchReleases++);
  const replacement = batches.replace('room', []);
  assert.equal(replacement.children.length, 0);
  assert.equal(first.parent, null);
  assert.equal(batchReleases, 1);
  batches.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(sourceReleases, 0);
});
