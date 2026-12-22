import { Color, Euler, Vector3 } from 'three';
import asset from './assets/character.json' with { type: 'json' };

// All tailoring happens once in the Blender bind pose. Dimensions below are
// millimetres. The additional surfaces use the existing 20 bones and material.
const bones = Object.fromEntries(asset.bones.map(({ name }, index) => [name, index]));
const { sin, cos, PI, abs } = Math;
const tau = 2 * PI;
const sides = [-1, 1];
const tint = (a, b, t) => a.clone().lerp(b, t);
const shade = (a, factor) => a.clone().multiplyScalar(factor);
const ink = new Color('#251f27'), linen = new Color('#fff4da'), brass = new Color('#edb654');
const skinTones = ['#cd8e6e', '#f0b88f', '#905940', '#eec3a0', '#ac6e51', '#754739', '#db9b7a', '#ba7955'];
const hairTones = ['#4e3128', '#352830', '#a45134', '#2a2431', '#905b40', '#c68e54', '#756761', '#563933'];
const knits = ['#ab5039', '#37716b', '#e19a3f', '#567699', '#78435c', '#758658', '#d86c51', '#425474'];
const jackets = ['#343d53', '#486052', '#523c50', '#745144'];
const trousers = ['#354351', '#755748', '#455063', '#a47655', '#354647', '#4a3a45'];
const irises = ['#658598', '#4b867b', '#956244', '#6e4838', '#725e42'];

// An application gets a new id when hired. Its name and skills are stable,
// including after promotion, reassignment, save and load.
function styleFor(data, staff) {
  const { name = '', skills = {} } = data;
  const key = staff ? [name, skills.cooking, skills.speed, skills.clumsiness].join('/') : `${data.id}/${name}`;
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619) >>> 0;
  if (!staff) {
    // Mix the high bits as well. Adjacent visitor numbers should not all
    // select the same shirt even when several guests have the same name.
    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
    hash = (hash ^ (hash >>> 16)) >>> 0;
  }
  const crew = staff && skills.cooking === 0.5 && skills.speed === 0.5 && skills.clumsiness === 0.1;
  const chef = staff && (crew ? name === 'Alex' : skills.cooking > Math.max(0.7, skills.speed));
  const foundingChef = chef && crew;
  const server = crew && name === 'Sam';
  const steward = crew && name === 'Jordan';
  const style = foundingChef ? 0 : server ? 2 : steward ? 3 : hash % 8;
  const mature = !crew && (hash >>> 19) % 5 === 4;
  const skin = new Color(skinTones[foundingChef ? 0 : server ? 1 : steward ? 2 : (hash >>> 3) % 8]);
  const hair = new Color(hairTones[foundingChef || steward ? 1 : server ? 2 : (hash >>> 7) % 8]);
  if (mature) hair.lerp(new Color('#c3b6a4'), 0.31 + (hash % 3) * 0.26);
  const cut = (hash >>> 22) % 6, formal = !staff && cut === 5;
  const top = staff ? (steward ? '#d99036' : '#ffefd4') : formal ? jackets[(hash >>> 11) % jackets.length] : knits[(hash >>> 11) % knits.length];
  const apron = server ? '#1a6459' : steward ? '#903f2f' : ['#2a494c', '#8e3932', '#2d5367'][(hash >>> 16) % 3];
  return {
    staff, chef, style, skin, hair, cut, mature, formal, apron: new Color(apron), shirt: new Color(top),
    longSleeve: !staff && ![0, 3].includes(cut),
    trousers: new Color(staff ? '#293844' : formal ? top : trousers[(hash >>> 20) % trousers.length]),
    shoe: new Color(staff || formal ? '#372933' : (hash & 1024) ? '#543733' : '#ddd2ba'),
    glasses: !foundingChef && (steward || hash % 11 < 2),
    beard: foundingChef || style === 4, earrings: [1, 2, 5].includes(style),
    broad: (hash >>> 27) % 2, expression: (hash >>> (staff ? 15 : 25)) % 4,
    iris: new Color(irises[(hash >>> 18) % irises.length]), freckles: server || (hash >>> 24) % 5 === 0,
  };
}

function blend(low, high, value) {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

function tailor(template, style) {
  const mesh = { colors: [], blink: new Array(template.positions.length).fill(0) };
  for (const name of ['positions', 'normals', 'indices', 'skinIndex', 'skinWeight']) mesh[name] = template[name].slice();
  const { positions, normals, indices, skinIndex, skinWeight, colors, blink } = mesh;
  const palette = asset.materials.map(({ name }) => style[name] || style.skin);
  for (let i = 0; i < template.slots.length; i++) {
    const x = abs(positions[3 * i]), y = positions[3 * i + 1], z = positions[3 * i + 2];
    const fabric = palette[template.slots[i]];
    // Use fabric underneath the outer sleeve too. A flexed elbow can bring
    // its inner cloth through the outer fold at the side of the joint.
    const sleeve = style.longSleeve && x > 0.22 && y > 0.869 && y < 1.136;
    const c = sleeve || y > 1.4 && y < 1.43 ? style.shirt : fabric;
    // Soft contact colour where a hem occludes the leg or the chin meets the neck.
    let factor = y < 0.115 ? 0.68 + y * 3 : y < 0.975 ? 0.88 + z : y > 1.43 && y < 1.5 ? 0.78 : 1;
    if (c === style.shirt) factor -= 0.22 * (1 - blend(0, 0.13, abs(y - 1.23))) * blend(0.1, 0.19, x) * (1 - blend(0.2, 0.28, x));
    if (c === style.trousers) factor *= 0.65 + 0.35 * blend(0, 0.1, x);
    colors.push(c.r * factor, c.g * factor, c.b * factor);
  }

  const shoulders = [], locks = [];
  function vertex(x, y, z, c, joint = 'head', eyelid = 0) {
    const index = positions.length / 3;
    positions.push(x / 1000, y / 1000, z / 1000);
    colors.push(c.r, c.g, c.b);
    normals.push(0, 0, 0);
    blink.push(0, eyelid, 0);
    let a = joint, b = 'root', w = 0;
    if ((joint === 'trunk' || joint === 'sleeve') && y > 1240 && abs(x) > 147 && abs(x) < 261) shoulders.push(index);
    if (joint === 'lock') {
      a = 'head'; locks.push(index);
    } else if (joint === 'throat') {
      a = 'neck'; b = 'head'; w = blend(1432, 1498, y);
    } else if (joint === 'trunk') {
      // Match the garment support loops in scripts/build-character.py.
      if (y < 925) { a = 'pelvis'; b = x < 0 ? 'thighL' : 'thighR'; w = (1 - blend(755, 925, y)) * blend(0, 55, abs(x)); }
      else if (y < 1150) { a = 'pelvis'; b = 'spine'; w = blend(990, 1100, y); }
      else if (y < 1360) { a = 'spine'; b = 'chest'; w = blend(1150, 1300, y); }
      else { a = 'chest'; b = 'neck'; w = blend(1360, 1440, y) * (1 - blend(64, 130, abs(x))); }
    } else if (joint === 'sleeve') {
      const side = x < 0 ? 'L' : 'R';
      if (y >= 1135) { a = 'chest'; b = 'upperArm' + side; w = 1 - blend(1220, 1410, y - (abs(x) - 227) * 0.34); }
      else if (y < 870) { a = 'forearm' + side; b = 'hand' + side; w = 1 - blend(790, 870, y); }
      else { a = 'upperArm' + side; b = 'forearm' + side; w = 1 - blend(1005, 1135, y); }
    }
    skinIndex.push(bones[a], bones[b], 0, 0);
    skinWeight.push(1 - w, w, 0, 0);
    return index;
  }

  // Join rings, open ribbons or a single pole without coincident triangles.
  function surface(rows, segments, create, closed = true) {
    let prev;
    for (let row = 0; row < rows; row++) {
      const next = [];
      for (let col = 0; col < segments + (closed ? 0 : 1); col++) {
        const point = create(row, col / segments);
        if (!point) { next.push(next[0]); continue; }
        next.push(vertex(...point));
      }
      if (prev) for (let col = 0; col < segments; col++) {
        const j = (col + 1) % next.length;
        if (prev[col] !== prev[j]) indices.push(prev[col], prev[j], next[col]);
        if (next[col] !== next[j]) indices.push(prev[j], next[j], next[col]);
      }
      prev = next;
    }
  }

  // Smooth ellipsoids for small, rounded details, oriented in the bind pose.
  function oval(center, radii, c, angles = [0, 0, 0], segments = 8, rings = 4, joint) {
    const rotation = new Euler(...angles), p = new Vector3();
    surface(rings + 1, segments, (row, u) => {
      if ((row === 0 || row === rings) && u) return null;
      const a = tau * u, h = PI * (row / rings - 0.5);
      p.set(radii[0] * sin(a) * cos(h), radii[1] * sin(h), radii[2] * cos(a) * cos(h)).applyEuler(rotation);
      return [p.x + center[0], p.y + center[1], p.z + center[2], c, joint];
    });
  }

  // Sweep a tapered section through the control points. The fourth coordinate
  // sets its radius, so a brow, a lock of hair or a cord can end in a point.
  function strand(points, c, depth = 1, segments = 5, joint) {
    const x = new Vector3(), y = new Vector3(), axis = new Vector3();
    surface(points.length, segments, (i, u) => {
      const [px, py, pz, r, eyelid] = points[i];
      if (r === 0 && u) return null;
      if (!u) {
        axis.fromArray(points[Math.min(i + 1, points.length - 1)]).sub(x.fromArray(points[Math.max(0, i - 1)])).normalize();
        if (!i) y.set(0, 0, 1);
        x.crossVectors(y, axis);
        if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
        x.normalize(); y.crossVectors(axis, x).normalize();
      }
      const a = cos(tau * u) * r, b = sin(tau * u) * r * depth;
      const color = typeof c === 'function' ? c(i, u) : c;
      return [px + x.x * a + y.x * b, py + x.y * a + y.y * b, pz + x.z * a + y.z * b, color, joint, eyelid];
    });
  }

  // One relative GPU morph folds each eye into the face and lowers the
  // upper lash along a shallow arc, leaving all other vertices unchanged.
  function eye(x, draw, lash) {
    const start = positions.length;
    draw();
    for (let i = start; i < positions.length; i += 3) {
      const t = (positions[i] * 1000 - x) / 19;
      blink[i + 1] = (1.601 + 0.003 * t * t - positions[i + 1]) * 0.97;
      blink[i + 2] = -0.012;
    }
    strand(lash.map(([px, py, pz, r]) => {
      const t = (px - x) / 19;
      return [px, py, pz, r, (1601 + 3 * t * t - py) / 1000];
    }), ink);
  }

  function finish() {
    // Reuse all authored body normals. Average only the newly stitched faces.
    const a = new Vector3(), b = new Vector3(), origin = new Vector3();
    for (let i = template.indices.length; i < indices.length; i += 3) {
      origin.fromArray(positions, 3 * indices[i]);
      a.fromArray(positions, 3 * indices[i + 1]).sub(origin);
      b.fromArray(positions, 3 * indices[i + 2]).sub(origin);
      a.cross(b).normalize();
      for (let j = 0; j < 3; j++) {
        const k = 3 * indices[i + j];
        normals[k] += a.x; normals[k + 1] += a.y; normals[k + 2] += a.z;
      }
    }
    for (let i = template.positions.length; i < positions.length; i += 3) a.fromArray(normals, i).normalize().toArray(normals, i);
    // Blend both panels towards a common tangent at the shoulder seam.
    // The two panels take different arm weights during reaches.
    for (const index of shoulders) {
      const i = 3 * index;
      const { x, y, z } = origin.fromArray(positions, i).multiplyScalar(1000);
      const t = blend(1240, 1330, y) * blend(147, 175, abs(x)) * (1 - blend(212, 261, abs(x)));
      b.set(x - Math.sign(x) * 151, (y - 1310) * 1.52, z * 1.41).normalize();
      a.fromArray(normals, i).lerp(b, t).normalize().toArray(normals, i);
    }
    // Soften the join between narrow curls and the underlying crown.
    for (const index of locks) {
      const i = 3 * index;
      b.fromArray(positions, i);
      b.y -= 1.62;
      a.fromArray(normals, i).lerp(b.normalize(), 0.41).normalize().toArray(normals, i);
    }
    return mesh;
  }
  return { surface, oval, strand, eye, finish };
}

function sculptFace({ surface, oval, strand, eye }, look) {
  const { skin, hair, style, chef, beard, glasses, earrings, broad, expression, iris, freckles, mature } = look;
  const warmth = tint(skin, new Color('#df5f49'), 0.37);
  const shadow = shade(skin, 0.65), brow = tint(hair, ink, 0.38);
  const sclera = new Color('#fff2dc'), upperShadow = new Color('#bfa393');
  const eyes = 1605, eyeSpacing = 38 + 2 * broad;
  const jaw = (beard ? 5 : 0) + 6 * broad;
  const neck = [[1411, 91], [1432, 81], [1446, 72], [1457, 60], [1482, 59], [1506, 64]];
  surface(neck.length, 12, (i, u) => {
    const [y, width] = neck[i], a = u * tau, r = width + 3 * broad;
    const tone = [0.71, 0.74, 0.87, 0.95, 0.75, 0.62][i] + 0.03 * cos(4 * a);
    return [r * sin(a), y, r * cos(a) - 5 * blend(1440, 1470, y), shade(skin, tone), 'throat'];
  });

  // Chin through brow. The tighter rings shape the philtrum, nostrils and
  // cheekbone. The nose and socket relief belong to the face itself.
  const profile = [
    [1467, 34, 38, 36], [1478, 51, 84, 56], [1491, 66 + jaw * 0.5, 105, 67],
    [1504, 74 + jaw * 0.7, 112, 82], [1517, 80 + jaw * 0.7, 112, 90], [1531, 82 + jaw, 116, 95],
    [1544, 87 + jaw * 0.6, 116, 102], [1555, 91 + jaw * 0.5, 115, 108, 3],
    [1562, 94, 114, 110, 16], [1569, 96, 114, 111, 28 + 3 * broad],
    [1578, 98, 115, 113, 29 + 3 * broad], [1589, 99, 116, 115, 18],
    [1604, 99, 115, 116, 12], [1615, 99, 116, 116, 8], [1626, 99, 116, 116, 5],
    [1638, 99, 115, 116, 2], [1658, 97, 113, 114], [1682, 90, 106, 109],
    [1705, 77, 91, 91], [1726, 46, 54, 55], [1736, 0, 0, 0],
  ];
  const gaussian = (x, y) => Math.exp(-x * x - y * y);
  surface(profile.length, 30, (i, u) => {
    const [y, w, front, back, bridge = 0] = profile[i];
    if (!w && u) return null;
    const a = tau * u - sin(tau * u) * 0.53;
    const x = sin(a), z = cos(a), dx = abs(x * w);
    const nose = z > 0 ? Math.exp(-((dx / (y < 1580 ? 13 : 12)) ** 2)) : 0;
    const wing = z > 0 ? gaussian((dx - 13) / 8, (y - 1567) / 8) : 0;
    const socket = z > 0 ? gaussian((dx - eyeSpacing) / 22, (y - eyes) / 14) : 0;
    const ridge = z > 0 ? gaussian((dx - 38) / 26, (y - 1625) / 12) : 0;
    const cheek = z > 0 ? gaussian((dx - 55) / 27, (y - 1577) / 19) : 0;
    const smile = z > 0 ? gaussian((dx - 36) / 10, (y - 1539) / 12) : 0;
    const depth = z * (z > 0 ? front * (1 + 0.31 * x * x) : back);
    const relief = nose * bridge + 13 * wing - 6 * socket + 3 * ridge + 5 * cheek - 2.5 * smile;
    const color = tint(skin, warmth, 0.64 * cheek + 0.4 * nose * bridge / 30 + 0.45 * wing);
    const beardLine = 1505 + 99 * (1 - Math.max(z, 0) ** 0.75);
    const stubble = beard ? (1 - blend(beardLine - 24, beardLine + 17, y)) * blend(-0.6, 0, z) : 0;
    const base = tint(color, brow, stubble * 0.95);
    const ambient = 1 - 0.33 * socket - 0.15 * smile - 0.25 * (1 - blend(1475, 1515, y)) -
      0.30 * blend(1630, 1680, y) - 0.08 * abs(x) ** 6;
    return [x * w, y, depth + relief, shade(base, ambient)];
  });

  for (const s of sides) {
    // A turned helix wraps around the ear cup. Tilt both ears towards the face.
    if (chef || (style !== 1 && style !== 5)) {
      const ear = [[0, 5, warmth], [0.44, 4, shadow], [0.61, 8, warmth], [0.78, 13, skin],
        [1, 10, warmth], [0.99, 2, skin], [0.68, -5, shadow], [0, -8, shadow]];
      surface(ear.length, 8, (row, u) => {
        const [r, h, c] = ear[row];
        if (!r && u) return null;
        const a = u * tau, y = 29 * r * cos(a);
        const x = r * sin(a) * (17 + 4 * cos(a));
        return [s * (98 + 0.85 * h + 0.09 * y) + 0.54 * x, 1583 + y, 0.54 * h - 0.85 * x * s - y * 0.19 - 8, c];
      });
      if (earrings) oval([105 * s, 1560, 0], [5.5, 7, 5.5], brass, undefined, 6, 3);
    }

    const x = s * eyeSpacing, slope = [0.09, -0.03, 0.032, 0.11][expression];
    const h = [9.8, 9.3, 8.7, 10.3][expression];
    const angle = [0, s * 0.23, slope * s];
    const shape = d => Math.sqrt(1 - d * d);
    const height = d => eyes + s * d * 19 * slope;
    const depth = d => 112.1 - s * 4.6 * d - 2.5 * d * d;
    const lid = (upper, i) => {
      const d = i / 4 - 1;
      return [x + d * 19, height(d) + h * shape(d) * (upper ? 0.94 : -0.86), depth(d) + 1.2, shape(d) * (upper ? 2 : 1.35)];
    };
    const lower = Array.from({ length: 9 }, (_, i) => lid(false, i));
    const upper = Array.from({ length: 9 }, (_, i) => lid(true, i));
    eye(x, () => {
      surface(4, 8, (row, u) => {
        const d = 2 * u - 1, t = 2 * row / 3 - 1;
        return [x + 19 * d, height(d) + t * h * (0.04 + 0.90 * shape(d)),
          depth(d) + shape(d) * (3 - 2.5 * t * t), row === 3 ? upperShadow : sclera];
      }, false);
      // The iris and pupil share a shallow cornea. A darker limbal ring
      // sharply separates the colour from the sclera even at game scale.
      const pupil = [[1, 115], [0.87, 116], [0.62, 117], [0.57, 117.4], [0, 118.1]];
      surface(pupil.length, 10, (i, u) => {
        const [r, z] = pupil[i], a = u * tau;
        if (!r && u) return null;
        const dx = 9.7 * r * cos(a), dy = 0.9 * h * r * sin(a);
        const tone = i === 0 ? shade(iris, 0.32) : i < 3 ? shade(iris, 1.12 - 0.38 * sin(a)) : ink;
        return [x - s + dx, eyes + dy + dx * slope * s, z - s * dx * 0.23, tone];
      });
      oval([x - 4, eyes + 3.2, 118], [2.7, 2.7, 1.8], linen, angle, 5, 3);
      strand(lower, shade(warmth, 0.8), 0.8, 4);
    }, upper);
    const lift = [2, s * 2.3, 0, 1.4][expression], thick = beard ? 1.2 : expression === 1 ? 0.6 : -0.3;
    strand([[s * 18, 1632, 116, 0], [s * 25, 1633, 117, 3.8 + thick], [x, 1633 + lift, 115, 4.6 + thick],
      [s * 49, 1633 + lift, 111, 3.8 + thick], [s * 57, 1631 + lift, 108, 2.7], [s * 68, 1626, 101, 0]], brow, 0.66);

    const nostril = tint(ink, warmth, 0.45);
    strand([[s * 6, 1561, 128, 0], [s * 9, 1562, 130, 1.8], [s * 14, 1563, 126, 1.65], [s * 17, 1563, 123, 0]], nostril, 0.8, 4);
    if (freckles) for (const [dx, y, z] of [[41, 1577, 115], [52, 1581, 111], [60, 1572, 108]]) {
      oval([s * dx, y, z], [1.8, 1.9, 1.9], shade(warmth, 0.50), undefined, 5, 2);
    }
    if (mature) {
      strand([[s * 32, 1588, 112, 0], [s * 48, 1588, 111, 1.2], [s * 60, 1594, 105, 0]], shadow, 0.8, 4);
      strand([[s * 28, 1559, 114, 0], [s * 41, 1542, 109, 1.2], [s * 43, 1527, 104, 0]], shadow, 0.8, 4);
    }
    if (glasses) {
      const rim = new Color('#4d342e');
      const arc = Array.from({ length: 15 }, (_, i) => {
        const t = tau * i / 14;
        return [x + 31 * cos(t), eyes + 24 * sin(t), 128 - s * 5 * cos(t), 3.3];
      });
      strand(arc, rim, 1, 4);
      strand([[s * 67, eyes + 5, 123, 3], [s * 86, eyes + 7, 107, 3], [s * 108, eyes, 15, 3], [s * 104, eyes - 9, -17, 0]], rim);
      oval([s * 73, eyes + 5, 124], [4, 4, 4], brass, undefined, 5, 2);
    }
    if (beard || style === 6) {
      strand([[0, 1554, 117, 4], [s * 11, 1552, 118, 7.5], [s * 23, 1550, 116, 7],
        [s * 33, 1549, 111, 4], [s * 41, 1553, 108, 0]], brow);
    }
  }
  if (glasses) strand([[-12, 1608, 133, 3], [0, 1613, 134, 3.5], [12, 1608, 133, 3]], ink);

  // Shape the upper lip, smile and lower lip on the underlying jaw curve.
  const mouth = tint(ink, warmth, 0.15), lips = tint(shadow, new Color('#b65443'), 0.53);
  const smile = [8, 5, 7, 10][expression], width = [32, 27, 30, 35][expression];
  const parted = !beard && style !== 6 && (style === 2 || expression === 3);
  const glow = tint(lips, skin, 0.38);
  const lip = [[-8, -1, tint(shadow, skin, 0.62)], [-6, 2, glow], [-3, 1, lips], [-2, 1, mouth],
    [parted ? 2.4 : 1, 1.5, parted ? linen : mouth], [parted ? 4 : 2, 1, lips], [parted ? 6.4 : 5.2, 0, lips]];
  surface(lip.length, 10, (row, u) => {
    const d = 2 * u - 1;
    const [t, relief, c] = lip[row];
    const curl = smile * d * d + 1.4 * d;
    const bow = row === lip.length - 1 ? 1.6 * Math.cos(d * 3 * PI) : 0;
    return [d * width, 1534 + curl + (t - bow) * (1 - 0.99 * d * d), 118 - 7 * d * d + relief * (1 - d * d), c];
  }, false);
}

function hairdo({ surface, strand }, { style, chef, hair, apron, mature }) {
  const bob = !chef && (style === 1 || style === 5);
  const curly = !chef && (style === 3 || style === 7);
  const tied = style === 2 && !chef;
  const partSide = [0, 1, 6].includes(style) ? 1 : -1;
  const height = chef ? 1740 : curly ? style === 3 ? 1784 : 1765 : tied ? 1753 : style === 0 ? 1776 : 1763;
  const volume = chef ? 5 : tied ? 0 : curly ? style === 3 ? 21 : 13 : bob ? 15 : 4;
  const segments = chef ? 22 : curly ? 38 : tied ? 34 : 40;
  const levels = chef ? 9 : bob ? 15 : tied ? 12 : 13;
  const high = style === 4 ? 17 : style === 0 ? 10 : 0;
  const sweep = bob ? 0.16 : tied ? 0.55 : curly ? -0.24 : 0.32;
  const peak = d => Math.exp(-d * d);
  // Grow each column from its temple, fringe or nape up to the off-centre
  // crown. The broad swept locks, their part and their roots share one skin.
  surface(levels + 1, segments, (i, u) => {
    if (i === levels && u) return null;
    const t = Math.max(0, (i - 1) / (levels - 1));
    const root = tau * u - 0.22 * sin(tau * u);
    const a = root - partSide * sweep * sin(PI * t);
    const side = sin(a), front = cos(a), facing = Math.max(0, front);
    const d = side * partSide;
    const part = facing * peak((d - 0.42 + 0.3 * t) / 0.105);
    const temple = peak((front - 0.25) / 0.155);
    const fringe = 14 * part + facing * (high + 12 * d - 12 * peak((d + 0.25) / 0.3) - 5 * sin(5 * root));
    let edge = 1598 + 68 * front + 4 * sin(3 * root) + (chef ? 0 : fringe);
    if (bob) {
      const end = (style === 1 ? 1448 : 1495) + 17 * side + 9 * sin(6 * root) + 17 * front;
      edge = end + (edge - end) * blend(0.41, 0.68, front - 0.1 * d);
    } else if (curly) edge += 10 * sin(9 * root) + 5 * side;
    else edge -= 26 * temple;
    const top = Math.max(0, (1640 - edge) / (height - edge));
    const arch = t <= top ? t : top + (1 - top) * sin(PI / 2 * (t - top) / (1 - top));
    const y = edge + (height - edge) * arch;
    const fall = blend(0.65, 1, t);
    const crown = Math.sqrt(Math.max(0, 1 - (Math.max(0, y - 1640) / (height - 1640)) ** 2));
    const tuck = [0.8, chef ? 1.04 : 0.95, 1.01][i] ?? 1;
    const taper = bob ? 1 - 0.14 * (1 - blend(0, 0.16, t)) : 1 - 0.08 * (1 - blend(1530, 1610, y));
    const roll = t - 0.12 * d - 0.045 * sin(5 * d);
    const wave = peak((roll - 0.22) / 0.125) + 0.66 * peak((roll - 0.46) / 0.135) - 0.32 * peak((roll - 0.34) / 0.072);
    const fringeVolume = chef || curly ? 0 : facing * peak((d + 0.27) / 0.62);
    const lift = fringeVolume * (tied ? 10 : bob ? 14 : style === 4 ? 19 : 39) * (0.74 * wave + 0.47 * sin(PI * t));
    const comb = 8 * root + 1.2 * sin(3 * a) + 2.7 * t * partSide;
    const ripple = curly ? sin(10 * a - 6 * t) + 0.67 * sin(7 * a + 18 * t) + 0.6 * cos(6 * a + 31 * t) :
      (sin(comb) + 0.48 * sin(14 * root + 4 * t)) * (1 - 0.63 * fringeVolume);
    const mass = volume * (bob ? 1 : blend(-0.1, 0.25, t)) + lift - 5 * part;
    const radius = crown * tuck * taper;
    const thickness = mass + (curly ? 7.1 : bob ? 4.6 : 3.5) * ripple;
    const x = radius * side * (108 + thickness) - (tied || chef ? 6 : style === 4 ? 10 : 21) * partSide * fall;
    const z = radius * front * (124 + thickness) * (1 + 0.23 * side * side) - 2 - (tied ? 39 : 12) * fall;
    const gray = mature ? tint(hair, linen, 0.24 * abs(side) ** 6 * (1 - t)) : hair;
    const light = 0.9 + ripple * 0.21 - 0.45 * part + 0.56 * fringeVolume * wave + 0.21 * cos((t - 0.52) * 5);
    const tone = i < 2 ? 0.48 : 0.92 * light + 0.08;
    const relief = lift * 0.26 + (curly ? ripple * 4 * (1 - t) : 0);
    return [x, y + relief, z, shade(gray, tone)];
  });
  // Locks share a darker underside and a band of reflected light on the
  // crest. Reverse the sweep for partings on the opposite temple.
  function lock(path, thickness, light = 1, segments = 6) {
    // Bisect the control polygon with the midpoint Catmull–Rom mask.
    const points = [];
    const tuck = curly ? 14 : bob ? 13 : tied ? 8 : 10;
    for (let i = 0; i < path.length; i++) {
      const [x, y, z, r] = path[i];
      const p = [x * partSide, y, z - tuck * blend(65, 100, z), r];
      if (i) {
        const a = path[i - 2] ?? path[i - 1], b = path[i + 1] ?? path[i];
        const last = points[points.length - 1];
        points.push(p.map((v, j) => (last[j] + v) / 2 +
          ((path[i - 1][j] - a[j]) + (path[i][j] - b[j])) * (j ? 1 : partSide) / 16));
      }
      points.push(p);
    }
    strand(points, (i, u) => {
      const shine = sin(PI * i / (points.length - 1));
      return shade(hair, light * (0.77 + 0.29 * shine + 0.17 * sin(tau * u)));
    }, thickness, segments, 'lock');
  }
  if (chef) {
    const white = new Color('#fff8e7');
    const band = [[1657, 111], [1661, 120], [1667, 122], [1674, 121], [1719, 121], [1725, 117], [1734, 92]];
    surface(band.length, 20, (i, u) => [sin(tau * u) * band[i][1], band[i][0], cos(tau * u) * band[i][1] * 1.12, i < 3 ? apron : white]);
    const puff = [[1716, 101], [1727, 131], [1754, 148], [1794, 142], [1819, 119], [1833, 68], [1835, 0]];
    surface(puff.length, 30, (i, u) => {
      const [y, width] = puff[i];
      if (!width && u) return null;
      const a = tau * u, r = width * (1 + 0.066 * cos(10 * a));
      return [r * sin(a), y, r * cos(a) * 1.04 - 8, shade(white, i < 2 ? 0.7 : 0.94 + 0.12 * cos(10 * a))];
    });
  } else if (tied) {
    // A twisted bun flares above the band. The upper rings tuck back into
    // its centre instead of stacking intersecting spheres.
    const knot = [[1704, 29], [1719, 53], [1737, 53], [1739, 46], [1745, 62],
      [1762, 74], [1793, 72], [1816, 59], [1827, 37], [1826, 18], [1811, 0]];
    surface(knot.length, 16, (i, u) => {
      const [h, r] = knot[i];
      if (!r && u) return null;
      const a = u * tau + i * 0.17, twist = sin(a * 5 - i * 0.65);
      const radius = r * (1 + 0.052 * twist);
      const c = i < 3 ? apron : shade(hair, i === 3 ? 0.47 : 1 + 0.24 * twist);
      return [radius * sin(a) + (h - 1735) * 0.17, h + radius * 0.1 * cos(a), -81 + radius * cos(a) - (h - 1735) * 0.17, c];
    });
    lock([[22, 1709, 87, 0], [11, 1688, 110, 11], [-8, 1664, 130, 10],
      [-27, 1654, 132, 6], [-40, 1653, 124, 3], [-51, 1657, 116, 0]], 0.63);
    lock([[-78, 1664, 75, 0], [-92, 1638, 71, 9], [-86, 1612, 76, 6],
      [-89, 1597, 72, 3], [-81, 1588, 74, 0]], 0.6, 1.18, 5);
    lock([[78, 1672, 75, 0], [93, 1641, 67, 8], [91, 1614, 63, 4], [94, 1601, 63, 0]], 0.65, 1.1, 5);
  } else if (curly) {
    lock([[-3, 1718, 111, 0], [26, 1706, 126, 20], [47, 1684, 132, 22], [43, 1664, 133, 17],
      [26, 1658, 132, 11], [17, 1665, 130, 5], [23, 1674, 131, 0]], 0.9, 1.03);
    lock([[-59, 1705, 100, 0], [-49, 1688, 108, 18], [-65, 1661, 119, 20],
      [-78, 1648, 110, 12], [-68, 1638, 101, 6], [-56, 1647, 106, 0]], 0.92);
  } else if (bob) {
    lock([[-68, 1663, 102, 0], [-88, 1625, 99, 11], [-103, 1572, 88, 12],
      [-103, 1546, 82, 8], [-88, 1528, 86, 0]], 0.7);
    lock([[77, 1674, 89, 0], [90, 1638, 91, 13], [99, 1577, 89, 15], [98, 1546, 84, 12],
      [92, 1523, 87, 6], [84, 1512, 90, 0]], 0.6);
  } else if (style === 6) {
    lock([[29, 1692, 108, 0], [12, 1684, 137, 8], [-14, 1662, 152, 13],
      [-41, 1650, 141, 8], [-65, 1653, 111, 4], [-79, 1658, 84, 0]], 0.58);
    lock([[82, 1651, 67, 0], [93, 1633, 67, 8], [97, 1609, 51, 7], [96, 1590, 49, 0]], 0.7);
  }
}

function shirtBody({ surface }, { shirt, cut, broad, formal, staff }) {
  const trim = shade(shirt, 0.65), hood = !staff && cut === 2;
  const ease = staff ? 0 : (hood ? 27 : cut === 4 ? 17 : 0) + broad * 13;
  const hem = staff ? 946 : hood || formal ? 877 : 927 + (cut % 2) * 15;
  const rows = [
    [hem, 144, 94, trim], [hem + 5, staff ? 154 : 166, staff ? 109 : 117, trim],
    [hem + 26, staff ? 156 : 166, staff ? 109 : 117, trim], [hem + 32, staff ? 154 : 171, staff ? 109 : 120],
    [1020, 155, staff ? 101 : 116], [1046, 160, staff ? 107 : 119], [1073, 154, staff ? 102 : 114],
    ...(!staff && cut === 1 ? [[1118, 159, 116], [1121, 159, 116, linen], [1188, 171, 122, linen], [1191, 171, 122]] : []),
    [1210, 178, staff ? 116 : 123], [1288, 202, 125], [1326, 213, 122],
    [1355, 212, 115], [1383, 204, 96], [1402, 141, 75], [1416, 71, 65],
  ];
  surface(rows.length, 16, (i, u) => {
    const [y, width, depth, c = shirt] = rows[i];
    const a = tau * u, x = sin(a), z = cos(a);
    const extra = ease * (1 - blend(1090, 1340, y));
    const shape = 1 + 0.09 * sin(2 * a) ** 2;
    const fold = (1 - blend(hem, 1240, y)) * cos(6 * a + y / 67);
    const seam = abs(x) ** 11;
    const crease = i === 4 || i === 6 ? -0.13 : 0;
    const color = shade(c, 0.98 + fold * 0.12 + crease - seam * (0.24 - 0.16 * blend(1240, 1330, y)) - (i === rows.length - 1 ? 0.26 : 0));
    return [x * shape * (width + extra), y + fold * 9 - seam * 5,
      z * shape * (depth + extra * 0.75 + fold * 4), color, 'trunk'];
  });
}

// Dress both the short and long sleeves through the entire shoulder cap.
// Extra rings hold the outside of the elbow during the serving reach.
function sleeves({ surface }, { skin, shirt, formal, staff, broad, longSleeve }) {
  const trim = shade(shirt, 0.68);
  const cuff = staff || formal ? linen : shade(shirt, longSleeve ? 0.64 : 1.24);
  // One continuous surface from the hand pads to the shoulder. The final
  // column below lets the palm widen at the knuckles without adding depth.
  const palm = [
    [701, 350, 0, 33, skin], [707, 350, 29, 33, skin, 13],
    [715, 350, 39, 32, skin, 20], [737, 349, 41, 30, skin, 25],
    [771, 349, 39, 24, skin, 26], [804, 345, 32, 21, skin, 27], [825, 344, 34, 18, skin, 30],
  ];
  const arm = longSleeve ? [
    [843, 342, 36, 17, skin], [850, 341, 37, 17, trim], [854, 341, 46, 17, cuff], [894, 334, 49, 14, cuff],
    [899, 334, 48, 14, trim], [909, 333, 57, 14], [926, 331, 54, 13],
    [958, 325, 64, 10], [1003, 317, 67, 8], [1037, 310, 65, 5], [1062, 306, 69, 2],
    [1080, 302, 66, 1], [1103, 296, 68, 0], [1132, 287, 67, 1],
  ] : [
    [847, 341, 37, 17, skin], [891, 335, 43, 15, skin],
    [954, 324, 51, 10, skin], [991, 318, 55, 9, skin], [1027, 312, 55, 7, skin],
    [1052, 307, 53, 4, skin], [1070, 305, 54, 2, skin], [1094, 299, 57, 0, skin],
    [1120, 293, 58, 0, shade(skin, 0.76)], [1124, 291, 68, 0, shade(cuff, 0.47)],
    [1130, 290, 73, 0, cuff], [1156, 281, 73, 1, cuff], [1162, 280, 69, 1, trim],
  ];
  const rows = [...palm, ...arm, [1177, 277, 73, 0], [1216, 266, 74, 0], [1251, 255, 78, 0],
    [1287, 237, 81, 0], [1319, 218, 80, 0], [1350, 207, 74, 0],
    [1373, 195, 61, 0], [1387, 189, 50, 0], [1394, 175, 0, 0]];
  for (const s of sides) surface(rows.length, 10, (i, u) => {
    const [y, center, r, depth, c = shirt, pad] = rows[i];
    if (!r && u) return null;
    const a = tau * u, x = sin(a), z = cos(a), outside = s * x;
    const cloth = y > 1120 || (longSleeve && y >= 850);
    const crease = cloth ? (1 - blend(1160, 1310, y)) * sin(a * 3 + y / 41) : 0;
    const shape = r * (1 + 0.022 * crease + 0.023 * broad - 0.058 * blend(1070, 1230, y));
    const fold = crease * 0.09 - (longSleeve && [926, 1037, 1080].includes(y) ? 0.16 : 0);
    const shadow = 0.16 * Math.max(0, -outside) * blend(1040, 1250, y) * (1 - blend(1250, 1340, y));
    const hue = shade(c, 0.96 + fold - shadow + outside * 0.048);
    const drape = (y < 1250 ? 0.14 : -0.10) * r * outside * blend(810, 880, y);
    const thickness = pad ? pad * z - 6 * outside * (1 - blend(740, 820, y)) : z * shape * (cloth ? 1.04 : 1);
    return [s * (center - 5 * blend(1180, 1330, y)) + x * shape, y + drape + 5 * crease, depth + thickness, hue, 'sleeve'];
  });
}

function guestOutfit({ surface, oval, strand }, { shirt, cut, broad, formal }) {
  const trim = shade(shirt, 0.59);
  const hood = cut === 2, cardigan = cut === 4;
  const ease = (hood ? 27 : cardigan ? 17 : 0) + broad * 13;

  if (hood) {
    const hoodFold = [[1160, 74, 98], [1207, 132, 159], [1307, 172, 186], [1376, 152, 161],
      [1394, 128, 139], [1390, 112, 119], [1355, 96, 101]];
    surface(hoodFold.length, 12, (i, u) => {
      const [y, width, depth] = hoodFold[i], t = 2 * u - 1;
      return [-width * t, y - 19 * t * t, -depth + t * t * 137,
        shade(shirt, [0.55, 0.71, 0.91, 1, 1.21, 0.69, 0.4][i] - abs(t) * 0.17), 'trunk'];
    }, false);
    const pocket = [[939, 104], [964, 124], [1044, 98], [1073, 72], [1080, 66]];
    surface(pocket.length, 6, (i, u) => {
      const [y, w] = pocket[i], t = 2 * u - 1;
      return [w * t, y, 135 + ease * 0.76 - 24 * t * t, abs(t) === 1 || !i ? trim : shade(shirt, 1.11), 'trunk'];
    }, false);
    for (const s of sides) {
      const y = 1240 + s * 16;
      strand([[28 * s, 1390, 117, 4], [32 * s, 1330, 134, 4], [35 * s, 1290, 135, 4], [38 * s, y, 133, 4]], linen, 1, 4, 'trunk');
      strand([[38 * s, y + 7, 133, 5], [39 * s, y - 11, 132, 5], [39 * s, y - 14, 132, 0]], brass, 1, 4, 'trunk');
    }
  }
  if (cardigan) {
    surface(5, 4, (i, u) => {
      const [y, width, z] = [[975, 39, 135 + ease], [1080, 38, 128 + ease], [1240, 47, 132 + ease / 3],
        [1320, 63, 136], [1396, 85, 108]][i];
      const t = u * 2 - 1;
      return [t * width, y, z - 9 * t * t, abs(t) === 1 ? trim : linen, 'trunk'];
    }, false);
  }
  if (formal) {
    const lapel = [[1092, 6, 126], [1214, 40, 135], [1327, 75, 136], [1394, 85, 107]];
    surface(lapel.length, 6, (i, u) => {
      const [y, width, z] = lapel[i], t = 2 * u - 1;
      return [width * t, y, z - 9 * t * t + 3 * broad, abs(t) === 1 ? trim : linen, 'trunk'];
    }, false);
    const silk = new Color('#9b423a');
    strand([[0, 1135, 139, 0], [0, 1189, 142, 16], [0, 1345, 139, 10], [0, 1367, 130, 0]], silk, 0.32, 5, 'trunk');
    oval([0, 1368, 129], [16, 17, 10], silk, undefined, 7, 3, 'trunk');
    for (const s of sides) {
      const notch = [[1048, 3, 128, 3], [1250, 52, 137, 31], [1318, 86, 138, 38],
        [1321, 79, 138, 24], [1395, 105, 84, 24]];
      surface(notch.length, 2, (i, u) => {
        const [y, x, z, width] = notch[i], t = u * 2 - 1;
        return [s * x + t * width, y, z - t * s * width * 0.26 + 4 * broad, t === 0 ? shirt : trim, 'trunk'];
      }, false);
    }
    for (const y of [974, 1045]) oval([0, y, 128 + 9 * broad], [8, 8, 5], brass, undefined, 6, 3, 'trunk');
  }
  if (cut === 0 || cut === 3) {
    strand([[-173, 1352, -76, 0], [-147, 1345, -104, 3.5], [-75, 1338, -122, 3.5],
      [0, 1333, -124, 3.5], [75, 1338, -122, 3.5], [147, 1345, -104, 3.5],
      [173, 1352, -76, 0]], trim, 0.79, 4, 'trunk');
    const pocket = [[1150, 29, 119], [1170, 39, 125], [1241, 39, 129], [1247, 39, 130]];
    surface(pocket.length, 3, (i, u) => {
      const [y, half, z] = pocket[i], t = u * 2 - 1;
      return [73 + t * half, y, z - 11 * t * t - 11 * t + ease * 0.6, i === 3 ? linen : trim, 'trunk'];
    }, false);
    if (cut === 0) strand([[-17, 970, 119 + ease * 0.72, 3], [-17, 1043, 120 + ease * 0.72, 3],
      [-17, 1130, 122 + ease * 0.65, 3], [-17, 1220, 126 + ease * 0.3, 3], [-17, 1322, 127, 3],
      [-17, 1397, 102, 0]], trim, 0.57, 4, 'trunk');
    if (cut === 0) for (const [y, z] of [[1040, 118 + ease], [1130, 123 + ease / 2], [1220, 129], [1310, 134]]) {
      oval([0, y, z], [8, 8, 5], linen, undefined, 6, 3, 'trunk');
    }
  }
}

function fingertips({ surface, strand }, { skin }) {
  // Keep the support plane at 26 mm anterior to each palm. Knuckles and pads
  // follow the existing hand bone and curl into the plane towards the tips.
  const warm = tint(skin, new Color('#df7560'), 0.22);
  const nails = tint(skin, linen, 0.07);
  const digits = [[318, 657, 41, 10], [340, 649, 37, 10], [362, 658, 33, 9.3], [381, 674, 29, 8.5]];
  for (const s of sides) {
    const bone = s < 0 ? 'handL' : 'handR';
    for (const [x, tip, z, width] of digits) {
      surface(6, 6, (i, u) => {
        if (i === 0 && u) return null;
        const r = width * [0, 0.79, 0.92, 0.99, 1.09, 0.83][i];
        const center = 350 + (x - 350) * [1.21, 1.2, 1.17, 1.06, 0.90, 0.75][i];
        const y = [tip, tip + 4, tip + 15, tip + 33, 716, 744][i];
        const depth = z + [12, 9, 4, 0, -2, -5][i] + (x > 370 && i < 2 ? 6 : 0);
        const a = tau * u;
        const nail = i > 0 && i < 3 && cos(a) < -0.35;
        const color = nail ? nails : shade(i === 3 || i === 0 ? warm : skin, i === 4 ? 0.90 : 1);
        return [s * center + r * sin(a), y, depth + r * 1.16 * cos(a), color, bone];
      });
    }
    strand([[319 * s, 784, 41, 12], [301 * s, 762, 44, 15], [293 * s, 738, 47, 13],
      [293 * s, 721, 50, 10], [298 * s, 714, 52, 0]], warm, 0.90, 6, bone);
  }
}

function clothes(model, style) {
  const { surface, oval, strand } = model;
  const { staff, chef, shirt, apron, shoe, cut, formal } = style;
  const trim = staff ? apron : shade(shirt, 0.68);
  shirtBody(model, style);
  sleeves(model, style);
  function band(profile, c) {
    surface(profile.length, 14, (i, u) => {
      const [y, width, depth, rise = 0] = profile[i], a = u * tau;
      const shape = 1 + 0.09 * sin(a * 2) ** 2;
      return [sin(a) * width * shape, y + sin(a) ** 2 * rise, cos(a) * depth * shape, i === 0 ? shade(c, 0.68) : c, 'trunk'];
    });
  }
  for (const s of sides) {
    // A leather upper and contrasting welt follow the foot, above its tested sole.
    const welt = [[20, 46, 99, 57], [37, 54, 106, 57], [69, 51, 102, 57], [95, 42, 87, 57], [111, 35, 34, 10]];
    surface(welt.length, 10, (i, u) => {
      const [y, width, depth, toe] = welt[i], a = tau * u;
      const shape = 1 + 0.13 * sin(a * 2) ** 2;
      return [112 * s + sin(a) * shape * width, y + Math.max(0, cos(a)) ** 5 * 5, toe + cos(a) * shape * depth,
        i === 0 ? (staff ? ink : linen) : i === 1 ? shade(shoe, 0.48) : shoe, s < 0 ? 'footL' : 'footR'];
    });
  }
  if (!staff) {
    if (formal || cut === 0 || cut === 3) {
      const collar = formal ? linen : shade(shirt, 1.24);
      band([[1379, 95, 109, 25], [1392, 105, 114, 23], [1421, 91, 97, 8], [1442, 80, 80], [1441, 57, 57]], collar);
      for (const s of sides) {
        // Folded collar tips stand proud of the open shirt.
        const folds = [[1336, 71, 132, 1], [1363, 64, 135, 26], [1389, 62, 121, 46],
          [1407, 57, 113, 42], [1434, 56, 81, 24]];
        surface(folds.length, 2, (i, u) => {
          const [y, center, depth, half] = folds[i], t = 2 * u - 1;
          return [center * s + t * half, y + 5 * s * t, depth - half * 0.29 * t * s - 4 * t * t,
            shade(collar, t * s > 0 ? 0.73 : 1.13), 'trunk'];
        }, false);
      }
    } else if (cut === 2) {
      band([[1362, 98, 113, 31], [1376, 121, 121, 31], [1402, 114, 108, 16], [1425, 100, 92, 8],
        [1429, 96, 91], [1440, 82, 79], [1439, 67, 66]], trim);
    } else {
      band([[1384, 94, 111, 25], [1390, 93, 109, 25], [1413, 87, 94, 9], [1436, 86, 83], [1433, 60, 59]], trim);
    }
    return guestOutfit(model, style);
  }
  band([[1366, 79, 90, 42], [1377, 99, 112, 42], [1396, 98, 106, 28], [1425, 93, 88, 8],
    [1440, 86, 80], [1444, 76, 74], [1441, 58, 55]], apron);
  if (chef) {
    // Back yoke and a narrow front placket down the double-breasted tunic.
    const seam = shade(shirt, 0.74);
    strand([[-185, 1345, -76, 0], [-146, 1337, -104, 3.5], [-80, 1330, -123, 3.5],
      [0, 1324, -123, 3.5], [80, 1330, -123, 3.5], [146, 1337, -104, 3.5],
      [185, 1345, -76, 0]], seam, 0.79, 4, 'trunk');
    strand([[78, 1006, 104, 3.2], [78, 1117, 113, 3.2], [78, 1212, 116, 3.2],
      [78, 1300, 124, 3.2], [78, 1353, 115, 3.2], [58, 1385, 103, 0]], seam, 0.72, 4, 'trunk');
    for (const x of [-52, 52]) for (const [y, z] of [[1040, 107], [1120, 112], [1200, 117], [1280, 125], [1350, 116]]) {
      oval([x, y, z], [9, 9, 6], trim, undefined, 6, 3, 'trunk');
    }
  }
  band([[932, 145, 91], [939, 170, 127], [985, 168, 127], [1006, 173, 127], [1016, 136, 96]], apron);
  const hem = [[736, 172], [753, 173], [842, 175], [912, 161], [963, 127]];
  surface(hem.length, 10, (i, u) => {
    const [y, width] = hem[i], t = u * 2 - 1, fold = cos(3 * PI * t);
    const z = (i === 4 ? 99 : 120) - 49 * t * t + 4 * fold;
    return [t * width, y + 4 * fold, z, shade(apron, i === 0 ? 0.59 : 0.89 + 0.12 * fold), 'trunk'];
  }, false);
  // A bow over the waistband, with two fabric ends draping over the hips.
  const bow = shade(apron, 1.37);
  oval([0, 970, -139], [22, 20, 18], bow, undefined, 6, 3, 'trunk');
  for (const s of sides) {
    strand([[s * 10, 975, -138, 9], [s * 55, 989, -132, 18], [s * 78, 980, -129, 19],
      [s * 56, 962, -141, 15], [s * 12, 964, -141, 8]], bow, 0.56, 4, 'trunk');
    const tail = [[839 + s * 20, 47, -120], [897, 52, -123], [934, 32, -136], [968, 12, -143]];
    surface(tail.length, 2, (i, u) => {
      const [y, x, z] = tail[i], t = 1 - 2 * u;
      return [s * x + 16 * t, y + t * 5, z + t * t * 5 + 4 * t, t * s < 0 ? apron : bow, 'trunk'];
    }, false);
  }
  if (!chef) {
    const bib = [[981, 139, 117], [1040, 139, 118], [1120, 120, 120], [1230, 107, 126], [1294, 112, 132]];
    surface(bib.length, 8, (i, u) => {
      const [y, width, depth] = bib[i], t = 2 * u - 1;
      return [width * t, y, depth - t * t * (i < 3 ? 28 : 8), shade(apron, i === 4 ? 1.25 : 0.96 + 0.12 * cos(3 * PI * t)), 'trunk'];
    }, false);
    for (const s of sides) {
      // Centreline sampled on the Blender shoulder in the bind pose. The
      // strap slopes down toward the outside of the shoulder on each side.
      const strap = [[1272, 88, 125], [1320, 96, 127], [1350, 105, 120], [1375, 111, 108], [1388, 118, 94],
        [1399, 126, 68], [1408, 128, 32], [1412, 130, 0], [1408, 128, -32], [1399, 126, -68], [1388, 118, -94],
        [1375, 111, -108], [1350, 105, -120], [1320, 96, -127], [1288, 86, -125], [1210, 68, -119], [1147, 49, -116], [998, 12, -114]];
      surface(strap.length, 2, (i, u) => {
        const [y, x, z] = strap[i];
        const t = 2 * u - 1, seam = abs(t) * 0.7 + s * t * 2.7;
        return [s * x + t * 17, y - (y > 1380 ? seam : 0), z - (abs(z) > 65 ? Math.sign(z) * seam : 0), apron, 'trunk'];
      }, false);
      oval([s * 88, 1278, 129], [7, 7, 5], brass, undefined, 6, 3, 'trunk');
    }
    const pocket = [[1045, 40, 122], [1062, 58, 122], [1126, 58, 125], [1136, 58, 125]];
    surface(pocket.length, 4, (i, u) => {
      const [y, width, z] = pocket[i], t = 2 * u - 1;
      const tone = i === 3 ? 1.68 : abs(t) === 1 || !i ? 0.65 : 1.09;
      return [width * t, y + 3 * t, z - 5 * t * t, shade(apron, tone), 'trunk'];
    }, false);
    oval([0, 1380, 117], [26, 23, 16], shade(apron, 1.3), undefined, 7, 4, 'trunk');
    strand([[0, 1376, 119, 12], [15, 1347, 126, 17], [49, 1328, 126, 0]], apron, 0.46, 5, 'trunk');
    strand([[0, 1376, 119, 12], [-13, 1343, 127, 16], [-14, 1314, 128, 0]], shade(apron, 0.85), 0.46, 5, 'trunk');
  }
}

export function dressCharacter(template, data, isStaff) {
  const style = styleFor(data, isStaff);
  const model = tailor(template, style);
  sculptFace(model, style);
  hairdo(model, style);
  clothes(model, style);
  fingertips(model, style);
  return model.finish();
}
