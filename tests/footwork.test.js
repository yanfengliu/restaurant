import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Quaternion, Vector3 } from 'three';
import { createGame, tick } from '../src/engine.js';
import { createCharacter, updateCharacter, updateCharacterPlacement } from '../src/characters.js';
import { sampleRoute, sampleStride, servicePlan, choreograph } from '../src/serviceMotion.js';

// Play actual orders from the opening shift. No traffic offsets or camera
// smoothing here. A plain group stands in for the weight in Sam's hands.
function follow(hz, start, seconds, guest) {
  const game = createGame(), dt = 1 / hz;
  tick(game, start);
  const data = guest ? game.guests[0] : game.staff[1];
  const actor = createCharacter(data, !guest), u = actor.userData;
  const dish = new Group(), find = id => game.objects.find(o => o.id === id);
  const feet = u.feet.map(() => ({ position: new Vector3(), rotation: new Quaternion() }));
  const p = new Vector3(), q = new Quaternion(), support = () => 0.1;
  let sampled, hip, turning, lift = 0, speed = 0, roll = 0, separation = Infinity, stops = 0;
  u.stride = {};
  try {
    for (let i = 0; i <= seconds * hz; i++) {
      if (i) tick(game, dt);
      if (sampled !== game.elapsed) {
        sampled = game.elapsed;
        u.track = sampleRoute(u.track, data, sampled, !i);
        u.plan = servicePlan(game, data, find, () => null);
        if (data.task === 'serving') u.carried.add(dish);
        else u.carried.clear();
      }
      sampleStride(u.track, game.accumulator, u.stride, u.plan);
      const time = sampled + game.accumulator;
      const frame = u.frame = choreograph(u, actor.rotation.y, time, game.accumulator, dt, !i);
      const move = updateCharacterPlacement(actor, { ...frame, dt, y: 0.1, reset: !i, interpolated: true });
      updateCharacter(actor, { ...frame, ...move, dt, support, moving: move.moving && (frame.moving || guest) });
      if (Math.abs(time - 45.6) < dt / 2) turning = Math.sin(actor.rotation.y);
      const y = u.bones.pelvis.matrixWorld.elements[13];
      if (i) lift = Math.max(lift, Math.abs(y - hip) / dt);
      hip = y;
      for (const [j, foot] of u.feet.entries()) {
        p.setFromMatrixPosition(foot.matrixWorld);
        foot.getWorldQuaternion(q);
        if (i) {
          speed = Math.max(speed, feet[j].position.distanceTo(p) / dt);
          roll = Math.max(roll, feet[j].rotation.angleTo(q) / dt);
        }
        feet[j].position.copy(p);
        feet[j].rotation.copy(q);
      }
      separation = Math.min(separation, feet[0].position.distanceTo(feet[1].position));
      if (Math.abs(time - 9.25) < dt && !guest && start === 7) {
        for (const { position } of feet) {
          assert.ok(Math.abs(position.y - 0.197) < 0.003, 'both heels settle before taking the order');
          stops++;
        }
      }
    }
    return { turning, lift, speed, roll, separation, stops };
  } finally {
    u.disposeCharacter();
  }
}

test('no ankle snap at lift, chair approach or the change of direction after pickup', () => {
  for (const hz of [30, 60, 120, 240]) {
    for (const [start, seconds, guest] of [[7, 3, false], [3, 7, true], [41, 8, false]]) {
      const pose = follow(hz, start, seconds, guest);
      const label = hz + ' Hz, ' + start + ' s, ' + JSON.stringify(pose);
      // At the fastest turn allow up to a quarter turn in 0.11 s and
      // a metre of swing in 0.11 s. A multi-centimetre step of the
      // pelvis at high refresh is visible even at the management camera.
      assert.ok(pose.roll < 14 && pose.speed < 9 && pose.lift < 1.85, label);
      assert.ok(pose.separation > 0.115, label);
      if (start === 41) assert.ok(pose.turning < -0.7, 'take the arc toward the next aisle at ' + label);
      if (start === 7) assert.ok(pose.stops >= 2);
    }
  }
});
