import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createGame, deserialize, dispatch, getSupplies, serialize, tick } from '../src/engine.js';
import { deliveryOffset, deliveryPose, passingPose, traffic } from '../src/traffic.js';
import { road } from '../src/neighborhood.js';
import { staticGeometry } from '../src/staticGeometry.js';
import { workbench } from './fixtures/bench.js';

function near(a, b, tolerance = 1e-6) {
  assert.ok(Math.abs(a - b) < tolerance, [a, b].join(' vs '));
}

function advance(game, seconds) {
  for (let t = 0; t < seconds; t += 45) tick(game, Math.min(seconds - t, 45));
  return game;
}

function street(t) {
  const scene = new THREE.Scene();
  const batch = staticGeometry(scene);
  t.after(() => batch.dispose());
  const shells = {}, wheels = {};
  const roadworks = traffic(workbench(t), {
    replace(name, groups) { return shells[name] = batch.replace(name, groups); },
    repeat(name, groups) { wheels[name] = groups.flat(); return batch.repeat(name, groups); },
  });
  return { ...roadworks, shells, wheels, scene };
}

test('the ingredient receipt, calendar rollover and stationary van agree to one fixed step', () => {
  const game = advance(createGame(), 134.75);
  const expected = getSupplies(game).deliveries.ingredient;
  assert.equal(expected.remainingSeconds, 0.25);
  assert.equal(expected.nextCost, 58);
  const before = deliveryPose(deliveryOffset(game));
  assert.equal(before.advance, 0);
  const cash = game.cash;
  tick(game, 0.25);
  assert.equal(game.cash, cash - expected.nextCost - 9, 'one ingredient bill plus the accrued payroll');
  assert.equal(game.supplies.ingredientNextDay, 20);
  assert.equal(deliveryOffset(game), 0);
  assert.equal(deliveryPose(deliveryOffset(game)).x, before.x);
  const reload = deserialize(serialize(game));
  assert.equal(deliveryOffset(reload), 0);
  assert.equal(getSupplies(reload).deliveries.ingredient.remainingSeconds, 150);
  advance(reload, 3);
  assert.ok(deliveryPose(deliveryOffset(reload)).x > before.x);
  advance(reload, 147);
  near(deliveryOffset(reload), 0);
  assert.equal(reload.supplies.ingredientNextDay, 30);
});

test('braking, curb approach and departure preserve direction, lane clearance and rolling distance at 30–240 Hz', () => {
  for (const rate of [30, 60, 144, 240]) {
    const start = deliveryPose(-12);
    let old = start, path = 0, lastSpeed = 7.15;
    for (let i = 1; i <= 24 * rate; i++) {
      const seconds = i / rate - 12;
      const p = deliveryPose(seconds);
      const step = Math.hypot(p.x - old.x, p.z - old.z);
      path += step;
      const speed = step * rate;
      assert.ok(p.x >= old.x && speed <= 7.153);
      assert.ok(Math.abs(speed - lastSpeed) * rate < 2.23);
      near(path, p.advance - start.advance, 0.00007);
      const side = Math.abs(Math.sin(p.yaw)) * 2.15 + Math.cos(p.yaw) * 1.03;
      assert.ok(p.z + side < -2.81 && p.z - side > -5.99);
      assert.ok(Math.abs(p.steer) < 0.04);
      assert.ok(passingPose(seconds + 135).z < p.z - side - 1.1);
      old = p; lastSpeed = speed;
    }
  }
});

test('receipt blocked for lack of cash stops at the same curb without conjuring ingredients', () => {
  const paid = createGame('empty');
  assert.ok(dispatch(paid, { type: 'FLOOR_STROKE', cells: [{ x: 8, z: 8 }], style: 'peach' }).ok);
  assert.ok(dispatch(paid, { type: 'PLACE', itemType: 'shelf', x: 8, z: 8, rotation: 0 }).ok);
  assert.ok(dispatch(paid, { type: 'INGREDIENT_BATCH', ingredientId: 'potato', quantity: 6 }).ok);
  const blocked = deserialize(serialize(paid));
  blocked.cash = 5;
  const prior = paid.cash;
  for (const g of [paid, blocked]) advance(g, 135);
  assert.equal(blocked.cash, 5);
  assert.equal(blocked.supplies.stocks.length, 0);
  assert.match(blocked.supplies.ingredientBlockedReason, /insufficient/);
  assert.equal(paid.cash, prior - 6);
  assert.equal(paid.supplies.stocks[0].quantity, 6);
  assert.deepEqual(deliveryPose(deliveryOffset(blocked)), deliveryPose(deliveryOffset(paid)));
  blocked.cash = 10;
  advance(blocked, 150);
  assert.equal(blocked.supplies.stocks[0].quantity, 6);
  assert.equal(blocked.supplies.ingredientBlockedReason, '');
});

test('real body, four wheel matrices, contact shadows and signals follow a paused and resumed delivery', t => {
  const s = street(t), game = advance(createGame(), 132);
  const van = s.shells.delivery, wheels = s.wheels['delivery-wheels'];
  const lamp = van.children.find(child => child.material.emissive.getHex() !== 0).material;
  s.sync(game, true);
  let lastSignal = 0, blinks = 0;
  const marks = [];
  const frame = () => {
    s.sync(game, false);
    s.draw(game, game.accumulator);
    s.scene.updateMatrixWorld(true);
    marks.length = 0;
    s.shade((...args) => marks.push(args));
    for (const wheel of wheels) {
      const p = wheel.getWorldPosition(new THREE.Vector3());
      near(p.y, road + 0.327);
      assert.ok(marks.some(([x, , z]) => Math.hypot(x - p.x, z - p.z) < 1e-6));
    }
    const signal = lamp.emissiveIntensity;
    if (!lastSignal && signal) blinks++;
    lastSignal = signal;
  };
  const turn = wheels[0].rotation.z;
  frame();
  assert.notEqual(turn, wheels[0].rotation.z);
  for (let i = 0; i < 180; i++) { tick(game, 1 / 60); frame(); }
  const paused = wheels.map(w => w.matrixWorld.clone());
  assert.ok(dispatch(game, { type: 'SPEED', speed: 0 }).ok);
  tick(game, 3);
  frame();
  assert.deepEqual(wheels.map(w => w.matrixWorld), paused);
  near(van.position.x, 5.3);
  assert.ok(dispatch(game, { type: 'SPEED', speed: 1 }).ok);
  for (let i = 0; i < 240; i++) { tick(game, 1 / 60); frame(); }
  assert.ok(blinks >= 7 && blinks <= 10);
  assert.equal(lastSignal, 0);
  assert.ok(van.position.x > 6);
  assert.notEqual(wheels[0].rotation.z, 0);
  advance(game, 16);
  s.sync(game, false);
  s.draw(game, game.accumulator);
  assert.equal(van.visible, false);
  assert.ok(s.scene.children.filter(group => group.children[0]?.isInstancedMesh).some(group => !group.visible));
});

test('a late order edit cannot teleport a vehicle and a disabled route drives through', t => {
  const s = street(t), game = advance(createGame(), 134);
  s.sync(game, true);
  s.draw(game, 0);
  const van = s.shells.delivery;
  const parked = van.position.clone();
  for (const ingredientId of Object.keys(game.supplies.ingredientBatches)) {
    assert.ok(dispatch(game, { type: 'INGREDIENT_BATCH', ingredientId, quantity: 0 }).ok);
  }
  tick(game, 0.3);
  s.sync(game, false);
  s.draw(game, game.accumulator);
  assert.deepEqual(van.position, parked);
  advance(game, 150);
  s.sync(game, false);
  s.draw(game, game.accumulator);
  assert.ok(van.position.x < parked.x - 3);
  near(van.position.z, -4.4);
  near(van.rotation.y, 0);
});
