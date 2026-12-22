import * as THREE from 'three';
import { brush } from './finishes.js';

const { PI, sin, cos, abs } = Math;
const tau = 2 * PI, golden = PI * (3 - Math.sqrt(5));
const point = (x, y, z) => new THREE.Vector3(x, y, z);
const radial = a => point(sin(a), 0, cos(a));
const up = point(0, 1, 0);
const offset = (p, d, length, rise = 0) => p.clone().addScaledVector(d, length).addScaledVector(up, rise);
const bend = (a, b, c, t) => a.clone().lerp(b, t).lerp(b.clone().lerp(c, t), t);

// Gather the many small branches and blades into one indexed mesh per finish.
// Rings can end in a single pole. Open strips share their normals across folds.
function gardenMesh() {
  const vertices = [], colors = [], uv = [], indices = [];
  const color = new THREE.Color();
  function vertex(p, hue, light = 1, u = 0.02, v = 0.02) {
    const index = vertices.length / 3;
    vertices.push(p.x, p.y, p.z);
    color.setHex(hue).multiplyScalar(light);
    colors.push(color.r, color.g, color.b);
    uv.push(u, v);
    return index;
  }

  function grid(rows, segments, sample, closed = false, gap) {
    let lower;
    for (let i = 0; i < rows; i++) {
      const upper = [];
      for (let j = 0; j < segments + (closed ? 0 : 1); j++) {
        const p = sample(i, j / segments, j);
        upper.push(p ? vertex(...p) : upper[0]);
      }
      if (lower) for (let j = 0; j < segments; j++) {
        if (gap?.(i, j)) continue;
        const next = (j + 1) % upper.length;
        if (lower[j] !== lower[next]) indices.push(lower[j], lower[next], upper[j]);
        if (upper[j] !== upper[next]) indices.push(lower[next], upper[next], upper[j]);
      }
      lower = upper;
    }
  }

  function tube(path, radii, hue, segments = 5, bark = false) {
    const tangent = point(0, 0, 0), right = point(0, 0, 0), normal = point(0, 0, 1);
    grid(path.length, segments, (i, u) => {
      if (!u) {
        tangent.subVectors(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]).normalize();
        right.crossVectors(tangent, normal);
        if (right.lengthSq() < 1e-6) right.crossVectors(tangent, abs(tangent.y) > 0.9 ? radial(0) : up);
        right.normalize();
        normal.crossVectors(right, tangent);
      }
      if (!radii[i] && u) return null;
      const a = tau * u + (bark ? i * 0.18 : 0);
      const grain = sin(5 * tau * u + 0.38 * i) + 0.56 * cos(3 * a + 0.55 * i);
      const r = radii[i] * (bark ? 1 + 0.084 * grain : 1);
      const p = offset(path[i], right, r * sin(a)).addScaledVector(normal, r * cos(a));
      const tone = (bark ? 1.16 + 0.21 * grain : 1 + 0.11 * sin(2 * a)) * (i ? 1 : 0.63);
      if (bark) return [p, hue, tone, 0.1 + abs(2 * u - 1) * 0.86, 0.63 * p.y + 0.07 * p.x];
      return [p, hue, tone];
    }, true);
  }

  function oval(center, rx, ry, rz, hue, sides = 6, rows = 4) {
    grid(rows + 1, sides, (i, u) => {
      if (u && (i === 0 || i === rows)) return null;
      const a = PI * (i / rows - 0.5), r = cos(a);
      return [point(rx * sin(u * tau) * r, ry * sin(a), rz * cos(u * tau) * r).add(center), hue, 0.83 + sin(a) * 0.31];
    }, true);
  }

  function fit(limit) {
    for (let i = 0; i < vertices.length; i += 3) {
      limit.radiusSq = Math.max(limit.radiusSq, vertices[i] ** 2 + vertices[i + 2] ** 2);
      limit.height = Math.max(limit.height, vertices[i + 1]);
    }
  }

  function build(limit) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices);
    if (limit) {
      const width = Math.min(1, 2.32 / Math.sqrt(limit.radiusSq));
      geometry.scale(width, Math.min(1, 5.52 / limit.height), width);
    }
    geometry.computeVertexNormals();
    return geometry;
  }
  return { grid, tube, oval, fit, build };
}

// A single curved blade texture. The mesh supplies the hue, waxy ridge,
// rolled edges, tears and the direction of the leaf.
function venation(ctx, rand) {
  ctx.fillStyle = '#eeeedd';
  ctx.fillRect(0, 0, 256, 512);
  for (const sign of [-1, 1]) {
    for (let y = 0; y < 605; y += 4 + 7 * rand()) {
      const end = y - 32 - 94 * (1 - y / 605);
      ctx.beginPath();
      ctx.moveTo(128, y);
      ctx.quadraticCurveTo(128 + sign * 53, y - 4, 128 + sign * 134, end);
      ctx.lineWidth = 0.6 + 1.7 * rand();
      ctx.strokeStyle = rand() < 0.5 ? 'rgba(42,75,30,.21)' : 'rgba(255,255,224,.55)';
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#fffdee';
  ctx.fillRect(126, 0, 4, 512);
}

function planter(m, variant, rand) {
  const dark = 0x803c28, rim = 0xee9960, clay = [0xd65b36, 0xd87644, 0xad4939][variant];
  const accent = [0x145b60, 0xffce75, 0x2d6868][variant], slip = [0xffe4ae, 0x205988, 0xfde8bd][variant];
  function wheel(profile) {
    m.grid(profile.length, 36, (i, u) => {
      const [r, y, hue] = profile[i];
      if (!r && u) return null;
      return [radial(tau * u).multiplyScalar(r).setY(y), hue, 0.98 + 0.05 * sin(11 * u * tau)];
    }, true);
  }
  wheel([[0, 0, dark], [0.243, 0, dark], [0.255, 0.007, clay], [0.281, 0.044, clay],
    [0.28, 0.054, rim], [0.266, 0.055, rim], [0.248, 0.027, dark], [0.16, 0.027, dark]]);
  wheel([[0.183, 0.025, dark], [0.197, 0.04, clay], [0.207, 0.06, rim], [0.203, 0.073, dark],
    [0.233, 0.136, clay], [0.258, 0.245, clay], [0.262, 0.257, accent], [0.265, 0.27, accent],
    [0.266, 0.273, slip], [0.279, 0.37, slip], [0.28, 0.374, accent], [0.28, 0.389, accent],
    [0.281, 0.392, dark], [0.295, 0.4, clay], [0.301, 0.411, rim], [0.3, 0.452, clay],
    [0.296, 0.46, rim], [0.274, 0.461, rim], [0.265, 0.455, dark], [0.263, 0.39, dark]]);
  // Raised diamonds in the ivory slip alternate with painted dots.
  for (let i = 0; i < 18; i++) {
    const a = tau * i / 18;
    m.grid(3, 2, (j, u) => {
      if (j !== 1 && u) return null;
      const r = 0.275 + (j - 1) * 0.005;
      const pigment = i % (variant + 2) ? accent : (variant === 1 ? 0xffead1 : clay);
      const angle = j === 1 ? a + (u - 0.5) * 0.245 : a;
      return [radial(angle).multiplyScalar(r).setY(0.284 + j * 0.037), pigment];
    });
    m.oval(radial(a + PI / 18).multiplyScalar(0.274).setY(0.321), 0.008, 0.009, 0.008, variant === 1 ? 0xffebb3 : clay, 5, 2);
  }
  wheel([[0.266, 0.414, 0x342520], [0.23, 0.428, 0x624032], [0, 0.443, 0x472920]]);
  for (let i = 0; i < 24; i++) {
    const r = 0.085 + 0.147 * rand(), size = 0.009 + 0.016 * rand();
    const p = radial(i * golden).multiplyScalar(r).setY(0.444 - r * 0.074);
    m.oval(p, size, size * 0.62, size * 0.8, [0x9e6844, 0x85513a, 0xcc966b, 0x624234][i % 4], 5, 2);
  }
}

// Broad blades bend about their own ribs. Paired incisions break the margins
// of older leaves. Some of the split leaves have open windows beside the rib.
function broadLeaf(m, from, control, tip, angle, width, hue, split, index, rand) {
  const rows = split ? 19 : 17;
  const columns = split ? [-1, -0.79, -0.51, -0.23, -0.047, 0, 0.047, 0.23, 0.51, 0.79, 1] :
    [-1, -0.72, -0.38, -0.047, 0, 0.047, 0.38, 0.72, 1];
  const turn = (rand() - 0.5) * 1.18, laterals = radial(angle + PI / 2);
  const cuts = split ? [5, 9, 13] : index % 3 === 0 ? [7, 12] : [8 + index % 4];
  const slices = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, wave = sin(PI * t);
    const along = bend(from, control, tip, t);
    const axis = control.clone().sub(from).lerp(tip.clone().sub(control), t).normalize();
    const across = laterals.clone().applyAxisAngle(axis, turn * wave);
    const normal = axis.clone().cross(across);
    const span = width * wave ** (split ? 0.43 : 0.69) * (split ? 1.25 - t * 0.7 : 1.07 - t * 0.22);
    slices.push({ t, along, axis, across, normal, span });
  }
  m.grid(rows + 1, columns.length - 1, (i, u, j) => {
    if ((i === 0 || i === rows) && u) return null;
    const { t, along, axis, across, normal, span } = slices[i];
    let x = columns[j];
    if (split) {
      // Pull in the ends of each opening to make a narrow, curved lens.
      if ((i === 6 || i === 8) && (j === 2 || j === 3)) x = -0.37 + (x + 0.37) * 0.24;
      if ((i === 10 || i === 12) && (j === 7 || j === 8)) x = 0.37 + (x - 0.37) * 0.24;
    }
    const h = abs(x);
    const side = x < 0 ? 1 : 0;
    const incision = cuts.includes(i - side) && (split || (index + side) % 3 !== 1);
    const edge = incision ? (split ? 0.32 + 0.16 * sin(index + i) : 0.67) : 1 + 0.055 * sin(t * 29 + x * 3);
    const fold = (h > 0 ? -0.08 : 0.015) - h * h * (0.19 + 0.12 * sin(i * 1.1 + x));
    const p = along.clone().addScaledVector(across, span * x * edge).addScaledVector(normal, span * fold);
    p.addScaledVector(axis, span * h ** 2 * (split ? 0.47 * (t - 0.34) : 0.13));
    const light = (0.72 + 0.4 * t + 0.09 * sin(2.6 * i)) * (1 - 0.12 * h + 0.1 * x);
    return [p, x === 0 ? (split ? 0x85ba71 : 0xb1ca68) : hue, light, 0.5 + x * 0.48, 0.02 + 0.96 * t];
  }, false, (row, col) => split && (((row === 7 || row === 8) && col === 2) || ((row === 11 || row === 12) && col === 7)));
}

// The youngest leaves start low in the planter, hiding the cut ends of
// mature stalks. Lateral folds roll from the sheath into a narrow spear.
function shoots(m, phase, rand) {
  for (let i = 0; i < 8; i++) {
    const a = phase + golden * i, d = radial(a), across = radial(a + PI / 2);
    const root = d.clone().multiplyScalar(0.074).setY(0.428);
    const crest = d.clone().multiplyScalar(0.124).setY(0.62 + 0.25 * rand());
    const tip = d.clone().multiplyScalar(0.18 + 0.094 * rand()).setY(0.554 + 0.164 * rand());
    m.grid(7, 4, (j, u) => {
      if (j === 6 && u) return null;
      const p = bend(root, crest, tip, j / 6);
      const w = 2 * u - 1, span = (0.012 + sin(PI * j / 6) * 0.035);
      p.addScaledVector(across, w * span).addScaledVector(d, -0.37 * span * w * w);
      return [p, u === 0.5 ? 0x86ac45 : i % 2 ? 0x407733 : 0x388557, 0.39 + 0.13 * j,
        0.02 + 0.96 * u, 0.04 + j * 0.15];
    });
  }
}

function paradiseFlower(m, root, angle, height) {
  const d = radial(angle);
  const top = offset(root, d, 0.155, height);
  m.tube([root, offset(root, d, 0.045, height * 0.64), top], [0.016, 0.013, 0.008], 0x55862e, 6);
  const tip = offset(top, d, 0.207, 0.036);
  m.tube([top, offset(top, d, 0.051), offset(top, d, 0.13, 0.011), tip], [0.012, 0.03, 0.018, 0], 0xa33826, 7);
  for (let i = 0; i < 5; i++) {
    const base = offset(top, d, 0.015 + 0.024 * i, 0.013);
    const end = offset(base, radial(angle + 0.24 * sin(i * 2)), 0.045 * (i - 1), 0.17 - 0.006 * i * i);
    const mid = base.clone().lerp(end, 0.45);
    m.tube([base, mid, end], [0.007, 0.016, 0], i === 3 ? 0x5042ad : i % 2 ? 0xffbb25 : 0xff680d, 5);
  }
}

function rosette(solid, leaves, phase, split, rand) {
  const count = split ? 12 : 13;
  const shades = split ? [0x1b6f4c, 0x347f40, 0x2b9852, 0x267862] : [0x2b8053, 0x519943, 0x177659, 0x64a842];
  for (let i = 0; i < count; i++) {
    const a = phase + i * golden, d = radial(a);
    const age = i / (count - 1);
    const foot = d.clone().multiplyScalar(0.018 + age * 0.061).setY(0.413);
    const r = 0.072 + 0.12 * age;
    const start = d.clone().multiplyScalar(r).setY(1.25 - 0.55 * age + rand() * 0.081);
    const end = d.clone().multiplyScalar(0.205 + 0.26 * sin(age * 1.58)).setY(start.y + 0.502 - age * 0.551 - rand() * 0.075);
    const mid = d.clone().multiplyScalar(0.105 + 0.32 * age).setY(start.y + 0.316 - age * 0.11);
    const knee = offset(foot, d, -0.035, (start.y - foot.y) * 0.66);
    const path = [foot, bend(foot, knee, start, 0.41), bend(foot, knee, start, 0.78),
      start, bend(start, mid, end, 0.065), bend(start, mid, end, 0.17)];
    solid.tube(path, [0.021, 0.018, 0.014, 0.01, 0.006, 0], [0x417e35, 0x659535, 0x417657][i % 3], 5);
    broadLeaf(leaves, start, mid, end, a, (split ? 0.171 : 0.123) * (0.82 + rand() * 0.25), shades[i % 4], split, i, rand);
  }
  if (!split) {
    paradiseFlower(solid, point(0.012, 0.416, 0.031), phase + 0.37, 0.99);
    paradiseFlower(solid, point(-0.043, 0.416, -0.017), phase + 3.37, 0.75);
  }
}

// A pinnate palm. Leaflets turn towards the end of each arching rachis.
// The central fold gives them a fine highlight when seen against the floor.
function palm(solid, leaves, phase, rand) {
  const core = point(0, 0.424, 0);
  for (let i = 0; i < 13; i++) {
    const a = phase + golden * i, age = i / 12, d = radial(a), side = radial(a + PI / 2);
    const start = offset(core, d, 0.018 + age * 0.066);
    const base = offset(start, d, 0.045, 0.53 - age * 0.33);
    const tip = d.clone().multiplyScalar(0.19 + 0.26 * sin(age * 1.72)).setY(1.794 - 0.99 * age);
    const crown = d.clone().multiplyScalar(0.09 + 0.28 * age).setY(1.586 - 0.39 * age + 0.072 * rand());
    const rib = t => bend(base, crown, tip, t);
    solid.tube([start, base, rib(0.2), rib(0.4), rib(0.6), rib(0.8), tip],
      [0.022, 0.015, 0.011, 0.009, 0.007, 0.004, 0], 0x84a239, 5);
    const green = [0x398b46, 0x4e9d37, 0x207647, 0x6aab38][i % 4];
    for (const s of [-1, 1]) for (let j = 0; j < 12; j++) {
      const t = (j + 1.32 + 0.16 * s) / 14;
      const origin = rib(t);
      const axis = rib(t + 0.01).sub(origin).normalize();
      const length = (0.146 + 0.083 * sin(PI * t)) * (1 - t * t * 0.62);
      const blade = offset(origin, side, length * s, 0.066 - 0.13 * age - 0.055 * rand());
      blade.addScaledVector(axis, length * (0.22 + 0.54 * t));
      const ridge = origin.clone().lerp(blade, 0.53);
      ridge.y += 0.05 * (1 - t * 0.53);
      const span = 0.009 + (1 - age) * 0.008 + rand() * 0.005;
      leaves.grid(5, 2, (row, u) => {
        if ((row === 0 || row === 4) && u) return null;
        const p = bend(origin, ridge, blade, row / 4);
        if (row && row < 4) {
          p.addScaledVector(axis, span * (2 * u - 1) * (row === 3 ? 0.74 : 1));
          p.y += u === 0.5 ? 0.006 : 0;
        }
        return [p, green, (0.77 + 0.103 * row) * (u === 0.5 ? 1.42 : 0.84), 0.015 + 0.97 * u, 0.04 + row * 0.23];
      });
    }
  }
}

// One short, folded leaf or petal. The outer row converges into the tip.
function spoon(m, base, direction, across, width, normal, cup, hue, light) {
  const petal = cup < 0;
  const profile = petal ? [0, 0.55, 1, 0.82, 0] : [0, 0.93, 1, 0.56, 0];
  m.grid(profile.length, 2, (i, u) => {
    if (!profile[i] && u) return null;
    const h = [0, 0.23, 0.52, 0.86, 1][i], span = profile[i];
    const p = offset(base, direction, h).addScaledVector(across, span * width * (2 * u - 1));
    p.addScaledVector(normal, cup * (sin(h * PI) + (u === 0.5 ? 0.22 : 0)));
    const tone = 0.57 + 0.149 * i + (u === 0.5 ? 0.25 : 0);
    return [p, hue, light * tone, petal ? 0.5 : 0.02 + 0.96 * u, petal ? 0.5 : 0.03 + 0.92 * h];
  });
}

function flower(solid, leaves, center, facing, radius, variant, rand) {
  const right = radial(facing + PI / 2);
  const normal = radial(facing).setY(0.75 + rand() * 1.8).normalize();
  const along = right.clone().cross(normal);
  const petals = [7, 9, 6][variant];
  const colors = [[0xf73027, 0xed2722, 0xff5039], [0xfff7d3, 0xfffdfa, 0xffe79e], [0xffb910, 0xffca29, 0xff9c0b]][variant];
  for (let i = 0; i < petals; i++) {
    const a = tau * i / petals;
    const d = right.clone().multiplyScalar(cos(a)).addScaledVector(along, sin(a));
    const across = normal.clone().cross(d);
    d.multiplyScalar(radius * (0.91 + 0.15 * rand())).addScaledVector(normal, radius * (0.13 + 0.26 * rand()));
    spoon(leaves, center, d, across, radius * 3.33 / petals, normal, -radius * 0.21, colors[i % 3], 1.05);
  }
  const r = radius * 0.252;
  solid.oval(offset(center, normal, r * 0.36), r, r, r, variant === 2 ? 0x943914 : 0xffbd2c, 6, 3);
}

function windowGarden(solid, leaves, seed, rand) {
  // Chamfered cedar staves and tiny brass nail heads on both faces.
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      solid.grid(3, 4, (j, u) => {
        const x = sign * (u === 0 || u === 1 ? 0.43 : 0.435);
        const z = (i - 2) * 0.071 - sign * (u - 0.5) * 0.068;
        return [point(x, 0.057 + j * 0.111, z), i % 2 ? 0xbc7742 : 0x98522f,
          u === 0 || u === 1 ? 0.59 : j === 1 ? 1.18 : 0.92];
      });
    }
    for (let i = 0; i < 11; i++) {
      const x = 0.076 * (i - 5);
      const wood = [0xc77843, 0xc58957, 0xd58c52, 0xb86b3e][(i + seed) % 4];
      solid.grid(4, 4, (j, u) => {
        const y = [0.042, 0.075, 0.261, 0.298][j];
        const front = abs(u - 0.5) === 0.5 ? 0.183 : 0.19;
        const light = (j > 0 && j < 3 ? 1 : 0.67) * (u === 0 || u === 1 ? 0.54 : 1 + 0.13 * sin(11 * u + j * 0.28 + i));
        return [point(x + (u - 0.5) * 0.074 * sign, y, sign * front), wood, light];
      });
      if (i % 2 === 0) solid.oval(point(x, 0.23, sign * 0.19), 0.008, 0.008, 0.004, 0xffc968, 5, 2);
    }

    // Vines drape across the rim and trail down the slats.
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.45) * 0.201 + 0.033 * sin(seed + 2 * i);
      const path = [point(x, 0.286, sign * 0.121)];
      const length = 0.089 + 0.153 * rand();
      for (let j = 0; j <= 5; j++) {
        const p = point(x + 0.032 * sin(i + j * 0.79), 0.354 - length * j / 5, sign * (j ? 0.215 : 0.169));
        path.push(p);
        const s = j % 2 ? 1 : -1;
        const axis = point(s * (0.052 + 0.014 * cos(i + j)), -0.047 + 0.015 * sin(j - i), sign * 0.004);
        spoon(leaves, p, axis, point(0.57, s * 0.82, 0), 0.034, point(0, 0, sign), 0.012,
          j % 3 ? 0x387836 : 0x96af48, 1.2 - j * 0.072);
      }
      solid.tube(path, [0.006, 0.005, 0.004, 0.004, 0.003, 0.003, 0], 0x658b2c, 4);
    }
  }

  // Low, overlapping leaf fans keep the planting surface shaded.
  for (let i = 0; i < 54; i++) {
    const a = i * golden;
    const base = point(0.33 * sin(0.86 * i), 0.31, 0.128 * cos(i * 1.1));
    const blade = radial(a).multiplyScalar(0.086).setY(0.068 + 0.047 * sin(i));
    spoon(leaves, base, blade, radial(a + PI / 2), 0.041, up, 0.046,
      i % 2 ? 0x236235 : 0x579235, 0.89);
  }
  for (let i = 0; i < 22; i++) {
    const side = i % 2 ? 1 : -1;
    const x = (i % 11 - 5) * 0.0665 + 0.004 * sin(seed * i);
    const base = point(x, 0.307, side * 0.068);
    const bloom = point(x + rand() * 0.04 - 0.02, 0.477 + rand() * 0.2, side * (0.048 + rand() * 0.069));
    const mid = base.clone().lerp(bloom, 0.49);
    mid.x += (rand() - 0.5) * 0.047;
    solid.tube([base, mid, bloom], [0.007, 0.005, 0.003], 0x538c31, 4);
    for (let j = 0; j < 5; j++) {
      const a = golden * j + i, d = radial(a);
      const root = base.clone().lerp(mid, 0.12 + j * 0.22);
      spoon(leaves, root, d.multiplyScalar(0.076).setY(0.054 - 0.05 * rand()), radial(a + PI / 2),
        0.044, up, 0.032, [0x1d7140, 0x549736, 0x77a934][(j + i) % 3], 0.75 + j * 0.08);
    }
    const variant = (seed + (i % 5 === 0 ? 1 : 0)) % 3;
    flower(solid, leaves, bloom, (side > 0 ? 0 : PI) + rand() * 2.6 - 1.3, 0.054 + 0.025 * rand(), variant, rand);
  }
}

// Fissures follow the grain. A small blank corner lets fruit and the
// ground share the trunk material in the static street batch.
function barkGrain(ctx, rand) {
  ctx.fillStyle = '#efdfce';
  ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 420; i++) {
    const x = rand() * 256, y = rand() * 610 - 95;
    const length = 16 + 119 * rand(), shift = 3 + 12 * rand();
    for (let side = 0; side < 2; side++) {
      const p = x + side * 1.7;
      ctx.beginPath();
      ctx.moveTo(p, y);
      ctx.quadraticCurveTo(p + shift, y + length * 0.41, p - 2, y + length);
      ctx.lineWidth = 0.9 + 3 * rand();
      ctx.strokeStyle = side ? 'rgba(255,235,180,.19)' : 'rgba(78,58,46,.33)';
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 490, 20, 22);
}

// Four hand-drawn sprigs share one cutout texture. The atlas has no image
// dependencies. Different leaf lengths, branch angles and a lighter half of
// each blade catch the light even in the distant tree silhouettes.
function citrusSprays(ctx, rand) {
  for (let tile = 0; tile < 4; tile++) {
    ctx.save();
    ctx.translate(256 * (tile % 2), 256 * Math.floor(tile / 2));
    const twig = (x, y, dx, dy, size, pairs) => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx, y + dy);
      ctx.lineWidth = size * 0.066;
      ctx.strokeStyle = '#a19755';
      ctx.stroke();
      const heading = Math.atan2(dy, dx);
      for (let j = 0; j <= pairs * 2; j++) {
        const t = 0.11 + 0.89 * j / (pairs * 2);
        const angle = heading + (j === pairs * 2 ? 0 : (j % 2 ? -1 : 1) * (0.48 + 0.91 * rand()));
        const length = size * (0.68 + 0.37 * rand());
        const width = length * (tile === 2 ? 0.19 : 0.42 + 0.13 * rand());
        ctx.save();
        ctx.translate(x + dx * t, y + dy * t);
        ctx.rotate(angle);
        const tone = 0.68 + 0.29 * rand();
        for (const side of [-1, 1]) {
          const v = Math.round(255 * tone * (side > 0 ? 1 : 0.84));
          ctx.fillStyle = 'rgb(' + v + ',' + v + ',' + Math.round(0.88 * v) + ')';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(0.38 * length, side * width, length, 0);
          ctx.quadraticCurveTo(0.48 * length, -width * 0.12, 0, 0);
          ctx.fill();
        }
        ctx.restore();
      }
    };
    const lean = (tile - 1.5) * 19;
    twig(128, 247, lean, -186, 57, 5);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const t = 0.08 + i * 0.23 + rand() * 0.09;
        twig(128 + lean * t, 247 - t * 186, side * (73 - 6 * i) + lean * 0.29,
          -38 - 23 * rand() - i * 5, 56 - 3 * i, 2);
      }
    }
    ctx.restore();
  }
}

// Scatter bent sprays on lobed branches. The cards follow the limb, so
// the gaps between leaves still work when viewed from underneath or above.
function crown(solid, leaves, center, size, variety, rand) {
  const olive = variety === 2;
  const phase = rand() * tau;
  const green = [0x70af38, 0x46a561, 0x95b276][variety];
  const pale = [0xc5de5b, 0xa1cd45, 0xc6da8c][variety];
  const spread = size * (olive ? 1.03 : 0.92);
  const height = size * (olive ? 0.66 : 0.88);
  const lobe = a => 1 + 0.13 * sin(a * 4 + phase) + 0.09 * sin(a * 3 - phase);
  const count = olive ? 31 : 34;
  for (let i = 0; i < count; i++) {
    const a = phase + golden * i + rand() * 0.32, t = 2 * (i + 0.5) / count - 1;
    const r = Math.sqrt(1 - t * t), side = radial(a + PI / 2);
    const core = offset(center, radial(a), spread * r * lobe(a) * 0.54, height * t * 0.57);
    const axis = radial(a).multiplyScalar(0.72 * r + 0.16).setY(0.39 + t * 0.42);
    axis.addScaledVector(side, rand() * 0.54 - 0.27).normalize();
    const across = side.clone().applyAxisAngle(axis, (rand() - 0.5) * 1.65);
    const tilt = axis.clone().cross(across).normalize();
    const length = (0.85 + 0.22 * rand()) * size, width = (0.42 + 0.19 * rand()) * size;
    const tile = olive && i % 2 ? 2 : Math.floor(rand() * 4);
    const hue = rand() < 0.18 + 0.18 * t ? pale : green;
    const variation = 0.84 + 0.19 * rand() + 0.31 * t;
    leaves.grid(3, 2, (row, u) => {
      const p = offset(core, axis, (row * 0.5 - 0.35) * length);
      p.addScaledVector(across, (2 * u - 1) * width);
      p.addScaledVector(tilt, (row === 1 ? 0.08 : 0) - 0.13 * abs(u - 0.5));
      return [p, hue, variation * (0.36 + 0.43 * row), (tile % 2 + u) / 2, (1 - Math.floor(tile / 2) + row * 0.5) / 2];
    });
  }
  for (let j = 0; j < (olive ? 5 : 3); j++) {
    const a = phase + j * golden;
    const radius = (olive ? 0.036 : 0.086) * (0.84 + rand() * 0.35);
    const position = offset(center, radial(a), spread * (0.78 + rand() * 0.12), -height * (0.06 + rand() * 0.58));
    const stem = offset(position, up, radius * 0.83);
    solid.tube([stem, offset(stem, radial(a), -0.17, 0.2)], [0.009, 0.006], 0x637830, 4);
    const color = [0xffaf15, 0xff6816, 0x633c42][variety];
    solid.oval(position, radius, radius * (variety === 1 ? 1 : 1.26), radius, color, 6, 4);
  }
}

// Round the forks over several rings and taper the branch through the
// bend. The control points stay anchored in the trunk and leaf clusters.
function branch(solid, path, radii, bark, sides) {
  const points = [path[0]], widths = [radii[0]];
  for (let i = 1; i < path.length - 1; i++) {
    const left = path[i].clone().lerp(path[i - 1], 0.34);
    const right = path[i].clone().lerp(path[i + 1], 0.34);
    points.push(left, bend(left, path[i], right, 0.5), right);
    widths.push(radii[i] * 0.66 + radii[i - 1] * 0.34, radii[i], radii[i] * 0.66 + radii[i + 1] * 0.34);
  }
  solid.tube([...points, path.at(-1)], [...widths, radii.at(-1)], bark, sides, true);
}

function orchard(solid, leaves, variety, rand) {
  const phase = tau * rand(), lean = radial(phase);
  const trunk = [point(0, 0, 0), point(0, 0.126, 0), lean.clone().multiplyScalar(0.04).setY(0.29),
    lean.clone().multiplyScalar(0.15).setY(0.79), lean.clone().multiplyScalar(0.09).setY(1.23),
    lean.clone().multiplyScalar(-0.12).setY(1.71), lean.clone().multiplyScalar(-0.13).setY(2.22),
    point(0.03, 2.71, -0.033), point(0, 3.26, 0)];
  const bark = [0xa57652, 0x92583a, 0x877561][variety];
  solid.tube(trunk, [0.358, 0.324, 0.24, 0.193, 0.183, 0.154, 0.095, 0.061, 0], bark, 17, true);
  solid.grid(5, 18, (j, u) => {
    if (j === 4 && u) return null;
    const r = [0.64, 0.58, 0.42, 0.31, 0][j] * (1 + 0.09 * sin(6 * tau * u + phase));
    return [radial(tau * u).multiplyScalar(r).setY([0.001, 0.034, 0.079, 0.097, 0.117][j]),
      [0xa4ac72, 0x808446, 0x654535, 0x59392c, 0x30241c][j]];
  }, true);
  for (let i = 0; i < 7; i++) {
    const a = phase + i * tau / 7 + 0.2 * sin(2.9 * i);
    solid.tube([trunk[2], radial(a).multiplyScalar(0.21).setY(0.168),
      radial(a + 0.09).multiplyScalar(0.35).setY(0.081), radial(a).multiplyScalar(0.39 + 0.18 * rand()).setY(0.002)],
      [0.136, 0.14, 0.067, 0], bark, 7, true);
  }
  for (let i = 0; i < 17; i++) {
    const a = phase + golden * i;
    const p = radial(a).multiplyScalar(0.428 + 0.13 * sin(3 * i)).setY(0.027);
    for (let j = 0; j < 4; j++) {
      const d = radial(a + 0.64 * j - 0.91);
      const h = 0.107 + 0.046 * sin(i + j * 3);
      solid.tube([p, offset(p, d, 0.048, h * 0.83), offset(p, d, 0.11, h)],
        [0.014, 0.026, 0], j % 2 ? 0x63843e : 0x91a532, 3);
    }
  }
  const height = (variety === 2 ? 0.02 : 0.22) + 0.43 * rand();
  for (let i = 0; i < 5; i++) {
    const a = phase + i * golden + 0.55 * rand(), dir = radial(a);
    const base = trunk[3 + Math.floor(i / 2)];
    const knee = offset(base, radial(a + 0.41), 0.31 + 0.12 * sin(phase + a * 2), 0.39);
    const fork = dir.clone().multiplyScalar(0.59 + 0.17 * rand()).setY(1.89 + 0.091 * i + 0.25 * height);
    const limb = offset(fork, radial(a - 0.34), 0.16, 0.47);
    branch(solid, [base, knee, fork, limb], [0.15, 0.113, 0.09, 0.055], bark, 10);
    for (let j = 0; j < 3; j++) {
      const sweep = a + [0.22, -0.39, 0.65][j];
      const crownRadius = [1.22, 1.02, 0.4][j] + 0.175 * rand() + (variety === 2 ? 0.17 : 0);
      const rise = 2.39 + [0.39, 0.52, 0.41][variety] * j + 0.5 * rand() + height + sin(phase + a) * 0.19;
      const cap = radial(sweep).multiplyScalar(crownRadius).setY(rise);
      const parent = j === 1 ? fork : limb;
      const crook = parent.clone().lerp(cap, 0.52).addScaledVector(radial(sweep - 1.2), 0.156);
      crook.y -= 0.063;
      branch(solid, [parent, crook, cap], [0.075, 0.053, 0.018], bark, 7);
      if (j === 2 && i % 2) branch(solid, [trunk[6], offset(trunk[6], dir, 0.17, 0.43), cap], [0.073, 0.044, 0], bark, 7);
      const size = (j === 2 ? 0.673 : 0.61) + 0.13 * rand();
      crown(solid, leaves, cap, size, variety, rand);
    }
  }
}

// Instantiate once per scene. A permanent object ID keeps the plant's
// variety and silhouette stable through moves, rotation and save/load.
export function botany({ material, addMesh, painted, craft }) {
  const matte = material(0xffffff, { vertexColors: true });
  const thin = { vertexColors: true, roughness: 0.56, side: THREE.DoubleSide };
  const blade = painted('broad-leaf', 256, venation, thin, 512);
  const canopy = painted('orchard', 512, citrusSprays, { ...thin, alphaTest: 0.36, roughness: 0.92 });
  const grain = painted('citrus-bark', 256, barkGrain, { vertexColors: true, roughness: 0.97 }, 512);
  const wood = material('#894124'), rim = material('#de955f'), soil = material('#513228');

  function grow(group, seed, type) {
    const id = Math.abs(Math.trunc(seed)) >>> 0, variety = id % 3;
    const rand = brush(Math.imul(id + 37, 0x45d9f3b));
    const solid = gardenMesh(), leaves = gardenMesh();
    if (type === 'tree') orchard(solid, leaves, variety, rand);
    else if (type === 'flowerbox') {
      craft.slab(group, 0.814, 0.035, 0.343, 0.019, 0.004, wood, 0, 0.0175, 0, 1);
      craft.slab(group, 0.858, 0.249, 0.355, 0.017, 0.01, wood, 0, 0.165, 0, 1);
      craft.slab(group, 0.877, 0.04, 0.397, 0.017, 0.006, rim, 0, 0.049, 0, 1);
      craft.slab(group, 0.894, 0.041, 0.405, 0.017, 0.005, rim, 0, 0.292, 0, 1);
      craft.slab(group, 0.805, 0.026, 0.333, 0.019, 0.003, soil, 0, 0.305, 0, 1);
      windowGarden(solid, leaves, id, rand);
    } else {
      const phase = tau * rand();
      planter(solid, variety, rand);
      if (variety === 1) palm(solid, leaves, phase, rand);
      else rosette(solid, leaves, phase, variety === 2, rand);
      shoots(leaves, phase, rand);
    }
    // Keep every tip inside the street verge, including the corners of
    // the cutout sprays. Both batches get exactly the same transform.
    const outside = type === 'tree';
    const limit = outside && { radiusSq: 0, height: 0 };
    if (outside) { solid.fit(limit); leaves.fit(limit); }
    addMesh(group, solid.build(limit), outside ? grain : matte);
    addMesh(group, leaves.build(limit), outside ? canopy : blade);
    return group;
  }

  return {
    plant: (group, seed = 0) => grow(group, seed, 'plant'),
    flowerbox: (group, seed = 0) => grow(group, seed, 'flowerbox'),
    tree: (group, seed = 0) => grow(group, seed, 'tree'),
  };
}
