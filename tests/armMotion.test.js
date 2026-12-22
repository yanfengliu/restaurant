import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Quaternion, Triangle, Vector3 } from 'three';
import { createCharacter, updateCharacter, updateCharacterPlacement } from '../src/characters.js';
import { createGame, tick } from '../src/engine.js';
import { sampleStride, sampleRoute, servicePlan, choreograph, mealCycle } from '../src/serviceMotion.js';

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

test('the inner face of each sleeve clears the table edge while reaching and lowering', () => {
  // Test the full stock before its 11 mm roundover. At the back of the
  // wrist a cuff can have zero upper-arm weight but still use its index.
  const edge = new Box3(new Vector3(-0.47, 0.793, 0.398), new Vector3(0.47, 0.842, 1.34));
  for (const [id, name, detail] of [['guest-15', 'Greta', false], ['guest-14', 'Linh', true]]) {
    const diner = createCharacter({ id, name }, false, detail);
    try {
      const { mesh, skeleton } = diner.userData;
      const { index, attributes: { position, skinIndex, skinWeight } } = mesh.geometry;
      const arm = skeleton.bones.map(b => /^(upperArm|forearm|hand|thumb|elbow)[LR]$/.test(b.name));
      const pts = new Map(), sides = [];
      for (let j = 0; j < position.count; j++) {
        if (arm[skinIndex.getX(j)] || (skinWeight.getY(j) > 0.01 && arm[skinIndex.getY(j)])) pts.set(j, new Vector3());
      }
      for (let j = 0; j < index.count; j += 3) {
        const a = pts.get(index.getX(j)), b = pts.get(index.getX(j + 1)), c = pts.get(index.getX(j + 2));
        if (a && b && c) sides.push(new Triangle(a, b, c));
      }
      assert.ok(sides.length > 500);
      for (const recipe of ['burger', 'pasta']) {
        const action = recipe === 'burger' ? 'sandwich' : 'eat';
        const cycles = action === 'eat' ? 4 : 5;
        for (let i = 0; i < cycles * 23; i++) {
          if (action === 'eat' && i > 7 && i < cycles * 23 - 7) continue;
          const progress = i * 3.75 / 23;
          const meal = mealCycle({ mealRecipeId: recipe, mealTime: cycles * 3.75, timer: progress });
          const clock = 7 + progress + (detail ? 21.675 : 28.9);
          updateCharacter(diner, { snap: true, seated: true, tableDistance: 0.872, service: { clock, progress, meal, action } });
          for (const [j, p] of pts) mesh.getVertexPosition(j, p).applyMatrix4(mesh.matrixWorld);
          assert.ok(!sides.some(face => edge.intersectsTriangle(face)), name + ' reaching for ' + recipe + ' at ' + progress);
        }
      }
    } finally {
      diner.userData.disposeCharacter();
    }
  }
});
