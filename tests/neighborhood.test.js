import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { workbench } from './fixtures/bench.js';
import { botany } from '../src/botany.js';
import { neighborhood } from '../src/neighborhood.js';
import { staticGeometry } from '../src/staticGeometry.js';

test('street furnishings clear the full plot and the paving runs continuously to the front door', t => {
  const tools = workbench(t), scene = new THREE.Scene(), batches = staticGeometry(scene);
  t.after(() => batches.dispose());
  const sections = [];
  const paving = [], trees = [];
  neighborhood(tools, botany(tools), (name, roots) => {
    sections.push(name);
    const root = roots[0];
    root.updateMatrixWorld(true);
    root.traverse(mesh => {
      if (!mesh.isMesh) return;
      const box = new THREE.Box3().setFromObject(mesh, true);
      if (box.max.y > 0.043 && box.min.x < 23.999 && box.max.x > 0.001 &&
        box.min.z < 23.999 && box.max.z > 0.001) assert.fail('street obstruction inside playable zone');
      if (mesh.material.name === 'leaves') paving.push(box);
      if (box.max.y > 3.4 && mesh.geometry.attributes.position.count > 1000) trees.push(box);
    });
    const layer = batches.replace(name, roots);
    assert.ok(layer.children.length > 0 && layer.children.length <= 12);
    for (const item of layer.children) {
      const sphere = item.geometry.boundingSphere;
      assert.ok(Number.isFinite(sphere.radius) && sphere.radius > 0);
    }
  });
  assert.deepEqual(sections, ['commons', 'street', 'west', 'east', 'alley']);
  assert.ok(trees.length >= 16, 'avenue planting is present');
  // Float32 local vertices at the street seam differ by 0.06 micrometres.
  const tolerance = 1e-6;
  for (let z = -1; z <= 6.5; z += 0.05) {
    assert.ok(paving.some(b => b.min.x <= 10.75 && b.max.x >= 12.25 &&
      b.min.z - tolerance <= z && b.max.z + tolerance >= z && Math.abs(b.max.y - 0.036) < 0.003));
  }
});
