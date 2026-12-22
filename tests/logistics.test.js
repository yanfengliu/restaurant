import test from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS } from '../src/catalog.js';
import { createGame, deserialize, dispatch, getStats, getSupplies, serialize, tick } from '../src/engine.js';

const act = (game, action) => {
  const result = dispatch(game, action);
  assert.ok(result.ok, result.message);
};
const place = (game, itemType, x, z) => {
  act(game, { type: 'PLACE', itemType, x, z });
  return game.objects.at(-1);
};
const hire = (game, x, z) => {
  act(game, { type: 'HIRE', candidateId: game.candidates[0].id, x, z });
  return game.staff.at(-1);
};
const until = (game, predicate, seconds = 120) => {
  for (let n = 0; n < seconds * 4 && !predicate(); n++) tick(game, 0.25);
  assert.ok(predicate(), `Expected service phase by ${game.elapsed} seconds`);
};
const reload = (game) => deserialize(serialize(game));
const position = ({ x, z }) => ({ x, z });
const at = (game, x, z) => game.objects.find((object) => object.x === x && object.z === z);
const destination = (actor) => position(actor.path.at(-1) ?? actor);
const pastaOnly = () => {
  const game = createGame();
  for (const recipeId of ['burger', 'salad']) act(game, { type: 'TOGGLE_RECIPE', recipeId });
  return game;
};

test('the starter keeps solid window runs, mounted art, one free entry and a private, usable washroom', () => {
  const game = reload(createGame());
  const windows = [
    ...[8, 9, 12, 13, 15].map((x) => [x, 6]), ...[8, 9, 12, 13].map((x) => [x, 16]),
    ...[9, 10, 13, 14].map((z) => [6, z]), ...[8, 9, 10].map((z) => [17, z]),
  ];
  assert.equal(game.objects.filter((item) => item.type === 'window').length, windows.length);
  for (const [x, z] of windows) assert.equal(at(game, x, z).type, 'window');
  for (const x of [10, 14]) assert.equal(at(game, x, 16).type, 'wall');
  assert.equal(at(game, 11, 6).purchaseCost, 0);
  assert.equal(at(game, 15, 14).purchaseCost, ITEMS.door.cost);
  assert.equal(at(game, 15, 14).rotation, 270);
  assert.equal(at(game, 16, 13).type, 'sink');
  assert.equal(at(game, 16, 15).rotation, 180);
  for (const [x, z] of [[15, 12], [16, 12], [15, 13], [15, 15]]) assert.equal(at(game, x, z).type, 'wall');
  for (let x = 15; x <= 17; x++) for (let z = 12; z <= 16; z++)
    assert.equal(game.floors.find((floor) => floor.x === x && floor.z === z)?.style, 'kitchen');
  until(game, () => game.guests.some((guest) => guest.state === 'toilet'), 300);
  const user = game.guests.find((guest) => guest.state === 'toilet');
  assert.ok(user.path.some(({ x, z }) => x === 15 && z === 14));
  assert.deepEqual(destination(user), { x: 16, z: 14 });
  until(game, () => user.toiletReached);
  until(game, () => !game.guests.includes(user));
  assert.ok(game.stats.served > 0);
});

test('building over the street entrance blocks arrivals and deliveries without creating an invalid save', () => {
  const game = createGame();
  assert.ok(getStats(game).hasUsableSeating);
  act(game, { type: 'EXPAND' });
  const wall = place(game, 'wall', 11, 3);
  tick(game, 3);
  assert.equal(game.guests.length, 0);
  assert.equal(getStats(game).hasUsableSeating, false);
  assert.ok(getSupplies(game).ingredients.every((item) => !item.storageAvailable));
  const reopened = reload(game);
  act(reopened, { type: 'REMOVE', id: wall.id });
  assert.ok(getStats(reopened).hasUsableSeating);
  assert.ok(getSupplies(reopened).ingredients.some((item) => item.storageAvailable));
  until(reopened, () => reopened.guests.length > 0);
});

test('diners use separate available tables before sharing, while every chair stays reserved once', () => {
  const game = createGame();
  for (const { id } of game.staff) act(game, { type: 'PRIORITY', id, taskGroup: 'serving', priority: 'off' });
  until(game, () => game.guests.length === 5);
  assert.equal(new Set(game.guests.slice(0, 4).map((guest) => guest.tableId)).size, 4);
  assert.equal(new Set(game.guests.map((guest) => guest.seatId)).size, 5);
});

test('order taking uses the only accessible approach, then returns to the diner’s flank when it opens', () => {
  const game = createGame(), waiter = game.staff.find((member) => member.priorities.serving === 'high');
  const priority = (value) => act(game, { type: 'PRIORITY', id: waiter.id, taskGroup: 'serving', priority: value });
  priority('off');
  until(game, () => game.guests[0]?.state === 'waiting');
  const guest = game.guests[0], table = game.objects.find((object) => object.id === guest.tableId);
  const dx = table.x - guest.x, dz = table.z - guest.z;
  const side = place(game, 'wall', guest.x - dz, guest.z + dx);
  place(game, 'wall', guest.x + dz, guest.z - dx);
  priority('high');
  tick(game, 0.25);
  assert.equal(waiter.task, 'taking-order');
  assert.deepEqual(destination(waiter), { x: guest.x - dx, z: guest.z - dz });
  act(game, { type: 'REMOVE', id: side.id });
  assert.deepEqual(destination(waiter), position(side));
  assert.deepEqual(reload(game), game);
});

test('a cookable dish is recommended first, but shortages leave the enabled menu orderable', () => {
  for (const ingredients of [['tomato', 'avocado'], []]) {
    const snapshot = createGame();
    snapshot.supplies.stocks = snapshot.supplies.stocks.filter((row) => ingredients.includes(row.ingredientId));
    const game = reload(snapshot), enabled = game.menu.filter((entry) => entry.enabled).map((entry) => entry.recipeId);
    until(game, () => game.orders.length > 0);
    const order = game.orders[0];
    if (ingredients.length) assert.equal(order.recipeId, 'salad');
    else assert.ok(enabled.includes(order.recipeId));
    assert.equal(order.state, 'queued');
    assert.equal(order.ingredientsCommitted, false);
    assert.deepEqual(game.supplies, snapshot.supplies);
  }
});

test('staff reach for the meal before pickup and place it before transferring the plate to the guest', () => {
  const game = createGame();
  const waiter = game.staff.find((member) => member.priorities.serving === 'high');
  until(game, () => waiter.task === 'pickup' && waiter.timer === 0.25);
  const dish = game.supplies.ware.find((unit) => unit.id === waiter.wareId);
  const diner = game.guests.find((guest) => guest.id === waiter.guestId);
  const table = game.objects.find((object) => object.id === diner.tableId);
  for (const [task, before, after] of [['pickup', 'order', 'carriedMeal'], ['serving', 'carriedMeal', 'guest']]) {
    until(game, () => waiter.task === task && waiter.timer === 0.25);
    assert.deepEqual(waiter.path, []);
    if (task === 'serving') {
      const dx = waiter.x - diner.x, dz = waiter.z - diner.z;
      assert.equal(Math.abs(dx) + Math.abs(dz), 1);
      assert.equal(Math.abs((table.x - diner.x) * dx + (table.z - diner.z) * dz), 0);
    }
    act(game, { type: 'SPEED', speed: 0 });
    const paused = serialize(game);
    tick(game, 5);
    assert.equal(serialize(game), paused);
    act(game, { type: 'SPEED', speed: 1 });
    const twin = reload(game);
    tick(game, 0.25);
    assert.equal(dish.state, before);
    tick(game, 0.25);
    assert.equal(dish.state, after);
    tick(twin, 0.5);
    assert.equal(serialize(game), serialize(twin));
  }
  assert.equal(diner.wareId, dish.id);
  assert.equal(diner.state, 'eating');
});

test('dish returns follow actual aisle length after renovation and fill a partial rack before an empty one', () => {
  const setup = createGame('empty');
  const direct = place(setup, 'counter', 10, 9), alternate = place(setup, 'counter', 12, 13);
  const machine = place(setup, 'dishwasher', 12, 9), second = place(setup, 'dishwasher', 17, 9);
  const table = place(setup, 'table', 13, 11);
  for (let i = 0; i < 2; i++) act(setup, { type: 'TABLEWARE_ORDER', tablewareId: 'plate', delta: 1 });
  tick(setup, 60); tick(setup, 15);
  const [dirty, spare] = setup.supplies.ware;
  delete dirty.storageId;
  Object.assign(dirty, { state: 'dirty', locationId: table.id, dirtySince: setup.elapsed });
  const game = reload(setup);
  const start = () => {
    const worker = hire(game, 13, 12);
    tick(game, 0.25);
    assert.equal(worker.task, 'machine-collect');
    assert.equal(worker.dishwasherId, machine.id);
    return worker;
  };
  const first = start();
  assert.equal(game.supplies.ware[0].returnStorageId, direct.id);
  act(game, { type: 'FIRE', id: first.id });
  act(game, { type: 'STROKE', itemType: 'wall', cells: [8, 9, 10].map((z) => ({ x: 11, z })) });
  start();
  assert.equal(game.supplies.ware[0].returnStorageId, alternate.id);
  assert.deepEqual(reload(game), game);
  delete spare.storageId;
  Object.assign(spare, { state: 'rackDirty', dishwasherId: second.id, returnStorageId: direct.id, rackSince: setup.elapsed });
  const partial = reload(setup), next = hire(partial, 13, 12);
  tick(partial, 0.25);
  assert.equal(next.dishwasherId, second.id);
  assert.deepEqual(reload(partial), partial);
});

test('a pasta menu keeps its four bowls in circulation using a reachable sink', () => {
  const game = pastaOnly(), bowls = game.supplies.ware.filter((unit) => unit.type === 'bowl');
  assert.equal(bowls.length, 4);
  assert.equal(getSupplies(game).warnings.length, 0);
  until(game, () => bowls.some((unit) => unit.state === 'washing'));
  const washed = bowls.find((unit) => unit.state === 'washing');
  const fast = reload(game), remaining = (180 - game.elapsed) * 4;
  act(fast, { type: 'SPEED', speed: 3 });
  let reused = false;
  for (let i = 0; i < remaining; i++) {
    tick(game, 0.25); tick(fast, 1 / 12);
    assert.ok(!bowls.some((unit) => unit.dishwasherId));
    if (washed.state === 'guest') reused = true;
  }
  act(fast, { type: 'SPEED', speed: 1 });
  assert.deepEqual(fast, game);
  assert.ok(reused && game.stats.served > bowls.length, 'A washed bowl must return to another diner');
  assert.deepEqual(reload(game), game);
});

test('a ticket from the previous menu can still complete a mixed wash batch', () => {
  const game = createGame();
  until(game, () => game.orders.length === 1);
  assert.equal(game.orders[0].recipeId, 'burger');
  for (const recipeId of ['burger', 'salad']) act(game, { type: 'TOGGLE_RECIPE', recipeId });
  until(game, () => game.supplies.ware.some((unit) => unit.state === 'rackDirty'));
  assert.deepEqual(getSupplies(game).warnings, []);
  until(game, () => game.supplies.ware.some((unit) => unit.state === 'rackWashing'));
  const batch = game.supplies.ware.filter((unit) => unit.state === 'rackWashing');
  assert.deepEqual(batch.map((unit) => unit.type).sort(), ['bowl', 'bowl', 'bowl', 'bowl', 'plate']);
  assert.deepEqual(reload(game), game);
});

test('a partial rack keeps its bowls until a fifth compatible dish arrives and joins the batch', () => {
  const setup = pastaOnly();
  act(setup, { type: 'REMOVE', id: at(setup, 16, 13).id });
  const wall = place(setup, 'wall', 12, 7); // Block the only approach to the kitchen sink.
  const loaded = (game) => game.supplies.ware.filter((unit) => unit.state === 'rackDirty');
  until(setup, () => loaded(setup).length === 4, 150);
  const game = reload(setup), bowls = loaded(game);
  const claims = bowls.map((unit) => [unit.id, unit.dishwasherId, unit.returnStorageId]);
  const warning = () => getSupplies(game).warnings.find((text) => text.includes('five dirty dishes'));
  assert.match(warning(), /order 1 more bowl/i);
  assert.ok(getStats(game).warnings.includes(warning()));
  act(game, { type: 'REMOVE', id: wall.id });
  tick(game, 5);
  assert.deepEqual(loaded(game).map((unit) => [unit.id, unit.dishwasherId, unit.returnStorageId]), claims);
  const purchase = (tablewareId, delta) => act(game, { type: 'TABLEWARE_ORDER', tablewareId, delta });
  purchase('plate', 1);
  assert.ok(warning(), 'A plate cannot serve pasta');
  purchase('plate', -1);
  purchase('bowl', 1);
  assert.equal(warning(), undefined, 'Count compatible prepaid tableware');
  purchase('bowl', -1);
  assert.ok(warning());
  purchase('bowl', 1);
  tick(game, 60);
  assert.equal(loaded(game).length, 4);
  until(game, () => game.supplies.ware.filter((unit) => unit.state === 'rackWashing').length === 5);
  assert.ok(bowls.every((unit) => unit.state === 'rackWashing'));
  assert.equal(warning(), undefined);
  tick(game, 4);
  assert.ok(bowls.every((unit) => unit.state === 'rackClean'));
  until(game, () => bowls.some((unit) => unit.state === 'carriedClean'));
  assert.deepEqual(reload(game), game);
});

test('full storage warns only for missing scheduled menu stock and rebuilding restores the next delivery', () => {
  const game = createGame();
  for (const recipeId of ['salad', 'pasta']) act(game, { type: 'TOGGLE_RECIPE', recipeId });
  const batch = (ingredientId, quantity) => act(game, { type: 'INGREDIENT_BATCH', ingredientId, quantity });
  const tomato = () => getSupplies(game).ingredients.find((item) => item.id === 'tomato');
  const warning = () => getSupplies(game).warnings.find((text) => text.includes('storage is full'));
  // Flour comes before tomato in the catalog. Filling the shelf with flour on
  // both deliveries leaves the burger menu without any tomato on day 20.
  batch('flour', 24);
  assert.equal(warning(), undefined);
  until(game, () => !game.supplies.stocks.some((stock) => stock.ingredientId === 'tomato'), 285);
  assert.ok(tomato().storageFree > 0);
  assert.equal(warning(), undefined);
  until(game, () => game.day === 20);
  assert.equal(tomato().nextQuantity, 0);
  assert.match(warning(), /Tomato.*add an accessible shelf/i);
  assert.ok(getStats(game).warnings.includes(warning()));
  const disabled = reload(game);
  act(disabled, { type: 'TOGGLE_RECIPE', recipeId: 'burger' });
  assert.deepEqual(getSupplies(disabled).warnings, []);
  batch('tomato', 0);
  assert.equal(warning(), undefined);
  batch('tomato', 12);
  assert.ok(warning());
  batch('flour', 0);
  place(game, 'shelf', 16, 7);
  assert.equal(warning(), undefined);
  assert.equal(tomato().nextQuantity, 12);
  const served = game.stats.served;
  until(game, () => game.day === 30, 150);
  assert.ok(tomato().usable > 0);
  until(game, () => game.stats.served > served);
  assert.deepEqual(reload(game), game);
});

test('only one employee cleans and a reachable replacement takes over a blocked chore', () => {
  const game = createGame('empty');
  const sink = place(game, 'sink', 8, 10), bin = place(game, 'bin', 15, 10);
  const first = hire(game, 11, 10), second = hire(game, 13, 10);
  game.stats.cleanliness = 45;
  tick(game, 0.25);
  assert.equal(first.taskTarget, sink.id);
  assert.equal(second.task, 'idle');
  for (const [x, z] of [[7, 10], [9, 10], [8, 9], [8, 11]]) place(game, 'wall', x, z);
  assert.equal(first.blocked, true);
  tick(game, 0.25);
  assert.equal(second.taskTarget, bin.id);
  assert.equal(first.task, 'idle');
  assert.deepEqual(reload(game), game);
});

test('a line of idle workers can step aside together, even when a crowded save is reloaded mid-step', () => {
  const setup = createGame('empty');
  for (const z of [8, 10]) act(setup, { type: 'STROKE', itemType: 'wall', cells: [6, 7, 8, 9].map((x) => ({ x, z })) });
  place(setup, 'wall', 5, 9);
  for (const x of [6, 7, 8, 9]) hire(setup, x, 9);
  setup.staff[3].x = 6;
  const game = reload(setup);
  tick(game, 0.25);
  for (const [index, worker] of game.staff.entries()) {
    assert.equal(worker.task, 'idle');
    assert.deepEqual(worker.path, []);
    assert.ok(Math.abs(worker.x - setup.staff[index].x) <= 0.6);
  }
  const twin = reload(game);
  tick(game, 0.25); tick(twin, 0.25);
  assert.equal(serialize(game), serialize(twin));
  assert.deepEqual(game.staff.map((member) => member.x).sort(), [6, 7, 8, 9]);
});

test('a crowded lunch sustains table service without piled-up workers or overlapping stations', () => {
  const game = createGame();
  for (let x = 8; x <= 13; x++) hire(game, x, 11);
  const observed = new Set(), passing = new Map();
  const steps = 640 * 4;
  let closePairs = 0;
  for (let step = 0; step < steps; step++) {
    tick(game, 0.25);
    for (const member of game.staff) observed.add(member.task);
    assert.ok(game.staff.filter((member) => member.task === 'cleaning').length <= 1);
    for (const [i, a] of game.staff.entries()) for (const b of game.staff.slice(i + 1)) {
      if (Math.hypot(a.x - b.x, a.z - b.z) >= 0.48) continue;
      closePairs++;
      assert.ok(a.path.length || b.path.length, 'Two workers must not stand on the same spot');
      const key = `${a.id}/${b.id}`, previous = passing.get(key);
      const length = previous?.step === step - 1 ? previous.length + 1 : 1;
      assert.ok(length <= 4, 'Leave a full step of clearance when yielding at another worker’s station');
      passing.set(key, { step, length });
    }
    const plated = game.orders.filter((order) => order.state === 'ready' && game.supplies.ware.some((dish) => dish.id === order.wareId && dish.state === 'order'));
    for (const order of plated) assert.ok(!game.staff.some((member) => member.task === 'cooking' && member.taskTarget === order.sourceId));
  }
  assert.ok(game.stats.served >= 12);
  for (const phase of ['taking-order', 'cooking', 'pickup', 'serving', 'machine-collect', 'machine-load', 'machine-unload', 'machine-return', 'cleaning']) assert.ok(observed.has(phase), phase);
  assert.ok(closePairs < steps / 10, 'Passing workers should be close for fewer than one pair sample per ten updates');
  assert.deepEqual(reload(game), game);
});
