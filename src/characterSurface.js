import { MathUtils, BufferAttribute, BufferGeometry } from 'three';
import { dressCharacter } from './wardrobe.js';
import asset from './assets/character.json' with { type: 'json' };

const smooth = MathUtils.smoothstep;
const names = Object.fromEntries(asset.bones.map((bone, i) => [bone.name, i]));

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

// A power grip for each hand, independent of the eyes and mouth. Bend a
// finger along an arc of about 27 mm radius, carrying the thickness around
// the knuckle rather than just shortening its end. The thumb opposes it.
function grasp(outfit, side) {
  const delta = new Float32Array(outfit.positions.length);
  const bone = names['hand' + side];
  for (let i = 0; i < outfit.skinIndex.length; i += 4) {
    if (outfit.skinIndex[i] !== bone) continue;
    const j = i * 0.75;
    const x = Math.abs(outfit.positions[j]), y = outfit.positions[j + 1], z = outfit.positions[j + 2];
    if (y > 0.78) continue;
    if (x > 0.393) {
      const t = smooth(0.78 - y, 0, 0.061);
      delta[j] = (side === 'R' ? -1 : 1) * t * 0.031;
      delta[j + 1] = t * 0.025;
      delta[j + 2] = t * 0.035;
    } else if (y < 0.739) {
      const arc = 0.739 - y, r = 0.0275;
      const thickness = z - 0.036;
      const angle = arc / r;
      delta[j] = (0.35 - x) * 0.204 * (side === 'R' ? 1 : -1) * smooth(arc, 0, 0.08);
      delta[j + 1] = arc + Math.sin(angle) * (thickness - r);
      delta[j + 2] = (r - thickness) * (1 - Math.cos(angle));
    }
  }
  return delta;
}

// Same offsets and four morph channels at both resolutions. Keep the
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
    index: new Index(outfit.indices),
    blink: new Float32Array(outfit.blink),
    jaw: outfit.jaw,
    left: grasp(outfit, 'L'),
    right: grasp(outfit, 'R'),
  };
}

export function surfaceGeometry(data) {
  const geometry = new BufferGeometry();
  for (const name of ['position', 'normal', 'color', 'finish']) {
    geometry.setAttribute(name, new BufferAttribute(data[name], 3));
  }
  geometry.setAttribute('skinIndex', new BufferAttribute(data.skinIndex, 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(data.skinWeight, 4));
  geometry.setIndex(new BufferAttribute(data.index, 1));
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [data.blink, data.jaw, data.left, data.right].map(a => new BufferAttribute(a, 3));
  return geometry;
}
