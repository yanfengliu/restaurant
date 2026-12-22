import test from 'node:test';
import { Group } from 'three';
import { updateCharacterPlacement } from '../src/characters.js';
import assert from 'node:assert/strict';
import { sampleRoute, sampleStride, passOnRight, separateWalkers, servicePlan, approachSeat } from '../src/serviceMotion.js';

function walker(x, z, endX, endZ, path = [{ x: 4, z: 4 }]) {
  const track = sampleRoute(undefined, { x, z, path }, 0);
  sampleRoute(track, { x: endX, z: endZ, path }, 0.25);
  return sampleStride(track, 0.125, {});
}
const offsets = (a) => [a.offsetX, a.offsetZ];

test('crossings share clearance symmetrically within this step, not across a future turn', () => {
  const a = walker(0, 0.2, 0.4, 0.2), b = walker(0.2, 0, 0.2, 0.4);
  const c = { ...a }, d = { ...b };
  passOnRight(a, b);
  passOnRight(d, c);
  assert.deepEqual(offsets(a), offsets(c));
  assert.deepEqual(offsets(b), offsets(d));
  assert.ok(Math.hypot(a.offsetX - b.offsetX, a.offsetZ - b.offsetZ) > 0.49);
  const short = walker(0, 0, 0.1, 0), turning = walker(0.5, -0.5, 0.5, -0.4);
  passOnRight(short, turning);
  assert.deepEqual(offsets(short), [0, 0]);
  assert.deepEqual(offsets(turning), [0, 0]);
});

test('a worker caught mid-pass gives space to the person using the counter', () => {
  const worker = walker(15, 8, 15, 8, []), queued = walker(15.1, 8, 15.1, 8);
  passOnRight(queued, worker);
  assert.deepEqual(offsets(worker), [0, 0]);
  assert.ok(queued.offsetX > 0.3 && queued.offsetZ === 0);
  const arriving = walker(0, 0.2, 0.4, 0.2, []), other = walker(0.2, 0, 0.2, 0.4);
  passOnRight(arriving, other);
  assert.deepEqual(offsets(arriving), [0, 0]);
});

test('a diner leaves the busser room without overriding a forced route or stepping into furniture', () => {
  const chair = { id: 'chair', type: 'chair', x: 10, z: 13 };
  const table = { id: 'table', type: 'table', x: 9, z: 13 };
  const diner = { x: 10, z: 13, state: 'leaving', timer: 0, tableId: table.id, seatId: chair.id, path: [{ x: 11, z: 13 }] };
  const busser = { task: 'machine-collect', taskTarget: table.id, x: 10, z: 12, path: [] };
  const game = { objects: [chair, table], staff: [busser], guests: [diner] };
  function exit(lane) {
    const plan = servicePlan(game, diner, id => game.objects.find(o => o.id === id));
    const u = { data: diner, plan, lane, stride: { x: 10.5, z: 13.5, offsetX: 0, offsetZ: 0 } };
    approachSeat(u, { heading: 0, service: {} }, 0, false);
    return u.exitSide;
  }
  assert.equal(exit(-1), 1);
  assert.equal(exit(null), 1);
  diner.path = [{ x: 10, z: 12 }];
  assert.equal(exit(1), -1);
  diner.path = [{ x: 11, z: 13 }];
  game.objects.push({ type: 'wall', x: 10, z: 14 });
  assert.equal(exit(-1), -1);
});


test('passing a worker serving a table uses the free shoulder regardless of iteration order', () => {
  for (const side of [-1, 1]) {
    for (const swap of [false, true]) {
      const guest = walker(0.42, 0, 0.05, 0);
      const worker = walker(0, 0, 0, 0, []);
      worker.reaching = { x: -0.2, z: 0.5 + side };
      if (swap) passOnRight(guest, worker);
      else passOnRight(worker, guest);
      assert.ok(guest.offsetZ * side < -0.3);
      assert.deepEqual(offsets(worker), [0, 0]);
    }
  }
});

function body(x, target, service = {}) {
  return {
    position: { x, z: 0 },
    userData: {
      data: { task: 'serving' }, stride: { x: target, z: 0, inTransit: true },
      plan: {}, frame: { x: target, z: 0, service },
    },
  };
}

test('a late turn opens space between moving bodies within their own lanes', () => {
  const a = body(1, 1.18), b = body(1.4, 1.22);
  separateWalkers([a, b]);
  assert.ok(b.userData.frame.x - a.userData.frame.x >= 0.4599);
  assert.ok(Math.abs(b.userData.frame.x - 1.22) <= 0.345);
  assert.equal(a.userData.frame.x + b.userData.frame.x, 2.4);
});

test('avoidance cannot pull someone off a chair, handoff, work surface or chair grip', () => {
  for (const service of [{ touch: 0.1 }, { chairGrip: {} }, { clearSeat: 0.4 }, { sitting: true }, { arriving: true }]) {
    const worker = body(0, 0, service);
    if (service.sitting) worker.userData.frame.seated = true;
    if (service.arriving) worker.userData.plan.arrival = { x: 0.6, z: 0.1 };
    const guest = body(0.32, 0.29);
    separateWalkers([worker, guest]);
    assert.equal(worker.userData.frame.x, 0);
    assert.ok(guest.userData.frame.x >= 0.459);
  }
});

test('a planted reversal takes the same time across display rates and does not delay a handoff', () => {
  for (const hz of [24, 60, 120, 240]) {
    const rig = new Group(), u = rig.userData;
    Object.assign(u, {
      motion: { initialized: true, walk: 1 }, carried: new Group(), isStaff: true,
      stride: { inTransit: true }, data: { task: 'serving' },
      frame: { moving: true, service: {} },
    });
    const step = x => updateCharacterPlacement(rig, { x, y: 0, z: 0, dt: 1 / hz, heading: 0, interpolated: true });
    step(1);
    const edge = rig.position.x;
    const frames = hz / 4;
    for (let i = 0; i < frames; i++) step(-1);
    assert.ok(Math.abs((edge - rig.position.x) - 2.75 * (0.25 - 0.08)) < 1e-7);
    u.frame.service.touch = 0.8;
    const floor = rig.position.x;
    step(1);
    assert.ok(Math.abs((rig.position.x - floor) * hz - 2.75) < 1e-7);
  }
});
