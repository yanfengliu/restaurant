import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { workshop } from '../src/workshop.js';
import { kitchen, panPlacement, pass, plateBurger } from '../src/kitchen.js';
import { createCuisine } from '../src/cuisine.js';
import { createCharacter, updateCharacter } from '../src/characters.js';
import { createUtensils } from '../src/serviceProps.js';

function fixture(t) {
  const owned = [];
  t.after(() => owned.forEach(item => item.dispose()));
  function material(color, options) {
    const m = new THREE.MeshStandardMaterial({ color, ...options });
    owned.push(m);
    return m;
  }
  function addMesh(group, geometry, mat, x = 0, y = 0, z = 0) {
    assert.ok(mat, 'all production finishes resolved');
    owned.push(geometry);
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  }
  const palette = new Proxy({}, { get: (p, id) => p[id] ??= material('#ddd') });
  const helpers = {
    material, addMesh, palette, craft: workshop(addMesh),
    painted: (name, size, draw, options) => material('#ddd', options),
    box: (g, w, h, d, ...rest) => addMesh(g, new THREE.BoxGeometry(w, h, d), ...rest),
    softBox: (g, w, h, d, r, ...rest) => addMesh(g, new RoundedBoxGeometry(w, h, d, 1, r), ...rest),
    cyl: (g, r, h, mat, x, y, z, segments = 12, top = r) =>
      addMesh(g, new THREE.CylinderGeometry(top, r, h, segments), mat, x, y, z),
  };
  return { line: kitchen(helpers), cuisine: createCuisine(helpers), utensils: createUtensils(helpers) };
}

test('the plate has a level landing and a cook can only use a grate at every rotation', t => {
  const { line } = fixture(t);
  const range = new THREE.Group();
  line.range(range);
  const down = new THREE.Vector3(0, -1, 0);
  const surface = (x, z) => new THREE.Raycaster(new THREE.Vector3(x, 1.2, z), down).intersectObject(range)[0].point.y;
  for (const rotation of [0, 90, 180, 270]) {
    range.rotation.y = rotation * Math.PI / 180;
    range.updateMatrixWorld();
    const plate = new THREE.Vector3().copy(pass).applyQuaternion(range.quaternion);
    for (const x of [-0.098, 0, 0.098]) for (const z of [-0.098, 0, 0.098]) {
      assert.ok(Math.abs(surface(x + plate.x, z + plate.z) - pass.y) < 0.00001);
    }
    for (const [x, z] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const { offset } = panPlacement({ x: 0, z: 0, rotation }, { x, z });
      assert.ok(offset.distanceTo(plate) > 0.35, 'clear the front of the pass');
      assert.ok(Math.abs(surface(offset.x, offset.z) - 0.917) < 0.001, 'iron centre under skillet');
    }
  }
});

test('the blade supports the patty, the free palm closes the bun and the final geometry matches service', t => {
  const { cuisine, utensils } = fixture(t);
  const plate = new THREE.Vector3().copy(pass);
  const cook = createCharacter({ name: 'Alex', role: 'chef' });
  cook.position.z = 1;
  cook.rotation.y = Math.PI;
  utensils(cook, true);
  const u = cook.userData;
  t.after(() => u.disposeCharacter());
  const pose = { blade: new THREE.Vector3(), cover: new THREE.Vector3() };
  const { offset } = panPlacement({ x: 0, z: 0, rotation: 0 }, { x: 0, z: 1 });
  const group = new THREE.Group(), parts = cuisine.burgerParts(group);
  const tool = u.tools.find(item => item.name === 'cook');
  const end = new THREE.Vector3();
  let bladeError = 0, palmError = 0;
  for (let i = 0; i <= 150; i++) {
    const time = i / 60;
    plateBurger(parts, offset, plate, 0, 2.5 - time, pose);
    updateCharacter(cook, { snap: i === 0, dt: 1 / 60,
      service: { clock: time + 15.25, action: 'cook', plating: pose } });
    if (time >= 0.5 && time <= 1.26) {
      const point = tool.localToWorld(end.set(0, 0, 0.25));
      bladeError = Math.max(bladeError, point.distanceTo(pose.blade));
    }
    if (time >= 1.46 && time < 2.23) {
      const palm = end.copy(u.palms.L).applyMatrix4(u.bones.handL.matrixWorld);
      palmError = Math.max(palmError, palm.distanceTo(pose.cover));
    }
  }
  assert.ok(bladeError < 0.008, 'blade error ' + bladeError);
  assert.ok(palmError < 0.017, 'palm error ' + palmError);
  const ready = cuisine.wareModel('plate', { recipeId: 'burger' }).getObjectByName('sandwich');
  const all = ready.geometry.attributes.position;
  let index = 0;
  for (const item of parts) {
    assert.ok(item.position.distanceTo(plate) < 1e-7);
    const vertices = item.geometry.attributes.position;
    for (let j = 0; j < vertices.count; j++) {
      const expected = end.fromBufferAttribute(all, index++);
      assert.ok(expected.distanceTo(new THREE.Vector3().fromBufferAttribute(vertices, j)) < 1e-7);
    }
  }
  assert.equal(index, all.count);
});
