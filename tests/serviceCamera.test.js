import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { createGame, dispatch, serialize, tick } from '../src/engine.js';
import { runnerRoute, runnerTiming, receivingRoute, runnerPose, runnerReceipt } from '../src/runner.js';
import { serviceCamera, serviceStories } from '../src/serviceCamera.js';
import { deliveryOffset, deliveryPose } from '../src/traffic.js';

function theatre(game, publish) {
  const director = serviceCamera(publish);
  director.layout(game);
  director.toggle(true);
  const map = () => new Map([...game.guests, ...game.staff].map(a =>
    [a.id, { position: { x: a.x + 0.5, y: 0.1, z: a.z + 0.5 }, userData: {} }]));
  function sample(visit, people = map(), aspect = 16 / 9) {
    const position = visit && runnerPose(visit.route, visit.t, visit.timing);
    const c = director.sample(game, visit, people, { position }, aspect);
    assert.ok(c.matrixWorld.elements.every(Number.isFinite));
    assert.ok(c.projectionMatrix.elements.every(Number.isFinite));
    assert.ok(c.position.y >= 0.2 && (c.position.y <= 2.6 || director.story.kind === 'room'));
    return c;
  }
  return { director, map, sample };
}

test('the lens follows one ticket through two handoffs at 30 and 240 Hz without mutating the simulation', () => {
  const landmarks = new Map([
    [9.2, ['order', 10.45, 1.22, 10.18]], [13.5, ['cook', 7.68, 1.089, 7.7]],
    [17.5, ['cook', 7.68, 1.089, 7.7]], [20.3, ['carry', 7.68, 1.089, 7.7]],
    [22.8, ['carry', 9.8, 1.1, 10.5]], [23, ['dine', 9.8, 1.1, 10.5]],
    [24.8, ['dine', 10.13, 1.31, 10.5]],
  ]);
  function project(hz) {
    const g = createGame();
    tick(g, 7.5);
    const { director, sample } = theatre(g), results = new Map();
    const id = g.guests[0].id;
    const pose = () => director.camera.position.clone();
    for (let i = 0; i <= 18 * hz; i++) {
      if (i) tick(g, 1 / hz);
      const t = 7.5 + i / hz;
      const before = pose();
      const camera = sample();
      assert.equal(director.story.id, id);
      // The order assignment, pickup and final placement each outlast
      // a simulation step. Do not jump to a one-frame reaction shot.
      if ((t > 9.5 && t < 10) || (t > 20 && t <= 20.25) || (t > 22.95 && t < 23.5)) {
        assert.ok(pose().distanceTo(before) < 0.08, 'Brief cut at ' + t);
      }
      if (!landmarks.has(t)) continue;
      const [kind, x, y, z] = landmarks.get(t);
      assert.equal(director.story.kind, kind);
      const p = new Vector3(x, y, z).project(camera);
      assert.ok(Math.abs(p.x) < 0.71 && Math.abs(p.y) < 0.68 && Math.abs(p.z) < 1, t + ' ' + p.toArray());
      results.set(t, p);
    }
    const control = createGame();
    tick(control, 25.5);
    // Accumulating 1 / 240 in binary leaves about 28 femtoseconds.
    assert.ok(Math.abs(g.accumulator - control.accumulator) < 1e-9);
    assert.equal(serialize({ ...g, accumulator: 0 }), serialize(control));
    return results;
  }
  const a = project(30), b = project(240);
  assert.equal(a.size, landmarks.size);
  assert.equal(b.size, landmarks.size);
  for (const [t, p] of a) assert.ok(p.distanceTo(b.get(t)) < 0.03, 'Landmark at ' + t);
});

test('a sit or an animated swivel cannot change the side of the order shot', () => {
  const game = createGame();
  tick(game, 7.5);
  const { map, sample } = theatre(game);
  const models = map();
  const initial = sample(null, models).position.clone();
  models.get(game.guests[0].id).position.z -= 0.4;
  models.get(game.staff[1].id).position.z += 1.4;
  assert.deepEqual(sample(null, models).position, initial);
});

test('picking, pinning, stepping and unpinning use live assignments and release a departing guest', () => {
  const game = createGame();
  tick(game, 25.5);
  let fixed = null, live, total;
  const { sample, director } = theatre(game, (active, s, lock, size) => {
    live = active; fixed = lock; total = size;
  });
  sample();
  assert.ok(live && total > 1);
  const primary = director.story.id;
  director.inspect();
  sample();
  assert.notEqual(director.story.id, primary);
  const first = game.guests[0];
  director.inspect(first.id);
  sample();
  director.pin();
  assert.ok(fixed);
  for (let i = 0; i < 60; i++) {
    tick(game, 0.25);
    sample();
    assert.equal(director.story.id, first.id);
  }
  tick(game, 6);
  sample();
  assert.notEqual(director.story.id, first.id);
  assert.equal(fixed, false);
  director.toggle(false);
  assert.equal(live, false);
});

test('disabled service and no staff lead to a real wait or an empty room', () => {
  const empty = createGame('empty');
  const camera = theatre(empty);
  assert.ok(camera.sample(null, undefined, 9 / 16).position.y > 4);
  assert.equal(camera.director.story.kind, 'room');
  const g = createGame();
  tick(g, 7.25);
  assert.ok(dispatch(g, { type: 'PRIORITY', id: g.staff[1].id, taskGroup: 'serving', priority: 'off' }).ok);
  tick(g, 6);
  const blocked = theatre(g);
  blocked.sample();
  assert.equal(blocked.director.story.caption, 'Reading the menu');
  assert.equal(g.orders.length, 0);
});

test('a manual orbit along the pass pulls in before the back wall without changing the ticket', () => {
  const g = createGame();
  tick(g, 13.5);
  const { director, sample } = theatre(g);
  const camera = sample();
  const arm = camera.position.clone().sub(director.focus);
  director.orbit(Math.PI - Math.atan2(arm.x, arm.z), 0);
  director.zoom(-1);
  sample();
  assert.ok(camera.position.z > 6.65);
  assert.ok(camera.position.z < 7.55);
  assert.equal(director.story.kind, 'cook');
  assert.ok(camera.fov > 36 && camera.fov <= 68);
});

test('receiving stays tied to the bill and avoids invented trips without scheduled ingredients', () => {
  for (const accepted of [false, true]) {
    const game = createGame();
    tick(game, 60); tick(game, 60);
    const route = receivingRoute(game, runnerRoute(game));
    const timing = runnerTiming(route);
    const { director, sample } = theatre(game);
    assert.ok(serviceStories(game, { t: 0, route }).every(s => s.id !== 'delivery'));
    const at = new Map();
    for (let i = 0; i <= 110; i++) {
      if (i) tick(game, 0.25);
      if (!accepted && game.elapsed === 133.75) game.cash = 3;
      const t = deliveryOffset(game), paid = runnerReceipt(game, t);
      const visit = { route, timing, t, accepted: paid, returning: t >= 0 && !paid, truck: deliveryPose(t, true, timing) };
      sample(visit);
      if (!i) director.pin();
      at.set(game.elapsed, director.story);
    }
    assert.equal(at.get(121.5).kind, 'van');
    assert.equal(at.get(127).kind, 'street');
    assert.equal(at.get(134.75).caption, 'Bringing in supplies');
    assert.equal(at.get(135).caption, accepted ? 'Delivery accepted' : 'Delivery declined');
    assert.equal(at.get(139).caption, accepted ? 'Back to the boulevard' : 'Returning the goods');
  }
});

test('the camera sees the first forkful past a busser crossing the aisle', () => {
  for (const hz of [30, 120, 240]) {
    const game = createGame();
    tick(game, 47.5);
    const { director, map, sample } = theatre(game);
    const busser = game.staff.find(p => p.name === 'Jordan');
    const diner = game.guests.find(p => p.name === 'Avery' && p.state === 'ordered');
    const people = map();
    let yaw, count = 0;
    for (let i = 0; i <= 4 * hz; i++) {
      if (i) tick(game, 1 / hz);
      for (const actor of [...game.staff, ...game.guests]) {
        const model = people.get(actor.id);
        if (!model) continue;
        const u = model.userData;
        if (u.tick !== game.elapsed) {
          u.tick = game.elapsed;
          u.from = u.to || model.position;
          u.to = { x: actor.x + 0.5, z: actor.z + 0.5 };
          u.data = actor;
        }
        const t = game.accumulator * 4;
        for (const k of ['x', 'z']) model.position[k] = (1 - t) * u.from[k] + t * u.to[k];
      }
      const lens = sample(null, people);
      if (i < 2.4 * hz) continue;
      assert.equal(director.story.guest, diner);
      const ray = lens.position.clone().sub(director.focus);
      const p = people.get(busser.id).position;
      const x = p.x - director.focus.x, z = p.z - director.focus.z;
      const u = Math.max(0, Math.min(1, (x * ray.x + z * ray.z) / (ray.x ** 2 + ray.z ** 2)));
      const distance = Math.hypot(x - ray.x * u, z - ray.z * u);
      assert.ok(distance > 0.36, 'blocked by ' + busser.name + ' at ' + (47.5 + i / hz));
      const a = Math.atan2(ray.x, ray.z);
      yaw ??= a;
      assert.ok(Math.abs(a - yaw) < 1e-6, 'hold the angle while the busser passes');
      count++;
    }
    assert.ok(count > hz);
  }
});
