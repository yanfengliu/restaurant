import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createCharacter, updateCharacter, updateCharacterPlacement } from '../src/characters.js';
import { createCuisine } from '../src/cuisine.js';
import { createGame, tick } from '../src/engine.js';
import { hotRing, panPlacement, pass, plateBurger } from '../src/kitchen.js';
import { workPan, setTurner } from '../src/cookMotion.js';
import { SKILLET, skillet } from '../src/skillet.js';
import { choreograph, sampleRoute, sampleStride, servicePlan } from '../src/serviceMotion.js';
import { createHearth, createUtensils } from '../src/serviceProps.js';
import { graspHandle, turner } from '../src/turner.js';
import { workbench } from './fixtures/bench.js';
import { digits } from './fixtures/hand.js';

test('the blade has a thin flat section, five open slots and a tang outside the food', t => {
  const tool = new THREE.Group();
  turner(tool, workbench(t));
  tool.rotation.x = 0.31;
  tool.updateMatrixWorld();
  const blade = tool.getObjectByName('turner-blade'), origin = blade.getWorldPosition(new THREE.Vector3());
  const box = new THREE.Box3().setFromObject(blade, true), size = box.getSize(new THREE.Vector3());
  assert.ok(size.x > 0.085 && size.x < 0.09);
  assert.ok(size.y > 0.002 && size.y < 0.003);
  assert.ok(Math.abs(origin.y - box.getCenter(new THREE.Vector3()).y) < 1e-7);
  for (let i = -5; i <= 5; i++) {
    const start = origin.clone().add(new THREE.Vector3(i * 0.0065, 0.01, 0));
    const ray = new THREE.Raycaster(start, new THREE.Vector3(0, -1, 0));
    assert.equal(ray.intersectObject(blade).length > 0, i % 2 !== 0);
  }
  for (const part of tool.children) if (part !== blade) {
    const bounds = new THREE.Box3().setFromObject(part, true);
    assert.ok(origin.z - bounds.max.z > 0.09, 'rise behind the meat');
  }
});

test('thumb and three fingertip pads meet both wooden grips on either side of the stove', t => {
  const kit = workbench(t), tool = new THREE.Group();
  turner(tool, kit);
  function surface(mesh, pivot) {
    mesh.updateMatrix();
    const { index, attributes: { position } } = mesh.geometry;
    const point = i => new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(i) : i)
      .applyMatrix4(mesh.matrix).sub(pivot);
    const faces = [];
    for (let j = 0; j < (index || position).count; j += 3) {
      faces.push(new THREE.Triangle(point(j), point(j + 1), point(j + 2)));
    }
    return faces;
  }
  const wood = {
    pan: surface(skillet(kit).grip.children[1], SKILLET.grip),
    tool: surface(tool.children[0], new THREE.Vector3()),
  };
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  for (const detail of [false, true]) {
    const actor = createCharacter({ name: 'Alex', role: 'chef' }, true, detail);
    const { mesh, disposeCharacter } = actor.userData;
    t.after(disposeCharacter);
    const { index, attributes: { position, skinIndex } } = mesh.geometry;
    for (const [x, z] of [[0, 1], [1, 0]]) {
      const { offset, yaw, flip } = panPlacement({ x: 0, z: 0 }, { x, z });
      const pose = { blade: new THREE.Vector3(), cover: new THREE.Vector3() };
      workPan(pose, offset, yaw, flip, 3.25, 0.018);
      setTurner(pose);
      actor.position.set(x, 0, z);
      actor.rotation.y = yaw + Math.PI;
      actor.updateMatrixWorld(true);
      updateCharacter(actor, { snap: true, service: { clock: 3.25, action: 'cook', flip, plating: pose } });
      for (const kind of ['pan', 'tool']) {
        const origin = kind === 'pan' ? pose.grip : pose.tool;
        const rotation = kind === 'pan' ? pose.gripRotation : pose.rotation;
        const { side } = graspHandle(kind, flip, origin, rotation);
        const local = new THREE.Matrix4().makeRotationFromQuaternion(rotation).setPosition(origin)
          .invert().multiply(mesh.matrixWorld);
        const { chains } = digits({ position: position.array, skinIndex: skinIndex.array, index: index.array }, side);
        let contacts = 0;
        for (const rows of chains) {
          let gap = Infinity;
          for (const row of rows.slice(-2)) for (const j of row) {
            mesh.getVertexPosition(j, p).applyMatrix4(local);
            for (const face of wood[kind]) gap = Math.min(gap, face.closestPointToPoint(p, q).distanceTo(p));
          }
          if (rows.length === 5) assert.ok(gap < 0.0005, kind + ' thumb gap ' + gap);
          if (gap < 0.0005) contacts++;
        }
        assert.ok(contacts >= 4, kind + ' pads in contact ' + contacts);
      }
    }
  }
});

test('the turner clears the opposite elbow as the other hand closes the burger', t => {
  const actor = createCharacter({ name: 'Alex', role: 'chef' }), u = actor.userData;
  t.after(() => u.disposeCharacter());
  const parts = createCuisine(workbench(t)).burgerParts(new THREE.Group());
  const plate = new THREE.Vector3().copy(pass), point = new THREE.Vector3();
  const palm = side => point.copy(u.palms[side]).applyMatrix4(u.bones['hand' + side].matrixWorld);
  const local = new THREE.Matrix4();
  const across = j => u.mesh.getVertexPosition(j, point).applyMatrix4(local).x;
  const { skinIndex } = u.mesh.geometry.attributes, arms = { L: [], R: [] };
  for (let i = 0; i < skinIndex.count; i++) {
    const name = u.skeleton.bones[skinIndex.getX(i)].name;
    if (/^(upperArm|forearm|hand)[LR]$/.test(name)) arms[name.at(-1)].push(i);
  }
  assert.ok(arms.L.length && arms.R.length);
  for (const [x, z] of [[0, 1], [1, 0]]) {
    const approach = panPlacement({ x: 0, z: 0 }, { x, z });
    const { yaw, flip, offset } = approach;
    actor.position.set(x, 0, z);
    actor.rotation.y = yaw + Math.PI;
    const pose = { blade: new THREE.Vector3(), cover: new THREE.Vector3() };
    for (let i = 0; i <= 2.35 * 60; i++) {
      const remaining = 2.35 - i / 60;
      plateBurger(parts, offset, plate, 0, remaining, pose, approach);
      updateCharacter(actor, { snap: !i, dt: 1 / 60, support: () => 0,
        service: { clock: 10 - remaining, action: 'cook', plating: pose, flip } });
      const hand = graspHandle('tool', flip, pose.tool, pose.rotation);
      assert.ok(palm(hand.side).distanceTo(hand.palm) < 0.001, 'turner grip');
      if (pose.fold === 1) assert.ok(palm(flip ? 'R' : 'L').distanceTo(pose.cover) < 0.001, 'crown');
      // Compare the skinned sleeves, forearms and fingers in the cook's frame.
      local.copy(actor.matrixWorld).invert().multiply(u.mesh.matrixWorld);
      let left = -Infinity, right = Infinity;
      for (const j of arms.L) left = Math.max(left, across(j));
      for (const j of arms.R) right = Math.min(right, across(j));
      assert.ok(right > left, 'crossed arms with ' + remaining + ' s left');
    }
  }
});

function shift(t, rate, startHeading) {
  const kit = workbench(t), scene = new THREE.Scene();
  const game = createGame();
  const pivot = startHeading !== undefined;
  tick(game, pivot ? 9.75 : 7.5);
  const chef = game.staff[0], actor = createCharacter(chef, true, rate === 120), u = actor.userData;
  if (pivot) actor.rotation.y = startHeading * Math.PI / 180;
  createUtensils(kit)(actor, true);
  u.stride = {};
  const data = game.objects.find(o => o.type === 'stove'), source = new THREE.Group();
  source.userData.data = data;
  source.position.set(data.x + 0.5, 0.1, data.z + 0.5);
  const objects = new Map([[data.id, source]]);
  const cuisine = createCuisine(kit);
  let patty;
  const hearth = createHearth(scene, { ...kit, ...cuisine, clearChildren: group => group.clear(),
    burgerParts(parent) {
      const parts = cuisine.burgerParts(parent);
      patty = parts[1];
      return parts;
    },
  });
  const blade = actor.getObjectByName('turner-blade');
  t.after(() => { hearth.dispose(); u.disposeCharacter(); });
  const previous = {}, dt = 1 / rate, tip = new THREE.Vector3();
  let stamp, cooking = 0, carrying = 0, readyTicks = 0, step = 0, angle = 0, gap = 0, speed = 0;
  for (let i = 0; i < (pivot ? 1.55 : 10.75) * rate; i++) {
    if (i) tick(game, dt);
    if (stamp !== game.elapsed) {
      stamp = game.elapsed;
      u.track = sampleRoute(u.track, chef, stamp);
      u.plan = servicePlan(game, chef, id => game.objects.find(o => o.id === id), () => null);
      hearth.update(game, objects, i === 0);
    }
    const time = game.elapsed + game.accumulator;
    hearth.draw(time);
    sampleStride(u.track, game.accumulator, u.stride, u.plan);
    const frame = choreograph(u, actor.rotation.y, time, game.accumulator, dt, i === 0);
    const place = updateCharacterPlacement(actor, { ...frame, y: 0.1, dt, interpolated: true, reset: i === 0 });
    const pose = hearth.pose(chef.id);
    frame.service.plating = pose;
    updateCharacter(actor, { ...place, dt, moving: place.moving && frame.moving, support: () => 0.1, service: frame.service });
    const ready = time >= 17.75 && time < 17.75 + 0.95 * dt;
    if (ready) {
      readyTicks++;
      assert.equal(game.orders[0].state, 'ready');
      assert.equal(pose, undefined);
    }
    const palms = {};
    for (const side of ['L', 'R']) {
      const hand = u.bones['hand' + side];
      const palm = palms[side] = u.palms[side].clone().applyMatrix4(hand.matrixWorld);
      if (previous[side] && time > 9.7) {
        const distance = previous[side].distanceTo(palm);
        if (ready) step = Math.max(step, distance);
        speed = Math.max(speed, rate * distance);
        const forearm = u.bones['forearm' + side].getWorldDirection(new THREE.Vector3());
        angle = Math.max(angle, hand.getWorldDirection(tip).angleTo(forearm) * 180 / Math.PI);
      }
      previous[side] = palm;
    }
    if (!pose?.tool || u.motion.actionWeight !== 1) continue;
    cooking++;
    const center = blade.getWorldPosition(tip);
    assert.ok(center.distanceTo(pose.blade) < 0.0001);
    const hand = graspHandle('tool', false, pose.tool, pose.rotation);
    gap = Math.max(gap, palms.R.distanceTo(hand.palm));
    if (!pose.fold) {
      const grip = graspHandle('pan', false, pose.grip, pose.gripRotation);
      gap = Math.max(gap, palms.L.distanceTo(grip.palm));
    } else if (pose.fold === 1) gap = Math.max(gap, palms.L.distanceTo(pose.cover));
    if (time >= 15.75 && time < 16.44) {
      carrying++;
      assert.ok(Math.hypot(center.x - patty.position.x, center.z - patty.position.z) < 0.0001);
      const bottom = patty.position.y + 0.031716;
      assert.ok(Math.abs(center.y + 0.0014 - bottom) < 0.0004, 'under the patty');
      assert.ok(center.y > 0.1 + hotRing.y + 0.048);
    }
  }
  if (pivot) {
    assert.ok(cooking >= rate * 0.46, 'settled within 0.84 s of receiving the ticket');
    assert.ok(speed < 4, 'no arm reversal during turn ' + speed);
  } else {
    assert.equal(readyTicks, 1);
    assert.ok(cooking > rate * 6 && carrying > rate * 0.6);
  }
  assert.ok(gap < 0.001, 'palm gap ' + gap);
  assert.ok(angle < 55, 'wrist bend ' + angle);
  assert.ok(step < 0.021, 'ready frame jump ' + step);
  assert.ok(speed < 5.5, 'palm speed ' + speed);
}

test('Alex closes the bun and steps back without snapping at the real ready tick', t => {
  for (const hz of [30, 120, 240]) shift(t, hz);
});

test('the chef faces the pan before lifting an arm, including after a half turn', t => {
  for (const heading of [-70, 0, 20]) shift(t, 120, heading);
});
