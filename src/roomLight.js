import * as THREE from 'three';

// Store one warm, diffuse lobe per 25 cm cell. Its first three channels
// encode direction and the last encodes intensity. A layout change costs
// a bake, a moving character costs one filtered texture sample per pixel.
const perMetre = 4, span = 24 * perMetre, height = 3 * perMetre;
const capture = '#include <lights_fragment_end>';
const lighting = `#if defined( RE_IndirectDiffuse )
  vec3 world = cameraPosition - vViewPosition * mat3(viewMatrix);
  vec3 cell = world.xzy / vec3(24., 24., 3.);
  if (all(greaterThanEqual(cell, vec3(0.))) && all(lessThanEqual(cell, vec3(1.)))) {
    vec4 field = texture(restaurantLight, cell);
    vec3 n = geometryNormal * mat3(viewMatrix);
    float light = max(0., dot(n, field.xyz * 2. - 1.));
    irradiance += vec3(1., .53, .224) * field.w * 3.9 * (.135 + .865 * light);
  }
#endif
#include <lights_fragment_end>`;

// Walk columns horizontally, once for all heights. Full walls block the
// direct path. Glass admits some of it. The source wall has a fixture on
// each face, so reject the back hemisphere of that particular emitter.
function transmission(x, z, dx, dz, obstacles) {
  const steps = Math.ceil(Math.hypot(dx, dz) * 4);
  const origin = Math.floor(z) * 24 + Math.floor(x);
  let amount = 1;
  for (let j = 1; j <= steps; j++) {
    const i = Math.floor(z + dz * j / steps) * 24 + Math.floor(x + dx * j / steps);
    if (i === origin || !obstacles[i]) continue;
    if (obstacles[i] === 2) return 0;
    amount = 0.41;
  }
  return amount;
}

function emit(data, source, along, obstacles, energy) {
  const radius = along ? 2.29 : 2.88;
  const size = radius * radius;
  const low = p => Math.max(0, Math.floor((p - radius) * perMetre));
  const high = p => Math.min(span, Math.ceil((p + radius) * perMetre));
  const endX = high(source.x), endZ = high(source.z);
  for (let z = low(source.z); z < endZ; z++) {
    const dz = source.z - (z + 0.5) / perMetre;
    for (let x = low(source.x); x < endX; x++) {
      const dx = source.x - (x + 0.5) / perMetre;
      const horizontal = dx * dx + dz * dz;
      if (horizontal >= size || (along && dx * along.x + dz * along.z > 0.03)) continue;
      const power = energy * transmission(source.x, source.z, -dx, -dz, obstacles);
      if (!power) continue;
      for (let y = 0; y < height; y++) {
        const dy = source.y - (y + 0.5) / perMetre;
        const d = horizontal + dy * dy;
        if (d >= size) continue;
        const strength = power * (1 - (d / size) ** 2) ** 2 / (0.34 + d);
        const direction = strength / Math.sqrt(d + 0.065);
        const index = 4 * (x + span * (z + span * y));
        data[index] += dx * direction;
        data[index + 1] += dy * direction;
        data[index + 2] += dz * direction;
        data[index + 3] += strength;
      }
    }
  }
}

export function roomLight(profile = 'lunch') {
  const voxels = new Uint8Array(span * span * height * 4);
  const texture = new THREE.Data3DTexture(voxels, span, span, height);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const installed = new WeakSet();
  let signature;
  function bind(material) {
    if (!material?.isMeshStandardMaterial || !material.colorWrite || installed.has(material)) return;
    installed.add(material);
    // Retain skin, hair and fabric channels. Keep an independent program
    // key so a thumbnail compiled earlier cannot steal the main variant.
    const previous = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.onBeforeCompile = function (shader, renderer) {
      previous.call(this, shader, renderer);
      shader.uniforms.restaurantLight = { value: texture };
      shader.fragmentShader = 'uniform highp sampler3D restaurantLight;\n' +
        shader.fragmentShader.replace(capture, lighting);
    };
    material.customProgramCacheKey = () => key + '-restaurant-light';
    material.needsUpdate = true;
  }

  function bake(items) {
    const lights = [], obstacles = new Uint8Array(24 * 24);
    for (const object of items) {
      const { type, x, z } = object.userData.data;
      if (type === 'lamp') {
        const center = object.position.clone();
        center.y += 1.42;
        lights.push([center, null, 1.04]);
      } else if (type === 'window') obstacles[x + 24 * z] = 1;
      else if (type === 'wall') {
        obstacles[x + 24 * z] = 2;
        object.traverse(part => {
          if (part.name !== 'wall-light') return;
          const source = part.localToWorld(new THREE.Vector3(0, 2.08, 0.296));
          const normal = new THREE.Vector3(0, 0, 1).transformDirection(part.matrixWorld);
          lights.push([source, normal, 0.673]);
        });
      }
    }
    const next = JSON.stringify(lights) + obstacles.join('');
    if (signature === next) return;
    signature = next;
    const data = new Float32Array(voxels.length);
    for (const [position, normal, watts] of lights) {
      emit(data, position, normal, obstacles, watts * (profile === 'late' ? 1.33 : 1));
    }
    for (let i = 0; i < data.length; i += 4) {
      const level = data[i + 3];
      const scale = level ? 127.5 / level : 0;
      voxels[i] = Math.round(127.5 + data[i] * scale);
      voxels[i + 1] = Math.round(127.5 + data[i + 1] * scale);
      voxels[i + 2] = Math.round(127.5 + data[i + 2] * scale);
      voxels[i + 3] = Math.round(255 * Math.min(1, level / 3.9));
    }
    texture.needsUpdate = true;
  }

  // Skip the road, vegetation beyond the lot and purely diagnostic geometry.
  const indoor = new Set(['floors', 'architecture', 'furnishings', 'appliances', 'seating',
    'cutlery', 'ceiling', 'contents', 'wash-hoods', 'wash-gauges', 'portals', 'dial', 'receiving-shutter', 'fry-baskets']);
  function layer(name, meshes) {
    if (indoor.has(name)) for (const mesh of meshes.children) bind(mesh.material);
  }
  return { texture, bake, bind, layer, dispose: () => texture.dispose() };
}
