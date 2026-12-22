import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { workshop } from '../../src/workshop.js';

// CPU-only construction with production dimensions and placeholder finishes.
export function workbench(t) {
  const owned = [];
  t.after(() => owned.forEach(item => item.dispose()));
  function material(color, options) {
    const m = new THREE.MeshStandardMaterial({ color, ...options });
    owned.push(m);
    return m;
  }
  function addMesh(group, geometry, mat, x = 0, y = 0, z = 0) {
    assert.ok(mat, 'all production finishes resolved');
    owned.push(geometry);
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  }
  const palette = new Proxy({}, { get: (p, id) => p[id] ??= material('#ddd') });
  const helpers = {
    material, addMesh, palette, craft: workshop(addMesh),
    painted: (name, size, draw, options) => Object.assign(material('#ddd', options), { name }),
    box: (g, w, h, d, ...rest) => addMesh(g, new THREE.BoxGeometry(w, h, d), ...rest),
    softBox: (g, w, h, d, r, ...rest) => addMesh(g, new RoundedBoxGeometry(w, h, d, 1, r), ...rest),
    cyl: (g, r, h, mat, x, y, z, segments = 12, top = r) =>
      addMesh(g, new THREE.CylinderGeometry(top, r, h, segments), mat, x, y, z),
  };
  return helpers;
}
