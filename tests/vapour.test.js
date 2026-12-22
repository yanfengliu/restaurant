import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Scene } from 'three';
import { createGame, tick } from '../src/engine.js';
import { createCuisine } from '../src/cuisine.js';
import { createHearth } from '../src/serviceProps.js';
import { workbench } from './fixtures/bench.js';

test('steam starts over the searing surface and outlives the lift but never the ready plate', t => {
  const scene = new Scene(), kit = workbench(t), game = createGame();
  const data = game.objects.find(o => o.type === 'stove'), source = new Group();
  source.position.set(data.x + 0.5, 0.1, data.z + 0.5);
  source.userData.data = data;
  const objects = new Map([[data.id, source]]);
  const stove = createHearth(scene, { ...kit, ...createCuisine(kit), clearChildren: g => g.clear() });
  t.after(() => stove.dispose());
  const plume = scene.getObjectByName('kitchen-steam');
  const { source: origin, phase } = plume.geometry.attributes;
  function advance(time) {
    tick(game, time - game.elapsed);
    stove.update(game, objects, false);
    stove.draw(game.elapsed);
    return plume.visible;
  }
  assert.equal(advance(9.5), false);
  assert.equal(advance(12), true);
  assert.ok(Math.abs(origin.getX(0) - source.position.x + 0.213) < 1e-5);
  assert.ok(Math.abs(origin.getZ(0) - source.position.z - 0.218) < 1e-5);
  assert.ok(Math.abs(origin.getY(0) - source.position.y - 1.00307) < 1e-5);
  assert.ok(Math.abs(phase.getX(0) - 2.25) < 1e-5);
  const snapshot = phase.array.slice();
  stove.draw(game.elapsed);
  assert.deepEqual(phase.array, snapshot);
  assert.equal(advance(15.5), true);
  assert.ok(phase.getX(0) < phase.getY(0));
  assert.equal(advance(16), true);
  assert.ok(phase.getX(0) > phase.getY(0));
  assert.equal(advance(16.75), false);
  assert.equal(advance(17.75), false);
});
