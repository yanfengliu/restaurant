import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Vector3 } from 'three';
import { createCharacter, updateCharacter, updateCharacterPlacement } from '../src/characters.js';
import { burgerPose } from '../src/cuisine.js';
import { chairInset, choreograph, mealCycle, passOnRight, placeSetting, sampleRoute, sampleStride, servicePlan } from '../src/serviceMotion.js';
import { createGame, tick, dispatch, serialize, deserialize } from '../src/engine.js';

test('route samples use fixed endpoints, preserve corners, and reconcile loads and edits', () => {
  const data = { x: 5, z: 2 };
  let path = sampleRoute(undefined, data, 2);
  data.x = 5.4;
  sampleRoute(path, data, 2.25);
  // Mutating the next authoritative position must not move the sampled leg.
  data.z = 7;
  const half = sampleStride(path, 0.125, {});
  assert.equal(half.x, 5.7); assert.equal(half.z, 2.5);
  assert.equal(sampleStride(path, 0.25, {}).x, 5.9);
  path = sampleRoute(path, data, 2.25);
  assert.equal(sampleStride(path, 0, {}).z, 7.5);
  path = sampleRoute(path, { x: 0, z: 0 }, 0, true);
  assert.equal(sampleStride(path, 0, {}).moving, false);
});

test('opposing walkers use separate sides and a stopped actor retains the assigned position', () => {
  const stride = dz => ({ x: 0, z: 0, dx: 0, dz, moving: Boolean(dz), offsetX: 0, offsetZ: 0 });
  const a = stride(1), b = stride(-1);
  passOnRight(a, b);
  assert.ok(a.offsetX - b.offsetX > 0.5);
  assert.equal(a.offsetZ + b.offsetZ, 0);
  const still = stride(0), c = stride(1);
  passOnRight(still, c);
  assert.equal(still.offsetX, 0);
  assert.ok(c.offsetX > 0.3);
});

test('the same place setting stays between the table centre and each diner at all four rotations', () => {
  const table = { x: 7, z: 3 };
  for (const [x, z] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const p = placeSetting({ x: table.x + x, z: table.z + z }, table);
    assert.deepEqual(p.toArray(), [0.27 * x, 0.845, 0.27 * z]);
  }
});

// The palm no longer targets the rim. Verify contact with the skinned,
// curled fingers themselves. These are the 90% ceramic profiles at the
// table, including the 11 mm floor on the shallower plate.
function checkGrip(u, center, bowl, clock) {
  const height = bowl ? 0.0855 : 0.0252;
  const radius = bowl ? 0.1566 : 0.1593;
  const { skinIndex, position } = u.mesh.geometry.attributes;
  const finger = u.skeleton.bones.indexOf(u.bones.handR);
  const v = new Vector3();
  let gap = Infinity, near = 0;
  for (let j = 0; j < position.count; j++) {
    if (skinIndex.getX(j) !== finger || position.getY(j) > 0.82) continue;
    u.mesh.getVertexPosition(j, v).applyMatrix4(u.mesh.matrixWorld).sub(center);
    const r = Math.hypot(v.x, v.z);
    assert.ok(v.y > -0.003, 'fingers above the support at ' + clock);
    if (v.y > 0.011) assert.ok(r > 0.124, 'hand outside the well at ' + clock);
    const d = Math.hypot(r - radius, v.y - height);
    if (d < 0.017) near++;
    gap = Math.min(gap, d);
  }
  assert.ok(gap < 0.006 && near >= 3, 'fingertips on the ceramic rim at ' + clock + ', gap ' + gap);
}

function trace(rate) {
  const game = createGame();
  tick(game, 17);
  const sam = game.staff.find(s => s.name === 'Sam');
  const group = createCharacter(sam), u = group.userData;
  const prop = new Group(), support = () => 0.1;
  const find = id => game.objects.find(item => item.id === id);
  const source = new Vector3(7.68, 1.05, 7.7), table = new Vector3(9.77, 0.945, 10.5);
  u.stride = {};
  const checks = [];
  let lastStep, previous, carrying = false, transfers = 0;
  try {
    for (let i = 0; i <= rate * 6.25; i++) {
      if (i) tick(game, 1 / rate);
      const clock = game.elapsed + game.accumulator;
      if (lastStep !== game.elapsed) {
        lastStep = game.elapsed;
        u.track = sampleRoute(u.track, sam, lastStep);
        u.plan = servicePlan(game, sam, find, () => source.clone().add(new Vector3(0, -0.1, 0)));
        if (sam.task === 'serving') u.carried.add(prop);
        else u.carried.clear();
      }
      sampleStride(u.track, game.accumulator, u.stride);
      const plan = choreograph(u, group.rotation.y, clock, game.accumulator, 1 / rate, i === 0);
      const move = updateCharacterPlacement(group, { ...plan, dt: 1 / rate, interpolated: true, y: 0.1, reset: i === 0 });
      updateCharacter(group, { ...move, ...plan, dt: 1 / rate, support });
      const held = sam.task === 'serving';
      const plate = held ? u.carried.getWorldPosition(new Vector3()) : clock < 20.25 ? source : table;
      if (held !== carrying) {
        // Under half the 26 mm palm-to-ware offset, including one display
        // sample of the outgoing lift at the coarsest replay rate.
        assert.ok(plate.distanceTo(previous) < 0.013, 'continuous transfer at ' + clock + ' s, ' + rate + ' Hz');
        transfers++;
      }
      if (held) {
        const up = new Vector3(0, 1, 0).transformDirection(u.carried.matrixWorld);
        assert.ok(up.y > 0.99999);
        const palm = u.palms.R.clone().applyMatrix4(u.bones.handR.matrixWorld);
        const grip = palm.sub(plate);
        if (u.motion.rim < 1e-5) assert.ok(grip.distanceTo(new Vector3(0, -0.026, 0)) < 0.00001);
        if (clock >= 22.933 || clock < 20.3) {
          checkGrip(u, plate, false, clock);
        }
        if (clock > 21 && clock < 22.4) {
          const left = u.palms.L.clone().applyMatrix4(u.bones.handL.matrixWorld);
          const rim = left.clone().sub(plate);
          // The serving plate has a radius of 0.16 m. Require a second
          // grip underneath that rim, clear of the central supporting hand.
          assert.ok(Math.hypot(rim.x, rim.z) > 0.115 && Math.hypot(rim.x, rim.z) < 0.168);
          assert.ok(rim.y > -0.048 && rim.y <= 0.002);
        }
        if (clock > 22) {
          const diner = new Vector3(10.5, 1.34, 10.5);
          // Clear a 14 cm head and a 16 cm plate, with a small margin for hair.
          assert.ok(plate.distanceTo(diner) > 0.34, 'dish passes clear of the diner');
        }
      }
      if (previous) assert.ok(plate.distanceTo(previous) * rate < 5, 'bounded carrying pivot at ' + clock);
      if (i % (rate / 2) === 0) checks.push(plate.toArray());
      previous = plate;
      carrying = held;
    }
    assert.equal(transfers, 2);
    return checks;
  } finally { u.disposeCharacter(); }
}

test('the burger travels from burner to table once on a level palm at 30, 60, 144 and 240 Hz', () => {
  const reference = trace(240);
  for (const rate of [30, 60, 144]) {
    const samples = trace(rate);
    assert.equal(samples.length, reference.length);
    samples.forEach((point, i) => {
      const difference = new Vector3(...point).distanceTo(new Vector3(...reference[i]));
      // One frame of motion at 30 Hz on the fastest 5 m/s carrying pivot.
      assert.ok(difference < 5 / 30, rate + ' Hz, sample ' + i + ', difference ' + difference);
    });
  }
});

test('single step advances one service beat only while paused and retains the fractional clock', () => {
  const game = createGame();
  tick(game, 20.0625);
  const normal = deserialize(serialize(game));
  assert.equal(dispatch(game, { type: 'STEP' }).ok, false);
  assert.equal(game.elapsed, 20);
  dispatch(game, { type: 'SPEED', speed: 0 });
  for (let i = 0; i < 12; i++) {
    tick(normal, 0.25);
    assert.equal(dispatch(game, { type: 'STEP' }).ok, true);
    assert.equal(game.speed, 0);
    assert.equal(game.accumulator, 0.0625);
    assert.deepEqual({ ...game, speed: 1 }, normal);
  }
  assert.equal(game.guests[0].state, 'eating');
});

test('the elbows retain their outer contour through the sandwich lift and bite', () => {
  const game = createGame();
  tick(game, 23);
  const guest = game.guests[0];
  for (const detail of [false, true]) {
    const diner = createCharacter(guest, false, detail);
    const { mesh, bones } = diner.userData, { position } = mesh.geometry.attributes;
    try {
      for (const progress of [1.27, 1.68]) {
        const meal = mealCycle({ ...guest, timer: Math.floor(progress * 4) / 4 });
        updateCharacter(diner, { snap: true, seated: true, tableDistance: 1 - chairInset,
          service: { clock: 23 + progress, progress, meal, action: 'sandwich' } });
        for (const side of ['L', 'R']) {
          const joint = name => bones[name + side].getWorldPosition(new Vector3());
          const elbow = joint('forearm'), sign = side === 'L' ? -1 : 1;
          // Measure the posed surface along the outside bisector of the bend.
          const out = elbow.clone().sub(joint('upperArm')).normalize()
            .add(elbow.clone().sub(joint('hand')).normalize()).normalize();
          const point = new Vector3();
          let depth = -Infinity;
          for (let i = 0; i < position.count; i++) {
            if (sign * position.getX(i) < 0.22 || position.getY(i) < 1.025 || position.getY(i) > 1.113) continue;
            mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).sub(elbow);
            depth = Math.max(depth, point.dot(out));
          }
          // Bare elbows have a bind radius of 53 mm. Allow for a thicker sleeve.
          assert.ok(depth > 0.035 && depth < 0.072, side + ' elbow depth ' + depth + ' at ' + progress);
        }
      }
    } finally { diner.userData.disposeCharacter(); }
  }
});

test('a diner holds the sandwich with both palms and returns it to the same plate between bites', () => {
  const game = createGame();
  tick(game, 23);
  const guest = game.guests[0], diner = createCharacter(guest, false), u = diner.userData;
  const plan = servicePlan(game, guest, id => game.objects.find(o => o.id === id));
  assert.equal(plan.action, 'sandwich');
  assert.equal(plan.meal.portion, 3);
  const plate = new Vector3(0, 0.845, 0.73 - chairInset);
  const portions = new Set();
  try {
    for (let progress = 0; progress < guest.mealTime; progress += 1 / 60) {
      const meal = mealCycle({ ...guest, timer: Math.floor(progress * 4) / 4 });
      const food = burgerPose(meal.bites, meal.totalBites);
      if (food) plate.y = 0.845 + food.center.y * 0.9;
      portions.add(meal.portion);
      updateCharacter(diner, { dt: 1 / 60, snap: !progress, seated: true, tableDistance: 1 - chairInset,
        service: { clock: 23 + progress, progress, meal, action: 'sandwich' } });
      const { bite, sandwich } = u.motion;
      if (bite === 0 && food) assert.ok(sandwich.distanceTo(plate) < 1e-6);
      if (!food) {
        const phase = (progress % meal.interval) / meal.interval;
        if (phase > 0.85) assert.equal(u.motion.hold.grip, 0);
      } else if (bite > 0.99) {
        assert.ok(sandwich.y > 1.15 && sandwich.z < 0.54, 'lift toward face');
        for (const side of ['L', 'R']) {
          const palm = u.palms[side].clone().applyMatrix4(u.bones['hand' + side].matrixWorld);
          const { hold } = u.motion;
          const target = side === 'L' ? hold.left.palm : hold.right.palm;
          const expected = target.clone().applyQuaternion(hold.tilt).add(hold.anchor);
          assert.ok(palm.distanceTo(expected) < 0.001, 'follow the surviving edges');
          const elbow = u.bones['forearm' + side].getWorldPosition(new Vector3());
          assert.ok(elbow.y < 1.11 && elbow.y < sandwich.y - 0.06, 'arms clear the face');
          const wrist = u.bones['hand' + side].getWorldDirection(new Vector3());
          const axis = u.bones['forearm' + side].getWorldDirection(new Vector3());
          assert.ok(wrist.angleTo(axis) < Math.PI / 3, 'no folded wrist');
        }
      }
    }
    assert.deepEqual([...portions], [3, 2, 1]);
  } finally { u.disposeCharacter(); }
});

test('the opening diner rounds the chair rail, sits, clears the plate and leaves without a split step', () => {
  const game = createGame();
  tick(game, 5.5);
  const guest = game.guests[0], actor = createCharacter(guest, false), u = actor.userData;
  u.stride = {};
  const support = () => 0.1;
  let last, entered = false, withdrew = false, left = false;
  const foot = new Vector3();
  try {
    for (let i = 0; i < 39 * 60; i++) {
      if (i) tick(game, 1 / 60);
      const now = game.elapsed + game.accumulator;
      if (game.elapsed !== last) {
        last = game.elapsed;
        u.track = sampleRoute(u.track, guest, last);
        u.plan = servicePlan(game, guest, id => game.objects.find(o => o.id === id));
      }
      sampleStride(u.track, game.accumulator, u.stride);
      const p = choreograph(u, actor.rotation.y, now, game.accumulator, 1 / 60, i === 0);
      const move = updateCharacterPlacement(actor, { ...p, dt: 1 / 60, y: 0.1, reset: !i, interpolated: true });
      updateCharacter(actor, { ...p, ...move, support, dt: 1 / 60 });
      const lateral = actor.position.z - 10.5;
      const rear = actor.position.x - (10.5 - chairInset + (p.service.chairSlide || 0));
      // Rear stiles at +/-0.238, back rail at 0.18-0.24. Allow 16 cm
      // torso radius outside each stile while crossing the rail.
      if (rear > 0.17 && rear < 0.25) {
        assert.ok(Math.abs(lateral) > 0.398, 'clear chair back at ' + now);
        if (now < 10) entered = true;
        if (now > 42) left = true;
      }
      if (now >= 9 && now < 42.5) {
        assert.ok(Math.abs(lateral) + Math.abs(rear) < 1e-5);
        assert.ok(u.motion.seated > 0.999);
      }
      const separation = foot.setFromMatrixPosition(u.feet[0].matrixWorld)
        .distanceTo(new Vector3().setFromMatrixPosition(u.feet[1].matrixWorld));
      assert.ok(separation < 0.75, 'keep ankles within one leg length at ' + now);
      if (now >= 22.93 && now < 23) {
        for (const side of ['L', 'R']) {
          const palm = u.palms[side].clone().applyMatrix4(u.bones['hand' + side].matrixWorld);
          assert.ok(palm.distanceTo(new Vector3(9.77, 0.945, 10.5)) > 0.27);
        }
        withdrew = true;
      }
    }
    assert.ok(entered && withdrew && left);
  } finally { u.disposeCharacter(); }
});


test('the second diner steps in front of the cushion before taking weight and sliding toward the table', () => {
  const game = createGame();
  tick(game, 20.25);
  const guest = game.guests[1], actor = createCharacter(guest, false), u = actor.userData;
  const position = u.mesh.geometry.attributes.position;
  const point = new Vector3();
  u.stride = {};
  let last, drewChair = false, returned = false, lowest = Infinity;
  try {
    for (let i = 0; i <= 180; i++) {
      if (i) tick(game, 1 / 60);
      const now = game.elapsed + game.accumulator;
      if (last !== game.elapsed) {
        last = game.elapsed;
        u.track = sampleRoute(u.track, guest, last);
        u.plan = servicePlan(game, guest, id => game.objects.find(o => o.id === id));
      }
      sampleStride(u.track, game.accumulator, u.stride);
      const p = choreograph(u, actor.rotation.y, now, game.accumulator, 1 / 60, !i);
      const move = updateCharacterPlacement(actor, { ...p, dt: 1 / 60, y: 0.1, reset: !i, interpolated: true });
      updateCharacter(actor, { ...p, ...move, support: () => 0.1, dt: 1 / 60 });
      const slide = p.service.chairSlide || 0;
      if (slide > 0.19 && !p.seated) drewChair = true;
      if (drewChair && !slide && p.seated) returned = true;
      if (now < 21.3 || i % 2) continue;
      // Sample the posed triangle corners, not just the origin of the rig.
      // Stay outside the timber beneath the upholstery, allowing up to
      // 3 cm compression when the diner finally takes their seat.
      for (let j = 0; j < position.count; j++) {
        point.fromBufferAttribute(position, j);
        u.mesh.applyBoneTransform(j, point).applyMatrix4(u.mesh.matrixWorld);
        const front = point.x - (12.5 + chairInset - slide), side = point.z - 10.5;
        if (Math.abs(side) > 0.219 || front < -0.219 || front > 0.16 || point.y < 0.34) continue;
        assert.ok(point.y > 0.54, 'clears the frame at ' + now);
        if (now > 23 && front < 0.07) lowest = Math.min(lowest, point.y - 0.1);
      }
    }
    assert.ok(drewChair && returned);
    assert.ok(Math.abs(lowest - 0.473) < 0.015, 'rear thigh rests on cushion');
  } finally { u.disposeCharacter(); }
});


test('at a full table the porter clears the near and far covers without crossing the tabletop', t => {
  const game = createGame();
  const act = a => assert.equal(dispatch(game, a).ok, true);
  for (const x of [12, 13]) {
    const counter = game.objects.find(o => o.x === x && o.z === 8);
    act({ type: 'MOVE', id: counter.id, x: 16, z: x - 2, rotation: 270 });
  }
  for (const x of [9, 13]) for (const z of [9, 11, 12, 14]) {
    act({ type: 'PLACE', itemType: 'chair', x, z, rotation: [9, 12].includes(z) ? 0 : 180 });
  }
  const object = id => game.objects.find(o => o.id === id);
  const dt = 1 / 120;
  for (const [dining, transfer, id] of [[41.5, 46.25, 'ware-83'], [103.5, 114.25, 'ware-93']]) {
    tick(game, dining - game.elapsed);
    const diner = game.guests.find(g => g.wareId === id);
    const table = object(diner.tableId);
    const resting = placeSetting(object(diner.seatId), table).add(new Vector3(table.x + 0.5, 0, table.z + 0.5));
    tick(game, transfer - 1.5 - game.elapsed);
    const porter = game.staff.find(staff => staff.name === 'Jordan');
    const group = createCharacter(porter), u = group.userData;
    t.after(() => u.disposeCharacter());
    const held = new Group(), v = new Vector3();
    u.stride = {};
    const position = u.mesh.geometry.attributes.position;
    let step, checked = false;
    for (let i = 0; i <= 240; i++) {
      if (i) tick(game, dt);
      const clock = game.elapsed + game.accumulator;
      if (game.elapsed !== step) {
        step = game.elapsed;
        u.track = sampleRoute(u.track, porter, step);
        u.plan = servicePlan(game, porter, object, ware => ware === id ? resting.clone() : null);
        if (porter.task === 'machine-load') u.carried.add(held);
      }
      sampleStride(u.track, game.accumulator, u.stride);
      const plan = choreograph(u, group.rotation.y, clock, game.accumulator, dt, i === 0);
      const move = updateCharacterPlacement(group, { ...plan, y: 0, dt, reset: i === 0, interpolated: true });
      updateCharacter(group, { ...move, moving: move.moving && plan.moving, service: plan.service, dt, support: () => 0 });
      if (Math.abs(clock - transfer) < 1e-6) {
        assert.equal(porter.task, 'machine-load');
        assert.equal(porter.wareId, id);
        const delta = u.carried.getWorldPosition(v).distanceTo(resting);
        assert.ok(delta < 0.01, 'centimetre limit at ' + clock + ', got ' + delta);
        checkGrip(u, v, game.supplies.ware.find(ware => ware.id === id).type === 'bowl', clock);
        checked = true;
      }
      if (Math.abs(clock - transfer) > 0.41) continue;
      // The 948 mm top is rounded at its perimeter. Inspect inside the
      // fillet, allowing two millimetres of contact with the finish.
      for (let j = 0; j < position.count; j++) {
        u.mesh.getVertexPosition(j, v).applyMatrix4(u.mesh.matrixWorld);
        if (v.y < 0.79 || v.y > 0.84) continue;
        const x = Math.abs(v.x - table.x - 0.5), z = Math.abs(v.z - table.z - 0.5);
        if (Math.hypot(Math.max(0, x - 0.395), Math.max(0, z - 0.395)) < 0.071) {
          assert.fail('clipped top at ' + clock + ' by ' + v.toArray());
        }
      }
    }
    assert.equal(checked, true);
  }
});
