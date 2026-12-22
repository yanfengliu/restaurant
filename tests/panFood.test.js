import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCuisine } from '../src/cuisine.js';
import { SKILLET } from '../src/skillet.js';
import { workbench } from './fixtures/bench.js';

const meals = { pasta: 'bowl', risotto: 'bowl', steak: 'plate', 'chef-special': 'plate' };

test('every simmer rests inside the open pan, cooks in place and can rewind', t => {
  const { panFood } = createCuisine(workbench(t));
  const p = new THREE.Vector3(), face = new THREE.Triangle();
  for (const [id, type] of Object.entries(meals)) {
    const parent = new THREE.Group();
    parent.position.y = SKILLET.floorY;
    const { mesh, garnish, update } = panFood(parent, id);
    const { position, color } = mesh.geometry.attributes;
    const raw = color.array.slice(), initial = position.array.slice();
    let middle;
    for (const cook of [0, 0.43, 0.81, 1]) {
      let pose;
      for (const stir of [-1, 1]) {
        update(cook, 0, stir);
        parent.updateMatrixWorld();
        assert.ok(mesh.visible && !garnish.visible);
        if (pose) assert.equal(pose.equals(mesh.matrix), type === 'plate');
        pose = mesh.matrix.clone();
        let draws = 0, triangles = 0, floor = 0;
        parent.traverseVisible(obj => {
          if (!obj.isMesh) return;
          const { index, attributes: { position, normal } } = obj.geometry;
          draws++;
          triangles += index.count / 3;
          for (let i = 0; i < position.count; i++) {
            p.fromBufferAttribute(position, i).applyMatrix4(obj.matrixWorld);
            assert.ok(p.y >= SKILLET.floorY - 1e-7 && p.y <= SKILLET.lipY, id);
            assert.ok(Math.hypot(p.x, p.z) < SKILLET.floorRadius, id);
            if (obj === mesh && p.y <= SKILLET.floorY + 1e-6) floor++;
            assert.ok(Math.abs(p.fromBufferAttribute(normal, i).length() - 1) < 1e-5);
          }
          for (let i = 0; i < index.count; i += 3) {
            face.setFromAttributeAndIndices(position, index.getX(i), index.getX(i + 1), index.getX(i + 2));
            assert.ok(face.getArea() > 1e-10);
          }
        });
        assert.ok(floor >= 12 && draws <= 2 && triangles < (type === 'bowl' ? 7000 : 2000));
      }
      if (cook === 0.43) middle = color.array.slice();
    }
    assert.notDeepEqual(middle, raw);
    assert.notDeepEqual(middle, color.array);
    update(1, 1);
    update(0);
    assert.deepEqual(position.array, initial);
    assert.deepEqual(color.array, raw);
  }
});

test('both faces of the sauce bend over the lip without long spanning triangles', t => {
  const { panFood } = createCuisine(workbench(t));
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (const id of ['pasta', 'risotto']) {
    const { mesh, update } = panFood(new THREE.Group(), id);
    const { index, attributes: { position } } = mesh.geometry;
    for (const plate of [0, 1]) {
      update(1, plate);
      for (let i = 0; i < index.count; i++) {
        a.fromBufferAttribute(position, index.getX(i));
        b.fromBufferAttribute(position, index.getX(i % 3 === 2 ? i - 2 : i + 1));
        assert.ok(a.distanceToSquared(b) < 0.03 ** 2, id + ' edge crosses more than 30 mm');
      }
    }
  }
});

// Ignore draw order while retaining each triangle's winding and finish.
function faces(mesh, start = 0) {
  const { index, attributes: { position, color, normal } } = mesh.geometry;
  const vertices = Array.from({ length: position.count }, (_, i) =>
    [position, color, normal].map(a => a.array.subarray(i * 3, i * 3 + 3).join(',')).join('/'));
  const result = [];
  for (let i = start; i < index.count; i += 3) {
    result.push([vertices[index.getX(i)], vertices[index.getX(i + 1)], vertices[index.getX(i + 2)]].join('|'));
  }
  return result;
}

test('each landing meets the blade and restores every plated surface', t => {
  const { panFood, wareModel } = createCuisine(workbench(t));
  for (const [recipeId, type] of Object.entries(meals)) {
    const parent = new THREE.Group();
    const { mesh, garnish, update } = panFood(parent, recipeId);
    for (const plate of [0, 0.25, 0.5, 0.75, 1]) {
      update(1, plate, -1);
      const bottom = new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position).min.y;
      const support = type === 'bowl' ? 0.0162 : 0.0117;
      assert.ok(Math.abs(bottom * mesh.scale.y - support * plate) < 1e-6);
    }
    assert.ok(mesh.visible && garnish.visible);
    const ready = wareModel(type, { recipeId }).children[0];
    const ceramic = wareModel(type).children[0].geometry.index.count;
    const expected = faces(ready, ceramic).sort(), actual = [];
    parent.traverseVisible(obj => {
      if (!obj.isMesh) return;
      assert.equal(obj.material, ready.material);
      obj.updateMatrix();
      assert.ok(obj.matrix.equals(new THREE.Matrix4().makeScale(0.9, 0.9, 0.9)));
      actual.push(...faces(obj));
    });
    actual.sort();
    assert.equal(actual.length, expected.length);
    assert.ok(expected.every((face, i) => face === actual[i]), recipeId);
  }
});
