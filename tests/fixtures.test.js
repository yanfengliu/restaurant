import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fixtures } from '../src/fixtures.js';
import { staticGeometry } from '../src/staticGeometry.js';
import { workbench } from './fixtures/bench.js';

function build(t) {
  const models = fixtures(workbench(t));
  const batch = staticGeometry(new THREE.Scene());
  t.after(() => batch.dispose());
  const make = kind => models[kind](new THREE.Group());
  return { make, batch };
}

test('the standing fixtures meet the floor, face +Z and stay inside their tile', t => {
  const { make, batch } = build(t);
  const lamp = batch.replace('lamp', [make('lamp')]);
  const bowl = batch.replace('toilet', [make('toilet')]);
  for (const model of [lamp, bowl]) {
    const bounds = new THREE.Box3().setFromObject(model, true);
    const size = bounds.getSize(new THREE.Vector3());
    assert.ok(Math.abs(bounds.min.y) < 1e-6);
    assert.ok(Math.abs(bounds.max.x + bounds.min.x) < 0.01);
    assert.ok(Math.abs(bounds.max.z + bounds.min.z) < 0.01);
    if (model === lamp) {
      assert.ok(size.y > 1.58 && size.y < 1.69);
      assert.ok(size.x > 0.5 && size.x <= 0.65 && size.z <= 0.65);
    } else {
      assert.ok(size.y > 0.76 && size.y < 0.845);
      assert.ok(size.x > 0.355 && size.x < 0.43 && size.z > 0.64 && size.z < 0.75);
    }
  }
  const down = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const height = (x, z) => {
    down.ray.origin.set(x, 1, z);
    return down.intersectObject(bowl)[0].point.y;
  };
  assert.ok(height(0, -0.25) > 0.76, 'cistern behind the seat');
  for (const x of [-0.157, 0.157]) assert.ok(Math.abs(height(x, 0.127) - 0.43) < 0.012);
  assert.ok(Math.abs(height(0, 0.312) - 0.43) < 0.012, 'seat wraps around the front');
  assert.ok(height(0, 0.22) > height(0, 0.103) + 0.01, 'curved wall above the waterline');
  assert.ok(height(0, 0.103) < 0.3 && height(0, 0.103) > 0.2, 'recessed water');
  for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI / 8;
    down.ray.origin.set(0, 0.344, 0.112);
    down.ray.direction.set(Math.sin(angle), 0, Math.cos(angle));
    const wall = down.intersectObject(bowl)[0];
    assert.ok(wall.distance > 0.118 && wall.distance < 0.19, 'continuous inside surface');
    if (i === 8) assert.ok(wall.distance > 0.17, 'cistern support stays behind the inner rim');
  }
});

test('lantern has a thin, folded, illuminated envelope on both sides', t => {
  const { make, batch } = build(t);
  const lamp = batch.replace('lamp', [make('lamp')]);
  const luminous = lamp.children.filter(mesh => mesh.material.emissive.getHex());
  assert.equal(luminous.length, 1, 'bulb and paper share one lit finish');
  const shell = luminous[0];
  assert.ok(shell.material.emissiveIntensity > 0);
  const ray = new THREE.Raycaster(), dir = new THREE.Vector3();
  const radii = [];
  for (let i = 0; i < 96; i++) {
    const angle = (i + 0.07) * Math.PI / 48;
    dir.set(Math.sin(angle), 0, Math.cos(angle));
    ray.ray.origin.copy(dir).multiplyScalar(0.142).setY(1.404);
    ray.ray.direction.copy(dir);
    const inner = 0.142 + ray.intersectObject(shell)[0].distance;
    ray.ray.origin.copy(dir).multiplyScalar(0.36).setY(1.404);
    ray.ray.direction.negate();
    const outer = 0.36 - ray.intersectObject(shell)[0].distance;
    assert.ok(outer > 0.191 && outer < 0.27);
    assert.ok(outer > inner + 0.001 && outer < inner + 0.013, 'paper thickness');
    radii.push(outer);
  }
  const ridges = radii.filter((r, i) => i > 0 && r > radii[i - 1] && r > radii[i + 1]);
  assert.ok(ridges.length > 22 && Math.max(...radii) - Math.min(...radii) > 0.006);
});

test('mixed fixtures share opaque finishes and keep finite geometry after placement', t => {
  const { make, batch } = build(t);
  const roots = ['lamp', 'toilet', 'toilet', 'lamp'].map((kind, i) => {
    const item = make(kind);
    item.rotation.y = i * Math.PI / 2;
    item.position.set(8.5 + i, 0.1, 7.5);
    let triangles = 0;
    item.traverse(node => {
      if (node.isMesh) triangles += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3;
    });
    assert.ok(triangles > 0 && triangles <= 6000);
    return item;
  });
  const layer = batch.replace('fittings', roots);
  assert.ok(layer.children.length > 0 && layer.children.length <= 4);
  const a = new THREE.Vector3(), b = a.clone(), c = a.clone();
  for (const { geometry, material } of layer.children) {
    assert.ok(!material.transparent && material.depthWrite);
    const { position, normal, color } = geometry.attributes;
    assert.ok(position.array.every(Number.isFinite));
    assert.ok(color.array.every(v => v >= 0 && Number.isFinite(v)));
    for (let i = 0; i < normal.count; i++) {
      assert.ok(Math.abs(a.fromBufferAttribute(normal, i).length() - 1) < 1e-5);
    }
    const index = geometry.index;
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(position, index.getX(i));
      b.fromBufferAttribute(position, index.getX(i + 1)).sub(a);
      c.fromBufferAttribute(position, index.getX(i + 2)).sub(a);
      assert.ok(b.cross(c).lengthSq() > 1e-18, 'nondegenerate triangle after Float32 packing');
      for (let j = i; j < i + 3; j++) {
        const vertex = index.getX(j);
        assert.ok(b.dot(a.fromBufferAttribute(normal, vertex)) >= -1e-8, 'turning has no inverted normals');
      }
    }
  }
});
