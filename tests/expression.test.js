import test from 'node:test';
import { gripFingers } from './fixtures/hand.js';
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
  const { thumb, index, middle } = gripFingers(u.mesh.geometry, 'R');
  const { skinIndex } = u.mesh.geometry.attributes;
  const arms = { L: [], R: [] };
  for (let i = 0; i < skinIndex.count; i++) {
    const name = u.skeleton.bones[skinIndex.getX(i)].name;
    if (/^(hand|forearm)[LR]$/.test(name)) arms[name.at(-1)].push(i);
  }
  const [back, paper, clasp] = pad.children.slice(0, 3).map(part =>
    new THREE.Box3().setFromBufferAttribute(part.geometry.attributes.position).translate(part.position));
  const p = new THREE.Vector3();
  const over = box => p.x >= box.min.x && p.x <= box.max.x && p.z >= box.min.z && p.z <= box.max.z;
  let last, prior, contacts = 0, lifted = false, pinched = false;
  let resting = 0, carried = 0, ink = 0;
  const { belt, lines } = u.notebook;
  const home = new Map();
  for (let i = 0; i < 488; i++) {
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
    if (time < 7.5) continue;
    waiter.updateMatrixWorld(true);
    const palm = waiter.worldToLocal(u.palms.R.clone().applyMatrix4(u.bones.handR.matrixWorld));
    if (prior) assert.ok(prior.distanceTo(palm) < 0.025, 'continuous reach and release at ' + time);
    prior = palm;
    const weight = u.motion.gesture === 'write' ? u.motion.actionWeight : 0;
    for (const item of [pad, pencil]) {
      assert.ok(item.visible && item.scale.equals(new THREE.Vector3(1, 1, 1)), 'a full-size tool is always accounted for');
      if (weight <= 0.45) {
        const relative = belt.matrixWorld.clone().invert().multiply(item.matrixWorld);
        if (!home.has(item)) home.set(item, relative);
        assert.ok(relative.elements.every((x, i) => Math.abs(x - home.get(item).elements[i]) < 0.00001), 'the tool stays in its holder');
        resting++;
      }
    }
    if (weight >= 0.45) {
      carried++;
      const toPad = pad.matrixWorld.clone().invert().multiply(u.mesh.matrixWorld);
      let support = Infinity;
      for (const j of arms.L) {
        u.mesh.getVertexPosition(j, p).applyMatrix4(toPad);
        if (over(back)) support = Math.min(support, back.min.y - p.y);
      }
      assert.ok(support >= -0.0001, 'supporting fingers clear the underside');
      assert.ok(support < 0.001, 'the pad rests on the hand');
      for (const j of arms.R) {
        u.mesh.getVertexPosition(j, p).applyMatrix4(toPad);
        if (over(back)) assert.ok(p.y <= back.min.y || p.y >= (over(clasp) ? clasp : over(paper) ? paper : back).max.y,
          'the writing hand clears the pad at ' + time);
      }
    }
    if (time < 8.95 || time > 9.6) continue;
    assert.ok(pad.visible && pencil.visible);
    pad.worldToLocal(graphite.localToWorld(p.copy(tip)));
    assert.ok(over(paper));
    assert.ok(p.y >= paperHeight - 0.0005);
    if (time <= 9.18 || time >= 9.34) {
      assert.ok(Math.abs(p.y - paperHeight) < 0.001);
      assert.equal(Math.sign(p.z), time <= 9.18 ? 1 : -1);
      contacts++;
      const line = lines[Number(p.z < 0)], { drawRange, attributes } = line.geometry;
      if (drawRange.count && drawRange.count < line.geometry.index.count) {
        const j = drawRange.count / 3;
        const mark = new THREE.Vector3().fromBufferAttribute(attributes.position, j);
        assert.ok(p.distanceTo(mark) < 0.003, 'the ink follows the graphite');
        ink++;
      }
    } else if (p.y - paperHeight > 0.018) lifted = true;
    if (pinched || time <= 9) continue;
    // Measure skinned, morphed fingertips in the shaft's own coordinates.
    const shaft = pencil.children[0];
    const { radiusBottom: radius, height } = shaft.geometry.parameters;
    const toPen = shaft.matrixWorld.clone().invert().multiply(u.mesh.matrixWorld);
    const posed = new Map(arms.R.map(j => [j, u.mesh.getVertexPosition(j, new THREE.Vector3()).applyMatrix4(toPen)]));
    for (const digit of [thumb, index, middle]) {
      let distance = Infinity;
      for (const j of digit) {
        const { x, y, z } = posed.get(j);
        if (Math.abs(y) <= height / 2) distance = Math.min(distance, Math.hypot(x, z));
      }
      assert.ok(Math.abs(distance - radius) < 0.001);
    }
    // Fingertips can touch while a wide triangle farther up the palm crosses the shaft.
    const core = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(1.2 * radius, height, 1.2 * radius));
    const tri = new THREE.Triangle(), faces = u.mesh.geometry.index;
    for (let j = 0; j < faces.count; j += 3) {
      const a = posed.get(faces.getX(j)), b = posed.get(faces.getX(j + 1)), c = posed.get(faces.getX(j + 2));
      if (a && b && c) assert.ok(!core.intersectsTriangle(tri.set(a, b, c)), 'pencil clears the palm');
    }
    pinched = true;
  }
  assert.ok(contacts > 50 && lifted && pinched);
  assert.ok(resting > 210 && carried > 215 && ink > 44);
});
