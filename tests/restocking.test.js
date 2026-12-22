import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, deserialize, dispatch, getSupplies, serialize, tick } from '../src/engine.js';

function act(game, action) {
  const result = dispatch(game, action);
  assert.ok(result.ok, result.message);
}
function batch(game, ingredientId, quantity) {
  act(game, { type: 'INGREDIENT_BATCH', ingredientId, quantity });
}
function place(game, itemType, x, z) {
  act(game, { type: 'PLACE', itemType, x, z });
}
function advance(game, seconds) {
  for (let t = 0; t < seconds; t += 60) tick(game, Math.min(60, seconds - t));
}
function forecast(game) {
  return Object.fromEntries(getSupplies(game).ingredients.filter((row) => row.batchQuantity).map((row) => [row.id, row.nextQuantity]));
}
const reload = (game) => deserialize(serialize(game));

test('a depleted ingredient gets a place on the next truck alongside stocked ingredients', () => {
  const game = createGame();
  advance(game, 134.75);
  assert.deepEqual(forecast(game), { flour: 8, tomato: 10, avocado: 0, steak: 6 });
  assert.equal(getSupplies(game).deliveries.ingredient.nextCost, 58);
  advance(game, 150);
  assert.deepEqual(forecast(game), { flour: 8, tomato: 6, avocado: 4, steak: 6 });
  assert.equal(getSupplies(game).deliveries.ingredient.nextCost, 58);
  const disabled = reload(game);
  act(disabled, { type: 'TOGGLE_RECIPE', recipeId: 'salad' });
  assert.deepEqual(forecast(disabled), forecast(game), 'The player still orders avocado when salad is off');
  batch(disabled, 'avocado', 0);
  assert.deepEqual(forecast(disabled), { flour: 8, tomato: 10, steak: 6 });
  const twin = reload(game), cash = game.cash;
  tick(game, 0.25);
  tick(twin, 0.25);
  assert.equal(serialize(twin), serialize(game));
  assert.equal(game.cash, cash - 58 - 9);
  assert.equal(getSupplies(game).ingredients.find((row) => row.id === 'avocado').usable, 4);
  assert.equal(game.supplies.ingredientBatches.tomato, 12);
});

test('only reachable stock counts and a depleted order takes space before extra stock', () => {
  const game = createGame('empty');
  place(game, 'shelf', 8, 8);
  batch(game, 'tomato', 4);
  advance(game, 135);
  for (const [x, z] of [[7, 8], [9, 8], [8, 7], [8, 9]]) place(game, 'wall', x, z);
  place(game, 'shelf', 12, 8);
  batch(game, 'tomato', 0);
  batch(game, 'potato', 6);
  advance(game, 150);
  batch(game, 'tomato', 4);
  assert.deepEqual(forecast(game), { potato: 2, tomato: 4 });
  const cash = game.cash;
  advance(game, 150);
  assert.equal(game.cash, cash - 10);
  const tomato = getSupplies(game).ingredients.find((row) => row.id === 'tomato');
  assert.deepEqual([tomato.usable, tomato.onHand], [4, 8]);
  assert.deepEqual(forecast(game), { potato: 0, tomato: 0 });
  assert.deepEqual(reload(game), game);
});

test('oversubscribed shelf orders retain catalog priority without affecting a fridge', () => {
  const game = createGame('empty');
  place(game, 'shelf', 8, 8);
  place(game, 'fridge', 10, 8);
  batch(game, 'potato', 6);
  batch(game, 'steak', 6);
  advance(game, 135);
  batch(game, 'tomato', 6);
  batch(game, 'chicken', 6);
  assert.deepEqual(forecast(game), { potato: 0, tomato: 6, steak: 0, chicken: 6 });
  batch(game, 'potato', 7);
  game.supplies.ingredientBatches = Object.fromEntries(Object.entries(game.supplies.ingredientBatches).reverse());
  assert.deepEqual(forecast(reload(game)), { potato: 6, tomato: 0, steak: 0, chicken: 6 });
  const poor = reload(game), stocks = structuredClone(game.supplies.stocks), cash = game.cash;
  poor.cash = 35;
  advance(poor, 150);
  advance(game, 150);
  assert.equal(poor.cash, 35);
  assert.deepEqual(poor.supplies.stocks, stocks);
  assert.equal(game.cash, cash - 36);
  assert.deepEqual(reload(game), game);
});

test('existing off-menu goods can leave less room than all depleted orders need', () => {
  const game = createGame('empty');
  place(game, 'shelf', 8, 8);
  batch(game, 'potato', 8);
  advance(game, 135);
  batch(game, 'potato', 0);
  for (const id of ['flour', 'tomato', 'avocado']) batch(game, id, 3);
  assert.deepEqual(forecast(game), { flour: 3, tomato: 1, avocado: 0 });
  const cash = game.cash;
  advance(game, 150);
  assert.equal(game.cash, cash - 5);
  assert.deepEqual(reload(game), game);
});
