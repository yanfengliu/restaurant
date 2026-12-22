import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, deserialize, dispatch, serialize, tick } from '../src/engine.js';
import { deliveryOffset } from '../src/traffic.js';
import {
  runnerRoute,
  runnerRouteValid,
  sampleRunner,
  runnerTiming,
  runnerReceipt,
  distanceAt,
  receivingRoute,
  runnerPose,
  bayCycle,
} from '../src/runner.js';
import { build, layouts, inspect } from './fixtures/delivery.js';

function advance(game, seconds) {
  for (let t = 0; t < seconds; t += 45) tick(game, Math.min(seconds - t, 45));
}
function act(game, action) {
  const result = dispatch(game, action);
  assert.ok(result.ok, result.message);
}

test('one front approach from the van, through the pavement, outside the guest line', () => {
  const game = createGame(),
    before = serialize(game);
  const path = runnerRoute(game);
  assert.equal(path.doorId, game.objects.find(o => o.x === 11 && o.z === 6).id);
  assert.deepEqual(path.from, { x: 4.65, z: -2.36, dx: 0, dz: -1 });
  assert.ok(path.length > 14 && path.length < 15.5);
  const p = sampleRunner(path, 5);
  assert.ok(p.x > 7 && p.x < 9 && p.z === -0.5, 'public pavement remains outside the tree wells');
  assert.ok(Math.abs(path.to.x - 11.5) > 0.5 && path.to.z > 5.5 && path.to.z < 6);
  assert.ok(path.to.dx < 0 && path.to.dz > 0);
  assert.deepEqual(runnerRoute(deserialize(before)), path);
  assert.equal(serialize(game), before);
});

test('the cached route keeps both the courier and crate clear on remodeled plots', () => {
  const unroutable = ['empty', 'blocked', 'blockedEntry', 'trapped', 'toilet'];
  let tries = 0;
  for (const name of layouts) {
    const game = build(name);
    const path = receivingRoute(game, runnerRoute(game));
    if (unroutable.includes(name)) {
      assert.equal(path, null, name);
      continue;
    }
    assert.ok(path && runnerRouteValid(game, path), name);
    const report = inspect(game, path);
    for (const k of ['body', 'load', 'reverse']) assert.ok(report[k] > 0.245, name + ' ' + k);
    if (name.startsWith('outdoor')) assert.equal(path.doorId, null);
    if (name === 'west') assert.equal(path.target.x, 6);
    if (name === 'east') assert.equal(path.target.x, 17);
    if (name === 'gate') assert.equal(path.target.z, 1);
    const t = runnerTiming(path);
    assert.ok(t.park >= -52 && t.depart <= 52 && t.pickup > t.park && t.pickup < t.outbound);
    assert.ok(t.outbound < t.arrive && t.arrive < 0 && t.leave > 0 && t.home > t.leave && t.home < t.depart);
    tries++;
  }
  assert.equal(tries, 14);
});

test('a renovation invalidates the occupied lane but leaves unrelated work alone', () => {
  const game = createGame();
  const path = runnerRoute(game);
  act(game, { type: 'PLACE', itemType: 'plant', x: 4, z: 7 });
  assert.ok(runnerRouteValid(game, path));
  act(game, { type: 'PLACE', itemType: 'plant', x: 12, z: 4 });
  assert.ok(!runnerRouteValid(game, path));
  const alternate = runnerRoute(game);
  assert.ok(alternate && runnerRouteValid(game, alternate));
  act(game, { type: 'REMOVE', id: alternate.doorId });
  assert.ok(!runnerRouteValid(game, alternate));
});

test('arclength sampling keeps the same endpoints at each rate and does not overshoot', () => {
  const r = runnerRoute(createGame()),
    t = runnerTiming(r);
  for (const hz of [30, 60, 144, 240])
    for (const [start, end, speed, back] of [
      [t.outbound, t.arrive, 1.4, false],
      [t.leave, t.home, 1.62, true],
    ]) {
      let last = null,
        measured = 0;
      const point = {};
      for (let i = 0; i <= Math.ceil((end - start) * hz); i++) {
        const d = distanceAt(start + i / hz, start, end, r.length);
        assert.equal(sampleRunner(r, back ? r.length - d : d, point), point);
        assert.ok(Math.abs(Math.hypot(point.dx, point.dz) - 1) < 1e-8);
        if (last) {
          const step = Math.hypot(point.x - last.x, point.z - last.z);
          measured += step;
          assert.ok(step * hz < speed + 1e-6 && point.dx * last.dx + point.dz * last.dz > 0.97);
        }
        last = { ...point };
      }
      const target = back ? r.from : r.to;
      assert.ok(Math.abs(measured - r.length) < 0.01 && Math.hypot(last.x - target.x, last.z - target.z) < 1e-8);
    }
});

test('drop only for a paid shipment, with a declined, full, canceled and repeated visit', () => {
  const paid = createGame('empty');
  act(paid, { type: 'PLACE', itemType: 'shelf', x: 8, z: 8 });
  act(paid, { type: 'INGREDIENT_BATCH', ingredientId: 'potato', quantity: 12 });
  const failed = deserialize(serialize(paid)),
    canceled = deserialize(serialize(paid));
  failed.cash = 1;
  advance(paid, 134.75);
  assert.equal(deliveryOffset(paid), -0.25);
  assert.ok(!runnerReceipt(paid, deliveryOffset(paid)));
  act(paid, { type: 'SPEED', speed: 0 });
  tick(paid, 1);
  assert.equal(deliveryOffset(paid), -0.25);
  act(paid, { type: 'SPEED', speed: 1 });
  advance(paid, 0.25);
  assert.equal(deliveryOffset(paid), 0);
  assert.ok(runnerReceipt(paid, 0));
  assert.ok(runnerReceipt(deserialize(serialize(paid)), 0));
  assert.equal(paid.supplies.stocks[0].quantity, 12);
  advance(paid, 149.75);
  assert.ok(!runnerReceipt(paid, deliveryOffset(paid)));
  advance(paid, 0.25);
  assert.ok(!runnerReceipt(paid, deliveryOffset(paid)), 'full shelf does not count as a receipt');
  advance(failed, 135);
  assert.ok(!runnerReceipt(failed, 0));
  assert.equal(failed.supplies.stocks.length, 0);
  failed.cash = 20;
  advance(failed, 150);
  assert.ok(runnerReceipt(failed, 0));
  assert.equal(failed.supplies.stocks[0].quantity, 12);
  advance(canceled, 134);
  act(canceled, { type: 'INGREDIENT_BATCH', ingredientId: 'potato', quantity: 0 });
  advance(canceled, 1);
  assert.ok(!runnerReceipt(canceled, 0));
  assert.equal(canceled.supplies.stocks.length, 0);
});

test('a long public switchback beyond the dwell cap does not accelerate the courier', () => {
  const game = createGame('empty');
  act(game, { type: 'EXPAND' });
  act(game, { type: 'EXPAND' });
  for (let x = 0; x < 24; x++)
    for (let z = 0; z < 24; z++) {
      const rim = x === 0 || x === 23 || z === 23 || (z === 0 && x !== 1);
      const turn = [4, 8, 12, 16, 20].includes(z) && x !== (z % 8 ? 22 : 1);
      if (rim || turn) act(game, { type: 'PLACE', itemType: 'wall', x, z });
    }
  act(game, { type: 'PLACE', itemType: 'shelf', x: 2, z: 22 });
  act(game, { type: 'INGREDIENT_BATCH', ingredientId: 'potato', quantity: 6 });
  const checked = deserialize(serialize(game));
  assert.equal(runnerRoute(checked), null);
  advance(checked, 135);
  assert.equal(checked.supplies.stocks[0].quantity, 6);
});

test('the complete visit includes the bench and synchronized bay in both directions', () => {
  const game = createGame();
  const route = receivingRoute(game, runnerRoute(game));
  assert.ok(route.dock);
  const timing = runnerTiming(route);
  const { park, depart, pickup, home } = timing;
  for (const hz of [30, 60, 144, 240]) {
    let previous,
      longest = 0,
      open = 0;
    const start = Math.floor(park - 7),
      end = Math.ceil(depart + 7);
    for (let frame = start * hz; frame <= end * hz; frame++) {
      const t = frame / hz;
      const pose = runnerPose(route, t, timing);
      const { x, z, yaw } = pose;
      assert.ok(Number.isFinite(x + z + yaw));
      if (previous) {
        longest = Math.max(longest, Math.hypot(x - previous.x, z - previous.z) * hz);
        assert.ok(Math.abs(Math.sin((previous.yaw - yaw) * 0.5)) * hz < 5.3, 'abrupt pivot at ' + t);
      } else assert.equal(pose.seat, 1);
      for (const failed of [false, true]) {
        const bay = bayCycle(t, timing, failed);
        assert.ok(!bay.extend || bay.open === 1, 'tray strikes hatch');
        if (t < park || t > depart) assert.equal(bay.open, 0);
        if (bay.open && failed) open++;
      }
      previous = pose;
    }
    assert.equal(previous.seat, 1);
    assert.ok(longest <= 1.72 && longest > 1.6, 'speed ' + longest);
    assert.ok(open / hz > 5.3);
  }
  assert.equal(bayCycle(pickup, timing, false).extend, 1);
  assert.equal(bayCycle(home, timing, true).extend, 1);
  assert.equal(bayCycle(home, timing, false).open, 0);
  assert.equal(runnerPose(route, 0, timing).x, route.dock.x);
  assert.equal(receivingRoute(build('narrow'), runnerRoute(build('narrow'))).dock, undefined);
});
