import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { avenue } from '../src/avenue.js';
import { workbench } from './fixtures/bench.js';

function street(t) {
  const scene = new THREE.Scene();
  const blocks = avenue(scene, workbench(t));
  scene.updateMatrixWorld();
  return { blocks, sections: scene.children };
}

test('the boulevard has a single finish and valid geometry outside the playable lot', t => {
  const { sections } = street(t);
  assert.ok(sections.length <= 12);
  assert.equal(new Set(sections.map(o => o.material)).size, 1);
  let triangles = 0;
  const lot = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(24, 30, 24));
  for (const m of sections) {
    assert.ok(!m.castShadow && !m.receiveShadow);
    const box = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
    assert.ok(!lot.intersectsBox(box), 'encroachment by ' + m.name);
    const { index, attributes: a } = m.geometry;
    triangles += index.count / 3;
    assert.ok(index.array.every(i => i < a.position.count));
    assert.ok(a.uv.array.every(n => n > 0 && n < 1));
    for (const item of Object.values(a)) {
      assert.equal(item.count, a.position.count);
      assert.ok(item.array.every(Number.isFinite));
    }
    const normal = new THREE.Vector3();
    for (let i = 0; i < a.normal.count; i++) {
      const length = normal.fromBufferAttribute(a.normal, i).length();
      assert.ok(Math.abs(length - 1) < 0.00001);
    }
  }
  assert.ok(triangles > 12000 && triangles < 41000);
});

test('no shop or roof can hide a selectable tile while orbiting the room', t => {
  const { blocks, sections } = street(t);
  const bounds = sections.map(m => ({ m, box: m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld) }));
  const camera = new THREE.OrthographicCamera();
  const center = new THREE.Vector3(12, 1, 12);
  const ray = new THREE.Ray();
  for (const pitch of [0.22, 0.528, 1.08, 1.54]) for (let i = 0; i < 64; i++) {
    camera.position.setFromSphericalCoords(42, Math.PI / 2 - pitch, i * Math.PI / 32).add(center);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    blocks.update(camera);
    camera.getWorldDirection(ray.direction).negate();
    for (const { m, box } of bounds) {
      if (!m.visible) continue;
      for (const x of [0, 4, 8, 12, 16, 20, 24]) for (const z of [0, 4, 8, 12, 16, 20, 24]) {
        ray.origin.set(x, 0.04, z);
        if (ray.intersectsBox(box)) assert.fail(m.name + ' blocks a tile at ' + [x, z, pitch, i]);
      }
    }
  }
});

test('vehicle lanes fit through the passage and the dining room sees a continuous block', t => {
  const { blocks, sections } = street(t);
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(12, 1.61, 4);
  blocks.update(camera);
  const ray = new THREE.Raycaster();
  const visible = sections.filter(o => o.visible);
  for (let x = -36; x < 56; x += 0.37) {
    ray.set(new THREE.Vector3(x, 1.8, -7), new THREE.Vector3(0, 0, -1));
    assert.ok(ray.intersectObjects(visible, false)[0]?.distance <= 5.08, 'gap at ' + x);
  }
  for (const sign of [-1, 1]) for (const y of [0.32, 2.55, 3.9]) for (let z = -8.76; z <= -3.24; z += 0.36) {
    ray.set(new THREE.Vector3(12, y, z), new THREE.Vector3(sign, 0, 0));
    const hit = ray.intersectObjects(visible, false)[0];
    assert.ok(hit && hit.distance > 68 && hit.distance < 71);
  }
});
