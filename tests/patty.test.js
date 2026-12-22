import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, DynamicDrawUsage, Group, LinearMipmapLinearFilter, Raycaster, Vector3 } from 'three';
import { createCuisine, searPatty, warmPatty } from '../src/cuisine.js';
import { panPlacement, pass, plateBurger } from '../src/kitchen.js';
import { skillet, SKILLET } from '../src/skillet.js';
import { turner } from '../src/turner.js';
import { workbench } from './fixtures/bench.js';

const near = (a, b, tolerance = 1e-7) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b);
const full = kitchen => kitchen.wareModel('plate', { recipeId: 'burger' }).getObjectByName('sandwich');

test('optional warmup is bounded and the cooking surface shares one disposable filtered texture', () => {
  let steps = 0;
  while (!warmPatty()) assert.ok(++steps <= 24);
  assert.equal(warmPatty(), true);
  const cleanup = [], kitchen = createCuisine(workbench({ after: f => cleanup.push(f) }));
  let releases = 0;
  try {
    const [heel, meat, crown] = kitchen.burgerParts(new Group());
    const { material, geometry } = meat, map = material.map;
    assert.equal(kitchen.burgerParts(new Group())[1].material, material);
    assert.equal(map, material.bumpMap);
    assert.equal(map, material.roughnessMap);
    assert.equal(map.minFilter, LinearMipmapLinearFilter);
    assert.ok(map.generateMipmaps && map.isDataTexture);
    map.addEventListener('dispose', () => releases++);
    const { width, height, data } = map.image;
    assert.ok(width * height <= 128 ** 2);
    assert.equal(geometry.attributes.uv.count, geometry.attributes.position.count);
    assert.equal(geometry.attributes.color.usage, DynamicDrawUsage);
    assert.ok(geometry.attributes.uv.array.every(Number.isFinite));
    const plated = full(kitchen);
    assert.equal(heel.material, crown.material);
    assert.equal(crown.material, plated.material);
    assert.notEqual(plated.material, material);
    // A neutral border survives several mip levels at the outer edge.
    const neutral = data[0];
    let low = 255, high = 0, sum = 0;
    for (let i = 0; i < width * height; i++) {
      const x = i % width, z = Math.floor(i / width), value = data[i * 4];
      if (Math.min(x, z, width - 1 - x, height - 1 - z) < 8) assert.equal(value, neutral);
      sum += value;
      low = Math.min(value, low);
      high = Math.max(value, high);
    }
    near(sum / (width * height), neutral, 1);
    near(material.roughness * neutral / 255, plated.material.roughness);
    near(material.color.r * neutral / 255, plated.material.color.r);
    assert.ok(low < neutral - 32 && high > neutral + 32);
  } finally {
    cleanup.forEach(f => f());
  }
  assert.equal(releases, 1);
});

test('the press browns one patty without moving vertices or changing another order', t => {
  const kitchen = createCuisine(workbench(t));
  const parts = kitchen.burgerParts(new Group()), [heel, meat] = parts;
  const other = kitchen.burgerParts(new Group())[1];
  const served = full(kitchen), { color, position, normal } = meat.geometry.attributes;
  const original = color.array.slice(), points = position.array.slice(), normals = normal.array.slice();
  const light = () => {
    let value = 0;
    for (let i = 0; i < color.count; i++) {
      value += 0.2126 * color.getX(i) + 0.7152 * color.getY(i) + 0.0722 * color.getZ(i);
    }
    return value / color.count;
  };
  const cooked = light();
  searPatty(meat, -1);
  const raw = color.array.slice(), version = color.version;
  assert.ok(light() > 2 * cooked);
  searPatty(meat, 0);
  searPatty(meat, NaN);
  searPatty(heel, 0);
  assert.equal(color.version, version);
  let previous = light();
  for (let i = 1; i <= 20; i++) {
    searPatty(meat, i / 20);
    assert.ok(light() <= previous + 0.0005);
    previous = light();
    assert.deepEqual(position.array, points);
    assert.deepEqual(normal.array, normals);
    assert.deepEqual(other.geometry.attributes.color.array, original);
  }
  assert.deepEqual(color.array, original);
  searPatty(meat, 0);
  assert.deepEqual(color.array, raw);
  searPatty(meat, 2);
  // No surface, shading or colour jump when the three parts become one.
  let vertex = 0, index = 0;
  for (const part of parts) {
    const { attributes, index: list } = part.geometry;
    for (const name of ['position', 'normal', 'color']) {
      const array = served.geometry.attributes[name].array;
      const expected = array.subarray(vertex * 3, vertex * 3 + attributes[name].array.length);
      assert.deepEqual(attributes[name].array, expected);
    }
    for (let i = 0; i < list.count; i++) assert.equal(vertex + list.getX(i), served.geometry.index.getX(index++));
    vertex += attributes.position.count;
  }
  assert.equal(index, served.geometry.index.count);
});

test('the textured patty sits on the flat pan and leaves clearance under the rim', t => {
  const kit = workbench(t), { pan } = skillet(kit);
  const [, meat] = createCuisine(kit).burgerParts(new Group());
  const { position, normal } = meat.geometry.attributes;
  const edge = new Float32Array(24);
  let relief = 0;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i), y = position.getY(i);
    const r = Math.hypot(x, z);
    assert.ok(r * meat.scale.x < SKILLET.floorRadius - 0.05);
    const k = Math.floor(24 * (Math.atan2(z, x) / (2 * Math.PI) + 0.5)) % 24;
    edge[k] = Math.max(r, edge[k]);
    if (r < 0.068 && y > 0.075 && normal.getY(i) < 0.95) relief++;
  }
  assert.ok(Math.max(...edge) - Math.min(...edge) > 0.012);
  assert.ok(relief > 20);
  meat.position.y = SKILLET.floorY - 0.9 * 0.046;
  pan.updateMatrixWorld();
  meat.updateMatrixWorld();
  const bounds = new Box3().setFromObject(meat, true);
  near(bounds.min.y, SKILLET.floorY);
  near(bounds.max.y, SKILLET.floorY + 0.03204);
  assert.ok(bounds.max.y < SKILLET.lipY - 0.02);
  for (let j = 0; j < 12; j++) {
    const x = Math.sin(j * Math.PI / 6) * 0.047, z = Math.cos(j * Math.PI / 6) * 0.047;
    const floor = height(pan, x, 0.12, z, -1);
    near(floor, SKILLET.floorY);
    near(height(meat, x, 0, z, 1), floor);
  }
});

function height(object, x, y, z, direction) {
  const ray = new Raycaster(new Vector3(x, y, z), new Vector3(0, direction, 0));
  return ray.intersectObject(object)[0]?.point.y;
}

test('the loaded turner supports the actual underside in every approach', t => {
  const kit = workbench(t), tools = new Group();
  const parts = createCuisine(kit).burgerParts(new Group());
  turner(tools, kit);
  const blade = tools.getObjectByName('turner-blade');
  const pose = { blade: new Vector3(), cover: new Vector3() };
  for (const rotation of [0, 90, 180, 270]) {
    const yaw = rotation * Math.PI / 180;
    const plate = new Vector3().copy(pass).applyAxisAngle(new Vector3(0, 1, 0), yaw);
    for (const [x, z] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const approach = panPlacement({ x: 0, z: 0, rotation }, { x, z });
      for (const remaining of [1.97, 1.62, 1.31]) {
        plateBurger(parts, approach.offset, plate, yaw, remaining, pose, approach);
        tools.position.copy(pose.tool);
        tools.quaternion.copy(pose.rotation);
        tools.updateMatrixWorld();
        parts[1].updateMatrixWorld();
        for (const u of [-0.0195, 0.0195]) for (const v of [-0.022, 0.008]) {
          const p = blade.localToWorld(new Vector3(u, 0, v));
          const top = height(blade, p.x, p.y + 0.04, p.z, -1);
          const underside = height(parts[1], p.x, p.y - 0.04, p.z, 1);
          assert.ok(underside >= top - 1e-6 && underside - top < 0.0004, 'food rests on the steel');
        }
      }
    }
  }
});
