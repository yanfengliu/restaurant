import * as THREE from 'three';

// Keep individually selectable source models off the render tree. Bake their
// world transforms only on edits. Independent layers keep a plate changing
// hands from rebuilding the whole kitchen or uploading the street again.
export function staticGeometry(scene) {
  const layers = new Map(), surfaces = new Map();

  function surface(material) {
    // Merge ordinary painted surfaces by finish. Other materials (glass,
    // decals, lights and mapped finishes) retain their exact shader settings.
    if (!material.isMeshStandardMaterial || material.map || material.aoMap || material.transparent ||
        material.emissive.getHex() || material.side !== THREE.FrontSide) return material;
    const key = [material.roughness, material.metalness, material.flatShading].join('/');
    if (!surfaces.has(key)) {
      const paint = material.clone();
      paint.color.set(0xffffff);
      paint.vertexColors = true;
      surfaces.set(key, paint);
    }
    return surfaces.get(key);
  }

  function clear(name) {
    const previous = layers.get(name);
    if (!previous) return;
    for (const mesh of previous.children) mesh.geometry.dispose();
    previous.removeFromParent();
    layers.delete(name);
  }

  function replace(name, roots, exclude) {
    const buckets = new Map();
    function collect(node) {
      if (!node.visible || exclude?.(node)) return;
      if (node.isMesh) {
        const paint = surface(node.material);
        const key = [paint.id, node.castShadow, node.receiveShadow, node.renderOrder].join('/');
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = { paint, sources: [], vertices: 0, indices: 0 };
          buckets.set(key, bucket);
        }
        const geometry = node.geometry;
        bucket.vertices += geometry.attributes.position.count;
        bucket.indices += geometry.index?.count ?? geometry.attributes.position.count;
        bucket.sources.push(node);
      }
      for (const child of node.children) collect(child);
    }
    for (const root of roots) {
      root.updateWorldMatrix(true, true);
      collect(root);
    }
    const layer = new THREE.Group();
    layer.name = name;
    for (const bucket of buckets.values()) layer.add(combine(bucket));
    clear(name);
    layers.set(name, layer);
    scene.add(layer);
    return layer;
  }

  function dispose() {
    for (const name of layers.keys()) clear(name);
    for (const material of surfaces.values()) material.dispose();
    surfaces.clear();
  }
  return { replace, clear, dispose };
}

function combine({ paint, sources, vertices, indices }) {
  const geometry = new THREE.BufferGeometry();
  const attribute = (name, size) => {
    const buffer = new THREE.BufferAttribute(new Float32Array(vertices * size), size);
    geometry.setAttribute(name, buffer);
    return buffer;
  };
  const position = attribute('position', 3), normal = attribute('normal', 3);
  const color = paint.vertexColors && attribute('color', 3);
  const uv = paint.map && attribute('uv', 2);
  const uv1 = paint.aoMap && attribute('uv1', 2);
  const elements = vertices >= 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  const v = new THREE.Vector3(), normalMatrix = new THREE.Matrix3();
  let base = 0, offset = 0;
  for (const mesh of sources) {
    const { attributes: a, index } = mesh.geometry;
    const tint = mesh.material === paint ? null : mesh.material.color;
    normalMatrix.getNormalMatrix(mesh.matrixWorld);
    for (let i = 0; i < a.position.count; i++) {
      v.fromBufferAttribute(a.position, i).applyMatrix4(mesh.matrixWorld);
      position.setXYZ(base + i, v.x, v.y, v.z);
      v.fromBufferAttribute(a.normal, i).applyNormalMatrix(normalMatrix);
      normal.setXYZ(base + i, v.x, v.y, v.z);
      if (uv) uv.setXY(base + i, a.uv.getX(i), a.uv.getY(i));
      if (uv1) uv1.setXY(base + i, a.uv1.getX(i), a.uv1.getY(i));
      if (color) {
        if (a.color && mesh.material.vertexColors) v.fromBufferAttribute(a.color, i);
        else v.setScalar(1);
        if (tint) v.set(v.x * tint.r, v.y * tint.g, v.z * tint.b);
        color.setXYZ(base + i, v.x, v.y, v.z);
      }
    }
    const mirrored = mesh.matrixWorld.determinant() < 0;
    const count = index?.count ?? a.position.count;
    for (let i = 0; i < count; i += 3) {
      elements[offset++] = base + (index ? index.getX(i) : i);
      elements[offset++] = base + (index ? index.getX(i + 1) : i + 1);
      elements[offset++] = base + (index ? index.getX(i + 2) : i + 2);
      if (mirrored) {
        const last = elements[offset - 1];
        elements[offset - 1] = elements[offset - 2];
        elements[offset - 2] = last;
      }
    }
    base += a.position.count;
  }
  geometry.setIndex(new THREE.BufferAttribute(elements, 1));
  geometry.computeBoundingSphere();
  const result = new THREE.Mesh(geometry, paint);
  result.castShadow = sources[0].castShadow;
  result.receiveShadow = sources[0].receiveShadow;
  result.renderOrder = sources[0].renderOrder;
  result.matrixAutoUpdate = false;
  return result;
}
