import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FRYER, createFryer } from '../src/fryer.js';
import { kitchen } from '../src/kitchen.js';
import { createCuisine } from '../src/cuisine.js';
import { staticGeometry } from '../src/staticGeometry.js';
import { workbench } from './fixtures/bench.js';

const { contact, pivot, grip, landing, oilY, rimY } = FRYER;
const down = new THREE.Vector3(0, -1, 0);
const near = (a, b, eps = 0.00001) => assert.ok(Math.abs(a - b) < eps, a + ' vs ' + b);
const bounds = group => new THREE.Box3().setFromObject(group, true);
const hit = (model, x, z, y = 2, direction = down) =>
  new THREE.Raycaster(new THREE.Vector3(x, y, z), direction).intersectObject(model)[0];

function setup(t) {
  const kit = workbench(t);
  // Exercise the same map and metal split as the production kitchen.
  kit.palette.steel = kit.material(0xd8e0df, { roughness: 0.29, metalness: 0.63 });
  kit.palette.brass = kit.material(0xffbb5c, { roughness: 0.24, metalness: 0.67 });
  const scale = new THREE.Texture();
  t.after(() => scale.dispose());
  const painted = kit.painted;
  kit.painted = (...args) => Object.assign(painted(...args), { map: scale });
  const model = createFryer(kit);
  const batch = staticGeometry(new THREE.Scene());
  t.after(() => batch.dispose());
  return { kit, batch, body: model.body(new THREE.Group()), basket: model.basket(new THREE.Group()) };
}

test('countertop fryer stands on the existing worktop and leaves the full plate clear at each rotation', t => {
  const { kit, body, basket } = setup(t);
  const counter = new THREE.Group();
  kitchen(kit).counter(counter);
  const station = new THREE.Group();
  station.add(counter, body, basket);
  const dish = createCuisine(kit).wareModel('plate', { recipeId: 'fries' });
  const radius = bounds(dish).max.x;
  assert.ok(radius >= 0.165);
  near(landing.x, 0.19);
  near(landing.y, 0.95);
  near(landing.z, 0.2);
  near(bounds(body).min.y, 0.9);
  assert.ok(bounds(body).max.y < 1.32);
  for (const item of [body, basket]) {
    const { min, max } = bounds(item);
    assert.ok(min.x > -0.5 && max.x < 0.5 && min.z > -0.5 && max.z < 0.5);
  }
  for (let turn = 0; turn < 4; turn++) {
    station.rotation.y = turn * Math.PI / 2;
    station.updateMatrixWorld();
    const local = (x, z) => new THREE.Vector3(x, 0, z).applyQuaternion(station.quaternion);
    for (const dx of [-0.127, 0.127]) for (const dz of [-0.168, 0.169]) {
      const { x, z } = local(contact.x + dx, contact.z + dz);
      const foot = hit(body, x, z, 0.85, THREE.Object3D.DEFAULT_UP);
      near(foot.point.y, hit(counter, x, z).point.y);
    }
    for (const r of [0, 0.081, radius]) for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 12;
      const { x, z } = local(landing.x + r * Math.cos(a), landing.z + r * Math.sin(a));
      near(hit(station, x, z).point.y, landing.y);
    }
  }
});

test('the detachable basket rests on both rims with clear apertures, a graspable handle and a pour edge', t => {
  const { body, basket } = setup(t);
  body.updateMatrixWorld();
  basket.updateMatrixWorld();
  const { x, y, z } = contact;
  near(hit(body, x, z).point.y, oilY);
  near(hit(basket, x, z).point.y, y, 0.00035);
  assert.ok(oilY - y > 0.06 && rimY - oilY > 0.035);
  for (let row = -5; row <= 5; row++) {
    const offset = row * 0.01;
    assert.equal(hit(basket, x + offset + 0.005, z + 0.005), undefined, 'open floor mesh');
    assert.ok(hit(basket, x + offset, z + 0.005), 'wire between holes');
  }
  for (const direction of [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)]) {
    assert.equal(hit(basket, x + 0.025, z + 0.025, 1.118, direction), undefined, 'side opening');
    assert.ok(hit(basket, x, z, 1.118, direction));
  }
  for (const side of [-1, 1]) for (const end of [-1, 1]) {
    const px = x + side * 0.072, pz = z + end * 0.198;
    near(hit(body, px, pz).point.y, rimY);
    near(hit(basket, px, pz, 1.13, THREE.Object3D.DEFAULT_UP).point.y, rimY, 0.0008);
  }
  near(hit(basket, pivot.x, pivot.z).point.y, pivot.y + 0.004);
  assert.ok(pivot.x > x && pivot.x < landing.x - 0.165);
  near(hit(basket, grip.x, grip.z).point.y, grip.y + 0.013);
  assert.ok(grip.z > 0.35 && grip.z < 0.43);
  assert.equal(hit(basket, grip.x, grip.z + 0.048), undefined, 'hanging slot passes through the grip');
  // Neither return may catch on the forward edge of the tilted control
  // housing during a straight vertical lift.
  const p = new THREE.Vector3();
  let rear = 0;
  basket.traverse(node => {
    if (!node.isMesh) return;
    const { position } = node.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
      if (p.z > -0.235) continue;
      rear++;
      assert.ok(hit(body, p.x, p.z).point.y <= p.y + 0.00001, 'rear returns clear the control head');
    }
  });
  assert.ok(rear > 0);
  basket.position.y = 0.14;
  basket.updateMatrixWorld();
  assert.ok(bounds(basket).min.y > rimY + 0.01);
  near(hit(body, x, z).point.y, oilY);
});

test('station and loose basket remain compact opaque meshes through production batching', t => {
  const { body, basket, batch } = setup(t);
  assert.ok(basket.children.length <= 2);
  body.position.set(19.5, 0.1, 8.5);
  body.rotation.y = Math.PI / 2;
  const layer = batch.replace('fryer', [body]);
  assert.ok(layer.children.length > 0 && layer.children.length <= 5);
  const mesh = batch.replace('basket', [basket]);
  assert.ok(mesh.children.length === 2);
  for (const group of [layer, mesh]) {
    let count = 0;
    for (const { material, geometry } of group.children) {
      assert.ok(!material.transparent && material.depthWrite);
      const { position, normal, color } = geometry.attributes;
      const index = geometry.index.array;
      count += index.length / 3;
      assert.ok(position.array.every(Number.isFinite));
      if (material.map) assert.ok(geometry.attributes.uv.array.every(Number.isFinite));
      else assert.ok(color.array.every(v => Number.isFinite(v) && v >= 0));
      const a = new THREE.Vector3(), b = a.clone(), c = a.clone();
      for (let i = 0; i < normal.count; i++) near(a.fromBufferAttribute(normal, i).length(), 1);
      for (let i = 0; i < index.length; i += 3) {
        a.fromBufferAttribute(position, index[i]);
        b.fromBufferAttribute(position, index[i + 1]).sub(a);
        c.fromBufferAttribute(position, index[i + 2]).sub(a);
        assert.ok(b.cross(c).lengthSq() > 1e-18, 'no collapsed triangles');
        for (let j = i; j < i + 3; j++) {
          assert.ok(b.dot(a.fromBufferAttribute(normal, index[j])) >= -1e-8, 'outward normals');
        }
      }
    }
    assert.ok(count > 0 && count <= (group === layer ? 6000 : 4500));
  }
});
