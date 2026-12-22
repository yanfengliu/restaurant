import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { architecture } from '../src/architecture.js';
import { ceiling } from '../src/ceiling.js';
import { createGame, deserialize, dispatch, roomLayout, serialize } from '../src/engine.js';
import { staticGeometry } from '../src/staticGeometry.js';
import { workbench } from './fixtures/bench.js';

function stage(t) {
  const scene = new THREE.Scene(), batches = staticGeometry(scene);
  const tools = workbench(t), map = new THREE.Texture();
  t.after(() => { batches.dispose(); map.dispose(); });
  tools.palette.oak.map = map;
  const sources = [], roof = ceiling({
    ...tools,
    painted: (...args) => Object.assign(tools.painted(...args), { map }),
    addMesh: (...args) => Object.assign(tools.addMesh(...args), { castShadow: true, receiveShadow: true }),
    clearChildren(root) { sources.push(root.children.length); root.clear(); },
  }, batches);
  function rebuild(game) {
    const before = serialize(game);
    roof.rebuild(game);
    assert.equal(serialize(game), before);
    assert.equal(scene.children.length, 1);
    return scene.getObjectByName('ceiling');
  }
  return { rebuild, setVisible: roof.setVisible, sources, tools };
}

function act(game, action) {
  const result = dispatch(game, action);
  assert.ok(result.ok, result.message);
}

function dogleg() {
  const game = createGame('empty');
  act(game, { type: 'FLOOR', x: 13, z: 12, style: 'peach' });
  const corners = [[6, 6], [14, 6], [14, 10], [10, 10], [10, 15], [6, 15], [6, 6]];
  for (let i = 1; i < corners.length; i++) {
    const [x, z] = corners[i - 1], [endX, endZ] = corners[i];
    const dx = Math.sign(endX - x), dz = Math.sign(endZ - z);
    for (let j = 0; j < Math.abs(endX - x) + Math.abs(endZ - z); j++) {
      const itemType = i === 1 && j === 2 ? 'window' : i === 1 && j === 5 ? 'door' : 'wall';
      act(game, { type: 'PLACE', itemType, x: x + dx * j, z: z + dz * j, rotation: dz ? 90 : 0 });
    }
  }
  return game;
}

const up = new THREE.Vector3(0, 1, 0);
function covered(group, x, z) {
  return new THREE.Raycaster(new THREE.Vector3(x, 2.6, z), up).intersectObject(group).length > 0;
}

test('auto-floor and ceiling follow the same L-shaped room through a save and wall removal', t => {
  const { rebuild, setVisible, sources } = stage(t), game = dogleg();
  const { interior } = roomLayout(game);
  assert.equal(interior.length, 36);
  assert.equal(game.floors.length, interior.length + 1);
  const first = rebuild(game);
  assert.equal(first.visible, false);
  setVisible(true);
  assert.equal(first.visible, true);
  let disposed = 0;
  for (const mesh of first.children) mesh.geometry.addEventListener('dispose', () => disposed++);
  const saved = deserialize(serialize(game)), layer = rebuild(saved);
  assert.equal(disposed, first.children.length);
  assert.equal(first.parent, null);
  assert.equal(layer.visible, true);
  assert.deepEqual(layer.children.map(m => m.geometry.attributes.position.array),
    first.children.map(m => m.geometry.attributes.position.array));
  for (const { x, z } of interior) for (const dx of [0.012, 0.5, 0.988]) for (const dz of [0.012, 0.5, 0.988]) {
    assert.ok(covered(layer, x + dx, z + dz), 'interior ' + [x, z]);
  }
  for (const [x, z] of [[6.51, 6.51], [8.5, 6.51], [11.5, 6.51], [14.49, 10.49], [10.49, 14.1]]) {
    assert.ok(covered(layer, x, z), 'overlap crown at ' + [x, z]);
  }
  for (const [x, z] of [[6.49, 7], [13.5, 12.5], [10.51, 10.51], [10.51, 14], [15.5, 11]]) {
    assert.ok(!covered(layer, x, z), 'open air at ' + [x, z]);
  }
  act(saved, { type: 'REMOVE', id: saved.objects.find(o => o.type === 'window').id });
  assert.equal(saved.floors.length, game.floors.length);
  assert.equal(rebuild(saved).children.length, 0);
  assert.deepEqual(sources, [sources[0], sources[0], 0]);
  assert.ok(sources[0] > 0);
});

test('plaster meets the solid, glazed and entry crowns from eye level on both base heights', t => {
  const { rebuild, tools, setVisible } = stage(t);
  const fabric = architecture(tools);
  setVisible(true);
  for (const [game, floor] of [[createGame(), 0.1], [dogleg(), 0.036]]) {
    const roof = rebuild(game);
    assert.equal(roof.visible, true);
    const bounds = new THREE.Box3().setFromObject(roof, true);
    assert.ok(bounds.min.y > 2.65);
    for (const type of ['door', 'wall', 'window']) {
      const bay = game.objects.find(o => o.type === type && o.z === 6 && o.x > 6 && o.x < 14);
      const wall = new THREE.Group();
      fabric.wall(wall, type);
      wall.position.set(bay.x + 0.5, floor, bay.z + 0.5);
      const crown = new THREE.Box3().setFromObject(wall, true).max.y;
      assert.ok(bounds.max.y <= crown && bounds.max.y > crown - 0.03);
      for (const y of [1.4, 2.6]) for (const dy of [-0.035, 0, 0.015, 0.06]) {
        const origin = new THREE.Vector3(bay.x + 0.8, y, bay.z + 3.2);
        const target = new THREE.Vector3(bay.x + 0.45, crown + dy, bay.z + 0.5);
        const ray = new THREE.Raycaster(origin, target.clone().sub(origin).normalize(), 0, target.distanceTo(origin) + 0.01);
        assert.ok(ray.intersectObjects([wall, roof]).length, 'no strip of sky at ' + [type, y, dy]);
      }
    }
  }
});

test('separate buildings bear on their own crowns and survive unrelated demolition', t => {
  const { rebuild } = stage(t), game = dogleg();
  for (let x = 16; x <= 18; x++) for (let z = 6; z <= 8; z++) {
    if (x === 17 && z === 7) continue;
    act(game, { type: 'FLOOR', x, z, style: 'peach' });
    act(game, { type: 'PLACE', x, z, itemType: 'wall', rotation: z === 7 ? 90 : 0 });
  }
  const roofs = rebuild(deserialize(serialize(game)));
  const heightAt = x => new THREE.Raycaster(new THREE.Vector3(x, 2.6, 7.5), up).intersectObject(roofs)[0].point.y;
  assert.ok(Math.abs(heightAt(17.5) - heightAt(8.5) - 0.064) < 1e-5);
  assert.ok(!covered(roofs, 15.5, 7.5));
  act(game, { type: 'REMOVE', id: game.objects.find(o => o.type === 'door').id });
  const remaining = rebuild(game);
  assert.ok(!covered(remaining, 8.5, 7.5) && covered(remaining, 17.5, 7.5));
});

test('the full lot and split timber runs fit the opaque batch budget and cast no shadow', t => {
  const { rebuild, setVisible } = stage(t);
  const game = createGame('empty');
  game.land = { minX: 0, maxX: 23, minZ: 0, maxZ: 23 };
  for (let z = 0; z < 24; z++) for (let x = 0; x < 24; x++) {
    if (x === 0 || x === 23 || z === 0 || z === 23) game.objects.push({ type: 'wall', x, z });
  }
  const layer = rebuild(game);
  setVisible(true);
  const bounds = new THREE.Box3().setFromObject(layer, true);
  assert.deepEqual([bounds.min.x, bounds.min.z, bounds.max.x, bounds.max.z], [0.5, 0.5, 23.5, 23.5]);
  assert.ok(layer.children.length > 0 && layer.children.length <= 4);
  let triangles = 0;
  for (const mesh of layer.children) {
    assert.ok(!mesh.material.transparent && !mesh.castShadow && !mesh.receiveShadow);
    assert.equal(mesh.material.side, THREE.FrontSide);
    const { attributes, index } = mesh.geometry;
    for (const attribute of Object.values(attributes)) assert.ok(attribute.array.every(Number.isFinite));
    assert.ok(index.array.every(i => i < attributes.position.count));
    if (mesh.material.map) assert.equal(attributes.uv.count, attributes.position.count);
    triangles += index.count / 3;
  }
  assert.ok(triangles < 30000, triangles + ' triangles');
  setVisible(false);
  assert.equal(layer.visible, false);
  // Split the bearers between light fittings, introducing more end shoes
  // than a continuous roof with the same exterior dimensions.
  for (let x = 1; x < 23; x++) for (let z = 1; z < 23; z++) {
    if ((x + 3) % 4 < 2 && (z + 1) % 6 < 2) game.objects.push({ type: 'wall', x, z });
  }
  const split = rebuild(game);
  assert.ok(!split.visible && split.children.length <= 4);
  const count = split.children.reduce((sum, mesh) => sum + mesh.geometry.index.count / 3, 0);
  assert.ok(count < 30000 && count > 0, count + ' triangles');
  assert.equal(rebuild(createGame('empty')).children.length, 0);
});
