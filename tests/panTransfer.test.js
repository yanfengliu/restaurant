import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { workbench } from './fixtures/bench.js';
import { createCuisine } from '../src/cuisine.js';
import { skillet, skilletGrip, SKILLET } from '../src/skillet.js';
import { panPlacement, pass } from '../src/kitchen.js';
import { plateEntree } from '../src/panTransfer.js';
import { graspHandle } from '../src/turner.js';
import { createCharacter, updateCharacter } from '../src/characters.js';

const vector = (...args) => new THREE.Vector3(...args);
function station(t, recipe, angle, side = 0) {
  const kit = workbench(t);
  const source = new THREE.Group(), ingredients = new THREE.Group();
  const { pan, grip, burner } = skillet(kit);
  const rotation = angle * Math.PI / 180, yaw = rotation + side * Math.PI / 2;
  source.rotation.y = rotation;
  const approach = panPlacement({ x: 0, z: 0, rotation: angle },
    { x: Math.round(Math.sin(yaw)), z: Math.round(Math.cos(yaw)) });
  grip.rotation.y = skilletGrip(approach, angle);
  const pose = { blade: vector(), cover: vector() };
  const plate = vector().copy(pass).applyQuaternion(source.quaternion);
  return { pose, plate, pan, recipe, grip, burner, approach, base: approach.offset.clone(), source, rotation,
    ingredients, dish: createCuisine(kit).panFood(ingredients, recipe), start: 0, end: 10 };
}

test('the tilted skillet keeps its trivet on the range and food lands in the correct dish', t => {
  for (const [recipe, angle] of [['pasta', 0], ['risotto', 90], ['steak', 180], ['chef-special', 270]]) {
    const p = station(t, recipe, angle);
    const { pose, pan, plate, dish, grip, burner, base } = p;
    let maxRise = 0, nearestRim = 1, last;
    const previous = new Float32Array(dish.pan.length), point = vector(), before = vector();
    const { position } = dish.mesh.geometry.attributes;
    const plane = new THREE.Box3();
    let speed = 0, frame;
    for (let i = 0; i <= 180; i++) {
      const clock = 7 + i / 60;
      plateEntree(p, clock);
      pan.updateMatrixWorld();
      p.ingredients.updateMatrixWorld();
      assert.ok(grip.localToWorld(point.copy(SKILLET.grip)).distanceTo(pose.grip) < 1e-6);
      assert.ok(burner.getWorldPosition(point).distanceTo(base) < 1e-6);
      assert.ok(burner.getWorldQuaternion(new THREE.Quaternion()).angleTo(p.source.quaternion) < 1e-6);
      if (last) assert.ok(pan.position.distanceTo(last) < 0.018);
      last = pan.position.clone();
      maxRise = Math.max(maxRise, pan.position.y - base.y);
      if (i >= 86 && i <= 110) {
        plane.makeEmpty();
        for (const child of pan.children) if (child.isMesh) plane.expandByObject(child, true);
        nearestRim = Math.min(nearestRim, plane.min.y - plate.y);
      }
      for (let j = 0; j < position.count; j++) {
        point.fromBufferAttribute(position, j).applyMatrix4(dish.mesh.matrixWorld);
        if (i) speed = Math.max(speed, point.distanceTo(before.fromArray(previous, j * 3)) * 60);
        point.toArray(previous, j * 3);
      }
      if (i === 95) frame = position.array.slice();
    }
    assert.ok(maxRise > 0.25 && nearestRim > 0.094, recipe + ' lip clearance ' + nearestRim);
    assert.ok(speed < 3 && speed > 0.3, recipe + ' peak vertex speed ' + speed);
    assert.ok(pan.position.distanceTo(base) < 1e-7);
    assert.ok(p.ingredients.position.distanceTo(plate) < 1e-7);
    assert.deepEqual(position.array, dish.plated);
    plateEntree(p, 7 + 95 / 60);
    assert.deepEqual(position.array, frame);
    plateEntree(p, 3);
    assert.ok(!dish.garnish.visible);
  }
});

test('both grips stay reachable on either side of the stove as Alex guides the pan', t => {
  const actor = createCharacter({ name: 'Alex', role: 'chef' }), u = actor.userData;
  t.after(() => u.disposeCharacter());
  for (const recipe of ['pasta', 'risotto', 'chef-special']) for (const side of [0, 1]) {
    const p = station(t, recipe, 0, side), { yaw, flip } = p.approach;
    actor.position.set(side, 0, 1 - side);
    actor.rotation.y = yaw + Math.PI;
    let gap = 0, angle = 0, turn = 0;
    const previous = {};
    for (let i = 0; i <= 360; i++) {
      const clock = 7 + i / 120;
      plateEntree(p, clock);
      const hand = p.pose;
      updateCharacter(actor, { snap: !i, dt: 1 / 120, support: () => 0,
        service: { clock, action: 'cook', plating: hand, flip } });
      for (const grip of [graspHandle('pan', flip, hand.grip, hand.gripRotation),
        graspHandle('tool', flip, hand.tool, hand.rotation)]) {
        const wrist = u.bones['hand' + grip.side], forearm = u.bones['forearm' + grip.side];
        if (i) turn = Math.max(turn, previous[grip.side].angleTo(forearm.quaternion));
        previous[grip.side] = forearm.quaternion.clone();
        const point = u.palms[grip.side].clone().applyMatrix4(wrist.matrixWorld);
        gap = Math.max(gap, point.distanceTo(grip.palm));
        const degrees = wrist.getWorldDirection(vector()).angleTo(forearm.getWorldDirection(vector())) * 180 / Math.PI;
        angle = Math.max(angle, degrees);
      }
    }
    assert.ok(gap < 0.001, recipe + ' palm gap ' + gap);
    assert.ok(angle < 55, recipe + ' wrist bend ' + angle);
    assert.ok(turn < Math.PI / 12, recipe + ' sudden forearm roll ' + turn);
  }
});

test('dynamic stream lighting matches a fresh reconstruction through pause, return and rewind', t => {
  for (const [recipe, angle] of [['pasta', 90], ['risotto', 180], ['chef-special', 270]]) {
    const p = station(t, recipe, angle), geometry = p.dish.mesh.geometry;
    const { position, normal } = geometry.attributes;
    for (const clock of [8.21, 8.52, 8.73, 8.73, 9.05, 8.55, 8.12, 8.4]) {
      plateEntree(p, clock);
      const reference = geometry.clone();
      reference.computeVertexNormals();
      assert.deepEqual(normal.array, reference.attributes.normal.array, recipe + ' at ' + clock);
      for (const value of normal.array) assert.ok(Number.isFinite(value));
      if (clock === 8.12) assert.deepEqual(position.array, p.dish.pan);
      reference.dispose();
    }
  }
});

test('the first rolling wave starts at the actual food surface on the iron', t => {
  for (const recipe of ['risotto', 'pasta']) {
    const p = station(t, recipe, 0), mesh = p.dish.mesh;
    const pos = mesh.geometry.attributes.position;
    const change = 10 - 2.85 + 1.045;
    function points(time) {
      plateEntree(p, time);
      p.ingredients.updateMatrixWorld();
      return Array.from({ length: pos.count }, (_, i) =>
        vector().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
    }
    const before = points(change - 1e-7), after = points(change + 1e-7);
    let jump = 0;
    for (let i = 0; i < pos.count; i++) jump = Math.max(jump, before[i].distanceTo(after[i]));
    assert.ok(jump < 0.00005, recipe + ' surface jump ' + jump * 1000 + ' mm');
  }
});
