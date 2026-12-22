import * as THREE from 'three';

// An original linear radiance map. The windows are far-field light sources,
// independent of the camera cutaway. They keep edges readable on pans, brass
// and glasses even after those surfaces leave the directional highlight.
export function bistroLight(width = 512, evening = false) {
  const height = width / 2, pixels = new Uint16Array(width * height * 4);
  const toHalf = THREE.DataUtils.toHalfFloat;
  const tau = 2 * Math.PI;
  for (let y = 0; y < height; y++) {
    const latitude = ((y + 0.5) / height - 0.5) * Math.PI;
    const dy = Math.sin(latitude), ground = dy < -0.22;
    for (let x = 0; x < width; x++) {
      const longitude = ((x + 0.5) / width - 0.5) * tau;
      const dx = Math.cos(longitude) * Math.cos(latitude);
      const dz = Math.sin(longitude) * Math.cos(latitude);
      const side = Math.abs(dx) > Math.abs(dz);
      const depth = Math.max(Math.abs(dx), Math.abs(dz), 0.01);
      const h = dy / depth;
      const strip = (side ? dz : dx) / depth;
      const panel = Math.abs((strip + 1.12) * 3 % 1 - 0.5);
      const window = h > -0.12 && h < 0.31 && panel < 0.34 && panel > 0.014 && Math.abs(h - 0.14) > 0.009;
      const bright = (side ? dx : dz) < 0;
      const sky = 0.15 + 0.48 * Math.max(0, dy);
      const shade = (ground ? 0.265 : 0.105) * (bright ? 1.07 : 0.81);
      const globe = Math.max(0, 1 - ((h - 0.49) ** 2 + panel ** 2 * 0.0625) * 310);
      const warm = (ground ? shade : 0.05) + 8 * globe;
      const blue = h > 0.34 ? sky : window ? (bright ? 7.9 : 2.5) : shade * 0.53;
      const index = 4 * (y * width + x);
      pixels[index] = toHalf(warm + blue * (evening ? 1.19 : 0.79));
      pixels[index + 1] = toHalf(warm * 0.61 + blue * 0.96);
      pixels[index + 2] = toHalf(warm * 0.33 + blue * (evening ? 0.82 : 1.11));
      pixels[index + 3] = 0x3c00;
    }
  }
  const map = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  map.mapping = THREE.EquirectangularReflectionMapping;
  map.colorSpace = THREE.LinearSRGBColorSpace;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function daylight(scene, renderer, profile = 'lunch') {
  const evening = profile === 'late';
  const environment = bistroLight(512, evening);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const filtered = pmrem.fromEquirectangular(environment);
  environment.dispose(); pmrem.dispose();
  scene.environment = filtered.texture;
  scene.environmentIntensity = 0.48;
  scene.add(new THREE.HemisphereLight('#fff5ea', '#ffbe9d', 0.78));
  const sun = new THREE.DirectionalLight(evening ? '#ffb477' : '#ffe1bc', evening ? 2.95 : 2.53);
  if (evening) sun.position.set(32, 14, 2);
  else sun.position.set(-16, 18, -2);
  sun.target.position.set(12, 0, 12);
  sun.castShadow = true;
  // The long dimension of this light-space box runs across the boulevard.
  // Include the near sidewalk, otherwise the tree and bench shadows end
  // halfway across the kerb when the camera orbits toward the front door.
  sun.shadow.mapSize.set(3072, 1792);
  Object.assign(sun.shadow.camera, { left: -27, right: 27, top: 16, bottom: -15.5, near: 1, far: 74 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.0082;
  sun.shadow.bias = -0.000062;
  sun.shadow.radius = 1.85;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight('#d2ecff', 0.64);
  fill.position.set(1, 5, 8);
  scene.add(fill);
  return () => {
    sun.shadow.dispose();
    scene.environment = null;
    filtered.dispose();
  };
}
