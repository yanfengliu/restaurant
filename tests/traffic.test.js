import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, deserialize, dispatch, serialize, tick } from '../src/engine.js';

const reload = (game) => deserialize(serialize(game));

function fourServers() {
  const game = createGame();
  const act = (action) => {
    const result = dispatch(game, action);
    assert.ok(result.ok, result.message);
  };
  act({ type: 'HIRE', candidateId: game.candidates[0].id, x: 14, z: 11 });
  const serving = (priority) => {
    for (const { id } of game.staff) act({ type: 'PRIORITY', id, taskGroup: 'serving', priority });
  };
  serving('off');
  for (let i = 0; i < 240 && game.guests.filter((guest) => guest.state === 'waiting').length < 4; i++) tick(game, 0.25);
  serving('high');

  // Recreate a queue observed by the dishwasher at two consecutive turns.
  // The middle pair are passing each other 0.4 tiles into a one-tile aisle.
  // Both side approaches are exactly one following distance from that pair.
  const side = Math.sqrt(0.6 ** 2 - 0.4 ** 2);
  const route = (index, seatX, seatZ, x, z, ...steps) => {
    const guest = game.guests.find((g) => g.state === 'waiting' && g.x === seatX && g.z === seatZ);
    assert.ok(guest);
    const path = steps.map(([x, z]) => ({ x, z }));
    Object.assign(game.staff[index], { task: 'taking-order', guestId: guest.id, x, z, path });
  };
  route(0, 10, 13, 11 + side, 11, [11, 11], [11, 12], [10, 12]);
  route(1, 12, 10, 11, 11.6, [11, 11], [12, 11]);
  route(2, 12, 13, 11 - side, 12, [11, 12], [11, 13]);
  route(3, 10, 10, 11, 11.4, [11, 12], [10, 12], [10, 11]);
  return reload(game);
}

test('opposing traffic clears two adjacent turns without trapping four staff in a yielding cycle', () => {
  const game = fourServers();
  const starts = game.staff.map(({ x, z, guestId }) => ({ x, z, guestId }));
  tick(game, 0.25);
  const twin = reload(game);
  tick(game, 0.75);
  tick(twin, 0.75);
  for (const [i, { x, z, guestId }] of starts.entries()) {
    const worker = game.staff[i];
    assert.ok(Math.hypot(worker.x - x, worker.z - z) > 0.1, 'Each server must clear the crossing');
    assert.equal(worker.guestId, guestId);
  }
  tick(game, 5);
  tick(twin, 5);
  assert.equal(serialize(game), serialize(twin));
  for (const { guestId } of starts) assert.equal(game.orders.filter((order) => order.guestId === guestId).length, 1);
  assert.deepEqual(reload(game), game);
});

test('a head-on pass still leaves room for a server stopping beside a diner', () => {
  const setup = fourServers();
  const [server, passer, , oncoming] = setup.staff;
  // Shift the first crossing one tile west. The side approach now ends
  // at the crossing itself, where the server needs time to take an order.
  [server.guestId, oncoming.guestId] = [oncoming.guestId, server.guestId];
  server.x -= 1;
  server.path = [{ x: 10, z: 11 }];
  passer.x = oncoming.x = 10;
  passer.path.unshift({ x: 10, z: 11 });
  oncoming.path = [{ x: 10, z: 12 }];
  const game = reload(setup);
  tick(game, 0.25);
  assert.equal(game.staff[1].z, passer.z);
  tick(game, 0.75);
  assert.equal(game.staff[0].path.length, 0);
  assert.ok(game.staff[0].timer > 0);
  assert.ok(game.staff[1].z - game.staff[0].z >= 0.6 - 1e-6);
  tick(game, 5);
  assert.ok(game.orders.some((order) => order.guestId === passer.guestId));
});
