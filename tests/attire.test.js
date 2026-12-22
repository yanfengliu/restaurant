import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { characterMetrics, createCharacter, updateCharacter } from '../src/characters.js';
import { createGame } from '../src/engine.js';

// The seed-zero booth at 905 s included two passing diners with matching
// cream bands on matching plum sweaters, plus two more plum shirts.
const booth = [
  [309, 'Casey'], [313, 'Casey'], [319, 'Jordan'], [321, 'Taylor'], [325, 'Casey'],
  [328, 'Morgan'], [331, 'Riley'], [334, 'Riley'], [338, 'Drew'], [340, 'Alex'],
  [343, 'Casey'], [349, 'Sam'], [352, 'Taylor'],
].map(([id, name]) => ({ id: 'guest-' + id, name }));

function sample(data) {
  const actor = createCharacter(data, false);
  try {
    const { geometry, material } = actor.userData.mesh;
    const { position, color, finish } = geometry.attributes;
    assert.equal(geometry.groups.length, 0);
    assert.ok(material.isMeshStandardMaterial && material.vertexColors);
    assert.ok(geometry.index.count / 3 < 10000);
    // Compare the same centre-back panel, away from the collar and pocket.
    for (let i = characterMetrics.baseCompiledVertices; i < position.count; i++) {
      if (Math.abs(position.getX(i)) > 0.001 || position.getZ(i) > -0.105) continue;
      if (Math.abs(position.getY(i) - 1.21) > 0.012) continue;
      return {
        tint: new Vector3().fromBufferAttribute(color, i),
        cloth: Math.floor(finish.getZ(i)),
        triangles: geometry.index.count / 3,
      };
    }
    assert.fail('Missing garment panel');
  } finally {
    actor.userData.disposeCharacter();
  }
}

test('the passing guests have distinct outfits that persist through movement and reseating', () => {
  const swatches = booth.map(sample);
  assert.ok(new Set(swatches.map(s => s.tint.toArray().join())).size >= 12);
  assert.ok(new Set(swatches.map(s => s.cloth)).size >= 6);
  const a = swatches[1], b = swatches.at(-1);
  assert.notEqual(a.cloth, b.cloth);
  assert.ok(a.tint.distanceTo(b.tint) > 0.18);
  assert.deepEqual(a, sample({ ...booth[1], x: 3, z: 7, state: 'eating', seatId: 'chair-99' }));
  assert.deepEqual(b, sample({ ...booth.at(-1), state: 'leaving', x: 7, z: 4 }));
});

function checkClosedUpper(geometry) {
  const { index, attributes: { position } } = geometry;
  const seams = new Map(), sides = new Set();
  const foot = i => i >= characterMetrics.baseCompiledVertices && position.getY(i) < 0.15;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (!foot(a)) continue;
    assert.ok(foot(b) && foot(c));
    const side = Math.sign(position.getX(a));
    assert.equal(side, Math.sign(position.getX(b)));
    assert.equal(side, Math.sign(position.getX(c)));
    sides.add(side);
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const edge = Math.min(u, v) * position.count + Math.max(u, v);
      seams.set(edge, (seams.get(edge) || 0) + 1);
    }
  }
  assert.deepEqual(sides, new Set([-1, 1]));
  for (const count of seams.values()) assert.equal(count, 2, 'two triangles meet at every upper edge');
}

test('all four pearl buttons meet the curved shirt placket in profile', () => {
  const actor = createCharacter(booth.at(-1), false);
  try {
    const { position, color, finish } = actor.userData.mesh.geometry.attributes;
    const centre = [], buttons = [];
    for (let i = characterMetrics.baseCompiledVertices; i < position.count; i++) {
      const x = Math.abs(position.getX(i)), y = position.getY(i), z = position.getZ(i);
      if (x > 0.009 || z < 0.08 || y < 0.97 || y > 1.35) continue;
      if (x < 0.0001 && finish.getZ(i) >= 1024) centre.push({ y, z });
      if (color.getX(i) > 0.7 && color.getY(i) > 0.6) buttons.push({ y, z });
    }
    centre.sort((a, b) => a.y - b.y);
    for (const y of [1.04, 1.13, 1.22, 1.31]) {
      const hi = centre.findIndex(p => p.y >= y);
      assert.ok(hi > 0, 'shirt spans the button');
      const a = centre[hi - 1], b = centre[hi];
      const surface = a.z + (b.z - a.z) * (y - a.y) / (b.y - a.y);
      const pearl = buttons.filter(p => Math.abs(p.y - y) < 0.009).map(p => p.z);
      assert.ok(Math.min(...pearl) <= surface, 'button touches the shirt');
      assert.ok(Math.max(...pearl) > surface + 0.003, 'button remains visible');
    }
  } finally {
    actor.userData.disposeCharacter();
  }
});

test('the closed welt and upper keep the original sole planted during travel and sitting', () => {
  const support = () => 0.1;
  const p = new Vector3();
  for (const data of [...createGame().staff, booth[1], booth.at(-1)]) {
    const actor = createCharacter(data, !!data.skills);
    try {
      const { mesh } = actor.userData;
      const { position } = mesh.geometry.attributes;
      checkClosedUpper(mesh.geometry);
      const shoes = [];
      for (let i = 0; i < position.count; i++) if (position.getY(i) < 0.15) shoes.push(i);
      for (let i = 0; i <= 60; i++) {
        const moving = i <= 32;
        updateCharacter(actor, {
          snap: i === 0, moving, seated: !moving && !data.skills, dt: 1 / 60, distance: moving ? 0.04 : 0,
          support, service: { clock: i / 60 },
        });
        let low = Infinity;
        for (const index of shoes) {
          mesh.getVertexPosition(index, p).applyMatrix4(mesh.matrixWorld);
          low = Math.min(low, p.y);
        }
        assert.ok(Math.abs(low - support()) < 0.0001, 'sole remains on support');
      }
    } finally {
      actor.userData.disposeCharacter();
    }
  }
});
