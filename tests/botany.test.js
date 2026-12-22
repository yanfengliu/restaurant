import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { botany } from '../src/botany.js';
import { workbench } from './fixtures/bench.js';
import { staticGeometry } from '../src/staticGeometry.js';
import { brush } from '../src/finishes.js';

function fixture(t) {
  const tools = workbench(t);
  function painted(name, size, draw, options) {
    const meshMaterial = tools.painted(name, size, draw, options);
    const map = new THREE.Texture();
    t.after(() => map.dispose());
    const command = (...values) => assert.ok(values.every(Number.isFinite));
    draw({ fillRect: command, beginPath: command, moveTo: command, quadraticCurveTo: command,
      lineTo: command, stroke: command, fill: command, translate: command, rotate: command,
      save: command, restore: command }, brush(775));
    meshMaterial.map = map;
    return meshMaterial;
  }
  return botany({ ...tools, painted });
}

test('planting fits a single tile, window ledge or street verge, including curved leaves and trailing vines', t => {
  const models = fixture(t);
  const p = new THREE.Vector3();
  for (const kind of ['tree', 'plant', 'flowerbox']) {
    for (const seed of [0, 1, 2, 5, 11, 23, 72, 73, 74, 75, 79, 500, 919, -14]) {
      const root = models[kind](new THREE.Group(), seed);
      root.updateMatrixWorld();
      let low = Infinity, high = -Infinity, triangles = 0;
      for (const mesh of root.children) {
        const { position } = mesh.geometry.attributes;
        triangles += mesh.geometry.index.count / 3;
        for (let i = 0; i < position.count; i++) {
          const { x, y, z } = p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
          low = Math.min(low, y);
          high = Math.max(high, y);
          if (kind === 'tree') assert.ok(Math.hypot(x, z) < 2.4);
          if (kind === 'plant') assert.ok(Math.hypot(x, z) <= (y <= 0.46 ? 0.31 : 0.52));
          if (kind === 'flowerbox') assert.ok(Math.abs(x) <= 0.45 && Math.abs(z) <= 0.24);
        }
      }
      assert.ok(Math.abs(low) < 1e-6, 'model rests on the attachment plane');
      if (kind === 'tree') assert.ok(high >= 3.5 && high <= 5.6);
      if (kind === 'plant') assert.ok(high >= 1.3 && high <= 1.91);
      if (kind === 'flowerbox') assert.ok(high <= 0.78);
      assert.ok(triangles > 0 && triangles < (kind === 'tree' ? 15000 : 8000));
    }
  }
});

test('deterministic meshes keep finite triangles, normals, tint and cutout UVs after static batching', t => {
  const models = fixture(t);
  const scene = new THREE.Scene(), batches = staticGeometry(scene);
  t.after(() => batches.dispose());
  const a = new THREE.Vector3(), b = a.clone(), c = a.clone();
  for (const [kind, make] of Object.entries(models)) {
    const roots = [72, 73, 74].map(seed => make(new THREE.Group(), seed));
    const clone = make(new THREE.Group(), 72);
    assert.deepEqual(roots[0].children.map(m => m.geometry.attributes.position.array),
      clone.children.map(m => m.geometry.attributes.position.array));
    assert.notDeepEqual(roots[0].children.at(-1).geometry.attributes.position.array,
      roots[1].children.at(-1).geometry.attributes.position.array);
    const layer = batches.replace(kind, roots);
    assert.ok(layer.children.length <= 2);
    const maps = layer.children.filter(m => m.material.map).map(m => m.material.name).sort();
    assert.deepEqual(maps, kind === 'tree' ? ['citrus-bark', 'orchard'] : ['broad-leaf']);
    for (const { geometry, material } of layer.children) {
      const { position, normal, color, uv } = geometry.attributes;
      assert.equal(color.count, position.count);
      assert.ok(color.array.every(n => Number.isFinite(n) && n >= 0));
      if (material.map) {
        assert.equal(uv.count, position.count);
        assert.ok(uv.array.every(Number.isFinite));
        if (material.name === 'orchard') {
          assert.equal(material.side, THREE.DoubleSide);
          assert.ok(material.alphaTest > 0 && !material.transparent, 'leaves cast cutout shadows');
          assert.ok(uv.array.every(n => n >= 0 && n <= 1));
        }
      }
      for (let i = 0; i < position.count; i++) assert.ok(Math.abs(a.fromBufferAttribute(normal, i).length() - 1) < 1e-5);
      const index = geometry.index;
      for (let i = 0; i < index.count; i += 3) {
        a.fromBufferAttribute(position, index.getX(i));
        b.fromBufferAttribute(position, index.getX(i + 1)).sub(a);
        c.fromBufferAttribute(position, index.getX(i + 2)).sub(a);
        assert.ok(b.cross(c).lengthSq() > 1e-18, 'nondegenerate Float32 geometry');
      }
    }
  }
});

test('an entire mixed garden shares finishes across variants', t => {
  const models = fixture(t);
  const batches = staticGeometry(new THREE.Scene());
  t.after(() => batches.dispose());
  const roots = [];
  for (const make of Object.values(models)) {
    for (let seed = 0; seed < 6; seed++) {
      const root = make(new THREE.Group(), seed);
      root.rotation.y = seed * 0.7;
      root.position.set(12 + seed, 0.065, -2);
      roots.push(root);
    }
  }
  const layer = batches.replace('mixed', roots);
  assert.ok(layer.children.length <= 4, 'one matte and three mapped finishes for all plants and trees');
  for (const mesh of layer.children) {
    const { boundingSphere } = mesh.geometry;
    assert.ok(boundingSphere.radius > 0 && boundingSphere.radius < 7);
    assert.ok(boundingSphere.center.x > 11 && boundingSphere.center.x < 18);
    assert.equal(mesh.material.transparent, false, 'opaque and cutout draws only');
  }
});
