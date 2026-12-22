import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, deserialize, dispatch, serialize, tick } from '../src/engine.js';

const reload = (game) => deserialize(serialize(game));
const act = (game, action) => {
  const result = dispatch(game, action);
  assert.ok(result.ok, result.message);
};
const priority = (game, worker, taskGroup, value) => act(game, {
  type: 'PRIORITY', id: worker.id, taskGroup, priority: value,
});
const hire = (game, x, z) => {
  act(game, { type: 'HIRE', candidateId: game.candidates[0].id, x, z });
  return game.staff.at(-1);
};
const place = (game, x, z, itemType = 'wall') => act(game, { type: 'PLACE', itemType, x, z });
const until = (game, condition, seconds) => {
  for (let i = 0; i < seconds * 4 && !condition(); i++) tick(game, 0.25);
  assert.ok(condition(), `Expected service to progress by ${game.elapsed} seconds`);
};

test('a ticket written after the cook’s turn reaches the cook already at the stove', () => {
  const game = createGame();
  tick(game, 9.5);
  const cook = game.staff[0], backup = hire(game, 11, 11);
  const disabled = reload(game);
  priority(disabled, cook, 'cooking', 'off');

  tick(game, 0.25);
  const queued = reload(game);
  assert.equal(queued.orders[0].recipeId, 'burger');
  assert.equal(queued.orders[0].staffId, undefined);
  tick(queued, 0.25);
  assert.equal(queued.orders[0].staffId, cook.id);
  assert.equal(queued.orders[0].state, 'cooking');
  assert.equal(queued.staff.at(-1).task, 'idle');

  // The same ticket goes to the backup if the nearer cook is unavailable.
  // Re-enabling the cook mid-walk must not change an existing assignment.
  tick(disabled, 0.25);
  assert.equal(disabled.orders[0].staffId, backup.id);
  assert.ok(disabled.staff.at(-1).path.length);
  priority(disabled, cook, 'cooking', 'high');
  until(disabled, () => disabled.orders[0].state === 'cooking', 8);
  assert.equal(disabled.orders[0].staffId, backup.id);
  assert.equal(disabled.staff.filter((worker) => worker.orderId === disabled.orders[0].id).length, 1);
  assert.deepEqual(reload(disabled), disabled);
});

test('an employee behind a wall cannot hold up a more distant server', () => {
  const game = createGame();
  tick(game, 7.25);
  const server = game.staff[1], nearby = hire(game, 10, 12);
  // A chair at (10,13) closes the fourth side of this pocket.
  place(game, 9, 12);
  place(game, 11, 12);
  place(game, 10, 11);
  tick(game, 0.25);
  const guest = game.guests[0];
  assert.equal(guest.state, 'waiting');
  assert.equal(nearby.task, 'idle');
  assert.equal(server.guestId, guest.id);
  until(game, () => guest.state === 'ordered', 5);
  assert.deepEqual(reload(game), game);
});

function twoTables() {
  const game = createGame();
  priority(game, game.staff[1], 'serving', 'off');
  priority(game, game.staff[2], 'cleaning', 'off');
  until(game, () => game.guests.filter((guest) => guest.state === 'waiting').length === 2, 40);
  game.stats.cleanliness = 89;
  return game;
}

test('the worker’s priority and oldest eligible ticket still precede a short walk', () => {
  const service = twoTables(), cleaning = reload(service);
  const [older, closer] = service.guests, server = service.staff[1];
  assert.ok(older.timer > closer.timer);
  assert.equal(Math.abs(closer.x - server.x) + Math.abs(closer.z - server.z), 1);
  priority(service, server, 'serving', 'high');
  priority(service, server, 'cleaning', 'low');
  priority(cleaning, server, 'serving', 'low');
  priority(cleaning, server, 'cleaning', 'high');
  tick(service, 0.25);
  tick(cleaning, 0.25);
  assert.equal(server.guestId, older.id);
  assert.equal(cleaning.staff[1].task, 'cleaning');
});

test('a reserved approach defers only that table until its working space clears', () => {
  const game = twoTables(), [older, next] = game.guests, server = game.staff[1];
  place(game, 11, 10);
  place(game, 10, 9);
  place(game, 10, 12, 'bin');
  const cleaner = hire(game, 10, 11);
  priority(game, cleaner, 'serving', 'off');
  tick(game, 0.25);
  assert.equal(cleaner.task, 'cleaning');
  assert.equal(cleaner.path.length, 0);
  priority(game, server, 'serving', 'high');
  tick(game, 0.25);
  assert.equal(server.guestId, next.id);
  assert.equal(older.state, 'waiting');
  until(game, () => server.guestId === older.id, 15);
  assert.equal(cleaner.task, 'idle');
  assert.equal(next.state, 'ordered');
  assert.deepEqual(reload(game), game);
});

test('idle staff clear a blind counter together and settle without invented assignments', () => {
  const game = createGame('empty');
  place(game, 6, 8);
  place(game, 8, 8);
  place(game, 7, 7, 'stove');
  hire(game, 7, 8);
  hire(game, 7, 9);
  tick(game, 0.25);
  assert.ok(game.staff[0].z > 8 && game.staff[1].z > 9);
  const twin = reload(game);
  tick(game, 2);
  tick(twin, 2);
  assert.equal(serialize(game), serialize(twin));
  assert.deepEqual(game.staff.map(({ x, z }) => [x, z]), [[7, 9], [7, 10]]);
  assert.ok(game.staff.every((member) => member.task === 'idle' && !member.path.length));
});
