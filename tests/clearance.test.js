import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, deserialize, dispatch, getStats, getSupplies, serialize, tick } from '../src/engine.js';

const act = (game, action) => {
  const result = dispatch(game, action);
  assert.ok(result.ok, result.message);
};
const until = (game, predicate, seconds = 60) => {
  for (let i = 0; i < seconds * 4 && !predicate(); i++) tick(game, 0.25);
  assert.ok(predicate(), `Missing service phase at ${game.elapsed}s`);
};
const reload = (game) => deserialize(serialize(game));
const byId = (items, id) => items.find((item) => item.id === id);
const at = (game, x, z) => game.objects.find((item) => item.x === x && item.z === z);
const place = (game, itemType, x, z) => act(game, { type: 'PLACE', itemType, x, z });
const priority = (game, member, taskGroup, value) =>
  act(game, { type: 'PRIORITY', id: member.id, taskGroup, priority: value });
const addChairs = (game) => {
  for (const x of [9, 13]) for (const z of [9, 11, 12, 14]) place(game, 'chair', x, z);
};
const openKitchenAisle = (game) => {
  for (const x of [12, 13]) act(game, { type: 'MOVE', id: at(game, x, 8).id, x: 16, z: x - 2, rotation: 270 });
};

test('a busser keeps the same dish and cabinet when a fourth chair closes the table aisle', () => {
  const game = createGame();
  until(game, () => game.staff.some((worker) => worker.task === 'machine-collect'));
  const worker = game.staff.find((member) => member.task === 'machine-collect');
  const dish = byId(game.supplies.ware, worker.wareId), cabinet = dish.returnStorageId;
  const diner = game.guests.find((guest) => guest.tableId === dish.locationId && guest.state === 'leaving');
  const seat = byId(game.objects, diner.seatId);
  place(game, 'chair', 9, 9);
  assert.deepEqual(worker.path.at(-1), { x: 9, z: 11 }, 'Use the last direct approach first');
  const shortcut = structuredClone(game);
  const route = byId(shortcut.staff, worker.id).path;
  route.pop();
  assert.throws(() => reload(shortcut), /employee path/, 'A corner is invalid while a direct approach remains');
  place(game, 'chair', 9, 11);
  assert.equal(worker.path.at(-1).x, seat.x);
  assert.equal(Math.abs(worker.path.at(-1).z - seat.z), 1);
  assert.equal(dish.assigneeId, worker.id);
  assert.equal(dish.returnStorageId, cabinet);
  const twin = reload(game);
  // Prior versions saved this exact renovation as a blocked assignment.
  const old = structuredClone(game);
  Object.assign(byId(old.staff, worker.id), { blocked: true, blockedReason: 'The current task target is inaccessible.', path: [] });
  const recovered = reload(old);
  tick(recovered, 0.25);
  assert.equal(byId(recovered.staff, worker.id).blocked, undefined);
  assert.equal(byId(recovered.supplies.ware, dish.id).assigneeId, worker.id);
  until(game, () => dish.state === 'rackDirty', 20);
  tick(twin, game.elapsed - twin.elapsed);
  assert.equal(dish.returnStorageId, cabinet);
  assert.deepEqual(twin, game);
});

test('four-chair tables keep turning over when the cabinets leave a path through the kitchen', () => {
  const game = createGame();
  openKitchenAisle(game);
  addChairs(game);
  const collected = new Set();
  for (let i = 0; i < 450 * 4; i++) {
    tick(game, 0.25);
    for (const member of game.staff) {
      if (!['machine-collect', 'dish-collect'].includes(member.task) || member.path.length) continue;
      const table = byId(game.objects, member.taskTarget);
      if (table.type !== 'table') continue;
      assert.equal(Math.abs(member.x - table.x), 1);
      assert.equal(Math.abs(member.z - table.z), 1);
      assert.ok(!at(game, member.x, member.z));
      collected.add(table.id);
    }
  }
  assert.equal(collected.size, 4);
  assert.ok(game.stats.served > 16, 'Serve more guests than chairs in one month');
  assert.deepEqual(reload(game), game);
});

test('an isolated washer needs a real route to a corner and resumes after renovation', () => {
  const game = createGame();
  addChairs(game);
  until(game, () => game.supplies.ware.some((unit) => unit.state === 'dirty'));
  const dish = game.supplies.ware.find((unit) => unit.state === 'dirty');
  const blocked = () => getSupplies(game).shortages.tableware.some((message) => message.includes('clear a route'));
  assert.equal(dish.assigneeId, undefined);
  assert.ok(blocked());
  openKitchenAisle(game);
  assert.ok(!blocked());
  until(game, () => dish.state === 'carriedDirty');
  assert.deepEqual(reload(game), game);
});

test('a chair between disconnected rooms cannot lead a diner into a sealed washroom', () => {
  const game = createGame();
  // Seat a diner who needs the washroom before the second restock. Stock
  // allocation later changes which parties find a free table in this row.
  game.seed = 42;
  place(game, 'plant', 13, 14);
  const seat = at(game, 14, 13);
  const seated = () => game.guests.find((guest) => guest.seatId === seat.id && guest.state === 'eating' && guest.toiletNeed);
  until(game, seated, 285);
  const diner = seated();
  const open = reload(game), other = byId(open.guests, diner.id);
  act(open, { type: 'REMOVE', id: at(open, 13, 14).id });
  until(open, () => other.state !== 'eating');
  assert.equal(other.state, 'toilet');
  until(game, () => diner.state !== 'eating');
  assert.equal(game.elapsed, open.elapsed);
  assert.equal(diner.state, 'leaving');
  assert.equal(diner.exitBlocked, false);
  assert.deepEqual(diner.path.at(-1), { x: 11, z: 3 });
  until(game, () => !game.guests.includes(diner), 15);
});

test('a bill stays pending past the exit timeout and settles once after reopening', () => {
  const game = createGame();
  tick(game, 25.5);
  const diner = game.guests[0];
  act(game, { type: 'TOGGLE_OPEN' });
  act(game, { type: 'REMOVE', id: at(game, 11, 6).id });
  place(game, 'wall', 11, 6);
  until(game, () => diner.exitBlocked);
  tick(game, 60);
  const restored = reload(game), held = byId(restored.guests, diner.id);
  tick(restored, 45);
  assert.ok(held.timer > 90 && restored.guests.includes(held));
  assert.equal(restored.stats.served, 0);
  assert.equal(restored.stats.revenue, 0);
  assert.ok(getStats(restored).warnings.some((message) => message.includes('street')));
  place(restored, 'door', 11, 6);
  tick(restored, 0.25);
  assert.ok(held.path.length > 0);
  assert.equal(restored.stats.revenue, 0);
  until(restored, () => !restored.guests.includes(held), 15);
  assert.equal(restored.stats.served, 1);
  assert.equal(restored.stats.revenue, held.bill);
  assert.deepEqual(reload(restored), restored);
});

test('a canceled meal leaves a dirty pass until collection, while a second stove can still cook', () => {
  const game = createGame(), [, waiter, washer] = game.staff;
  for (const recipeId of ['salad', 'pasta']) act(game, { type: 'TOGGLE_RECIPE', recipeId });
  priority(game, washer, 'dishwashing', 'off');
  until(game, () => game.orders.some((order) => order.state === 'cooking'));
  act(game, { type: 'TOGGLE_OPEN' });
  priority(game, waiter, 'serving', 'off');
  const dish = byId(game.supplies.ware, game.orders[0].wareId);
  until(game, () => dish.state === 'dirty', 150);
  const source = dish.locationId;
  assert.ok(getSupplies(game).warnings.some((message) => message.includes('Enable dishwashing')));
  priority(game, waiter, 'serving', 'high');
  act(game, { type: 'TOGGLE_OPEN' });
  until(game, () => game.orders.length > 0);
  const next = game.orders[0], supplies = structuredClone(game.supplies);
  tick(game, 1);
  assert.equal(next.state, 'queued');
  assert.deepEqual(game.supplies, supplies);
  const extra = reload(game);
  place(extra, 'stove', 16, 7);
  tick(extra, 0.25);
  assert.equal(extra.staff[0].taskTarget, at(extra, 16, 7).id);
  priority(game, washer, 'dishwashing', 'normal');
  until(game, () => dish.state === 'carriedDirty');
  assert.equal(next.state, 'queued');
  until(game, () => next.state === 'cooking');
  assert.equal(next.sourceId, source);
  assert.deepEqual(reload(game), game);
});
