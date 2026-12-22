import * as THREE from 'three';

const { PI, sin, cos, abs, sign } = Math;
const tau = PI * 2;
const brass = { metalness: 0.67, roughness: 0.24 };
const enamel = { metalness: 0.058, roughness: 0.32 };
const glaze = { metalness: 0, roughness: 0.217 };

// Turn profiles in millimetres. The first two numbers are height and radius.
// An optional second radius, fore-aft offset and light factor let a round
// section transition into an oval and continue back down inside a vessel.
function turning(addMesh, group, finish, color, steps, profile, options = {}) {
  const { power = 1, detail } = options;
  const shape = n => sign(n) * Math.pow(abs(n), power);
  const vertices = [], colors = [], indices = [];
  const tint = new THREE.Color();
  let lower;
  for (let j = 0; j < profile.length; j++) {
    const [y, radius, depth = radius, shift = 0, light = 1] = profile[j];
    const ring = [];
    for (let i = 0; i < steps; i++) {
      // One shared vertex closes the pole without overlapping two edges.
      if (!radius && i) { ring.push(ring[0]); continue; }
      const angle = i * tau / steps;
      const p = { x: radius * shape(sin(angle)), y, z: depth * shape(cos(angle)) + shift, color, light };
      detail?.(p, angle, i, j);
      ring.push(vertices.length / 3);
      vertices.push(p.x * 0.001, p.y * 0.001, p.z * 0.001);
      tint.setHex(p.color).multiplyScalar(p.light);
      colors.push(tint.r, tint.g, tint.b);
    }
    if (lower) for (let i = 0; i < steps; i++) {
      const a = lower[i], b = lower[(i + 1) % steps], c = ring[i], d = ring[(i + 1) % steps];
      if (a !== b) indices.push(a, b, c);
      if (c !== d) indices.push(b, d, c);
    }
    lower = ring;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return addMesh(group, geometry, finish);
}

export function fixtures({ addMesh, material, cyl, craft }) {
  const { post, slab, cane } = craft;
  const plain = finish => material(0xffffff, { ...finish, vertexColors: true });
  const metal = plain(brass), gloss = plain(enamel), china = plain(glaze);
  const gold = material(0xe6ac55, brass), pewter = material(0xa9b5b3, brass);
  const porcelain = material(0xf3f5ef, glaze);
  const rubber = material(0x3b3830, enamel);
  const paper = plain({ roughness: 0.87, emissive: 0xffad56, emissiveIntensity: 0.345 });
  const teal = 0x07534f, honey = 0xf1b959;
  const turn = (...args) => turning(addMesh, ...args);

  function lantern(group) {
    // The shade is a continuous double wall, open above and below. Its
    // concertina folds fan out at the scalloped hem, pinched under the crown.
    const rows = [
      [1237, 289], [1237, 294], [1242, 295], [1248, 294], [1252, 291],
      [1274, 278], [1354, 235], [1451, 210], [1538, 180], [1591, 139],
      [1608, 127], [1621, 128], [1621, 123], [1607, 123], [1588, 135],
      [1535, 175], [1449, 205], [1350, 231], [1273, 274], [1237, 289],
    ];
    turn(group, paper, 0xffedbe, 64, rows, {
      detail(p, a, i, j) {
        const t = (p.y - 1237) / 384, ridge = i % 2 === 0;
        const r = rows[j][1] + (ridge ? 1 : -1) * (10 - 6 * t);
        const wave = 0.5 + 0.5 * cos(8 * a);
        p.x = r * sin(a);
        p.z = r * cos(a);
        p.y -= 28 * wave * (1 - t) ** 4;
        const glow = 0.65 + 0.99 * sin(t * PI) ** 1.5;
        p.light = glow * (ridge ? 1.52 : 0.405);
        if (j <= 2 || j === 11 || j === 12) {
          p.color = 0xd38a33;
          p.light = ridge ? 0.82 : 0.43;
        }
        if (j === 3) {
          p.color = 0xa74a1b;
          p.light = ridge ? 0.92 : 0.52;
        }
        if (j >= 13) p.light *= 1.48;
      },
    });

    // The bulb, harp, three spokes and dark collar read through the top
    // aperture at the steep camera angles used for building placement.
    turn(group, paper, 0xffe5a0, 12, [
      [1351, 0], [1352, 24], [1372, 31], [1407, 58], [1431, 66],
      [1454, 66], [1476, 56], [1493, 39], [1502, 19], [1504, 0],
    ], { detail(p) { p.light = 3.8; } });
    turn(group, metal, honey, 16, [
      [1600, 112], [1600, 135], [1604, 137], [1610, 136],
      [1612, 133], [1612, 111], [1609, 109], [1601, 109], [1600, 112],
    ]);
    turn(group, gloss, teal, 12, [
      [1596, 0], [1596, 11], [1603, 14], [1618, 16], [1632, 11], [1638, 0],
    ]);
    turn(group, metal, honey, 12, [
      [1627, 0], [1627, 14], [1631, 14], [1636, 10], [1646, 7], [1652, 0],
    ]);
    for (let i = 0; i < 3; i++) {
      const x = sin(i * tau / 3), z = cos(i * tau / 3);
      cane(group, [[0.026 * x, 1.327, 0.026 * z], [0.082 * x, 1.407, 0.082 * z],
        [0.1 * x, 1.564, 0.1 * z], [0.113 * x, 1.602, 0.113 * z]], 0.0038, gold, 5, 5);
      post(group, [0.113 * x, 1.605, 0.113 * z], [0, 1.613, 0], 0.0044, gold, 0.004, 5);
    }
  }

  function lamp(group) {
    // Weighted enamel foot, plated skirt and telescopic stem.
    turn(group, gloss, teal, 28, [
      [0, 0], [0, 175], [5, 184], [11, 186], [29, 182], [37, 179], [46, 161],
      [51, 137], [56, 89], [61, 73], [73, 64], [87, 54], [104, 41], [107, 0],
    ], { detail(p, a, i, j) {
      if (j < 3) p.color = 0x1b2624;
      if (j > 5 && j <= 10) p.light = 0.878 + 0.121 * cos(14 * a);
    } });
    turn(group, metal, honey, 28, [
      [11, 181], [11, 187], [15, 189], [23, 189], [27, 186], [27, 180],
    ]);
    turn(group, metal, honey, 12, [
      [93, 42], [95, 52], [105, 52], [111, 42], [119, 34], [143, 24],
      [151, 23], [154, 26], [164, 26], [170, 19],
    ]);
    post(group, [0, 0.16, 0], [0, 1.012, 0], 0.0216, material(teal, enamel), 0.0164, 14);
    turn(group, metal, honey, 12, [
      [980, 16], [980, 21], [987, 23], [998, 23], [1001, 20], [1021, 20], [1028, 14],
      [1033, 12], [1237, 12], [1244, 16], [1248, 24], [1257, 25], [1261, 19], [1267, 19],
    ]);
    turn(group, gloss, teal, 12, [
      [1260, 17], [1265, 24], [1271, 25], [1276, 20], [1296, 25], [1314, 34],
      [1325, 34], [1334, 29], [1356, 29], [1359, 0],
    ]);
    // A short arm on the socket carries the pull switch.
    const x = 0.112, z = 0.014;
    post(group, [0, 1.322, 0], [x, 1.312, z], 0.0062, gold, 0.0046, 6);
    post(group, [x, 1.312, z], [x, 1.032, z], 0.0022, gold, 0.0022, 5);
    turn(group, metal, honey, 10, [
      [982, 0], [985, 11], [996, 14], [1008, 11], [1022, 5], [1028, 7], [1034, 6], [1035, 0],
    ]).position.set(x, 0, z);
    lantern(group);
    return group;
  }

  function basin(group) {
    // Flared plinth and rounded front sweep. Roll the rim inward and run
    // the vitreous surface right down to the sump under the waterline.
    turn(group, china, 0xf6f8f3, 28, [
      [0, 0], [0, 100, 166], [4, 107, 171], [14, 109, 171], [22, 106, 168],
      [35, 101, 161], [61, 97, 153], [145, 91, 146, 4], [175, 95, 151, 8],
      [198, 104, 167, 21], [222, 121, 187, 43], [246, 142, 208, 67],
      [273, 160, 219, 86], [309, 176, 224, 102], [342, 183, 229, 111],
      [357, 183, 230, 114], [364, 179, 227, 114], [368, 183, 231, 114],
      [379, 185, 233, 114], [390, 181, 228, 114], [394, 173, 219, 114],
      [395, 148, 191, 114], [392, 142, 187, 114], [385, 139, 184, 114],
      [367, 140, 184, 114], [359, 144, 185, 114], [337, 140, 171, 105],
      [311, 128, 152, 98], [277, 101, 118, 81], [244, 71, 77, 61],
      [225, 53, 58, 48], [198, 44, 46, 35], [196, 0, 0, 35],
    ], { detail(p, a, i, j) {
      if (j < 4) p.light = 0.53 + 0.136 * j;
      if (j >= 5 && j < 14) p.light = 0.93 - 0.32 * sin(PI * (j - 5) / 9);
      if (j >= 7 && j < 20) p.light *= 0.91 + 0.09 * cos(a);
      if (j === 16 || j === 24) p.light = 0.56;
      if (j >= 20 && j < 24) p.light = 0.76;
      if (j >= 25) p.light = 0.83 - 0.08 * (j - 25);
    } });
    // A shallow meniscus catches the window light over the darker well.
    turn(group, china, 0x84b5b2, 24, [
      [273, 104, 124, 82, 0.47], [271, 96, 112, 78, 0.54], [269, 87, 100, 76, 1.19],
      [269, 76, 87, 71, 1.11], [269, 41, 49, 66, 0.79], [269, 0, 0, 64, 0.56],
    ], { detail(p, a, i, j) {
      if (j === 2) p.light += Math.max(0, sin(2 * a + 0.91)) ** 6 * 1.08;
    } });
    // Carry the cistern over the trap and the seat bolts. Leave the center
    // of the front aperture clear of this bridge and of both hinge pillars.
    slab(group, 0.318, 0.069, 0.237, 0.068, 0.018, porcelain, 0, 0.355, -0.196, 4);
    turn(group, china, 0xdde5df, 18, [
      [200, 0, 0, -98], [202, 42, 61, -98], [213, 52, 72, -98], [238, 71, 82, -117], [298, 97, 92, -160],
      [329, 123, 94, -174], [345, 132, 103, -184], [353, 124, 100, -184], [355, 0, 0, -184],
    ]);
  }

  function seat(group) {
    // A lidless lacquered seat for the public washroom. The grain runs
    // front to back over both the outer bevel and the inner bullnose.
    turn(group, gloss, 0xa55d33, 44, [
      [404, 172, 212, 124], [406, 181, 220, 124], [412, 185, 224, 124],
      [419, 185, 224, 124], [426, 179, 219, 124], [429, 167, 208, 124],
      [430, 149, 191, 124], [428, 134, 173, 124], [423, 126, 167, 124],
      [415, 124, 165, 124], [407, 129, 173, 124], [404, 137, 183, 124],
      [404, 172, 212, 124],
    ], { detail(p, a, i, j) {
      const streak = p.x + 6 * sin(p.z / 80) + 3 * cos(p.x / 19);
      const grain = 0.106 * sin(streak / 3.6) + 0.12 * cos(streak / 12);
      p.light = (j < 2 || j > 8 ? 0.62 : j === 5 || j === 6 ? 1.09 : 0.98) + grain;
    } });
    for (const side of [-1, 1]) {
      const x = side * 0.08;
      for (const [x1, z] of [[0.151, 0.119], [0.082, 0.281]]) {
        cyl(group, 0.012, 0.013, rubber, x1 * side, 0.399, z, 8);
      }
      cyl(group, 0.023, 0.008, rubber, x, 0.391, -0.114, 12);
      cyl(group, 0.021, 0.011, gold, x, 0.397, -0.114, 12);
      cyl(group, 0.01, 0.022, pewter, x, 0.411, -0.112, 8);
      post(group, [x - 0.027, 0.418, -0.112], [x + 0.027, 0.418, -0.112], 0.013, gold, 0.013, 10);
      post(group, [x, 0.418, -0.112], [x, 0.415, -0.056], 0.0075, gold, 0.009, 8);
    }
  }

  function tank(group) {
    turn(group, china, 0xf5f7f0, 24, [
      [388, 0], [388, 134, 67], [392, 154, 74], [403, 164, 77],
      [435, 167, 79], [620, 181, 87], [724, 187, 90], [746, 185, 89],
      [754, 182, 87], [758, 180, 86], [762, 185, 89], [768, 193, 95],
      [786, 193, 95], [795, 188, 92], [800, 172, 85], [804, 121, 65],
      [805, 43, 39], [805, 0],
    ], { power: 0.46, detail(p, a, i, j) {
      p.z -= 252 + 0.019 * (p.y - 627);
      if (j <= 5) p.light = 0.62 + 0.075 * j;
      if (j === 9) p.light = 0.29;
      if (j === 10) p.light = 0.65;
    } });
    // Split flush paddle, set inside a silver bezel and a narrow dark gasket.
    cyl(group, 0.035, 0.004, rubber, 0, 0.806, -0.251, 14);
    turn(group, metal, 0xd7e1dc, 14, [
      [807, 34], [810, 34], [814, 32], [814, 28], [810, 27], [808, 27],
    ]).position.z = -0.251;
    cyl(group, 0.026, 0.005, pewter, 0, 0.809, -0.251, 14);
    post(group, [-0.006, 0.812, -0.277], [-0.006, 0.812, -0.225], 0.0015, gold, 0.0015, 5);
  }

  function plumbing(group) {
    // A stoneware elbow carries the outlet to a floor flange. The smaller
    // supply rises independently, with a shut-off tap below the tank.
    cane(group, [[0, 0.18, -0.115], [0, 0.18, -0.208], [0, 0.153, -0.253],
      [0, 0.109, -0.271], [0, 0.014, -0.271]], 0.051, porcelain, 8, 10);
    cyl(group, 0.07, 0.016, pewter, 0, 0.008, -0.271, 18, 0.061);
    cyl(group, 0.058, 0.03, porcelain, 0, 0.026, -0.271, 18);
    post(group, [0, 0.18, -0.163], [0, 0.18, -0.184], 0.061, porcelain, 0.061, 16);
    cyl(group, 0.032, 0.013, pewter, 0.113, 0.0065, -0.25, 12, 0.021);
    cyl(group, 0.009, 0.189, pewter, 0.113, 0.103, -0.25, 8);
    cyl(group, 0.02, 0.04, gold, 0.113, 0.197, -0.25, 8);
    post(group, [0.113, 0.2, -0.25], [0.156, 0.2, -0.25], 0.008, pewter, 0.008, 8);
    post(group, [0.154, 0.2, -0.25], [0.164, 0.2, -0.25], 0.014, gold, 0.014, 10);
    post(group, [0.16, 0.175, -0.263], [0.16, 0.225, -0.237], 0.007, gold, 0.007, 6);
    post(group, [0.164, 0.2, -0.25], [0.168, 0.2, -0.25], 0.007, pewter, 0.006, 8);
    cyl(group, 0.017, 0.024, gold, 0.104, 0.317, -0.301, 6);
    for (const side of [-1, 1]) {
      post(group, [side * 0.086, 0.044, -0.046], [side * 0.103, 0.044, -0.046],
        0.012, pewter, 0.009, 8);
    }
    cane(group, [[0.113, 0.214, -0.25], [0.118, 0.247, -0.25], [0.115, 0.274, -0.295],
      [0.104, 0.332, -0.302], [0.104, 0.39, -0.29]], 0.007, pewter, 8, 6);
  }

  function toilet(group) {
    basin(group);
    seat(group);
    tank(group);
    plumbing(group);
    return group;
  }
  return { lamp, toilet };
}
