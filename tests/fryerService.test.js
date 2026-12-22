import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, deserialize, dispatch, serviceFront, serialize, tick } from '../src/engine.js';
import { potatoLunch } from './fixtures/fries.js';

test('a free cabinet can point the handle into any of the four aisles', () => {
  for (const [rotation, x, z] of [[0, 11, 12], [90, 12, 11], [180, 11, 10], [270, 10, 11]]) {
    const game = createGame();
    for (const itemType of ['counter', 'fryer']) {
      const placed = dispatch(game, { type: 'PLACE', x: 11, z: 11, itemType, rotation });
      assert.ok(placed.ok, placed.message);
    }
    assert.deepEqual(serviceFront(game, game.objects.at(-1)), { rotation, side: z * 24 + x });
  }
});

test('cook and waiter use the handle side, including when a neighboring cabinet blocks it', () => {
  for (const [rotation, facing, x, z] of [[0, 0, 12, 9], [90, 180, 12, 7], [180, 180, 12, 7], [270, 270, 11, 8]]) {
    const game = potatoLunch(rotation);
    tick(game, 16);
    const loaded = deserialize(serialize(game));
    const item = loaded.objects.find(o => o.type === 'fryer');
    assert.equal(item.rotation, rotation);
    assert.equal(serviceFront(loaded, item).rotation, facing);
    assert.equal(loaded.orders[0].state, 'cooking');
    const cook = loaded.staff.find(person => person.task === 'cooking');
    assert.deepEqual([cook.x, cook.z], [x, z]);
    for (let i = 0; i < 48 && !loaded.staff.some(person => person.task === 'serving'); i++) tick(loaded, 0.25);
    const waiter = loaded.staff.find(person => person.task === 'serving');
    assert.ok(waiter);
    assert.deepEqual([waiter.x, waiter.z], [x, z]);
  }
});
