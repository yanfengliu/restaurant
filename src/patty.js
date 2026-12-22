import { Color, DataTexture, DynamicDrawUsage, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter } from 'three';

const { sin, cos, PI } = Math;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// Radius and height in mm, then the number of samples. Leave the underside
// flat for the turner. Keep the highest ridges inside the cheese layer.
const profile = [
  [0, 46, 1], [68, 46, 36], [82, 47.8, 72], [88, 51, 72], [92, 55.5, 72],
  [94, 60, 72], [93, 64, 72], [94, 68, 72], [91, 72.5, 72], [87.2, 78.4, 72],
  [79, 78.5, 64], [72, 79, 56], [65, 79, 50], [58, 79, 44], [51, 79, 40], [44, 79, 35],
  [37, 79, 29], [30, 79, 24], [23, 79, 18], [16, 79, 12], [9, 79, 6], [0, 79, 1],
];
const crust = [
  0x201314, 0x2f1d19, 0x3d221d, 0x502f24, 0x61392a, 0x6c3e2d,
  0x7b4832, 0x8e5438, 0x9e6242, 0xb1704c, 0xca895d, 0xe9b882,
];
const mince = [
  0x84282c, 0x992e2f, 0xa83933, 0xb23e39, 0xbc463e, 0xc34d44,
  0xce5a4f, 0xd7675d, 0xe07168, 0xe78974, 0xe79d85, 0xf5c29f,
];
const pressed = [0x573224, 0x684332, 0x7f5143, 0x9b7052, 0xb68566, 0xcf9a70];

function grain(k) {
  k = Math.imul(k ^ (k >>> 16), 0x45d9f3b);
  k = Math.imul(k ^ (k >>> 16), 0x45d9f3b);
  return ((k ^ (k >>> 16)) >>> 0) / 2147483648 - 1;
}

// Walk the two rims in angular order even when they have different counts.
// Vary the diagonals so the surface doesn't read as concentric bands.
function join(indices, lower, upper, a, b) {
  let i = 0, j = 0;
  while (i < a || j < b) {
    const lo = lower + i % a, hi = upper + j % b;
    const left = (i + 0.5) * b, right = (j + 0.5) * a;
    if (left < right || (left === right && grain(lo * 3 + hi) < 0)) {
      if (a > 1) indices.push(lo, lower + (i + 1) % a, hi);
      i++;
    } else {
      if (b > 1) indices.push(lo, upper + (j + 1) % b, hi);
      j++;
    }
  }
}

// Carry three deep tears and an uneven pressed edge up the sides. The
// shorter ripples die away towards the middle of the cooking surface.
function contour(radius, angle, column, ripple) {
  if (!radius) return 0;
  const i = Math.floor(column), f = column - i;
  const edge = grain(i + 51) * (1 - f) + grain((i + 1) % 72 + 51) * f;
  const tear = clamp(1 - 48 * sin(1.5 * angle + 0.17) ** 2, 0, 1) * 11.5;
  const shape = 3.4 * sin(3 * angle + 0.4) + 2.4 * cos(5 * angle) + 2.6 * sin(9 * angle - 0.37);
  const bulge = 1.7 * cos(2 * angle + 0.2) - 1.65 * sin(4 * angle);
  return radius + clamp(shape + 5 * edge - tear, -13, 8.2) * (radius / 94) ** 3 + bulge * (radius / 94) + ripple;
}

function* stamp() {
  const points = [], raw = [], middle = [], lag = [], indices = [], uv = [];
  const cold = mince.map(c => new Color(c)), warm = pressed.map(c => new Color(c));
  function vertex(x, y, z, tint, red, tan, delay, u, v) {
    points.push([x, y, z, tint]);
    raw.push(red.r, red.g, red.b);
    middle.push(tan.r, tan.g, tan.b);
    lag.push(delay);
    uv.push(u, v);
  }
  let previous;
  for (let row = 0; row < profile.length; row++) {
    const [radius, base, count] = profile[row], start = points.length;
    const toast = row < 3 ? 3.2 : row <= 8 ? 3.6 : row === 9 ? 3.05 : 4.3;
    // The texture fades to a neutral value just under the cheese. The
    // exposed sides thus keep the same finish once the bun closes.
    const reach = (row === 0 ? 0 : row <= 8 ? 127 : row === 9 ? 98 : radius * 0.88) / 198;
    for (let i = 0; i < count; i++) {
      const id = row * 77 + i;
      const lump = grain(id * 17 + 37), ripple = grain(id * 19 + 87), fat = grain(id * 29 + 111);
      const a = (i + 0.16 * grain(id * 31 + 14) + (row % 2) * 0.11) * (2 * PI) / count;
      const r = contour(radius, a, i / count * 72, ripple * (row >= 3 && row <= 7 ? 2.39 : 1.34));
      const x = cos(a) * r, z = -sin(a) * r;
      const field = (sin(0.084 * x - 0.02 * z) + 0.63 * cos(0.092 * z + 0.045 * x)
        + 0.42 * sin(0.134 * x - 0.15 * z)) * 0.55;
      const crack = 0.057 * x - 0.036 * z + 0.75 * cos(0.07 * z) + 0.2 * sin(0.14 * x);
      const fissure = Math.exp(-19 * sin(crack) ** 2);
      let y = base;
      if (row > 9) {
        const ridges = sin(0.204 * x + 1.3 * cos(0.14 * z)) * cos(0.19 * z + 1.1 * sin(0.13 * x));
        y = clamp(base + lump * 2.17 + 0.8 * field + 3.75 * ridges - 2.31 * fissure, 74.8, 81.6);
      } else if (row === 9) y += 0.8 * lump + 0.43 * field;
      else if (row >= 2) y += lump * (row === 2 ? 0.66 : 1.52) + 0.47 * field;
      const fleck = row > 9 && grain(id * 3 + 11) > 0.931 ? 4.93 : 0;
      const shade = toast + field * 1.9 + 0.97 * lump + 2.67 * fat - 4.1 * fissure + fleck;
      const tint = crust[clamp(Math.round(shade), 0, crust.length - 1)];
      const red = cold[clamp(Math.round(5.25 + field * 1.3 + lump * 1.34 + fat * 4.9), 0, cold.length - 1)];
      const tan = warm[clamp(Math.floor(3 + fat * 2 + field + 0.38 * lump), 0, warm.length - 1)];
      const delay = clamp((y - 46) / 161 + field * 0.08 + ripple * 0.12, 0, 0.38);
      vertex(x, y, z, tint, red, tan, delay, 0.5 + reach * cos(a), 0.5 - reach * sin(a));
    }
    if (row) join(indices, previous, start, profile[row - 1][2], count);
    previous = start;
    if (row % 3 === 2) yield;
  }

  // Split a few wall triangles into charred pockets and projecting flecks.
  // Each belongs to the solid so a bite can cut straight through it.
  for (let t = 0, end = indices.length; t < end; t += 3) {
    const sample = grain(t + 3122);
    if (sample < 0.46 || sample > 0.805) continue;
    const a = indices[t], b = indices[t + 1], c = indices[t + 2];
    const y = (points[a][1] + points[b][1] + points[c][1]) / 3;
    if (y < 52 || y > 75) continue;
    const relief = grain(t * 34 + 12), pull = 1 + relief * 0.016;
    const x = (points[a][0] + points[b][0] + points[c][0]) / 3 * pull;
    const z = (points[a][2] + points[b][2] + points[c][2]) / 3 * pull;
    const tint = relief > 0.71 ? 0xc78b54 : relief > 0.36 ? 0x804d32 : 0x1b1010;
    const red = cold[relief > 0.74 ? 11 : relief > 0.36 ? 8 : 1];
    const tan = warm[relief > 0.74 ? 5 : relief > 0.36 ? 3 : 0];
    const u = (uv[2 * a] + uv[2 * b] + uv[2 * c]) / 3;
    const v = (uv[2 * a + 1] + uv[2 * b + 1] + uv[2 * c + 1]) / 3;
    const k = points.length;
    vertex(x, y, z, tint, red, tan, (lag[a] + lag[b] + lag[c]) / 3, u, v);
    indices[t + 2] = k;
    indices.push(b, c, k, c, a, k);
  }
  return { points, indices, uv, lag, raw: Float32Array.from(raw), middle: Float32Array.from(middle) };
}

// One linear 128² map drives the fine browned grain, bump and oily glints.
// In the guard band a texel of 170/255 times 1.5 restores the plated finish.
const size = 128, neutral = 170, gain = 255 / neutral;
function* scatter() {
  const data = new Uint8Array(size * size * 4), noise = new Uint8Array(size * size);
  let seed = 987021;
  for (let i = 0; i < noise.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    noise[i] = seed >>> 24;
  }
  yield;
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const i = x + z * size;
      const u = 2 * x - 127, v = 2 * z - 127;
      const fade = clamp(12100 - u * u - v * v, 0, 2048);
      const fine = noise[(x >> 1) + (z >> 1) * size];
      const coarse = noise[79 + (x >> 2) + (z >> 2) * size];
      const value = 357 - noise[i] - ((fine + coarse) >> 1);
      const shade = neutral + ((fade * clamp(72 - ((3 * value) >> 2), -55, 77)) >> 11);
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = shade;
      data[i * 4 + 3] = 255;
    }
    if (z % 16 === 15) yield;
  }
  return data;
}

let recipe, pixels;
function* prepare() {
  recipe = yield* stamp();
  yield;
  pixels = yield* scatter();
}
const baking = prepare();

// Optional. Advance once per idle callback until true. No timers or GPU
// resources here. A first order can finish just the portion it needs.
export function warmPatty() {
  return Boolean(pixels) || baking.next().done;
}

export function addPatty(sculpture) {
  while (!recipe) warmPatty();
  const offset = sculpture.positions.length / 3;
  for (const point of recipe.points) sculpture.point(...point);
  for (const i of recipe.indices) sculpture.indices.push(i + offset);
}

export function crustFinish(material, finish) {
  const m = material('#ffffff', {
    name: 'seared meat', vertexColors: true, roughness: finish.roughness * gain, bumpScale: 3.2,
  });
  if (!m.map) {
    while (!pixels) warmPatty();
    const map = new DataTexture(pixels, size, size);
    map.magFilter = LinearFilter;
    map.minFilter = LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    m.color.setScalar(gain);
    m.map = m.bumpMap = m.roughnessMap = map;
    m.addEventListener('dispose', () => map.dispose());
  }
  return m;
}

const steps = new WeakMap(), cooked = 96;
export function preparePatty(mesh) {
  mesh.geometry.setAttribute('uv', new Float32BufferAttribute(recipe.uv, 2));
  const color = mesh.geometry.getAttribute('color');
  color.setUsage(DynamicDrawUsage);
  recipe.done ??= color.array.slice();
  steps.set(mesh, cooked);
}

// Only an exposed patty changes colour. Keep its shape, normals and support
// points fixed. The last step copies the exact plated colours back.
export function searPatty(mesh, progress) {
  if (!Number.isFinite(progress) || !steps.has(mesh)) return;
  const step = clamp(Math.round(progress * cooked), 0, cooked);
  if (step === steps.get(mesh)) return;
  const color = mesh.geometry.getAttribute('color'), dst = color.array;
  const { raw, middle, done, lag } = recipe;
  if (step === 0 || step === cooked) dst.set(step === 0 ? raw : done);
  else {
    const p = step / cooked;
    for (let i = 0; i < lag.length; i++) {
      const first = clamp((p - lag[i] * 0.74) / 0.4, 0, 1);
      const t = clamp((p - 0.24 - lag[i]) / (0.7 - lag[i]), 0, 1);
      const char = t * t * (3 - 2 * t);
      for (let j = 3 * i; j < 3 * i + 3; j++) {
        const tan = raw[j] + (middle[j] - raw[j]) * first;
        dst[j] = tan + (done[j] - tan) * char;
      }
    }
  }
  steps.set(mesh, step);
  color.needsUpdate = true;
}
