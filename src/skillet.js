import * as THREE from 'three';

// Metres above the hotRing origin. The removable trivet stays on the six
// iron fingers when the cook lifts the vessel or switches off the jets.
export const SKILLET = {
  grateY: 0.006, portY: 0.014, baseY: 0.038, floorY: 0.048, floorRadius: 0.156,
  radius: 0.193, lipY: 0.102, grip: { x: 0, y: 0.079, z: 0.38 },
};

export function skilletGrip(placement, rotationDegrees = 0, island = false) {
  // At the rear the warming shelf is only 20 cm behind the ring.
  if (!island && Math.cos(placement.yaw - rotationDegrees * Math.PI / 180) < -0.9) return 1.3;
  return placement.flip ? -0.925 : 0.925;
}

// Keep the turned parts, pressings and fasteners in one draw per finish.
// Each row describes a closed section, or one pole when the radius is zero.
function casting(alpha = false) {
  const positions = [], colors = [], indices = [];
  const color = new THREE.Color();
  function sweep(sides, profile, section) {
    let last, previous;
    for (const row of profile) {
      const start = positions.length / 3, count = row[0] === 0 ? 1 : sides;
      for (let i = 0; i < count; i++) {
        const [x, y, z, tint, light = 1, opacity = 1] = section(row, i * 2 * Math.PI / sides);
        positions.push(x, y, z);
        color.set(tint).multiplyScalar(light);
        colors.push(color.r, color.g, color.b);
        if (alpha) colors.push(opacity);
      }
      if (previous) for (let i = 0; i < sides; i++) {
        const a = last + i % previous, b = last + (i + 1) % previous;
        const c = start + i % count, d = start + (i + 1) % count;
        if (previous > 1) indices.push(a, b, d);
        if (count > 1) indices.push(a, d, c);
      }
      last = start;
      previous = count;
    }
  }
  function turn(sides, profile) {
    sweep(sides, profile, ([r, y, tint, wear = 0], angle) =>
      [Math.sin(angle) * r, y, Math.cos(angle) * r, tint, 1 + wear * Math.sin(7 * angle + 125 * y)]);
  }
  function finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, alpha ? 4 : 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }
  return { sweep, turn, finish };
}

function vessel(copper, steel) {
  const { floorY, baseY, floorRadius, radius, lipY } = SKILLET;
  const sides = 48;
  // Heat colours fade into the drawn copper just above the foot. The fold
  // returns over the edge of the dark lining, with a separate polished bead.
  copper.turn(sides, [
    [0, baseY, 0x604238], [0.145, baseY, 0x674036], [0.154, 0.0383, 0x514149],
    [0.16, 0.04, 0x724332, 0.14], [0.166, 0.044, 0x9d4d30, 0.11],
    [0.171, 0.05, 0xc7693e, 0.08], [0.174, 0.056, 0xd77a4f, 0.06],
    [0.185, 0.089, 0xe19362, 0.04], [0.187, 0.092, 0x904325],
    [0.191, 0.093, 0xc26b43], [radius, 0.096, 0xf2a16a], [radius, 0.099, 0xf8b679],
    [0.19, lipY, 0xffc997], [0.186, lipY, 0xce7344],
  ]);
  steel.turn(sides, [
    [0.186, lipY, 0xf4e0c5], [0.183, 0.1005, 0xcbd1cd], [0.181, 0.097, 0x848d94],
    [0.181, 0.09, 0x60696f, 0.035], [0.17, 0.057, 0x434c54, 0.05],
    [0.167, 0.052, 0x343c42], [0.162, 0.0493, 0x393f48],
    [floorRadius / Math.cos(Math.PI / sides), floorY, 0x424953], [0.136, floorY, 0x4c535a, 0.03],
    [0.078, floorY, 0x525960], [0, floorY, 0x535a60],
  ]);
}

// The grip runs along +Z. The saddle follows the conical wall, including
// the inside faces of the two rivets seen through an empty pan.
function handle(metal, resin) {
  function pressing(x, inside, profile, sides) {
    const sign = inside ? -1 : 1;
    metal.sweep(sides, profile, ([w, h, offset, tint], a) => {
      const px = x + sign * w * Math.sin(a), y = 0.074 + h * Math.cos(a);
      const r = (inside ? 0.17 : 0.174) + (y - (inside ? 0.057 : 0.056)) / 3 + sign * offset;
      return [px, y, Math.sqrt(r * r - px * px), tint];
    });
  }
  pressing(0, false, [[0, 0, 0.005, 0x756b60], [0.038, 0.014, 0.004, 0x88837c],
    [0.042, 0.016, 0.002, 0xd8cdbd], [0.043, 0.016, -0.001, 0x48434a]], 18);
  for (const side of [-1, 1]) {
    for (const inside of [true, false]) {
      const seat = inside ? 0 : 0.004;
      pressing(side * 0.027, inside, [[0, 0, seat + 0.003, 0xffe4bd],
        [0.0055, 0.0055, seat + 0.002, 0xd9b081], [0.007, 0.007, seat, 0x795336],
        [0.0075, 0.0075, seat - 0.001, 0x302a27]], 10);
    }
    // Two curved arms leave an air gap between the pan and ferrule.
    metal.sweep(10, [[0.007, 0.007, 0.017, 0.073, 0.181], [0.007, 0.006, 0.018, 0.074, 0.196],
      [0.005, 0.006, 0.014, 0.072, 0.225], [0.006, 0.006, 0.009, 0.073, 0.244],
      [0.007, 0.006, 0.006, 0.074, 0.261]], ([w, h, dx, y, z], a) =>
      [side * dx + w * Math.cos(a), y + h * Math.sin(a), z, 0x969595]);
  }
  const section = ([w, h, y, z, tint], a) => [w * Math.cos(a), y + h * Math.sin(a), z, tint];
  metal.sweep(12, [[0, 0, 0.074, 0.247, 0x524944], [0.013, 0.009, 0.074, 0.249, 0x817a74],
    [0.017, 0.012, 0.076, 0.263, 0xc0bfb9], [0.02, 0.014, 0.077, 0.267, 0x805436],
    [0.021, 0.015, 0.077, 0.269, 0xffcf82], [0.021, 0.015, 0.077, 0.275, 0xcd873d],
    [0.02, 0.014, 0.077, 0.277, 0x492d21]], section);
  resin.sweep(12, [[0.018, 0.013, 0.077, 0.273, 0x23191a], [0.022, 0.017, 0.077, 0.278, 0x492c23],
    [0.024, 0.018, 0.077, 0.285, 0x653c2d], [0.024, 0.018, 0.077, 0.29, 0x4a3027],
    [0.022, 0.016, 0.077, 0.293, 0x28181a], [0.023, 0.017, 0.077, 0.296, 0x583427],
    [0.021, 0.016, 0.078, 0.309, 0x372420], [0.022, 0.017, 0.079, 0.35, 0x482b23],
    [0.024, 0.018, 0.079, 0.38, 0x583327], [0.025, 0.018, 0.08, 0.418, 0x4d3028],
    [0.024, 0.017, 0.081, 0.431, 0x422820], [0.02, 0.012, 0.081, 0.444, 0x2c2020]], section);
  metal.sweep(12, [[0.023, 0.016, 0.081, 0.428, 0x52341e], [0.025, 0.018, 0.081, 0.43, 0xd69652],
    [0.025, 0.018, 0.081, 0.435, 0xffd494], [0.023, 0.016, 0.081, 0.437, 0x79452a]], section);
  // A drilled eye through the flared end, with a brass liner.
  resin.sweep(16, [[0.009, 0.012, 0.069, 0x9b6532], [0.012, 0.015, 0.067, 0xcc8c50],
    [0.02, 0.025, 0.067, 0x392520], [0.023, 0.028, 0.071, 0x563327],
    [0.023, 0.028, 0.09, 0x553327], [0.02, 0.025, 0.095, 0x6a4031],
    [0.012, 0.015, 0.095, 0x37201b], [0.009, 0.012, 0.093, 0xf4b869],
    [0.009, 0.012, 0.069, 0x81532f]], ([w, d, y, tint], a) => {
    const rear = Math.cos(a), side = Math.sin(a);
    const square = rear < 0 && w > 0.012;
    const x = square ? Math.sign(side) * Math.abs(side) ** 0.45 : side;
    const z = square ? -Math.sqrt(-rear) : rear;
    return [w * x, y, 0.459 + d * z, tint];
  });
}

function fire(iron, jets) {
  const { baseY, grateY } = SKILLET;
  iron.turn(24, [[0.096, grateY, 0x373334], [0.116, grateY, 0x242224],
    [0.122, 0.009, 0x514c48], [0.122, 0.011, 0x302827], [0.119, 0.014, 0x17171d],
    [0.122, 0.018, 0x705040], [0.119, 0.021, 0x47464a], [0.098, 0.021, 0x292b2d],
    [0.096, 0.019, 0x201e21], [0.096, grateY, 0x302e2e]]);
  const radial = (a, x, y, z, ...color) => [Math.cos(a) * x + Math.sin(a) * z, y,
    Math.cos(a) * z - Math.sin(a) * x, ...color];
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3;
    iron.sweep(8, [[0.009, 0.008, 0.113, 0.012, 0x282327], [0.01, 0.015, 0.122, 0.021, 0x353439],
      [0.009, 0.016, 0.13, 0.035, 0x303033], [0.007, 0.014, 0.13, baseY, 0x504643],
      [0, 0, 0.13, baseY, 0x242627]], ([w, d, r, y, tint], a) =>
      radial(angle, w * Math.sin(a), y, r + d * Math.cos(a), tint));
    for (const offset of [10, 23, 37, 50]) {
      const direction = angle + offset * Math.PI / 180;
      const heat = 0.5 + 0.5 * Math.sin(13 * direction);
      // Short blue cones curl out under the belly between the raised pads.
      jets.sweep(5, [[0.003, 0.116, SKILLET.portY, 0x173885, 0.35], [0.005, 0.13, 0.018, 0x1d9eff, 0.93],
        [0.005, 0.148, 0.029, 0x7deaff, 0.85], [0.0035, 0.16, 0.035, 0x338edd, 0.66],
        [0, 0.171 + heat * 0.013, 0.044 + heat * 0.017, heat > 0.96 ? 0xffbb52 : 0x2161dd, 0]],
      ([w, r, y, tint, opacity], a) => radial(direction, w * Math.cos(a), y + w * Math.sin(a), r, tint, 1, opacity));
    }
  }
}

export function skillet({ addMesh, material }) {
  const pan = new THREE.Group(), grip = new THREE.Group(), burner = new THREE.Group();
  grip.rotation.y = 0.97;
  pan.add(grip, burner);
  const copper = casting(), steel = casting(), metal = casting(), resin = casting();
  const iron = casting(), flames = casting(true);
  vessel(copper, steel);
  handle(metal, resin);
  fire(iron, flames);
  const finish = (root, shape, roughness, metalness, extra) => addMesh(root, shape.finish(),
    material(0xffffff, { vertexColors: true, roughness, metalness, ...extra }));
  finish(pan, copper, 0.29, 0.72);
  finish(pan, steel, 0.36, 0.57);
  finish(grip, metal, 0.28, 0.74);
  finish(grip, resin, 0.54, 0.04);
  finish(burner, iron, 0.61, 0.48);
  const jets = finish(burner, flames, 0.6, 0, {
    emissive: '#076afa', emissiveIntensity: 1, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  jets.geometry.translate(0, -SKILLET.portY, 0);
  jets.position.y = SKILLET.portY;
  jets.castShadow = jets.receiveShadow = jets.visible = false;
  return { pan, grip, burner, jets };
}
