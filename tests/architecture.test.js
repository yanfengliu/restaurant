import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { workbench } from './fixtures/bench.js';
import { architecture, cutWall, doorOpening, elevations, fixtures, sunlightShell } from '../src/architecture.js';
import { staticGeometry } from '../src/staticGeometry.js';
import { createGame, tick } from '../src/engine.js';

function wallRun(n = 7, rotation = 0) {
  const perpendicular = rotation % 180 !== 0;
  const run = new Map();
  for (let i = 0; i < n; i++) {
    const x = perpendicular ? 2 : i, z = perpendicular ? i : 2;
    run.set(x + ',' + z, { type: 'wall', x, z, rotation, id: i });
  }
  return run;
}

test('painted bays are contiguous, align through rotations and split at openings or hung artwork', t => {
  const tools = workbench(t);
  const fabric = architecture(tools);
  for (const rotation of [0, 90, 180, 270]) {
    const run = wallRun(7, rotation);
    const paint = elevations(run, () => false, new Set());
    const pieces = [];
    for (let i = 1; i < 6; i++) {
      const root = new THREE.Group();
      fabric.wall(root, 'wall', [], paint.get(i));
      const face = root.getObjectsByProperty('isMesh', true).find(m => m.material.name === 'marina' && m.parent.rotation.y === 0);
      const uv = face.geometry.attributes.uv;
      const reversed = [90, 180].includes(rotation);
      const j = reversed ? 6 - i : i;
      assert.ok(Math.abs(uv.getX(0) - (j - 1) / 5) < 1e-6);
      assert.ok(Math.abs(uv.getX(1) - j / 5) < 1e-6);
      pieces.push(paint.get(i).panel);
    }
    assert.equal(new Set(pieces).size, 5);
    assert.equal(elevations(run, () => false, new Set([3])).size, 0);
    [...run.values()][3].type = 'window';
    const divided = elevations(run, () => false, new Set());
    assert.equal([...divided.values()].filter(v => v.span).length, 0);
    assert.ok(divided.get(2).fixture && divided.get(4).fixture);
  }
});

test('a cut leaves the sill and the same shadow caster, including fanlight mullions', t => {
  const tools = workbench(t);
  const fabric = architecture(tools);
  const shade = tools.material('#000', { colorWrite: false, depthWrite: false });
  for (const type of ['wall', 'door', 'window']) {
    const source = new THREE.Group();
    fabric.wall(source, type);
    source.position.set(2, 0.1, 4);
    source.rotation.y = Math.PI / 2;
    const visible = () => {
      const box = new THREE.Box3();
      source.updateMatrixWorld(true);
      source.traverseVisible(child => { if (child.isMesh) box.expandByObject(child); });
      return box;
    };
    const upper = visible();
    assert.ok(upper.max.y > 2.8);
    const full = sunlightShell([source], shade);
    assert.ok(full.length > 2);
    assert.equal(cutWall(source, true), true);
    assert.equal(cutWall(source, true), false);
    const low = visible();
    assert.ok(low.max.y > 0.38 && low.max.y < 0.43);
    assert.deepEqual(sunlightShell([source], shade).map(m => m.matrix), full.map(m => m.matrix));
    assert.equal(cutWall(source, false), true);
    assert.deepEqual(visible(), upper);
    if (type === 'window') {
      const ray = new THREE.Raycaster(new THREE.Vector3(4, 1.72, 4.17), new THREE.Vector3(-1, 0, 0));
      full.forEach(block => block.updateWorldMatrix(true, true));
      assert.equal(ray.intersectObjects(full).length, 0, 'light passes through clear glass');
      ray.ray.origin.z = 4;
      assert.ok(ray.intersectObjects(full).length > 0, 'mullion occludes the sun');
    }
  }
});

test('panels on separate tracks respond to real guests before they cross the threshold and close afterward', t => {
  const scene = new THREE.Scene();
  const batches = staticGeometry(scene);
  t.after(() => batches.dispose());
  const portals = fixtures(batches);
  const game = createGame();
  const doors = game.objects.filter(o => o.type === 'door');
  const fabric = architecture(workbench(t));
  const objects = doors.map(data => {
    const source = new THREE.Group();
    fabric.wall(source, 'door', [], { entry: data.rotation === 0 });
    source.userData.data = data;
    source.position.set(data.x + 0.5, 0, data.z + 0.5);
    source.rotation.y = data.rotation * Math.PI / 180;
    return source;
  });
  portals.rebuild(objects);
  const wings = source => source.getObjectsByProperty('name', 'entry-leaf');
  const opening = [];
  for (let i = 0; i < 26; i++) {
    tick(game, 0.25);
    const actors = game.guests.map(data => ({
      position: new THREE.Vector3(data.x + 0.5, 0, data.z + 0.5),
      userData: { data, stride: { moving: data.path.length > 0 } },
    }));
    portals.draw(actors, game.elapsed);
    const state = doorOpening(11.5, 6.5, 0, actors);
    opening.push(state);
    const [a, b] = wings(objects[0]);
    assert.equal(a.position.x, -b.position.x);
    assert.equal(wings(objects[1])[0].position.x, -0.2195);
    if (game.elapsed === 4.5 || game.elapsed === 4.75) {
      const left = new THREE.Box3().setFromObject(a);
      const right = new THREE.Box3().setFromObject(b);
      assert.ok(right.min.x - left.max.x > 0.81, 'shoulders clear the passage');
    }
  }
  assert.ok(opening.some(s => s > 0 && s < 1));
  assert.ok(opening.includes(1));
  assert.equal(opening.at(-1), 0);
  assert.equal(opening[0], 0);
  const passing = {
    position: new THREE.Vector3(11.5, 0, 7.5),
    userData: { data: { path: [{ x: 12, z: 7 }] }, stride: { moving: true, dx: 1, dz: 0 } },
  };
  assert.equal(doorOpening(11.5, 6.5, 0, [passing]), 0);
});
