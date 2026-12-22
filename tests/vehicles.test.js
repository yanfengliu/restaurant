import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { bayOffset, vehicles } from '../src/vehicles.js';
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

function deliveryLayers(t) {
  const builds = vehicles(workbench(t));
  const cargo = builds.van();
  const layers = staticGeometry(new THREE.Scene());
  t.after(() => layers.dispose());
  return {
    builds, cargo,
    shell: layers.replace('body', [cargo.body]),
    door: layers.replace('door', [cargo.hatch]),
    drawer: layers.replace('tray', [cargo.tray]),
  };
}

const v = (x, y, z) => new THREE.Vector3(x, y, z);

// A continuous conservative sweep of each part against the batched triangles.
// The travel is axis-aligned and the hatch lifts clear before moving aft.
function components(group) {
  const boxes = [];
  group.updateMatrixWorld(true);
  group.traverse(node => {
    if (node.isMesh) boxes.push(new THREE.Box3().setFromObject(node, true));
  });
  assert.ok(boxes.length);
  return boxes;
}

function clearSweep(parts, offset, travel, obstacle) {
  // Allow touching faces at the rollers and the parcel's resting plane.
  const volumes = parts.map(part => {
    const start = part.clone().translate(offset);
    return start.clone().union(start.translate(travel)).expandByScalar(-0.00001);
  });
  const triangle = new THREE.Triangle(), bounds = new THREE.Box3();
  const a = triangle.a, b = triangle.b, c = triangle.c;
  obstacle.updateMatrixWorld(true);
  for (const mesh of obstacle.children) {
    const { index, attributes: { position } } = mesh.geometry;
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(position, index.getX(i)).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(position, index.getX(i + 1)).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(position, index.getX(i + 2)).applyMatrix4(mesh.matrixWorld);
      bounds.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c);
      for (const volume of volumes) {
        if (volume.intersectsBox(bounds)) {
          assert.ok(!volume.intersectsTriangle(triangle), 'mechanism intersects ' + obstacle.name);
        }
      }
    }
  }
}

test('the insulated plug unseats before the door rolls past the body, tray and parcel', t => {
  const { cargo, shell, door, drawer } = deliveryLayers(t);
  const closed = bayOffset(0, 0), open = bayOffset(1, 0), extended = bayOffset(1, 1);
  assert.deepEqual(closed, { slide: 0, lift: 0, reach: 0 });
  assert.deepEqual(bayOffset(-1, -1), closed);
  assert.deepEqual(bayOffset(2, 2), extended);
  assert.ok(open.slide <= -0.85 && open.lift > 0 && open.reach === 0);
  assert.ok(Math.abs(extended.reach - 0.485) < 1e-9);
  let previous = closed;
  for (let i = 1; i <= 100; i++) {
    const p = bayOffset(i / 100, 0);
    assert.ok(p.lift >= previous.lift && p.slide <= previous.slide && p.reach === 0);
    if (p.slide < 0) assert.equal(p.lift, open.lift);
    const q = bayOffset(1, i / 100);
    assert.deepEqual([q.slide, q.lift], [open.slide, open.lift]);
    assert.ok(Math.abs(q.reach - i * 0.00485) < 1e-9);
    previous = p;
  }
  const hatch = components(cargo.hatch), tray = components(cargo.tray);
  const parcel = new THREE.Box3().setFromCenterAndSize(v(-0.65, 1.1705, 0.66), v(0.36, 0.245, 0.26));
  const up = v(0, 0, open.lift), aft = v(open.slide, 0, 0), out = v(0, 0, extended.reach);
  for (const obstacle of [shell, drawer]) {
    clearSweep(hatch, v(), up, obstacle);
    clearSweep(hatch, up, aft, obstacle);
  }
  const skin = new THREE.Box3().setFromObject(door, true);
  assert.ok(skin.min.z > parcel.max.z, 'sealed door clears the stowed package before moving outward');
  clearSweep([parcel], v(), v(), drawer);
  door.position.addVectors(up, aft);
  for (const obstacle of [shell, door]) clearSweep([...tray, parcel], v(), out, obstacle);
});

test('the +Z hatch uncovers a recessed cold shelf and a level handoff at the curb', t => {
  const { shell, door, drawer } = deliveryLayers(t);
  const ray = new THREE.Raycaster();
  const hit = (objects, x, y, side) => {
    ray.set(v(x, y, side * 2), v(0, 0, -side));
    return ray.intersectObjects(objects)[0]?.point.z * side;
  };
  const center = -0.65;
  assert.ok(hit([door], center, 1.35, 1) > 0.89);
  const { slide, lift } = bayOffset(1, 0);
  door.position.set(slide, 0, lift);
  door.updateMatrixWorld(true);
  assert.ok(hit([door], center + slide, 1.35, 1) > 0.89);
  for (const dx of [-0.35, -0.12, 0, 0.12, 0.35]) {
    for (const y of [1.22, 1.4, 1.63, 1.82]) {
      const z = hit([shell, door], center + dx, y, 1);
      assert.ok(z > 0.05 && z < 0.4, 'ray reaches the recessed liner or grille');
      assert.ok(hit([shell], center + dx, y, -1) > 0.88, 'opposite side still closed');
    }
  }
  ray.set(v(center, 1.88, 0.45), v(0, -1, 0));
  const shelf = ray.intersectObject(shell)[0]?.point.y;
  assert.ok(shelf > 1.4 && shelf < 1.72);
  for (const portion of [0, 0.25, 0.5, 0.75, 1]) {
    drawer.position.z = bayOffset(1, portion).reach;
    drawer.updateMatrixWorld(true);
    for (const x of [-0.18, 0, 0.18]) for (const z of [-0.13, 0, 0.13]) {
      ray.set(v(center + x, 1.35, 0.66 + portion * 0.485 + z), v(0, -1, 0));
      const contact = ray.intersectObject(drawer)[0]?.point;
      assert.ok(contact && Math.abs(contact.y - 1.048) < 1e-6, 'parcel base supported across full travel');
      assert.ok(Math.abs(contact.y - 0.082 - 0.966) < 1e-6);
    }
  }
});

test('hatch and tray batch separately at the van origin and remain within their additional budget', t => {
  const { builds, cargo, door, drawer } = deliveryLayers(t);
  const compact = builds.compact();
  assert.ok(!compact.hatch && !compact.tray);
  assert.notEqual(cargo.hatch, cargo.tray);
  let count = 0;
  for (const group of [cargo.hatch, cargo.tray]) {
    assert.ok(group.isGroup && !group.parent);
    assert.deepEqual(group.matrixWorld.elements, new THREE.Matrix4().elements);
  }
  const a = v(), b = v(), c = v();
  for (const batch of [door, drawer]) {
    assert.ok(batch.children.length > 0 && batch.children.length <= 2);
    for (const mesh of batch.children) {
      const { index, attributes: { position, normal, color } } = mesh.geometry;
      assert.ok(mesh.material.depthWrite && !mesh.material.transparent);
      assert.ok(position.array.every(Number.isFinite));
      assert.ok(color.array.every(x => Number.isFinite(x) && x >= 0));
      count += index.count / 3;
      for (let i = 0; i < position.count; i++) assert.ok(Math.abs(a.fromBufferAttribute(normal, i).length() - 1) < 1e-5);
      for (let i = 0; i < index.count; i += 3) {
        a.fromBufferAttribute(position, index.getX(i));
        b.fromBufferAttribute(position, index.getX(i + 1)).sub(a);
        c.fromBufferAttribute(position, index.getX(i + 2)).sub(a);
        assert.ok(b.cross(c).lengthSq() > 1e-18);
      }
    }
  }
  assert.ok(count > 0 && count <= 5000);
});
