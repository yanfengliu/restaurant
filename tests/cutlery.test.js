import test from 'node:test';
import { gripFingers } from './fixtures/hand.js';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { workbench } from './fixtures/bench.js';
import { diningRoom } from '../src/dining.js';
import { createCuisine } from '../src/cuisine.js';
import { RECIPES } from '../src/catalog.js';
import { createGame, tick } from '../src/engine.js';
import { forkName, moveFork } from '../src/cutlery.js';
import { createCharacter, updateCharacterPlacement, updateCharacter } from '../src/characters.js';
import { sampleRoute, sampleStride, choreograph, servicePlan } from '../src/serviceMotion.js';
import asset from '../src/assets/character.json' with { type: 'json' };

test('one fork on the working side per cover, in the table’s local frame at all rotations', t => {
  const room = diningRoom(workbench(t));
  for (const count of [1, 2, 3, 4]) for (const rotation of [0, 1, 2, 3]) {
    const table = new THREE.Group(), pitch = Math.PI / 2;
    table.rotation.y = pitch * rotation;
    const seats = Array.from({ length: count }, (_, i) => pitch * i - table.rotation.y);
    room.table(table, null, 1, seats);
    const tools = [];
    table.traverse(p => { if (p.name.startsWith('fork-')) tools.push(p); });
    assert.equal(tools.length, count);
    for (let i = 0; i < count; i++) {
      const fork = table.getObjectByName(forkName(seats[i] + Math.PI * 2));
      const rest = fork.getWorldPosition(new THREE.Vector3()).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -i * pitch);
      assert.ok(rest.x < -0.25 && rest.z > 0.34 && rest.z < 0.38);
      assert.ok(Math.abs(rest.y - 0.858) < 1e-6);
      assert.equal(fork.userData.compact, count >= 3);
    }
  }
});

test('every fork meal has its own finite, bite-sized mesh', t => {
  const { morsel } = createCuisine(workbench(t));
  const types = new Set();
  for (const { id } of RECIPES) if (id !== 'burger') {
    const bite = morsel(new THREE.Group(), id);
    const { index, attributes: { position, normal } } = bite.geometry;
    assert.equal(bite.visible, false);
    const size = new THREE.Box3().setFromObject(bite).getSize(new THREE.Vector3());
    assert.ok(size.length() > 0.02 && size.length() < 0.083);
    const a = new THREE.Vector3(), b = a.clone(), c = a.clone();
    for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(a.fromBufferAttribute(normal, i).length() - 1) < 1e-5);
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(position, index.getX(i));
      b.fromBufferAttribute(position, index.getX(i + 1)).sub(a);
      c.fromBufferAttribute(position, index.getX(i + 2)).sub(a);
      assert.ok(b.cross(c).lengthSq() > 1e-18);
    }
    types.add(position.count);
  }
  assert.ok(types.size >= 5);
});

test('the second guest takes the table fork, twirls pasta, eats four bites and sets it back down', t => {
  const game = createGame(), dt = 1 / 120;
  tick(game, 48.75);
  const diner = game.guests.find(g => g.x === 12 && g.z === 10);
  const find = id => game.objects.find(o => o.id === id);
  const ref = find(diner.tableId), table = new THREE.Group();
  // Deliberately rotate the table differently from the seat.
  table.rotation.y = Math.PI / 2;
  table.position.set(ref.x + 0.5, 0, ref.z + 0.5);
  diningRoom(workbench(t)).table(table, null, 5, [-Math.PI, 0]);
  const fork = table.getObjectByName(forkName(-Math.PI));
  const still = table.getObjectByName(forkName(0));
  const guest = createCharacter(diner, false), u = guest.userData;
  t.after(() => u.disposeCharacter());
  u.stride = {};
  guest.rotation.y = Math.PI / 2;
  const { position, skinIndex } = u.mesh.geometry.attributes;
  const pinch = gripFingers(u.mesh.geometry, 'R');
  const left = u.skeleton.bones.indexOf(u.bones.handL);
  const right = u.skeleton.bones.indexOf(u.bones.handR);
  const arms = new Set([left, right, ...['forearmL', 'forearmR', 'thumbL', 'thumbR'].map(name => u.skeleton.bones.indexOf(u.bones[name]))]);
  const indices = [];
  for (let j = 0; j < position.count; j++) if (arms.has(skinIndex.getX(j))) indices.push(j);
  const head = u.skeleton.bones.indexOf(u.bones.head);
  const mouth = new THREE.Vector3(0, 1.536, 0.109).applyMatrix4(new THREE.Matrix4().fromArray(asset.bones[head].inverse));
  const p = new THREE.Vector3();
  let last, prior, bites = 0, loaded = false, pinched = 0;
  for (let i = 0; i < 14 * 120; i++) {
    if (i) tick(game, dt);
    if (last !== game.elapsed) {
      last = game.elapsed;
      u.track = sampleRoute(u.track, diner, last);
      u.plan = servicePlan(game, diner, find);
    }
    const clock = game.elapsed + game.accumulator;
    sampleStride(u.track, game.accumulator, u.stride);
    const step = choreograph(u, guest.rotation.y, clock, game.accumulator, dt, !i);
    const move = updateCharacterPlacement(guest, { ...step, y: 0, dt, interpolated: true, reset: !i });
    updateCharacter(guest, { ...step, ...move, dt, support: () => 0 });
    guest.updateMatrixWorld(true);
    moveFork(fork, guest);
    const tip = fork.localToWorld(new THREE.Vector3(0, 0, 0.164));
    if (prior) assert.ok(tip.distanceTo(prior) < 0.014, 'continuous even at a portion change at ' + clock);
    prior = tip;
    assert.ok(still.position.equals(still.userData.home));
    const pose = u.motion.fork;
    if (!pose) continue;
    assert.equal(u.plan.meal.recipe, 'pasta');
    // The last 8 mm of the tines approach the animated lips, then come
    // back empty. Measure against the head bone after the lean and nod.
    if (pose.mouthful > 0.9 && !loaded) { loaded = true; bites++; }
    if (pose.lift > 0.9999) {
      assert.ok(p.copy(mouth).applyMatrix4(u.bones.head.matrixWorld).distanceTo(tip) < 0.01);
      if (pose.mouthful < 0.01) loaded = false;
    }
    if (i % 2) continue;
    const hand = u.bones.handR, axis = new THREE.Vector3(0, 0, -1).transformDirection(hand.matrixWorld);
    const forearm = hand.getWorldPosition(p).sub(new THREE.Vector3().setFromMatrixPosition(u.bones.forearmR.matrixWorld));
    assert.ok(THREE.MathUtils.radToDeg(forearm.angleTo(axis)) < 50, 'avoid a folded wrist at ' + clock);
    const toCover = fork.parent.matrixWorld.clone().invert().multiply(u.mesh.matrixWorld);
    const toFork = fork.matrixWorld.clone().invert().multiply(u.mesh.matrixWorld);
    let thumb = 1, index = 1;
    for (const j of indices) {
      u.mesh.getVertexPosition(j, p).applyMatrix4(toCover);
      if (Math.abs(p.x) < 0.47 && Math.abs(p.z) < 0.47) {
        assert.ok(p.y > -0.002 || p.y < -0.085, 'arms clear the table at ' + clock);
      }
      if (pose.grip < 0.99 || !(pinch.thumb.has(j) || pinch.index.has(j))) continue;
      u.mesh.getVertexPosition(j, p).applyMatrix4(toFork);
      const d = Math.hypot(p.x, p.y, Math.max(0, -0.0295 - p.z, p.z - 0.12));
      if (pinch.thumb.has(j)) thumb = Math.min(thumb, d);
      else index = Math.min(index, d);
    }
    if (pose.grip >= 0.99 && pose.hold > 0) {
      // The shaft is 14 x 9 mm. Both digits stay within 4 mm of its
      // corners, with at least one surface in contact on each sample.
      assert.ok(Math.max(thumb, index) < 0.012 && Math.min(thumb, index) < 0.0085, 'pinch at ' + clock);
      pinched++;
    }
  }
  assert.ok(pinched > 720);
  assert.equal(bites, 4);
  assert.equal(loaded, false);
  assert.equal(fork.userData.moved, false);
  assert.ok(fork.position.equals(fork.userData.home));
});

test('the thumb and index follow the handle without passing through the steel or linen', t => {
  const room = diningRoom(workbench(t));
  // These two boxes fit entirely inside the rounded handle and the flat
  // part of the linen. Test triangles so an edge crossing counts too.
  const V = THREE.Vector3;
  const steel = new THREE.Box3(new V(-0.0057, -0.0032, -0.025), new V(0.0057, 0.0032, 0.119));
  const cloth = new THREE.Box3(new V(-0.042, -0.015, -0.038), new V(0.042, -0.0065, 0.174));
  for (const compact of [false, true]) for (const detail of [false, true]) {
    const diner = createCharacter({ name: 'Avery', id: 'guest-102' }, false, detail);
    const { mesh, bones, skeleton, motion, disposeCharacter } = diner.userData;
    t.after(disposeCharacter);
    const table = new THREE.Group();
    table.position.z = 0.872;
    room.table(table, null, 5, compact ? [Math.PI, 0, Math.PI / 2, -Math.PI / 2] : [Math.PI, 0]);
    const fork = table.getObjectByName(forkName(Math.PI)), handle = fork.children[0];
    table.updateMatrixWorld(true);
    const rest = fork.matrixWorld.clone().invert();
    const surface = [], points = new Map(), faces = [];
    const { index, attributes: { position, skinIndex } } = mesh.geometry;
    const { thumb, index: finger } = gripFingers(mesh.geometry, 'R');
    for (let i = 0; i < position.count; i++) {
      const joint = skeleton.bones[skinIndex.getX(i)];
      if (joint === bones.handR || joint === bones.thumbR) points.set(i, new V());
    }
    for (let i = 0; i < index.count; i += 3) {
      const v = [0, 1, 2].map(j => points.get(index.getX(i + j)));
      if (v.every(Boolean)) faces.push(new THREE.Triangle(...v));
    }
    const shaft = handle.geometry.attributes.position, order = handle.geometry.index;
    for (let i = 0; i < (order?.count ?? shaft.count); i += 3) {
      const v = [0, 1, 2].map(j => {
        const k = order ? order.getX(i + j) : i + j;
        return new V().fromBufferAttribute(shaft, k).applyMatrix4(handle.matrix);
      });
      surface.push(new THREE.Triangle(...v));
    }
    assert.ok(faces.length > 200 && surface.length > 0);
    const transform = matrix => {
      const to = matrix.clone().multiply(mesh.matrixWorld);
      for (const [i, p] of points) mesh.getVertexPosition(i, p).applyMatrix4(to);
    };
    const near = new V();
    const contact = digit => [...digit].some(i => {
      const p = points.get(i);
      return Math.abs(p.x) < 0.009 && Math.abs(p.y) < 0.006 &&
        surface.some(face => face.closestPointToPoint(p, near).distanceTo(p) < 0.001);
    });
    const meal = { recipe: 'pasta', duration: 15, interval: 3.75, compact };
    for (const progress of [0.37, 0.398, 0.415, 0.44, 0.47, 0.49, 0.52, 0.66, 0.8, 0.95, 1.32, 1.72,
      2.54, 3.3, 14.6, 14.81, 14.86, 14.88, 14.89, 14.9, 14.94]) {
      const service = { clock: 49.25 + progress, progress, meal, action: 'eat' };
      updateCharacter(diner, { snap: true, seated: true, tableDistance: 0.872, service });
      moveFork(fork, diner);
      fork.updateMatrixWorld(true);
      transform(rest);
      assert.ok(!faces.some(face => cloth.intersectsTriangle(face)), 'linen at ' + progress);
      transform(fork.matrixWorld.clone().invert());
      assert.ok(!faces.some(face => steel.intersectsTriangle(face)), 'handle at ' + progress);
      if (motion.fork.hold > 0) assert.ok(contact(thumb) && contact(finger), 'both pads at ' + progress);
    }
  }
});
