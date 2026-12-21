import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, deserialize, dispatch, serialize, tick } from '../src/engine.js';

test('a saved half step and a capped triple-speed lunch agree with quarter-second updates', () => {
  const live = createGame();
  tick(live, 0.125);
  assert.equal(live.accumulator, 0.125);
  assert.ok(dispatch(live, { type: 'SPEED', speed: 3 }).ok);
  const split = deserialize(serialize(live));
  tick(live, 90);
  for (let n = 0; n < 240; n++) tick(split, 0.25);
  assert.equal(live.elapsed, 180);
  assert.equal(live.accumulator, 0.125);
  assert.ok(live.stats.served > 0);
  assert.deepEqual(live, split);
  assert.deepEqual(deserialize(serialize(live)), live);
});
