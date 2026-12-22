import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Ray, Triangle } from 'three';
import { gripArc, surfaceData, template } from '../src/characterSurface.js';
import { digits } from './fixtures/hand.js';

test('each thumb and finger keeps its winding, section and length throughout the grip', () => {
  for (const detail of [false, true]) {
    const mesh = surfaceData({ name: 'Sam' }, true, detail);
    for (const side of ['L', 'R']) {
      const { chains, faces } = digits(mesh, side);
      const delta = side === 'L' ? mesh.left : mesh.right;
      const arc = side === 'L' ? mesh.leftArc : mesh.rightArc;
      const start = [], p = [], center = [], lengths = [], radius = [];
      const a = new Vector3(), b = new Vector3(), outward = new Vector3();
      for (const grip of [0, 0.071, 0.19, 0.31, 0.45, 0.5, 0.533, 0.62, 0.75, 0.761, 0.81, 0.905, 0.96, 0.979, 1]) {
        const bend = gripArc(grip);
        for (const [digit, rows] of chains.entries()) {
          let length = 0, last;
          for (const row of rows) {
            const mean = new Vector3();
            for (const i of row) {
              start[i] ??= new Vector3().fromArray(mesh.position, 3 * i);
              p[i] = start[i].clone().addScaledVector(a.fromArray(delta, 3 * i), grip)
                .addScaledVector(a.fromArray(arc, 3 * i), bend);
              mean.add(p[i]);
              center[i] = mean;
            }
            mean.divideScalar(row.size);
            if (row.size > 1) for (const i of row) {
              const r = p[i].distanceTo(mean);
              radius[i] ??= r;
              assert.ok(r > 0.89 * radius[i] && r < 1.09 * radius[i], 'pad thickness through the bend');
            }
            if (last) length += last.distanceTo(mean);
            last = mean;
          }
          lengths[digit] ??= length;
          assert.ok(Math.abs(length / lengths[digit] - 1) < 0.06, 'finger length through the bend');
          if (grip === 1) assert.ok(Math.abs(length - lengths[digit]) < 0.002, 'closed length within 2 mm');
        }
        for (const [i, j, k] of faces) {
          a.subVectors(p[j], p[i]).cross(b.subVectors(p[k], p[i]));
          outward.copy(p[i]).add(p[j]).add(p[k]).sub(center[i]).sub(center[j]).sub(center[k]);
          assert.ok(a.dot(outward) > 0 && a.lengthSq() > 1e-12, 'finite outward triangle');
          assert.ok(p[i].distanceToSquared(p[j]) < 4 * start[i].distanceToSquared(start[j]), 'bounded edge stretch');
        }
      }
    }
  }
});

test('the continuous Blender palm lies inside the hand without a second thumb', () => {
  const probe = new Vector3(), p = new Vector3(), ray = new Ray();
  for (const staff of [false, true]) {
    const mesh = surfaceData({ name: 'Sam' }, staff, true);
    for (const sign of [-1, 1]) {
      const inside = (x, y) => x * sign > 0.26 && y < 0.817;
      // Isolate the sleeve's palm surface. Generated fingers are separate.
      const { chains } = digits(mesh, sign < 0 ? 'L' : 'R');
      const fingers = new Set(chains.flat(1).flatMap(row => [...row]));
      const palm = [];
      for (let i = 0; i < mesh.index.length; i += 3) {
        const face = mesh.index.subarray(i, i + 3);
        if (face.every(v => v >= template.positions.length / 3 && !fingers.has(v) &&
            mesh.position[v * 3] * sign > 0.26 && mesh.position[v * 3 + 1] < 0.85)) {
          palm.push(new Triangle(...Array.from(face, v => new Vector3().fromArray(mesh.position, 3 * v))));
        }
      }
      ray.direction.set(sign, 0, 0);
      let tested = 0;
      for (let i = 0; i < template.positions.length; i += 3) {
        p.fromArray(template.positions, i);
        if (!inside(p.x, p.y)) continue;
        ray.origin.copy(p);
        let exits = 0;
        for (const t of palm) {
          if (ray.intersectTriangle(t.a, t.b, t.c, false, probe)) exits++;
          assert.ok(t.closestPointToPoint(p, probe).distanceTo(p) > 0.0005);
        }
        assert.equal(exits, 1);
        tested++;
      }
      assert.ok(tested > 40);
    }
  }
});
