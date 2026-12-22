import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, tick } from '../src/engine.js';
import * as THREE from 'three';
import { articulation, createCharacter, updateCharacterPlacement, updateCharacter } from '../src/characters.js';
import { createUtensils, paperHeight } from '../src/serviceProps.js';
import { workbench } from './fixtures/bench.js';
import { exchange, servicePlan, sampleRoute, sampleStride, choreograph } from '../src/serviceMotion.js';

test('a waiter and diner speak in turns within the actual reservation', () => {
  const game = createGame();
  tick(game, 8.75);
  const find = id => game.objects.find(o => o.id === id);
  const guest = game.guests[0], server = game.staff.find(person => person.guestId === guest.id);
  const diner = servicePlan(game, guest, find), waiter = servicePlan(game, server, find);
  assert.equal(waiter.exchange, server);
  assert.equal(diner.exchange, server);
  assert.equal(waiter.look, guest);
  assert.equal(diner.waiter, server);
  let firstVoice = 0, secondVoice = 0;
  for (let i = 0; i < 180; i++) {
    const a = exchange(i / 120, true), b = exchange(i / 120, false);
    assert.equal(a.words * b.words, 0);
    assert.equal(articulation({ conversation: a }, 0, 1), a.words);
    if (a.words > 0.1) firstVoice++;
    if (b.words > 0.1) secondVoice++;
  }
  assert.ok(firstVoice > 24 && secondVoice > 40);
  tick(game, 1);
  assert.ok(!servicePlan(game, guest, find).exchange);
  assert.ok(!servicePlan(game, server, find).exchange);
});

test('opening to bite leads the chew and ends before the next reach', () => {
  for (const action of ['sandwich', 'eat']) {
    const service = { meal: { interval: 3.6 }, action };
    const a = t => articulation(service, t, 1);
    assert.equal(a(0.25), 0);
    assert.ok(a(0.45) > 0.7 && a(0.45) > a(0.57));
    assert.ok(a(0.6) > 0 && a(0.68) > 0 && a(0.6) !== a(0.68));
    assert.equal(a(0.98), 0);
    assert.equal(articulation(service, 0.45, 0), 0);
  }
});

test('attention tracks guests and jobs without changing the underlying assignments', () => {
  const game = createGame();
  tick(game, 6);
  const find = id => game.objects.find(o => o.id === id);
  const server = game.staff.find(person => person.name === 'Sam');
  const before = JSON.stringify(game);
  assert.equal(servicePlan(game, server, find).watch, game.guests[0]);
  assert.equal(JSON.stringify(game), before);
  // At 37 seconds the first diner is more than halfway through the
  // meal and is a more relevant cue than a nearby colleague.
  tick(game, 31);
  const porter = game.staff.find(person => person.name === 'Jordan');
  assert.equal(servicePlan(game, porter, find).watch, game.guests[0]);
});


test('writing puts the actual nib on the paper, lifts to change line and curls the drawing hand around the pencil', t => {
  const game = createGame(), dt = 1 / 120;
  tick(game, 7);
  const sam = game.staff.find(s => s.name === 'Sam');
  const waiter = createCharacter(sam), u = waiter.userData;
  t.after(() => u.disposeCharacter());
  u.stride = {};
  createUtensils(workbench(t))(waiter, true);
  const [pad, pencil] = u.tools.filter(tool => tool.name === 'write');
  const graphite = pencil.children.find(part => part.position.y < -0.09);
  const tip = new THREE.Vector3(0, -graphite.geometry.parameters.height / 2, 0);
  const { position, skinIndex } = u.mesh.geometry.attributes;
  const bone = u.skeleton.bones.indexOf(u.bones.handR);
  const p = new THREE.Vector3();
  let last, contacts = 0, lifted = false, pinched = false;
  for (let i = 0; i < 338; i++) {
    if (i) tick(game, dt);
    if (last !== game.elapsed) {
      last = game.elapsed;
      u.track = sampleRoute(u.track, sam, game.elapsed);
      u.plan = servicePlan(game, sam, id => game.objects.find(o => o.id === id));
    }
    const time = game.elapsed + game.accumulator;
    sampleStride(u.track, game.accumulator, u.stride);
    const step = choreograph(u, waiter.rotation.y, time, game.accumulator, dt, i === 0);
    const move = updateCharacterPlacement(waiter, { ...step, y: 0, dt, interpolated: true, reset: i === 0 });
    updateCharacter(waiter, { ...move, moving: step.moving && move.moving, service: step.service, dt });
    if (time < 8.95 || time > 9.6) continue;
    assert.ok(pad.visible && pencil.visible);
    waiter.updateMatrixWorld(true);
    pad.worldToLocal(graphite.localToWorld(p.copy(tip)));
    assert.ok(Math.abs(p.x) < 0.075 && Math.abs(p.z) < 0.09);
    assert.ok(p.y >= paperHeight - 0.0005);
    if (time <= 9.18 || time >= 9.34) {
      assert.ok(Math.abs(p.y - paperHeight) < 0.001);
      assert.equal(Math.sign(p.z), time <= 9.18 ? 1 : -1);
      contacts++;
    } else if (p.y - paperHeight > 0.018) lifted = true;
    if (pinched || time <= 9) continue;
    // Measure skinned, morphed fingertips in the shaft's own coordinates.
    const shaft = pencil.children[0];
    const gap = [Infinity, Infinity];
    for (let j = 0; j < position.count; j++) {
      if (skinIndex.getX(j) !== bone || position.getX(j) <= 0.37) continue;
      shaft.worldToLocal(u.mesh.localToWorld(u.mesh.getVertexPosition(j, p)));
      if (Math.abs(p.y) > shaft.geometry.parameters.height / 2) continue;
      const digit = position.getX(j) > 0.393 ? 0 : 1;
      gap[digit] = Math.min(gap[digit], Math.hypot(p.x, p.z));
    }
    for (const distance of gap) assert.ok(Math.abs(distance - shaft.geometry.parameters.radiusBottom) < 0.002);
    pinched = true;
  }
  assert.ok(contacts > 50 && lifted && pinched);
});
