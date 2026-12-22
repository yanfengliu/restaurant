import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCuisine } from '../src/cuisine.js';
import { createFryer, FRYER } from '../src/fryer.js';
import { basketPath, fallingPiece, fryStation } from '../src/fryMotion.js';
import { workbench } from './fixtures/bench.js';
import { potatoLunch } from './fixtures/fries.js';
import { tick, serviceFront } from '../src/engine.js';
import { createHearth, createUtensils } from '../src/serviceProps.js';
import { createCharacter, updateCharacter, updateCharacterPlacement } from '../src/characters.js';
import { sampleStride, sampleRoute, choreograph, servicePlan } from '../src/serviceMotion.js';

const { landing, contact, pivot, rimY } = FRYER;

// True mesh coordinates. In the oil, check the taper of each wire wall.
// Once in the air, check the cup and ceramic. Food-to-food contact remains
// a staged approximation, so test distinct trajectories and landing sites.
test('the pour clears the oil tank, follows the wire basket and lands beside the sauce', t => {
  const helpers = workbench(t);
  const { pieces, rest } = createCuisine(helpers).fryPieces(new THREE.Group());
  const basket = createFryer(helpers).basket(new THREE.Group());
  const centre = new THREE.Vector3(), orientation = new THREE.Quaternion();
  const b = new THREE.Vector3(), p = b.clone(), inverse = new THREE.Quaternion();
  const past = pieces.map(() => b.clone());
  const left = new Set();
  let gap = Infinity, fastest = 0, nearest = Infinity, floor = Infinity;
  let separation = Infinity, clearance = Infinity;
  for (let frame = 0; frame <= 4 * 240; frame++) {
    const remaining = 4 - frame / 240;
    basketPath(remaining, basket.position, basket.quaternion);
    inverse.copy(basket.quaternion).invert();
    for (const obj of basket.children) {
      const mesh = obj.geometry.attributes.position;
      for (let k = 0; k < mesh.count; k++) {
        p.fromBufferAttribute(mesh, k).add(obj.position).applyQuaternion(basket.quaternion).add(basket.position);
        const x = Math.abs(p.x - contact.x), z = Math.abs(p.z - contact.z);
        if (x < 0.169 && z < 0.218 && (x > 0.139 || z > 0.188)) clearance = Math.min(clearance, p.y - rimY);
      }
    }
    for (const [i, piece] of pieces.entries()) {
      fallingPiece(piece, i, remaining, centre, orientation);
      if (frame) fastest = Math.max(fastest, centre.distanceTo(past[i]) * 240);
      past[i].copy(centre);
      b.copy(centre).sub(basket.position).applyQuaternion(inverse);
      if (b.y > pivot.y + 0.013) left.add(i);
      // The first 16 vertices are the ends and four corners of each piece.
      for (let j = piece.start; j < piece.start + 16; j++) {
        p.fromBufferAttribute(rest, j).sub(piece).multiplyScalar(0.9).applyQuaternion(orientation).add(centre);
        if (!left.has(i)) {
          b.copy(p).sub(basket.position).applyQuaternion(inverse).sub(contact);
          const taper = 0.012 * b.y / (pivot.y - contact.y);
          gap = Math.min(gap, b.y, 0.102 + taper - Math.abs(b.x), 0.145 + taper - Math.abs(b.z));
        }
        p.sub(landing);
        floor = Math.min(floor, p.y - 0.0108);
        if (p.y <= 0.0522) nearest = Math.min(nearest, Math.hypot(p.x + 0.072, p.z + 0.0351) - 0.0414);
      }
      for (let j = 0; j < i; j++) separation = Math.min(separation, centre.distanceTo(past[j]));
    }
  }
  assert.equal(pieces.length, 15);
  assert.equal(left.size, pieces.length);
  assert.ok(clearance >= 0 && clearance < 0.001, 'tabs rest on the well, clearance ' + clearance);
  assert.ok(gap > 0, 'basket wire ' + gap);
  assert.ok(floor >= 0 && floor < 0.002, 'lowest corner ' + floor);
  assert.ok(nearest > 0.002 && nearest < 0.02, 'cup clearance ' + nearest);
  assert.ok(separation > 0.015, 'nearest centers ' + separation);
  assert.ok(fastest < 3.2 && fastest > 2.1, 'peak falling speed ' + fastest);
});

test('the moving pieces and dip become the same ready dish without a geometry change', t => {
  const helpers = workbench(t), cuisine = createCuisine(helpers);
  const source = new THREE.Group(), parent = new THREE.Group();
  const basket = createFryer(helpers).basket(new THREE.Group());
  basket.name = 'fry-basket';
  source.add(basket);
  const food = cuisine.fryPieces(parent);
  const station = fryStation(source, parent, food, helpers.material);
  t.after(station.dispose);
  station.draw(true, 6.7, 1.3);
  basket.updateMatrix();
  const pose = basket.matrix.clone();
  station.draw(true, 6.7, 1.3);
  basket.updateMatrix();
  assert.ok(basket.matrix.equals(pose));
  station.draw(true, 7.99, 0.01);
  const dip = cuisine.wareModel('plate', { recipeId: 'dip' }).children[0];
  const ready = cuisine.wareModel('plate', { recipeId: 'fries' }).children[0];
  for (const attribute of ['position', 'normal', 'color']) {
    const baked = ready.geometry.attributes[attribute].array;
    let j = 0, worst = 0;
    for (const obj of [dip, food.mesh]) for (const v of obj.geometry.attributes[attribute].array) {
      worst = Math.max(worst, Math.abs(v - baked[j++]));
    }
    assert.equal(j, baked.length);
    assert.ok(worst < 1e-6, attribute + ' mismatch ' + worst);
  }
  station.draw(true, 6.25, 1.75);
  assert.ok(basket.position.length() > 0.1);
  station.draw(false, 0, 0);
  assert.ok(basket.position.length() < 1e-6 && basket.quaternion.angleTo(new THREE.Quaternion()) < 1e-6);
});


test('a cook keeps the grip through the pour and releases it smoothly on the real ticket transition', t => {
  for (const [rotation, rate] of [[0, 120], [90, 60], [180, 240], [270, 30]]) {
    const game = potatoLunch(rotation);
    tick(game, 11);
    const chef = game.staff[0], actor = createCharacter(chef, true), u = actor.userData;
    const kit = workbench(t), source = new THREE.Group();
    const basket = createFryer(kit).basket(new THREE.Group());
    const data = game.objects.find(o => o.type === 'fryer');
    source.userData.data = data;
    source.rotation.y = serviceFront(game, data).rotation * Math.PI / 180;
    source.position.set(data.x + 0.5, 0, data.z + 0.5);
    basket.name = 'fry-basket';
    source.add(basket);
    const hearth = createHearth(new THREE.Scene(), { ...kit, ...createCuisine(kit), clearChildren: g => g.clear() });
    const objects = new Map([[data.id, source]]);
    createUtensils(kit)(actor, true);
    t.after(() => { hearth.dispose(); u.disposeCharacter(); });
    u.stride = {};
    let previous, last, held = 0, angle = 0, speed = 0, gap = 0, highest = 0;
    const dt = 1 / rate, centre = new THREE.Vector3();
    for (let i = 0; i < rate * 11; i++) {
      if (i) tick(game, dt);
      if (previous !== game.elapsed) {
        previous = game.elapsed;
        u.track = sampleRoute(u.track, chef, game.elapsed);
        u.plan = servicePlan(game, chef, id => game.objects.find(o => o.id === id), () => null);
        hearth.update(game, objects, i === 0);
      }
      const time = game.elapsed + game.accumulator;
      hearth.draw(time);
      sampleStride(u.track, game.accumulator, u.stride);
      const plan = choreograph(u, actor.rotation.y, time, game.accumulator, dt, i === 0);
      const place = updateCharacterPlacement(actor, { ...plan, y: 0, dt, interpolated: true, reset: i === 0 });
      const phase = hearth.pose(chef.id);
      plan.service.plating = phase;
      updateCharacter(actor, { ...place, moving: place.moving && plan.moving, dt, support: () => 0, service: plan.service });
      const hand = u.bones.handR;
      const palm = u.palms.R.clone().applyMatrix4(hand.matrixWorld);
      if (time > 149 && last) speed = Math.max(speed, palm.distanceTo(last) * rate);
      if (phase && time > 149 && phase.hold === 1) {
        held++;
        const raw = basket.localToWorld(centre.copy(FRYER.grip));
        gap = Math.max(gap, raw.distanceTo(palm));
        angle = Math.max(angle, hand.getWorldDirection(centre).angleTo(u.bones.forearmR.getWorldDirection(new THREE.Vector3())));
        highest = Math.max(highest, basket.localToWorld(centre.copy(FRYER.contact)).y);
        assert.ok(!u.tools.some(tool => tool.visible));
      }
      last = palm;
    }
    assert.ok(held > 5 * rate && highest > 1.18);
    assert.ok(gap < 0.027, 'grip center ' + gap);
    assert.ok(angle < 55 * Math.PI / 180, 'wrist bend ' + angle);
    assert.ok(speed < 6.3, 'peak hand speed ' + speed);
  }
});
