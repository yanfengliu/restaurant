import * as THREE from 'three';
import { sizeBurger } from './burgerSize.js';
import { burgerPortions } from './burgerBites.js';
import { addPatty, preparePatty, crustFinish } from './patty.js';
export { searPatty, warmPatty } from './patty.js';

const { cos, sin, PI } = Math;
const TAU = PI * 2;
const ivory = 0xfff4da, glaze = 0x246557, ochre = 0xcf873a;
const shades = new Map();

// Work in millimetres. Paint the highlights, seams and toasted edges directly
// into indexed surfaces. Only glass and a sandwich need a second draw.
class Sculpture {
  positions = [];
  colors = [];
  indices = [];

  patty() { addPatty(this); }

  point(x, y, z, tint) {
    if (!shades.has(tint)) shades.set(tint, new THREE.Color(tint));
    const { r, g, b } = shades.get(tint);
    this.colors.push(r, g, b);
    return this.positions.push(x / 1000, y / 1000, z / 1000) / 3 - 1;
  }

  join(lower, upper, closed = true) {
    const edges = Math.max(lower.length, upper.length) - (closed ? 0 : 1);
    for (let i = 0; i < edges; i++) {
      const a = lower[i % lower.length], b = lower[(i + 1) % lower.length];
      const c = upper[i % upper.length], d = upper[(i + 1) % upper.length];
      if (a !== b) this.indices.push(a, b, c);
      if (c !== d) this.indices.push(b, d, c);
    }
  }

  // Revolve a [radius, height, tint] profile from underside to centre.
  // A partial turn has a flat cut face at either end for partly eaten food.
  turn(profile, sides, map, portion = 1, filling) {
    const count = Math.ceil(sides * portion);
    let last;
    const cuts = [[], []];
    for (let j = 0; j < profile.length; j++) {
      const [radius, height, color] = profile[j];
      const ring = [];
      for (let i = 0; i < (radius ? count + Number(portion < 1) : 1); i++) {
        const a = TAU * portion * i / count;
        const x = cos(a) * radius, z = -sin(a) * radius;
        const point = map ? map(x, height, z, a, j) : [x, height, z];
        ring.push(this.point(...point, color));
        if (portion < 1) {
          if (!i) cuts[0].push([...point, filling ?? color]);
          if (!radius || i === count) cuts[1].unshift([...point, filling ?? color]);
        }
      }
      if (last) this.join(last, ring, portion === 1);
      last = ring;
    }
    if (portion < 1) for (const cut of cuts) {
      const face = cut.map(p => this.point(...p));
      for (let i = 2; i < face.length; i++) this.indices.push(face[0], face[i - 1], face[i]);
    }
  }

  oval(x, y, z, rx, ry, rz, color, sides = 6, yaw = 0, tilt = 0) {
    const shape = sides > 6 ? [[0, -1], [0.85, -0.58], [1, 0], [0.8, 0.6], [0, 1]] : [[0, -1], [1, 0], [0, 1]];
    this.turn(shape.map(([r, h]) => [r, h, color]), sides, (u, v, w) =>
      [x + u * rx * cos(yaw) + w * rz * sin(yaw), y + v * ry + u * tilt, z + w * rz * cos(yaw) - u * rx * sin(yaw)]);
  }

  block(x, y, z, w, h, d, side, top = side, yaw = 0, incline = 0) {
    const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
    const face = (dy, color) => corners.map(([sx, sz]) => {
      const u = sx * w / 2, v = sz * d / 2;
      return this.point(x + u * cos(yaw) + v * sin(yaw), y + dy + sx * incline, z + v * cos(yaw) - u * sin(yaw), color);
    });
    const bottom = face(-h / 2, side), lid = face(h / 2, top);
    this.join(bottom, face(h / 2, side));
    this.indices.push(bottom[0], bottom[2], bottom[1], bottom[0], bottom[3], bottom[2],
      lid[0], lid[1], lid[2], lid[0], lid[2], lid[3]);
  }

  // Sweep pasta, handles, stems and garnish along a polyline. Use the width
  // on each sample to taper either end without another mesh.
  strand(path, color, sides = 4, upright = false) {
    const axis = upright ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
    let last;
    for (let i = 0; i < path.length; i++) {
      const [x, y, z, radius] = path[i];
      dir.fromArray(path[i + 1] || path[i]).sub(right.fromArray(path[i - 1] || path[i])).normalize();
      right.crossVectors(axis, dir).normalize();
      up.crossVectors(dir, right);
      const ring = [];
      for (let k = 0; k < (radius ? sides : 1); k++) {
        const a = (k + 0.5) * TAU / sides, u = cos(a) * radius, v = sin(a) * radius;
        ring.push(this.point(x + right.x * u + up.x * v, y + right.y * u + up.y * v, z + right.z * u + up.z * v, color));
      }
      if (last) this.join(last, ring);
      last = ring;
    }
  }

  geometry() {
    const result = new THREE.BufferGeometry();
    result.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    result.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    result.setIndex(this.indices);
    result.computeVertexNormals();
    return result;
  }
}

function ceramic(m, bowl, loaded) {
  const inside = loaded ? 0xb69269 : 0xffedcd;
  m.turn(bowl ? [
    [0, 0, 0xb5916a], [78, 0, 0xb5916a], [85, 6, ivory], [110, 10, ivory],
    [151, 42, ivory], [171, 82, ivory], [174, 89, glaze], [174, 93, glaze],
    [171, 95, ochre], [167, 93, ivory], [159, 74, ivory], [135, 41, inside],
    [96, 17, inside], [0, 17, inside],
  ] : [
    [0, 0, 0xad8e73], [91, 0, 0xad8e73], [111, 6, ivory],
    [174, 21, ivory], [177, 25, ochre], [175, 28, ivory], [168, 28, ivory],
    [165, 27, glaze], [160, 26, glaze], [157, 25, ivory], [123, 13, ivory],
    [111, 12, 0xfbf1d9], [0, 12, inside],
  ], 24);
}

function vessel(m, type) {
  if (type === 'cup') {
    m.turn([[0, 0, ochre], [57, 0, ochre], [62, 6, glaze], [78, 23, glaze], [86, 110, glaze],
      [87, 123, ochre], [87, 133, ivory], [79, 134, ivory], [70, 32, ivory], [50, 15, 0xdbbc8c], [0, 15, 0xdbbc8c]], 18);
    m.strand(Array.from({ length: 10 }, (_, i) => {
      const a = i / 9 * PI;
      return [80 + 57 * sin(a), 74 + 39 * cos(a), 0, 12];
    }), glaze, 7, true);
  } else if (type === 'pan') {
    m.turn([[0, 0, 0x262632], [128, 0, 0x262632], [150, 10, 0x535966], [174, 52, 0x2b333f],
      [177, 61, 0x939f9a], [170, 61, 0xc9d5cd], [143, 15, 0x192029], [126, 11, 0x313644], [0, 11, 0x253034]], 24);
    m.block(190, 44, 0, 55, 14, 36, 0x697378, 0xbec9c0, 0, 6);
    m.block(274, 56, 0, 142, 24, 42, 0x222430, 0x423b37, 0, 7);
    for (const x of [221, 325]) m.oval(x, x === 221 ? 63 : 73, 0, 6, 3, 6, 0xe4bc75);
  }
}

function glass(m, crystal, stem) {
  const light = 0xc7f0e8, shade = 0x628f91, white = 0xfafff6;
  const h = stem ? 274 : 187;
  if (stem) {
    crystal.turn([[0, 0, shade], [69, 0, light], [71, 5, white], [16, 13, light], [9, 24, shade],
      [8, 113, light], [19, 135, light], [58, 153, light], [80, 187, light], [82, 213, white],
      [68, h, shade], [65, h, light], [78, 213, light], [74, 187, light], [53, 159, light], [0, 140, shade]], 18);
    m.strand([[7, 10, 3, 1], [7, 22, 3, 3], [6, 110, 3, 2], [14, 136, 3, 1]], white, 4, true);
    m.strand([[65, 173, 17, 0], [78, 192, 18, 6], [80, 215, 19, 4], [68, 260, 18, 0]], white, 4, true);
    m.strand([[4, 191, 80, 0], [7, 211, 82, 3], [10, 247, 72, 0]], white, 4, true);
  } else {
    crystal.turn([[0, 0, shade], [60, 0, light], [67, 8, shade], [70, 26, light],
      [79, h, light], [75, h, white], [65, 20, light], [0, 17, light]], 16);
    m.strand([[67, 35, 18, 0], [70, 68, 18, 5], [74, 159, 18, 4], [76, 173, 18, 0]], white, 4, true);
    m.strand([[7, 95, 73, 0], [8, 130, 76, 3], [9, 171, 77, 0]], white, 4, true);
  }
  const r = stem ? 68 : 79;
  m.turn([[r, h - 4, shade], [r, h, light], [r - 4, h, white], [r - 4, h - 3, shade]], 20);
  m.turn([[stem ? 71 : 67, 2, shade], [stem ? 71 : 67, 5, light], [stem ? 69 : 65, 6, white]], 20);
}

function arc(x, y, z, radius, start, length, width, steps) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = start + i / steps * length;
    return [x + radius * cos(a), y, z - radius * sin(a), i === 0 || i === steps ? 0 : width];
  });
}

function crumbs(m, y, count = 6) {
  for (let i = 0; i < count; i++) {
    m.oval(63 * sin(3.8 * i + 1), y + 2, 55 * cos(1.7 * i) + 30, 4 + i % 4, 2.5, 4,
      [0x986135, 0xba4728, 0xe89e43, 0x60842b][i % 4], 4, i);
  }
}

function soiled(m, type, pattern) {
  const y = { plate: 12, bowl: 17, cup: 15, glass: 17, stemglass: 141, pan: 11 }[type];
  const drink = ['glass', 'stemglass', 'cup'].includes(type);
  if (drink) {
    const r = type === 'stemglass' ? 20 : 47;
    m.turn([[r, y + 3, 0x743b28], [r * 0.85, y + 4, 0x95532f], [0, y + 4, 0xc09253]], 16);
    const lip = { cup: [83, 134], stemglass: [66, 274], glass: [77, 187] }[type];
    m.strand(arc(0, lip[1], 0, lip[0], -1.1, 0.58, 3.4, 7), 0xa75e42);
    if (type === 'cup') m.strand([[58, 87, 61, 0], [59, 101, 61, 5], [60, 129, 61, 6], [59, 134, 60, 3]], 0x86432b, 4, true);
  } else {
    // Carry the same trail of sauce all the way from the cover to the wash.
    const angle = pattern * 2.39996;
    const sauce = [0xa95729, 0xbf4d1b, 0xb5803a, 0x953f1f][pattern % 4];
    m.strand(arc(-8, y + 1, 4, 66, angle + 0.08, angle + 3.76 - pattern % 6 * 0.35, 5.5, 15), sauce);
    m.strand(arc(-8, y + 1, 4, 76, angle + 1.04, angle + 2.1, 2.8, 9), 0xd7873f);
    m.oval(9, y + 0.5, -16, 53, 2, 17, sauce, 7, angle - 0.4);
    crumbs(m, y, 12);
  }
}

// A folded leaf has a dark rib, a pale ruffled edge, and a separate tip.
function leaf(m, x, y, z, angle, length, width, rise, tint = 0x72ad26) {
  let previous;
  for (let i = 0; i <= 5; i++) {
    const t = i / 5, u = length * t;
    const row = [-1, 0, 1].map(side => {
      const v = side * width * [0.08, 0.65, 1, 0.82, 0.72, 0.07][i];
      const height = rise * t + width * sin(t * PI) * (0.22 + Math.abs(side) * 0.24) + side * width * 0.18 * sin(i * 2);
      return m.point(x + u * cos(angle) - v * sin(angle), y + height, z - u * sin(angle) - v * cos(angle), side ? tint : 0x478120);
    });
    if (previous) m.join(row, previous, false);
    previous = row;
  }
}

function tomato(m, x, y, z, r) {
  m.turn([[0, -0.76, 0x982117], [0.78, -0.61, 0xc42a17], [1, -0.2, 0xeb2513], [0.97, 0.07, 0xf0421f],
    [0.78, 0.09, 0xfc8e47], [0.65, 0.085, 0xd32510], [0, 0.08, 0xffbc70]], 9,
  (u, v, w) => [x + u * r, y + v * r - w * r * 0.17, z + w * r]);
  for (let i = 0; i < 3; i++) {
    const a = i * TAU / 3;
    m.oval(x + r * 0.47 * cos(a), y + r * (0.1 - 0.08 * sin(a)), z + r * 0.47 * sin(a), r * 0.15, 1.3, r * 0.076, 0xffd57d, 4, -a);
  }
}

function burger(m, stage, filling = m, crown = m) {
  const portion = [0, 0.28, 0.57, 1][stage];
  const layer = (profile, shape, n = 16, filling) => m.turn(profile, n, shape, portion, filling);
  layer([[0, 12, 0x76401c], [72, 13, 0x99521b], [86, 23, 0xcc681e], [88, 34, 0xe89c41], [85, 42, 0xffcc76], [0, 43, 0xf3b969]], null, 16, 0xffcd7d);
  layer([[0, 39, 0x3b6723], [72, 41, 0x305d14], [98, 41, 0x337f18], [106, 52, 0x8bc822], [0, 48, 0x327111]],
    (x, y, z, a, j) => {
      const wave = sin(7 * a) + 0.6 * cos(11 * a);
      return [x * (1 + 0.07 * wave), y + (j === 2 || j === 3 ? 9 * wave : 0), z * (1 + 0.05 * wave)];
    }, 30);
  filling.patty();
  m = crown;
  layer([[0, 78, 0xef9014], [1, 77, 0xfe9811], [1, 83, 0xffbb12], [0.85, 85, 0xffc31d], [0, 86, 0xffe05c]],
    (x, y, z, a, j) => {
      const edge = 93 / Math.pow(cos(a + 0.25) ** 8 + sin(a + 0.25) ** 8, 0.125);
      const bend = j === 1 || j === 2 ? Math.max(0, edge - 96) * 0.79 : 0;
      return [x * edge, y - bend, z * edge];
    }, 24, 0xffc31d);
  layer([[0, 82, 0xd72c16], [82, 83, 0xbb1a0c], [88, 91, 0xff3e15], [82, 98, 0xd51308], [0, 99, 0xf03819]]);
  layer([[0, 96, 0x713356], [83, 97, 0xa94668], [85, 102, 0xf9b3bc], [0, 106, 0xfff2c8]]);
  layer([[0, 101, 0xf0ae59], [89, 102, 0xffca70], [95, 109, 0xf6a441], [93, 124, 0xbf5c10],
    [78, 144, 0xad4511], [53, 157, 0xe27c17], [24, 163, 0xea9830], [0, 164, 0xe48719]], null, 22, 0xffd690);
  for (let i = 0; i < 31; i++) {
    const a = (i * 2.4 + 0.34) % TAU;
    if (portion < 1 && (a > TAU * portion - 0.13 || a < 0.13)) continue;
    const r = 75 * Math.sqrt((i + 0.6) / 31), x = r * cos(a), z = -r * sin(a);
    const h = 164 - r * r * 0.002 - r ** 4 * 0.00000018;
    const yaw = a + 0.95 * cos(i * 1.83);
    m.oval(x, h + 0.5, z, 5.8, 2.4, 2.7, i % 4 ? 0xffe3a4 : 0xffce75, 4, yaw, -r * 0.036 * cos(a - yaw));
  }
}

const sandwich = burgerPortions(Sculpture, burger);

// Unscaled meal-local metres. Null once the last bite is gone.
export function burgerPose(bites = 0, totalBites = 6) {
  return sandwich(bites, totalBites).pose;
}

// Optional. Run once per idle callback for the next stage until ready.
export function warmBurger(bites, totalBites) {
  return sandwich(bites, totalBites, 1, true)?.pose !== undefined;
}

function avocado(m, x, y, z, a, size) {
  const slices = arc(x, y, z, size, a, 2.13, 11, 7);
  m.strand(slices, 0x99c031, 6);
  m.strand(arc(x, y + 5, z, size - 4, a, 2.13, 7, 7), 0xe0e84c);
}

function salad(m, stage) {
  const r = 55 + stage * 14;
  m.turn([[0, 12, 0x35541d], [r * 0.66, 12, 0x38651f], [r, 20, 0x569d24], [r + 4, 28, 0x9dcc2c],
    [r * 0.7, 26 + stage * 6, 0x438022], [0, 31 + stage * 6, 0x82bb20]], 18,
  (x, y, z, a, j) => {
    const wave = sin(7 * a + j) + 0.42 * cos(3 * a);
    const ripple = 1 + wave * 0.12;
    return [x * ripple, y + (j > 1 ? wave * 5 : 0), z * ripple];
  });
  for (let i = 0; i < stage * 5; i++) {
    const a = i * 2.4;
    leaf(m, -12 * cos(a), 13 + i * 2, 12 * sin(a), a, 136 - i * 3, 36 + i % 4 * 4, 5 + i % 3 * 14,
      [0x71a82a, 0x3c9e36, 0xb8d738, 0x8dbc2b][i % 4]);
  }
  for (let i = 0; i < stage; i++) {
    const a = i * 2.1 + 0.6, y = 32 + 12 * stage;
    tomato(m, 76 * cos(a), y, 76 * sin(a), 26);
    avocado(m, 43 * sin(a), y, -43 * cos(a), 0.6 - a, 43);
    m.oval(86 * sin(a), y + 2, -86 * cos(a), 15, 13, 15, ivory, 7);
    m.strand(arc(18 * cos(a), y - 1, 18 * sin(a), 41 + i * 4, a, 2.7, 4, 9), 0xd05d8b);
  }
}

function dip(m, stage) {
  m.turn([[0, 12, 0x904e1f], [38, 13, 0x813518], [42, 22, glaze], [46, 54, glaze],
    [46, 58, ochre], [41, 58, ivory], [39, 53, ivory], [39, 40 + 3 * stage, 0x9d1c0b],
    [24, 42 + 3 * stage, 0xdb2910], [0, 44 + 3 * stage, 0xff4815]], 14,
  (x, y, z) => [x - 80, y, z - 39]);
}

function fryPlate(m, stage, pieces) {
  if (!pieces) dip(m, stage);
  for (let i = 0; i < stage * 5; i++) {
    const layer = Math.floor(i / 5), row = i % 5;
    const a = [-1.4, 0.075, -0.99][layer] + sin(i * 6.9) * 0.061;
    const along = 8 * sin(i * 4);
    const x = 40 + along * cos(a) + (row - 2) * 22.6 * sin(a);
    const z = 12 - along * sin(a) + (row - 2) * 22.6 * cos(a);
    const y = 23.2 + layer * 19.9 + layer * cos(i * 17);
    if (pieces) pieces.push({ start: m.positions.length / 3, x: x / 1000, y: y / 1000, z: z / 1000, yaw: a });
    const slope = (0.93 + layer * 1.6) * sin(i * 8), half = 60 + 9 * cos(i * 7.8);
    const top = [0xffd13d, 0xffaf19, 0xffc22a][i % 3];
    const golden = [0xaf550d, 0xe69119, 0xd77614][i % 3];
    let previous;
    for (const t of [-1, -0.89, 0.88, 1]) {
      const tip = Math.abs(t) === 1;
      const row = [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([v, w]) => {
        const local = w * (tip ? 6 : 9);
        return m.point(x + t * half * cos(a) + local * sin(a), y + slope * t + v * (tip ? 6 : 10),
          z - t * half * sin(a) + local * cos(a), tip ? 0xb6570f : v === 1 ? top : golden);
      });
      if (previous) m.join(previous, row);
      if (tip) {
        const [a, b, c, d] = t === -1 ? row.toReversed() : row;
        m.indices.push(a, b, c, a, c, d);
      }
      previous = row;
    }
    for (let k = 0; k < 3; k++) {
      const f = 0.54 * cos(k * 7 + i);
      m.oval(x + half * f * cos(a), y + 10 + slope * f, z - half * f * sin(a), 3 + i % 4, 1.7, 2,
        (i + k) % 3 ? ivory : 0x457c24, 4, a + k);
    }
  }
}

function entree(m, stage, chicken, garnish = m, cuts) {
  const yaw = chicken ? 0.56 : -0.27;
  const center = chicken ? -26 : -22;
  function place(x, y, z) {
    return [center + x * cos(yaw) + z * sin(yaw), y, z * cos(yaw) - x * sin(yaw)];
  }
  const sauce = chicken ? 0xd45617 : 0x783118;
  garnish.oval(...place(0, 13, 0), 99, 2, 82, sauce, 12, yaw);
  garnish.strand(arc(0, 13, 0, 101, 1.83, 3.8, 7.5, 16), sauce, 5);
  for (let i = 0; i < 3; i++) garnish.oval(95 - 15 * i, 14, 53 + i * 20, 8 - 2 * i, 2, 8 - 2 * i, sauce, 6);
  for (let i = 0; i < stage + 1; i++) {
    const offset = i * 40 - 58;
    const start = m.positions.length / 3;
    const length = [57, 68, 63, 46][i];
    const h = (chicken ? 56 : 53) - 7 * Math.abs(i - 1.3);
    m.turn([[0, 13, sauce], [0.9, 15, 0x813709], [1, 19, chicken ? 0xc47520 : 0x632612],
      [1, h - 11, chicken ? 0xffce78 : 0xb04a32], [0.95, h - 4, chicken ? 0xd67b11 : 0x703317],
      [0.83, h, chicken ? 0xffb02d : 0xaa4e22], [0, h + 6, chicken ? 0xe8911b : 0x783115]], 10,
    (x, y, z, a) => {
      const r = 1 / Math.pow(cos(a) ** 6 + sin(a) ** 6, 1 / 6);
      const lean = chicken ? (y - 13) * 0.49 : -0.23 * (y - 13);
      return place(offset + lean + x * (chicken ? 20 : 21) * r + 5 * sin(i + z * 3), y, z * length * r + 9 * sin(i * 5.5 + z));
    });
    if (cuts) cuts.push({ start, marks: m.positions.length / 3, offset, center, yaw });
    for (let j = -1; j <= 1; j += 2) {
      const z = length * j * 0.43;
      m.strand([[-18, 0], [-10, 3], [1, 5], [13, 3], [19, 0]].map(([x, dy]) =>
        [...place(x + offset + (h - 13) * (chicken ? 0.49 : -0.23), h + dy - 2, z + 0.4 * x), dy && 3.7]), chicken ? 0xa04c0b : 0x47221b);
    }
  }
  m = garnish;
  const x = place(chicken ? 0 : -26, 0, 0)[0];
  m.block(x, chicken ? 63 : 60, 0, 29, 8, 26, 0xffbc27, 0xffdc51, 0.22);
  for (let i = 0; i < 5; i++) leaf(m, x, chicken ? 67 : 64, 0, i * 2.37, 23 + 8 * cos(i), 8, 4, 0x699d19);
  if (chicken) {
    for (let i = 0; i < stage; i++) avocado(m, 54, 21 + i * 7, -10 + i * 18, -1.17, 51);
    tomato(m, 0, 29, 107, 22);
  } else {
    for (let i = 0; i < stage; i++) {
      const z = -66 - 12 * i;
      m.strand([[-62, 18, z, 4], [0, 18, z, 7], [55, 19, z, 6], [70, 20, z, 8], [85, 22, z, 0]], 0x639421, 6);
      if (i < 2) tomato(m, 77 + i % 2 * 23, 27, -41 + i * 36, 21);
    }
  }
}

function mushroom(m, x, y, z, r, tilt, sides = 7) {
  const shade = 0x744527;
  const profile = sides < 7 ? [[0.31, -1, ivory], [0.42, 0, 0xcc9760], [1, 0.05, shade], [0.76, 0.52, 0xdda275], [0, 0.71, 0xffdda4]] :
    [[0.26, -0.85, ivory], [0.38, -0.1, 0xffdb90], [0.8, -0.08, shade], [1, 0, 0x6e381b], [0.87, 0.46, 0xb37545], [0, 0.76, 0xeab886]];
  m.turn(profile, sides, (u, v, w) => [x + (u * cos(tilt) - v * sin(tilt)) * r, y + (u * sin(tilt) + v * cos(tilt)) * r, z + w * r]);
}

// Both faces of the sauce bend over the skillet rim. Use short edges all
// the way to the centre, with fewer points on the smaller rings.
function sauce(m, h, radius, pasta, surface) {
  const shade = pasta ? 0x912009 : 0xae652c;
  const palette = pasta ? [0x9e1509, 0xcc230b, 0xef340b, 0xff5017] : [0xd29450, 0xe6b771, 0xeec381, 0xf7d594];
  const centre = pasta ? (h - 40) * 0.35 : 0;
  let last = [m.point(0, 18, 0, shade)];
  function ring(size, y, count, top = false) {
    const row = Array.from({ length: count }, (_, i) => {
      const a = TAU * i / count, ripple = sin(a * 7 + size) + 0.74 * cos(a * 11 - size);
      const r = top ? size + 1.1 * ripple : size;
      const tint = top ? palette[Math.floor(2 + ripple)] : shade;
      return m.point(r * cos(a), y + (top ? ripple * 1.5 : 0), -r * sin(a), tint);
    });
    // Zip unequal rings together at the nearest angle.
    const n = last.length;
    if (count === n || n === 1) m.join(last, row);
    else for (let i = 0, j = 0; i < n || j < count;) {
      const a = last[i % n], b = row[j % count];
      const next = (i + 0.5) * count < (j + 0.5) * n ? last[++i % n] : row[++j % count];
      m.indices.push(a, next, b);
    }
    last = row;
  }
  for (let i = 1; i <= 6; i++) ring(i * 15, 18, i * 7);
  for (let i = 1; i <= 4; i++) ring(90 + i * (radius - 90) / 4, 18 + i * (h - 24) / 4, 46);
  for (let i = 10; i > 0; i--) {
    const r = (radius - 3) * i / 10;
    ring(r, surface(r) + centre * Math.max(0, 1 - r / 52), i * 5, true);
  }
  m.join(last, [m.point(0, surface(0) + centre, 0, palette[2])]);
}

// Flat ribbons twist along their length, with darker, sauce-stained folds.
function linguine(m, stage, radius, surface) {
  const along = new THREE.Vector3(), across = new THREE.Vector3(), up = new THREE.Vector3();
  const vertical = new THREE.Vector3(0, 1, 0);
  const count = 6 + stage * 4;
  for (let j = 0; j < count; j++) {
    const f = j / count, sweep = 4.74 + 0.72 * sin(2.55 * j);
    const base = radius * (0.805 - 0.636 * f);
    const wave = Math.min(11, base * 0.13);
    const steps = Math.ceil(Math.max(62, base + 10) * sweep / 16.3);
    const wheat = [0xffb93a, 0xef8416, 0xffc242, 0xf27516][j % 4];
    const path = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps, a = j * 2.39 + sweep * t;
      const r = base + wave * (sin(2 * a + j) + 0.48 * cos(3 * a - j));
      const x = r * cos(a) + (f * 56 + 5) * sin(j * 3.5);
      const z = -r * sin(a) + (f * 49 + 5) * cos(j * 2.6);
      const rise = Math.min(1, i / 4, (steps - i) / 4);
      const high = rise * (7 + 2 * stage + 3.6 * stage * f + 5 * sin(3 * a + j * 4.1));
      const y = surface(Math.hypot(x, z)) + high - 6;
      const tilt = 0.74 * sin(2 * a + j * 3) + 0.13 * sin(4 * a - j);
      return [x, y, z, tilt, a, high];
    });
    let last;
    for (let i = 0; i <= steps; i++) {
      const [x, y, z, tilt, a, high] = path[i];
      along.fromArray(path[i + 1] || path[i]).sub(across.fromArray(path[i - 1] || path[i])).normalize();
      across.crossVectors(along, vertical).normalize();
      up.crossVectors(across, along);
      function edge(u, v, tint) {
        const w = u * cos(tilt) - v * sin(tilt), rise = u * sin(tilt) + v * cos(tilt);
        return m.point(x + w * across.x + rise * up.x, y + rise * up.y, z + w * across.z + rise * up.z, tint);
      }
      const stain = high < 11 || cos(2 * a - j) > 0.94;
      const row = !high ? [m.point(x, y, z, 0xaf390e)] : [
        edge(-7.8, -0.75, 0xd86a0b), edge(-1.3, 4.9, stain ? 0xff892e : 0xffe391),
        edge(7.6, 0.7, stain ? 0xe85808 : wheat), edge(1.5, -4.1, 0xc64c0a),
      ];
      if (last) m.join(last, row);
      last = row;
      if (i === Math.round(steps * (0.53 + 0.21 * cos(7.1 * j)))) {
        m.oval(x, y + 3.9, z, 6, 2, 2.9, j % 3 ? 0x488b24 : ivory, 4, a + j);
      }
    }
  }
}

function pomodoro(m, stage, radius, surface) {
  linguine(m, stage, radius, surface);
  // Tilt the cut halves towards the centre and expose the seed pockets.
  for (let i = 0; i < stage; i++) {
    const a = [0.1, 2.48, 4.19][i], r = radius * [0.61, 0.57, 0.68][i];
    const x = r * cos(a), z = -r * sin(a), y = surface(r) + stage * 4 + 13;
    const s = 20 + 3 * cos(i), tilt = -5 * cos(i * 2.8);
    const place = (u, v, w) => [x + s * u + w * 3, y + v + u * tilt - w * 3, z + w * s * 0.92];
    m.turn([[0, -18, 0x930d09], [0.78, -12, 0xb91008], [1, -3, 0xf51c0a], [0.95, 1, 0xff5627],
      [0.78, 1.5, 0xff9860], [0.62, 1.2, 0xc41704], [0, 2, 0xffac4b]], 11, place);
    for (let j = 0; j < 4; j++) {
      const b = j * PI / 2 + a;
      m.oval(...place(0.46 * cos(b), 2, -0.46 * sin(b)), 3.8, 1.4, 1.65, 0xffde83, 4, b + 0.42);
    }
  }
  for (let i = 0; i < stage * 7; i++) {
    const a = 2.38 * i + 1, r = (radius - 19) * ((i + 1) / (stage * 7)) ** 0.87;
    const x = r * cos(a), z = -r * sin(a), y = surface(r) + stage * 6 - 5 - r * 0.05;
    const s = 14 + 5 * cos(3.77 * i);
    m.turn([[0, -12, 0x851207], [1, 0, 0xc01606], [0.82, 7, 0xf93306], [0, 10, 0xff5721]], 6,
      (u, v, w) => [x + s * u + 7 * w * sin(i), y + v + 4 * w, z + (13 + 4 * sin(i)) * w]);
    if (i % 3 !== 1) m.oval(x + 2, y + 10.7, z + 2, 5.3, 1.8, 1.6, 0xffc381, 4, i);
  }
  for (let i = 0; i < stage * 5; i++) {
    const a = i * 2.4, r = radius - 16 + 6 * sin(3.5 * i);
    m.oval(r * cos(a), surface(r) + 1.4, r * sin(a), 6.5, 2.5, 2.8, i % 3 ? 0x56952a : 0xff9739, 4, -a + 1.1);
  }
  const rim = radius - 9;
  for (let i = 0; i < stage; i++) m.strand(arc(0, surface(rim) - 0.1, 0, rim, i * 2.1 + 1.3, 0.22, 2.4, 3), 0xff9931);
}

function mushroomSlice(m, x, y, z, yaw, scale) {
  let last;
  for (const [u, width, tint] of [
    [-22, 0, 0xaf5d2a], [-20, 7, 0xffd593], [-7, 5, 0xffedc2],
    [-5, 19, 0x632810], [-1, 21, 0x74300f], [2, 20, 0xedaa61],
    [8, 16, 0xffdea0], [14, 10, 0xf4a563], [17, 0, 0x8b421c],
  ]) {
    function p(w, v, color) {
      return m.point(x + scale * (u * cos(yaw) + w * sin(yaw)), y + scale * (v + u * 0.16),
        z + scale * (w * cos(yaw) - u * sin(yaw)), color);
    }
    const row = width ? [p(-width, -7, 0x69280e), p(-width, 3, 0x883b13), p(-width * 0.81, 5, tint),
      p(0, 6, 0xffdc9a), p(width * 0.81, 5, tint), p(width, 3, 0x783718), p(width, -7, 0x682409),
      p(0, -8, 0x652810)] : [p(0, 0, tint)];
    if (last) m.join(last, row);
    last = row;
  }
}

function risotto(m, stage, radius, surface) {
  const count = 99 * stage;
  for (let i = 0; i < count; i++) {
    const a = i * 2.4 + 0.038 * sin(i * 10), r = (radius - 11) * Math.sqrt((i + 0.5) / count);
    const x = r * cos(a) + 2 * sin(i * 13), z = r * sin(a) + 2 * cos(8 * i);
    const y = surface(r) + 1.4 + 1.2 * cos(i * 7), yaw = 3 * sin(i * 98);
    const tint = [0xf4bc70, 0xe6a64e, 0xf8c06b, 0xffd381, 0xffebb1][i % 5];
    const length = 10 + 1.8 * sin(i * 6.71);
    m.turn([[0, -1, 0xc78141], [1, 0, tint], [0, 1, 0xfff2c4]], 6,
      (u, v, w) => {
        const along = length * u * (1.4 - 0.4 * u * u);
        return [x + along * cos(yaw) + 5.5 * w * sin(yaw), y + 4.9 * v + u, z + 5.5 * w * cos(yaw) - along * sin(yaw)];
      });
    const fleck = cos(9.5 * i + sin(6.7 * i));
    if (fleck > 0.967) m.oval(x, y + 4.8, z, 6.4, 2.3, 3.2, 0x53971c, 4, i);
    else if (fleck < -0.974) m.oval(x, y + 4.7, z, 2.3, 1.6, 1.5, 0x65270d, 4, i);
    else if (Math.abs(fleck) < 0.09) m.oval(x, y + 2.6, z, 7, 4.5, 4, 0xb77538, 6, yaw);
  }
  for (let i = 0; i < stage * 2 + 1; i++) {
    const a = 2.39 * i, r = (0.55 + 0.19 * sin(i * 4)) * radius;
    const x = r * cos(a), y = surface(r) + 7.5, z = r * sin(a);
    if (i % 2) mushroom(m, x, y + 3.8, z, 19 + 4 * sin(i), cos(i * 2) * 1.1, 9);
    else mushroomSlice(m, x, y, z, 1.33 + a * 1.2, 1 + 0.15 * sin(i));
  }
}

function bowlFood(m, stage, pasta, garnish = m) {
  const h = 31 + 15 * stage, radius = 106 + 14 * stage;
  const surface = r => h + (pasta ? 22 : 19) * (1 - (r / radius) ** 2);
  sauce(m, h, radius, pasta, surface);
  if (pasta) pomodoro(m, stage, radius, surface);
  else risotto(m, stage, radius, surface);
  const top = surface(0) + (pasta ? stage * 9 - 5.8 : 3);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.17 + 0.34, length = 40 + 9 * cos(i * 3.7);
    let last;
    for (let j = 0; j <= 6; j++) {
      const t = j / 6, u = length * t, curve = sin(t * PI);
      const row = [-1, -0.21, -0.05, 0.05, 0.21, 1].map(side => {
        const w = side * (1 + (14 + sin(3 * j + i)) * curve) + (i - 1) * 6 * curve;
        const y = top + (6 + 4 * sin(i)) * t + curve * (10 - 6 * side * side) + 3.2 * side * curve;
        const tint = Math.abs(side) < 0.1 ? 0xb1cf3f : side < 0 ? 0x5ea515 : 0x377c19;
        return garnish.point(u * cos(a) - w * sin(a), y, -u * sin(a) - w * cos(a), tint);
      });
      if (last) garnish.join(row, last, false);
      last = row;
    }
  }
}

// Reuse the served surfaces. Spread the cuts out on the iron and shallow
// the sauce so the strands and caps still stand proud of the liquid.
function panShape(geometry, recipe, cuts) {
  const { position, normal, color } = geometry.attributes;
  const plated = position.array.slice(), normals = normal.array.slice(), cooked = color.array.slice();
  const chicken = recipe === 'chef-special', pasta = recipe === 'pasta';
  const tint = new THREE.Color(), base = new THREE.Color();
  let cut = -1;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    tint.fromBufferAttribute(color, i);
    if (!cuts.length) {
      const angle = Math.atan2(x, z);
      const spread = 1.035 + 0.028 * sin(5 * angle) + 0.02 * cos(3 * angle) + 6.8 * Math.max(0, 0.073 - y);
      const loose = THREE.MathUtils.smoothstep(y, 0.074, 0.12);
      position.setXYZ(i, x * spread + 0.009 * loose * cos(37 * z),
        0.21 * Math.max(0, y - 0.018) + 0.55 * Math.max(0, y - 0.073), z * spread + 0.008 * loose * sin(32 * x));
      const ingredient = pasta ? (tint.g > 0.12 ? 0xffe9a0 : 0xff4a2c) : 0xfff2cf;
      if (tint.g < tint.r) tint.lerp(base.set(ingredient), 0.64);
    } else {
      if (i === cuts[cut + 1]?.start) cut++;
      const { marks, offset, center, yaw } = cuts[cut];
      const shift = 0.00032 * offset - (chicken ? 0.49 : -0.23) * (y - 0.013);
      position.setXYZ(i, x - center / 1000 + shift * cos(yaw),
        Math.max(0, y - 0.015) + (i >= marks ? 0.002 : 0), z - shift * sin(yaw));
      tint.set(chicken ? 0xffb596 : 0xd44145).multiplyScalar(0.67 + 6 * y + 0.09 * cos(97 * z + 17 * x));
    }
    color.setXYZ(i, tint.r, tint.g, tint.b);
  }
  geometry.computeVertexNormals();
  const pan = position.array.slice(), facing = normal.array.slice(), raw = color.array.slice();
  for (const a of [position, normal, color]) a.setUsage(THREE.DynamicDrawUsage);
  function blend(attr, a, b, amount) {
    if (amount === 0 || amount === 1) attr.array.set(amount ? b : a);
    else for (let i = 0; i < a.length; i++) attr.array[i] = a[i] + amount * (b[i] - a[i]);
    attr.needsUpdate = true;
  }
  let priorHeat, priorPlate = 0;
  function shape(heat, plate, flowing) {
    if (heat === priorHeat && plate === priorPlate) return;
    if (heat !== priorHeat) blend(color, raw, cooked, heat);
    // The pour computes position and normal from the two endpoints. Skip
    // an intermediate mesh that the stream would immediately replace.
    if (!flowing && plate !== priorPlate) {
      blend(position, pan, plated, plate);
      blend(normal, facing, normals, plate);
      if (plate > 0 && plate < 1) geometry.normalizeNormals();
    }
    // Start the grill lines just below the surface of each cut.
    if (!plate && cuts.length) {
      for (let i = 0; i < cuts.length; i++) {
        const end = cuts[i + 1]?.start ?? position.count;
        for (let j = cuts[i].marks; j < end; j++) position.setY(j, pan[3 * j + 1] - 0.008 * (1 - heat));
      }
      position.needsUpdate = true;
    }
    priorHeat = heat;
    priorPlate = flowing ? undefined : plate;
  }
  return { shape, pan, plated };
}

// Tiny caps break the liquid at staggered times. Anchor the pepper and
// chopped herbs to actual upward-facing points on each hot surface.
function panJuices(m, mesh, recipe, cuts, caps) {
  const wet = !cuts.length;
  const sauce = recipe === 'pasta' ? 0xf95d20 : wet ? 0xf4c460 : 0xb65b15;
  const chicken = recipe === 'chef-special';
  if (!wet) {
    m.turn([[0, 0, 0x7e3610], [119, 0, 0x7e3610], [132, 1, 0xab5318], [129, 1.6, 0xe28421],
      [122, 2.2, chicken ? 0xc2540d : 0x8e3610], [0, 3, chicken ? 0x9c410d : 0x5b2212]], 28, (x, y, z, a) => {
      const k = 1 + 0.063 * sin(6 * a) - 0.08 * cos(3 * a);
      return [x * k, y, z * k];
    });
    for (let i = 0; i < 3; i++) {
      const a = i * 2.21 + (chicken ? 0.75 : 0.3);
      for (const side of [-1, 0, 1]) leaf(m, 103 * cos(a), 2, -103 * sin(a), a + 0.57 * side, 22, 5, 4);
    }
  } else if (recipe === 'pasta') {
    for (const a of [-1, 1.6, 2.7]) leaf(m, 8, 47, 2, a, 22, 8, 4, 0x7ea72a);
  }
  for (const a of [-1.5, 0.9, 2.7]) m.strand(arc(0, wet ? 18 : 2.6, 0, wet ? 127 : 104, a, 0.52, wet ? 2.4 : 1.7, 4), 0xffd77b);
  const { position, normal } = mesh.geometry.attributes;
  const stride = wet ? 47 : 13;
  for (let i = 0; i < position.count; i += stride) {
    if (normal.getY(i) < 0.62) continue;
    if (!wet && !cuts.some(cut => i >= cut.start && i < cut.marks)) continue;
    const x = 1000 * position.getX(i), y = 1000 * position.getY(i), z = 1000 * position.getZ(i);
    if (y < 7 || y > 54) continue;
    m.oval(x, y, z, wet ? 8 : 3, 2.3, 3, wet ? 0x538420 : 0x39190d, 4, i);
  }
  for (let i = 0; i < 19; i++) {
    const a = 2.4 * i, r = (wet ? 135 : 104) + 9 * sin(6.7 * i);
    const x = r * cos(a), z = -r * sin(a), y = wet ? 12.7 + (152 - r) * 0.18 : 1.5;
    const width = 5.5 + 2 * cos(4 * i), start = m.positions.length / 3;
    m.turn([[1, 0, sauce], [0.76, 0.55, 0xffc75d], [0, 0.87, ivory]], 5,
      (u, v, w) => [x + width * u, y + width * v, z + width * w]);
    caps.push({ start, end: m.positions.length / 3, y: y / 1000 });
  }
}

function marketBox(m) {
  m.block(0, 33, 0, 213, 66, 272, 0x935528, 0x68432a);
  for (const side of [-1, 1]) {
    for (const y of [26, 75]) {
      m.block(side * 110, y, 0, 15, 42, 268, y === 75 ? 0xc07133 : 0xbc632b, 0xf0b365);
      m.block(0, y, side * 141, 234, 42, 15, y === 75 ? 0xd98841 : 0xbb6a30, 0xeeb166);
    }
    for (const end of [-1, 1]) m.block(side * 94, 51, end * 123, 20, 102, 22, 0xa3502b, 0xf2bf74);
    for (const y of [25, 76]) m.oval(side * 94, y, 149, 4.5, 4.5, 2.5, 0x59382d, 4);
  }
}

function sack(m, flour) {
  const tint = flour ? 0xeddaa9 : 0xc99d64, stripe = flour ? 0xb3341e : 0x36754f;
  m.turn([[0, 62, tint], [65, 65, tint], [81, 102, tint], [82, 154, tint], [70, 193, tint], [66, 210, tint],
    [70, 214, stripe], [72, 222, stripe], [0, 222, stripe]], 8, (x, y, z, a) => {
    const edge = 1 / Math.pow(cos(a) ** 6 + sin(a) ** 6, 1 / 6);
    return [x * edge, y, z * edge * Math.min(1.17, 0.17 + (210 - y) / 44)];
  });
  m.block(0, 137, 96, 86, 70, 5, stripe);
  if (flour) {
    m.block(0, 137, 99, 3, 46, 4, ivory);
    for (let j = 0; j < 3; j++) for (const side of [-1, 1]) {
      m.oval(11 * side, 126 + j * 13, 101, 11, 5, 3, ivory, 4, 0, 5 * side);
    }
  } else {
    for (let i = 0; i < 3; i++) m.oval((i - 1) * 19, 137, 100, 7, 18, 3, ivory, 7, 0, -9);
  }
}

function coffee(m) {
  m.turn([[0, 65, 0x28171c], [80, 65, 0x28171c], [83, 75, 0x71321c], [83, 158, 0x9a4a28],
    [84, 170, 0xe59a39], [87, 173, 0x33212a], [87, 188, 0x26151e], [82, 193, ochre],
    [77, 188, 0x372833], [0, 188, 0x26151e]], 12);
  m.oval(0, 127, 82, 43, 37, 4, ivory, 9);
  for (const side of [-1, 1]) m.oval(side * 12, 128, 86, 9, 24, 4, 0x602916, 6, 0, 6);
  for (const side of [-1, 1]) m.oval(side * 14, 190, 0, 13, 3, 34, ochre, 7, 0.47);
}

function butcher(m, beef) {
  m.block(0, 79, 0, 176, 22, 226, 0xc6a774, ivory);
  if (beef) {
    m.turn([[0, 89, 0x891c22], [68, 90, 0xb51b23], [74, 116, 0xd34238], [73, 128, ivory],
      [66, 130, ivory], [61, 131, 0xe44738], [0, 134, 0xbe2529]], 12,
    (x, y, z, a) => [x * (1 + 0.16 * sin(3 * a)), y, z * 1.34]);
    for (let i = -1; i <= 1; i++) {
      m.strand([[-48, 132, 26 * i, 0], [-27, 134, 35 * i + 8, 2], [16, 134, 29 * i - 9, 3], [52, 132, 34 * i + 7, 0]], 0xfcd1b4);
    }
  } else {
    for (const side of [-1, 1]) {
      m.oval(20 * side, 116, 50 * side, 70, 38, 45, 0xe89573, 9, side * 0.16);
      m.oval(-27 * side, 111, 54 * side, 50, 24, 26, 0xf7c6a0, 8, side * 0.16);
      for (const offset of [-1, 1]) m.oval(-73 * side, 118, 58 * side + offset * 9, 16, 14, 12, ivory, 6);
    }
  }
}

function produce(m, id) {
  for (let i = 0; i < 6; i++) {
    const x = (i % 2 ? 47 : -48) + 5 * sin(2 * i), z = (Math.floor(i / 2) - 1) * 83 + 6 * cos(i);
    const y = 103 + 9 * sin(3.5 * i + 1);
    if (id === 'mushroom') {
      mushroom(m, x, y + 7, z, 45, 0.4 * sin(3 * i + 1), 6);
    } else if (id === 'potato') {
      m.oval(x, y, z, 47, 37, 41, i % 2 ? 0xd29644 : 0xeda953, 7, i);
      m.oval(x + 10 * sin(3.7 * i), y + 34, z + 9 * cos(i), 6, 3, 4, 0xaa6129, 4);
    } else if (id === 'tomato') {
      m.oval(x, y, z, 47, 42, 44, i % 3 ? 0xe5240d : 0xe9450f, 7);
      for (let k = 0; k < 4; k++) {
        const a = k * PI / 2 + i, u = 26 * cos(a), v = 26 * sin(a);
        m.indices.push(m.point(x - v / 4, y + 46, z + u / 4, 0x4b8b2f), m.point(x + u, y + 36, z + v, 0x7ba921),
          m.point(x + v / 4, y + 46, z - u / 4, 0x274d22));
      }
    } else if (id === 'avocado') {
      const half = i === 3;
      const profile = half ? [[0, -36, glaze], [39, -16, 0x344918], [43, 15, 0x415922], [38, 20, 0xa2bf2e], [0, 20, 0xffec74]] :
        [[0, -36, glaze], [41, -12, 0x26401e], [39, 18, 0x466926], [0, 42, 0x7f9833]];
      m.turn(profile, 7, (u, v, w) => [x + u * (1 + w * 0.007), y + v, z + w * 1.16]);
      if (half) m.oval(x, y + 22, z + 9, 19, 17, 19, 0x9f4c1f, 7);
    }
  }
}

const dishes = {
  salad, fries: fryPlate,
  pasta: (m, stage) => bowlFood(m, stage, true),
  risotto: (m, stage) => bowlFood(m, stage, false),
  steak: (m, stage) => entree(m, stage, false),
  'chef-special': (m, stage) => entree(m, stage, true),
};

export function createCuisine({ addMesh, material }) {
  const finish = material('#ffffff', { vertexColors: true, roughness: 0.51 });
  const metal = material('#ffffff', { vertexColors: true, roughness: 0.39, metalness: 0.25 });
  const clear = material('#ffffff', { vertexColors: true, roughness: 0.18, transparent: true, opacity: 0.42, depthWrite: false });

  function ingredientModel(id, loose = false) {
    const group = new THREE.Group(), m = new Sculpture();
    if (!loose) marketBox(m);
    if (id === 'coffee') coffee(m);
    else if (id === 'flour' || id === 'rice') sack(m, id === 'flour');
    else if (id === 'steak' || id === 'chicken') butcher(m, id === 'steak');
    else produce(m, id);
    addMesh(group, m.geometry(), finish);
    return group;
  }

  function wareModel(type, { dirty = false, recipeId = null, remaining = 1, pattern = 0, bites, totalBites } = {}) {
    const group = new THREE.Group(), m = new Sculpture();
    const meal = recipeId === 'burger' && !dirty ? sandwich(bites, totalBites, remaining) : null;
    const stage = Math.ceil(Math.min(1, Math.max(0, meal?.remaining ?? remaining)) * 3);
    if (type === 'plate' || type === 'bowl') {
      ceramic(m, type === 'bowl', Boolean(recipeId && stage && !dirty));
      if (recipeId && !dirty) {
        if (recipeId === 'dip') dip(m, 3);
        else if (meal?.model) addMesh(group, meal.model.geometry(), finish).name = 'sandwich';
        else if (stage && Object.hasOwn(dishes, recipeId)) dishes[recipeId](m, stage);
        if (meal?.crumbs || stage < 3) crumbs(m, type === 'bowl' ? 17 : 12, meal?.crumbs);
      }
    } else if (type === 'glass' || type === 'stemglass') {
      const crystal = new Sculpture();
      glass(m, crystal, type === 'stemglass');
      addMesh(group, crystal.geometry(), clear).castShadow = false;
    } else vessel(m, type);
    if (dirty) soiled(m, type, pattern);
    addMesh(group, m.geometry(), type === 'pan' ? metal : finish);
    return group;
  }

  // One dynamic draw. Retain ranges in the finished geometry so no piece
  // changes shape, surface or placement when the order becomes ready.
  function fryPieces(parent) {
    const m = new Sculpture(), pieces = [];
    fryPlate(m, 3, pieces);
    const mesh = addMesh(parent, m.geometry(), finish);
    mesh.scale.setScalar(0.9);
    mesh.frustumCulled = false;
    const { position, normal } = mesh.geometry.attributes;
    for (let i = 0; i < pieces.length; i++) {
      pieces[i].end = pieces[i + 1]?.start ?? position.count;
    }
    position.setUsage(THREE.DynamicDrawUsage);
    normal.setUsage(THREE.DynamicDrawUsage);
    return { mesh, pieces, rest: position.clone(), normals: normal.clone() };
  }

  // Parent follows the skillet floor, then the carrier and the plate base.
  // Plate = 1 restores the very same surfaces as the full order.
  function panFood(parent, recipe) {
    const food = new Sculpture(), trim = new Sculpture(), cuts = [];
    const wet = recipe === 'pasta' || recipe === 'risotto';
    if (wet) bowlFood(food, 3, recipe === 'pasta', trim);
    else entree(food, 3, recipe === 'chef-special', trim, cuts);
    const gloss = material('#ffffff', { vertexColors: true, roughness: 0.32 });
    const mesh = addMesh(parent, food.geometry(), gloss), garnish = addMesh(parent, trim.geometry(), finish);
    const { shape, pan, plated } = panShape(mesh.geometry, recipe, cuts);
    const sizzle = new Sculpture(), caps = [];
    panJuices(sizzle, mesh, recipe, cuts, caps);
    const foam = addMesh(mesh, sizzle.geometry(), gloss);
    const points = foam.geometry.attributes.position.setUsage(THREE.DynamicDrawUsage), rest = points.array.slice();
    mesh.scale.setScalar(0.9);
    garnish.scale.setScalar(0.9);
    mesh.frustumCulled = foam.frustumCulled = false;
    let prior;
    function update(cook, plate = 0, stir = 0, flowing = false) {
      const smooth = THREE.MathUtils.smoothstep;
      shape(Math.max(plate, smooth(cook, 0.04, 0.83)), plate, flowing);
      mesh.material = plate === 1 ? finish : gloss;
      if (wet) {
        mesh.rotation.y = stir * 0.26 * (1 - plate);
        mesh.position.x = stir * 0.006 * (1 - plate);
      }
      foam.visible = plate === 0 && cook < 0.84;
      if (foam.visible && cook !== prior) {
        const oil = 1 - smooth(cook, 0.78, 0.84), spread = wet ? 1 : 0.5 + 0.5 * oil;
        foam.scale.set(spread, oil, spread);
        const heat = smooth(cook, 0.03, 0.21) * (1 - smooth(cook, 0.71, 0.81));
        for (let i = 0; i < caps.length; i++) {
          const { start, end, y } = caps[i];
          const age = (cook * (17 + 0.65 * i) + i * 0.618) % 1;
          const rise = 0.04 + 1.38 * heat * smooth(age, 0, 0.67) * (1 - smooth(age, 0.72, 1));
          for (let j = start; j < end; j++) points.setY(j, y + rise * (rest[3 * j + 1] - y));
        }
        points.needsUpdate = true;
        prior = cook;
      }
      const drop = smooth(plate, 0.78, 1);
      garnish.visible = drop > 0;
      garnish.position.y = wet ? 0.028 * (1 - drop) : 0;
    }
    update(0);
    return { mesh, garnish, update, pan, plated, cuts };
  }

  let crust;
  function burgerFinish() {
    return crust ??= crustFinish(material, finish);
  }

  function burgerParts(parent) {
    // These are the very same surfaces as the plated sandwich. They only
    // need independent transforms between commitment and final assembly.
    const heel = new Sculpture(), filling = new Sculpture(), crown = new Sculpture();
    burger(heel, 3, filling, crown);
    return [heel, filling, crown].map(part => {
      sizeBurger(part);
      const meat = part === filling;
      const mesh = addMesh(parent, part.geometry(), meat ? burgerFinish() : finish);
      if (meat) preparePatty(mesh);
      mesh.scale.setScalar(0.9);
      return mesh;
    });
  }

  // A single low-cost bite for the tines, in the same palette as the
  // actual plate. It never appears on the approach or the return stroke.
  function morsel(parent, recipe) {
    const m = new Sculpture();
    if (recipe === 'pasta') {
      for (let i = -1; i <= 1; i++) {
        m.strand(Array.from({ length: 14 }, (_, j) => {
          const a = j * 0.81;
          return [Math.sin(a) * 11, 6 + Math.cos(a) * 9, i * 7 + j - 7, j === 0 || j === 13 ? 0 : 4.5];
        }), i === 0 ? 0xe66a21 : 0xffb434, 5);
      }
      m.oval(7, 9, 6, 9, 7, 11, 0xb7230e, 6);
    } else if (recipe === 'risotto') {
      for (let i = 0; i < 9; i++) m.oval(Math.cos(i * 2.4) * 9, 3 + i, Math.sin(i * 2.4) * 9,
        7, 4, 5, i % 2 ? 0xffdd8c : 0xe8ad66, 5, i * 2.4);
      mushroom(m, 2, 13, 1, 10, 0.25, 5);
    } else if (recipe === 'salad') {
      for (const side of [-1, 1]) leaf(m, 0, 1, 0, side * 1.36, 21, 13, 12);
      tomato(m, 0, 9, 0, 11);
    } else if (recipe === 'fries') {
      m.block(4, 5, 0, 51, 9, 10, 0xd88c2e, 0xffbf32, 0.3, -3);
    } else {
      m.block(0, 6, 0, 24, 17, 18, 0xb95b37, 0x8c401e, 0.08);
      m.block(0, 15, 0, 17, 2, 2, 0x521e14, 0x77311a, 0.45);
    }
    const bite = addMesh(parent, m.geometry(), finish);
    bite.visible = false;
    bite.userData.recipe = recipe;
    return bite;
  }
  return { wareModel, ingredientModel, burgerParts, burgerFinish, fryPieces, panFood, morsel };
}
