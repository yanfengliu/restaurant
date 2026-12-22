import * as THREE from 'three';

const { PI, cos, sin } = Math;
const sides = [-1, 1];

// All anchors are in the supporting counter's local coordinates, in metres.
// Contact is the top of the wire floor. Pivot runs along the right pour lip.
export const FRYER = {
  oilY: 1.106,
  rimY: 1.153,
  contact: { x: -0.18, y: 1.033, z: -0.045 },
  grip: { x: -0.18, y: 1.215, z: 0.385 },
  pivot: { x: -0.065, y: 1.166, z: -0.045 },
  landing: { x: 0.19, y: 0.95, z: 0.2 },
};

// A section of the pressed shell, rounded basket or slotted grip. Dimensions
// are half-width, half-length and bend radius in millimetres.
function perimeter(w, d, r, y, steps, z = 0) {
  const points = [];
  for (let q = 0; q < 4; q++) {
    const x0 = (q < 2 ? 1 : -1) * (w - r);
    const z0 = z + (q === 0 || q === 3 ? 1 : -1) * (d - r);
    for (let i = 0; i <= steps; i++) {
      const a = (q + i / steps) * PI / 2;
      points.push([x0 + r * sin(a), y, z0 + r * cos(a)]);
    }
  }
  return points;
}

// Draw one continuously rolled section from the underside up the outside,
// over the lip and back down the inside. A zero width closes to a point.
function pressing(rows, steps = 4) {
  const xyz = [], colors = [], faces = [], color = new THREE.Color();
  let last;
  for (const [y, w, d, r, tint, z = 0] of rows) {
    const line = w ? perimeter(w, d, r, y, steps, z) : [[0, y, z]];
    color.setHex(tint);
    const ring = line.map(([x, h, v]) => {
      colors.push(color.r, color.g, color.b);
      return xyz.push(x / 1000, h / 1000, v / 1000) / 3 - 1;
    });
    if (last) for (let i = 0; i < Math.max(last.length, ring.length); i++) {
      const a = last[i % last.length], b = last[(i + 1) % last.length];
      const c = ring[i % ring.length], d = ring[(i + 1) % ring.length];
      if (a !== b) faces.push(a, b, c);
      if (c !== d) faces.push(b, d, c);
    }
    last = ring;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return geo;
}

// The whole welded mesh is one draw, with no alpha mask. Each round wire
// follows a folded path. Adjacent spans share their normals at the bend.
function wirework() {
  const points = [], normals = [], faces = [];
  const axisX = new THREE.Vector3(1, 0, 0), axisY = new THREE.Vector3(0, 1, 0);
  const axisZ = new THREE.Vector3(0, 0, 1);
  const a = new THREE.Vector3(), b = a.clone(), t = a.clone(), u = a.clone(), v = a.clone();
  function wire(path, axis, radius, sides = 4, loop = false) {
    const start = points.length / 3, n = path.length;
    for (let i = 0; i < n; i++) {
      const p = path[i], prev = path[i - 1] ?? (loop ? path[n - 1] : p);
      const next = path[i + 1] ?? (loop ? path[0] : p);
      t.fromArray(p);
      a.fromArray(next).sub(t).normalize();
      b.fromArray(prev).sub(t).normalize();
      t.subVectors(a, b).normalize();
      u.crossVectors(axis, t).normalize();
      v.crossVectors(t, u);
      for (let j = 0; j < sides; j++) {
        const angle = j * PI * 2 / sides;
        a.copy(u).multiplyScalar(cos(angle)).addScaledVector(v, sin(angle));
        normals.push(a.x, a.y, a.z);
        points.push((p[0] + a.x * radius) / 1000, (p[1] + a.y * radius) / 1000, (p[2] + a.z * radius) / 1000);
        if (i || loop) {
          const lo = start + (i + n - 1) % n * sides, hi = start + i * sides, k = (j + 1) % sides;
          faces.push(lo + j, lo + k, hi + j, lo + k, hi + k, hi + j);
        }
      }
    }
  }

  // Finer cross wires stop at the top frame. The two perpendicular sets
  // run one wire thickness apart under the food and taper up the sides.
  for (const across of [true, false]) {
    const count = across ? 13 : 9, half = across ? 103 : 146;
    const height = across ? 1031.8 : 1029.6;
    for (let i = -count; i <= count; i++) {
      const path = [[-half - 12, 1166], [-half, 1041], [5 - half, height],
        [half - 5, height], [half, 1041], [half + 12, 1166]];
      wire(path.map(([u, y]) => across ? [u, y, i * 10] : [i * 10, y, u]), across ? axisZ : axisX, 1.2);
    }
  }
  for (let i = 0; i <= 11; i++) {
    const w = 104 + i * 1.03;
    wire(perimeter(w, w + 43, 12, 1037 + i * 10.65, 2), axisY, i ? 1.2 : 2.65, 4, true);
  }
  wire(perimeter(115, 158, 15, 1166, 4), axisY, 4, 8, true);
  for (const s of sides) {
    // The short returns sit on the rear lip. The forward pair carry the
    // load across the opposite rim, rising into the insulated grip.
    const x = s * 72;
    wire([[x, 1102, -152], [x, 1151, -158], [x, 1157, -164], [x, 1157, -198],
      [x, 1161, -201], [x, 1166, -201]], axisX, 4, 6);
    wire([[x, 1081, 150], [x, 1149, 156], [x, 1157, 163], [x, 1157, 198],
      [s * 68, 1161, 215], [s * 23, 1209, 311], [s * 11, 1215, 338], [s * 11, 1215, 378]], axisX, 4, 8);
  }
  wire([[-72, 1157, 174], [72, 1157, 174]], axisY, 3.2, 6);
  wire([[-30, 1201, 295], [30, 1201, 295]], axisY, 3.2, 6);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(faces);
  return geo;
}

function instruments(ctx) {
  ctx.fillStyle = '#104b4e';
  ctx.fillRect(0, 0, 560, 176);
  ctx.fillStyle = '#fff1c7';
  ctx.font = '600 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 20; i++) {
    ctx.save();
    const a = (i - 10) * 0.24;
    ctx.translate(276, 87);
    ctx.rotate(a);
    ctx.fillRect(-1.8, -65, 3.6, i % 5 ? 6 : 11);
    ctx.restore();
    if (i % 5 === 0) ctx.fillText(['90', '115', '140', '165', '190'][i / 5],
      276 + 87 * sin(a), 87 - 76 * cos(a));
  }
  ctx.fillText('°C', 276, 151);
  // Screen-printed heat and power legends over the two lamps.
  ctx.strokeStyle = '#fff1c7';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = -1; i <= 1; i++) {
    const x = 87 + i * 11;
    ctx.moveTo(x, 53);
    ctx.bezierCurveTo(x + 11, 43, x - 7, 38, x + 2, 28);
  }
  ctx.moveTo(64, 58);
  ctx.lineTo(110, 58);
  ctx.moveTo(469, 25);
  ctx.lineTo(469, 43);
  ctx.moveTo(477, 30);
  ctx.arc(469, 44, 16, -1.03, PI + 1.03);
  ctx.stroke();
}

export function createFryer({ addMesh, box, cyl, craft, material, painted, palette }) {
  const { slab, cane, post } = craft;
  const { contact, grip, landing } = FRYER;
  const { steel, brass } = palette;
  const steelTint = material(0xffffff, { metalness: 0.63, roughness: 0.29, vertexColors: true });
  const lacquer = color => material(color, { roughness: 0.29 });
  const enamel = lacquer(0x104b4e), iron = lacquer(0x19272a), cream = lacquer(0xfff3d8);
  const wood = material(0xffffff, { roughness: 0.29, vertexColors: true });
  const oil = material(0xffffff, { roughness: 0.127, vertexColors: true });
  const dial = painted('temperature-scale', 560, instruments, { roughness: 0.29 }, 176);

  function basket(group) {
    addMesh(group, wirework(), steel, contact.x, 0, contact.z);
    const handle = pressing([
      [-9, 7, 15, 6, 0x171614, 48], [-13, 10, 18, 9, 0x672916, 48],
      [-13, 19, 77, 16, 0x69361c], [-11, 23, 81, 19, 0x993d1d],
      [-6, 25, 83, 21, 0xa34520], [-1, 25, 83, 21, 0x6e2d17],
      [0, 24.2, 82.2, 21, 0x371e19], [1, 25, 83, 21, 0x6b2815], [5, 25, 83, 21, 0x97431f],
      [11, 23, 81, 19, 0xd3682e], [13, 19, 77, 16, 0xc45326],
      [13, 11, 19, 10, 0xab441b, 48], [13.3, 9, 17, 8, 0xe88539, 48], [10, 7, 15, 6, 0x442313, 48],
      [-9, 7, 15, 6, 0x171614, 48],
    ]);
    addMesh(group, handle, wood, grip.x, grip.y, grip.z);
    return group;
  }

  function pan(group) {
    // Pressed outer housing, rolled bright edge, separating seam, and the
    // descending inside of the removable stainless insert.
    const shell = pressing([
      [926, 0, 0, 0, 0x465251], [926, 154, 203, 14, 0x697772],
      [930, 163, 212, 18, 0x8e9e9e], [936, 166, 215, 20, 0x909c9b],
      [947, 166, 215, 20, 0xadbabb], [1040, 166, 215, 20, 0xe5eeea],
      [1127, 166, 215, 20, 0xc4d2d0], [1132, 166, 215, 20, 0x758382],
      [1135, 164, 213, 19, 0x344246], [1139, 168, 217, 22, 0xd1ddda],
      [1144, 169, 218, 22, 0xdce7e5], [1150, 168, 217, 22, 0xf6faf8],
      [1153, 163, 212, 20, 0xe4f1ef], [1153, 147, 196, 31, 0xd5dedb],
      [1151, 142, 191, 31, 0xb0c1c1], [1146, 139, 188, 31, 0xe5efef],
      [1140, 139, 188, 31, 0xcbd6d5], [1110, 138, 187, 31, 0xb2884b],
      [1092, 137, 186, 31, 0x9b6732], [1004, 134, 183, 31, 0x493423],
      [988, 121, 170, 28, 0x493423], [985, 0, 0, 0, 0x493423],
    ]);
    addMesh(group, shell, steelTint, contact.x, 0, contact.z);
    // The oil is opaque. A curved meniscus and rich edge colour carry the
    // reflections without sorting the submerged half of every wire.
    const pool = pressing([
      [4, 139, 188, 31, 0x684213], [1, 135, 184, 30, 0xd3962f],
      [0.2, 130, 178, 29, 0xe6ac3d], [0, 116, 166, 33, 0xb3751c],
      [0.07, 108, 138, 67, 0xb77c1f, 14], [0.45, 106, 136, 66, 0xc18126, 14],
      [0.07, 104, 134, 65, 0xb1721c, 14], [0, 88, 112, 73, 0xad6616, 21],
      [0.04, 71, 80, 66, 0xac6518, 34], [0.26, 69, 78, 65, 0xb36b1b, 34],
      [0, 67, 76, 64, 0xa76411, 34], [0, 0, 0, 0, 0x8c4a0a],
    ]);
    addMesh(group, pool, oil, contact.x, FRYER.oilY, contact.z);
  }

  function controls(group) {
    const head = new THREE.Group();
    head.position.set(contact.x, 1.194, -0.331);
    head.rotation.x = -0.62;
    group.add(head);
    const face = (w, h, d, r, color, z) => {
      slab(head, w, d, h, r, 0.004, color, 0, 0, z, 3).rotation.x = PI / 2;
    };
    face(0.328, 0.127, 0.076, 0.018, steel, 0);
    face(0.322, 0.119, 0.011, 0.015, iron, -0.039);
    face(0.305, 0.106, 0.009, 0.012, enamel, 0.04);
    addMesh(head, new THREE.PlaneGeometry(0.28, 0.088), dial, 0, 0, 0.0448);
    function button(x, y, z, r, h, finish, n = 12, top = r) {
      cyl(head, r, h, finish, x, y, z, n, top).rotation.x = PI / 2;
    }
    for (const s of sides) {
      const x = s * 0.096;
      button(x, -0.013, 0.046, 0.016, 0.006, steel, 16);
      button(x, -0.013, 0.049, 0.013, 0.004, iron, 16);
      button(x, -0.013, 0.052, 0.01, 0.005, lacquer(s < 0 ? 0xff8c17 : 0x72bfa1), 16, 0.008);
      button(x - 0.003, -0.008, 0.0547, 0.002, 0.0006, cream, 6);
      for (const y of [-0.043, 0.043]) {
        button(s * 0.136, y, 0.045, 0.004, 0.003, steel, 8);
        button(s * 0.142, y, -0.046, 0.004, 0.004, steel, 8);
      }
    }
    button(-0.002, 0, 0.045, 0.026, 0.006, brass, 24);
    button(-0.002, 0, 0.061, 0.025, 0.026, iron, 20, 0.021);
    button(-0.002, 0, 0.074, 0.019, 0.005, enamel, 20);
    const dialHand = new THREE.Group();
    head.add(dialHand);
    dialHand.position.set(-0.002, 0, 0.077);
    dialHand.rotation.z = -1.68;
    slab(dialHand, 0.014, 0.011, 0.044, 0.006, 0.003, iron, 0, 0, 0, 2).rotation.x = PI / 2;
    box(dialHand, 0.003, 0.012, 0.001, cream, 0, 0.014, 0.0055);
    for (let i = -5; i <= 5; i++) box(head, 0.005, 0.047, 0.002, enamel, i * 0.014, 0, -0.045);

    // Folded return below the electrical head, pivot bolts and strain relief.
    slab(group, 0.302, 0.185, 0.086, 0.013, 0.006, steel, contact.x, 1.0695, -0.294, 2);
    for (const s of sides) {
      const x = contact.x + s * 0.151;
      box(group, 0.009, 0.149, 0.061, steel, x, 1.094, -0.296);
      post(group, [x, 1.136, -0.304], [x + s * 0.01, 1.136, -0.304], 0.011, iron, 0.011, 10);
      post(group, [x, 1.136, -0.304], [x + s * 0.013, 1.136, -0.304], 0.007, steel, 0.007, 6);
    }
    button(-0.11, -0.016, -0.054, 0.016, 0.023, iron, 12, 0.021);
    cane(group, [[-0.29, 1.15, -0.362], [-0.29, 1.111, -0.404], [-0.308, 1.017, -0.414],
      [-0.301, 0.934, -0.4], [-0.27, 0.927, -0.364], [-0.26, 0.907, -0.346]], 0.007, iron, 21);
    cyl(group, 0.025, 0.008, steel, -0.26, 0.904, -0.346, 14);
  }

  function body(group) {
    pan(group);
    controls(group);
    for (const s of sides) {
      const x = contact.x + s * 0.127;
      for (const z of [-0.213, 0.124]) {
        cyl(group, 0.022, 0.018, iron, x, 0.909, z, 10, 0.018);
        cyl(group, 0.019, 0.011, steel, x, 0.922, z, 10, 0.02);
      }
      // Intake slots and a shallow lip over each opening.
      for (let i = 0; i < 6; i++) {
        const z = -0.169 + i * 0.033;
        box(group, 0.003, 0.054, 0.009, iron, contact.x + s * 0.166, 0.997, z);
        box(group, 0.006, 0.056, 0.004, steel, contact.x + s * 0.167, 0.998, z - 0.005);
      }
    }
    // The front retaining strip doubles as a shallow carrying flange.
    const x = contact.x;
    box(group, 0.247, 0.019, 0.014, iron, x, 1.086, 0.172);
    slab(group, 0.255, 0.015, 0.035, 0.009, 0.003, steel, x, 1.098, 0.184, 2);
    for (const s of sides) post(group, [x + s * 0.137, 1.088, 0.169],
      [x + s * 0.137, 1.088, 0.174], 0.0055, steel, 0.0055, 8);

    // A separate low ceramic pass keeps the plate away from the well.
    const { x: px, y, z } = landing;
    slab(group, 0.355, 0.01, 0.359, 0.027, 0.003, iron, px, y - 0.045, z, 3);
    slab(group, 0.37, 0.028, 0.378, 0.033, 0.005, enamel, px, y - 0.027, z, 3);
    slab(group, 0.371, 0.008, 0.379, 0.033, 0.003, brass, px, y - 0.0155, z, 3);
    slab(group, 0.369, 0.014, 0.377, 0.032, 0.004, cream, px, y - 0.007, z, 3);
    return group;
  }

  return { body, basket };
}
