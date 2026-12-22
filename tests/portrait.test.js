import test from 'node:test';
import assert from 'node:assert/strict';
import { Ray, Raycaster, Vector3 } from 'three';
import { characterBounds, characterMetrics, createCharacter, updateCharacter } from '../src/characters.js';
import { createGame } from '../src/engine.js';

function actor(t, data, detail = true) {
  const group = createCharacter(data, !!data.skills, detail);
  t.after(() => group.userData.disposeCharacter());
  return group;
}

test('portrait detail keeps one skin, the same grip and footing, and sound triangles during speech and blinks', t => {
  const { staff } = createGame();
  const guests = [9, 24, 10, 3, 25, 6, 8, 1].map(n => ({ id: 'guest-' + n, name: 'Riley' }));
  for (const data of [...staff, ...guests]) {
    const close = actor(t, data), standard = actor(t, data, false);
    const { mesh } = close.userData;
    const { attributes: { position, skinIndex }, index, morphAttributes } = mesh.geometry;
    const [blink, jaw] = morphAttributes.position;
    assert.equal(close.userData.appearance, standard.userData.appearance);
    assert.ok(mesh.isSkinnedMesh && mesh.material.isMeshStandardMaterial);
    assert.equal(mesh.geometry.groups.length, 0);
    assert.ok(index.count > standard.userData.mesh.geometry.index.count && index.count / 3 <= 34000);

    const a = new Vector3(), b = new Vector3(), c = new Vector3(), delta = new Vector3();
    let upper = false, lower = false;
    for (let i = characterMetrics.baseCompiledVertices; i < position.count; i++) {
      if (!delta.fromBufferAttribute(jaw, i).lengthSq()) continue;
      assert.equal(mesh.skeleton.bones[skinIndex.getX(i)].name, 'head');
      assert.equal(a.fromBufferAttribute(blink, i).lengthSq(), 0);
      if (Math.abs(position.getX(i)) < 0.008 && position.getY(i) > 1.529 && position.getZ(i) > 0.105) {
        upper ||= delta.y > 0.0004;
        lower ||= delta.y < -0.013;
      }
    }
    assert.ok(upper && lower, 'the lips part in opposite directions');
    const moved = (v, i, amount) => v.fromBufferAttribute(position, i)
      .addScaledVector(delta.fromBufferAttribute(blink, i), amount)
      .addScaledVector(delta.fromBufferAttribute(jaw, i), amount);
    for (let j = 3 * characterMetrics.baseTriangles; j < index.count; j += 3) {
      const x = index.getX(j), y = index.getX(j + 1), z = index.getX(j + 2);
      for (let p = 0; p <= 1; p += 0.5) {
        moved(a, x, p);
        moved(b, y, p).sub(a);
        moved(c, z, p).sub(a);
        assert.ok(b.cross(c).lengthSq() > 1e-18, 'no collapsed or invalid triangles');
      }
    }
    for (const group of [close, standard]) {
      updateCharacter(group, { snap: true, seated: !data.skills, support: () => 0.1,
        service: { action: data.skills ? 'write' : 'menu', gaze: -1, progress: 0.36, clock: 9.1 } });
      group.updateMatrixWorld(true);
    }
    assert.ok(Math.abs(characterBounds(close).min.y - 0.1) < 1e-4);
    const limbs = new Set(['handL', 'handR', 'footL', 'footR']);
    const points = m => {
      const indices = m.geometry.attributes.skinIndex, result = [];
      for (let i = 0; i < indices.count; i++) {
        if (limbs.has(m.skeleton.bones[indices.getX(i)].name)) {
          result.push(m.getVertexPosition(i, new Vector3()).applyMatrix4(m.matrixWorld));
        }
      }
      return result;
    };
    const detail = points(mesh), base = points(standard.userData.mesh);
    assert.ok(detail.length && detail.length === base.length);
    for (const [i, point] of detail.entries()) assert.ok(point.distanceTo(base[i]) < 1e-7);
  }
});

// Trace rays from the glossy eye surface towards the viewer. The lid must
// physically cover each sample, including at oblique service camera angles.
function exposed(mesh, blink, direction) {
  mesh.morphTargetInfluences[0] = blink;
  const { index, attributes: { position, finish }, morphAttributes } = mesh.geometry;
  const [motion] = morphAttributes.position;
  const lids = [], samples = [], cache = [];
  const vertex = i => cache[i] ??= mesh.getVertexPosition(i, new Vector3());
  for (let j = 0; j < index.count; j += 3) {
    const a = index.getX(j), b = index.getX(j + 1), c = index.getX(j + 2);
    if (motion.getY(a) || motion.getY(b) || motion.getY(c)) {
      lids.push([vertex(c), vertex(b), vertex(a)]);
    } else if (motion.getZ(a) && finish.getX(a) < 0.3) {
      const p = vertex(a).clone().add(vertex(b)).add(vertex(c)).multiplyScalar(1 / 3);
      const iris = finish.getX(a) < 0.25;
      samples.push([p, Number(position.getX(a) > 0) + (iris ? 2 : 0)]);
    }
  }
  const ray = new Ray(), hit = new Vector3(), count = [0, 0, 0, 0];
  for (const [p, region] of samples) {
    ray.set(p, direction);
    if (!lids.some(([a, b, c]) => ray.intersectTriangle(a, b, c, true, hit))) count[region]++;
  }
  return count;
}

test('both eyes progressively close over the cornea in frontal and three-quarter views', t => {
  for (const data of [...createGame().staff, { id: 'guest-99', name: 'Alex' }]) {
    const { mesh } = actor(t, data).userData;
    for (const view of [new Vector3(0, 0, 1), new Vector3(0.8, 0.2, 1).normalize()]) {
      const open = exposed(mesh, 0, view), half = exposed(mesh, 0.5, view);
      assert.ok(open.every((n, i) => n > half[i] && half[i] > 0), 'each lid covers both white and iris');
      assert.deepEqual(exposed(mesh, 1, view), [0, 0, 0, 0]);
    }
  }
});

test('the near side of the diner’s turned neck stays under the collar during the order', t => {
  const diner = actor(t, { id: 'guest-99', name: 'Alex' });
  updateCharacter(diner, { snap: true, seated: true, tableDistance: 0.872, support: () => 0.1,
    service: { clock: 9.1, progress: 1.6, gaze: -1.018, action: 'menu',
      conversation: { words: 0, nod: 0.32, attention: 1, server: false } } });
  diner.updateMatrixWorld(true);
  const { mesh, bones, skeleton } = diner.userData;
  const { position, skinIndex } = mesh.geometry.attributes;
  const neck = skeleton.bones.indexOf(bones.neck);
  // The order camera expressed in the neck's bind frame.
  const eye = new Vector3(2.3, 2.74, 1.08).applyMatrix4(skeleton.boneInverses[neck]).applyMatrix4(bones.neck.matrixWorld);
  const ray = new Raycaster(), target = new Vector3();
  let checked = 0;
  for (let i = 0; i < position.count; i++) {
    if (skinIndex.getX(i) !== neck || position.getY(i) < 1.423 || position.getY(i) > 1.437 ||
        position.getX(i) < 0.066 || Math.abs(position.getZ(i)) > 0.028) continue;
    mesh.getVertexPosition(i, target).applyMatrix4(mesh.matrixWorld);
    ray.set(eye, target.clone().sub(eye).normalize());
    const [hit] = ray.intersectObject(mesh, false);
    assert.equal(skeleton.bones[skinIndex.getX(hit.face.a)].name, 'chest');
    assert.ok(hit.distance < target.distanceTo(eye) - 0.001, 'collar clears the skin by at least a millimetre');
    checked++;
  }
  assert.ok(checked > 0);
});
