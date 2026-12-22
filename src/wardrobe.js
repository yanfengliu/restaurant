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

  function vertex(x, y, z, c, joint = 'head', eyelid = 0) {
    const index = positions.length / 3;
    positions.push(x / 1000, y / 1000, z / 1000);
    colors.push(c.r, c.g, c.b);
    normals.push(0, 0, 0);
    blink.push(0, eyelid, 0);
    let a = joint, b = 'root', w = 0;
    if (joint === 'trunk') {
      // Match the garment support loops in scripts/build-character.py.
      if (y < 925) { a = 'pelvis'; b = x < 0 ? 'thighL' : 'thighR'; w = (1 - blend(755, 925, y)) * blend(0, 55, abs(x)); }
      else if (y < 1150) { a = 'pelvis'; b = 'spine'; w = blend(990, 1100, y); }
      else if (y < 1360) { a = 'spine'; b = 'chest'; w = blend(1150, 1300, y); }
      else { a = 'chest'; b = 'neck'; w = blend(1360, 1440, y); }
    } else if (joint === 'sleeve') {
      const side = x < 0 ? 'L' : 'R';
      if (y >= 1135) { a = 'chest'; b = 'upperArm' + side; w = blend(175, 255, abs(x)); }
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
    const rotation = new Euler(...angles);
    surface(rings + 1, segments, (row, u) => {
      if ((row === 0 || row === rings) && u) return null;
      const a = tau * u, h = PI * (row / rings - 0.5);
      const p = new Vector3(radii[0] * sin(a) * cos(h), radii[1] * sin(h), radii[2] * cos(a) * cos(h)).applyEuler(rotation);
      return [p.x + center[0], p.y + center[1], p.z + center[2], c, joint];
    });
  }

  // Sweep a tapered section through the control points. The last coordinate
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
      return [px + x.x * a + y.x * b, py + x.y * a + y.y * b, pz + x.z * a + y.z * b, c, joint, eyelid];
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
    return mesh;
  }
  return { surface, oval, strand, eye, finish };
}

function sculptFace({ surface, oval, strand, eye }, { skin, hair, style, beard, glasses, earrings, broad, expression, iris, freckles, mature }) {
  const warmth = tint(skin, new Color('#d44f4d'), 0.43);
  const shadow = shade(skin, 0.72), brow = tint(hair, ink, 0.35);
  // The fuller cheek, jaw and forehead surround the original Blender head.
  // Round the sides away from the front plane so features read in profile.
  const profile = [
    [1462, 35, 31, 39], [1475, 49, 83, 55], [1488, 61 + broad * 6, 104, 65],
    [1508, 78 + broad * 7, 111, 85], [1533, 90 + broad * 5, 115, 97],
    [1552, 97, 114, 106], [1564, 101, 114, 110, 17], [1574, 102, 115, 112, 24 + 3 * broad],
    [1585, 103, 115, 115, 19], [1606, 103, 113, 117, 7], [1635, 103, 116, 118], [1665, 100, 112, 114],
    [1700, 83, 92, 98], [1722, 52, 59, 64], [1737, 0, 0, 0],
  ];
  surface(profile.length, 24, (i, u) => {
    const [y, width, front, back, height = 0] = profile[i];
    if (width === 0 && u) return null;
    // Concentrate loops around the nose, then widen over the cheeks.
    const a = tau * u - sin(tau * u) * 0.53;
    const x = sin(a), z = cos(a);
    const nose = z > 0 ? 1 - blend(0, 0.24, abs(x)) : 0;
    const cheek = 1 - Math.min(1, abs(y - 1575) / 30 + abs(abs(x) - 0.59) * 1.7);
    const skinColor = z > 0 ? tint(skin, warmth, cheek + nose * height / 52) : skin;
    const beardLine = 1502 + 106 * (1 - Math.max(z, 0) ** 0.8);
    const c = beard ? tint(brow, skinColor, blend(beardLine - 24, beardLine + 18, y)) : skinColor;
    return [x * width, y, z * (z > 0 ? front * (1 + 0.34 * x * x) : back) + nose * height, y <= 1478 ? shade(c, 0.72) : c];
  });
  const eyes = 1605, eyeSpacing = 39 + 2 * broad;
  for (const s of sides) {
    oval([103 * s, 1584, -5], [17, 27, 19], skin, [0.12, 0, -s * 0.22]);
    oval([111 * s, 1586, 6], [7, 16, 8], tint(shadow, warmth, 0.55));
    if (earrings) oval([108 * s, 1561, 7], [6, 7, 6], brass, undefined, 6, 3);
    const x = s * eyeSpacing;
    const slope = [0.18, -0.05, 0, 0.08][expression];
    const angle = [0, s * 0.2, slope * s];
    const h = [12, 10, 9, 13][expression];
    eye(x, () => {
      oval([x, eyes, 109], [18, h, 5.5], new Color('#ffebd6'), angle, 8, 4);
      oval([x - s, eyes + 1, 112], [10.5, h, 4], iris, angle, 8, 4);
      oval([x - s, eyes + 2, 115], [7.2, h * 0.72, 2.4], ink, angle, 7, 3);
      oval([x - 4, eyes + 5, 117.4], [3.1, 3.1, 1.4], linen, angle, 6, 3);
    }, [[s * 20, 1604 - 18 * slope, 112, 0], [s * 26, 1600 + h - 13 * slope, 115, 1.6], [s * 32, 1603 + h - 7 * slope, 115, 2.2],
      [x, 1604 + h, 114, 2.8], [s * 49, 1603 + h + 9 * slope, 111, 2.6], [s * 56, 1599 + h + 16 * slope, 108, 2.2], [s * 62, 1604 + 21 * slope, 104, 0]]);
    const lift = [4, s * 3, 0, 7][expression], thick = beard ? 1.5 : expression === 1 ? 0.8 : -0.6;
    strand([[s * 19, 1630, 114, 0], [s * 25, 1633, 116, 3.8 + thick], [x, 1636 + lift, 112, 4.8 + thick],
      [s * 51, 1637 + lift, 109, 4 + thick], [s * 59, 1635 + lift, 106, 2.7], [s * 68, 1629, 100, 0]], brow);
    if (freckles) for (const [dx, y, z] of [[42, 1577, 111], [54, 1581, 107], [60, 1571, 105]]) {
      oval([s * dx, y, z], [2.3, 2.3, 2.2], shade(warmth, 0.55), undefined, 5, 2);
    }
    if (mature) {
      strand([[s * 32, 1588, 112, 0], [s * 48, 1588, 110, 1.6], [s * 60, 1594, 105, 0]], shadow, 0.8, 4);
      strand([[s * 28, 1559, 114, 0], [s * 41, 1542, 110, 1.4], [s * 43, 1527, 108, 0]], shadow, 0.8, 4);
    }
    if (glasses) {
      const rim = new Color('#4d342e');
      const arc = Array.from({ length: 15 }, (_, i) => {
        const t = tau * i / 14;
        return [x + 31 * cos(t), eyes + 24 * sin(t), 127 - s * 5 * cos(t), 3.6];
      });
      strand(arc, rim, 1, 4);
      strand([[s * 67, eyes + 5, 122, 3], [s * 86, eyes + 7, 107, 3], [s * 108, eyes, 15, 3], [s * 104, eyes - 9, -17, 0]], rim);
      oval([s * 73, eyes + 5, 123], [4, 4, 4], brass, undefined, 5, 3);
    }
    if (beard || style === 6) {
      strand([[0, 1553, 115, 5], [s * 11, 1551, 117, 8], [s * 24, 1548, 116, 8],
        [s * 34, 1547, 113, 5], [s * 42, 1551, 110, 0]], brow);
    }
  }
  if (glasses) strand([[-12, 1608, 132, 3], [0, 1613, 133, 3.5], [12, 1608, 132, 3]], ink);
  const lip = tint(ink, warmth, 0.1), corner = [1541, 1536, 1535, 1543][expression];
  const width = [32, 24, 31, 37][expression], floor = [1528, 1531, 1530, 1526][expression];
  strand([[-width, corner, 112, 0], [-width * 0.6, floor + 3, 115, 2], [-6, floor, 116, 2.8],
    [6, floor, 116, 2.8], [width * 0.6, floor + 3, 115, 2], [width, 1539, 112, 0]], lip);
  strand([[-16, floor - 4, 114, 0], [0, floor - 6, 115, 2.6], [16, floor - 4, 114, 0]], tint(shadow, warmth, 0.72));
}

function hairdo({ surface, oval, strand }, { style, chef, hair, apron, mature }) {
  const low = shade(hair, 0.62), light = shade(hair, 1.23);
  // Sweep the hairline from temples to nape. The back and sides are sculpted
  // too, since the player can orbit or look straight down.
  const bob = style === 1 || style === 5;
  surface(9, 20, (row, u) => {
    const a = tau * u, x = sin(a), z = cos(a);
    const hairline = 1594 + (z < 0 ? 56 : 75) * z + 8 * x + 6 * sin(a * 3);
    const y = [hairline - 3, hairline, hairline + 18, 1665 + 34 * z, 1710, 1728, 1740, 1748, 1751][row];
    const width = [91, 106, 109, 114, 98, 79, 54, 30, 0][row];
    const depth = [91, 115, 121, 134, 117, 95, 66, 38, 0][row];
    if (!width && u) return null;
    const sheen = 0.14 * sin(8 * a + y * 0.009);
    const temples = mature && row < 3 ? tint(hair, linen, 0.28 * abs(x) ** 5) : hair;
    return [x * width, y, z * depth - 4, shade(row < 2 && !mature ? low : temples, 1 + sheen)];
  });
  if (chef) {
    const white = new Color('#fff8e7');
    const band = [[1657, 109], [1661, 120], [1667, 122], [1674, 121], [1719, 121], [1725, 117], [1734, 92]];
    surface(band.length, 20, (i, u) => [sin(tau * u) * band[i][1], band[i][0], cos(tau * u) * band[i][1] * 1.12, i < 3 ? apron : white]);
    const puff = [[1716, 101], [1727, 131], [1754, 148], [1794, 142], [1819, 119], [1833, 68], [1835, 0]];
    surface(puff.length, 30, (i, u) => {
      const [y, width] = puff[i];
      if (!width && u) return null;
      const a = tau * u, r = width * (1 + 0.066 * cos(10 * a));
      return [r * sin(a), y, r * cos(a) * 1.04 - 8, shade(white, i < 2 ? 0.7 : 0.94 + 0.12 * cos(10 * a))];
    });
    return;
  }
  if (style === 3 || style === 7) {
    // Sculpt the overall crown first. Smaller locks break up the silhouette
    // and fall over the temples at irregular intervals.
    const short = style === 7, size = short ? 0.77 : 1;
    surface(8, 24, (row, u) => {
      const a = tau * u, ripple = sin(a * 7 + row * 0.9) + 0.7 * sin(a * 4 - row * 1.5);
      const r = [86, 110, 122, 122, 109, 84, 48, 0][row];
      if (!r && u) return null;
      const w = r * (1 + 0.09 * size + 0.052 * ripple);
      const y = 1606 + size * [-25, 4, 38, 75, 119, 153, 176, 182][row];
      const rim = (1 - row / 7) * (71 * cos(a) + 17 * sin(a));
      return [w * sin(a), y + rim + 6 * ripple, w * cos(a) * 1.11 - 4, shade(hair, 0.91 + 0.2 * ripple)];
    });
    for (let i = 0; i < 14; i++) {
      const a = tau * i / 14 + 0.08 * sin(i * 3), r = 115 - 15 * sin(5 * a);
      const h = 1647 + 42 * cos(a) + 17 * sin(a) + 13 * cos(3 * a);
      const radius = (34 + 9 * sin(3 * a) + 8 * cos(8 * a)) * size;
      oval([sin(a) * r, h, cos(a) * r * 1.12 - 6], [radius, radius * 1.16, radius], i % 3 ? hair : light, [0, a, 0.3], 7, 3);
    }
    if (!short) strand([[-31, 1712, 94, 10], [-52, 1682, 112, 24], [-35, 1661, 122, 18],
      [-13, 1658, 120, 12], [-9, 1666, 121, 7], [-14, 1670, 121, 0]], light, 0.87, 6);
    return;
  }
  if (bob) {
    const length = style === 1 ? 1437 : 1492;
    for (let i = 0; i <= 8; i++) {
      const a = 1.16 + (PI - 1.16) * i / 4;
      const x = sin(a), z = cos(a), bottom = length + 34 * z + 18 * x + 7 * sin(3 * a);
      strand([[x * 40, 1723, z * 42, 8], [x * 85, 1680, z * 102, 40],
        [x * 99, 1587, z * 113, 41], [x * 104, bottom + 45, z * 115 - 6, 34],
        [x * 96, bottom + 12, z * 103 - 18, 24], [x * 76, bottom, z * 85 - 25, 0]], i % 2 ? hair : light, 0.85, 6);
    }
  }
  if (style === 2) {
    oval([0, 1732, -92], [61, 39, 58], apron, undefined, 10);
    oval([0, 1777, -108], [73, 63, 71], hair, [0, 0, 0.31], 12, 6);
    for (const s of sides) {
      strand([[0, 1728, -140, 8], [s * 52, 1747, -128, 26], [s * 56, 1787, -90, 26],
        [s * 35, 1817, -81, 23], [-s * 6, 1821, -82, 15], [-s * 51, 1792, -86, 0]], light, 1, 7);
      strand([[s * 89, 1667, 53, 8], [s * 96, 1643, 60, 13], [s * 91, 1617, 70, 9],
        [s * 96, 1590, 61, 5], [s * 92, 1576, 59, 0]], hair, 0.66, 5);
    }
  }
  // A raised part, a swept wave and a loose forelock, visible from above.
  const s = [0, 1, 6].includes(style) ? 1 : -1;
  const lift = style === 0 ? 24 : style === 4 ? 10 : 0;
  strand([[s * 46, 1688, 77, 9], [s * 28, 1710 + lift, 78, 28], [0, 1719 + lift, 78, 39],
    [-s * 47, 1713 + lift, 70, 45], [-s * 81, 1687, 59, 38], [-s * 100, 1644, 37, 24],
    [-s * 105, 1590, 19, 0]], hair, 1.53, 9);
  strand([[s * 51, 1682, 85, 5], [s * 21, 1694 + lift, 114, 23], [-s * 21, 1688 + lift, 122, 26],
    [-s * 66, 1678, 98, 21], [-s * 93, 1650, 72, 12], [-s * 102, 1612, 37, 0]], light, 0.92, 7);
  strand([[s * 32, 1702, 68, 7], [s * 62, 1698, 76, 25], [s * 83, 1675, 65, 27],
    [s * 99, 1642, 42, 19], [s * 103, 1592, 25, 0]], hair, 1.24, 7);
}

function guestOutfit({ surface, oval, strand }, { shirt, cut, broad, longSleeve, formal }) {
  const trim = shade(shirt, 0.59);
  const stripe = cut === 1, hood = cut === 2, cardigan = cut === 4;
  const ease = (hood ? 27 : cardigan ? 17 : 0) + broad * 13;
  const hem = hood || formal ? 877 : 927 + (cut % 2) * 15;
  // Build continuous rows for ribbing and colour breaks so the bands bend
  // with the garment in seated as well as standing poses.
  const rows = [
    [hem, 140, 90, trim], [hem + 4, 166, 117, trim], [hem + 29, 166, 117, trim],
    [hem + 33, 171, 120, shirt], [1050, 156, 117, shirt],
    ...(stripe ? [[1118, 157, 116, shirt], [1121, 157, 116, linen], [1188, 164, 122, linen], [1191, 164, 122, shirt]] : []),
    [1240, 179, 126, shirt], [1324, 194, 130, shirt], [1384, 154, 98, shirt], [1401, 81, 78, shirt],
  ];
  surface(rows.length, 14, (i, u) => {
    const [y, w, d, c] = rows[i], a = tau * u, x = sin(a), z = cos(a);
    const extra = (1 - blend(1090, 1340, y)) * ease;
    const shape = 1 + 0.085 * sin(2 * a) ** 2;
    const fold = (1 - blend(hem, 1250, y)) * cos(7 * a + y / 145);
    return [x * shape * (w + extra), y + fold * 3, z * shape * (d + extra * 0.76),
      shade(c, 0.96 + fold * 0.09 - abs(x) ** 6 * 0.13), 'trunk'];
  });
  if (longSleeve) for (const s of sides) {
    const sleeve = [[865, 338, 34], [870, 338, 49], [918, 329, 52], [935, 328, 60],
      [1008, 317, 64], [1070, 305, 69], [1136, 288, 69], [1225, 263, 69], [1252, 253, 55]];
    surface(sleeve.length, 8, (i, u) => {
      const [y, x, r] = sleeve[i];
      const color = i < 3 ? formal ? linen : trim : i === 5 ? shade(shirt, 0.92) : shirt;
      return [s * x + sin(tau * u) * r, y, cos(tau * u) * r + (1250 - y) * 0.045, color, 'sleeve'];
    });
  }
  if (hood) {
    oval([0, 1340, -105], [182, 118, 85], trim, [-0.31, 0, 0], 12, 5, 'chest');
    for (const s of sides) strand([[28 * s, 1390, 107, 4], [32 * s, 1330, 134, 4], [38 * s, 1240 + s * 16, 132, 4]], linen, 1, 4, 'trunk');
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
    const pocket = [[1150, 29, 119], [1170, 39, 125], [1241, 39, 129], [1247, 39, 130]];
    surface(pocket.length, 3, (i, u) => {
      const [y, half, z] = pocket[i], t = u * 2 - 1;
      return [73 + t * half, y, z - 11 * t * t - 11 * t + ease * 0.6, i === 3 ? linen : trim, 'trunk'];
    }, false);
    if (cut === 0) for (const [y, z] of [[1040, 118 + ease], [1130, 123 + ease / 2], [1220, 129], [1310, 134]]) {
      oval([0, y, z], [8, 8, 5], linen, undefined, 6, 3, 'trunk');
    }
  }
}

function fingertips({ surface }, { skin }) {
  // Continue the sculpted palms with four tapered tips. Keep the existing
  // thumbs, hand pivots and the broad support under the carried plate.
  const digits = [[329, 691, 34], [345, 685, 32], [361, 689, 29], [375, 698, 25]];
  const warm = tint(skin, new Color('#df7560'), 0.17);
  for (const side of sides) for (const [x, tip, z] of digits) {
    surface(4, 5, (i, u) => {
      if (i === 0 && u) return null;
      const r = [0, 7, 8.4, 6.5][i], center = i === 3 ? 353 + (x - 353) * 0.78 : x;
      return [side * center + r * sin(tau * u), [tip, tip + 6, 713, 734][i],
        z + [5, 4, 0, 0][i] + r * cos(tau * u), i < 2 ? warm : skin, side < 0 ? 'handL' : 'handR'];
    });
  }
}

function clothes(model, style) {
  const { surface, oval, strand } = model;
  const { staff, chef, shirt, apron, cut, shoe } = style;
  const trim = staff ? apron : shade(shirt, 0.68);
  const cuff = staff ? linen : shade(shirt, 1.18);
  function band(profile, c) {
    surface(profile.length, 14, (i, u) => {
      const [y, width, depth, rise = 0] = profile[i], a = u * tau;
      const shape = 1 + 0.09 * sin(a * 2) ** 2;
      return [sin(a) * width * shape, y + sin(a) ** 2 * rise, cos(a) * depth * shape, i === 0 ? shade(c, 0.68) : c, 'trunk'];
    });
  }
  for (const s of sides) {
    const rolled = [[1131, 42], [1133, 62], [1161, 64], [1168, 54]];
    if (!style.longSleeve) surface(rolled.length, 10, (i, u) => {
      const [y, radius] = rolled[i];
      return [s * (289 - (y - 1135) * 0.32) + sin(u * tau) * radius, y, cos(u * tau) * radius + 1,
        i === 0 ? trim : i === 3 ? shade(cuff, 0.84) : cuff, 'sleeve'];
    });
    // A leather upper and contrasting welt follow the foot, above its tested sole.
    const welt = [[20, 46, 99, 57], [37, 54, 106, 57], [69, 51, 102, 57], [95, 42, 87, 57], [111, 35, 34, 10]];
    surface(welt.length, 10, (i, u) => {
      const [y, width, depth, toe] = welt[i], a = tau * u;
      const shape = 1 + 0.13 * sin(a * 2) ** 2;
      return [112 * s + sin(a) * shape * width, y + Math.max(0, cos(a)) ** 5 * 5, toe + cos(a) * shape * depth,
        i === 0 ? (staff ? ink : linen) : i === 1 ? shade(shoe, 0.48) : shoe, s < 0 ? 'footL' : 'footR'];
    });
  }
  band([[1366, 79, 90, 42], [1377, 99, 112, 42], [1396, 98, 106, 28], [1425, 93, 88, 8],
    [1437, 77, 77], [1439, 51, 46]], style.formal ? linen : trim);
  if (!staff) return guestOutfit(model, style);
  if (chef) {
    for (const x of [-52, 52]) for (const [y, z] of [[1040, 88], [1120, 94], [1200, 102], [1280, 106], [1350, 101]]) {
      oval([x, y, z], [9, 9, 6], trim, undefined, 6, 3, 'trunk');
    }
  }
  band([[936, 138, 91], [938, 164, 127], [1002, 154, 121], [1012, 121, 89]], apron);
  const hem = [[736, 172], [753, 173], [842, 175], [912, 161], [963, 127]];
  surface(hem.length, 10, (i, u) => {
    const [y, width] = hem[i], t = u * 2 - 1, fold = cos(3 * PI * t);
    const z = (i === 4 ? 99 : 120) - 49 * t * t + 4 * fold;
    return [t * width, y + 4 * fold, z, shade(apron, i === 0 ? 0.59 : 0.89 + 0.12 * fold), 'trunk'];
  }, false);
  for (const s of sides) {
    strand([[0, 963, -111, 13], [s * 49, 979, -121, 20], [s * 72, 948, -121, 18],
      [s * 33, 930, -120, 9], [s * 22, 859, -117, 0]], shade(apron, 1.12), 0.58, 5, 'trunk');
  }
  if (!chef) {
    const bib = [[981, 131, 114], [1040, 126, 110], [1120, 109, 112], [1230, 99, 118], [1294, 104, 122]];
    surface(bib.length, 8, (i, u) => {
      const [y, width, depth] = bib[i], t = 2 * u - 1;
      return [width * t, y, depth - t * t * (i < 3 ? 35 : 12), shade(apron, i === 4 ? 1.25 : 0.96 + 0.12 * cos(3 * PI * t)), 'trunk'];
    }, false);
    for (const s of sides) {
      // Centreline sampled on the Blender shoulder in the bind pose. The
      // strap slopes down toward the outside of the shoulder on each side.
      const strap = [[1272, 84, 110], [1320, 96, 106], [1350, 105, 94], [1375, 111, 84], [1388, 118, 73],
        [1393, 126, 50], [1400, 128, 25], [1407, 130, 0], [1400, 128, -25], [1393, 126, -50], [1388, 118, -74],
        [1375, 111, -84], [1350, 105, -94], [1320, 96, -107], [1210, 68, -99], [1147, 49, -98], [998, 12, -112]];
      surface(strap.length, 2, (i, u) => {
        const [y, x, z] = strap[i];
        const t = 2 * u - 1, seam = abs(t) + s * t * 4.5;
        return [s * x + t * 16, y - (y > 1380 ? seam : 0), z - (abs(z) > 65 ? Math.sign(z) * seam : 0), apron, 'trunk'];
      }, false);
      oval([s * 85, 1278, 115], [7, 7, 5], brass, undefined, 6, 3, 'trunk');
    }
    oval([0, 1380, 109], [26, 23, 16], shade(apron, 1.3), undefined, 7, 4, 'trunk');
    strand([[0, 1376, 110, 12], [15, 1347, 115, 17], [49, 1328, 112, 0]], apron, 0.46, 5, 'trunk');
    strand([[0, 1376, 110, 12], [-13, 1343, 116, 16], [-14, 1314, 111, 0]], shade(apron, 0.85), 0.46, 5, 'trunk');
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
