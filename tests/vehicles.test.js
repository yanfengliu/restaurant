import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { vehicles } from '../src/vehicles.js';
import { staticGeometry } from '../src/staticGeometry.js';
import { workbench } from './fixtures/bench.js';

const dimensions = { compact: [3.75, 1.65, 1.49], van: [4.3, 1.79, 2.3] };

test('avenue vehicles fit their lanes with four independent road-contact wheels', t => {
  const models = vehicles(workbench(t));
  for (const [kind, [length, width, height]] of Object.entries(dimensions)) {
    const { body, wheels, radius } = models[kind]();
    assert.ok(body.isGroup && !body.parent);
    assert.equal(new Set(wheels).size, 4);
    assert.ok(radius > 0.26 && radius < 0.35);
    const bounds = new THREE.Box3().setFromObject(body, true);
    const size = bounds.getSize(new THREE.Vector3());
    assert.ok(Math.abs(size.x - length) < 0.045 && Math.abs(bounds.max.y - height) < 0.035);
    assert.ok(bounds.min.y > 0.11 && size.z <= width + 0.23, 'include clearance for mirrors');
    const hubs = new Set();
    for (const wheel of wheels) {
      assert.ok(wheel.isGroup && !wheel.parent);
      const box = new THREE.Box3().setFromObject(wheel, true);
      const { x, y, z } = wheel.position;
      assert.equal(y, radius);
      assert.ok(Math.abs(box.min.y) < 1e-6);
      assert.ok(Math.abs(box.max.x - x - radius) < 1e-6);
      assert.ok(Math.abs(box.min.x - x + radius) < 1e-6);
      assert.ok(Math.abs(x) > length / 4 && Math.abs(x) < length / 2 - radius);
      assert.ok(Math.abs(z) > width * 0.39 && Math.abs(z) < width * 0.45);
      assert.ok(Math.abs(box.max.z + box.min.z - 2 * z) < 1e-6, 'hub centered on its spin axis');
      assert.equal(wheel.quaternion.angleTo(new THREE.Quaternion()), 0);
      hubs.add([Math.sign(x), Math.sign(z)].join('/'));
    }
    assert.equal(hubs.size, 4);
  }
});

test('wheel wells clear the entire swept tyre and hub on each side', t => {
  const models = vehicles(workbench(t));
  const layers = staticGeometry(new THREE.Scene());
  t.after(() => layers.dispose());
  const ray = new THREE.Raycaster();
  for (const kind of Object.keys(dimensions)) {
    const { body, wheels, radius } = models[kind]();
    const shell = layers.replace(kind, [body]);
    for (const wheel of wheels) {
      const { x, z } = wheel.position, sign = Math.sign(z);
      const hub = new THREE.Box3().setFromObject(wheel, true);
      ray.ray.direction.set(0, 0, -sign);
      ray.far = 1.3 - Math.min(Math.abs(hub.min.z), Math.abs(hub.max.z));
      for (let i = 0; i < 32; i++) {
        const a = i * Math.PI / 16;
        for (const r of [0.5 * radius, radius + 0.009]) {
          ray.ray.origin.set(x + r * Math.cos(a), radius + r * Math.sin(a), sign * 1.3);
          assert.equal(ray.intersectObject(shell).length, 0, kind + ' panel intersects wheel');
        }
      }
    }
  }
});

test('the opaque window reveals stay behind the glazing in both body styles', t => {
  const models = vehicles(workbench(t));
  const layers = staticGeometry(new THREE.Scene());
  t.after(() => layers.dispose());
  const ray = new THREE.Raycaster();
  for (const kind of Object.keys(dimensions)) {
    const shell = layers.replace(kind, [models[kind]().body]);
    const windows = kind === 'compact' ? [-0.856, 0.202] : [1.084];
    const center = kind === 'compact' ? 1.108 : 1.375;
    for (const side of [-1, 1]) for (const dy of [-0.04, 0, 0.036]) {
      for (const x of windows) {
        ray.ray.origin.set(x, center + dy, side * 2);
        ray.ray.direction.set(0, 0, -side);
        assert.ok(ray.intersectObject(shell)[0].object.material.roughness < 0.2, 'side pane');
      }
      ray.ray.origin.set(3, center + dy, side * 0.045);
      ray.ray.direction.set(-1, 0, 0);
      assert.ok(ray.intersectObject(shell)[0].object.material.roughness < 0.2, 'windscreen');
    }
  }
});

test('instanced vehicle finishes stay opaque, finite and within the per-car geometry budget', t => {
  const models = vehicles(workbench(t));
  const scene = new THREE.Scene(), batches = staticGeometry(scene);
  t.after(() => batches.dispose());
  const a = new THREE.Vector3(), b = a.clone(), c = a.clone();
  for (const [kind, [, width]] of Object.entries(dimensions)) {
    const { body, wheels } = models[kind]();
    const sync = batches.repeat(kind, new Map([['body', [body]], ['wheels', wheels]]));
    const draws = scene.getObjectByName(kind).children;
    assert.ok(draws.length > 0 && draws.length <= 6);
    let triangles = 0, widest = 0;
    for (const draw of draws) {
      const { index, attributes: { position, normal, color } } = draw.geometry;
      assert.equal(draw.material.transparent, false);
      assert.equal(draw.material.depthWrite, true);
      assert.ok(color.array.every(v => Number.isFinite(v) && v >= 0));
      assert.ok(position.array.every(Number.isFinite));
      triangles += index.count * draw.count / 3;
      for (let i = 0; i < position.count; i++) {
        assert.ok(Math.abs(a.fromBufferAttribute(normal, i).length() - 1) < 1e-5);
        if (position.getY(i) < 0.64 && Math.abs(position.getX(i)) > 0.88) {
          widest = Math.max(widest, Math.abs(position.getZ(i)));
        }
      }
      for (let i = 0; i < index.count; i += 3) {
        a.fromBufferAttribute(position, index.getX(i));
        b.fromBufferAttribute(position, index.getX(i + 1)).sub(a);
        c.fromBufferAttribute(position, index.getX(i + 2)).sub(a);
        assert.ok(b.cross(c).lengthSq() > 1e-18, 'nondegenerate panel');
      }
    }
    assert.ok(triangles > 0 && triangles <= 20000);
    assert.ok(Math.abs(widest * 2 - width) < 0.043, 'fender width without mirrors');
    const rims = draws.filter(draw => draw.count === 4);
    assert.ok(rims.length > 0);
    const transform = new THREE.Matrix4();
    for (const wheel of wheels) wheel.rotation.z = -0.68;
    sync();
    for (const rim of rims) for (let i = 0; i < wheels.length; i++) {
      rim.getMatrixAt(i, transform);
      assert.ok(transform.elements.every((v, j) => Math.abs(v - wheels[i].matrixWorld.elements[j]) < 1e-6));
    }
  }
});
