import { createGame, dispatch, tick } from '../../src/engine.js';

// Use the normal potato delivery and a free cabinet rather than injecting an order.
export function potatoLunch(rotation = 0) {
  const game = createGame();
  function act(command) {
    const result = dispatch(game, command);
    if (!result.ok) throw new Error(result.message);
  }
  act({ type: 'TOGGLE_OPEN' });
  for (const recipeId of ['burger', 'salad', 'pasta']) act({ type: 'TOGGLE_RECIPE', recipeId });
  if (rotation) {
    const cabinet = game.objects.find(item => item.type === 'counter' && item.x === 12 && item.z === 8);
    act({ type: 'MOVE', id: cabinet.id, x: 12, z: 8, rotation });
  }
  act({ type: 'PLACE', x: 12, z: 8, itemType: 'fryer' });
  act({ type: 'PLACE', x: 13, z: 8, itemType: 'cuttingboard' });
  act({ type: 'PLACE', x: 16, z: 10, itemType: 'shelf' });
  for (const ingredientId of Object.keys(game.supplies.ingredientBatches)) {
    act({ type: 'INGREDIENT_BATCH', ingredientId, quantity: ingredientId === 'potato' ? 10 : 0 });
  }
  for (const seconds of [60, 60, 15]) tick(game, seconds);
  act({ type: 'TOGGLE_RECIPE', recipeId: 'fries' });
  act({ type: 'TOGGLE_OPEN' });
  return game;
}
