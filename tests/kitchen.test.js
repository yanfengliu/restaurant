import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { workshop } from '../src/workshop.js';
import { cabinetSlots, hoodLift, kitchen, panPlacement, pass, plateBurger, rackPose, rackSlots } from '../src/kitchen.js';
import { createCuisine } from '../src/cuisine.js';
import { createCharacter, updateCharacter, updateCharacterPlacement } from '../src/characters.js';
import { createGame, tick, WASH_SECONDS } from '../src/engine.js';
import { choreograph, sampleRoute, sampleStride, servicePlan } from '../src/serviceMotion.js';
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

test('cabinet loads clear the sides, the worktop and one another, including reservations', t => {
  const { cuisine } = fixture(t);
  const kinds = ['plate', 'bowl', 'cup', 'glass', 'stemglass', 'pan'];
  const dimensions = Object.fromEntries(kinds.map(kind => {
    const model = cuisine.wareModel(kind);
    model.scale.setScalar(0.74);
    if (kind === 'pan') model.rotation.y = -Math.PI / 2;
    return [kind, new THREE.Box3().setFromObject(model)];
  }));
  for (const kind of [...kinds, 'mixed']) {
    const contents = Array.from({ length: 10 }, (_, i) => ({
      type: kind === 'mixed' ? kinds[i % kinds.length] : kind, id: 'ware-' + i,
      ...(i === 0 ? { state: 'carriedClean', returnStorageId: 'cabinet' } : { state: 'clean', storageId: 'cabinet' }),
    }));
    const slots = cabinetSlots(contents);
    const used = [];
    assert.equal(slots.size, 10);
    for (const unit of contents) {
      const pos = slots.get(unit.id), b = dimensions[unit.type].clone().translate(pos);
      assert.ok(b.min.x > -0.42 && b.max.x < 0.42);
      assert.ok(b.min.z > -0.338 && b.max.z < 0.366);
      assert.ok(b.max.y < (pos.y >= 0.463 ? 0.73 : 0.432));
      for (const { type, prior, bounds } of used) {
        if (type === unit.type && prior.x === pos.x && prior.z === pos.z) {
          assert.ok(Math.abs(prior.y - pos.y) >= 0.018, 'nested clearance');
        } else assert.ok(!b.intersectsBox(bounds), 'separate stacks');
      }
      used.push({ type: unit.type, prior: pos, bounds: b });
    }
  }
});

test('rack positions follow load order and keep their clearance when a porter takes a dish', t => {
  const { cuisine } = fixture(t);
  const units = ['plate', 'bowl', 'plate', 'bowl', 'bowl'].map((type, i) =>
    ({ type, dishwasherId: 5, id: i + 1, rackSince: 12 - i }));
  const previous = rackSlots(units);
  const boxes = [];
  for (const unit of units) {
    const slot = previous.get(unit.id);
    assert.equal(slot.index, 5 - unit.id);
    const p = rackPose(unit, slot.index);
    const model = cuisine.wareModel(unit.type);
    model.position.copy(p);
    model.rotation.z = p.tilt;
    model.scale.setScalar(p.scale);
    const b = new THREE.Box3().setFromObject(model);
    assert.ok(b.min.x > -0.332 && b.max.x < 0.332, 'clear hood sides');
    assert.ok(b.min.y > 0.866 && b.max.y < 1.195, 'stand on rack and clear lid');
    assert.ok(b.min.z > -0.275 && b.max.z < 0.275);
    assert.ok(boxes.every(box => !box.intersectsBox(b)), 'leave a gap to the next dish');
    boxes.push(b);
  }
  const remain = units.filter(row => row.id !== 3);
  const next = rackSlots(remain, previous);
  for (const unit of remain) assert.deepEqual(next.get(unit.id), previous.get(unit.id));
  const newcomer = { type: 'plate', dishwasherId: 5, id: 6, rackSince: 28 };
  assert.equal(rackSlots([...remain, newcomer], next).get(6).index, 2);
});

test('a cabinet with an appliance reserves the worktop and a bare counter can take drying dishes', () => {
  const units = ['plate', 'bowl'].map((type, id) => ({ type, id, state: 'carriedClean', returnStorageId: 'a' }));
  const open = cabinetSlots(units, new Set(['a'])), covered = cabinetSlots(units);
  for (const { id } of units) {
    assert.equal(open.get(id).y, 0.9);
    assert.ok(covered.get(id).y < 0.7);
  }
  assert.ok(Math.abs(open.get(0).x - open.get(1).x) > 0.32);
});

test('the last plate settles upright under the hood and the porter withdraws before it shuts', t => {
  const game = createGame(), { line, cuisine } = fixture(t);
  for (const seconds of [60, 60, 9]) tick(game, seconds);
  const porter = game.staff.find(s => s.task === 'machine-load');
  const machine = game.objects.find(o => o.id === porter.dishwasherId);
  const origin = new THREE.Vector3(machine.x + 0.5, 0, machine.z + 0.5);
  const ware = game.supplies.ware.find(unit => unit.id === porter.wareId);
  const slot = rackPose(ware, 4), target = new THREE.Vector3().copy(slot).add(origin);
  const washer = new THREE.Group(), actor = createCharacter(porter, true);
  line.washer(washer);
  const hood = washer.getObjectByName('dishwasher-hood');
  const u = actor.userData, dt = 1 / 60;
  t.after(() => u.disposeCharacter());
  const held = cuisine.wareModel(ware.type, { dirty: true });
  held.scale.setScalar(0.9);
  u.carried.add(held);
  u.stride = {};
  actor.rotation.y = Math.PI;
  const skin = u.mesh.geometry.attributes.position;
  let last, end;
  for (let i = 0; i <= 108; i++) {
    if (i) tick(game, dt);
    const clock = game.elapsed + game.accumulator;
    const cycle = machine.washProgress == null ? 0 : (machine.washProgress + game.accumulator) / WASH_SECONDS;
    hood.position.y = hoodLift(cycle);
    const bounds = new THREE.Box3().setFromObject(hood, true).translate(origin);
    if (last !== game.elapsed) {
      last = game.elapsed;
      u.track = sampleRoute(u.track, porter, last);
      u.plan = servicePlan(game, porter, id => game.objects.find(o => o.id === id), () => null);
      if (u.plan.dish && porter.task === 'machine-load') {
        u.plan.dish = target;
        u.plan.rack = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), slot.tilt);
      }
      if (porter.task !== 'machine-load') u.carried.clear();
    }
    sampleStride(u.track, game.accumulator, u.stride);
    const plan = choreograph(u, actor.rotation.y, clock, game.accumulator, dt, i === 0);
    const move = updateCharacterPlacement(actor, { ...plan, y: 0, dt, interpolated: true, reset: i === 0 });
    updateCharacter(actor, { ...move, moving: move.moving && plan.moving, service: plan.service, dt, support: () => 0 });
    if (u.carried.children.length) {
      end = u.carried.getWorldPosition(new THREE.Vector3());
      const dish = new THREE.Box3().setFromObject(held, true);
      assert.ok(!dish.intersectsBox(bounds), 'dish clears hood at ' + clock + ', gap ' + (bounds.min.y - dish.max.y));
    }
    const p = new THREE.Vector3();
    for (let j = 0; j < skin.count; j++) {
      u.mesh.applyBoneTransform(j, p.fromBufferAttribute(skin, j)).applyMatrix4(u.mesh.matrixWorld);
      if (bounds.containsPoint(p)) assert.fail('porter touches hood at ' + clock);
    }
  }
  assert.ok(end.distanceTo(target) < 0.01, 'under 1 cm at the change of owner');
  assert.equal(ware.state, 'rackWashing');
  assert.equal(hood.position.y, 0);
  assert.equal(hoodLift(1), hoodLift(0));
  assert.ok(hoodLift(1) >= 0.5);
});
