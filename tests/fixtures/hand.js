import assert from 'node:assert/strict';
import { template } from '../../src/characterSurface.js';
import asset from '../../src/assets/character.json' with { type: 'json' };

// The generated digits are separate tubes with an open root and a closed
// tip. Walk from the boundary so neither handedness nor X classifies a pad.
export function digits(mesh, side) {
  const hand = asset.bones.findIndex(bone => bone.name === 'hand' + side);
  const thumb = asset.bones.length + (side === 'L' ? 0 : 1);
  const graph = new Map(), boundary = new Map(), faces = [];
  for (let i = template.positions.length / 3; i < mesh.position.length / 3; i++) {
    if (mesh.skinIndex[4 * i] === hand || mesh.skinIndex[4 * i] === thumb) graph.set(i, new Set());
  }
  for (let j = 0; j < mesh.index.length; j += 3) {
    const face = mesh.index.subarray(j, j + 3);
    if (!graph.has(face[0])) continue;
    faces.push(face);
    for (let k = 0; k < 3; k++) {
      const a = face[k], b = face[(k + 1) % 3];
      graph.get(a).add(b);
      graph.get(b).add(a);
      const edge = Math.min(a, b) * mesh.position.length + Math.max(a, b);
      if (!boundary.delete(edge)) boundary.set(edge, [a, b]);
    }
  }
  const roots = new Set([...boundary.values()].flat()), chains = [];
  while (roots.size) {
    const ring = new Set([roots.values().next().value]);
    for (const a of ring) {
      roots.delete(a);
      for (const b of graph.get(a)) if (roots.has(b)) ring.add(b);
    }
    const rows = [ring];
    for (const row of rows) {
      const next = new Set();
      for (const a of row) {
        for (const b of graph.get(a)) if (!row.has(b) && graph.has(b)) next.add(b);
        graph.delete(a);
      }
      if (next.size) rows.push(next);
    }
    assert.equal(rows.at(-1).size, 1, 'each fingertip ends in a single cap');
    chains.push(rows);
  }
  assert.equal(graph.size, 0);
  assert.equal(chains.length, 5);
  return { chains, faces };
}

export function gripFingers(geometry, side) {
  const { position, skinIndex } = geometry.attributes;
  const { chains } = digits({ position: position.array, skinIndex: skinIndex.array, index: geometry.index.array }, side);
  // The thumb has one fewer ring than the long fingers. Among the four
  // long fingers, the index attaches closest to the thumb at the palm.
  const thumb = chains.find(rows => rows.length === 5);
  const fingers = chains.filter(rows => rows !== thumb);
  assert.equal(fingers.length, 4);
  const base = rows => [...rows[0]].reduce((sum, i) => sum + position.getX(i), 0) / rows[0].size;
  const distance = rows => Math.abs(base(rows) - base(thumb));
  const [index, middle] = fingers.sort((a, b) => distance(a) - distance(b));
  const vertices = rows => new Set(rows.flatMap(row => [...row]));
  return { thumb: vertices(thumb), index: vertices(index), middle: vertices(middle) };
}
