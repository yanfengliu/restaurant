import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { kitchen, openRange, panPlacement, pass } from '../src/kitchen.js';
import { SKILLET, skillet, skilletGrip } from '../src/skillet.js';
import { workbench } from './fixtures/bench.js';

const { Vector3, Matrix4, Raycaster, Box3, Triangle } = THREE;
const up = new Vector3(0, 1, 0), down = new Vector3(0, -1, 0);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' vs ' + expected);
const shell = pan => pan.children.filter(o => o.isMesh);
const height = (parts, x, z, y = 0.2, axis = down) =>
  new Raycaster(new Vector3(x, y, z), axis).intersectObjects(parts)[0]?.point.y;

test('the open rolled rim surrounds a continuous flat food contact and a solid base', t => {
  const { pan, grip, burner } = skillet(workbench(t));
  assert.equal(grip.parent, pan);
  assert.equal(burner.parent, pan);
  assert.equal(grip.rotation.y, 0.97);
  pan.updateMatrixWorld();
  const body = shell(pan);
  assert.equal(SKILLET.floorY, 0.048);
  assert.ok(SKILLET.floorRadius >= 0.155);
  for (let i = 0; i < 96; i++) {
    const angle = i * Math.PI / 48, x = Math.sin(angle), z = Math.cos(angle);
    for (const r of [0.073, 0.14, 0.156]) near(height(body, x * r, z * r), 0.048);
    near(height(body, x * 0.13, z * 0.13, 0, up), SKILLET.baseY);
    near(height(body, x * 0.188, z * 0.188), SKILLET.lipY);
    assert.equal(height(body, x * 0.195, z * 0.195), undefined);
  }
  near(height(body, 0, 0), 0.048);
  assert.ok(SKILLET.lipY - SKILLET.floorY > 0.05);
  assert.equal(height(body, 0, 0, 0.05, up), undefined, 'no cap above the food');
});

test('a forked tang connects two inner rivets to a contoured grip with a real hanging eye', t => {
  const { grip, pan } = skillet(workbench(t));
  grip.rotation.y = 0;
  pan.updateMatrixWorld();
  const bounds = new Box3().setFromObject(grip, true);
  near(bounds.max.z, 0.487);
  const { x, y, z } = SKILLET.grip;
  near((height([grip], x, z) + height([grip], x, z, 0, up)) / 2, y);
  assert.equal(height([grip], 0, 0.459), undefined);
  assert.equal(height([grip], 0, 0.225), undefined);
  for (const sign of [-1, 1]) {
    assert.ok(height([grip], 0.016 * sign, 0.459) > 0.09);
    assert.ok(height([grip], 0.014 * sign, 0.225) > 0.07);
    const ray = new Raycaster(new Vector3(0.027 * sign, 0.074, 0), new Vector3(0, 0, 1));
    const relief = ray.intersectObjects(shell(pan))[0].distance - ray.intersectObject(grip)[0].distance;
    assert.ok(relief > 0.002 && relief < 0.004);
  }
});

function checkClearance(group, range, boxes) {
  const inverse = range.matrixWorld.clone().invert(), local = new Matrix4(), triangle = new Triangle();
  // Enclose the full plate cylinder over the pan's height in a sphere.
  // Keep vertical faces intact for triangle distance checks.
  const { min, max } = new Box3().setFromObject(group, true);
  const plate = new Vector3(pass.x, (min.y + max.y) / 2, pass.z), point = new Vector3();
  const clearance = Math.hypot(0.18, (max.y - min.y) / 2);
  group.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    local.multiplyMatrices(inverse, mesh.matrixWorld);
    const { index, attributes: { position } } = mesh.geometry;
    for (let i = 0; i < index.count; i += 3) {
      triangle.a.fromBufferAttribute(position, index.getX(i)).applyMatrix4(local);
      triangle.b.fromBufferAttribute(position, index.getX(i + 1)).applyMatrix4(local);
      triangle.c.fromBufferAttribute(position, index.getX(i + 2)).applyMatrix4(local);
      for (const box of boxes) assert.ok(!box.intersectsTriangle(triangle), 'backboard or raised pass');
      triangle.closestPointToPoint(plate, point);
      assert.ok(point.distanceTo(plate) > clearance, 'plate, food and plating space');
    }
  });
}

test('the real grate, support and vessel meet at all six pads for all 16 approaches', t => {
  const tools = workbench(t);
  const { pan, grip, burner, jets } = skillet(tools);
  const range = kitchen(tools).range(new THREE.Group());
  const boxes = range.getObjectsByProperty('isMesh', true).map(mesh => new Box3().setFromObject(mesh, true))
    .filter(box => box.max.y > 0.939 && box.min.y < 1.04);
  const iron = burner.children.filter(o => o !== jets);
  assert.ok(boxes.length && iron.length);
  jets.visible = true;
  for (const rotation of [0, 90, 180, 270]) {
    range.rotation.y = rotation * Math.PI / 180;
    range.updateMatrixWorld();
    for (const [x, z] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
      const placement = panPlacement({ x: 0, z: 0, rotation }, { x, z });
      pan.position.copy(placement.offset);
      pan.rotation.y = placement.yaw;
      grip.rotation.y = skilletGrip(placement, rotation);
      burner.rotation.y = range.rotation.y - placement.yaw;
      pan.updateMatrixWorld();
      const { min, max } = new Box3().setFromObject(pan, true);
      assert.ok(Math.max(-min.x, -min.z, max.x, max.z) < 0.52, 'limit projection into the cook tile');
      near(min.y, 0.938);
      const heat = new Box3().setFromObject(burner, true);
      // Only the trivet may reach grate height. Even with the other hand
      // the handle passes well above any neighbouring iron fingers.
      assert.ok(heat.max.x - heat.min.x < 0.38 && heat.max.z - heat.min.z < 0.38);
      assert.ok(new Box3().setFromObject(grip, true).min.y - min.y > 0.05);
      checkClearance(pan, range, boxes);
      for (let i = 0; i < 6; i++) {
        const a = range.rotation.y + i * Math.PI / 3;
        const at = r => [pan.position.x + r * Math.sin(a), pan.position.z + r * Math.cos(a)];
        const grate = height([range], ...at(0.11), 1.2);
        near(grate, pan.position.y + SKILLET.grateY);
        near(height(iron, ...at(0.11), 0.91, up), grate);
        const pad = height(iron, ...at(0.13), 1.2);
        near(pad, pan.position.y + SKILLET.baseY);
        near(height(shell(pan), ...at(0.13), 0.95, up), pad);
      }
    }
  }
});

test('the jets switch separately, stay below the copper and stay on the range during a lift', t => {
  const { pan, burner, jets } = skillet(workbench(t));
  assert.ok(!jets.visible && !jets.castShadow && !jets.receiveShadow && !jets.material.depthWrite);
  assert.equal(jets.parent, burner);
  assert.equal(jets.position.y, SKILLET.portY);
  jets.visible = true;
  pan.updateMatrixWorld();
  const { position, color } = jets.geometry.attributes;
  const p = new Vector3();
  let tips = 0;
  for (let i = 0; i < position.count; i++) {
    jets.localToWorld(p.fromBufferAttribute(position, i));
    assert.ok(p.y < height(shell(pan), p.x, p.z, 0, up));
    if (color.getW(i) === 0) tips++;
  }
  assert.equal(tips, 24);
  const stove = new THREE.Group();
  stove.add(pan);
  stove.attach(burner);
  const seat = burner.matrixWorld.clone();
  pan.position.y += 0.12;
  pan.rotation.z = 0.31;
  stove.updateMatrixWorld();
  assert.ok(burner.matrixWorld.equals(seat));
  assert.ok(!pan.getObjectById(jets.id));
});

test('one lightweight skillet uses only owner-managed geometry and materials', () => {
  const cleanup = [], resources = new Set(), released = new Set();
  try {
    const { pan, jets } = skillet(workbench({ after: fn => cleanup.push(fn) }));
    let draws = 0, triangles = 0;
    jets.visible = true;
    pan.traverseVisible(mesh => {
      if (!mesh.isMesh) return;
      const { geometry, material } = mesh;
      resources.add(geometry);
      resources.add(material);
      assert.equal(material.transparent, mesh === jets);
      assert.ok(material.vertexColors && !material.map);
      for (const attr of Object.values(geometry.attributes)) assert.ok(attr.array.every(Number.isFinite));
      const { index, attributes: { position } } = geometry;
      const triangle = new Triangle();
      for (let i = 0; i < index.count; i += 3) {
        triangle.setFromAttributeAndIndices(position, index.getX(i), index.getX(i + 1), index.getX(i + 2));
        assert.ok(triangle.getArea() > 1e-10);
      }
      draws++;
      triangles += index.count / 3;
    });
    assert.ok(draws > 0 && draws <= 10 && triangles <= 5000, [draws, triangles].join('/'));
    for (const item of resources) item.addEventListener('dispose', () => released.add(item));
  } finally {
    cleanup.forEach(fn => fn());
  }
  assert.equal(released.size, resources.size);
});

test('an open service aisle replaces the backboard with a low island rail', t => {
  const tools = workbench(t);
  const { pan, grip, burner } = skillet(tools);
  const range = kitchen(tools).range(new THREE.Group(), undefined, true);
  const boxes = range.getObjectsByProperty('isMesh', true).map(mesh => new Box3().setFromObject(mesh, true))
    .filter(box => box.max.y > 0.939 && box.min.y < 1.04);
  assert.ok(new Box3().setFromObject(range, true).max.y < 0.971);
  for (const rotation of [0, 90, 180, 270]) {
    const stove = { type: 'stove', x: 10, z: 10, rotation };
    const a = rotation * Math.PI / 180;
    const back = { x: stove.x - Math.round(Math.sin(a)), z: stove.z - Math.round(Math.cos(a)) };
    assert.equal(openRange(stove, [stove]), true);
    assert.equal(openRange(stove, [stove, { ...back, type: 'wall' }]), false);
    assert.equal(openRange(stove, [stove, { ...back, type: 'door' }]), true);
    range.rotation.y = a;
    range.updateMatrixWorld();
    const placement = panPlacement(stove, back);
    pan.position.copy(placement.offset);
    pan.rotation.y = placement.yaw;
    grip.rotation.y = skilletGrip(placement, rotation, true);
    burner.rotation.y = a - placement.yaw;
    near(grip.rotation.y, 0.925);
    pan.updateMatrixWorld();
    const { min, max } = new Box3().setFromObject(pan, true);
    assert.ok(Math.max(-min.x, -min.z, max.x, max.z) < 0.49);
    checkClearance(pan, range, boxes);
  }
  assert.equal(openRange({ x: 7, z: 0, rotation: 0 }, []), false);
});
