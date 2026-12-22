import * as THREE from 'three';

// Keep individually selectable source models off the render tree. Bake their
// world transforms only on edits. Independent layers keep a plate changing
// hands from rebuilding the whole kitchen or uploading the street again.
export function staticGeometry(scene, onLayer) {
  const layers = new Map(), surfaces = new Map();

  // Three caches the last geometry variant on the material. Alternating
  // fixed and instanced meshes on one finish forces a shader lookup on
  // every switch, including the separate directional shadow pass.
  const repeatedDepth = new THREE.MeshDepthMaterial();

  function surface(material, repeated) {
    // Merge ordinary painted surfaces by finish. Other materials (glass,
    // decals, lights and mapped finishes) retain their exact shader settings.
    if (!material.isMeshStandardMaterial) return material;
    if (material.map || material.aoMap || material.transparent || material.emissive.getHex() ||
        material.side !== THREE.FrontSide) {
      if (!repeated) return material;
      // Keep the mapped or translucent finish, including shared textures.
      // The layer callback installs its lighting on the new instance.
      if (!surfaces.has(material)) surfaces.set(material, material.clone());
      return surfaces.get(material);
    }
    const key = [material.roughness, material.metalness, material.flatShading, repeated].join('/');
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
    for (const mesh of previous.children) {
      mesh.geometry.dispose();
      if (mesh.isInstancedMesh) mesh.dispose();
    }
    previous.removeFromParent();
    layers.delete(name);
  }

  function gather(roots, exclude, repeated = false) {
    const buckets = new Map();
    function collect(node) {
      if (!node.visible || exclude?.(node)) return;
      if (node.isMesh) {
        const paint = surface(node.material, repeated);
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
    return Array.from(buckets.values(), combine);
  }

  function install(name, layer) {
    layer.name = name;
    onLayer?.(name, layer);
    clear(name);
    layers.set(name, layer);
    scene.add(layer);
    return layer;
  }

  function replace(name, roots, exclude) {
    const layer = new THREE.Group();
    for (const mesh of gather(roots, exclude)) layer.add(mesh);
    return install(name, layer);
  }

  // Many pieces of furniture share an identical build but can move relative
  // to their tiles. Keep one copy of each finish and change only transforms.
  // The authoritative source groups continue to serve raycasts and previews.
  function repeat(name, variants) {
    const layer = new THREE.Group(), sets = [];
    for (const roots of variants.values()) {
      if (!roots.length) continue;
      const meshes = gather([roots[0]], null, true), origin = roots[0].matrixWorld.clone().invert();
      const draws = meshes.map(mesh => {
        mesh.geometry.applyMatrix4(origin);
        const draw = new THREE.InstancedMesh(mesh.geometry, mesh.material, roots.length);
        draw.castShadow = mesh.castShadow; draw.receiveShadow = mesh.receiveShadow;
        draw.renderOrder = mesh.renderOrder;
        if (draw.castShadow && !mesh.material.alphaTest && !mesh.material.alphaToCoverage &&
            !mesh.material.displacementMap && !mesh.material.clipShadows) draw.customDepthMaterial = repeatedDepth;
        draw.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        layer.add(draw);
        return draw;
      });
      sets.push({ draws, roots });
    }
    function sync(visible = true) {
      layer.visible = visible;
      if (!visible) return;
      for (const { draws, roots } of sets) {
        roots.forEach((item, index) => {
          item.updateWorldMatrix(true, false);
          for (const draw of draws) draw.setMatrixAt(index, item.matrixWorld);
        });
        for (const draw of draws) {
          draw.instanceMatrix.needsUpdate = true;
          draw.computeBoundingSphere();
        }
      }
    }
    install(name, layer);
    sync();
    return sync;
  }

  function dispose() {
    for (const name of layers.keys()) clear(name);
    for (const material of surfaces.values()) material.dispose();
    surfaces.clear();
    repeatedDepth.dispose();
  }
  return { replace, repeat, clear, dispose };
}

// Small rigid accessories share a single finish. Assemble them in prop
// coordinates before they move with a bone or enter the room.
export function solidProp(group, paint) {
  const sources = [];
  let vertices = 0, indices = 0;
  for (const part of group.children) {
    part.updateMatrix();
    part.matrixWorld.copy(part.matrix);
    for (const child of part.children) child.updateWorldMatrix(false, true, true);
    part.traverse(node => {
      if (!node.isMesh) return;
      sources.push(node);
      const geometry = node.geometry;
      vertices += geometry.attributes.position.count;
      indices += geometry.index?.count ?? geometry.attributes.position.count;
    });
  }
  return combine({ paint, sources, vertices, indices });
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
