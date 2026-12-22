import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createGame, WASH_SECONDS } from '../src/engine.js';
import { basin, aerator } from '../src/kitchen.js';
import { createRinse, flow } from '../src/rinse.js';
import { createCharacter, updateCharacter, updateCharacterPlacement } from '../src/characters.js';
import { sampleRoute, sampleStride, choreograph, servicePlan } from '../src/serviceMotion.js';

test('the rinse starts at the nozzle, reaches the dish, then drains after shutoff', () => {
  for (const vessel of ['plate', 'pan', 'bowl', 'stemglass', 'glass', 'cup']) {
    // Sample 20 ms after each switch. Even a stem glass with only 32 mm
    // below the outlet leaves the falling front in the air for that long.
    const first = flow(0.19, vessel);
    assert.ok(first.head > 0 && first.head < first.drop);
    assert.equal(first.tail + first.spray + first.foam, 0);
    const running = flow(1.5, vessel);
    assert.ok(Math.abs(running.head + basin.y + running.rim - aerator.y) < 1e-8);
    assert.equal(running.foam * running.spray, 1);
    const off = flow(WASH_SECONDS - 0.72, vessel);
    assert.ok(off.tail > 0 && off.tail < off.head && off.spray === 1);
    const drained = flow(WASH_SECONDS, vessel);
    assert.equal(drained.foam + drained.spray, 0);
    assert.equal(drained.tail, drained.head);
  }
});

test('a paused rinse is repeatable in a rotated sink and stops when the assignment goes away', t => {
  const scene = new THREE.Scene(), rinse = createRinse(scene);
  t.after(() => rinse.dispose());
  const sink = new THREE.Group();
  sink.rotation.y = Math.PI / 2;
  sink.position.set(9.5, 0.1, 8.5);
  const objects = new Map([['sink', sink]]);
  const porter = { task: 'dish-wash', timer: 1, sinkId: 'sink', path: [], wareId: 'plate' };
  rinse.sync([porter], objects, [{ id: 'plate', type: 'plate' }]);
  rinse.draw(0.125);
  const [root] = scene.children;
  const [stream, suds] = root.children;
  assert.ok(root.visible && stream.visible && suds.visible);
  assert.ok(root.quaternion.equals(sink.quaternion));
  const first = suds.instanceMatrix.array.slice();
  rinse.draw(0.13);
  assert.notDeepEqual(first, suds.instanceMatrix.array);
  rinse.draw(0.125);
  assert.deepEqual(first, suds.instanceMatrix.array);
  assert.ok(first.every(Number.isFinite));
  rinse.sync([], objects, []);
  assert.equal(root.visible, false);
});

// Replay just the front approach, set-down and pickup. Holding the station
// fixed isolates wrist and skinned forearm errors from dispatch decisions.
test('the sponge reaches the plate and both transfers clear the steel rim at 120 Hz', t => {
  const game = createGame();
  const porter = game.staff.find(s => s.name === 'Jordan');
  const sink = game.objects.find(o => o.type === 'sink' && o.z === 7);
  const ware = game.supplies.ware.find(w => w.type === 'plate');
  Object.assign(porter, { x: sink.x, z: sink.z + 1, path: [], taskTarget: sink.id, wareId: ware.id });
  const origin = new THREE.Vector3(sink.x + 0.5, 0, sink.z + 0.5);
  const target = new THREE.Vector3().copy(basin).add(origin);
  const actor = createCharacter(porter, true), u = actor.userData;
  t.after(() => u.disposeCharacter());
  actor.rotation.y = Math.PI;
  u.stride = {};
  const skin = u.mesh.geometry.attributes.position, p = new THREE.Vector3();
  const hz = 120, dt = 1 / hz, dish = new THREE.Group();
  let maxError = 0, strokes = 0;
  for (let i = -hz / 2; i <= WASH_SECONDS * hz; i++) {
    const time = i * dt, tick = Math.floor(time * 4) / 4;
    if (i % (hz / 4) === 0) {
      porter.task = i < 0 ? 'dish-to-sink' : time < WASH_SECONDS ? 'dish-wash' : 'dish-return';
      porter.timer = i < 0 ? tick + 0.75 : tick % WASH_SECONDS;
      if (porter.task === 'dish-return') porter.path = [{ x: sink.x + 1, z: sink.z + 1 }];
      if (porter.task === 'dish-wash') dish.removeFromParent();
      else u.carried.add(dish);
      u.track = sampleRoute(u.track, porter, 20 + tick);
      u.plan = servicePlan(game, porter, () => sink, () => target);
      if (i < 0) u.plan.dish = target;
    }
    sampleStride(u.track, time - tick, u.stride);
    const step = choreograph(u, actor.rotation.y, 20 + time, time - tick, dt, !u.motion.initialized);
    const motion = updateCharacterPlacement(actor, { ...step, y: 0, dt, interpolated: true });
    updateCharacter(actor, { ...motion, moving: false, service: step.service, dt, support: () => 0 });
    if (i === -1 || time === WASH_SECONDS) {
      assert.ok(u.carried.visible);
      maxError = Math.max(maxError, u.carried.getWorldPosition(p).distanceTo(target));
    }
    if (time > 0.6 && time < WASH_SECONDS - 0.6) {
      const contact = p.copy(u.palms.R).applyMatrix4(u.bones.handR.matrixWorld).sub(target)
        .add(new THREE.Vector3(0, -0.067, 0.03).applyQuaternion(actor.quaternion));
      assert.ok(Math.hypot(contact.x, contact.z) < 0.15 && contact.y > 0.005 && contact.y < 0.038);
      strokes++;
    }
    if (i % 4) continue;
    for (let j = 0; j < skin.count; j++) {
      u.mesh.applyBoneTransform(j, p.fromBufferAttribute(skin, j)).applyMatrix4(u.mesh.matrixWorld).sub(origin);
      if (Math.abs(p.x) > 0.49 || Math.abs(p.z) > 0.43) continue;
      const lip = Math.abs(p.x - basin.x) > 0.301 || Math.abs(p.z - basin.z) > 0.253;
      if (p.y < (lip ? 0.951 : 0.9)) assert.fail('contact with sink at ' + time);
      if (p.y >= aerator.y && p.y <= 1.313 &&
        Math.hypot(p.x - aerator.x, p.z - aerator.z) < 0.024) assert.fail('contact with tap at ' + time);
    }
  }
  assert.ok(strokes >= 330);
  assert.ok(maxError < 0.005, 'the plate stays within 5 mm at either transfer, measured ' + maxError);
});

test('the opening shader pass sees a dark tap and room-lit foam before a dish arrives', t => {
  const scene = new THREE.Scene(), bound = new Set();
  const rinse = createRinse(scene, { bind: m => bound.add(m) });
  t.after(rinse.dispose);
  const meshes = [], visible = [];
  scene.traverse(o => { if (o.isMesh) meshes.push(o); });
  scene.traverseVisible(o => { if (o.isMesh) visible.push(o); });
  assert.equal(visible.length, 0);
  assert.equal(meshes.length, 2);
  assert.ok(meshes.some(o => o.isInstancedMesh));
  assert.ok(meshes.every(o => bound.has(o.material)));
});
