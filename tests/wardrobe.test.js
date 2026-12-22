import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import asset from '../src/assets/character.json' with { type: 'json' };
import { appearanceKey, characterBounds, characterMetrics, createCharacter, updateCharacter } from '../src/characters.js';
import { createGame, deserialize, dispatch, serialize } from '../src/engine.js';

function inspect(data, staff, check) {
  const actor = createCharacter(data, staff);
  try {
    return check(actor.userData.mesh.geometry, actor);
  } finally {
    actor.userData.disposeCharacter();
  }
}

test('a recruit keeps the same portrait, clothing and face after hiring, reassignment and loading', () => {
  const game = createGame('empty');
  const candidate = game.candidates[0];
  assert.ok(dispatch(game, { type: 'HIRE', candidateId: candidate.id, x: 10, z: 10 }).ok);
  assert.ok(dispatch(game, { type: 'PRIORITY', id: game.staff[0].id, taskGroup: 'cooking', priority: 'high' }).ok);
  const employee = deserialize(serialize(game)).staff[0];
  assert.notEqual(candidate.id, employee.id);
  assert.equal(appearanceKey(candidate, true), appearanceKey(employee, true));
  inspect(candidate, true, a => inspect(employee, true, b => {
    assert.deepEqual(a.index.array, b.index.array);
    for (const name of ['position', 'normal', 'color', 'skinIndex', 'skinWeight', 'finish']) {
      assert.notEqual(a.attributes[name].array, b.attributes[name].array);
      assert.deepEqual(a.attributes[name].array, b.attributes[name].array);
    }
    assert.deepEqual(a.morphAttributes.position[0].array, b.morphAttributes.position[0].array);
    assert.deepEqual(a.morphAttributes.position[1].array, b.morphAttributes.position[1].array);
  }));
});

test('consecutive diners with repeated names still have distinct faces, silhouettes and shirt colours', () => {
  const identities = new Set(), hair = new Set(), shirts = new Set();
  for (let i = 0; i < 16; i++) {
    const guest = { id: `guest-${101 + i}`, name: 'Robin' };
    identities.add(appearanceKey(guest, false));
    inspect(guest, false, geometry => {
      const { position, color } = geometry.attributes;
      let width = 0, height = 0, front = 0, shirt;
      for (let j = 0; j < position.count; j++) {
        const x = Math.abs(position.getX(j)), y = position.getY(j), z = position.getZ(j);
        if (y > 1.6) {
          width = Math.max(width, x);
          height = Math.max(height, y);
          front = Math.max(front, z);
        }
        if (j < characterMetrics.baseCompiledVertices && y > 1.2 && y < 1.32 && x < 0.08 && z > 0.09) shirt = j;
      }
      assert.ok(shirt !== undefined);
      shirts.add(new Vector3().fromBufferAttribute(color, shirt).toArray().join());
      hair.add([width, height, front].map(value => Math.round(value * 1000)).join());
    });
  }
  assert.equal(identities.size, 16);
  assert.ok(hair.size >= 4);
  assert.ok(shirts.size >= 4);
});

test('apparel and facial features share one bounded skinned mesh with valid triangles and eye-only blinks', () => {
  const game = createGame();
  const guests = Array.from({ length: 16 }, (_, i) => ({ id: `guest-${i}`, name: 'Riley' }));
  // Includes the bun, glasses, freckles and age details in one uniform.
  const detailed = { name: 'Applicant 1230', skills: { cooking: 0.2, speed: 0.4, clumsiness: 0.2 } };
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), offset = new Vector3();
  for (const data of [...game.staff, ...game.candidates, detailed, ...guests]) inspect(data, Boolean(data.skills), (geometry, actor) => {
    const { position, normal, color, skinIndex, skinWeight } = geometry.attributes;
    const [blink] = geometry.morphAttributes.position;
    const { baseCompiledVertices, baseTriangles } = characterMetrics;
    const bones = actor.userData.skeleton.bones.length;
    assert.equal(bones, actor.userData.isStaff ? characterMetrics.bones : characterMetrics.guestBones);
    assert.ok(actor.userData.mesh.isSkinnedMesh);
    assert.equal(Array.isArray(actor.userData.mesh.material), false);
    assert.equal(geometry.groups.length, 0);
    assert.ok(position.count > baseCompiledVertices);
    assert.ok(geometry.index.count / 3 > baseTriangles && geometry.index.count / 3 <= 10000);
    assert.equal(geometry.morphTargetsRelative, true);
    for (const attribute of [normal, color, skinIndex, skinWeight, blink]) assert.equal(attribute.count, position.count);
    const lids = new Set();
    for (let i = baseCompiledVertices; i < position.count; i++) {
      assert.ok(Math.abs(a.fromBufferAttribute(normal, i).length() - 1) < 1e-5);
      assert.ok(Number.isFinite(b.fromBufferAttribute(color, i).length()));
      let weight = 0;
      for (let j = 0; j < 4; j++) {
        assert.ok(skinIndex.getComponent(i, j) < bones);
        const w = skinWeight.getComponent(i, j);
        assert.ok(w >= 0 && w <= 1);
        weight += w;
      }
      assert.ok(Math.abs(weight - 1) < 1e-5);
      const delta = a.fromBufferAttribute(blink, i).length();
      assert.ok(delta < 0.03);
      if (!delta) continue;
      assert.ok(position.getY(i) > 1.58 && position.getY(i) < 1.63 && position.getZ(i) > 0.09);
      lids.add(Math.sign(position.getX(i)));
    }
    assert.deepEqual(lids, new Set([-1, 1]));
    assert.ok(blink.array.subarray(0, baseCompiledVertices * 3).every(n => n === 0));
    const posedVertex = (v, i, amount) => v.fromBufferAttribute(position, i)
      .addScaledVector(offset.fromBufferAttribute(blink, i), amount);
    for (let i = 3 * baseTriangles; i < geometry.index.count; i += 3) {
      const ia = geometry.index.getX(i), ib = geometry.index.getX(i + 1), ic = geometry.index.getX(i + 2);
      for (let amount = 0; amount <= 1; amount += 0.5) {
        posedVertex(a, ia, amount);
        posedVertex(b, ib, amount).sub(a);
        posedVertex(c, ic, amount).sub(a);
        assert.ok(b.cross(c).lengthSq() > 1e-18, 'finite nondegenerate detail through the blink');
      }
    }
    updateCharacter(actor, { snap: true, seated: !data.skills, support: () => 0.1 });
    assert.ok(Math.abs(characterBounds(actor).min.y - 0.1) < 1e-4, 'added footwear preserves sole contact');
  });
});

test('tailoring retains the Blender surface, landmark order and weights across material seams', () => {
  inspect(createGame().staff[1], true, geometry => {
    const { position, normal, skinIndex, skinWeight } = geometry.attributes;
    for (let i = 0; i < asset.indices.length; i++) {
      const source = asset.indices[i], rendered = geometry.index.getX(i);
      assert.ok(rendered < characterMetrics.baseCompiledVertices);
      for (const [attribute, values] of [[position, asset.positions], [normal, asset.normals],
        [skinIndex, asset.skinIndex], [skinWeight, asset.skinWeight]]) {
        for (let j = 0; j < attribute.itemSize; j++) {
          assert.equal(attribute.getComponent(rendered, j), Math.fround(values[source * attribute.itemSize + j]));
        }
      }
    }
  });
});

test('separate fingertips follow both hands and stay below the serving surface of the plate', () => {
  inspect(createGame().staff[1], true, (geometry, actor) => {
    const { carried, mesh, bones, skeleton } = actor.userData;
    const { position, skinIndex, skinWeight } = geometry.attributes;
    carried.add(new Group());
    updateCharacter(actor, { snap: true, service: { action: 'serving', progress: 0, clock: 4.87 } });
    actor.updateMatrixWorld(true);
    const local = new Vector3();
    for (const sign of [-1, 1]) {
      const index = skeleton.bones.indexOf(sign < 0 ? bones.handL : bones.handR);
      const tips = new Map();
      for (let i = characterMetrics.baseCompiledVertices; i < position.count; i++) {
        if (sign * position.getX(i) <= 0.27 || position.getY(i) >= 0.695) continue;
        tips.set(i, new Set());
        assert.equal(skinIndex.getX(i), index);
        assert.equal(skinWeight.getX(i), 1);
        if (sign > 0) {
          mesh.getVertexPosition(i, local).applyMatrix4(mesh.matrixWorld);
          carried.worldToLocal(local);
          assert.ok(local.y < 0.012, 'fingers under the 12 mm ceramic floor');
        }
      }
      // Count connected components beyond the knuckles, independent of
      // tessellation and of the order in which the fingers were built.
      for (let i = 3 * characterMetrics.baseTriangles; i < geometry.index.count; i += 3) {
        for (let j = 0; j < 3; j++) {
          const a = geometry.index.getX(i + j), b = geometry.index.getX(i + (j + 1) % 3);
          if (tips.has(a) && tips.has(b)) { tips.get(a).add(b); tips.get(b).add(a); }
        }
      }
      let count = 0;
      while (tips.size) {
        const stack = [tips.keys().next().value];
        while (stack.length) {
          const vertex = stack.pop();
          if (!tips.has(vertex)) continue;
          stack.push(...tips.get(vertex));
          tips.delete(vertex);
        }
        count++;
      }
      assert.equal(count, 4);
    }
  });
});

test('speaking and chewing move the lips, chin and cheeks independently of the eye blink', () => {
  const { staff, candidates } = createGame();
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), delta = new Vector3();
  for (const person of [...staff, ...candidates, { id: 'guest-103', name: 'Riley' }]) {
    inspect(person, !!person.skills, (geometry, { userData: { mesh } }) => {
      const { position, skinIndex } = geometry.attributes;
      const [blink, jaw] = geometry.morphAttributes.position;
      assert.equal(jaw.itemSize, 3);
      assert.equal(jaw.count, position.count);
      assert.ok(jaw.array instanceof Float32Array);
      assert.ok(jaw.array.subarray(0, 3 * characterMetrics.baseCompiledVertices).every(x => !x));
      const regions = new Set();
      for (let i = 0; i < jaw.count; i++) {
        const length = delta.fromBufferAttribute(jaw, i).length();
        assert.ok(length < 0.021, 'bounded deformation in metres');
        if (!length) continue;
        const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
        assert.ok(y >= 1.47 && y < 1.563 && z > 0);
        assert.equal(mesh.skeleton.bones[skinIndex.getX(i)].name, 'head');
        assert.equal(a.fromBufferAttribute(blink, i).lengthSq(), 0);
        if (Math.abs(x) < 0.008 && y > 1.529 && z > 0.105) {
          if (delta.y < -0.013) regions.add('lower lip');
          if (delta.y > 0.0004) regions.add('upper lip');
        }
        if (y < 1.505 && delta.y < -0.012 && delta.z < -0.003) regions.add('chin');
        if (Math.abs(x) > 0.043 && y > 1.522 && Math.abs(delta.x) > 0.0003) {
          regions.add(x < 0 ? 'left cheek' : 'right cheek');
        }
      }
      assert.deepEqual(regions, new Set(['upper lip', 'lower lip', 'chin', 'left cheek', 'right cheek']));
      const moved = (v, i, amount) => v.fromBufferAttribute(position, i)
        .addScaledVector(delta.fromBufferAttribute(jaw, i), amount);
      for (let i = 3 * characterMetrics.baseTriangles; i < geometry.index.count; i += 3) {
        const ia = geometry.index.getX(i), ib = geometry.index.getX(i + 1), ic = geometry.index.getX(i + 2);
        if (!jaw.getY(ia) && !jaw.getY(ib) && !jaw.getY(ic)) continue;
        for (const progress of [0.25, 0.5, 0.75, 1]) {
          moved(a, ia, progress);
          moved(b, ib, progress).sub(a);
          moved(c, ic, progress).sub(a);
          assert.ok(b.cross(c).lengthSq() > 1e-18, 'nondegenerate facial detail throughout a bite');
        }
      }
    });
  }
});

test('one material carries varied finishes on every vertex, including skin, hair, stubble, eyes and brass', () => {
  let cornea = false, cloth = false, metal = false, shaved = false, locks = false;
  for (const person of createGame().staff) inspect(person, true, geometry => {
    const { finish, position } = geometry.attributes;
    assert.equal(finish.itemSize, 3);
    assert.equal(finish.count, position.count);
    assert.ok(finish.array instanceof Float32Array);
    for (let i = 0; i < position.count; i++) {
      const roughness = finish.getX(i), metalness = finish.getY(i), fiber = finish.getZ(i);
      assert.ok(roughness >= 0.15 && roughness <= 1 && metalness >= 0 && metalness <= 1);
      assert.ok(Number.isFinite(fiber) && fiber >= -1);
      if (roughness < 0.23 && position.getY(i) > 1.58) cornea = true;
      if (roughness > 0.8 && position.getY(i) < 1.39) cloth = true;
      if (metalness > 0.5) metal = true;
      if (fiber < -0.3) shaved = true;
      if (fiber > 0 && position.getY(i) > 1.65) locks = true;
    }
  });
  assert.ok(cornea && cloth && metal && shaved && locks);
});
