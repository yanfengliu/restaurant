import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, deserialize, dispatch, serialize, serviceFront, tick } from '../src/engine.js';
import { panPlacement } from '../src/kitchen.js';

function moveRange(game, x, z, rotation) {
  const range = game.objects.find(o => o.type === 'stove');
  const result = dispatch(game, { type: 'MOVE', id: range.id, x, z, rotation });
  assert.ok(result.ok, result.message);
  return range;
}

test('a wall range turns controls, pan and pass to the only aisle without overwriting the requested front', () => {
  const baseline = createGame();
  tick(baseline, 37);
  for (const rotation of [0, 90, 180, 270]) {
    const original = createGame();
    moveRange(original, 7, 7, rotation);
    tick(original, 13);
    const game = deserialize(serialize(original));
    const range = game.objects.find(o => o.type === 'stove');
    const front = serviceFront(game, range);
    assert.deepEqual(front, { rotation: 0, side: 8 * 24 + 7 });
    assert.equal(range.rotation, rotation);
    const pan = panPlacement({ ...range, rotation: front.rotation }, game.staff[0]);
    assert.equal(pan.yaw, 0);
    assert.equal(pan.flip, false);
    assert.equal(pan.offset.z, 0.218);
    tick(game, 24);
    for (const key of ['guests', 'orders', 'staff', 'supplies', 'cash']) assert.deepEqual(game[key], baseline[key]);
  }
});

test('a freestanding range is worked and collected from the selected side at all four rotations', () => {
  for (const [rotation, x, z] of [[0, 11, 12], [90, 12, 11], [180, 11, 10], [270, 10, 11]]) {
    const game = createGame(), range = moveRange(game, 11, 11, rotation);
    assert.deepEqual(serviceFront(game, range), { rotation, side: z * 24 + x });
    let cooked = false, collected = false;
    for (let step = 0; step < 160 && !collected; step++) {
      tick(game, 0.25);
      const meal = game.orders[0];
      if (!meal) continue;
      const cook = game.staff.find(s => s.id === meal.staffId);
      if (meal.state === 'cooking') {
        assert.deepEqual([cook.x, cook.z], [x, z]);
        cooked = true;
      }
      const server = game.staff.find(s => s.id === meal.waiterId);
      if (server?.task === 'serving') {
        assert.deepEqual([server.x, server.z], [x, z]);
        collected = true;
      }
    }
    assert.ok(cooked && collected);
  }
});

test('loading a cook on the old side of an island pauses the same ticket until they reach the controls', () => {
  const prior = createGame(), range = moveRange(prior, 11, 11, 180);
  tick(prior, 15);
  assert.equal(prior.orders[0].state, 'cooking');
  // Emulate a previous valid save in which a worker could choose any side.
  range.rotation = 0;
  const game = deserialize(serialize(prior));
  const meal = game.orders[0], cook = game.staff.find(s => s.id === meal.staffId);
  const { progress, wareId, id } = meal;
  tick(game, 0.25);
  assert.deepEqual(cook.path.at(-1), { x: 11, z: 12 });
  assert.equal(meal.progress, progress);
  for (let i = 0; i < 40 && meal.progress === progress; i++) tick(game, 0.25);
  assert.ok(meal.progress > progress);
  assert.deepEqual([cook.x, cook.z], [11, 12]);
  assert.deepEqual([meal.id, meal.wareId], [id, wareId]);
  assert.deepEqual(deserialize(serialize(game)).orders, game.orders);
});
