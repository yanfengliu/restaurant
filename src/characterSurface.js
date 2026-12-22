import { BufferAttribute, BufferGeometry, DynamicDrawUsage } from 'three';
import { dressCharacter } from './wardrobe.js';
import asset from './assets/character.json' with { type: 'json' };

// Split only material seams; skin positions, topology and weights stay authored.
// Every actor owns its attributes, skeleton and material, including previews.
export const template = (() => {
  const positions = [], normals = [], indices = [], skinIndex = [], skinWeight = [], slots = [], source = [], cache = new Map();
  function append(part, vertex, material, partIndex) {
    const key = `${partIndex}:${vertex}:${material}`;
    if (cache.has(key)) return cache.get(key);
    const index = positions.length / 3; cache.set(key, index);
    positions.push(...part.positions.slice(vertex * 3, vertex * 3 + 3));
    normals.push(...part.normals.slice(vertex * 3, vertex * 3 + 3));
    skinIndex.push(...(partIndex === 0 ? asset.skinIndex.slice(vertex * 4, vertex * 4 + 4) : [part.bone, 0, 0, 0]));
    skinWeight.push(...(partIndex === 0 ? asset.skinWeight.slice(vertex * 4, vertex * 4 + 4) : [1, 0, 0, 0]));
    slots.push(material); source.push(partIndex === 0 ? vertex : -1);
    return index;
  }
  for (let i = 0; i < asset.indices.length; i++) indices.push(append(asset, asset.indices[i], asset.materialSlots[Math.floor(i / 3)], 0));
  asset.parts.forEach((part, i) => { for (const vertex of part.indices) indices.push(append(part, vertex, part.material, i + 1)); });
  const shoes = slots.flatMap((slot, i) => asset.materials[slot].name === 'shoe' ? [i] : []);
  return { positions, normals, indices, skinIndex, skinWeight, slots, source, shoes };
})();

function grasp(outfit, joint, key = 'offsets') {
  const hand = outfit[joint];
  const delta = new Float32Array(outfit.positions.length);
  delta.set(hand[key], hand.first);
  return delta;
}

// The added offset is the deviation from a straight interpolation at
// half curl. This parabola reaches 1 there and 0 at either end.
export function gripArc(grip) {
  return 4 * grip * (1 - grip);
}

// Same offsets and six morph channels at both resolutions. Keep the
// transferable form free of Three scene objects or animation state.
export function surfaceData(data, staff, detail) {
  const outfit = dressCharacter(template, data, staff, detail);
  const Index = outfit.positions.length / 3 < 65535 ? Uint16Array : Uint32Array;
  return {
    position: new Float32Array(outfit.positions),
    normal: new Float32Array(outfit.normals),
    color: new Float32Array(outfit.colors),
    skinIndex: new Uint16Array(outfit.skinIndex),
    skinWeight: new Float32Array(outfit.skinWeight),
    finish: outfit.finish,
    sight: new Float32Array(outfit.sight || 0),
    index: new Index(outfit.indices),
    blink: new Float32Array(outfit.blink),
    jaw: outfit.jaw,
    left: grasp(outfit, 'handL'),
    right: grasp(outfit, 'handR'),
    leftArc: grasp(outfit, 'handL', 'arc'),
    rightArc: grasp(outfit, 'handR', 'arc'),
  };
}

export function surfaceGeometry(data) {
  const geometry = new BufferGeometry();
  for (const name of ['position', 'normal', 'color', 'finish']) {
    geometry.setAttribute(name, new BufferAttribute(data[name], 3));
  }
  geometry.setAttribute('skinIndex', new BufferAttribute(data.skinIndex, 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(data.skinWeight, 4));
  if (data.sight?.length) {
    geometry.userData.sight = data.sight;
    geometry.attributes.position.setUsage(DynamicDrawUsage);
    geometry.attributes.normal.setUsage(DynamicDrawUsage);
  }
  geometry.setIndex(new BufferAttribute(data.index, 1));
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [data.blink, data.jaw, data.left, data.right, data.leftArc, data.rightArc]
    .map(a => new BufferAttribute(a, 3));
  return geometry;
}
