import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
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
    for (const name of ['position', 'normal', 'color', 'skinIndex', 'skinWeight']) {
      assert.notEqual(a.attributes[name].array, b.attributes[name].array);
      assert.deepEqual(a.attributes[name].array, b.attributes[name].array);
    }
    assert.deepEqual(a.morphAttributes.position[0].array, b.morphAttributes.position[0].array);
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
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (const data of [...game.staff, ...game.candidates, ...guests]) inspect(data, Boolean(data.skills), (geometry, actor) => {
    const { position, normal, color, skinIndex, skinWeight } = geometry.attributes;
    const [blink] = geometry.morphAttributes.position;
    const { baseCompiledVertices, baseTriangles, bones } = characterMetrics;
    assert.ok(actor.userData.mesh.isSkinnedMesh);
    assert.equal(Array.isArray(actor.userData.mesh.material), false);
    assert.equal(geometry.groups.length, 0);
    assert.ok(position.count > baseCompiledVertices);
    assert.ok(geometry.index.count / 3 > baseTriangles && geometry.index.count / 3 <= 7000);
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
    for (let i = 3 * baseTriangles; i < geometry.index.count; i += 3) {
      a.fromBufferAttribute(position, geometry.index.getX(i));
      b.fromBufferAttribute(position, geometry.index.getX(i + 1)).sub(a);
      c.fromBufferAttribute(position, geometry.index.getX(i + 2)).sub(a);
      assert.ok(b.cross(c).lengthSq() > 1e-18, 'finite nondegenerate detail after Float32 conversion');
    }
    updateCharacter(actor, { snap: true, seated: !data.skills, support: () => 0.1 });
    assert.ok(Math.abs(characterBounds(actor).min.y - 0.1) < 1e-4, 'added footwear preserves sole contact');
  });
});
