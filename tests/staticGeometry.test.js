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


test('a moving chair updates its instances and hit surface without rebaking upholstery', () => {
  const scene = new THREE.Scene(), batches = staticGeometry(scene);
  const material = new THREE.MeshStandardMaterial({ color: '#f0eeef' });
  const geometry = new THREE.BoxGeometry(0.48, 0.06, 0.41);
  const parents = [new THREE.Group(), new THREE.Group()];
  const sources = parents.map((parent, index) => {
    parent.rotation.y = -Math.PI / 2 + Math.PI * index;
    parent.position.set(10.5 + 2 * index, 0.1, 10.5);
    const cushion = new THREE.Mesh(geometry, material);
    cushion.position.set(0, 0.444, 0.128);
    parent.add(cushion);
    return cushion;
  });
  const reposition = batches.repeat('seats', new Map([['cloth', sources]]));
  const instance = scene.getObjectByName('seats').children[0];
  assert.equal(instance.count, 2);
  let released = 0;
  instance.addEventListener('dispose', () => released++);
  for (const pull of [0, 0.197, 0.095, 0]) {
    sources[0].position.z = 0.128 - pull;
    parents[1].rotation.y += 0.27;
    reposition();
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < sources.length; i++) {
      instance.getMatrixAt(i, matrix);
      const actual = sources[i].getWorldPosition(new THREE.Vector3());
      assert.ok(actual.distanceTo(new THREE.Vector3().setFromMatrixPosition(matrix)) < 1e-5);
      const ray = new THREE.Raycaster(actual.clone().add(new THREE.Vector3(0, 2, 0)), new THREE.Vector3(0, -1, 0));
      const expected = ray.intersectObject(sources[i])[0], hit = ray.intersectObject(instance)[0];
      assert.ok(hit.point.distanceTo(expected.point) < 1e-5);
    }
  }
  assert.equal(released, 0);
  batches.dispose();
  assert.equal(released, 1);
  geometry.dispose();
  material.dispose();
});

test('repeated and fixed furniture keep distinct program variants for color and depth', () => {
  const scene = new THREE.Scene(), batches = staticGeometry(scene);
  const source = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ color: '#c32f54' }));
  source.castShadow = true;
  const fixed = batches.replace('bench', [source]).children[0];
  batches.repeat('stools', [[source, source.clone()]]);
  batches.repeat('chairs', [[source]]);
  const stools = scene.getObjectByName('stools').children[0], chair = scene.getObjectByName('chairs').children[0];
  assert.ok(stools.material !== fixed.material);
  assert.equal(stools.material, chair.material);
  assert.deepEqual(stools.geometry.attributes.color.array, fixed.geometry.attributes.color.array);
  assert.ok(stools.customDepthMaterial?.isMeshDepthMaterial);
  assert.equal(stools.customDepthMaterial, chair.customDepthMaterial);
  assert.notEqual(stools.customDepthMaterial, fixed.customDepthMaterial);
  let disposals = 0;
  for (const material of [fixed.material, stools.material, stools.customDepthMaterial]) {
    material.addEventListener('dispose', () => disposals++);
  }
  batches.clear('chairs');
  assert.equal(disposals, 0);
  batches.dispose();
  assert.equal(disposals, 3);
  source.geometry.dispose();
  source.material.dispose();
});

test('repeated glazing shares its source map and keeps transparency in the separate finish', () => {
  const scene = new THREE.Scene(), batches = staticGeometry(scene);
  const map = new THREE.Texture(), material = new THREE.MeshStandardMaterial({ map, transparent: true, opacity: 0.3 });
  const glass = new THREE.Mesh(new THREE.BoxGeometry(), material);
  batches.repeat('doors', [[glass]]);
  const panel = scene.getObjectByName('doors').children[0];
  assert.ok(panel.material !== material);
  assert.equal(panel.material.map, map);
  assert.equal(panel.material.opacity, 0.3);
  assert.equal(panel.material.transparent, true);
  assert.deepEqual(panel.geometry.attributes.uv.array, glass.geometry.attributes.uv.array);
  let released = 0;
  map.addEventListener('dispose', () => released++);
  material.addEventListener('dispose', () => released++);
  batches.dispose();
  assert.equal(released, 0);
  glass.geometry.dispose();
  map.dispose();
  material.dispose();
});
