import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, Group, Matrix4, Triangle, Vector3 } from 'three';
import { createCharacter, updateCharacter, updateCharacterPlacement } from '../src/characters.js';
import { diningRoom } from '../src/dining.js';
import { createGame, deserialize, serialize, tick } from '../src/engine.js';
import { chairInset, choreograph, sampleRoute, sampleStride, servicePlan } from '../src/serviceMotion.js';
import { workbench } from './fixtures/bench.js';
import { digits, gripFingers } from './fixtures/hand.js';

// Keep the real rounded post and upholstered rail in chair coordinates.
function backrest(t) {
  const chair = new Group(), faces = [];
  diningRoom(workbench(t)).chair(chair);
  chair.updateMatrixWorld(true);
  chair.traverse(part => {
    if (!part.isMesh) return;
    const { index, attributes: { position } } = part.geometry;
    const point = i => new Vector3().fromBufferAttribute(position, index?.getX(i) ?? i).applyMatrix4(part.matrixWorld);
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      const a = point(i), b = point(i + 1), c = point(i + 2);
      if (Math.max(a.y, b.y, c.y) > 0.87) faces.push(new Triangle(a, b, c));
    }
  });
  return faces;
}

function checkPads(mesh, fingers, rail, seat, slide) {
  const point = new Vector3(), nearest = new Vector3(), origin = new Vector3(seat.x, 0.1, seat.z);
  const up = new Vector3(0, 1, 0), yaw = Math.atan2(seat.fx, seat.fz);
  for (const [name, pad] of Object.entries(fingers)) {
    const touch = [...pad].some(i => {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).sub(origin).applyAxisAngle(up, -yaw);
      point.z -= chairInset - slide;
      // The thumb stays on the aisle face and the long fingers hook over it.
      if (name === 'thumb' ? point.z > -0.2 : point.z < -0.18) return false;
      return rail.some(face => face.closestPointToPoint(point, nearest).distanceTo(point) < 0.003);
    });
    assert.ok(touch, name + ' contacts the moving rail');
  }
}

test('the diner grips the rail through the pull and return, with no snap at the last route step', t => {
  const rail = backrest(t), dt = 1 / 120;
  const visits = [[5.5, 0, false], [19.75, 1, false], [41, 0, true], [7, 0, false, true]];
  for (const [start, index, leaving, timeout] of visits) {
    const game = createGame();
    tick(game, start);
    const guest = game.guests[index], actor = createCharacter(guest, false, Boolean(index)), u = actor.userData;
    t.after(() => u.disposeCharacter());
    if (timeout) {
      guest.patience = 0.9;
      for (const worker of game.staff) worker.priorities.serving = 'off';
    }
    u.stride = {};
    const last = {}, find = id => game.objects.find(o => o.id === id);
    let elapsed, slide = 0, fingers, held = 0;
    for (let i = 0; i < 3.6 / dt; i++) {
      if (i) tick(game, dt);
      const time = game.elapsed + game.accumulator;
      if (elapsed !== game.elapsed) {
        elapsed = game.elapsed;
        u.track = sampleRoute(u.track, guest, elapsed, !i);
        u.plan = servicePlan(game, guest, find);
        if (index) u.plan.seat.side = -1;
      }
      sampleStride(u.track, game.accumulator, u.stride, u.plan);
      const step = u.frame = choreograph(u, actor.rotation.y, time, game.accumulator, dt, !i);
      const move = updateCharacterPlacement(actor, { ...step, y: 0.1, dt, reset: !i, interpolated: true });
      updateCharacter(actor, { ...step, ...move, dt, support: () => 0.1 });
      const { chairGrip, chairSlide = 0, progress } = step.service;
      assert.ok(Math.abs(chairSlide - slide) < 1.5 * dt, 'continuous slide at ' + time);
      slide = chairSlide;
      if (timeout) assert.ok(!slide && !chairGrip && !step.seated, 'skip the pull when leaving before seating');
      const placing = leaving ? guest.state === 'leaving' && progress > 0.4 : guest.state === 'waiting' && progress < 0.7;
      if (placing && slide > 0.001 && slide < 0.196) {
        assert.equal(chairGrip?.weight, 1, 'grip before moving the rail');
        fingers ??= gripFingers(u.mesh.geometry, chairGrip.side);
        checkPads(u.mesh, fingers, rail, u.plan.seat, slide);
        held++;
      }
      for (const side of ['L', 'R']) {
        const hand = u.bones['hand' + side], forearm = u.bones['forearm' + side];
        const palm = u.palms[side].clone().applyMatrix4(hand.matrixWorld);
        if (chairGrip?.side === side) {
          const bend = forearm.getWorldDirection(new Vector3()).angleTo(hand.getWorldDirection(new Vector3()));
          const elbow = actor.worldToLocal(forearm.getWorldPosition(new Vector3()));
          assert.ok(bend < 0.88 && elbow.x * (side === 'L' ? -1 : 1) > 0.19, 'clear the ribs at ' + time);
          assert.ok(last[side].distanceTo(palm) < 7.5 * dt, 'smooth release at ' + time);
        }
        last[side] = palm;
      }
    }
    if (timeout) assert.equal(guest.state, 'leaving');
    else assert.ok(held > 20);
    assert.equal(slide, 0);
  }
});

function pose(actor, game, dt, reset) {
  const u = actor.userData, guest = game.guests[0];
  u.data = guest;
  u.track = sampleRoute(u.track, guest, game.elapsed, reset);
  u.plan = servicePlan(game, guest, id => game.objects.find(o => o.id === id));
  const fraction = game.accumulator, clock = game.elapsed + fraction;
  sampleStride(u.track, fraction, u.stride ??= {}, u.plan);
  const frame = u.frame = choreograph(u, actor.rotation.y, clock, fraction, dt, reset);
  const move = updateCharacterPlacement(actor, { ...frame, reset, y: 0.1, dt, interpolated: true });
  updateCharacter(actor, { ...frame, ...move, dt, support: () => 0.1 });
  return [frame.service.chairSlide, u.motion.seated, u.motion.hold?.fold ?? 0, u.motion.hold?.lift ?? 0];
}

test('the pull, sitting height and card follow visit time through a fractional save and reload', t => {
  const game = createGame();
  tick(game, 6.5);
  const actor = createCharacter(game.guests[0], false), loaded = createCharacter(game.guests[0], false);
  t.after(() => { actor.userData.disposeCharacter(); loaded.userData.disposeCharacter(); });
  const peaks = [0, 0, 0, 0];
  for (let i = 0; i <= 400; i++) {
    if (i) tick(game, 1 / 120);
    const live = pose(actor, game, 1 / 120, !i);
    if (i < 120 || i > 384 || i % 8) continue;
    const resumed = pose(loaded, deserialize(serialize(game)), 0, true);
    for (let j = 0; j < peaks.length; j++) {
      assert.ok(Math.abs(resumed[j] - live[j]) < 1e-8, 'same phase at tick ' + i);
      peaks[j] = Math.max(peaks[j], live[j]);
    }
  }
  assert.deepEqual(peaks, [0.197, 1, 0.31, 1]);
});

test('a reader left waiting lowers the card while waiting for service', t => {
  const game = createGame();
  for (const worker of game.staff) worker.priorities.serving = 'off';
  tick(game, 10.5);
  const diner = createCharacter(game.guests[0], false);
  t.after(() => diner.userData.disposeCharacter());
  assert.equal(pose(diner, game, 0, true)[3], 1);
  tick(game, 5);
  assert.equal(game.guests[0].state, 'waiting');
  assert.deepEqual(pose(diner, game, 0, true), [0, 1, 0, 0]);
});

test('diners shift forward before rising and withdraw both hands above the full table edge', t => {
  const dt = 1 / 120;
  const edge = new Box3(new Vector3(-0.474, 0.787, -0.474), new Vector3(0.474, 0.842, 0.474));
  for (const start of [42, 62]) {
    const game = createGame();
    tick(game, start / 2);
    tick(game, start / 2);
    const diner = createCharacter(game.guests[0], false, start === 62), u = diner.userData;
    t.after(() => u.disposeCharacter());
    const { index, attributes: { position, skinIndex } } = u.mesh.geometry;
    const hands = ['L', 'R'].map(side => {
      const { faces } = digits({ position: position.array, skinIndex: skinIndex.array, index: index.array }, side);
      const points = new Map();
      const skin = faces.map(face => new Triangle(...Array.from(face, i => {
        if (!points.has(i)) points.set(i, new Vector3());
        return points.get(i);
      })));
      return { points, skin, side };
    });
    let toTable, startHead, startHip;
    for (let i = 0; i <= 112; i++) {
      if (i) tick(game, dt);
      pose(diner, game, dt, !i);
      if (i < 60) continue;
      const { x, z, fx, fz } = u.plan.seat;
      toTable ??= new Matrix4().makeRotationY(Math.atan2(-fx, -fz)).setPosition(x + fx, 0.1, z + fz).invert();
      const point = bone => new Vector3().setFromMatrixPosition(u.bones[bone].matrixWorld).applyMatrix4(toTable);
      const head = point('head'), hip = point('thighL');
      startHead ??= head;
      startHip ??= hip;
      if (i === 67) {
        assert.ok(head.z < startHead.z - 0.03, 'transfer weight towards the table');
        assert.ok(Math.abs(hip.y - startHip.y) < 0.003, 'hips remain on cushion');
      }
      if (i === 108) assert.ok(hip.y > startHip.y + 0.22, 'standing clear of the seat');
      const local = toTable.clone().multiply(u.mesh.matrixWorld);
      for (const hand of hands) {
        const { points, skin, side } = hand, wrist = u.bones['hand' + side];
        for (const [j, p] of points) u.mesh.getVertexPosition(j, p).applyMatrix4(local);
        assert.ok(!skin.some(f => edge.intersectsTriangle(f)), 'no crossing at ' + i + side);
        const forearm = u.bones['forearm' + side].getWorldDirection(new Vector3());
        assert.ok(forearm.angleTo(wrist.getWorldDirection(new Vector3())) < 0.87);
        const palm = u.palms[side].clone().applyMatrix4(wrist.matrixWorld);
        if (hand.previous) assert.ok(hand.previous.distanceTo(palm) < 4 * dt);
        hand.previous = palm;
      }
    }
  }
});
