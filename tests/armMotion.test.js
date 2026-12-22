import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion } from 'three';
import { createCharacter, updateCharacter, updateCharacterPlacement } from '../src/characters.js';
import { createGame, tick } from '../src/engine.js';
import { sampleStride, sampleRoute, servicePlan, choreograph } from '../src/serviceMotion.js';

test('both arms follow a meal from the approaching server to the last bite and release', () => {
  const dt = 1 / 120;
  for (const [start, end, recipe] of [[22, 42.72, 'burger'], [48, 62.72, 'pasta']]) {
    const game = createGame();
    tick(game, start);
    const person = game.guests[0], actor = createCharacter(person, false), u = actor.userData;
    const find = id => game.objects.find(o => o.id === id);
    const previous = {};
    u.stride = {};
    let sampled, accepted = 0, raised = 0, left = false, maxTurn = 0, maxReach = 0;
    try {
      for (let i = 0; i <= (end - start) / dt; i++) {
        if (i) tick(game, dt);
        const time = game.elapsed + game.accumulator;
        if (sampled !== game.elapsed) {
          sampled = game.elapsed;
          u.track = sampleRoute(u.track, person, sampled, !i);
          u.plan = servicePlan(game, person, find);
        }
        sampleStride(u.track, game.accumulator, u.stride, u.plan);
        const frame = u.frame = choreograph(u, actor.rotation.y, time, game.accumulator, dt, !i);
        const move = updateCharacterPlacement(actor, { ...frame, dt, y: 0.1, reset: !i, interpolated: true });
        updateCharacter(actor, { ...frame, ...move, dt, support: () => 0.1 });
        const receiving = frame.service.action === 'accept';
        if (receiving) accepted++;
        if (u.motion.bite > 0.9) {
          assert.equal(person.mealRecipeId, recipe);
          raised++;
        }
        if (raised && !frame.seated) left = true;
        for (const side of ['L', 'R']) {
          const hand = u.bones['hand' + side];
          const palm = u.palms[side].clone().applyMatrix4(hand.matrixWorld);
          // A correct fork pose alone misses a flip inside the sleeve.
          const rotations = ['upperArm', 'elbow', 'forearm', 'hand'].map(part => u.bones[part + side].quaternion.clone());
          rotations.push(u.bones['forearm' + side].getWorldQuaternion(new Quaternion()));
          const prev = previous[side];
          if (prev) {
            if (frame.seated || prev.seated) maxReach = Math.max(maxReach, prev.palm.distanceTo(palm) / dt);
            rotations.forEach((q, j) => { maxTurn = Math.max(maxTurn, q.angleTo(prev.rotations[j])); });
          }
          previous[side] = { palm, rotations, seated: frame.seated };
        }
      }
      assert.ok(accepted >= 59 && raised > 60 && left, recipe + ' sample includes the entire service');
      assert.ok(maxReach < 3.5, 'receive and release without jumping ' + maxReach + ' m/s');
      assert.ok(maxTurn < Math.PI / 9, 'less than 20 degrees per sample ' + maxTurn);
    } finally {
      u.disposeCharacter();
    }
  }
});
