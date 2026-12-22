import { Color, Euler, Vector3 } from 'three';
import asset from './assets/character.json' with { type: 'json' };

// All tailoring happens once in the Blender bind pose. Dimensions below are
// millimetres. Two optional thumb joints extend the guest rig at runtime.
const bones = Object.fromEntries(asset.bones.map(({ name }, index) => [name, index]));
bones.thumbL = asset.bones.length;
bones.thumbR = asset.bones.length + 1;
const { sin, cos, PI, abs } = Math;
const tau = 2 * PI;
const sides = [-1, 1];
const tint = (a, b, t) => a.clone().lerp(b, t);
const shade = (a, factor) => a.clone().multiplyScalar(factor);
const ink = new Color('#251f27'), linen = new Color('#fff4da'), brass = new Color('#edb654');
const skinTones = ['#cd8e6e', '#f0b88f', '#905940', '#eec3a0', '#ac6e51', '#754739', '#db9b7a', '#ba7955'];
const hairTones = ['#4e3128', '#352830', '#a45134', '#2a2431', '#905b40', '#c68e54', '#756761', '#563933'];
// Different-length cycles keep guests with nearby ticket numbers distinct,
// even with repeated names. The face continues to use the name and id hash.
// Each entry pairs a shirt with a trouser colour chosen in the same light.
const separates = [
  [0x9d4836, 0x304552], [0x274f62, 0x996944], [0xd79840, 0x4a3740], [0x5a788c, 0x55463a],
  [0x567952, 0x2e414f], [0x87344a, 0x755748], [0xe1b180, 0x3f465b], [0x1c6674, 0x996d4b],
  [0x475382, 0x6b4d3d], [0x945b3b, 0x38415a], [0x4c765d, 0x413d46], [0xe57955, 0x3c5259],
  [0x365782, 0x88705b], [0x99772f, 0x264346], [0x82415a, 0x493837], [0x679d99, 0x3d4761],
  [0xcf613c, 0x3d4340], [0x406249, 0xa87d50], [0x77638c, 0x374053], [0xc88857, 0x314644],
  [0xb98541, 0x364050], [0x9c3947, 0x334659], [0x4b4b77, 0x947357],
];

// Panel codes also identify the weave in the material hook.
const oxford = 1, check = 2, breton = 3, chevron = 4, chalk = 5, fleece = 6, pique = 7;
const canvas = 8, twill = 9, leather = 10, trainer = 11, rib = 12, tunic = 13, stripe = 14;
const outfits = [
  [0, stripe], [5, chalk], [1, breton], [4, check], [2, fleece], [4, chevron],
  [0, check], [3, pique], [3, oxford], [1, chevron], [0, oxford],
];
const shoes = [0x483633, 0xb47541, 0xf1debd, 0x7c4433, 0x394556, 0x533134, 0xd3c8ad];
const irises = ['#658598', '#4b867b', '#956244', '#6e4838', '#725e42'];

// An application gets a new id when hired. Its name and skills are stable,
// including after promotion, reassignment, save and load.
function styleFor(data, staff) {
  const { name = '', skills = {} } = data;
  const key = staff ? [name, skills.cooking, skills.speed, skills.clumsiness].join('/') : `${data.id}/${name}`;
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619) >>> 0;
  if (!staff) {
    // Mix the high bits too, so repeated names can have different features.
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
  const serial = Number(String(data.id).split('-').pop());
  const ticket = Number.isSafeInteger(serial) && serial > 0 ? serial : hash;
  const [cut, weave] = staff ? [0, tunic] : outfits[ticket % outfits.length];
  const formal = !staff && cut === 5;
  const [top, bottom] = separates[ticket % separates.length];
  const shirt = new Color(staff ? (steward ? '#d99036' : '#ffefd4') : top);
  if (formal) shirt.lerp(ink, 0.67);
  const footwear = ticket % shoes.length;
  const casual = !staff && !formal && (footwear === 2 || footwear === 4 || footwear === 6 || cut === 2);
  const apron = server ? '#1a6459' : steward ? '#903f2f' : ['#2a494c', '#8e3932', '#2d5367'][(hash >>> 16) % 3];
  return {
    staff, chef, style, skin, hair, cut, mature, formal, apron: new Color(apron), shirt, weave, casual,
    longSleeve: !staff && ![0, 3].includes(cut),
    trousers: formal ? shirt.clone() : new Color(staff ? 0x293844 : bottom),
    shoe: new Color(staff ? 0x352d30 : formal ? 0x4d322d : shoes[footwear]),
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

// Hair occupies 0–600 of the existing fibre coordinate. For cloth use
// the integer part to select a panel, and the fraction for its horizontal
// offset in millimetres across the panel. Unpack at the vertex before interpolation.
const panel = (kind, x) => 1024 + kind + 0.5 + x / 1024;
// Cut the pattern at the two side seams to limit distortion across the flank.
const piece = (kind, u, girth) => panel(kind, girth * (u < 0.25 ? u : u < 0.75 ? 0.5 - u : u - 1));

// A box-filtered line returns the average coverage at a distance. Fine
// stitches and the warp fade before they could shimmer on a moving sleeve.
const textiles = `
float band(float x, float spacing, float width, float footprint) {
  float distanceToLine = abs(fract(x / spacing + 0.5) - 0.5) * spacing;
  float blur = max(footprint, 0.45);
  float ink = clamp(0.5 + (0.5 * width - distanceToLine) / blur, 0.0, min(1.0, width / blur));
  return mix(ink, width / spacing, smoothstep(0.31, 0.77, footprint / spacing));
}

void thread(inout vec3 albedo, inout float rough, float kind, vec3 p, vec3 footprint) {
  vec3 cream = vec3(0.945, 0.81, 0.566);
  float u = p.x;
  float y = p.y;
  float dx = footprint.x;
  float dy = footprint.y;
  float pixel = max(dx, dy);
  if (kind == ${leather}.0 || kind == ${trainer}.0) {
    float side = abs(u);
    float z = p.z;
    float sole = 39.0 + 3.0 * smoothstep(97.0, 155.0, z);
    float a = max(0.65, dy);
    float welt = 1.0 - smoothstep(sole - a, sole + a, y);
    bool runner = kind == ${trainer}.0;
    albedo = mix(albedo, runner ? cream * 0.77 : vec3(0.034, 0.027, 0.023), welt);
    float edge = 1.0 - smoothstep(1.0, 2.0 + a, abs(y - sole - 3.0));
    albedo *= 1.0 - 0.49 * edge * (1.0 - smoothstep(1.6, 11.0, pixel));
    float toe = z + side * side * 0.007;
    float apron = 1.0 - smoothstep(0.7, 1.4 + pixel, abs(toe - 130.0));
    // Counter lining and a seam curved toward the arch.
    float heel = 1.0 - smoothstep(-7.0, 2.0, z - 0.39 * (y - 69.0));
    albedo *= 1.0 - heel * (1.0 - welt) * (runner ? 0.28 : 0.16);
    albedo *= 1.0 - 0.40 * apron * smoothstep(41.0, 83.0, y) * (1.0 - smoothstep(2.0, 9.0, pixel));
    if (p.y > 87.0 && pixel < 11.0) {
      float tongue = smoothstep(88.0, 101.0, y) * (1.0 - smoothstep(12.0, 18.0, side))
                   * smoothstep(49.0, 55.0, z) * (1.0 - smoothstep(98.0, 102.0, z));
      float lace = band(z + side * 0.23, 11.0, 3.0, max(footprint.z, dx * 0.3));
      albedo = mix(albedo, mix(albedo * 0.37, cream, lace * (runner ? 0.95 : 0.31)),
                    tongue * (1.0 - smoothstep(4.0, 11.0, pixel)));
    }
    return;
  }

  float light = 1.0;
  if (kind == ${check}.0) {
    float warp = band(u, 56.0, 16.0, dx);
    float weft = band(y, 56.0, 16.0, dy);
    float crossing = max(band(u - 16.0, 56.0, 2.6, dx), band(y - 16.0, 56.0, 2.6, dy));
    light = 1.15 - 0.36 * (warp + weft);
    albedo = mix(albedo, cream, crossing * 0.28);
  } else if (kind == ${breton}.0) {
    float stripe = band(y + 11.0, 48.0, 10.0, dy);
    float twin = band(y + 24.0, 48.0, 3.0, dy);
    float field = smoothstep(959.0, 983.0, y) * (1.0 - smoothstep(1323.0, 1333.0, y));
    albedo = mix(albedo, cream, (stripe * 0.69 + twin * 0.36) * field);
  } else if (kind == ${chevron}.0) {
    float peak = abs(fract(u / 43.0 + 0.5) - 0.5) * 43.0;
    light += 0.28 * (band(y + peak * 0.68, 19.0, 6.5, pixel) - 0.35)
           - 0.24 * (band(u, 43.0, 6.5, dx) - 0.15);
  } else if (kind == ${chalk}.0 || kind == ${stripe}.0) {
    bool suit = kind == ${chalk}.0;
    float line = band(u, 24.0, suit ? 1.2 : 3.0, dx);
    float shoulder = 1.0 - 0.7 * smoothstep(1336.0, 1388.0, y);
    albedo = mix(albedo, cream, line * shoulder * (suit ? 0.094 : 0.24));
  } else if (kind == ${canvas}.0) {
    float pin = band(u, 27.0, 2.2, dx);
    float pair = band(u - 4.5, 27.0, 1.2, dx);
    albedo = mix(albedo, cream, pin * 0.14 + pair * 0.065);
    light -= 0.18 * band(u + 4.0, 27.0, 3.0, dx);
  } else if (kind == ${twill}.0) {
    // Pressed creases and a narrow turned hem at the ankle.
    float crease = 1.0 - smoothstep(1.0, 5.0 + min(dx, 9.0), abs(u));
    light += 0.125 * crease * (1.0 - smoothstep(715.0, 824.0, y));
    light -= 0.26 * (1.0 - smoothstep(1.0, 3.0 + min(dy, 8.0), abs(y - 150.0)));
  } else if (kind == ${rib}.0) {
    light += 0.22 * (band(u, 7.2, 3.0, dx) - 0.4167);
  } else if (kind == ${pique}.0) {
    float stripe = band(y - 8.0, 56.0, 6.0, dy);
    light += 0.3 * stripe - 0.18 * band(y + 1.0, 56.0, 11.0, dy);
  } else if (kind == ${fleece}.0) {
    float peak = abs(u) * 0.32;
    light *= 0.91 + 0.24 * smoothstep(1289.0, 1299.0, y - peak);
  }
  if (pixel < 3.5) {
    float over = sin(1.51 * u + 0.81 * y);
    float under = sin(1.54 * y - 0.78 * u);
    float fibre = over * under * (1.0 - smoothstep(0.6, 3.5, pixel));
    light += 0.113 * fibre;
    rough -= 0.054 * fibre;
  }
  albedo *= light;
}
`;

// One standard material across the entire skinned mesh. In addition to the
// two physical finish parameters, z is positive along a lock of hair,
// negative over shaved skin, near 800 over a moving eye and at least
// 1024 on a textile panel.
export function configureCharacterMaterial(material) {
  material.onBeforeCompile = shader => {
    const channels = 'varying vec3 vFinish;\nvarying vec3 vRest;\n';
    shader.vertexShader = 'attribute vec3 finish;\n' + channels + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vFinish = finish;
       vRest = position * 1000.0;
       #if defined(USE_MORPHTARGETS) && defined(USE_COLOR)
       // The rim of the upper lid shades both the white and the moving
       // iris. Follow the blink without dulling the two small reflections.
       if (finish.z > 780.0 && finish.z < 840.0) {
         float gap = finish.z + 800.0 - vRest.y - 7.8 * morphTargetInfluences[0];
         vColor.rgb *= mix(vec3(0.43, 0.35, 0.33), vec3(0.94, 0.93, 0.92), smoothstep(-1.15, 6.35, gap));
       }
       #endif
       if (finish.z >= 1024.0) {
         vFinish.z = floor(finish.z);
         vRest.x = (fract(finish.z) - 0.5) * 1024.0;
       }`,
    );
    shader.fragmentShader = channels + textiles + shader.fragmentShader.replace(
      '#include <metalnessmap_fragment>',
      `#include <metalnessmap_fragment>
       roughnessFactor = vFinish.x;
       metalnessFactor = vFinish.y;

       // Suppress detail below the pixel footprint, including the UV seam.
       float lock = vFinish.z;
       float span = fwidth(lock);
       vec3 footprint = fwidth(vRest);
       float pixel = length(footprint);
       // Skip the narrow join between two different panels. Round away
       // floating point error on a constant code at grazing angles.
       if (lock >= 1024.0 && span < 0.005) {
         thread(diffuseColor.rgb, roughnessFactor, floor(lock + 0.5) - 1024.0, vRest, footprint);
       } else if (lock > 0.0 && lock < 700.0 && span < 7.0) {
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

function tailor(template, style, detail) {
  // Round the measured outfit sizes up to blocks of 512 vertices.
  // The final arrays are cut to fit and larger outfits can still grow.
  const reserve = Math.max(template.positions.length, (detail ? 15360 : 5632) * 3);
  const mesh = { colors: [], blink: new Array(reserve).fill(0) };
  for (const name of ['positions', 'normals', 'indices', 'skinIndex', 'skinWeight']) mesh[name] = template[name].slice();
  const { positions, normals, indices, skinIndex, skinWeight, colors, blink } = mesh;
  let finishData = new Float32Array(reserve), jaw = new Float32Array(reserve);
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
    let fibre = 0;
    if (c === style.shirt && y > 0.86) {
      fibre = panel(style.weave, x > 0.19 ? z * 1000 : 1000 * positions[i * 3]);
    } else if (c === style.trousers) {
      const knee = gaussian((y - 0.472 + z * 0.23) / 0.045);
      const piping = blend(0.12, 0.16, x) * gaussian((z + 0.009) / 0.024);
      factor *= (0.65 + 0.35 * blend(0, 0.1, x)) * (1 - 0.19 * piping + knee * (z > 0 ? 0.12 : -0.18));
      fibre = panel(style.formal ? chalk : twill, 1000 * x - 110);
    } else if (c === style.shoe) {
      fibre = panel(style.casual ? trainer : leather, 1000 * x - 112);
    }
    colors.push(c.r * factor, c.g * factor, c.b * factor);
    finishData[3 * i] = c === style.skin ? 0.6 : c === style.shoe ? 0.48 : 0.85;
    finishData[3 * i + 2] = fibre;
  }

  // Both elbows follow the optional guest thumbs in createCharacter.
  const firstElbow = style.staff ? asset.bones.length : bones.thumbR + 1;
  const shoulders = [], locks = [], wisps = [], cheeks = [];
  function extend(channel) {
    const larger = new Float32Array(channel.length + 3 * 1024);
    larger.set(channel);
    return larger;
  }
  function vertex([x, y, z, c, joint = 'head', eyelid = 0, motion, fiber = 0, polish = rough]) {
    const k = positions.length, index = k / 3;
    if (k === jaw.length) {
      jaw = extend(jaw);
      finishData = extend(finishData);
      blink.length = jaw.length;
      blink.fill(0, k);
    }
    if (scalp) {
      x *= 0.868; z *= 0.884;
      y = 1610 + 0.935 * (y - 1610);
    }
    positions.push(x / 1000, y / 1000, z / 1000);
    colors.push(c.r, c.g, c.b);
    if (Array.isArray(eyelid)) {
      blink[k + 1] = eyelid[0] / 1000; blink[k + 2] = eyelid[1] / 1000;
    } else blink[k + 1] = eyelid;
    if (motion) {
      jaw[k] = motion[0] / 1000; jaw[k + 1] = motion[1] / 1000; jaw[k + 2] = motion[2] / 1000;
    }
    const arm = joint === 'sleeve' && !fiber;
    const hand = joint === 'handL' || joint === 'handR' || joint === 'thumbL' || joint === 'thumbR';
    if (c === brass) {
      finishData[k] = 0.27; finishData[k + 1] = 0.79;
    } else {
      finishData[k] = arm || hand ? 0.6 : polish; finishData[k + 2] = fiber;
    }
    let a = joint, b = 'root', w = 0, support = 0;
    if ((joint === 'trunk' || joint === 'sleeve') && y > 1240 && abs(x) > 147 && abs(x) < 261) shoulders.push(index);
    if (joint === 'face') {
      a = 'head'; cheeks.push(index);
    } else if (joint === 'lock') {
      a = 'head'; locks.push(index);
    } else if (joint === 'wisp') {
      a = 'head'; wisps.push(index);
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
      if (y >= 1135) {
        a = 'chest'; b = 'upperArm' + side;
        w = 1 - blend(1220, 1410, y - (abs(x) - 227) * 0.34);
        // Keep the inside seam near the chest when the arm lifts.
        w *= 1 - 0.63 * (1 - blend(175, 255, abs(x))) * gaussian((y - 1181) / 44);
      } else if (y < 870) {
        a = 'forearm' + side; b = 'hand' + side; w = 1 - blend(790, 870, y);
      } else {
        a = 'upperArm' + side; b = 'forearm' + side;
        w = 1 - blend(1005, 1135, y - (abs(x) - 305) * 0.05);
        // Transfer equal shares from both bones to the half-angle joint.
        support = Math.min(w, 1 - w, 0.34);
      }
    }
    skinIndex.push(bones[a], bones[b], support ? firstElbow + Number(x > 0) : 0, 0);
    skinWeight.push(1 - w - support, w - support, 2 * support, 0);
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
        next.push(vertex(point));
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

  // Record the two short ranges that travel across the portrait corneas.
  function sight(x, width, y, slope, draw) {
    const start = positions.length;
    draw();
    (mesh.sight ??= []).push(start, positions.length, x, width, y, slope);
  }

  // Capture both closing poses while each finger ring still has a clear
  // identity. Fingers can overlap in the bind pose near the thumb joint.
  function grip(joint, draw) {
    const first = positions.length, offsets = [], arc = [];
    draw((open, midway, closed, color, thumb = false) => {
      // Save just the extra bend needed beyond a straight interpolation.
      for (let i = 0; i < 3; i++) {
        offsets.push((closed[i] - open[i]) / 1000);
        arc.push((midway[i] - (open[i] + closed[i]) / 2) / 1000);
      }
      return [...open, color, thumb && !style.staff ? 'thumb' + joint.at(-1) : joint];
    });
    mesh[joint] = { first, offsets, arc };
  }

  function finish() {
    blink.length = normals.length = positions.length;
    normals.fill(0, template.positions.length);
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
    for (const group of [locks, wisps]) {
      const softness = group === locks ? 0.29 : 0.62;
      for (const index of group) {
        const i = 3 * index;
        b.fromArray(positions, i);
        b.y -= 1.62;
        a.fromArray(normals, i).lerp(b.normalize(), softness).normalize().toArray(normals, i);
      }
    }
    mesh.jaw = jaw.slice(0, positions.length);
    mesh.finish = finishData.slice(0, positions.length);
    return mesh;
  }
  return { surface, oval, strand, grip, eye, sight, roughness, finish, setScalp };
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

function sculptFace(model, look, detail) {
  const { surface, oval, strand, roughness } = model;
  const { skin, hair, style, chef, beard, glasses, earrings, broad, expression, iris, freckles, mature } = look;
  const gentle = earrings && !chef;
  const warmth = tint(skin, new Color('#dd5741'), 0.28);
  const shadow = shade(skin, 0.63), brow = tint(hair, ink, 0.49);
  const eyes = [1608, 1607, 1609, 1606][expression] + (gentle ? -1 : 0);
  const spacing = [31.1, 30.5, 32.6, 31.5][expression] + 1.11 * broad;
  const width = [15.7, 15.5, 15.1, 15.6][expression] + (gentle ? 0.36 : 0);
  const jaw = (beard ? 5 : gentle ? -2.1 : 0) + 3.6 * broad;
  if (detail) return portrait(model, look, { eyes, spacing, width, jaw, gentle, brow });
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

// The close camera sees the underside of a diner's jaw. Carry the rings
// from the neck, over the chin, through both lips and up to the crown.
// The columns around the smile converge at its corners, opening onto
// the teeth as the jaw turns. All distances here are in bind millimetres.
function portrait(model, look, face) {
  const { surface, oval, strand, roughness } = model;
  const { skin, hair, broad, beard, style, expression, mature, chef, glasses, freckles, earrings } = look;
  const { jaw, gentle, eyes, spacing, brow } = face;
  const flush = skin.clone().multiply(new Color(1.21, 0.67, 0.64));
  const shadeSkin = shade(skin, 0.64);
  const lip = tint(shade(flush, 0.76), new Color('#b73c39'), gentle ? 0.49 : 0.21);
  const seam = tint(ink, new Color('#661c1f'), 0.33);
  const teeth = new Color('#ecdecd');
  const width = [30.1, 27.1, 28.7, 30.8][expression] + (beard ? 1.4 : 0);
  const lift = [6.4, 4.8, 5.6, 7.1][expression] + (gentle ? 0.76 : 0);
  const gap = [1.2, 0.56, 0.78, 1.78][expression] + (gentle ? 0.59 : 0);
  // Height, projection, opening offsets, lip colour and finish.
  const lips = [
    [-14.5, 98.5, -13.84, -4.3, shade(skin, 0.84)],
    [-11.2, 99.8, -14.68, -3.35, shade(skin, 0.76)],
    [-9.1, 102.4, -15.28, -2.85, tint(skin, lip, 0.27)],
    [-8.4, 104.7, -15.53, -2.39, tint(lip, skin, 0.25), 0.46],
    [-6.3, 107.9, -15.47, -1.87, lip, 0.39],
    [-4.2, 109.2, -15.4, -1.67, tint(lip, skin, 0.17), 0.32],
    [-2.42, 108.8, -15.29, -1.13, lip, 0.38],
    [-gap, 106.6, -14.95, -1.06, shade(lip, 0.47)],
    [-gap + 0.18, 104.2, -14.66, -0.67, seam],
    [-gap + 0.29, 100.4, -12.32, 0, shade(lip, 0.54)],
    [-gap + 0.38, 96.7, -8.6, 0, seam],
    [-0.06, 96.4, -5.67, 0, seam],
    [0.13, 103.9, -4.78, 0, shade(teeth, 0.71)],
    [gap + 0.72, 104.4, 0.87, 0, teeth],
    [gap, 106.4, 0.98, 0.12, seam],
    [gap + 0.43, 107.5, 1.24, 0.41, shade(lip, 0.68), 0.47],
    [gap + 1.69, 109.2, 1.22, 0.58, shade(lip, 0.84), 0.45],
    [gap + 3.68, 110.1, 0.96, 0.39, lip, 0.42],
    [gap + 5.6, 108.9, 0.51, 0.17, tint(lip, skin, 0.14), 0.47],
    [gap + 6.16, 108.1, 0.17, 0.07, tint(skin, lip, 0.23)],
    [gap + 7.03, 106.8, 0, 0, skin],
    [13.3, 104.8, -0.54, -0.12, skin],
  ];
  function mouth(i, d) {
    const [h, z, drop, retract, c, rough = 0.55] = lips[i];
    const t = 1 - 0.955 * d * d;
    const bow = gaussian((abs(d) - 0.23) / 0.18) - gaussian(d / 0.19);
    const curve = (i >= 17 && i <= 20 ? 0.92 : i === 16 ? 0.51 : i === 6 ? -0.34 : 0) * bow;
    const curl = lift * d * d + (expression === 1 ? -0.83 : 0.67) * d;
    const edge = Math.round(d * 12) % 3 === 0;
    const y = 1539.2 + curl + (h + curve + (i === 12 && edge ? 0.29 : 0)) * t;
    const corner = 96.5 - (width - 28) * 0.43 + broad * 0.31;
    const motion = [-2.42 * d, drop * t - 4.4 * d * d, retract * t - 0.92 * d * d];
    const tooth = i === 12 || i === 13;
    const contact = tooth ? (edge ? 0.12 : 0.056) + 0.82 * d * d : (i < 3 || i > 18 ? 0.33 : 0.69) * d ** 4;
    return [d * width, y, corner + (z - corner) * t, tint(c, seam, contact), 'head', 0, motion, 0, rough];
  }

  // Height, temple radius, front and rear depth, rise below the ears,
  // nose projection. The gradual rise turns an ellipse into a jaw angle.
  const neck = [
    [1410, 80, 77, 80], [1424, 76, 72, 74], [1436, 72, 68, 70], [1445, 69, 65.6, 67],
    [1450, 64, 58, 62], [1458, 55, 49, 56], [1467, 50, 44, 53], [1477, 48, 43, 53],
    [1483, 47.6, 45, 53.4, 2], [1489, 48, 49.5, 54, 5], [1494, 49, 55, 55.2, 10],
    [1496, 50, 58, 58, 14], [1495, 52, 68, 60, 21], [1493, 53.5, 78, 63, 28],
    [1493, 55, 86, 65, 32], [1495, 57, 92, 69, 34], [1499, 59, 96, 74, 34],
    [1504, 60.5, 99, 77, 33], [1509, 61.1, 100, 80, 31], [1514, 62, 99.2, 82, 29],
    [1519, 62.9, 97.4, 83, 26], [1522, 63.7, 97.3, 84, 25],
  ];
  const profile = [
    ...neck,
    ...lips.map((_, i) => {
      const t = i / (lips.length - 1);
      return [1525 + 27.5 * t, 64.4 + 4.7 * t, 98.5 + 5.8 * t, 84.7 + 7.3 * t, 23.5 - 15.1 * t];
    }),
    [1556, 70.1, 104.3, 92.4, 7, 0.5], [1560, 71, 103.8, 93, 5, 2.1],
    [1562, 71.5, 103, 93.5, 4, 5.9], [1564, 72, 102.6, 94, 3.5, 10.6],
    [1566, 72.6, 102.5, 94.5, 2.9, 16.2], [1568, 73.2, 102.7, 95, 2.3, 21.4],
    [1570, 73.8, 102.7, 95.5, 1.8, 24.2], [1573, 74.9, 102.8, 96, 1, 25.4],
    [1576, 75.9, 102.8, 96.6, 0.5, 24.8], [1579, 76.8, 102.9, 97.1, 0, 22.9],
    [1583, 77.9, 103.1, 97.7, 0, 19.8], [1587, 78.8, 103.3, 98.5, 0, 16.8],
    ...Array.from({ length: 17 }, (_, i) => {
      const y = 1591 + 2 * i;
      const w = 79.1 - 1.34 * blend(1595, 1612, y) + 0.62 * blend(1614, 1624, y);
      return [y, w, 103.6 + 0.5 * blend(1591, 1623, y), 99.3 + 3.9 * blend(1587, 1623, y), 0, 3.9 + 0.012 * (1620 - y) ** 2];
    }),
    [1627, 78.9, 104.5, 103.2, 0, 3.3],
    [1632, 79.2, 104.6, 102.9, 0, 2.1], [1639, 79.6, 104.3, 102.4, 0, 0.82],
    [1648, 79.5, 103.4, 101.8], [1660, 78.6, 101, 100.3], [1675, 75.4, 96, 97.7],
    [1689, 69.8, 88, 91.5], [1701, 61, 77, 82], [1711, 51, 64, 70],
    [1719, 39, 49, 54], [1725, 25, 31, 34], [1729, 0, 0, 0],
  ];
  const bridge = (gentle ? 0.88 : 1.02) + 0.036 * broad + 0.021 * expression;
  const faceWidth = [0.013, -0.024, 0.025, -0.013][expression];
  const root = tint(brow, shadeSkin, 0.12);
  const eye = eyelids(look, face);
  const marks = [], brows = [[], []], whiskers = [];
  function section(i, j, s, cornerWeight) {
    const [level, radius, front, back, rise = 0, ridge = 0] = profile[i];
    const w = radius * (1 + 0.014 * broad + faceWidth * blend(1495, 1583, level)) +
      0.68 * jaw * gaussian((level - 1535) / 33);
    // Concentrate the vertical loops around the nose and the mouth.
    let a = j <= 10 ? 0.026 * j : j <= 21 ? 0.26 + 0.049 * (j - 10) :
      j <= 27 ? [0.874, 0.962, 1.069, 1.201, 1.366, PI / 2][j - 22] : PI / 2 + (j - 27) * PI / 14;
    if (j < 21 && level < 1573) {
      const corner = Math.asin(width / w);
      const align = j < 12 ? Math.asin(j * width / (12 * w)) : corner + (0.799 - corner) * (j - 12) / 9;
      a += (align - a) * blend(1486, 1520, level) * (1 - blend(1553, 1573, level));
    }
    if (j < 24 && level > 1579 && level < 1639) {
      const inner = spacing - face.width, outer = spacing + face.width;
      const align = j < 6 ? inner * j / 6 : j <= 20 ? spacing + face.width * (j - 13) / 7 :
        outer + (w * sin(1.069) - outer) * (j - 20) / 4;
      a += (Math.asin(align / w) - a) * blend(1579, 1591, level) * (1 - blend(1623, 1639, level));
    }
    const side = sin(a), f = cos(a);
    const angle = 1 - Math.max(0, f) ** 1.36;
    let y = level + rise * angle;
    if (cornerWeight) {
      const corner = 1539.2 + lift + (expression === 1 ? -0.83 : 0.67) * s;
      y += (corner - y) * (1 - blend(11, 16, j)) * cornerWeight;
    }
    const turn = blend(0.54, 1.12, a) * blend(1495, 1516, y) * (1 - blend(1575, 1591, y));
    const angleWidth = 47.6 + 31.8 * blend(1494, 1586, y) + broad * 1.32 +
      0.63 * jaw * gaussian((y - 1548) / 26);
    const dx = side * (w + turn * (angleWidth - w));
    const tendon = gaussian((side - 0.75 + (1475 - y) * 0.004) / 0.147, (y - 1474) / 35);
    const throat = gaussian(dx / 12, (y - 1465) / 11);
    const round = 0.13 + 0.135 * blend(1492, 1574, level);
    const flank = blend(8, 42, dx) * blend(1495, 1526, level) * (1 - blend(1570, 1600, level));
    const plane = front + (103.2 - front - 0.079 * Math.max(0, 1560 - level)) * flank;
    const nape = y < 1494 || y >= 1623 ? back : 54 + 44.5 * blend(1495, 1589, y) + 4.7 * blend(1581, 1623, y);
    const z = f * (f > 0 ? plane * (1 + round * side * side) : nape) + 0.27 * (y - level - rise * angle);
    const neckLight = 0.95 - 0.1 * side ** 6 + 0.065 * tendon + 0.061 * throat -
      0.17 * gaussian((y - 1441) / 10) - 0.31 * blend(1462, 1493, y) * blend(0, 0.79, f);
    if (i < 11) return { dx, y, depth: z + f * (2.3 * tendon + 1.8 * throat), neckLight };
    const visible = blend(0, 0.44, f);
    const socket = visible * gaussian((dx - spacing) / 20.3, (y - eyes) / 12.6);
    const bone = visible * gaussian((dx - 31) / 21.7, (y - 1628) / 10.4);
    const cheek = visible * gaussian((dx - 44) / 19.1, (y - 1580) / 19.2);
    const apple = visible * gaussian((dx - 32.4) / 16, (y - 1570) / 19);
    const hollow = visible * gaussian((dx - 53) / 16.2, (y - 1544) / 19.8);
    const dimple = visible * gaussian((dx - width - 2) / 6.1, (y - 1545) / 6.8);
    const crease = visible * gaussian((dx - 21 - 0.48 * (1567 - y)) / 4.2, (y - 1558) / 15.3);
    const tip = gaussian((y - 1572) / 8);
    const wing = visible * gaussian((dx - 13.1 * bridge) / 5.9, (y - 1568.5) / 5.8);
    const nostril = visible * gaussian((dx - 9.2 * bridge) / 4.2, (y - 1564 - 0.073 * dx) / 1.67);
    const nose = visible * ridge * bridge * gaussian((dx / (bridge * (8.8 + 2.5 * tip))) ** (1 + 0.22 * tip));
    const bow = visible * gaussian((dx - 5.7) / 3.4, (y - 1554) / 7.6);
    const chin = visible * gaussian(dx / 20.7, (y - 1507) / 9.5);
    const depth = z + nose + 10.8 * wing - 3.85 * nostril + 1.93 * bow + 1.62 * chin -
      6.4 * socket + 3.7 * bone + 4.5 * cheek + 2.6 * apple - 1.87 * hollow -
      2.17 * dimple - (mature ? 2.31 : 1.67) * crease;
    const edge = 1518 + 6 * gaussian(dx / 16) + 85 * (1 - Math.max(0, f) ** 0.96);
    const stubble = (beard ? 0.97 : style === 6 ? 0.33 : 0) * (1 - blend(edge - 12, edge + 12, y)) *
      blend(-0.15, 0.18, f) * (1 - blend(1548, 1576, y) * blend(0.19, 0.44, f));
    const blush = 0.58 * cheek + 0.29 * apple + 0.43 * nose / 28 + 0.42 * wing;
    const shadow = (1 - blend(1565, 1571, y)) * (0.24 * nose / 24 + 0.17 * wing);
    const light = 1 - 0.53 * socket + 0.063 * bone - 0.087 * hollow - 0.21 * dimple -
      (mature ? 0.24 : 0.12) * crease - 0.58 * nostril - shadow - 0.11 * side ** 6 -
      0.33 * visible * (1 - blend(1494, 1516, y)) - 0.17 * blend(1637, 1667, y);
    const rough = 0.59 - 0.08 * cheek - 0.14 * nose / 28 + 0.15 * stubble;
    return { dx, y, depth, neckLight, side, f, light, blush, stubble, rough };
  }

  // Each loop returns along its opposite cheek. Reuse the symmetric
  // section, keeping the smile corners, skin colour and motion separate.
  const mirror = [];
  surface(profile.length, 68, (i, u) => {
    const [level, radius] = profile[i];
    if (!radius && u) return null;
    const j = Math.round(68 * Math.min(u, 1 - u)), s = u <= 0.5 ? 1 : -1;
    const lipRow = i - neck.length;
    const join = blend(0, 4, lipRow) * (1 - blend(17, 21, lipRow));
    const cornerWeight = j > 12 && j < 16 ? join : 0;
    if (s > 0 || cornerWeight) mirror[j] = section(i, j, s, cornerWeight);
    const { dx, y, depth, neckLight, side, f, light, blush, stubble, rough } = mirror[j];
    const x = s * dx;
    if (i < 11) return [x, y, depth, shade(skin, neckLight), 'throat'];
    const grain = sin(0.34 * x + 0.22 * y) * sin(0.13 * x - 0.53 * y);
    const tone = tint(tint(skin, flush, blush + 0.023 * grain), root, (0.91 + 0.033 * grain) * stubble);
    if (freckles && f > 0 && dx > 23 && dx < 58 && y >= 1570 && y <= 1587 && sin(i * 74.51 + j * 48.32 + s) > 0.89) {
      marks.push([x, y, depth]);
    }
    if (level === 1627 && j >= 6 && j <= 21) brows[s > 0 ? 1 : 0].push([x, y, depth]);
    if (level === 1556 && s > 0 && j <= 12) whiskers.push([x, depth]);
    const motion = mandible(x, y, depth);
    const fall = neckLight + (light + 0.012 * grain - neckLight) * blend(10, 15, i);
    const point = [x, y, depth, shade(tone, fall), 'head', 0, motion, -stubble, rough];
    // Brush the lower half of the jaw out along its normal. The existing
    // fibre coordinate adds tapered stubble to this thicker silhouette.
    if (beard && stubble) {
      const growth = 2.43 * stubble * (0.94 + 0.009 * grain) * blend(11, 15, i);
      point[0] += growth * s * side;
      point[1] -= growth * (1 - blend(1496, 1519, y));
      point[2] += growth * f;
    }
    if (j <= 12 && join) {
      const p = mouth(lipRow, s * j / 12);
      p[1] = y + (p[1] - y) * join;
      p[2] = depth + (p[2] - depth) * join;
      p[3] = tint(point[3], p[3], join);
      p[6] = p[6].map((v, j) => motion[j] + (v - motion[j]) * join);
      return p;
    }
    if (j >= 6 && j <= 20 && level >= 1591 && level <= 1623) {
      return eye.lid((level - 1591) / 2, (j - 13) / 7, point);
    }
    return point;
  });

  for (const [x, y, z] of marks) {
    const r = 0.69 + 0.48 * sin(x * 3 + y);
    oval([x, y, z], [r, 0.9 * r, 0.47], shade(flush, 0.49), [0, x / 81, 0], 5, 2);
  }
  for (const s of sides) {
    if (chef || style !== 1 && style !== 5) {
      const ear = [[0, 5.1], [0.28, 5.8], [0.44, 8.6], [0.56, 8.9], [0.68, 6.8],
        [0.77, 7.1], [0.87, 11.4], [0.95, 11.7], [1, 8], [0.89, -1], [0.61, -7], [0, -11]];
      surface(ear.length, 18, (i, u) => {
        const [r, relief] = ear[i];
        if (!r && u) return null;
        const a = tau * u, y = r * cos(a) * (28.6 + 1.17 * cos(a));
        const x = r * sin(a) * (15.7 + 3.6 * cos(a));
        const lobe = gaussian((y + 22) / 6), crest = gaussian((r - 0.52) / 0.17);
        const h = relief + (3.4 * crest * sin(2 * a) * s + 2.2 * lobe);
        const tone = tint(skin, flush, 0.51 + 0.19 * lobe);
        const color = shade(tone, 0.44 + 0.54 * blend(5, 11, h) + 0.07 * lobe);
        return [s * (80.1 + 0.79 * h + 0.128 * y) + 0.61 * x, 1590 + y, 0.61 * h - 0.79 * x * s - 0.2 * y, color];
      });
      oval([80.8 * s, 1586.1, 13.6], [3.83, 5.84, 3.71], tint(skin, flush, 0.34), [0, 0, -0.12 * s], 8, 4);
      if (earrings) {
        oval([84.3 * s, 1565.5, 11.8], [3.65, 3.65, 3.65], brass, undefined, 8, 4);
        oval([84.3 * s, 1559.7, 11.8], [3.13, 4.86, 3.13], linen, undefined, 8, 4);
      }
    }
    portraitEye(model, look, face, s, brows[s > 0 ? 1 : 0], eye);
    if (glasses) {
      roughness(0.34);
      const rim = new Color('#472e2a');
      const arc = Array.from({ length: 29 }, (_, i) => {
        const t = tau * i / 28;
        return [s * (spacing + 1) + 27 * cos(t), eyes - 1 + 18.6 * sin(t), 113 - s * 9.1 * cos(t), 1.86 + 0.18 * sin(t)];
      });
      strand(arc, rim, 1, 5);
      strand([[s * (spacing + 23), eyes + 9.8, 105.5, 1.94], [s * 62, eyes + 10.4, 102, 2.16],
        [s * 66, eyes + 10, 94, 1.72], [s * 87, eyes + 4, 17, 1.82],
        [s * 88, eyes + 2, 5, 2.24], [s * 84, eyes - 11, -18, 0]], rim, 1, 5);
      oval([s * 62, eyes + 10.4, 102.8], [2.49, 2.49, 2.49], brass, undefined, 7, 3);
      roughness(0.57);
    }
    if (beard || style === 6) {
      surface(7, 24, (i, u) => {
        const t = s > 0 ? u : 1 - u;
        const column = Math.round(t * 24) / 2;
        const [x0, z0] = whiskers[Math.floor(column)], [x1, z1] = whiskers[Math.ceil(column)];
        const x = (x0 + x1) / 2;
        const hair = sin(PI * 15 * t + 0.73 * i);
        const y = 1546.4 + 1.3 * cos(t * 1.73 * PI) - t * 2.31 + 0.47 * hair +
          (beard ? 10.43 : 8.61) * (0.78 + 0.37 * sin(PI * t) - 0.74 * t ** 3) * i / 6;
        const z = 0.235 * (z0 + z1) + 0.53 * (108.8 - 9.86 * t * t) +
          [0.11, 2.17, 3.27, 3.14, 2.57, 1.16, -0.74][i] + 0.24 * hair;
        const c = shade(brow, [0.66, 0.87, 1.08, 1.25, 1.08, 0.87, 0.66][i] + 0.24 * hair);
        return [s * x, y, z, c, 'head', 0, undefined, 14 + x * 1.31 - i * (1.36 + t * 0.62), 0.58];
      }, false);
    }
  }
  if (glasses) strand([[-9, eyes + 2, 121, 1.9], [-4, eyes + 5.1, 122, 1.8],
    [0, eyes + 5.9, 122.6, 1.91], [4, eyes + 5.1, 122, 1.8], [9, eyes + 2, 121, 1.9]], ink, 1, 5);
}


// The iris stays round. The lids ride over the corneal dome rather than
// scaling the pupil with the blink. Both rims meet below the eye centre.
function eyelids({ skin, expression, mature }, { eyes, width, gentle, brow }) {
  const h = [5.86, 5.8, 5.63, 5.74][expression] + (gentle ? 0.36 : 0) - (mature ? 0.38 : 0);
  const slope = [0.082, 0.014, 0.048, 0.062][expression];
  const arch = d => 0.066 + 0.934 * Math.max(0, 1 - d * d) ** 0.74;
  const center = d => eyes + slope * d * width;
  const top = d => center(d) + h * arch(d) * (1 - 0.19 * d);
  const low = d => center(d) - h * arch(d) * (0.81 + 0.126 * d);
  const depth = (d, y) => 100.9 - 4.65 * d - 3.82 * d * d - 0.027 * (y - center(d)) ** 2;
  const rim = skin.clone().multiply(new Color(1.08, 0.64, 0.66));
  const duct = tint(rim, skin, 0.21), lash = tint(ink, brow, 0.28);
  // Continue the loops of the cheek up over the lower rim, behind the
  // opening and out through the top lash and fold. The first and last
  // rows stay on the face, giving both lids the same tangent as the skin.
  const rows = [
    null, [-8.8, -0.36, shade(skin, 0.87), 0, 0.46],
    [-5.3, 0.17, shade(skin, mature ? 0.68 : 0.81), 0, 0.85],
    [-3.1, 0.62, shade(skin, 0.97), 0.15], [-1.7, 0.94, shade(skin, 0.91), 0.47],
    [-0.61, 1.09, shade(rim, 0.82), 0.96], [0, 0.89, rim, 1],
    [0.09, -0.81, duct, 1], [0, -1.44, lash, 0], [0.14, -0.79, lash, 1],
    [-0.63, 1.16, lash, 1], [0.43, 1.71, lash, 1], [1.39, 1.43, shade(rim, 0.74), 0.92],
    [2.87, 1.18, shade(skin, 0.87), 0.74], [4.7, 0.37, shade(rim, 0.59), 0.42],
    [6.72, 0.82, shade(skin, 0.87), 0, 0.76], null,
  ];
  function lid(i, d, base) {
    if (!rows[i]) return base;
    const [offset, relief, c, weight, amount = 1] = rows[i];
    const t = arch(d), upper = i > 8;
    const open = i === 8 ? center(d) : upper ? top(d) : low(d);
    const close = center(d) - (upper ? 2.19 : 1.67) * t;
    const y = open + offset * (0.37 + 0.63 * t);
    const move = (close - open) * weight;
    const z = depth(d, y) + relief * (0.51 + 0.49 * t);
    const blink = weight ? [move, depth(d, y + move) - depth(d, y)] : 0;
    const tone = tint(c, duct, d ** 6 * (d > 0 ? 0.72 : 0.88));
    return [base[0], base[1] + amount * (y - base[1]), base[2] + amount * (z - base[2]),
      tint(base[3], tone, amount), 'head', blink, undefined, 0, 0.52];
  }
  return { low, top, depth, duct, lid, slope };
}

function portraitEye({ surface, strand, sight }, look, face, s, browRow, { low, top, depth, duct, slope }) {
  const { skin, iris, beard, expression } = look;
  const { eyes, spacing, width, gentle, brow } = face;
  const x = d => s * (spacing + width * d);
  const sclera = new Color('#d1ceca');
  const recess = [0, -1.52];
  surface(7, 18, (i, u) => {
    const d = s * (2 * u - 1), y = low(d) + (top(d) - low(d)) * i / 6;
    const tone = tint(sclera, duct, (d < 0 ? 0.91 : 0.64) * Math.abs(d) ** 2.75);
    const c = shade(tone, [0.63, 0.81, 0.94, 0.94, 0.91, 0.79, 0.69][i]);
    return [x(d), y, depth(d, y), c, 'head', recess, undefined, top(d) - 800, 0.28];
  }, false);
  sight(s * spacing, s * width, eyes, s * slope, () => {
    const radius = [1, 0.938, 0.86, 0.69, 0.53, 0.425, 0];
    const inner = tint(iris, new Color('#90612f'), 0.36);
    surface(radius.length, 22, (i, u) => {
      const r = radius[i], a = tau * u;
      if (!r && u) return null;
      const d = (s * 6.23 * r * cos(a) - 0.71) / width;
      const y = eyes + 0.53 + 6.23 * r * sin(a);
      const fibers = 0.16 * cos(9 * a + expression) + 0.12 * sin(6 * a + i * 0.52);
      const light = [0.13, 0.34, 0.9, 1.21, 0.91][i] * (1 - 0.43 * sin(a) + fibers);
      const tone = i > 4 ? shade(ink, 0.39) : shade(i === 4 ? inner : iris, light);
      return [x(d), y, depth(d, y) + 0.28 + 0.49 * (1 - r * r), tone, 'head', recess, undefined, top(d) - 800, 0.22];
    });
    for (const [dx, dy, r] of [[-1.81, 1.96, 1.14], [2.34, -1.4, 0.47]]) {
      surface(3, 8, (i, u) => {
        if (i === 2 && u) return null;
        const a = tau * u, t = [1, 0.57, 0][i];
        const d = (s * (dx + r * t * cos(a)) - 0.71) / width;
        const y = eyes + dy + r * t * (0.83 * sin(a) + 0.22 * cos(a));
        return [x(d), y, depth(d, y) + 0.97 - 0.15 * t, shade(linen, i ? 1.3 : 0.42), 'head', recess, undefined, 0, 0.17];
      });
    }
  });

  const lift = [1.64, s * 1.78, 0.63, 1.34][expression];
  const thick = beard ? 1.23 : expression === 1 ? 0.32 : -0.09;
  const hairs = [];
  surface(6, browRow.length - 1, (i, u) => {
    const [x, , depth] = browRow[Math.round((browRow.length - 1) * u)];
    const t = s > 0 ? u : 1 - u;
    const high = 1626.4 + lift + (gentle ? 5.33 : 4.1) * sin(PI * t * 0.92) - 4 * t ** 4;
    const span = (6.41 + thick) * (0.26 + 0.79 * sin(PI * t) ** 0.46 + 0.19 * cos(PI * t));
    const y = high + (i / 5 - 0.5) * span;
    const z = depth + [-0.42, 0.73, 1.28, 1.17, 0.65, -0.17][i] - 0.017 * (y - 1627) ** 2;
    const c = tint(brow, skin, [0.11, 0.021, 0, 0.012, 0.036, 0.16][i] + 0.17 * (1 - t) ** 6);
    if (i === 2 && t < 0.89) hairs.push([x, y, z, span, t]);
    return [x, y, z, c, 'head', 0, undefined, 7 + 37 * t - i * (0.31 + t), 0.62];
  }, false);
  for (const [x, y, z, span, t] of hairs) {
    strand([[x - 0.87 * s, y - span * 0.41, z - 0.68, 0], [x, y, z + 0.06, 0.39],
      [x + (1.07 + 2.41 * t) * s, y + (0.45 - 0.31 * t) * span, z - 2.73 * t, 0]], shade(brow, 0.68 + 0.18 * sin(x)), 0.69, 4);
  }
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

function hairdo({ surface, strand, roughness }, { style, chef, hair, apron, mature }, detail) {
  const bob = !chef && (style === 1 || style === 5);
  const curly = !chef && (style === 3 || style === 7);
  const tied = style === 2 && !chef;
  const partSide = [0, 1, 6].includes(style) ? 1 : -1;
  const height = chef ? 1740 : curly ? style === 3 ? 1772 : 1765 : tied ? 1749 : style === 0 ? 1766 : 1759;
  const volume = chef ? 1 : tied ? 3 : curly ? style === 3 ? 19 : 11 : bob ? 13 : 4;
  const segments = detail ? (chef ? 72 : 88) : chef ? 24 : curly ? 38 : tied ? 36 : bob ? 40 : 42;
  const levels = detail ? (chef ? 15 : bob ? 22 : 19) : chef ? 10 : bob ? 14 : tied ? 12 : 13;
  const high = style === 4 ? 13 : style === 0 ? 8 : style === 6 ? -6 : 0;
  const sweep = bob ? 0.24 : tied ? 0.21 : curly ? -0.22 : 0.38;

  // A scalp-grown hairline beneath an asymmetric part. The first two
  // rows return underneath the locks, including at the temples and nape.
  // Compress the locks under the inside of the hat band.
  function fitted(x, y, z, tone, joint, fiber, polish) {
    if (chef && detail) {
      const radius = Math.hypot(x * 0.868, z * 0.884 / 1.12);
      const factor = 1 - blend(1626, 1652, y) * Math.max(0, 1 - 96.5 / radius);
      x *= factor; z *= factor;
    }
    return [x, y, z, tone, joint, 0, undefined, fiber, polish];
  }
  function rootAt(u) {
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
      if (detail) edge -= 15.4 * gaussian((alpha + 0.56) / 0.24) * facing;
    } else if (curly) {
      edge += 8.5 * sin(8 * root) + 4.7 * alpha - 7 * temple;
    } else {
      edge += 5 * gaussian((face - 0.52) / 0.167) - (tied ? 13 : 23) * temple;
    }
    if (detail) edge += 1.78 * sin(24 * root + 0.7 * style) + 1.24 * cos(31 * root) +
      (bob ? 0 : 4.73 * blend(0.15, 0.87, -face));
    return { root, alpha, facing, part, edge, longSide: gaussian((alpha + 0.46) / 0.5) };
  }
  function scalp(i, { root, alpha, facing, part, edge, longSide }) {
    // Turn the roots towards the part and draw the long locks around
    // the crown. A low frequency wave gives the silhouette a loose lift.
    const t = Math.max(0, (i - 1) / (levels - 1));
    const flow = sin(PI * t);
    const swash = sweep * flow * (0.27 + 0.86 * facing) * (1 - 0.83 * part);
    const a = root + partSide * (swash + 0.034 * sin(7 * root + 5.1 * t) * flow);
    const side = sin(a), front = cos(a);
    const start = Math.max(0, (1639 - edge) / (height - edge));
    const arch = t <= start ? t : start + (1 - start) * sin(PI / 2 * (t - start) / (1 - start));
    const y = edge + (height - edge) * arch + (bob && !i ? 12 : 0);
    const crown = Math.sqrt(Math.max(0, 1 - (Math.max(0, y - 1639) / (height - 1639)) ** 2));
    const tuck = detail ? i === 0 ? (bob ? 0.69 : 0.75) : 0.954 + 0.046 * blend(0.84, 2.32, i) :
      [bob ? 0.69 : 0.82, 0.973, 1.02][i] ?? 1;
    const nape = (0.073 + (detail ? 0.116 : 0.205) * Math.max(0, -front)) * (1 - blend(1526, 1605, y));
    const taper = bob ? 1 - 0.17 * (1 - blend(0, 0.21, t)) : 1 - nape;
    const tip = detail && !bob ? 1 - 0.088 * blend(0.33, 0.99, -front) * (1 - blend(0, 0.22, t)) : 1;
    const radius = crown * tuck * taper * tip;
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
    const texture = detail ? 0.13 * sin(26 * root - 3.61 * t) + 0.085 * cos(38 * root + 4 * t) : 0;
    const tone = i < 2 ? (detail && i ? 0.53 : 0.34) : 0.92 * light + 0.08 + texture;
    const relief = lift * 0.42 + (curly ? ripple * 3.69 * (1 - t) : 0);
    const fiber = 12 + (root + PI) * 88 + 2.9 * sin(6 * root + 6 * t) + 1.6 * ripple;
    return fitted(x, y + relief + (detail && !i && !bob ? 4.3 : 0), z,
      shade(gray, tone), 'head', fiber, 0.54 - 0.029 * ripple);
  }
  const roots = Array.from({ length: segments }, (_, j) => rootAt(j / segments));
  surface(levels + 1, segments, (i, u) => i === levels && u ? null : scalp(i, roots[Math.round(u * segments)]));
  // The jaw can turn clear of the inner edge of a bob. Return the
  // underside of its hem into the head, with the same growth direction.
  if (detail && bob) {
    const hem = roots.map(root => scalp(0, root));
    surface(5, segments, (i, u) => {
      const [x, y, z, , , , , fiber] = hem[Math.round(u * segments)];
      const t = 1 - i / 4;
      return [x * (1 + 0.13 * sin(PI * t) - 0.18 * t), y + Math.max(12, 1632 - y) * t,
        z * (1 - 0.28 * t), shade(hair, 0.34 + 0.17 * sin(PI * t)), 'head', 0, undefined, fiber, 0.64];
    });
  }
  if (detail) {
    // Taper each swept panel at both ends and roll its edges into the
    // underlying hair. The shortest strands curl loose at the temples.
    const count = chef ? 46 : curly ? 58 : 54;
    for (let n = 0; n < count; n++) {
      const phase = n * 13.947 + 3.12 * style;
      const root = (n + 0.5 + 0.23 * sin(phase)) / count;
      if (abs(root - 0.5) > 0.351) continue;
      const start = n % 4 === 2 ? 0.14 + 0.08 * sin(phase * 3) : 0;
      const length = (0.69 + 0.19 * cos(phase * 0.71) - 0.43 * start) *
        (1 - 0.32 * blend(0.17, 0.36, abs(root - 0.5)));
      const width = (0.44 + 0.12 * cos(phase * 2.3)) / count;
      const tip = start ? 0 : 2.65 + 1.53 * sin(phase * 3.9) + (bob ? 2.6 : curly ? 2.35 : tied ? -1.1 : 0);
      const rows = curly ? 10 : 8;
      surface(rows + 1, 4, (i, u) => {
        const across = u * 2 - 1, rise = (i / rows) ** 1.42;
        const t = start + rise * length;
        const spread = 0.057 + 0.94 * sin(PI * i / rows) ** 0.62;
        const wave = sin(phase + (curly ? 9.61 : 5.16) * t);
        const arc = root + width * (across * spread + (curly ? 0.94 : 0.53) * wave);
        const [x, y, z, base, , , , fiber] = scalp(1 + t * (levels - 1), rootAt(arc));
        const crest = (curly ? 3.68 : bob ? 2.74 : tied ? 1.44 : 2.02) * (1 + 0.27 * wave);
        const h = (crest * (1 - across * across) - 0.87 * across * across) * spread -
          1.74 * (1 - spread) - (bob ? 0 : 3.61 * (1 - rise) ** 8 * blend(24, 92, -z));
        const tilt = Math.max(y - 1632, 0);
        const scale = h / Math.hypot(x, tilt, z);
        const light = 0.97 + 0.21 * cos(phase * 1.77) + 0.17 * wave + 0.21 * spread - 0.14 * across * across;
        return fitted(x * (1 + scale), y + tilt * scale - tip * (1 - rise) ** 14, z * (1 + scale),
          tint(base, shade(hair, light), 0.72 - 0.55 * across * across), 'wisp', fiber, 0.51 + 0.032 * wave);
      }, false);
    }
  }

  // Locks share a darker underside and a band of reflected light on the
  // crest. Reverse the sweep for partings on the opposite temple.
  function lock(path, thickness, light = 1, segments = 6) {
    // Bisect the control polygon with the midpoint Catmull–Rom mask.
    const points = [];
    const tuck = curly ? 21 : bob ? 19 : tied ? 8 : 12;
    for (let i = 0; i < path.length; i++) {
      const [x, y, z, r] = path[i];
      const p = [x * partSide, y, z - (tuck + (detail && !r ? 5.8 : 0)) * blend(65, 100, z), r];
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
      const highlight = detail ? 0.18 * sin(4 * tau * u - i * 0.61) : 0;
      return shade(hair, light * (0.68 + 0.35 * shine + 0.27 * sin(tau * u) + highlight));
    }, thickness, detail ? segments + 3 : segments, 'lock');
  }

  if (chef) {
    roughness(0.84);
    const white = new Color('#fff8e7');
    const band = [[1657, 108], [1661, 117], [1667, 119], [1674, 118], [1719, 118], [1725, 114], [1734, 92]];
    if (detail) band.splice(0, 1, [1656, 91], [1656, 114], [1657, 116]);
    surface(band.length, detail ? 48 : 22, (i, u) => [sin(tau * u) * band[i][1], band[i][0],
      cos(tau * u) * band[i][1] * 1.12, i < (detail ? 5 : 3) ? apron : white]);
    const puff = [[1716, 101], [1727, 131], [1754, 148], [1794, 142], [1819, 119], [1833, 68], [1835, 0]];
    surface(puff.length, detail ? 60 : 30, (i, u) => {
      const [y, width] = puff[i];
      if (!width && u) return null;
      const a = tau * u, r = width * (1 + 0.066 * cos(10 * a));
      return [r * sin(a), y, r * cos(a) * 1.04 - 8, shade(white, i < 2 ? 0.7 : 0.94 + 0.12 * cos(10 * a))];
    });
  } else if (tied) {
    // The bun curls over its own centre and gathers into a narrow tie.
    const knot = [[1703, 28], [1718, 42], [1731, 49], [1735, 44], [1742, 56],
      [1755, 66], [1780, 64], [1805, 51], [1815, 33], [1813, 17], [1802, 0]];
    surface(knot.length, detail ? 48 : 18, (i, u) => {
      const [h, r] = knot[i];
      if (!r && u) return null;
      const a = u * tau + i * 0.27, twist = sin(a * 5 - i * 0.77);
      const radius = r * (1 + 0.083 * twist + (detail ? 0.031 * sin(13 * a - 2.17 * i) : 0));
      const c = i < 3 ? apron : shade(hair, i === 3 ? 0.47 : 1 + 0.29 * twist);
      return [radius * sin(a) + (h - 1735) * 0.21, h + radius * 0.137 * cos(a),
        -82 + radius * cos(a) - (h - 1735) * 0.19, c, 'head', 0, undefined, i < 3 ? 0 : 5 + u * 334, 0.47];
    });
    lock([[32, 1708, 83, 0], [14, 1681, 118, 8], [-7, 1661, 125, 8],
      [-23, 1657, 126, 5.8], [-40, 1654, 121, 3.6], [-58, 1657, 109, 0]], 0.66);
    lock([[-72, 1663, 84, 0], [-87, 1637, 78, 7], [-83, 1613, 81, 4.2],
      [-87, 1596, 75, 2.6], [-81, 1586, 73, 0]], 0.66, 1.14, 5);
    lock([[71, 1665, 80, 0], [88, 1642, 72, 7], [85, 1618, 73, 4], [90, 1602, 63, 0]], 0.61, 1.06, 5);
    if (!detail) lock([[-24, 1656, 123, 0], [-46, 1654, 121, 1.7], [-62, 1648, 109, 1.3], [-77, 1643, 91, 0]], 0.62, 1.31, 4);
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
    const rise = detail ? 8 : 0;
    lock([[35, 1697, 112, 0], [13, 1685, 124, 7.5], [-18, 1666, 136, 9.5],
      [-45, 1646 + rise, 130, 7.2], [-69, 1632 + rise, 109, 4.8], [-80, 1616 + rise, 98, 0]], 0.66, 1.13);
    for (const s of sides) {
      const end = (style === 1 ? 1459 : 1498) + 14 * s;
      if (detail) {
        lock([[90 * s, 1582, 54, 0], [104 * s, 1558, 47, 12], [101 * s, end + 39, 48, 11],
          [92 * s, end + 23, 46, 8], [82 * s, end + 7, 37, 0]], 0.78, 1.07, 5);
      } else {
        lock([[95 * s, 1582, 54, 0], [114 * s, 1558, 47, 11], [108 * s, end + 32, 58, 9],
          [94 * s, end + 2, 67, 6], [87 * s, end - 6, 39, 0]], 0.78, 1.07, 5);
      }
    }
  } else {
    const dz = style === 4 ? 8 : 0;
    lock([[35, 1696, 100, 0], [21, 1686 + dz, 127, 8.5], [-8, 1665 + dz, 139, 13],
      [-35, 1655 + dz, 140, 9], [-59, 1653 + dz, 122, 4], [-76, 1658 + dz, 93, 0]], 0.62, 1.06);
    lock([[-16, 1672 + dz, 122, 0], [-33, 1664 + dz, 144, 7], [-52, 1649 + dz, 126, 6],
      [-66, 1642 + dz, 114, 3], [-74, 1634 + dz, 95, 0]], 0.63, 1.21, 5);
    if (style === 6) {
      if (!detail) lock([[76, 1665, 71, 0], [91, 1638, 66, 5.4], [95, 1611, 54, 3.9], [93, 1592, 51, 0]], 0.66);
      lock([[18, 1702, 107, 0], [1, 1681, 139, 5.2], [-7, 1662, 144, 4.8],
        [-24, 1646, 139, 3.2], [-37, 1642, 126, 0]], 0.67, 1.19);
    }
  }
}

// Find the surface of the finished shirt where a stitch goes through it.
// Interpolate along the rings first and then between them. This accommodates
// different cuts and waist folds at construction time without a runtime rig.
function stitchAt(rings, x, y, back = false) {
  const centre = back ? 8 : 16;
  const step = (x < 0) !== back ? -1 : 1;
  let low, depth;
  for (const ring of rings) {
    let a = ring[centre % 16];
    for (let j = 1; j <= 4; j++) {
      const b = ring[(centre + step * j) % 16];
      if (abs(x) <= abs(b[0]) || j === 4) {
        const w = Math.min(1, (x - a[0]) / (b[0] - a[0]));
        const h = a[1] + (b[1] - a[1]) * w, z = a[2] + (b[2] - a[2]) * w;
        if (y <= h) return low === undefined ? z : depth + (z - depth) * (y - low) / (h - low);
        low = h; depth = z;
        break;
      }
      a = b;
    }
  }
  return depth;
}

function shirtBody({ surface }, { shirt, cut, broad, formal, staff, weave }) {
  const trim = shade(shirt, 0.65), hood = !staff && cut === 2;
  const ease = staff ? 0 : (hood ? 27 : cut === 4 ? 17 : 0) + broad * 13;
  const hem = staff ? 946 : hood || formal ? 877 : 927 + (cut % 2) * 15;
  const rows = [
    [hem, 144, 94, trim], [hem + 5, staff ? 154 : 166, staff ? 109 : 117, trim],
    [hem + 26, staff ? 156 : 166, staff ? 109 : 117, trim], [hem + 32, staff ? 154 : 171, staff ? 109 : 120],
    [1020, 155, staff ? 101 : 116], [1046, 160, staff ? 107 : 119], [1073, 154, staff ? 102 : 114],
    ...(!staff ? [[1090, 158, 118], [1112, 157, 115], [1156, 167, 120]] : []),
    [1210, 178, staff ? 116 : 123], [1288, 202, 125], [1326, 213, 122],
    [1355, 212, 115], [1383, 204, 96], [1402, 141, 75], [1416, 71, 65],
  ];
  const rings = rows.map(() => []);
  surface(rows.length, 16, (i, u) => {
    const [y, width, depth, c = shirt] = rows[i];
    const a = tau * u, x = sin(a), z = cos(a);
    const extra = ease * (1 - blend(1090, 1340, y));
    const shape = 1 + 0.09 * sin(2 * a) ** 2;
    // Ease gathers above the waistband. Tension under either arm pulls
    // these ridges up at an angle without lifting the hems out of place.
    const underarm = abs(x) ** 4 * (1 - blend(1216, 1340, y));
    const ripple = cos(6 * a + y / 83) * (1 - blend(hem, 1280, y));
    const tuck = y === 1020 || y === 1073 || y === 1112 ? -1 : y === 1046 || y === 1090 ? 1 : 0;
    const gather = tuck * (0.18 + 0.66 * abs(x)) * (staff || formal ? 0.45 : 1);
    const fold = 0.56 * ripple + 0.42 * gather;
    const seam = abs(x) ** 11;
    const contact = (y > 1380 ? 0.11 : 0) + (i === rows.length - 1 ? 0.21 : 0);
    const light = 1 + 0.19 * ripple + 0.23 * gather - seam * 0.17 - underarm * 0.14 - contact;
    const arc = piece(i < 3 ? rib : weave, u, 867 + 1.1 * (width - 150));
    const height = y + fold * 7 - seam * 5 + (tuck ? 14 * x + 5 * sin(3 * a + i * 0.44) : 0);
    const point = [x * shape * (width + extra + 5 * fold), height, z * shape * (depth + extra * 0.75 + fold * 6),
      shade(c, light), 'trunk', 0, undefined, arc, formal ? 0.78 : 0.87];
    rings[i].push(point);
    return point;
  });
  return (x, y, back) => stitchAt(rings, x, y, back);
}

// Dress both the short and long sleeves through the entire shoulder cap.
// Extra rings hold the outside of the elbow during the serving reach.
function sleeves({ surface }, { skin, shirt, formal, staff, broad, longSleeve, weave }) {
  const trim = shade(shirt, 0.68);
  const cuff = staff || formal ? linen : shade(shirt, longSleeve ? 0.64 : 1.24);
  // One continuous surface from the hand pads to the shoulder. The last
  // column sets depth independently of width at the palm and forearm.
  const warm = skin.clone().multiply(new Color().setRGB(1.08, 0.88, 0.84));
  const palm = [
    [701, 350, 0, 33, skin], [707, 350, 29, 33, skin, 13],
    [715, 350, 39, 32, skin, 20], [737, 349, 41, 30, skin, 25],
    [771, 349, 39, 24, skin, 26], [804, 345, 32, 21, skin, 27], [825, 344, 34, 18, shade(skin, 0.92), 30],
  ];
  const arm = longSleeve ? [
    [843, 342, 36, 17, skin], [850, 341, 37, 17, trim], [854, 341, 46, 17, cuff], [894, 334, 49, 14, cuff],
    [899, 334, 48, 14, trim], [909, 333, 57, 14], [926, 331, 54, 13],
    [958, 325, 64, 10], [1003, 317, 67, 8], [1037, 310, 65, 5], [1062, 306, 69, 2],
    [1080, 302, 66, 1], [1103, 296, 68, 0], [1132, 287, 67, 1],
  ] : [
    [848, 341, 37, 17, skin, 36], [891, 335, 43, 15, skin],
    [954, 324, 52, 10, skin, 50], [986, 320, 56, 9, skin, 54], [1016, 314, 56, 7, skin, 55],
    [1046, 309, 56, 4, tint(skin, warm, 0.55)], [1070, 305, 53, 3, shade(warm, 0.94)], [1102, 297, 61, 1, tint(skin, warm, 0.5)],
    [1129, 290, 63, 1, shade(skin, 0.68)], [1133, 289, 68, 1, shade(cuff, 0.47)],
    [1143, 285, 74, 1, cuff], [1164, 279, 75, 1, cuff], [1170, 278, 70, 1, trim],
  ];
  const rows = [...palm, ...arm, [1183, 275, 74, 0], [1216, 266, 74, 0], [1251, 255, 78, 0],
    [1287, 237, 81, 0], [1319, 218, 80, 0], [1350, 207, 74, 0],
    [1373, 195, 61, 0], [1387, 189, 50, 0], [1394, 175, 0, 0]];
  for (const s of sides) surface(rows.length, 10, (i, u) => {
    const [y, center, r, depth, c = shirt, pad] = rows[i];
    if (!r && u) return null;
    // Stagger the ring above the elbow to soften the outer contour.
    const roll = y === 1102 ? 0.2 : 0;
    const a = tau * u + roll, x = sin(a), z = cos(a), outside = s * x;
    const cloth = y > 1132 || (longSleeve && y >= 850);
    const crease = cloth ? (1 - blend(1160, 1310, y)) * sin(a * 3 + y / 41)
      * (longSleeve ? blend(850, 884, y) : blend(1136, 1170, y)) : 0;
    const tucked = cloth && longSleeve && [926, 1037, 1080].includes(y);
    // Round the thumb side and leave a flatter edge along the ulna.
    const muscle = cloth ? 0 : blend(836, 974, y) * (1 - blend(1002, 1070, y));
    const ridge = muscle * Math.max(0, 0.83 * outside - 0.56 * z) ** 3;
    const ulna = muscle * Math.max(0, -0.7 * outside - 0.71 * z) ** 4;
    const shape = r * (1 + 0.053 * crease + 0.023 * broad - 0.058 * blend(1070, 1230, y)) + 3.5 * ridge;
    const fold = crease * 0.136 - (tucked ? 0.22 : 0);
    const shadow = 0.16 * Math.max(0, -outside) * blend(1040, 1250, y) * (1 - blend(1250, 1340, y));
    const wristCrease = y === 825 ? 0.12 * Math.max(z, 0) : 0;
    const hue = shade(c, 0.96 + fold - shadow + outside * 0.048 + 0.115 * ridge - 0.17 * ulna - wristCrease);
    const drape = (y < 1250 ? 0.14 + 0.09 * blend(1080, 1130, y) : -0.10) * r * outside * blend(810, 880, y);
    const thickness = pad ? pad * z + 6 * outside * (1 - blend(740, 820, y)) : z * shape * (cloth ? 1.04 : 1);
    const tag = cloth ? piece(y < (longSleeve ? 900 : 1171) ? rib : weave, u + 0.05, 393) : 0;
    return [s * (center - 5 * blend(1180, 1330, y)) + x * shape, y + drape + 7 * crease + (tucked ? 10 * z : 0),
      depth + thickness - 2 * ridge, hue, 'sleeve', 0, undefined, tag];
  });
}

function guestOutfit({ surface, oval, strand }, { shirt, cut, formal }, fit) {
  const trim = shade(shirt, 0.59);
  const hood = cut === 2, cardigan = cut === 4;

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
      const bulge = !i || abs(t) === 1 ? 1.9 : 3 + (1 - t * t) * 11;
      return [w * t, y, fit(w * t, y) + bulge, abs(t) === 1 || !i ? trim : shade(shirt, 1.11),
        'trunk', 0, undefined, panel(oxford, w * t)];
    }, false);
    for (const s of sides) {
      const y = 1240 + s * 16;
      strand([[28 * s, 1390, 117, 4], [32 * s, 1330, 134, 4], [35 * s, 1290, 135, 4], [38 * s, y, 133, 4]], linen, 1, 4, 'trunk');
      strand([[38 * s, y + 7, 133, 5], [39 * s, y - 11, 132, 5], [39 * s, y - 14, 132, 0]], brass, 1, 4, 'trunk');
    }
  }
  if (cardigan) {
    const opening = [[966, 39], [979, 39], [1021, 39], [1046, 38], [1080, 38],
      [1156, 41], [1240, 47], [1320, 63], [1362, 75], [1395, 78]];
    surface(opening.length, 6, (i, u) => {
      const [y, width] = opening[i], t = u * 2 - 1, x = t * width;
      const edge = abs(t) === 1;
      const rise = edge || !i ? 2 : y > 1350 ? 11 : 7;
      return [x, y, fit(x, y) + rise, edge ? trim : linen,
        'trunk', 0, undefined, panel(oxford, x)];
    }, false);
  }
  if (formal) {
    const lapel = [[1092, 6], [1156, 22], [1214, 40], [1327, 75], [1360, 81], [1394, 85]];
    surface(lapel.length, 6, (i, u) => {
      const [y, width] = lapel[i], t = 2 * u - 1, x = width * t;
      return [x, y, fit(x, y) + (abs(t) === 1 ? -1 : 5), abs(t) === 1 ? trim : linen, 'trunk'];
    }, false);
    const silk = new Color('#9b423a');
    strand([[1135, 0], [1189, 16], [1289, 12], [1345, 10], [1367, 0]]
      .map(([y, r]) => [0, y, fit(0, y) + 9, r]), silk, 0.32, 5, 'trunk');
    oval([0, 1368, fit(0, 1368) + 10], [16, 17, 10], silk, undefined, 7, 3, 'trunk');
    for (const s of sides) {
      const notch = [[1048, 3, 3], [1073, 9, 7], [1112, 17, 13], [1156, 27, 18],
        [1250, 52, 31], [1318, 86, 38], [1321, 79, 24], [1395, 105, 24]];
      surface(notch.length, 4, (i, u) => {
        const [y, mid, width] = notch[i], t = u * 2 - 1, x = s * mid + t * width;
        const z = fit(x, y) + (t * s === 1 || i === notch.length - 1 ? -1 : 11 - t * s * 2);
        return [x, y, z, t === 0 ? shirt : trim, 'trunk', 0, undefined, panel(oxford, t * width)];
      }, false);
    }
    for (const y of [974, 1045]) oval([0, y, fit(0, y) + 2], [8, 8, 5], brass, undefined, 6, 3, 'trunk');
  }
  if (cut === 0 || cut === 3) {
    strand([[-173, 1352], [-147, 1345], [-75, 1338], [0, 1333], [75, 1338], [147, 1345], [173, 1352]]
      .map(([x, y]) => [x, y, fit(x, y, true) - 1, abs(x) === 173 ? 0 : 3.5]), trim, 0.79, 4, 'trunk');
    const pocket = [[1150, 29], [1170, 39], [1210, 39], [1241, 39], [1247, 39]];
    surface(pocket.length, 4, (i, u) => {
      const [y, half] = pocket[i], t = u * 2 - 1, x = 73 + t * half;
      const edge = abs(t) === 1 || !i;
      return [x, y, fit(x, y) + (edge ? 1.4 : 5), i === pocket.length - 1 ? linen : trim,
        'trunk', 0, undefined, panel(oxford, x)];
    }, false);
    if (cut === 0) {
      strand([970, 1019, 1046, 1073, 1090, 1112, 1156, 1210, 1288, 1326, 1355, 1383]
        .map(y => [-17, y, fit(-17, y) + 0.8, y === 1383 ? 0 : 3]), trim, 0.57, 4, 'trunk');
      for (const y of [1040, 1130, 1220, 1310]) {
        oval([0, y, fit(0, y) + 2], [8, 8, 5], linen, undefined, 6, 3, 'trunk');
      }
    }
  }
}

function fingertips({ surface, grip }, { skin }) {
  // All three poses use the same six corners per section. Carry the pad and
  // nail around each bend while keeping the roots inside the serving palm.
  const warm = tint(skin, new Color('#df7560'), 0.22);
  const nails = tint(skin, linen, 0.07);
  // Index to little finger, measured from tip to knuckle in millimetres.
  // Halfway around a handle the outer fingers curl ahead of the index.
  // The open profile and both bent paths share the same root in the palm.
  const digits = [
    {
      spread: 32, depth: 41, width: 10, heights: [657, 661, 672, 690, 716, 744],
      halfway: [[381.8, 680.2, 87], [381.8, 680.4, 80.3], [381.8, 683.4, 66.6], [379.9, 690.5, 46.3], [379, 713.7, 35.9]],
      center: 377.5, curl: [[738, 89], [733, 85], [723, 76], [704, 61], [715, 41]],
    },
    {
      spread: 10, depth: 37, width: 10, heights: [649, 653, 664, 682, 716, 744],
      halfway: [[361.5, 696.9, 89.1], [361.5, 694.8, 82.6], [361.4, 691.8, 68.2], [360.3, 689.8, 45], [359.1, 714.7, 30.1]],
      center: 359, curl: [[740, 89], [735, 85], [724, 76], [702, 62], [714, 40]],
    },
    {
      spread: -12, depth: 33, width: 9.3, heights: [658, 662, 673, 691, 716, 744],
      halfway: [[342.5, 714.5, 85.1], [342.5, 711.2, 78.1], [342.3, 703.4, 61], [340.8, 702.1, 38.2], [339.1, 717.6, 25.5]],
      center: 341.4, curl: [[746.1, 71.7], [740.2, 69.2], [723.2, 65.1], [705.8, 56.2], [715.6, 36.1]],
    },
    {
      spread: -31, depth: 29, width: 8.5, heights: [674, 678, 689, 701, 722, 744],
      halfway: [[324.4, 716.1, 77.1], [324.4, 713.9, 70.6], [324.1, 708.7, 54.5], [322.1, 708.4, 38], [321.8, 723.2, 24.1]],
      center: 323, curl: [[729.2, 66.4], [724, 64.4], [712.2, 59], [704.6, 47.5], [718.5, 32.1]],
    },
  ];
  const profile = [[1.065, 18, 0], [1.065, 12, 0.79], [1.065, 2, 0.92], [1.01, -6, 0.99], [0.90, -7, 1.01], [0.75, -5, 0.83]];

  function section(points, thumb = false) {
    const x = new Vector3(), y = new Vector3(0, 0, 1), axis = new Vector3();
    const last = points.length - 1;
    return (i, u, r) => {
      if (!u) {
        // The fingers run tip to palm. Keep their lateral axes parallel
        // across the knuckles. The opposing thumb sweeps base to tip.
        axis.fromArray(points[Math.min(i + 1, last)]).sub(x.fromArray(points[Math.max(0, i - 1)]));
        if (!thumb) {
          if (i === last) axis.set(0, -1, 0);
          else axis.negate();
          y.crossVectors(axis, x.set(1, 0, 0));
        }
        x.crossVectors(y, axis).normalize();
        y.crossVectors(axis, x).normalize();
      }
      const theta = tau * (thumb ? u : 0.25 - u);
      const a = r * cos(theta), b = r * sin(theta) * (thumb ? 0.90 : 1.16);
      const [cx, cy, cz] = points[i];
      return [cx + x.x * a + y.x * b, cy + x.y * a + y.y * b, cz + x.z * a + y.z * b];
    };
  }

  for (const s of sides) grip(s < 0 ? 'handL' : 'handR', pad => {
    for (const { spread, depth, width, heights, halfway, center, curl } of digits) {
      const open = profile.map(([scale, dz], i) => [s * (350 + spread * scale), heights[i], depth + dz]);
      const curved = halfway.map(([x, y, z]) => [s * x, y, z]);
      const closed = curl.map(([y, z], i) => [s * (i === 4 ? 350 + 0.91 * spread : center), y, z]);
      curved.push(open[5]);
      closed.push(open[5]);
      const start = section(open), mid = section(curved), end = section(closed);
      surface(profile.length, 6, (i, u) => {
        if (!i && u) return null;
        const r = width * profile[i][2];
        const nail = i > 0 && i < 3 && cos(tau * u) < -0.35;
        const color = nail ? nails : shade(i === 3 || i === 0 ? warm : skin, i === 4 ? 0.90 : 1);
        return pad(start(i, u, r), mid(i, u, r), end(i, u, r), color);
      });
    }
    const root = [370 * s, 778, 33];
    const start = section([root, [397 * s, 761, 44], [407 * s, 738, 47], [407 * s, 721, 50], [402 * s, 714, 52]], true);
    const mid = section([root, [396 * s, 763, 40], [402 * s, 745, 56], [388 * s, 737, 69], [381 * s, 735, 71]], true);
    const end = section([root, [392 * s, 766, 44], [394 * s, 754, 67], [376 * s, 749, 84], [370 * s, 748, 85]], true);
    surface(5, 6, (i, u) => {
      if (i === 4 && u) return null;
      const r = [11, 15, 13, 10, 0][i];
      return pad(start(i, u, r), mid(i, u, r), end(i, u, r), i === 3 && sin(tau * u) < -0.35 ? nails : warm, true);
    });
  });
}

function clothes(model, style) {
  const { surface, oval, strand } = model;
  const { staff, chef, shirt, apron, shoe, cut, formal, casual } = style;
  const trim = staff ? apron : shade(shirt, 0.68);
  const fit = shirtBody(model, style);
  sleeves(model, style);
  function band(profile, c) {
    surface(profile.length, 14, (i, u) => {
      const [y, width, depth, rise = 0] = profile[i], a = u * tau;
      const shape = 1 + 0.09 * sin(a * 2) ** 2;
      const color = i === 0 ? shade(c, 0.61) : i === profile.length - 2 ? shade(c, 1.17) : c;
      return [sin(a) * width * shape, y + sin(a) ** 2 * rise, cos(a) * depth * shape, color, 'trunk',
        0, undefined, piece(y < 1050 ? canvas : rib, u + 1 / 28, width * 5.6)];
    });
  }
  for (const s of sides) {
    // Cross-sections from heel to toe. Roll the leather in over the vamp
    // and down onto the welt. The original weighted sole meets the ground.
    const welt = [[-57, 0, 64, 64], [-46, 39, 31, 113], [-21, 48, 23, 123],
      [28, 51, 21, 131], [74, 55, 20, 126], [119, 53, 21, 118],
      ...(!staff ? [[139, 48, 23, 103]] : []), [153, 39, 26, 88], [170, 0, 51, 51]];
    const section = [[-0.79, 0], [0.79, 0], [1, 0.14], [0.97, 0.62],
      ...(!staff ? [[0.83, 0.85]] : []), [0.38, 1], [-0.38, 1],
      ...(!staff ? [[-0.83, 0.85]] : []), [-0.97, 0.62], [-1, 0.14]];
    surface(welt.length, section.length, (i, u) => {
      const [z, width, sole, high] = welt[i];
      if (!width && u) return null;
      const [across, rise] = section[Math.round(u * section.length)];
      const x = width * across;
      const light = 0.52 + 0.59 * rise - 0.16 * (1 - blend(-57, -6, z));
      return [s * 112 + x, width ? sole + rise * (high - sole) : sole, z, shade(shoe, light),
        s < 0 ? 'footL' : 'footR', 0, undefined, panel(casual ? trainer : leather, x * s), casual ? 0.66 : 0.43];
    });
  }
  if (!staff) {
    if (formal || cut === 0 || cut === 3) {
      const collar = formal ? linen : shade(shirt, 1.24);
      band([[1375, 75, 87, 21], [1379, 95, 109, 25], [1392, 105, 114, 23], [1421, 91, 97, 8], [1442, 80, 80], [1441, 57, 57]], collar);
      // The collar rolls out from the neck, folds over the band and
      // comes back to the shirt. Keep the reverse visible in profile.
      // Each row gives height, inner and outer x, their depths and extra
      // ease for the lapel on a jacket.
      const folds = [
        [1341, 75, 75, 118, 118, 14], [1366, 48, 85, 115, 105, 12],
        [1390, 27, 102, 116, 79, 11], [1409, 15, 91, 109, 67, 2],
        [1425, 19, 77, 94, 66], [1433, 53, 53, 71, 71],
      ];
      const roll = [[-1, 0], [-0.69, 0.49], [0, 1], [0.77, 0.41], [1, 0],
        [0.57, -0.42], [0, -0.54], [-0.57, -0.42]];
      for (const s of sides) surface(folds.length, roll.length, (i, u) => {
        const [y, inner, outer, front, side, lapel = 0] = folds[i];
        if (inner === outer && u) return null;
        const [across, rise] = roll[Math.round(u * roll.length)];
        const t = (s * across + 1) * 0.5;
        const swell = rise * 0.18 * (outer - inner);
        const z = (1 - t) * front + side * t + swell + (formal ? lapel : 0);
        return [s * (inner + (outer - inner) * t), y, z,
          shade(collar, 0.85 + rise * 0.34 - t * 0.09), 'trunk', 0, undefined, panel(oxford, t * 80)];
      });
    } else if (cut === 2) {
      band([[1358, 86, 97, 27], [1362, 98, 113, 31], [1376, 121, 121, 31], [1402, 114, 108, 16], [1425, 100, 92, 8],
        [1429, 96, 91], [1440, 82, 79], [1439, 67, 66]], trim);
    } else {
      band([[1376, 77, 87, 20], [1384, 94, 111, 25], [1390, 93, 109, 25], [1413, 87, 94, 9], [1436, 86, 83], [1433, 60, 59]], trim);
    }
    return guestOutfit(model, style, fit);
  }
  band([[1366, 79, 90, 42], [1377, 99, 112, 42], [1396, 98, 106, 28], [1425, 93, 88, 8],
    [1440, 86, 80], [1444, 76, 74], [1441, 58, 55]], apron);
  if (chef) {
    // Back yoke and a narrow front placket down the double-breasted tunic.
    const seam = shade(shirt, 0.74);
    strand([[-185, 1345], [-146, 1337], [-80, 1330], [0, 1324], [80, 1330], [146, 1337], [185, 1345]]
      .map(([x, y]) => [x, y, fit(x, y, true) - 1, abs(x) === 185 ? 0 : 3.5]), seam, 0.79, 4, 'trunk');
    strand([1006, 1020, 1046, 1073, 1156, 1210, 1288, 1326, 1355, 1385]
      .map(y => [78, y, fit(78, y) + 1.1, y === 1385 ? 0 : 3.2]), seam, 0.72, 4, 'trunk');
    for (const x of [-52, 52]) for (const y of [1040, 1120, 1200, 1280, 1350]) {
      const z = fit(x, y) + 2.6;
      oval([x, y, z], [9, 9, 6], trim, undefined, 6, 3, 'trunk');
    }
  }
  band([[932, 145, 91], [939, 170, 127], [985, 168, 127], [1006, 173, 127], [1016, 136, 96]], apron);
  const hem = [[736, 172], [753, 173], [842, 175], [912, 161], [963, 127]];
  surface(hem.length, 10, (i, u) => {
    const [y, width] = hem[i], t = u * 2 - 1, fold = cos(3 * PI * t);
    const z = (i === 4 ? 99 : 122) - 49 * t * t + 7 * fold;
    const hemLight = [0.48, 1.07, 0.97, 0.81, 0.67][i] + 0.157 * fold;
    return [t * width, y + 4 * fold, z, shade(apron, hemLight), 'trunk', 0, undefined, panel(canvas, t * 178)];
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
      const wave = cos(3 * PI * t);
      return [width * t, y + 2 * wave, depth - t * t * (i < 3 ? 28 : 8) + 2 * wave,
        shade(apron, i === 4 ? 1.26 : 0.96 + 0.141 * wave), 'trunk', 0, undefined, panel(canvas, width * t)];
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
        return [s * x + t * 17, y - (y > 1380 ? seam : 0), z - (abs(z) > 65 ? Math.sign(z) * seam : 0),
          shade(apron, t === 0 ? 1.16 : 0.74), 'trunk', 0, undefined, panel(rib, t * 17)];
      }, false);
      oval([s * 88, 1278, 129], [7, 7, 5], brass, undefined, 6, 3, 'trunk');
    }
    const pocket = [[1045, 40, 122], [1062, 58, 122], [1126, 58, 125], [1136, 58, 125]];
    surface(pocket.length, 4, (i, u) => {
      const [y, width, z] = pocket[i], t = 2 * u - 1;
      const tone = i === 3 ? 1.68 : abs(t) === 1 || !i ? 0.65 : 1.09;
      return [width * t, y + 3 * t, z - 5 * t * t, shade(apron, tone), 'trunk', 0, undefined, panel(canvas, t * width + 12)];
    }, false);
    oval([0, 1380, 117], [26, 23, 16], shade(apron, 1.3), undefined, 7, 4, 'trunk');
    strand([[0, 1376, 119, 12], [15, 1347, 126, 17], [49, 1328, 126, 0]], apron, 0.46, 5, 'trunk');
    strand([[0, 1376, 119, 12], [-13, 1343, 127, 16], [-14, 1314, 128, 0]], shade(apron, 0.85), 0.46, 5, 'trunk');
  }
}

export function dressCharacter(template, data, isStaff, detail = false) {
  const style = styleFor(data, isStaff);
  const model = tailor(template, style, detail);
  sculptFace(model, style, detail);
  model.roughness(0.51);
  model.setScalp(true);
  hairdo(model, style, detail);
  model.setScalp(false);
  model.roughness(0.86);
  clothes(model, style);
  fingertips(model, style);
  return model.finish();
}
