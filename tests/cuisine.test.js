import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { INGREDIENTS, RECIPES, TABLEWARE } from '../src/catalog.js';
import { createCuisine } from '../src/cuisine.js';
import { placeSandwich } from '../src/serviceMotion.js';
import { createCharacter, updateCharacter } from '../src/characters.js';
import { staticGeometry } from '../src/staticGeometry.js';

function kitchen(t) {
  const materials = new Set(), geometries = new Set();
  t.after(() => {
    for (const geometry of geometries) geometry.dispose();
    for (const finish of materials) finish.dispose();
  });
  return createCuisine({
    material(color, options) {
      const result = new THREE.MeshStandardMaterial({ color, ...options });
      materials.add(result);
      return result;
    },
    addMesh(group, geometry, finish) {
      assert.ok(materials.has(finish), 'material owned by the renderer');
      assert.ok(!geometries.has(geometry), 'geometry can be disposed with its own prop');
      geometries.add(geometry);
      const mesh = new THREE.Mesh(geometry, finish);
      group.add(mesh);
      return mesh;
    },
  });
}

function measure(group) {
  const bounds = new THREE.Box3().setFromObject(group);
  const size = bounds.getSize(new THREE.Vector3());
  assert.ok(Math.abs(bounds.min.y) < 1e-6, 'bottom sits at its support height');
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let triangles = 0;
  for (const mesh of group.children) {
    const { index, attributes: { color, normal, position } } = mesh.geometry;
    assert.ok(mesh.material.vertexColors && index);
    assert.equal(color.count, position.count);
    assert.equal(normal.count, position.count);
    for (let i = 0; i < position.count; i++) {
      assert.ok(Number.isFinite(a.fromBufferAttribute(color, i).length()));
      assert.ok(Math.abs(a.fromBufferAttribute(normal, i).length() - 1) < 1e-5);
    }
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(position, index.getX(i));
      b.fromBufferAttribute(position, index.getX(i + 1)).sub(a);
      c.fromBufferAttribute(position, index.getX(i + 2)).sub(a);
      assert.ok(b.cross(c).lengthSq() > 1e-18, 'finite nondegenerate triangle after Float32 conversion');
    }
    triangles += index.count / 3;
  }
  assert.ok(triangles > 0);
  return { size, triangles };
}

test('every stock item fits side by side on the shelf in a single draw', t => {
  const { ingredientModel } = kitchen(t);
  const counts = [];
  for (const id of Object.keys(INGREDIENTS)) {
    const crate = ingredientModel(id);
    const { size, triangles } = measure(crate);
    assert.equal(crate.children.length, 1);
    assert.ok(size.x * 0.9 <= 0.22 && size.x * 0.72 <= 0.17);
    assert.ok(size.z <= 0.31 && size.y <= 0.24 && size.y > 0.12, id);
    counts.push(triangles);
  }
  counts.sort((a, b) => a - b);
  assert.ok(counts[Math.floor(counts.length / 2)] < 450);
});

test('all service ware has visible residue when dirty and maintains its clean footprint', t => {
  const { wareModel } = kitchen(t);
  for (const type of Object.keys(TABLEWARE)) {
    const clean = wareModel(type), dirty = wareModel(type, { dirty: true });
    const a = measure(clean), b = measure(dirty);
    assert.ok(b.triangles > a.triangles && b.triangles < 1000);
    assert.equal(a.size.x, b.size.x);
    assert.equal(a.size.z, b.size.z);
    const glass = type === 'glass' || type === 'stemglass';
    assert.equal(clean.children.length, glass ? 2 : 1);
    assert.equal(clean.children.some(m => m.material.transparent && !m.material.depthWrite), glass);
    if (type === 'plate') assert.ok(a.size.y >= 0.024 && a.size.y <= 0.032);
    if (type === 'bowl') assert.ok(Math.abs(a.size.y - 0.095) < 1e-6);
  }
});

test('menu portions decrease in discrete steps without changing the plate or bowl footprint', t => {
  const { wareModel } = kitchen(t);
  for (const { id, tableware } of RECIPES) {
    const { size, triangles } = measure(wareModel(tableware));
    assert.ok(size.x >= 0.34 && size.x <= 0.36 && size.x === size.z);
    let previous = triangles;
    for (const remaining of [0, 1 / 3, 2 / 3, 1]) {
      const dish = wareModel(tableware, { recipeId: id, remaining });
      const current = measure(dish);
      assert.equal(current.size.x, size.x);
      assert.equal(current.size.z, size.z);
      const budget = id === 'pasta' || id === 'risotto' ? 7000 : id === 'burger' ? 4000 : 2000;
      assert.ok(current.triangles > previous && current.triangles < budget, id);
      assert.equal(dish.children.length, id === 'burger' && remaining ? 2 : 1);
      previous = current.triangles;
    }
  }
});

test('a server can lift just the sandwich while its dish, including any crumbs, stays put', t => {
  const { wareModel } = kitchen(t);
  for (const remaining of [1, 0.5, 0.25]) {
    const plate = wareModel('plate', { recipeId: 'burger', remaining });
    const burger = plate.getObjectByName('sandwich');
    assert.ok(burger?.isMesh && burger.parent === plate);
    burger.updateMatrix();
    assert.deepEqual(burger.matrix.elements, new THREE.Matrix4().elements);
    const bounds = new THREE.Box3().setFromObject(burger);
    const servedHeight = (bounds.max.y - bounds.min.y) * 0.9;
    assert.ok(Math.abs(bounds.min.y - 0.012) < 1e-6 && servedHeight > 0.078 && servedHeight < 0.086);
    assert.ok(bounds.max.z <= (remaining === 1 ? 0.085 : remaining === 0.5 ? 0.041 : -0.02));
    if (remaining < 1) {
      const { index, attributes: { position } } = burger.geometry;
      const a = new THREE.Vector3(), b = new THREE.Vector3();
      for (let i = 0; i < index.count; i++) {
        a.fromBufferAttribute(position, index.getX(i));
        b.fromBufferAttribute(position, index.getX(i % 3 === 2 ? i - 2 : i + 1));
        assert.ok(a.distanceTo(b) < 0.13, 'no triangle closes the torn bun across the missing wedge');
      }
    }
    burger.removeFromParent();
    const left = measure(plate);
    assert.ok(left.size.y <= 0.032);
    assert.equal(left.triangles > measure(wareModel('plate')).triangles, remaining < 1);
  }
  assert.equal(wareModel('plate', { recipeId: 'burger', remaining: 0 }).getObjectByName('sandwich'), undefined);
});

test('baking service props preserves their painted colours', t => {
  const { wareModel, ingredientModel } = kitchen(t);
  const props = [ingredientModel('tomato'), wareModel('plate', { recipeId: 'burger' })];
  const batch = staticGeometry(new THREE.Scene());
  t.after(() => batch.dispose());
  const layer = batch.replace('contents', props);
  assert.equal(layer.children.length, 1);
  const expected = props.flatMap(group => group.children.flatMap(mesh => Array.from(mesh.geometry.attributes.color.array)));
  assert.deepEqual(Array.from(layer.children[0].geometry.attributes.color.array), expected);
});


test('the same sandwich rests on its plate during withdrawal, grip and release', t => {
  const dish = kitchen(t).wareModel('plate', { recipeId: 'burger' });
  const sandwich = dish.getObjectByName('sandwich');
  const diner = createCharacter({ name: 'Diner', id: 'guest-99' }, false);
  t.after(() => diner.userData.disposeCharacter());
  const motion = diner.userData.motion;
  sandwich.geometry.computeBoundingBox();
  const centre = sandwich.geometry.boundingBox.getCenter(new THREE.Vector3());
  dish.remove(sandwich);
  dish.scale.setScalar(0.9);
  sandwich.scale.setScalar(0.9);
  diner.position.set(10.372, 0.1, 10.5);
  diner.rotation.y = -Math.PI / 2;
  dish.position.set(9.77, 0.945, 10.5);
  const position = new THREE.Vector3(), prior = new THREE.Vector3();
  let waiting = 0, lifted = 0;
  for (let beat = -30; beat <= 234; beat++) {
    const progress = beat / 60;
    updateCharacter(diner, { dt: 1 / 60, seated: true, tableDistance: 0.872, snap: beat === -30,
      service: { clock: 23 + progress, progress, action: beat < 0 ? 'accept' : 'sandwich',
        meal: beat >= 0 ? { interval: 3.9, portion: 3, bites: 0, totalBites: 5 } : null } });
    if (beat < 0) continue;
    placeSandwich(sandwich, dish, diner);
    sandwich.localToWorld(position.copy(centre));
    if (!motion.sandwich) waiting++;
    if (motion.bite === 0) {
      assert.ok(Math.abs(sandwich.position.y - dish.position.y) < 1e-6, 'same ceramic base at ' + beat);
      assert.ok(Math.hypot(position.x - dish.position.x, position.z - dish.position.z) < 1e-6);
    }
    if (motion.bite > 0.99) {
      assert.ok(position.y > 1.2);
      lifted++;
    }
    if (beat > 0) assert.ok(position.distanceTo(prior) < 0.027, 'no jump at ' + beat);
    prior.copy(position);
  }
  assert.ok(waiting > 12 && lifted > 20, 'cover the gap between poses and the first bite');
});
