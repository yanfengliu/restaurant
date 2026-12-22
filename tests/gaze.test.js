import test from 'node:test';
import assert from 'node:assert/strict';
import { DynamicDrawUsage, Ray, Vector3 } from 'three';
import { aimEyes, gazeLids, lookAtPoint, refreshEyes } from '../src/gaze.js';
import { createCharacter, updateCharacter } from '../src/characters.js';
import { surfaceData, surfaceGeometry } from '../src/characterSurface.js';

const guest = { id: 'guest-12', name: 'Riley' };

function center(g, eye, highlight = false) {
  const { position, finish } = g.attributes, data = g.userData.sight;
  const sum = new Vector3(), point = new Vector3();
  let n = 0;
  for (let j = data[eye]; j < data[eye + 1]; j += 3) {
    if ((finish.getX(j / 3) < 0.2) === highlight) {
      sum.add(point.fromBufferAttribute(position, j / 3));
      n++;
    }
  }
  return sum.divideScalar(n);
}

test('the worker portrait inherits focus, keeps one draw and uploads only the moving caps', t => {
  const low = surfaceGeometry(surfaceData(guest, false, false));
  const data = surfaceData(guest, false, true);
  const g = surfaceGeometry(structuredClone(data, { transfer: Object.values(data).map(a => a.buffer) }));
  t.after(() => { low.dispose(); g.dispose(); });
  const { position, normal } = g.attributes;
  const rest = position.array.slice(), normals = normal.array.slice();
  const mesh = { geometry: low };
  assert.equal(g.groups.length, 0);
  assert.equal(g.userData.sight.byteLength, 48);
  assert.equal(g.morphAttributes.position.length, low.morphAttributes.position.length);
  const before = [center(g, 0), center(g, 6)], highlight = center(g, 0, true);
  const follow = aimEyes(mesh, 0, -0.75, 0.1);
  assert.equal(low.attributes.position.version, 0);
  assert.equal(follow, gazeLids(-0.75));
  assert.ok(follow > 0.18 && follow < 0.23);
  mesh.geometry = g;
  refreshEyes(mesh);
  const left = center(g, 0).sub(before[0]), right = center(g, 6).sub(before[1]);
  assert.ok(left.x > 0.001 && right.x < -0.001, 'near focus converges');
  assert.ok(left.y < -0.0038 && left.y > -0.0041 && Math.abs(right.y - left.y) < 1e-6);
  const glint = center(g, 0, true).sub(highlight);
  assert.ok(glint.y / left.y > 0.6 && glint.y / left.y < 0.8);
  aimEyes(mesh, 0, -0.75, 0.1);
  for (const a of [position, normal]) {
    assert.equal(a.version, 1, 'a held target makes no new uploads');
    assert.equal(a.usage, DynamicDrawUsage);
    assert.equal(a.updateRanges.length, 2);
    assert.ok(a.updateRanges.reduce((n, r) => n + 4 * r.count, 0) < 4096);
    const [{ start, count }, other] = a.updateRanges;
    const original = a === position ? rest : normals;
    for (const [lo, hi] of [[0, start], [start + count, other.start], [other.start + other.count, a.array.length]]) {
      assert.deepEqual(a.array.subarray(lo, hi), original.subarray(lo, hi));
    }
  }
  assert.ok(normal.array.some((n, i) => Math.abs(n - normals[i]) > 0.12));
  mesh.geometry = low;
  assert.equal(aimEyes(mesh), 0);
  mesh.geometry = g;
  refreshEyes(mesh);
  assert.deepEqual(position.array, rest);
  assert.deepEqual(normal.array, normals);
});

test('a world target follows the turned head and reaches the same pose at different frame rates', t => {
  const group = createCharacter(guest, false, true);
  t.after(() => group.userData.disposeCharacter());
  group.position.set(7.3, 0.3, -3.1);
  group.rotation.y = 1.7;
  updateCharacter(group, { seated: true, snap: true, support: () => 0.1,
    service: { action: 'menu', gaze: -0.47, progress: 1, clock: 2.2 } });
  group.updateMatrixWorld(true);
  const { mesh, head, skeleton } = group.userData;
  aimEyes(mesh);
  const g = mesh.geometry, position = g.attributes.position, rest = position.array.slice();
  const yaw = 0.186, pitch = -0.235, distance = 0.47;
  const point = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    .multiplyScalar(distance).add(new Vector3(0, g.userData.sight[4] * 0.001, 0.089))
    .applyMatrix4(skeleton.boneInverses[skeleton.bones.indexOf(head)]).applyMatrix4(head.matrixWorld);
  const original = point.clone();
  const displaced = center(g, 0);
  const expected = aimEyes(mesh, yaw, pitch, distance);
  const aimed = position.array.slice();
  assert.ok(center(g, 0).sub(displaced).x > 0.002);
  for (const hz of [30, 240]) {
    let follow;
    for (let i = 0; i <= hz; i++) follow = lookAtPoint(group, point, i / hz);
    assert.ok(Math.abs(follow - expected) < 1e-6);
    assert.deepEqual(position.array, aimed);
    assert.deepEqual(point, original);
    lookAtPoint(group, null);
    assert.deepEqual(position.array, rest);
  }
});

// Trace outgoing rays from real triangle centres through the moving lids.
function exposed(g, blink, view) {
  const { attributes: { position, finish }, index: { array }, morphAttributes } = g;
  const [motion] = morphAttributes.position;
  const lids = [], samples = [], cache = [], offset = new Vector3();
  const vertex = i => cache[i] ??= new Vector3().fromBufferAttribute(position, i)
    .addScaledVector(offset.fromBufferAttribute(motion, i), blink);
  for (let j = 0; j < array.length; j += 3) {
    const a = array[j], b = array[j + 1], c = array[j + 2];
    if (motion.getZ(a) && !motion.getY(a) && finish.getX(a) < 0.3) {
      if (finish.getX(a) < 0.25) samples.push(vertex(a).clone().add(vertex(b)).add(vertex(c)).multiplyScalar(1 / 3));
    } else if (Math.abs(position.getY(a) - 1.607) < 0.024 && position.getZ(a) > 0.07) {
      // A covered rim can extend beyond the moving rows into the cheek.
      lids.push([vertex(c), vertex(b), vertex(a)]);
    }
  }
  const ray = new Ray(), hit = new Vector3(), count = [0, 0], data = g.userData.sight;
  for (const p of samples) {
    ray.set(p, view);
    if (lids.some(([a, b, c]) => ray.intersectTriangle(a, b, c, true, hit))) continue;
    const side = +(p.x > 0), k = 6 * side;
    const height = p.y * 1000 - data[k + 4] - (p.x * 1000 - data[k + 2]) * data[k + 5];
    assert.ok(Math.abs(height) < 6.6, 'no iris on the cheek or brow');
    count[side]++;
  }
  return count;
}

test('a squint preserves the directed gaze and a full blink hides both moving irises', t => {
  const g = surfaceGeometry(surfaceData(guest, false, true));
  t.after(() => g.dispose());
  const mesh = { geometry: g }, n = new Vector3();
  for (const angles of [[0, -0.75, 0.12], [0.75, -0.75, 0.16], [-0.75, 0.75, 0.16]]) {
    const follow = aimEyes(mesh, ...angles);
    for (const { start, count } of g.attributes.normal.updateRanges) {
      for (let j = start; j < start + count; j += 3) {
        n.fromBufferAttribute(g.attributes.normal, j / 3);
        assert.ok(n.z > 0 && Math.abs(n.lengthSq() - 1) < 1e-6);
      }
    }
    for (const view of [new Vector3(0, 0, 1), new Vector3(-0.8, 0.2, 1).normalize()]) {
      const open = exposed(g, 0, view);
      const squint = exposed(g, 0.17 + 0.83 * follow, view);
      assert.ok(squint.every((count, i) => count > 16 && count < open[i]), 'both eyes still visible under a partial blink');
      assert.deepEqual(exposed(g, 1, view), [0, 0]);
    }
  }
});
