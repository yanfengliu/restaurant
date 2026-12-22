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

// One standard material across the entire skinned mesh. In addition to the
// two physical finish parameters, z is positive along a lock of hair and
// negative over shaved skin. Detail follows the bind pose even during a bite.
export function configureCharacterMaterial(material) {
  material.onBeforeCompile = shader => {
    const channels = 'varying vec3 vFinish;\nvarying vec3 vRest;\n';
    shader.vertexShader = 'attribute vec3 finish;\n' + channels + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vFinish = finish;
       vRest = position * 1000.0;`,
    );
    shader.fragmentShader = channels + shader.fragmentShader.replace(
      '#include <metalnessmap_fragment>',
      `#include <metalnessmap_fragment>
       roughnessFactor = vFinish.x;
       metalnessFactor = vFinish.y;

       // Suppress detail below the pixel footprint, including the UV seam.
       float lock = vFinish.z;
       float span = fwidth(lock);
       float pixel = length(fwidth(vRest));
       if (lock > 0.0 && span < 7.0) {
         float wave = sin(0.48 * lock + 1.33 * sin(lock * 0.13 + vRest.y * 0.032));
         float strand = sin(4.2 * lock + 1.7 * wave + 1.53 * sin(lock * 1.6));
         float variation = 0.094 * wave * (1.0 - smoothstep(1.0, 7.0, span))
                         + 0.18 * strand * (1.0 - smoothstep(0.3, 1.8, span));
         diffuseColor.rgb *= 1.0 + variation;
         roughnessFactor -= 0.13 * variation;
       } else if (lock < 0.0 && pixel < 3.0) {
         // Stagger very short hairs over the jaw rather than painting a stripe.
         vec2 stubble = vec2(atan(vRest.x, vRest.z) * 76.0, vRest.y) * 0.51;
         vec2 cell = floor(stubble);
         vec3 h = fract(cell.xyx * vec3(0.123, 0.157, 0.221));
         h += dot(h, h.yzx + 18.28);
         vec2 jitter = 0.54 * (fract((h.xx + h.yz) * h.zy) - 0.5);
         float root = length(fract(stubble) - 0.5 + jitter);
         float mask = 1.0 - smoothstep(0.15, 0.37, root);
         diffuseColor.rgb *= 1.0 + 0.52 * mask * lock * (1.0 - smoothstep(0.6, 3.0, pixel));
       }`,
    );
  };
  return material;
}

function tailor(template, style) {
  const mesh = { colors: [], blink: new Array(template.positions.length).fill(0) };
  for (const name of ['positions', 'normals', 'indices', 'skinIndex', 'skinWeight']) mesh[name] = template[name].slice();
  const { positions, normals, indices, skinIndex, skinWeight, colors, blink } = mesh;
  const finishData = [], jaw = new Array(positions.length).fill(0);
  let rough = 0.57, scalp = false;
  // Locks and hat are fitted to the new skull as one piece in bind space.
  function setScalp(on) { scalp = on; }
  function roughness(value) { rough = value; }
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
    finishData.push(c === style.skin ? 0.6 : c === style.shoe ? 0.48 : 0.85, 0, 0);
  }

  const shoulders = [], locks = [], cheeks = [];
  function vertex(x, y, z, c, joint = 'head', eyelid = 0, motion, detail = 0, polish = rough) {
    const index = positions.length / 3;
    if (scalp) {
      x *= 0.868; z *= 0.884;
      y = 1610 + 0.935 * (y - 1610);
    }
    positions.push(x / 1000, y / 1000, z / 1000);
    colors.push(c.r, c.g, c.b);
    normals.push(0, 0, 0);
    blink.push(0, eyelid, 0);
    if (motion) jaw.push(motion[0] / 1000, motion[1] / 1000, motion[2] / 1000);
    else jaw.push(0, 0, 0);
    const arm = joint === 'sleeve' && y < (style.longSleeve ? 850 : 1122);
    const hand = joint === 'handL' || joint === 'handR';
    if (c === brass) finishData.push(0.27, 0.79, 0);
    else finishData.push(arm || hand ? 0.6 : polish, 0, detail);
    let a = joint, b = 'root', w = 0;
    if ((joint === 'trunk' || joint === 'sleeve') && y > 1240 && abs(x) > 147 && abs(x) < 261) shoulders.push(index);
    if (joint === 'face') {
      a = 'head'; cheeks.push(index);
    } else if (joint === 'lock') {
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
      return [px + x.x * a + y.x * b, py + x.y * a + y.y * b, pz + x.z * a + y.z * b,
        color, joint, eyelid, undefined, joint === 'lock' ? 5 + 44 * u : 0];
    });
  }

  // Collapse the cornea and lower waterline behind the moving upper lid.
  // The smile and the blink occupy disjoint parts of the skinned surface.
  function eye(x, width, closed, draw) {
    const start = positions.length;
    draw();
    for (let i = start; i < positions.length; i += 3) {
      const d = (positions[i] * 1000 - x) / width;
      blink[i + 1] = (closed(d) / 1000 - positions[i + 1]) * 0.97;
      const recess = 94 - 5 * Math.sign(x) * d - 4 * d * d;
      blink[i + 2] = recess / 1000 - positions[i + 2];
    }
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
    // A broad continuous cheek tangent keeps the narrow nose loops
    // from drawing a horizontal highlight under the zygomatic arch.
    for (const index of cheeks) {
      const i = 3 * index;
      const { x, y, z } = origin.fromArray(positions, i).multiplyScalar(1000);
      const t = blend(22, 50, abs(x)) * blend(1518, 1558, y) * (1 - blend(1584, 1621, y));
      b.set(x * 1.3, (y - 1585) * 0.56, z).normalize();
      a.fromArray(normals, i).lerp(b, 0.86 * t).normalize().toArray(normals, i);
    }
    // Soften the join between narrow curls and the underlying crown.
    for (const index of locks) {
      const i = 3 * index;
      b.fromArray(positions, i);
      b.y -= 1.62;
      a.fromArray(normals, i).lerp(b.normalize(), 0.29).normalize().toArray(normals, i);
    }
    mesh.jaw = new Float32Array(jaw);
    mesh.finish = new Float32Array(finishData);
    return mesh;
  }
  return { surface, oval, strand, eye, roughness, finish, setScalp };
}

const gaussian = (x, y = 0) => Math.exp(-x * x - y * y);

// Hinge the jaw about the ears and attenuate it into the cheek and neck.
// The recessed mouth has its own rows of lip, teeth and tongue movement.
function mandible(x, y, z) {
  const fall = (1 - blend(1518, 1562, y)) * blend(0, 82, z);
  if (!fall) return;
  const chin = 1 - blend(19, 67, abs(x));
  const side = Math.sign(x) * blend(6, 41, abs(x));
  return [1.29 * side * fall, -(10 + 4.6 * chin) * fall, -4.8 * fall];
}

function sculptFace(model, look) {
  const { surface, oval, strand, roughness } = model;
  const { skin, hair, style, chef, beard, glasses, earrings, broad, expression, iris, freckles, mature } = look;
  const gentle = earrings && !chef;
  const warmth = tint(skin, new Color('#dd5741'), 0.28);
  const shadow = shade(skin, 0.63), brow = tint(hair, ink, 0.49);
  const eyes = [1608, 1607, 1609, 1606][expression] + (gentle ? -1 : 0);
  const spacing = [31.1, 30.5, 32.6, 31.5][expression] + 1.11 * broad;
  const width = [15.7, 15.5, 15.1, 15.6][expression] + (gentle ? 0.36 : 0);
  const jaw = (beard ? 5 : gentle ? -2.1 : 0) + 3.6 * broad;
  const neck = [[1411, 85], [1432, 79], [1446, 68], [1458, 53], [1478, 47], [1503, 51.5], [1532, 56]];
  surface(neck.length, 14, (i, u) => {
    const [y, w] = neck[i], a = u * tau;
    const r = w + 2 * broad - (gentle ? 1.65 : 0);
    const fall = blend(1430, 1480, y);
    const tendon = gaussian((abs(sin(a)) - 0.72) / 0.2);
    const tone = [0.7, 0.72, 0.81, 0.87, 0.79, 0.62, 0.5][i] + 0.065 * tendon;
    const throat = 14 * blend(1471, 1494, y) * Math.max(cos(a), 0);
    return [r * sin(a), y, r * cos(a) - 6 * fall + throat, shade(skin, tone), 'throat'];
  });

  // Follow the cheekbone down to the angle of the mandible. More of the
  // ring samples are on the front where the brow and lips break the surface.
  const angles = [0, 0.088, 0.171, 0.253, 0.368, 0.503, 0.666, 0.849, 1.069,
    1.309, 1.56, 1.94, 2.34, 2.74, PI];
  const profile = [
    [1486, 29, 40, 42], [1488, 35, 74, 48], [1492, 43 + jaw * 0.51, 92, 53],
    [1501, 52 + jaw * 0.7, 100, 59], [1513, 58 + jaw * 0.8, 102, 65], [1524, 61 + jaw, 100, 73],
    [1535, 66 + jaw, 102, 80], [1546, 70 + jaw * 0.73, 104, 85],
    [1557, 73 + jaw * 0.37, 104, 89, 2], [1564, 75, 103, 92, 9], [1568, 76, 103, 94, 20],
    [1574, 79, 103, 96, 25], [1581, 81, 104, 98, 22], [1591, 82, 104, 100, 16],
    [1601, 81, 104, 101, 12], [1612, 80, 104, 102, 9], [1624, 80, 104, 102, 5],
    [1635, 80, 104, 102, 2], [1652, 79, 102, 101], [1677, 75, 96, 98],
    [1702, 61, 78, 84], [1719, 41, 52, 57], [1729, 0, 0, 0],
  ];
  const bridgeScale = (gentle ? 0.9 : 1.01) + 0.047 * broad + 0.028 * expression;
  const skinUnderBeard = tint(brow, shadow, 0.12);
  const flecks = [];
  const faceWidth = [0.013, -0.024, 0.025, -0.013][expression];
  surface(profile.length, 28, (i, u) => {
    const [level, radius, front, back, ridge = 0] = profile[i];
    if (!radius && u) return null;
    const a = angles[Math.round(28 * Math.min(u, 1 - u))] * (u < 0.5 ? 1 : -1);
    const side = sin(a), z = cos(a);
    const rise = 16.8 * (1 - blend(1485, 1551, level));
    const y = level + rise * (1 - Math.max(z, 0) ** 1.1);
    const temple = gaussian((y - 1610) / 27);
    const w = radius * (1 + 0.018 * broad - 0.017 * temple + faceWidth * blend(1490, 1580, y));
    const x = w * side, dx = abs(x);
    const dent = z > 0 ? gaussian((dx - spacing) / 19, (y - eyes) / 12.8) : 0;
    const bone = z > 0 ? gaussian((dx - 35) / 22, (y - 1627) / 11.2) : 0;
    const cheek = z > 0 ? gaussian((dx - 47) / 21, (y - 1580) / 22) : 0;
    const hollow = z > 0 ? gaussian((dx - 56) / 21, (y - 1550) / 23) : 0;
    const smile = z > 0 ? gaussian((dx - 30) / 9, (y - 1544) / 9) : 0;
    const nose = z > 0 ? ridge * bridgeScale * gaussian(dx / (y < 1580 ? 10.7 : 9.4)) : 0;
    const ala = z > 0 ? gaussian((dx - 14.3) / 7.9, (y - 1568) / 7.2) : 0;
    const upperLip = z > 0 ? gaussian((dx - 6) / 4, (y - 1551) / 7.6) : 0;
    const lips = z > 0 ? gaussian(dx / 22, (y - 1535) / 12) : 0;
    const pad = z > 0 ? gaussian((dx - 26) / 20, (y - 1518) / 25) : 0;
    const occiput = back - 6.7 * gaussian((level - 1533) / 24);
    const plane = z > 0 ? front * (1 + (0.29 + 0.02 * blend(1518, 1575, y)) * side * side) : occiput;
    const relief = nose + 9.8 * ala - 4.4 * dent + 3.1 * bone + 3.5 * cheek - 1.6 * hollow +
      2.1 * upperLip - 5.4 * lips + 2.3 * pad - 2.1 * smile;
    const depth = z * plane + relief;
    const hairline = 1516 + 8 * gaussian(dx / 17) + 87 * (1 - Math.max(z, 0) ** 0.94);
    const stubble = (beard ? 0.94 : style === 6 ? 0.31 : 0) * (1 - blend(hairline - 22, hairline + 16, y)) *
      blend(-0.12, 0.21, z) * (1 - blend(1548, 1577, y) * blend(0.19, 0.4, z));
    const color = tint(skin, warmth, 0.86 * cheek + 0.55 * nose / 27 + 0.61 * ala);
    const tone = tint(color, skinUnderBeard, stubble * 0.83);
    const shadeUnderNose = y <= 1568 ? nose / 28 * 0.38 + 0.28 * ala : 0;
    const crease = mature && z > 0 ? 0.22 * gaussian((dx - (18 + 0.5 * (1567 - y))) / 5.2, (y - 1545) / 21) : 0;
    const ambient = 1 - 0.5 * dent - 0.22 * smile - 0.054 * hollow - shadeUnderNose - crease +
      0.04 * bone - 0.095 * abs(side) ** 6 - 0.33 * (1 - blend(1490, 1515, y)) - 0.2 * blend(1633, 1670, y);
    const gloss = 0.57 - 0.06 * cheek - 0.12 * nose / 30 + 0.14 * stubble;
    // Pin each freckle to an actual cheek vertex on the curved surface.
    if (freckles && z > 0 && ((i === 11 && dx > 26 && dx < 41) || (i === 12 && dx > 46 && dx < 53))) {
      flecks.push([x, y, depth]);
    }
    return [x, y, depth, shade(tone, ambient), 'face', 0, mandible(x, y, depth), -stubble, gloss];
  });

  for (const s of sides) {
    if (chef || style !== 1 && style !== 5) {
      const ear = [[0, 5, shadow], [0.43, 5.8, warmth], [0.56, 9, skin], [0.72, 8, shadow],
        [0.84, 12, skin], [1, 9, warmth], [0.85, -5, skin], [0, -10, shadow]];
      surface(ear.length, 9, (i, u) => {
        const [r, h, c] = ear[i];
        if (!r && u) return null;
        const a = tau * u, y = r * cos(a) * (28.2 + 1.4 * cos(a));
        const x = r * sin(a) * (15 + 3.6 * cos(a));
        return [s * (81 + 0.74 * h + 0.105 * y) + 0.59 * x, 1591 + y, 0.59 * h - 0.81 * x * s - 0.16 * y, c];
      });
      if (earrings) oval([87 * s, 1566.7, 9.4], [4.4, 5.8, 4.4], brass, undefined, 6, 3);
    }
    sculptEye(model, { skin, warmth, brow, expression, eyes, width, spacing, iris, beard, gentle, mature }, s);

    // Rest the nostril rim on the folded underside of the nose.
    const nostril = tint(ink, warmth, 0.31);
    surface(4, 5, (i, u) => {
      const t = s > 0 ? u : 1 - u;
      const x = 4 + 10.1 * t, h = sin(PI * t);
      const y = 1563.2 + 1.9 * t + (i - 1.5) * (0.11 + h * 0.91);
      const z = 115.1 - 4.5 * t + [0, 0.86, 1.16, 1.34][i] * h;
      const c = tint(shadow, nostril, (i === 1 || i === 2) ? h : 0);
      return [s * x, y, z, c];
    }, false);
    if (glasses) {
      roughness(0.36);
      const rim = new Color('#4a3029');
      const arc = Array.from({ length: 17 }, (_, i) => {
        const t = tau * i / 16;
        return [s * spacing + 25.9 * cos(t), eyes + 19 * sin(t), 116 - s * 6.3 * cos(t), 2.21];
      });
      strand(arc, rim, 1, 4);
      strand([[s * 57, eyes + 4.4, 110, 2.4], [s * 68, eyes + 6.4, 95, 2.4],
        [s * 89, eyes, 11, 2.6], [s * 86, eyes - 9, -15, 0]], rim, 1, 4);
      oval([s * 59.5, eyes + 4.5, 110.2], [3.1, 3.1, 3.2], brass, undefined, 4, 2);
      roughness(0.57);
    }
    if (beard || style === 6) {
      // Follow the cupid's bow. Taper individual tufts towards the corners.
      surface(4, 8, (i, u) => {
        const t = s > 0 ? u : 1 - u;
        const x = 0.14 + t * 30.8;
        const bottom = 1546.4 - sin(8 * t) - 1.68 * t;
        const height = (beard ? 10.6 : 8.5) * (0.59 + 0.69 * sin(PI * t) - 0.56 * t ** 3);
        const y = bottom + height * i / 3 + 2.3 * (1 - t) ** 4;
        const z = 107.4 - 5.5 * t * t + [0.35, 2.1, 1.93, -0.65][i] * sin(PI * t);
        const c = shade(brow, [0.7, 1, 1.19, 0.76][i]);
        return [x * s, y, z, c, 'head', 0, undefined, 5 + x + 1.6 * i, 0.55];
      }, false);
    }
  }
  for (const [x, y, z] of flecks) {
    oval([x, y, z], [1.17, 1.18, 0.55], shade(warmth, 0.62), [0, x / 100, 0], 5, 2);
  }
  if (glasses) strand([[-9, eyes + 2, 122, 2.2], [0, eyes + 6, 123, 2.4], [9, eyes + 2, 122, 2.2]], ink, 1, 4);
  sculptMouth(surface, { skin, shadow, expression, gentle, beard });
}

function sculptEye({ surface, eye, oval, roughness }, features, s) {
  const { skin, warmth, brow, expression, eyes, width, spacing, iris, beard, gentle, mature } = features;
  const x = s * spacing, slope = [0.097, -0.023, 0.027, 0.074][expression];
  const h = [6.25, 5.96, 5.77, 6.3][expression] + (gentle ? 0.42 : 0) - (mature ? 0.34 : 0);
  const sclera = new Color('#dcd6c5'), upperShadow = tint(sclera, warmth, 0.55);
  const bow = d => Math.max(0, 1 - d * d) ** 0.79;
  const center = d => eyes + d * s * width * slope;
  const closed = d => center(d) - 0.47 * h * bow(d);
  const depth = d => 102.4 - s * 4.19 * d - 3.62 * d * d;
  const top = d => center(d) + h * bow(d) * (1 - 0.16 * d * s);
  const lower = d => center(d) - h * bow(d) * (0.83 + 0.12 * d * s);
  eye(x, width, closed, () => {
    // A warmer lower rim under a shaded almond-shaped opening.
    surface(6, 8, (i, u) => {
      const d = 2 * u - 1, t = bow(d);
      const y = [lower(d) - 3.6, lower(d) - 0.95, lower(d), center(d), top(d) - t, top(d) + 0.21 * t][i];
      const z = depth(d) + [-5.34, -0.81, 0.18, 2.41, 0.44, 0.18][i] * t;
      const hue = [shade(skin, 0.76), shade(warmth, 0.94), sclera, sclera, upperShadow, shade(upperShadow, 0.52)][i];
      return [x + width * d, y + 0.11 * i * (1 - t), z, tint(hue, shade(warmth, 0.69), d ** 6),
        'head', 0, undefined, 0, i < 2 ? 0.56 : 0.29];
    }, false);
    // Crop the iris where the upper lid overlaps. The limbal line stays
    // darker than the coloured iris with a catchlight on the cornea.
    const radius = [1, 0.83, 0.58, 0.47, 0];
    surface(radius.length, 12, (i, u) => {
      const r = radius[i], a = tau * u;
      if (!r && u) return null;
      const dx = 6.87 * r * cos(a);
      const dy = Math.min(0.77 * h, Math.max(-0.9 * h, 6.86 * sin(a))) * r;
      const tone = i === 0 ? shade(iris, 0.21) : i < 3 ? shade(iris, 0.89 - 0.48 * sin(a)) : shade(ink, 0.57);
      return [x - 0.67 * s + dx, eyes + dy + 0.63, 106.68 - 1.87 * r * r - s * dx * 0.24,
        tone, 'head', 0, undefined, 0, 0.22];
    });
    roughness(0.19);
    oval([x - 2.57, eyes + 2.8, 106.53 + 0.54 * s], [1.13, 1.17, 0.74], linen, undefined, 5, 2);
    roughness(0.57);
  });
  const liner = tint(ink, brow, 0.38);
  surface(5, 8, (i, u) => {
    const d = u * 2 - 1, t = bow(d);
    const y = top(d) + [-0.95, 0.95, 2.13, 3.68, 6.2][i] * (0.045 + t * 0.955);
    const z = depth(d) + [2.81, 2.65, 0.76, -0.78, -4.7][i] * t;
    const close = (closed(d) - top(d)) * [1, 1, 0.86, 0.34, 0][i];
    const c = [liner, liner, shade(warmth, 0.71), shade(warmth, 0.44), shade(skin, 0.74)][i];
    return [x + width * d, y, z, c, 'head', close / 1000];
  }, false);
  const lift = [1.51, s * 1.74, 0, 1.25][expression];
  const thick = beard ? 1.06 : expression === 1 ? 0.34 : -0.21;
  surface(4, 8, (i, u) => {
    const t = s > 0 ? u : 1 - u, offset = 13.1 + 42.5 * t;
    const high = 1626.5 + lift + (gentle ? 5.23 : 3.9) * sin(PI * t * 0.95) - 3.95 * t ** 4;
    const span = (5.89 + thick) * (0.27 + 0.83 * sin(PI * t) ** 0.43 + 0.18 * cos(PI * t));
    const y = high + (i / 3 - 0.5) * span;
    const z = 107.3 - 0.34 * t - 17 * t * t + [0, 1.63, 1.47, -0.67][i];
    const c = tint(brow, skin, [0.077, 0, 0, 0.13][i] + 0.13 * (1 - t) ** 4);
    return [s * offset, y, z, c, 'head', 0, undefined, 3 + 39 * t + 0.43 * i, 0.59];
  }, false);
}

function sculptMouth(surface, { skin, shadow, expression, gentle, beard }) {
  const seam = tint(ink, new Color('#681b1c'), 0.27);
  const vermilion = tint(shadow, new Color('#b74943'), gentle ? 0.66 : 0.46);
  const bright = tint(vermilion, skin, 0.39);
  const tongue = shade(vermilion, 0.42), teeth = new Color('#ead9bc');
  const width = [26.3, 23.5, 25.1, 27.4][expression] + (beard ? 1.6 : 0);
  const lift = [4.5, 2.7, 3.7, 5.4][expression] + (gentle ? 0.7 : 0);
  // Rest height and projection, then the two components of the open pose.
  // The tucked inner rows uncover the incisors and tongue on opening.
  const lip = [
    [-8.44, -3, -13.98, -1.57, tint(skin, shadow, 0.29)], [-6.3, 1.8, -15.04, -1.13, bright],
    [-3.5, 3.8, -15.74, -1.93, vermilion], [-1.16, 2.55, -15.83, -1.13, vermilion],
    [-0.42, 0.87, -14.61, 0, seam], [-0.34, 0.58, -11.4, 0, tongue],
    [-0.27, 0.17, -6.5, 0, seam], [0.25, 0.02, -4.44, 0.03, seam],
    [0.27, -1.6, -3.79, 0.61, teeth], [-0.24, -1.53, 0.35, 0.62, teeth],
    [-0.23, 0.87, 1.08, 0.51, seam], [1.34, 3.5, 1.29, 0.47, shade(vermilion, 0.84)],
    [3.44, 4.19, 0.7, 0.18, vermilion], [6.46, -0.98, 0.2, 0, bright],
  ];
  surface(lip.length, 12, (i, u) => {
    const d = 2 * u - 1, t = 1 - d * d;
    const [height, projection, drop, push, c] = lip[i];
    const curl = lift * d * d + (expression === 1 ? -1 : 0.72) * d;
    const bow = i === lip.length - 1 ? 1.43 * cos(d * 3 * PI) : 0;
    const motion = [-2.82 * d, drop * (0.05 + 0.95 * (1 - d ** 4)) - (4.28 + lift * 0.56) * d * d, push * t];
    const color = tint(c, seam, i === 8 || i === 9 ? 0.12 + 0.86 * d * d : 0.47 * d ** 4);
    return [d * width, 1540 + curl + (height - bow) * (0.047 + 0.953 * t),
      105.4 - 4.2 * d * d + projection * t, color, 'head', 0, motion, 0, i < 4 || i > 10 ? 0.43 : 0.62];
  }, false);
}

function hairdo({ surface, strand, roughness }, { style, chef, hair, apron, mature }) {
  const bob = !chef && (style === 1 || style === 5);
  const curly = !chef && (style === 3 || style === 7);
  const tied = style === 2 && !chef;
  const partSide = [0, 1, 6].includes(style) ? 1 : -1;
  const height = chef ? 1740 : curly ? style === 3 ? 1772 : 1765 : tied ? 1749 : style === 0 ? 1766 : 1759;
  const volume = chef ? 1 : tied ? 3 : curly ? style === 3 ? 19 : 11 : bob ? 13 : 4;
  const segments = chef ? 24 : curly ? 38 : tied ? 36 : bob ? 40 : 42;
  const levels = chef ? 10 : bob ? 14 : tied ? 12 : 13;
  const high = style === 4 ? 13 : style === 0 ? 8 : style === 6 ? -6 : 0;
  const sweep = bob ? 0.24 : tied ? 0.21 : curly ? -0.22 : 0.38;

  // A scalp-grown hairline beneath an asymmetric part. The first two
  // rows return underneath the locks, including at the temples and nape.
  surface(levels + 1, segments, (i, u) => {
    if (i === levels && u) return null;
    const t = Math.max(0, (i - 1) / (levels - 1));
    const band = tau * (u - 0.5);
    const root = band - 0.21 * sin(band);
    const alpha = sin(root) * partSide, face = cos(root);
    const facing = Math.max(0, face);
    const part = facing * gaussian((alpha - 0.35) / 0.119);
    const temple = gaussian((face - 0.23) / 0.138);
    const fringe = 8 * part + facing * (high + 8 * alpha - 11 * gaussian((alpha + 0.26) / 0.38));
    const wisp = 2.08 * sin(9 * root + style) + 1.61 * sin(15 * root - 1.8 * style);
    let edge = 1602 + 67 * face - 7 * Math.max(0, -face) + 5 * sin(3 * root) + wisp + (chef ? 0 : fringe);
    if (bob) {
      const end = (style === 1 ? 1456 : 1492) + 16 * alpha + 15 * sin(6 * root) + 13 * face;
      edge = end + (edge - end) * blend(0.36, 0.71, face - 0.091 * alpha);
    } else if (curly) {
      edge += 8.5 * sin(8 * root) + 4.7 * alpha - 7 * temple;
    } else {
      edge += 5 * gaussian((face - 0.52) / 0.167) - (tied ? 13 : 23) * temple;
    }
    // Turn the roots towards the part and draw the long locks around
    // the crown. A low frequency wave gives the silhouette a loose lift.
    const flow = sin(PI * t);
    const swash = sweep * flow * (0.27 + 0.86 * facing) * (1 - 0.83 * part);
    const a = root + partSide * (swash + 0.034 * sin(7 * root + 5.1 * t) * flow);
    const side = sin(a), front = cos(a);
    const start = Math.max(0, (1639 - edge) / (height - edge));
    const arch = t <= start ? t : start + (1 - start) * sin(PI / 2 * (t - start) / (1 - start));
    const y = edge + (height - edge) * arch + (bob && !i ? 12 : 0);
    const crown = Math.sqrt(Math.max(0, 1 - (Math.max(0, y - 1639) / (height - 1639)) ** 2));
    const tuck = [bob ? 0.69 : 0.82, 0.973, 1.02][i] ?? 1;
    const nape = (0.073 + 0.205 * Math.max(0, -front)) * (1 - blend(1526, 1605, y));
    const taper = bob ? 1 - 0.17 * (1 - blend(0, 0.21, t)) : 1 - nape;
    const radius = crown * tuck * taper;
    const longSide = gaussian((alpha + 0.46) / 0.5);
    const roll = t - 0.11 * alpha - 0.033 * sin(4.4 * alpha);
    const wave = gaussian((roll - 0.24) / 0.16) + 0.57 * gaussian((roll - 0.55) / 0.177);
    const drape = bob ? 0.73 : 1;
    const lift = chef || curly ? 0 : facing * (tied ? 8 : style === 4 ? 13 : 29) * longSide * wave * drape;
    const comb = 11 * root + 0.93 * sin(5 * a) + 1.7 * t * partSide;
    const ripple = curly ? sin(11 * a - 6 * t) + 0.63 * sin(9 * a + 14 * t) + 0.57 * cos(7 * a + 24 * t) :
      sin(comb) + 0.65 * sin(15 * root + 5.1 * t);
    const mass = volume * (bob ? 1 : blend(-0.07, 0.28, t)) + lift - (tied ? 2 : 4.3) * part;
    const thickness = 1.9 + mass + (curly ? 5.87 : bob ? 3.64 : tied ? 1.41 : 2.73) * ripple;
    const fall = blend(0.54, 1, t);
    const x = radius * side * (101 + thickness) - (tied || chef ? 4 : style === 4 ? 7 : 15) * partSide * fall;
    const z = radius * front * (119 + thickness) * (1 + 0.28 * side * side) - 2 - (tied ? 39 : 12) * fall;
    const gray = mature ? tint(hair, linen, 0.11 * abs(side) ** 6 * (1 - t)) : hair;
    const light = 0.94 + ripple * 0.23 - 0.38 * part + 0.44 * facing * longSide * wave + 0.17 * cos((t - 0.52) * 5);
    const tone = i < 2 ? 0.34 : 0.92 * light + 0.08;
    const relief = lift * 0.42 + (curly ? ripple * 3.69 * (1 - t) : 0);
    const fiber = 12 + (root + PI) * 88 + 2.9 * sin(6 * root + 6 * t) + 1.6 * ripple;
    return [x, y + relief, z, shade(gray, tone), 'head', 0, undefined, fiber, 0.54 - 0.029 * ripple];
  });

  // Locks share a darker underside and a band of reflected light on the
  // crest. Reverse the sweep for partings on the opposite temple.
  function lock(path, thickness, light = 1, segments = 6) {
    // Bisect the control polygon with the midpoint Catmull–Rom mask.
    const points = [];
    const tuck = curly ? 21 : bob ? 19 : tied ? 8 : 12;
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
      return shade(hair, light * (0.68 + 0.35 * shine + 0.27 * sin(tau * u)));
    }, thickness, segments, 'lock');
  }

if (chef) {
    roughness(0.84);
    const white = new Color('#fff8e7');
    const band = [[1657, 108], [1661, 117], [1667, 119], [1674, 118], [1719, 118], [1725, 114], [1734, 92]];
    surface(band.length, 22, (i, u) => [sin(tau * u) * band[i][1], band[i][0],
      cos(tau * u) * band[i][1] * 1.12, i < 3 ? apron : white]);
    const puff = [[1716, 101], [1727, 131], [1754, 148], [1794, 142], [1819, 119], [1833, 68], [1835, 0]];
    surface(puff.length, 30, (i, u) => {
      const [y, width] = puff[i];
      if (!width && u) return null;
      const a = tau * u, r = width * (1 + 0.066 * cos(10 * a));
      return [r * sin(a), y, r * cos(a) * 1.04 - 8, shade(white, i < 2 ? 0.7 : 0.94 + 0.12 * cos(10 * a))];
    });
  } else if (tied) {
    // The bun curls over its own centre and gathers into a narrow tie.
    const knot = [[1703, 28], [1718, 42], [1731, 49], [1735, 44], [1742, 56],
      [1755, 66], [1780, 64], [1805, 51], [1815, 33], [1813, 17], [1802, 0]];
    surface(knot.length, 18, (i, u) => {
      const [h, r] = knot[i];
      if (!r && u) return null;
      const a = u * tau + i * 0.27, twist = sin(a * 5 - i * 0.77);
      const radius = r * (1 + 0.083 * twist);
      const c = i < 3 ? apron : shade(hair, i === 3 ? 0.47 : 1 + 0.29 * twist);
      return [radius * sin(a) + (h - 1735) * 0.21, h + radius * 0.137 * cos(a),
        -82 + radius * cos(a) - (h - 1735) * 0.19, c, 'head', 0, undefined, i < 3 ? 0 : 5 + u * 334, 0.47];
    });
    lock([[32, 1708, 83, 0], [14, 1681, 118, 8], [-7, 1661, 125, 8],
      [-23, 1657, 126, 5.8], [-40, 1654, 121, 3.6], [-58, 1657, 109, 0]], 0.66);
    lock([[-72, 1663, 84, 0], [-87, 1637, 78, 7], [-83, 1613, 81, 4.2],
      [-87, 1596, 75, 2.6], [-81, 1586, 73, 0]], 0.66, 1.14, 5);
    lock([[71, 1665, 80, 0], [88, 1642, 72, 7], [85, 1618, 73, 4], [90, 1602, 63, 0]], 0.61, 1.06, 5);
    lock([[-24, 1656, 123, 0], [-46, 1654, 121, 1.7], [-62, 1648, 109, 1.3], [-77, 1643, 91, 0]], 0.62, 1.31, 4);
  } else if (curly) {
    // Uneven temple curls and a loose sweep over the forehead.
    lock([[-9, 1710, 97, 0], [8, 1691, 126, 16], [28, 1676, 134, 17], [22, 1659, 134, 13],
      [8, 1652, 132, 7], [-4, 1657, 127, 3], [-9, 1664, 122, 0]], 0.92, 1.06);
    lock([[-51, 1698, 103, 0], [-54, 1683, 109, 16], [-72, 1667, 113, 16],
      [-76, 1649, 109, 10], [-66, 1641, 104, 5.4], [-58, 1649, 107, 0]], 0.91);
    lock([[54, 1683, 99, 0], [72, 1672, 115, 13], [89, 1658, 102, 13],
      [87, 1642, 95, 7], [78, 1638, 98, 4], [80, 1645, 101, 0]], 0.81, 1.18, 5);
    lock([[-91, 1673, 77, 0], [-113, 1648, 59, 12], [-108, 1630, 58, 8],
      [-98, 1626, 71, 3.2], [-91, 1633, 69, 0]], 0.77, 1.16, 5);
    lock([[-12, 1695, 115, 0], [-31, 1682, 139, 14], [-44, 1663, 129, 11],
      [-27, 1662, 136, 4], [-18, 1668, 127, 0]], 0.85, 1.11, 5);
  } else if (bob) {
    lock([[-57, 1671, 104, 0], [-82, 1630, 104, 11], [-94, 1587, 97, 14],
      [-99, 1549, 89, 9], [-88, 1529, 92, 0]], 0.65);
    lock([[76, 1673, 91, 0], [89, 1632, 96, 11], [96, 1579, 92, 13], [94, 1545, 91, 10],
      [89, 1528, 90, 5], [77, 1513, 93, 0]], 0.63);
    lock([[-81, 1622, 97, 0], [-91, 1580, 96, 5.1], [-86, 1551, 93, 4.5], [-72, 1537, 93, 0]], 0.5, 1.29, 5);
    lock([[35, 1697, 112, 0], [13, 1685, 124, 7.5], [-18, 1666, 136, 9.5],
      [-45, 1646, 130, 7.2], [-69, 1632, 109, 4.8], [-80, 1616, 98, 0]], 0.66, 1.13);
    for (const s of sides) {
      const end = (style === 1 ? 1459 : 1498) + 14 * s;
      lock([[95 * s, 1582, 54, 0], [114 * s, 1558, 47, 11], [108 * s, end + 32, 58, 9],
        [94 * s, end + 2, 67, 6], [87 * s, end - 6, 39, 0]], 0.78, 1.07, 5);
    }
  } else {
    const dz = style === 4 ? 8 : 0;
    lock([[35, 1696, 100, 0], [21, 1686 + dz, 127, 8.5], [-8, 1665 + dz, 139, 13],
      [-35, 1655 + dz, 140, 9], [-59, 1653 + dz, 122, 4], [-76, 1658 + dz, 93, 0]], 0.62, 1.06);
    lock([[-16, 1672 + dz, 122, 0], [-33, 1664 + dz, 144, 7], [-52, 1649 + dz, 126, 6],
      [-66, 1642 + dz, 114, 3], [-74, 1634 + dz, 95, 0]], 0.63, 1.21, 5);
    if (style === 6) {
      lock([[76, 1665, 71, 0], [91, 1638, 66, 5.4], [95, 1611, 54, 3.9], [93, 1592, 51, 0]], 0.66);
      lock([[18, 1702, 107, 0], [1, 1681, 139, 5.2], [-7, 1662, 144, 4.8],
        [-24, 1646, 139, 3.2], [-37, 1642, 126, 0]], 0.67, 1.19);
    }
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
    const thickness = pad ? pad * z + 6 * outside * (1 - blend(740, 820, y)) : z * shape * (cloth ? 1.04 : 1);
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
  // In the open bind pose the palms face forward, so a thumb belongs
  // on the outboard edge. The nails sit on the back of each curl.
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
        const center = 350 - (x - 350) * [1.21, 1.2, 1.17, 1.06, 0.90, 0.75][i];
        const y = [tip, tip + 4, tip + 15, tip + 33, 716, 744][i];
        const depth = z + [12, 9, 4, 0, -2, -5][i] + (x > 370 && i < 2 ? 6 : 0);
        const a = tau * u;
        const nail = i > 0 && i < 3 && cos(a) < -0.35;
        const color = nail ? nails : shade(i === 3 || i === 0 ? warm : skin, i === 4 ? 0.90 : 1);
        return [s * center + r * sin(a), y, depth + r * 1.16 * cos(a), color, bone];
      });
    }
    strand([[381 * s, 784, 41, 12], [399 * s, 762, 44, 15], [407 * s, 738, 47, 13],
      [407 * s, 721, 50, 10], [402 * s, 714, 52, 0]], warm, 0.90, 6, bone);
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
  model.roughness(0.51);
  model.setScalp(true);
  hairdo(model, style);
  model.setScalp(false);
  model.roughness(0.86);
  clothes(model, style);
  fingertips(model, style);
  return model.finish();
}
