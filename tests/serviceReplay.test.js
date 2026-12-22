import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, deserialize, dispatch, getStats, serialize, tick } from '../src/engine.js';

// These are simulation and ownership checks. Browser input, pixels and frame
// timing are tested separately by the replay and rendering tools.
const act = (game, action) => {
  const result = dispatch(game, action);
  assert.ok(result.ok, result.message);
};
const speed = (game, value) => act(game, { type: 'SPEED', speed: value });
const serving = (game, priority) => {
  const sam = game.staff.find((member) => member.name === 'Sam');
  act(game, { type: 'PRIORITY', id: sam.id, taskGroup: 'serving', priority });
};
const byId = (entries, id) => entries.find((entry) => entry.id === id);
const reload = (game) => deserialize(serialize(game));
const until = (game, condition, seconds) => {
  for (let i = 0; i < seconds * 4 && !condition(); i++) tick(game, 0.25);
  assert.ok(condition(), `Expected a transition by ${game.elapsed} s`);
};

test('the opening order moves from Sam to Alex’s stove and back to the same diner on one plate', () => {
  const game = createGame();
  assert.equal(game.seed, 741852);
  const sam = game.staff.find((member) => member.name === 'Sam');
  const alex = game.staff.find((member) => member.name === 'Alex');
  tick(game, 7.5);
  const diner = game.guests[0];
  assert.notEqual(diner.id, alex.id);
  const changes = [];
  let orderId, plateId, last, walked = 0, previous;
  for (let time = 7.5; time <= 25.5; time += 0.25) {
    if (time > 7.5) tick(game, 0.25);
    assert.equal(game.elapsed, time);
    assert.equal(byId(game.guests, diner.id), diner);
    const order = game.orders.find((entry) => entry.guestId === diner.id);
    if (order) {
      orderId ??= order.id;
      assert.equal(order.id, orderId);
      assert.equal(diner.orderId, orderId);
      assert.equal(order.recipeId, 'burger');
      if (order.ingredientsCommitted) {
        plateId ??= order.wareId;
        assert.equal(order.wareId, plateId);
        assert.equal(byId(game.objects, order.sourceId).type, 'stove');
        assert.equal(order.progress, Math.min(8, time - 9.75));
      }
    }
    const plate = byId(game.supplies.ware, plateId);
    if (plateId) {
      assert.equal(plate.type, 'plate');
      const claims = game.supplies.ware.filter((unit) => unit.orderId === orderId || unit.guestId === diner.id);
      assert.deepEqual(claims.map((unit) => unit.id), [plateId]);
    }
    const phase = [diner.state, sam.task, alex.task, order?.state, plate?.state];
    if (phase.join('/') !== last) changes.push([time, ...phase]);
    last = phase.join('/');
    if (sam.task === 'taking-order') assert.equal(sam.guestId, time < 10 ? diner.id : game.guests[1].id);
    if (alex.task === 'cooking') {
      assert.equal(alex.taskTarget, order.sourceId);
      assert.equal(order.staffId, alex.id);
      assert.deepEqual(alex.path, []);
    }
    if (sam.task === 'pickup' || sam.task === 'serving') {
      assert.equal(order.waiterId, sam.id);
      assert.equal(sam.wareId, plateId);
      if (sam.task === 'serving') {
        assert.equal(plate.staffId, sam.id);
        if (previous) walked += Math.hypot(sam.x - previous.x, sam.z - previous.z);
        previous = { x: sam.x, z: sam.z };
      }
    }
  }
  assert.deepEqual(changes, [
    [7.5, 'waiting', 'taking-order', 'idle', undefined, undefined],
    [9.75, 'ordered', 'idle', 'idle', 'queued', undefined],
    [10, 'ordered', 'idle', 'cooking', 'cooking', 'order'],
    [17.75, 'ordered', 'pickup', 'idle', 'ready', 'order'],
    [20.25, 'ordered', 'serving', 'idle', 'ready', 'carriedMeal'],
    [23, 'eating', 'idle', 'idle', undefined, 'guest'],
    [23.25, 'eating', 'taking-order', 'idle', undefined, 'guest'],
    [25.5, 'eating', 'idle', 'idle', undefined, 'guest'],
  ]);
  assert.ok(walked > 2, 'The waiter must actually transport the plated meal');
  assert.equal(diner.mealRecipeId, 'burger');
  assert.equal(diner.wareId, plateId);
  assert.equal(byId(game.supplies.ware, plateId).guestId, diner.id);
  assert.equal(game.stats.revenue, 0);
  assert.deepEqual(game.orders.map((order) => [order.guestId, order.state]), [[game.guests[1].id, 'queued']]);
});

function compareFrames(end, intervene) {
  // 720 ticks per wall second represents every display period and every
  // quarter-second simulation step exactly, independently of the game clock.
  const reference = createGame(), expected = [];
  while (reference.elapsed < end) {
    tick(reference, 0.25);
    intervene(reference);
    expected.push(serialize(reference));
  }
  for (const rates of [[30], [60], [144], [240], [240, 30, 144, 60, 30, 240, 60]]) for (const pace of [1, 3]) {
    let game = createGame(), wall = 0, frame = 0, checked = 0;
    speed(game, pace);
    while (wall < end * 720 / pace) {
      const span = Math.min(720 / rates[frame++ % rates.length], end * 720 / pace - wall);
      wall += span;
      tick(game, span / 720);
      const time = wall * pace;
      assert.equal(game.elapsed, Math.floor(time / 180) * 0.25);
      assert.ok(Math.abs(game.accumulator - time % 180 / 720) < 1e-9);
      if (game.elapsed === checked * 0.25) continue;
      intervene(game);
      if (game.elapsed === 7.5) {
        speed(game, 0);
        const paused = serialize(game);
        tick(game, 2);
        assert.equal(serialize(game), paused);
        game = deserialize(paused);
        speed(game, pace);
      }
      assert.equal(game.speed, pace);
      // Compare all other save fields byte for byte after checking the two
      // display-dependent values above. No step may be missed or repeated.
      const actual = serialize({ ...game, speed: 1, accumulator: 0 });
      assert.equal(actual, expected[checked++], `${rates} Hz at ${pace}x, step ${game.elapsed}`);
    }
    assert.equal(checked, end * 4);
  }
}

test('every dinner and recovery step agrees at 30, 60, 144, 240 and mixed Hz at normal and triple speed', () => {
  compareFrames(25.5, () => {});
  compareFrames(75, (game) => {
    if (game.elapsed === 7.25) serving(game, 'off');
    if (game.elapsed === 25.5) serving(game, 'high');
  });
});

test('pausing and reloading halfway through the final step cannot advance either meal transfer', () => {
  for (const [time, before, after] of [[20, 'order', 'carriedMeal'], [22.75, 'carriedMeal', 'guest']]) {
    const original = createGame();
    tick(original, time + 0.125);
    const id = original.orders[0].wareId;
    assert.equal(original.accumulator, 0.125);
    const paused = reload(original);
    speed(paused, 0);
    const saved = serialize(paused);
    tick(paused, 60);
    assert.equal(serialize(paused), saved);
    const resumed = deserialize(saved);
    speed(resumed, 3);
    tick(resumed, 1 / 32);
    assert.equal(byId(resumed.supplies.ware, id).state, before);
    tick(resumed, 1 / 96);
    assert.equal(byId(resumed.supplies.ware, id).state, after);
    speed(resumed, 1);
    tick(original, 0.125);
    assert.deepEqual(resumed, original);
  }
});

test('disabling serving at 7.25 seconds stops the chain and restoring it serves the waiting diner', () => {
  const live = createGame();
  tick(live, 7.25);
  const held = reload(live), diner = held.guests[0], waiter = held.staff.find((member) => member.name === 'Sam');
  assert.deepEqual(held, live);
  assert.equal(diner.state, 'arriving');
  assert.equal(waiter.task, 'idle');
  const initialSupplies = structuredClone(held.supplies);
  serving(held, 'off');
  for (let step = 0; step < 73; step++) {
    tick(live, 0.25); tick(held, 0.25);
    assert.equal(held.elapsed, live.elapsed);
    assert.equal(held.calendarSeconds, live.calendarSeconds);
    assert.equal(held.speed, live.speed);
    assert.equal(held.orders.length, 0);
    assert.equal(diner.state, 'waiting');
    assert.ok(held.staff.every((worker) => worker.task === 'idle'));
  }
  assert.equal(live.elapsed, 25.5);
  assert.equal(byId(live.guests, diner.id).state, 'eating');
  assert.deepEqual(held.objects, live.objects);
  assert.deepEqual(held.floors, live.floors);
  assert.deepEqual(held.supplies, initialSupplies);
  assert.equal(held.cash, live.cash);
  serving(held, 'high');
  until(held, () => diner.state === 'eating', 60);
  assert.equal(byId(held.supplies.ware, diner.wareId).guestId, diner.id);
  until(held, () => !byId(held.guests, diner.id), 60);
  assert.equal(held.stats.served, 1);
  assert.equal(held.stats.revenue, diner.bill);
});

test('closing the entrance mid-meal holds payment across reload until the original guest can leave', () => {
  const game = createGame();
  tick(game, 25.5);
  const diner = game.guests[0], door = game.objects.find((item) => item.type === 'door' && item.z === 6);
  assert.equal(diner.state, 'eating');
  act(game, { type: 'TOGGLE_OPEN' });
  act(game, { type: 'REMOVE', id: door.id });
  act(game, { type: 'PLACE', itemType: 'wall', x: door.x, z: door.z });
  assert.equal(getStats(game).hasUsableSeating, false);
  until(game, () => diner.state === 'leaving', 30);
  assert.equal(diner.exitBlocked, true);
  const restored = reload(game), guest = byId(restored.guests, diner.id);
  tick(restored, 3.5);
  assert.deepEqual(guest.path, []);
  assert.equal(restored.stats.revenue, 0);
  act(restored, { type: 'PLACE', itemType: 'door', x: door.x, z: door.z });
  assert.equal(guest.exitBlocked, false);
  assert.deepEqual(guest.path.at(-1), { x: 11, z: 3 });
  until(restored, () => !byId(restored.guests, diner.id), 15);
  assert.equal(restored.stats.served, 1);
  assert.equal(restored.stats.revenue, diner.bill);
  assert.deepEqual(reload(restored), restored);
});

function checkWare(game, known, observed) {
  const active = new Set(), counts = {};
  for (const dish of game.supplies.ware) {
    assert.equal(known.get(dish.id), dish.type, 'A dish was replaced, duplicated or resurrected');
    assert.ok(!active.has(dish.id));
    active.add(dish.id);
    observed.add(dish.state);
    counts[dish.type] = (counts[dish.type] ?? 0) + 1;
    // A waiter can carry an order and a dishwasher can reserve a return
    // cabinet. Those links do not create a second physical dish.
    const owners = [dish.storageId, dish.locationId, dish.dishwasherId, dish.guestId, dish.staffId];
    if (dish.state === 'order') owners.push(dish.orderId);
    assert.equal(owners.filter(Boolean).length, 1);
    if (dish.orderId) assert.equal(byId(game.orders, dish.orderId).wareId, dish.id);
    if (dish.guestId) assert.equal(byId(game.guests, dish.guestId).wareId, dish.id);
    if (dish.staffId) assert.equal(byId(game.staff, dish.staffId).wareId, dish.id);
  }
  for (const id of known.keys()) if (!active.has(id)) known.delete(id);
  for (const [type, ledger] of Object.entries(game.supplies.wareLedger))
    assert.equal((counts[type] ?? 0) + ledger.broken, ledger.granted + ledger.delivered);
}

function firstMonth(seed) {
  const starter = createGame();
  starter.seed = seed;
  const game = reload(starter);
  const known = new Map(game.supplies.ware.map((unit) => [unit.id, unit.type])), observed = new Set();
  const diners = new Map(), departed = new Set();
  let paid = 0, revenue = 0;
  for (let step = 1; step <= 450 * 4; step++) {
    const before = game.guests.slice();
    tick(game, 0.25);
    checkWare(game, known, observed);
    const chairs = new Set(), current = new Set();
    for (const guest of game.guests) {
      assert.ok(!current.has(guest.id) && !departed.has(guest.id));
      current.add(guest.id);
      const identity = [guest.name, guest.seatId, guest.tableId].join('/');
      if (!diners.has(guest.id)) diners.set(guest.id, identity);
      assert.equal(diners.get(guest.id), identity);
      if (guest.state !== 'leaving') {
        assert.ok(!chairs.has(guest.seatId));
        chairs.add(guest.seatId);
      }
      if (guest.state === 'ordered') assert.equal(byId(game.orders, guest.orderId).guestId, guest.id);
      if (guest.state === 'eating') assert.equal(byId(game.supplies.ware, guest.wareId).guestId, guest.id);
    }
    for (const guest of before) if (!current.has(guest.id)) {
      departed.add(guest.id);
      if (!guest.failed && guest.bill > 0) { paid++; revenue += guest.bill; }
    }
    assert.equal(game.stats.served, paid);
    assert.equal(game.stats.revenue, revenue);
    if (step === 135 * 4 - 1) assert.ok(paid > 0, `Seed ${seed} must serve from opening stock before replenishment`);
  }
  for (const state of ['order', 'carriedMeal', 'guest', 'dirty', 'carriedDirty', 'rackWashing', 'rackClean', 'carriedClean', 'clean'])
    assert.ok(observed.has(state), `Seed ${seed} missed ${state}`);
  assert.equal(game.calendarSeconds, 450);
  assert.deepEqual(reload(game), game);
  return paid;
}

test('seeded first months conserve identities, payments and tableware while sustaining repeat service', () => {
  // Exercise both ends of the accepted seed range and reproducible samples
  // generated independently of the restaurant’s random sequence.
  const seeds = [0, 0xffffffff];
  let value = 0x6d2b79f5;
  for (let i = 0; i < 5; i++) {
    value ^= value << 13; value ^= value >>> 17; value ^= value << 5;
    seeds.push(value >>> 0);
  }
  const totals = seeds.map(firstMonth).sort((a, b) => a - b);
  // A 450-second month allows 28–56 arrivals (first at 3, then every 8–16 s).
  // Each starter should meet the Opening Night count of ten and the median
  // should repeat it at least twice. No run can pay more bills than arrivals.
  assert.ok(totals[0] >= 10 && totals.at(-1) <= 56, totals.join(', '));
  assert.ok(totals[Math.floor(totals.length / 2)] >= 20, totals.join(', '));
});
