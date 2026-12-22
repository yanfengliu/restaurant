import { Color, ShapeUtils, Vector2 } from 'three';
import { bunWidth, sizeBurger } from './burgerSize.js';

// Burger space, in millimetres. +Z points at the diner. Each jaw impression
// is [centre x, deepest z, curvature]. A side bite also takes its outside
// corner. Preserve the earlier scallops until another bite reaches them.
const routes = {
  4: [[8, 29, 0.015], [-50, -56, 0.017], [54, -70, 0.020]],
  5: [[8, 39, 0.019], [-66, -17, 0.014], [50, -54, 0.017], [-37, -75, 0.023]],
  6: [[5, 43, 0.024], [-74, -8, 0.013], [76, -17, 0.013], [-40, -65, 0.022], [46, -77, 0.020]],
  7: [[5, 48, 0.026], [-76, 0, 0.014], [74, -11, 0.013], [7, -24, 0.013], [-50, -60, 0.019], [44, -71, 0.020]],
};

function boundary(route, bites, x) {
  let z = 160;
  for (let i = 0; i < bites; i++) {
    const [cx, back, curve] = route[i];
    const corner = Math.abs(cx) > 24 && (x - cx) * cx > 0;
    z = Math.min(z, back + (corner ? -0.058 : curve) * (x - cx) ** 2);
  }
  return z;
}

// Heel, lettuce, patty, cheese, tomato, onion and crown. A small stagger
// separates the yielding crumb from the filling squeezed towards the lip.
const layers = [
  [21.1, -2.4, 0xffd98e], [24.7, 1.8, 0x80bf2e], [8.3, -0.2, 0x955a46],
  [24.6, 5.5, 0xffcc39], [26.2, 1.1, 0xff5937], [26.8, -0.3, 0xffc7bc],
  [13.7, -2.8, 0xffe7b1],
].map(([spacing, offset, tint]) => ({ spacing, offset, tint: new Color(tint) }));

const mix = (a, b, t) => a + (b - a) * t;
const area = (a, b, c) => (b.u - a.u) * (c.v - a.v) - (c.u - a.u) * (b.v - a.v);
function interpolate(a, b, t) {
  return {
    x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: mix(a.z, b.z, t),
    u: mix(a.u, b.u, t), v: mix(a.v, b.v, t), cut: true,
    rgb: a.rgb.map((value, i) => mix(value, b.rgb[i], t)),
  };
}

// One irregular vertical edge shared by both adjoining strips of exposed
// bread or meat. The crust and cut use separate normals at identical points.
function fold(a, b, minced) {
  if (a.fold) return a.fold;
  const n = Math.floor((b.y - a.y) / (minced ? 6.7 : 19));
  const points = [a];
  for (let j = 1; j <= n; j++) {
    const p = interpolate(a, b, (j + 0.24 * Math.sin(a.u * 1.7 + j * 0.7)) / (n + 1));
    const bevel = (minced ? 1.66 : 0.98) * Math.sin(a.u * 0.81 + j * 2);
    p.x += bevel;
    p.u += bevel;
    p.soft = true;
    points.push(p);
  }
  points.push(b);
  a.fold = points;
  return points;
}

// Each clipped triangle or strip can have several disconnected outlines.
// At a strip boundary the free ends pair in ascending height order.
function outlines(edges, inside, textured, minced) {
  const graph = new Map(), result = [];
  function link(a, b) {
    if (!graph.has(a)) graph.set(a, []);
    graph.get(a).push(b);
  }
  function join(a, b) { link(a, b); link(b, a); }
  for (const [a, b] of edges) join(a, b);
  if (inside) {
    const ends = [...graph.keys()].filter(p => graph.get(p).length === 1);
    ends.sort((a, b) => Math.abs(a.u - b.u) < 1e-5 ? a.y - b.y : a.u - b.u);
    for (let i = 0; i < ends.length; i += 2) {
      const a = ends[i], b = ends[i + 1];
      if (!b || Math.abs(a.u - b.u) > 0.001) throw new Error('Open sandwich rim');
      if (textured && b.y - a.y > 23) {
        const points = fold(a, b, minced);
        for (let j = 1; j < points.length; j++) join(points[j - 1], points[j]);
      } else join(a, b);
    }
  }
  while (graph.size) {
    let p = graph.keys().next().value;
    const loop = [];
    while (graph.has(p)) {
      loop.push(p);
      const next = graph.get(p);
      if (next.length !== 2) throw new Error('Invalid sandwich contour');
      graph.delete(p);
      p = graph.has(next[0]) ? next[0] : next[1];
    }
    result.push(loop);
  }
  return result;
}

// Collapse tiny strips only when the endpoints share exactly two neighbours.
// This avoids doubled triangles along the lip of a folded ingredient.
function simplify(faces, strips, radius) {
  const unique = p => p.snap ? unique(p.snap) : p;
  function adjacent(a, b, c) {
    if (a.cut) (a.neighbours ??= new Set()).add(b).add(c);
  }
  for (const [a, b, c] of faces) {
    adjacent(a, b, c);
    adjacent(b, c, a);
    adjacent(c, a, b);
  }
  for (const strip of strips) for (const [p, q] of strip) {
    const a = unique(p), b = unique(q);
    if (a === b || Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) >= radius) continue;
    let shared = 0;
    for (const v of b.neighbours) if (a.neighbours.has(v)) shared++;
    if (shared !== 2) continue;
    for (const v of b.neighbours) {
      v.neighbours?.delete(b);
      if (v === a) continue;
      v.neighbours?.add(a);
      a.neighbours.add(v);
    }
    b.snap = a;
  }
  return unique;
}

// Recess a few small air pockets in the cut instead of laying spots on top.
function pocket(out, a, b, c) {
  const p = out.positions;
  const [x, y, z] = [0, 1, 2].map(i => (p[a * 3 + i] + p[b * 3 + i] + p[c * 3 + i]) * 1000 / 3);
  const [u, v, w] = [a, b, c].map(i => {
    const dx = p[i * 3] * 1000 - x, dy = p[i * 3 + 1] * 1000 - y, dz = p[i * 3 + 2] * 1000 - z;
    const t = Math.min(0.4, 4.5 / Math.hypot(dx, dy, dz));
    return out.point(x + t * dx, y + t * dy, z + t * dz, 0xf4d796);
  });
  const d = out.point(x, y, z - 1.2, 0x935221);
  out.indices.push(a, b, u, b, v, u, b, c, v, c, w, v, c, a, w, a, u, w, u, v, d, v, w, d, w, u, d);
}

// Leave irregular grains in the cut face between the two darker edges.
// The displaced centre stays part of the original surface, even at the lip.
function granule(out, a, b, c, grain) {
  const p = out.positions;
  const mean = k => (p[3 * a + k] + p[3 * b + k] + p[3 * c + k]) * 1000 / 3;
  const tint = grain > 0.986 ? 0xd49e77 : grain > 0 ? 0xa9694f : 0x5f382a;
  const d = out.point(mean(0), mean(1), mean(2) + grain * 0.94, tint);
  out.indices.push(a, b, d, b, c, d, c, a, d);
}

function finishLayer(out, faces, strips, layer) {
  const crown = layer === 6, heel = layer === 0, meat = layer === 2;
  const grainSize = meat ? 1.42 : 1.65;
  const unique = simplify(faces, strips, crown ? 4.8 : 5.9);
  const pores = new Set(), tint = layers[layer].tint;
  function vertex(p, inside) {
    const slot = inside ? 'inner' : 'outer';
    if (p[slot] !== undefined) return p[slot];
    p[slot] = out.positions.length / 3;
    const touch = p.cut ? 1 : Math.max(0, 1 + p.d / 14);
    const edge = crown ? (p.y - 101) / 63 : heel ? (43 - p.y) / 31 : 0;
    const pinch = (crown ? -8.5 : 2.2) * edge * (1 + 0.26 * Math.sin(p.u * 0.37));
    const curl = edge * edge * (7 + 1.25 * Math.sin(p.u * 0.43)) + (p.soft ? 1 : 0);
    const rough = (p.soft ? grainSize : 1) * Math.sin(1.64 * p.u + 0.72 * p.y);
    // A bitten heel settles on the plate even when its original centre has gone.
    const height = heel && p.y <= 13 ? 12 + 0.16 * (p.y - 12) + 0.24 * touch : p.y + touch * pinch;
    out.positions.push(p.x / 1000, height / 1000, (p.z + touch * (rough - curl)) / 1000);
    if (inside && meat) {
      const sear = Math.max(0, Math.min(0.8, (Math.abs(p.y - 62.5) - 9) / 8));
      const shade = 1 + 0.50 * Math.sin(p.u * 1.68 + p.y * 0.57);
      out.colors.push(mix(tint.r * shade, p.rgb[0], sear), mix(tint.g * shade, p.rgb[1], sear),
        mix(tint.b * shade, p.rgb[2], sear));
    } else if (inside) {
      const bread = crown || heel;
      const shade = (p.soft ? 1.02 : bread ? 0.9 : 0.96) + (bread ? 0.26 : 0.29) * Math.sin(p.u * 1.68 + p.y * 0.57);
      const toast = p.soft ? 0 : Math.max(0, edge) * 0.37;
      out.colors.push(tint.r * shade, tint.g * (1 - toast) * shade, tint.b * (1 - 1.8 * toast) * shade);
    } else out.colors.push(...p.rgb);
    return p[slot];
  }
  for (const [i, j, k, inside] of faces) {
    const a = unique(i), b = unique(j), c = unique(k);
    if (a === b || a === c || b === c) continue;
    const x = vertex(a, inside), y = vertex(b, inside), z = vertex(c, inside);
    const cell = Math.floor(((a.u + b.u + c.u) / 3 + 96) / 32);
    const size = inside ? Math.abs((a.u - c.u) * (b.y - c.y) - (b.u - c.u) * (a.y - c.y)) : 0;
    const grain = meat && size > 36 ? Math.sin(a.u * 0.61 + b.y * 1.43 + c.u * 1.77) : 0;
    if (Math.abs(grain) > 0.84) {
      granule(out, x, y, z, grain);
    } else if (crown && !pores.has(cell) && size > 132) {
      pores.add(cell);
      pocket(out, x, y, z);
    } else out.indices.push(x, y, z);
  }
}

// Ear clipping can connect the top of a fold to its bottom. Shorten
// those diagonals inside convex cells to keep the broken meat granular.
function shorten(points, faces) {
  const n = points.length;
  for (let pass = 0; pass < 4; pass++) {
    const edges = new Map(), changed = new Set();
    for (const face of faces) for (let i = 0; i < 3; i++) {
      const a = face[i], b = face[(i + 1) % 3], c = face[(i + 2) % 3];
      const other = edges.get(b * n + a);
      if (!other) {
        edges.set(a * n + b, face);
        continue;
      }
      if (changed.has(other)) continue;
      const d = other[(other.indexOf(b) + 2) % 3];
      const A = points[a], B = points[b], C = points[c], D = points[d];
      if (C.distanceToSquared(D) > A.distanceToSquared(B) * 0.97) continue;
      if (ShapeUtils.area([A, D, C]) <= 0 || ShapeUtils.area([B, C, D]) <= 0) continue;
      face[0] = a; face[1] = d; face[2] = c;
      other[0] = b; other[1] = c; other[2] = d;
      changed.add(other);
      changed.add(face);
      break;
    }
    if (!changed.size) return;
  }
}

// Clip the real surface against a piecewise linear jaw profile. Slightly
// shear the cutting coordinates so an upright edge still has a projection.
function* slice(out, src, layer, route, bites) {
  const { spacing, offset } = layers[layer];
  const first = -129.7, count = Math.ceil(-2 * first / spacing);
  const knot = i => first + i * spacing;
  const strip = u => Math.floor((u - first) / spacing);
  const lip = Array.from({ length: count + 1 }, (_, i) => boundary(route, bites, knot(i)) + offset
    + 1.7 * Math.sin(1.86 * i + layer) + 0.93 * Math.sin(3.21 * i + layer));
  const front = u => {
    const k = strip(u);
    return mix(lip[k], lip[k + 1], (u - knot(k)) / spacing);
  };
  const strips = Array.from({ length: count }, () => []);
  const points = [], faces = [], crossings = new Map();
  const { positions, colors, indices } = src;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i] * 1000, y = positions[i + 1] * 1000, z = positions[i + 2] * 1000;
    const u = x + 0.017 * (y - 75) + 0.0021 * z, v = z + 0.037 * (y - 75);
    points.push({ x, y, z, u, v, d: v - front(u), id: i / 3, rgb: colors.slice(i, i + 3) });
  }

  // A long edge may cross more than one scallop. Reuse the same roots on
  // either side of the edge so the source triangles meet at exact points.
  function edge(start, end, outline, cuts) {
    const a = start.u < end.u ? start : end, b = a === start ? end : start;
    const id = a.id * points.length + b.id;
    if (!crossings.has(id)) {
      const roots = [], last = strip(b.u);
      let t0 = 0, d0 = a.d;
      for (let i = strip(a.u) + 1; i <= last + 1; i++) {
        const t = i > last ? 1 : (knot(i) - a.u) / (b.u - a.u);
        const d = t === 1 ? b.d : mix(a.v, b.v, t) - lip[i];
        if ((d > 0) !== (d0 > 0)) roots.push(interpolate(a, b, mix(t0, t, d0 / (d0 - d))));
        t0 = t;
        d0 = d;
      }
      crossings.set(id, roots);
    }
    let previous = a, keep = a.d < 0;
    for (const root of crossings.get(id)) {
      cuts.push(root);
      if (keep) outline.push([previous, root]);
      keep = !keep;
      previous = root;
    }
    if (keep) outline.push([previous, b]);
  }

  function close(edges, inside, reverse = false) {
    if (!edges.length) return;
    for (const loop of outlines(edges, inside, layer === 0 || layer === 2 || layer === 6, layer === 2)) {
      const contour = loop.map(p => new Vector2(p.u, inside ? p.y : p.v));
      const cells = ShapeUtils.triangulateShape(contour, []);
      if (inside && layer === 2) shorten(contour, cells);
      for (const [a, b, c] of cells) {
        faces.push([loop[a], loop[reverse ? c : b], loop[reverse ? b : c], inside]);
      }
    }
  }

  // The pressed crust has many small triangles. Stream the intact
  // portions directly, leaving the topology work to the cut edge only.
  function intact(p) {
    if (p.outer !== undefined) return p.outer;
    p.outer = out.positions.length / 3;
    out.positions.push(p.x / 1000, p.y / 1000, p.z / 1000);
    out.colors.push(p.rgb[0], p.rgb[1], p.rgb[2]);
    return p.outer;
  }
  function keep(a, b, c) {
    if (layer === 2 && Math.max(a.d, b.d, c.d) <= -14) out.indices.push(intact(a), intact(b), intact(c));
    else faces.push([a, b, c, false]);
  }
  const back = Math.min(...lip), tip = Math.max(...lip);
  const halfway = layer === 2 ? 3 * Math.floor(indices.length / 6) : -1;
  for (let i = 0; i < indices.length; i += 3) {
    if (i === halfway) yield;
    const a = points[indices[i]], b = points[indices[i + 1]], c = points[indices[i + 2]];
    if (Math.min(a.v, b.v, c.v) > tip) continue;
    if (Math.max(a.v, b.v, c.v) < back) {
      keep(a, b, c);
      continue;
    }
    if (layer === 2 && (Math.max(a.d, b.d, c.d) < 0 || Math.min(a.d, b.d, c.d) > 0)) {
      // Most of the pressed crust is clear of the cut. Test only bends
      // inside this triangle's projected span before looking for roots.
      const start = strip(Math.min(a.u, b.u, c.u)) + 1, end = strip(Math.max(a.u, b.u, c.u));
      const edge = a.d < 0 ? Math.max(a.v, b.v, c.v) : Math.min(a.v, b.v, c.v);
      let clear = true;
      for (let s = start; s <= end && clear; s++) clear = a.d < 0 ? edge < lip[s] : edge > lip[s];
      if (clear) {
        if (a.d < 0) keep(a, b, c);
        continue;
      }
    }
    const outline = [], cuts = [];
    edge(a, b, outline, cuts);
    edge(b, c, outline, cuts);
    edge(c, a, outline, cuts);
    if (!cuts.length) {
      if (a.d < 0) keep(a, b, c);
      continue;
    }
    cuts.sort((p, q) => p.u - q.u);
    const det = area(a, b, c);
    for (let j = 0; j < cuts.length; j += 2) {
      const p = cuts[j], q = cuts[j + 1];
      let previous = p;
      for (let k = strip(p.u); k <= strip(q.u); k++) {
        let next = q;
        if (k !== strip(q.u)) {
          // Carry the source colour and height through each bend in the cut.
          const r = { u: knot(k + 1), v: lip[k + 1] };
          const s = area(a, r, c) / det, t = area(a, b, r) / det;
          next = interpolate(interpolate(a, b, s / (1 - t)), c, t);
          next.u = r.u;
          next.v = r.v;
        }
        outline.push([previous, next]);
        strips[k].push([previous, next]);
        previous = next;
      }
    }
    close(outline, false, det < 0);
  }
  if (layer === 2) yield;
  for (const edges of strips) close(edges, true);
  finishLayer(out, faces, strips, layer);
  return front;
}

// The same line/triangle probe locates the crown under a sesame seed,
// the leading lip at a given height and the patty between the palms.
// Coordinates from here on are in metres unless marked otherwise.
function span({ positions: p, indices }, u, v, axis, start = 0, end = indices.length) {
  const i = (axis + 1) % 3, j = (axis + 2) % 3;
  let lo = Infinity, hi = -Infinity;
  for (let k = start; k < end; k += 3) {
    const a = 3 * indices[k], b = 3 * indices[k + 1], c = 3 * indices[k + 2];
    const x = p[a + i], y = p[a + j];
    if (u < Math.min(x, p[b + i], p[c + i]) || u > Math.max(x, p[b + i], p[c + i])) continue;
    if (v < Math.min(y, p[b + j], p[c + j]) || v > Math.max(y, p[b + j], p[c + j])) continue;
    const bx = p[b + i] - x, by = p[b + j] - y, cx = p[c + i] - x, cy = p[c + j] - y;
    const d = bx * cy - by * cx;
    if (Math.abs(d) < 1e-12) continue;
    const s = ((u - x) * cy - (v - y) * cx) / d, t = ((v - y) * bx - (u - x) * by) / d;
    if (s < -1e-8 || t < -1e-8 || s + t > 1 + 1e-8) continue;
    const hit = (1 - s - t) * p[a + axis] + s * p[b + axis] + t * p[c + axis];
    lo = Math.min(lo, hit);
    hi = Math.max(hi, hit);
  }
  return [lo, hi];
}

function describe(model, route, bites) {
  const { positions: p, indices } = model;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    min[i % 3] = Math.min(min[i % 3], p[i]);
    max[i % 3] = Math.max(max[i % 3], p[i]);
  }
  const center = { x: (min[0] + max[0]) / 2, y: (min[1] + max[1]) / 2, z: (min[2] + max[2]) / 2 };
  const aim = bites ? (route[bites]?.[0] ?? 0) * 0.00066 * bunWidth : 0, height = center.y + 0.013;
  let best = -Infinity, mouth;
  function consider(x, y, z) {
    const score = z - 0.43 * Math.abs(x - aim) - 0.45 * Math.abs(y - height);
    if (score > best) {
      best = score;
      mouth = { x, y, z };
    }
  }
  // Prefer the leading lip on the side of the next bite. Include both
  // endpoints and edge crossings at the diner's usual contact height.
  for (let i = 0; i < p.length; i += 3) {
    if (p[i + 1] >= center.y - 0.006 && p[i + 1] <= center.y + 0.016) consider(p[i], p[i + 1], p[i + 2]);
  }
  // Reuse the same horizontal slice for the six finger probes.
  const gripY = center.y - 0.011, band = { positions: p, indices: [] };
  for (let i = 0; i < indices.length; i += 3) {
    const y0 = p[indices[i] * 3 + 1], y1 = p[indices[i + 1] * 3 + 1], y2 = p[indices[i + 2] * 3 + 1];
    const low = Math.min(y0, y1, y2), high = Math.max(y0, y1, y2);
    if (gripY >= low && gripY <= high) band.indices.push(indices[i], indices[i + 1], indices[i + 2]);
    if (low > height || high <= height) continue;
    for (let j = i; j <= i + 2; j++) {
      const a = indices[j] * 3, b = indices[j === i + 2 ? i : j + 1] * 3;
      if ((p[a + 1] <= height) === (p[b + 1] <= height)) continue;
      const t = (height - p[a + 1]) / (p[b + 1] - p[a + 1]);
      consider(mix(p[a], p[b], t), height, mix(p[a + 2], p[b + 2], t));
    }
  }
  consider(aim, height, span(model, aim, height, 2)[1]);
  const x = mix(mouth.x, center.x, 0.002), y = mix(mouth.y, center.y, 0.002);
  const z = span(model, x, y, 2)[1];
  if (Math.abs(z - mouth.z) < 0.003) mouth = { x, y, z };

  // Follow the broadest nearby part of the patty as the sides disappear.
  let grip, halfWidth;
  best = -Infinity;
  for (let step = 0; step <= 5; step++) {
    const y = gripY, z = center.z - 0.006 * step;
    const [left, right] = span(band, y, z, 0);
    if (!Number.isFinite(left)) continue;
    const x = (right + left) / 2, width = (right - left) / 2;
    const score = width - 0.56 * (center.z - z) - 0.35 * Math.abs(x - center.x);
    if (score > best) {
      best = score;
      grip = { x, y, z };
      halfWidth = width;
    }
  }
  return Object.freeze({
    center: Object.freeze(center), mouth: Object.freeze(mouth), grip: Object.freeze(grip), halfWidth,
  });
}

// Capture the kitchen recipe once. The outer rings of all seven original
// ingredients stay in registration. Omit a buried inner lettuce ring to
// leave room for the exposed surfaces within the plate's triangle budget.
function sources(Sculpture, burger) {
  const parts = [], seeds = [];
  burger({
    turn(profile, n, map) {
      const part = new Sculpture();
      if (parts.length === 1) {
        part.turn(profile.filter((_, i) => i !== 1), n, (x, y, z, a, i) => map(x, y, z, a, i ? i + 1 : i));
      } else part.turn(profile, n, map);
      parts.push(part);
    },
    patty() {
      const meat = new Sculpture();
      meat.patty();
      parts.push(meat);
    },
    oval(...seed) { seeds.push(seed); },
  }, 3);
  return { parts, seeds };
}

function* carve(out, { parts, seeds }, route, bites) {
  let crust, start;
  for (let i = 0; i < parts.length; i++) {
    start = out.indices.length;
    crust = yield* slice(out, parts[i], i, route, bites);
    // Split the dense meat into three steps and group the thinner
    // cheese, tomato and onion sheets into one.
    if (i !== 3 && i !== 4) yield;
  }
  const end = out.indices.length;
  for (const [x, y, z, ...seed] of seeds) {
    if ([-6, -3, 0, 3, 6].some(dx => z + 11 > crust(x + dx))) continue;
    const top = span(out, z / 1000, x / 1000, 1, start, end)[1] * 1000;
    if (top > 120) out.oval(x, Math.min(y, top + 1.2), z, ...seed);
  }
  let seat = Infinity;
  for (let i = 1; i < out.positions.length; i += 3) seat = Math.min(seat, out.positions[i]);
  for (let i = 1; i < out.positions.length; i += 3) out.positions[i] += 0.012 - seat;
}

// Up to 19 distinct recipes. Bake each once on demand and share only the
// CPU data. Each prop still gets an independently disposable geometry.
export function burgerPortions(Sculpture, burger) {
  const cache = new Map(), empty = { remaining: 0, crumbs: 6, model: null, pose: null };
  let ingredients;
  function* bake(done, total) {
    const model = new Sculpture();
    if (done) {
      if (!ingredients) {
        ingredients = sources(Sculpture, burger);
        yield;
      }
      yield* carve(model, ingredients, routes[total], done);
    } else burger(model, 3);
    sizeBurger(model);
    model.positions = new Float32Array(model.positions);
    model.colors = new Float32Array(model.colors);
    yield;
    let pose;
    return {
      model, crumbs: done, remaining: 1 - done / total,
      get pose() { return pose ??= describe(model, routes[total], done); },
    };
  }

  return function portion(bites, totalBites = 6, remaining = 1, incremental = false) {
    const total = Math.max(4, Math.min(7, Math.round(totalBites) || 6));
    if (!Number.isFinite(bites)) {
      bites = remaining >= 1 ? 0 : remaining > 0
        ? Math.max(1, Math.min(total - 1, Math.round((1 - remaining) * total))) : total;
    }
    const done = Math.max(0, Math.round(bites));
    if (done >= total) return empty;
    const key = done ? total * 8 + done : 0;
    if (!cache.has(key)) cache.set(key, bake(done, total));
    const entry = cache.get(key);
    if (entry.model) return entry;
    do {
      const step = entry.next();
      if (step.done) {
        cache.set(key, step.value);
        return step.value;
      }
    } while (!incremental);
    return null;
  };
}
