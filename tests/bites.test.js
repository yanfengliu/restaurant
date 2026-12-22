import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Group, Ray, Raycaster, Vector3 } from 'three';
import { burgerPose, createCuisine, warmBurger } from '../src/cuisine.js';
import { workbench } from './fixtures/bench.js';
import { createGame, deserialize, serialize, tick } from '../src/engine.js';
import { holdSandwich } from '../src/sandwich.js';
import { mealCycle, placeSandwich } from '../src/serviceMotion.js';

const point = p => new Vector3(p.x, p.y, p.z);
const down = new Vector3(0, -1, 0);
const serve = t => {
  const { wareModel } = createCuisine(workbench(t));
  return (bites, totalBites) => wareModel('plate', { recipeId: 'burger', bites, totalBites });
};

// Collapse the hard shading seams by exact Float32 position. An intact shell
// has each directed edge once and every reverse edge once.
function inspect(mesh) {
  const { index, attributes: { position, normal, color } } = mesh.geometry;
  const vertices = new Map(), edges = new Set(), triangles = [];
  const parent = [], root = i => parent[i] === i ? i : parent[i] = root(parent[i]);
  const byIndex = [];
  const delta = new Vector3(), next = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const p = new Vector3().fromBufferAttribute(position, i);
    const key = p.toArray().join();
    if (!vertices.has(key)) {
      p.id = vertices.size;
      parent.push(p.id);
      vertices.set(key, p);
    }
    byIndex.push(vertices.get(key));
    assert.ok(Math.abs(delta.fromBufferAttribute(normal, i).length() - 1) < 1e-5);
    assert.ok(Number.isFinite(delta.fromBufferAttribute(color, i).length()));
  }
  let volume = 0, mx = 0, mz = 0;
  for (let i = 0; i < index.count; i += 3) {
    const face = [0, 1, 2].map(j => byIndex[index.getX(i + j)]);
    const [a, b, c] = face;
    assert.ok(delta.subVectors(b, a).cross(next.subVectors(c, a)).lengthSq() > 1e-18);
    const piece = a.dot(delta.crossVectors(b, c)) / 6;
    volume += piece;
    mx += piece * (a.x + b.x + c.x) / 4;
    mz += piece * (a.z + b.z + c.z) / 4;
    for (let j = 0; j < 3; j++) {
      const p = face[j], q = face[(j + 1) % 3];
      const key = p.id * vertices.size + q.id;
      assert.ok(!edges.has(key), 'no doubled edges');
      assert.ok(p.distanceTo(q) < 0.13, 'no bridge across the eaten area');
      parent[root(p.id)] = root(q.id);
      edges.add(key);
    }
    triangles.push(face);
  }
  for (const key of edges) {
    assert.ok(edges.has((key % vertices.size) * vertices.size + Math.floor(key / vertices.size)), 'closed shell');
  }
  const parts = new Map();
  for (const face of triangles) {
    const id = root(face[0].id);
    if (!parts.has(id)) parts.set(id, []);
    parts.get(id).push(face);
  }
  return { parts: [...parts.values()], volume, x: mx / volume, z: mz / volume };
}

function column(part, x, z) {
  const ray = new Ray(new Vector3(x, 0.25, z), down), p = new Vector3();
  let bottom = Infinity, top = -Infinity;
  for (const [a, b, c] of part) {
    if (!ray.intersectTriangle(a, b, c, false, p)) continue;
    bottom = Math.min(bottom, p.y);
    top = Math.max(top, p.y);
  }
  return { bottom, top };
}

test('incremental preparation can be finished on demand without scheduling work', t => {
  const dish = serve(t);
  assert.equal(warmBurger(1, 6), false);
  const meal = dish(1, 6).getObjectByName('sandwich');
  assert.equal(warmBurger(1, 6), true);
  assert.deepEqual(dish(1, 6).getObjectByName('sandwich').geometry.index.array, meal.geometry.index.array);
  let calls = 0;
  do {
    assert.ok(++calls <= 10, 'bounded preparation per partial burger');
  } while (!warmBurger(2, 6));
  assert.ok(burgerPose(2, 6).mouth.z > 0);
  assert.equal(warmBurger(6, 6), true);
  assert.equal(burgerPose(6, 6), null);
});

test('every bite leaves seven supported, closed layers, attached sesame and progressive crumbs', t => {
  const dish = serve(t);
  for (let total = 4; total <= 7; total++) {
    let previous = Infinity, previousSeeds = Infinity, plateTriangles = 0;
    for (let bites = 0; bites <= total; bites++) {
      const plate = dish(bites, total);
      const mesh = plate.getObjectByName('sandwich');
      assert.ok(plate.children.reduce((n, m) => n + m.geometry.index.count / 3, 0) < 4000);
      assert.equal(plate.children.length, bites === total ? 1 : 2);
      const ceramic = plate.children.at(-1).geometry.index.count / 3;
      assert.ok(ceramic >= plateTriangles);
      if (bites && bites < total) assert.ok(ceramic > plateTriangles, 'crumbs accumulate on the plate');
      plateTriangles = ceramic;
      if (bites === total) {
        assert.equal(mesh, undefined);
        assert.equal(burgerPose(bites, total), null);
        continue;
      }
      const { volume, parts, x, z } = inspect(mesh);
      assert.ok(volume > 0 && volume < previous - 0.0001, 'meaningful reduction each bite');
      previous = volume;
      assert.ok(parts.length >= 7 && parts.length < previousSeeds, 'no new loose pieces');
      previousSeeds = parts.length;
      const { center } = burgerPose(bites, total);
      const stack = parts.slice(0, 7);
      assert.ok(column(stack[0], x, z).bottom <= 0.01225, 'supported over the centre of volume');
      assert.ok(stack.every(part => part.length > 15));
      assert.ok([0, -0.012, 0.012].some(dx => [0, -0.012, 0.012].some(dz => {
        const contact = stack.map(part => column(part, center.x + dx, center.z + dz));
        return contact.every((part, i) => part.bottom <= part.top && (!i || part.bottom < contact[i - 1].top));
      })), 'every layer rests on its neighbour');
      if (bites) for (const seed of parts.slice(7)) {
        assert.equal(seed.length, 8);
        const bounds = new Box3().setFromPoints(seed.flat());
        const { x, z } = bounds.getCenter(new Vector3());
        assert.ok(column(stack[6], x, z).top > bounds.min.y, 'seed is seated in the remaining crown');
      }
    }
  }
});

function surface(mesh, origin, axis) {
  return new Raycaster(origin, axis).intersectObject(mesh, false)[0]?.point;
}

test('mouth touches the next bite, palms reach real edges and the plate keeps supporting the heel', t => {
  const dish = serve(t), towardMeal = new Vector3(0, 0, -1);
  for (let total = 4; total <= 7; total++) {
    let oldContact;
    for (let bites = 0; bites < total; bites++) {
      const mesh = dish(bites, total).getObjectByName('sandwich');
      mesh.geometry.computeBoundingBox();
      const { center, mouth, grip, halfWidth } = burgerPose(bites, total);
      const bounds = mesh.geometry.boundingBox;
      assert.ok(bounds.getCenter(new Vector3()).distanceTo(point(center)) < 1e-7);
      assert.ok(Math.abs(bounds.min.y - 0.012) < 1e-7);
      const contact = surface(mesh, point(mouth).setZ(0.25), towardMeal);
      assert.ok(contact && contact.distanceTo(point(mouth)) < 0.0001, 'mouth touches an exposed surface');
      if (oldContact) {
        const now = surface(mesh, oldContact.clone().setZ(0.25), towardMeal);
        assert.ok(!now || oldContact.z - now.z > 0.025, 'the contacted area was removed');
      }
      oldContact = contact;
      for (const side of [-1, 1]) {
        const finger = surface(mesh, point(grip).setX(side * 0.25), new Vector3(-side, 0, 0));
        assert.ok(finger && Math.abs(finger.x - grip.x - side * halfWidth) < 0.0001);
      }
      mesh.removeFromParent();
      mesh.scale.setScalar(0.9);
      const diner = new Group(), plate = new Group();
      diner.rotation.y = 1.13 + bites;
      diner.position.set(8.4, 0.1, 7.9);
      const lip = new Vector3(0.012, 1.21, 0.174);
      const offset = new Vector3(mouth.x - center.x, center.y - mouth.y, mouth.z - center.z);
      diner.userData.motion = { bite: 1, sandwich: lip.clone().addScaledVector(offset, mesh.scale.x) };
      placeSandwich(mesh, plate, diner);
      assert.ok(diner.worldToLocal(mesh.localToWorld(point(mouth))).distanceTo(lip) < 1e-6);

      // A mid-lift swap changes the bounding centre. Compensate the held
      // target for the centre difference to keep the original frame fixed.
      const next = burgerPose(bites + 1, total);
      if (next) {
        const replacement = dish(bites + 1, total).getObjectByName('sandwich');
        replacement.geometry.computeBoundingBox();
        replacement.removeFromParent();
        replacement.scale.copy(mesh.scale);
        const shift = new Vector3(center.x - next.center.x, next.center.y - center.y, center.z - next.center.z);
        diner.userData.motion.sandwich.addScaledVector(shift, mesh.scale.x);
        placeSandwich(replacement, plate, diner);
        assert.ok(mesh.position.distanceTo(replacement.position) < 1e-7);
      }
    }
  }
});

test('cached shapes keep independent geometry and intact kitchen surfaces', t => {
  const { wareModel, burgerParts } = createCuisine(workbench(t));
  const parts = burgerParts(new Group());
  const make = bites => wareModel('plate', { recipeId: 'burger', bites, totalBites: 6 }).getObjectByName('sandwich').geometry;
  const pristine = make(0);
  for (const attr of ['position', 'normal', 'color']) {
    assert.deepEqual(Array.from(pristine.attributes[attr].array), parts.flatMap(m => Array.from(m.geometry.attributes[attr].array)));
  }
  const first = make(2), second = make(2);
  assert.notEqual(first, second);
  first.attributes.position.setX(0, 1);
  assert.notEqual(second.attributes.position.getX(0), 1);
  assert.deepEqual(make(2).attributes.position.array, second.attributes.position.array);
  assert.ok(Object.isFrozen(burgerPose(2, 6).mouth));
});

test('the visible cut changes once at each jaw close and survives a mid-bite save', () => {
  const game = createGame();
  tick(game, 23);
  const guest = game.guests[0], plate = guest.wareId;
  const meal = mealCycle(guest);
  assert.equal(meal.totalBites, 5);
  const stamps = [0];
  while (guest.state === 'eating') {
    const now = mealCycle(guest);
    assert.equal(guest.wareId, plate);
    if (now.bites !== stamps.at(-1)) {
      const phase = guest.timer / meal.interval - stamps.at(-1);
      assert.ok(phase >= 0.46 && phase < 0.56);
      const loaded = deserialize(serialize(game)).guests.find(g => g.id === guest.id);
      assert.deepEqual(mealCycle(loaded), now);
      stamps.push(now.bites);
    }
    tick(game, 0.25);
  }
  assert.deepEqual(stamps, [0, 1, 2, 3, 4, 5]);
  assert.equal(game.supplies.ware.find(item => item.id === plate).state, 'dirty');
});

test('one lift keeps the same hand and food anchors across the jaw closing tick', () => {
  const mouth = new Vector3(0, 1.22, 0.26);
  for (let t = 13; t <= 24; t += 0.125) {
    const record = timer => mealCycle({ timer, mealTime: t, mealRecipeId: 'burger' });
    const { interval, totalBites } = record(0);
    for (let n = 0; n < totalBites; n++) {
      const time = Math.ceil(4 * interval * (n + 0.46)) * 0.25;
      const a = record(time - 0.25), b = record(time);
      assert.equal(a.bites, n);
      assert.equal(b.bites, n + 1);
      const first = holdSandwich(a, time, 0.872, mouth, 1), next = holdSandwich(b, time, 0.872, mouth, 1);
      assert.equal(first.grip, 1);
      assert.equal(first.lift, 1);
      assert.equal(first.left, next.left);
      assert.equal(first.right, next.right);
      assert.ok(first.anchor.distanceTo(next.anchor) < 1e-7);
      assert.equal(next.grip, first.grip);
    }
  }
});
