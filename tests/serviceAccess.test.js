import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, deserialize, dispatch, getStats, getSupplies, serialize, tick } from '../src/engine.js';

function act(game, action) {
  const result = dispatch(game, action);
  assert.ok(result.ok, result.message);
}
function reject(game, action, reason) {
  const before = serialize(game), result = dispatch(game, action);
  assert.equal(result.ok, false);
  assert.match(result.message, reason);
  assert.equal(serialize(game), before);
}
function run(game, seconds) {
  for (let step = 0; step < seconds * 4; step++) tick(game, 0.25);
}
const place = (game, itemType, x, z) => act(game, { type: 'PLACE', itemType, x, z });
const remove = (game, object) => act(game, { type: 'REMOVE', id: object.id });
const reload = (game) => deserialize(serialize(game));
const dish = (tablewareId, delta = 1) => ({ type: 'TABLEWARE_ORDER', tablewareId, delta });
const capacityWarning = (game) => getSupplies(game).shortages.tableware.find((text) => text.includes('returning dishes'));

test('a blocked preparation station stops new seating and reports a remedy until the aisle reopens', () => {
  const game = createGame();
  place(game, 'plant', 8, 8);
  const blocked = getStats(game);
  assert.deepEqual(blocked.availableRecipes, []);
  assert.equal(blocked.serviceNotice.type, 'equipment');
  assert.equal(blocked.serviceNotice.target, game.objects.find((item) => item.type === 'prep').id);
  assert.match(blocked.serviceNotice.message, /preparation station/i);
  assert.ok(blocked.warnings.some((text) => /clear a route.*preparation station/i.test(text)));
  run(game, 150);
  assert.equal(game.guests.length, 0);
  assert.ok(game.stats.lost > 0);
  remove(game, game.objects.at(-1));
  assert.deepEqual(getStats(game).availableRecipes, ['burger', 'salad', 'pasta']);
  assert.equal(getStats(game).serviceNotice, undefined);
  assert.ok(!getStats(game).warnings.some((text) => /preparation station/i.test(text)));
  run(game, 120);
  assert.ok(game.stats.served > 0);
  assert.deepEqual(reload(game), game);
});

test('a blocked fridge leaves pasta orderable and its four bowls circulating through the sink', () => {
  const game = createGame('fine-dining');
  place(game, 'plant', 9, 8);
  const limited = getStats(game);
  assert.deepEqual(limited.availableRecipes, ['pasta']);
  assert.equal(limited.serviceNotice.target, game.objects.find((item) => item.type === 'fridge').id);
  assert.equal(limited.scenarioProgress.find((goal) => goal.stat === 'menuVariety').value, 1);
  assert.ok(limited.warnings.some((text) => /clear a route.*refrigerator/i.test(text)));
  const bowls = game.supplies.ware.filter((unit) => unit.type === 'bowl');
  const used = new Set();
  for (let step = 0; step < 300 * 4; step++) {
    tick(game, 0.25);
    for (const bowl of bowls) {
      assert.equal(bowl.dishwasherId, undefined);
      if (bowl.state === 'washing') used.add(bowl.id);
    }
    assert.ok(game.orders.every((order) => order.recipeId === 'pasta'));
  }
  assert.equal(used.size, 4);
  assert.ok(game.stats.served > 4);
  assert.deepEqual(reload(game), game);
});

test('blocking the fridge after ordering preserves both queued and committed tickets', () => {
  for (const committed of [false, true]) {
    const setup = createGame();
    for (let i = 0; i < 120 && !setup.orders.length; i++) tick(setup, 0.25);
    if (committed) tick(setup, 0.25);
    const first = setup.orders[0];
    assert.equal(first.recipeId, 'burger');
    assert.equal(first.ingredientsCommitted, committed);
    place(setup, 'plant', 9, 8);
    const game = reload(setup);
    const stock = structuredClone(game.supplies.stocks);
    run(game, 2);
    assert.equal(game.orders[0].id, first.id);
    assert.equal(game.orders[0].wareId, first.wareId);
    assert.deepEqual(game.supplies.stocks, stock);
    if (!committed) remove(game, game.objects.at(-1));
    run(game, 22);
    const guest = game.guests.find((person) => person.id === first.guestId);
    assert.equal(guest.mealRecipeId, 'burger');
    if (committed) assert.equal(guest.wareId, first.wareId);
  }
});

test('closing while the fridge is blocked keeps washing the last bowls for reopening', () => {
  const game = createGame();
  place(game, 'plant', 9, 8);
  run(game, 65);
  act(game, { type: 'TOGGLE_OPEN' });
  run(game, 160);
  assert.equal(game.guests.length, 0);
  assert.equal(getSupplies(game).dishwashers[0].dirty, 0);
  const restored = reload(game);
  act(restored, { type: 'TOGGLE_OPEN' });
  run(restored, 180);
  assert.ok(restored.stats.served > game.stats.served);
});

test('unreachable cabinets cannot promise a fifth dish, and opening a route restores clean dishes', () => {
  const game = createGame();
  const cabinet = game.objects.find((item) => item.type === 'counter' && item.x === 12);
  act(game, { type: 'MOVE', id: cabinet.id, x: 18, z: 10 });
  for (const [x, z] of [[18, 9], [18, 11], [19, 10]]) place(game, 'plant', x, z);
  assert.deepEqual(getStats(game).cookableRecipes, ['pasta']);
  assert.equal(getStats(game).serviceNotice.target, cabinet.id);
  assert.ok(getStats(game).warnings.some((text) => /clear a route.*cabinet/i.test(text)));
  run(game, 300);
  assert.ok(game.stats.served > 2);
  assert.equal(getSupplies(game).dishwashers[0].dirty, 0);
  remove(game, game.objects.at(-1));
  assert.ok(getStats(game).cookableRecipes.includes('burger'));
  assert.ok(!getStats(game).warnings.some((text) => /clear a route.*cabinet/i.test(text)));
  assert.deepEqual(reload(game), game);
});

test('a loaded four-bowl rack retains its claims and requests exactly one compatible dish', () => {
  const setup = createGame();
  place(setup, 'plant', 9, 8);
  remove(setup, setup.objects.find((item) => item.type === 'sink' && item.z === 13));
  place(setup, 'plant', 12, 7);
  const obstruction = setup.objects.at(-1);
  run(setup, 180);
  remove(setup, obstruction);
  const game = reload(setup);
  const rack = () => game.supplies.ware.filter((unit) => unit.state === 'rackDirty');
  assert.equal(rack().length, 4);
  const captured = structuredClone(rack());
  const needsBowl = () => getStats(game).warnings.some((text) => /order 1 more bowl/i.test(text));
  assert.ok(needsBowl());
  // Restoring the full menu has priority over suggesting an extra purchase.
  assert.match(getStats(game).serviceNotice.message, /refrigerator/i);
  assert.ok(getSupplies(game).shortages.tableware.some((message) => /order 1 more bowl/i.test(message)));
  act(game, dish('plate'));
  assert.ok(needsBowl());
  act(game, dish('plate', -1));
  act(game, dish('bowl'));
  assert.ok(!needsBowl());
  run(game, 60);
  assert.deepEqual(rack(), captured);
  run(game, 240);
  assert.ok(game.stats.served > 4);
  assert.deepEqual(reload(game), game);
});

test('a prepaid bowl blocked in transit keeps its booking without trapping the four usable bowls', () => {
  const game = createGame();
  place(game, 'plant', 9, 8);
  for (let index = 0; index < 8; index++) act(game, dish('plate'));
  place(game, 'counter', 18, 10);
  act(game, dish('bowl'));
  const booked = structuredClone(game.supplies.tablewareQueue.at(-1));
  for (const [x, z] of [[18, 9], [18, 11], [19, 10]]) place(game, 'plant', x, z);
  run(game, 180);
  assert.equal(getSupplies(game).deliveries.tableware.status, 'blocked');
  assert.deepEqual(game.supplies.tablewareQueue, [booked]);
  assert.equal(getSupplies(game).dishwashers[0].dirty, 0);
  assert.ok(game.stats.served > 4);
  remove(game, game.objects.at(-1));
  const restored = reload(game), cash = restored.cash;
  tick(restored, 0.25);
  assert.equal(restored.cash, cash);
  assert.equal(restored.supplies.tablewareQueue.length, 0);
  assert.equal(restored.supplies.wareLedger.bowl.delivered, 1);
});

function closingService() {
  const game = createGame();
  run(game, 152);
  act(game, { type: 'TOGGLE_OPEN' });
  return game;
}
function purchase(game, quantity) {
  for (let i = 0; i < quantity; i++) act(game, dish(i % 3 ? 'plate' : 'bowl'));
}

test('a migrated ticket reserves exactly one future dish while normal affordability checks still apply', () => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/v1-service.json', import.meta.url), 'utf8'));
  const game = deserialize(JSON.stringify(fixture.states.queued));
  const lowCash = reload(game);
  lowCash.cash = 14;
  assert.ok(!getSupplies(lowCash).tableware[0].canAdd);
  reject(lowCash, dish('plate'), /15/);
  assert.equal(getSupplies(game).tableware[0].free, 9);
  purchase(game, 9);
  reject(game, dish('plate'), /cabinet/i);
  run(game, 5);
  assert.equal(game.supplies.ware.length, 1);
  assert.equal(getSupplies(game).tableware[0].free, 0);
  assert.equal(capacityWarning(game), undefined);
  assert.deepEqual(reload(game), game);
});

test('full cabinets leave room for the dishes in service before accepting paid deliveries', () => {
  const game = closingService();
  assert.equal(game.supplies.ware.length, 12);
  assert.equal(getSupplies(game).tableware[0].free, 8);
  const cash = game.cash;
  purchase(game, 8);
  assert.equal(game.cash, cash - 120);
  assert.ok(getSupplies(game).tableware.every((row) => row.free === 0 && !row.canAdd));
  reject(game, dish('bowl'), /cabinet/i);
  act(game, dish('bowl', -1));
  assert.equal(getSupplies(game).tableware[0].free, 1);
  act(game, dish('bowl'));
  const restored = reload(game);
  run(restored, 140);
  act(restored, { type: 'TOGGLE_OPEN' });
  const served = restored.stats.served;
  run(restored, 300);
  assert.ok(restored.stats.served > served);
  assert.equal(capacityWarning(restored), undefined);
});

test('an empty cabinet cannot be sold out from under dishes in flight, and older v2 bookings recover', () => {
  const setup = closingService();
  place(setup, 'counter', 16, 7);
  purchase(setup, 13);
  const cabinet = setup.objects.at(-1);
  reject(setup, { type: 'REMOVE', id: cabinet.id }, /cabinet/i);
  // Older v2 games allowed this sale because the cabinet was physically empty.
  setup.objects.pop();
  setup.cash += 30;
  const game = reload(setup);
  assert.deepEqual(game, setup);
  const warning = capacityWarning(game);
  assert.match(warning, /5.*cabinet/i);
  assert.match(warning, /cancel/i);
  assert.ok(getStats(game).warnings.includes(warning));
  assert.equal(getStats(game).serviceNotice.message, warning);
  assert.equal(getStats(game).serviceNotice.type, 'tableware');
  const refund = reload(game), cash = refund.cash;
  for (let index = 0; index < 5; index++) act(refund, dish('bowl', -1));
  assert.equal(refund.cash, cash + 75);
  assert.equal(capacityWarning(refund), undefined);
  run(game, 140);
  assert.equal(game.supplies.ware.length, 25);
  assert.doesNotMatch(capacityWarning(game), /cancel/i);
  assert.equal(new Set(game.supplies.ware.filter((unit) => unit.state === 'dirty').map((unit) => unit.locationId)).size, 4);
  const restored = reload(game);
  place(restored, 'counter', 16, 7);
  assert.equal(capacityWarning(restored), undefined);
  act(restored, { type: 'TOGGLE_OPEN' });
  run(restored, 300);
  assert.ok(restored.stats.served > game.stats.served);
  assert.deepEqual(reload(restored), restored);
});
