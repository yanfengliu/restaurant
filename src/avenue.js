import * as THREE from 'three';
import { brush } from './finishes.js';
import { shopAtlas, shopCount } from './shopfronts.js';

const houses = ['#c97048', '#f7daac', '#afaf76', '#e1af5e', '#86a49d', '#deb092', '#eaac83', '#f3e4ba'];
const awnings = ['#247769', '#ca4f2b', '#36678c', '#df7a71', '#446747', '#d39a3c'];
const stone = '#eed9b0', pale = '#ffefc9', iron = '#21363a', deep = '#173532';
const solid = [1560, 832, 128, 128], plaster = [6, 774, 244, 244], masonry = [262, 774, 496, 244];
const flowers = [775, 775, 500, 242], white = '#ffffff';
const sides = [-1, 1];

// Geometry is laid out looking along a street, +z towards the observer.
// Each run is baked directly to indexed triangles. The texture contains
// all the small-scale interiors, but the shadows and changes in silhouette
// depend on real reveals, lintels, railings and projecting fabric.
function frontage(random) {
  const v = [], rgb = [], uv = [], faces = [];
  const tints = new Map();
  function plane(a, b, c, d, tint, tile = solid, bottom = 1, top = bottom) {
    const first = v.length / 3, [x, y, w, h] = tile;
    let color = tints.get(tint);
    if (!color) { color = new THREE.Color(tint); tints.set(tint, color); }
    v.push(...a, ...b, ...c, ...d);
    for (const f of [bottom, bottom, top, top]) rgb.push(color.r * f, color.g * f, color.b * f);
    const x0 = x / 2048, x1 = (x + w) / 2048, y0 = 1 - (y + h) / 1024, y1 = 1 - y / 1024;
    uv.push(x0, y0, x1, y0, x1, y1, x0, y1);
    faces.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  function wall(x, y, z, width, height, ...surface) {
    const l = x - width / 2, r = x + width / 2;
    plane([l, y, z], [r, y, z], [r, y + height, z], [l, y + height, z], ...surface);
  }
  // Wall-backed projecting ledges, open only where embedded in the facade.
  function trim(x, y, z, width, h, depth, tint, light = 1, tile = solid) {
    const l = x - width / 2, r = x + width / 2, t = y + h, f = z + depth;
    wall(x, y, f, width, h, tint, tile, light);
    plane([l,t,f], [r,t,f], [r,t,z], [l,t,z], tint, solid, light);
    plane([l,y,z], [r,y,z], [r,y,f], [l,y,f], tint, solid, light * 0.52);
    for (const [a,b,c] of [[l,z,f],[r,f,z]]) {
      plane([a,y,b], [a,y,c], [a,t,c], [a,t,b], tint, solid, light * 0.7, light);
    }
  }
  function crown(x, y, width, tint) {
    trim(x, y, 0, width, 0.43, 0.22, tint, 1, flowers);
    trim(x, y + 0.41, 0, width + 0.04, 0.17, 0.39, pale);
    const n = Math.round(width / 2.68);
    for (let i = 0; i <= n; i++) {
      const px = x + (i / n - 0.5) * (width - 0.4), h = i % n ? 0.28 : 0.66;
      const foot = y + 0.53;
      trim(px, foot, -0.15, 0.45, h, 0.48, stone);
      trim(px, foot + h, -0.19, 0.56, 0.09, 0.56, pale);
      for (let j = 0; j < 5; j++) {
        const a = j / 5 * Math.PI, b = (j + 1) / 5 * Math.PI;
        const cap = (a, z) => [px + 0.223 * Math.cos(a), foot + h + 0.09 + 0.255 * Math.sin(a), z];
        plane(cap(a,-0.12), cap(b,-0.12), cap(b,0.29), cap(a,0.29), stone);
      }
      const arc = a => [px + 0.223 * Math.cos(a), foot + h + 0.09 + 0.255 * Math.sin(a), 0.29];
      // Fill the semicircle with two non-degenerate trapezoids.
      plane(arc(0), arc(Math.PI / 5), arc(4 * Math.PI / 5), arc(Math.PI), stone);
      plane(arc(Math.PI / 5), arc(2 * Math.PI / 5), arc(3 * Math.PI / 5), arc(4 * Math.PI / 5), stone);
    }
  }
  function balcony(x, y, w, planted) {
    trim(x, y - 0.17, 0, w, 0.18, 0.9, stone);
    trim(x, y - 0.23, 0, w - 0.19, 0.09, 0.74, '#cbac84');
    const right = w / 2 - 0.078, length = right * 2;
    const count = Math.floor(length / 0.154);
    for (const s of sides) {
      const side = x + s * (right - 0.085);
      plane([side - 0.07, y - 0.56, 0.15], [side + 0.07, y - 0.56, 0.15],
        [side + 0.081, y - 0.21, 0.654], [side - 0.081, y - 0.21, 0.654], stone, solid, 0.52);
      trim(x + s * right, y, 0.781, 0.052, 1.01, 0.056, iron);
      trim(x + s * right, y + 1.01, 0.08, 0.054, 0.046, 0.764, iron);
      for (let j = 0; j < 5; j++) {
        const z = 0.127 + j * 0.152;
        plane([x+s*right, y, z+s*0.015], [x+s*right, y, z-s*0.015],
          [x+s*right, y+1, z-s*0.015], [x+s*right, y+1, z+s*0.015], iron);
      }
    }
    for (let i = 1; i < count; i++) wall(x - right + length * i / count, y, 0.813, 0.023, 1.03, iron);
    for (const dy of [0.09, 0.84]) wall(x, y + dy, 0.816, length, 0.037, iron);
    trim(x, y + 1.01, 0.78, w - 0.08, 0.056, 0.07, iron);
    if (!planted) return;
    const px = x + (random() - 0.5) * (w - 1.18);
    trim(px, y + 0.74, 0.757, 0.88, 0.245, 0.31, '#bd5733');
    trim(px, y + 0.947, 0.73, 0.934, 0.066, 0.37, '#ef875a');
    for (let j = 0; j < 12; j++) {
      const p = px + (random() - 0.5) * 0.85, h = 0.11 + 0.19 * random();
      const z = 0.92 + 0.018 * j, py = y + 1.08;
      plane([p - h * 0.37,py - h * 0.35,z], [p,py - h * 0.67,z + 0.05],
        [p + h * 0.46,py + h * 0.3,z], [p,py + h * 0.72,z - 0.05],
        j % 4 === 0 ? '#df3542' : j % 3 === 0 ? '#6b902e' : '#285e35');
    }
  }

  function awning(x, base, width, tint, striped) {
    const n = Math.ceil(width / 0.27), w = width / n;
    const y = base + 0.43, z = 1.514;
    for (let j = 0; j < n; j++) {
      const a = x - width / 2 + j * w, b = a + w;
      const color = striped && j % 2 ? pale : tint;
      plane([a,y,z], [b,y,z], [b,y+0.6,0.116], [a,y+0.6,0.116], color);
      plane([b,y,z], [a,y,z], [a,y+0.6,0.116], [b,y+0.6,0.116], color, solid, 0.77, 0.48);
      wall((a + b) / 2, y - 0.16, z, w, 0.16, color, solid, 1.08);
      plane([a+0.049,y-0.21,z], [b-0.049,y-0.21,z], [b,y-0.16,z], [a,y-0.16,z], color);
    }
    for (const s of sides) {
      const p = x + s * (width / 2 - 0.079);
      trim(p, y - 0.048, 0.147, 0.042, 0.041, 1.29, iron);
      plane([p-0.019,y+0.02,1.453], [p+0.019,y+0.02,1.453],
        [p+0.019,y+0.248,0.115], [p-0.019,y+0.248,0.115], iron);
    }
  }

  function build(x, width, bays, floors, n, modest) {
    const base = modest ? 3.85 : 4.48 + 0.19 * (n % 3);
    const height = 3.14 + (n % 5) * 0.093, top = base + height * floors;
    const color = houses[(n * 3 + 1) % houses.length], trimColor = n % 4 ? pale : stone;
    const bay = width / bays;
    const left = x - width / 2, right = x + width / 2;
    const solidWall = (z, y, h) => {
      for (const [end, a, b] of [[left, z, 0], [right, 0, z]]) {
        plane([end,y,a], [end,y,b], [end,y+h,b], [end,y+h,a], color, plaster, 0.69, 0.95);
      }
    };
    solidWall(-5.14, -0.14, top + 0.52);
    plane([left,top + 0.52,0], [right,top + 0.52,0], [right,top + 0.52,-5.14],
      [left,top + 0.52,-5.14], '#bc9874', plaster, 0.6, 0.82);
    wall(x, -0.14, 0, width, base + 0.15, stone, masonry, 0.6, 0.93);
    trim(x, 0, 0, width, 0.21, 0.11, '#958870');
    const cloth = awnings[n % awnings.length];
    const door = n % (bays + 1) === 0 ? 0 : bays - 1;
    for (let i = 0; i < bays; i++) {
      const px = left + (i + 0.5) * bay, entrance = i === door;
      const start = entrance ? 0.049 : 0.34 + 0.143 * (n % 2);
      const opening = bay - 0.45, window = entrance ? 7 : (i + n * 5) % 7;
      trim(px, start - 0.06, 0, opening + 0.127, 3.3 - start, 0.126, deep, 0.61);
      wall(px, start, 0.129, opening, 3.09 - start, white, [window * 256 + 3, 3, 250, 250], 1.29, 0.67);
      if (entrance) trim(px, 0.035, 0, opening + 0.11, 0.075, 0.29, pale);
      else trim(px, start - 0.149, 0, opening + 0.16, 0.176, 0.247, '#b19471');
      if (i) trim(px - bay / 2, 0, 0, 0.272, base - 0.2, 0.21, trimColor, 0.77, masonry);
    }
    for (const s of sides) trim(x + s * (width / 2 - 0.09), 0, 0, 0.18, base, 0.265, stone, 0.96, masonry);
    trim(x, 3.14, 0, width - 0.22, base - 3.215, 0.19, deep);
    const sign = n % shopCount, h = Math.min(0.945, base - 3.305);
    wall(x, base - h - 0.134, 0.207, Math.min(width - 0.42, h * 7.68), h,
      white, [sign % 4 * 512 + 3, 515 + 80 * Math.floor(sign / 4), 506, 74], 1.31);
    if (modest || n % 5 === 4) trim(x, 3.116, 0, width, 0.112, 0.413, stone);
    else awning(x, 2.61 + (n % 4) * 0.04, width - 0.53, cloth, n % 3 !== 0);
    trim(x, base - 0.136, 0, width + 0.03, 0.162, 0.35, stone);

    const row = (j, linked, planted) => {
      const y = base + j * height;
      wall(x, y, -0.002, width, height + 0.002, color, plaster, 0.94, j === floors - 1 ? 0.72 : 1);
      for (let i = 0; i < bays; i++) {
        const px = left + (i + 0.5) * bay;
        const opening = (j === floors - 1 ? 0.429 : 0.513) * bay;
        const h = (j === floors - 1 ? 0.61 : 0.72) * height;
        const blind = Math.floor(8 * random());
        const ledge = modest || (!linked && (i + j + n) % 4 === 0);
        const sill = y + (ledge ? 0.702 : 0.11);
        // Outer architrave and a dark return around each opening.
        wall(px, sill - 0.091, 0.01, opening + 0.248, h + 0.189, trimColor, solid, 0.94, 0.76);
        wall(px, sill, 0.022, opening, h, white, [blind * 256 + 4, 260, 248, 248]);
        if (!modest) {
          trim(px, sill + h, 0, opening + 0.326, 0.114, 0.138, trimColor);
          for (const s of sides) wall(px + s * (opening + 0.074) / 2, sill, 0.061,
            0.073, h, s === 1 ? '#77644b' : stone);
        }
        if (ledge) trim(px, sill - 0.112, 0, opening + 0.247, 0.116, 0.2, trimColor);
        else if (!linked) balcony(px, y + 0.069, opening + 0.35, planted && i === n % bays);
      }
      if (linked) balcony(x, y + 0.069, width - 0.46, planted);
    };
    for (let j = 0; j < floors; j++) row(j, !modest && (!j || (j + n) % 3 === 0), j < 2 && (n + j) % 3 !== 1);
    for (const s of sides) {
      wall(x + s * (width / 2 - 0.137), base, 0.063, 0.206, top - base, trimColor, solid, 0.71);
    }
    if (!modest && n % 3) crown(x, top, width, color);
    else {
      trim(x, top - 0.13, 0, width, 0.21, 0.29, pale);
      trim(x, top, -0.17, width, 0.58, 0.273, color);
      trim(x, top + 0.49, -0.254, width, 0.137, 0.431, stone);
    }
  }

  // A passage between two blocks. Its piers straddle the road and the
  // vault leaves nearly five metres of headroom in both traffic lanes.
  function arch() {
    const mid = 6, foot = 3.18, rise = 2.95, radius = 5.12, ledge = 7.07;
    for (let i = 0; i < 18; i++) {
      const angle = Math.PI / 18;
      function arc(t, inset, z) {
        return [mid - Math.cos(t * angle) * (radius + inset),
          foot + Math.sin(t * angle) * (rise + inset), z];
      }
      const a = arc(i, 0, 0), b = arc(i + 1, 0, 0);
      plane(a, b, [b[0], ledge, 0], [a[0], ledge, 0], '#cf9b74', masonry);
      plane(arc(i,0,0.085), arc(i+1,0,0.085), arc(i+1,0.324,0.085), arc(i,0.324,0.085), i % 2 ? pale : stone);
      plane(a, arc(i,0,-2.25), arc(i+1,0,-2.25), b, '#8b614a', plaster, 0.88, 0.38);
    }
    for (const side of sides) {
      const x = mid + side * (radius + 0.45);
      trim(x, -0.04, -2.26, 0.91, foot + 0.05, 2.261, stone, 1, masonry);
      trim(x, foot - 0.23, -2.29, 1.12, 0.237, 2.419, stone);
      trim(x, -0.097, -2.29, 1.14, 0.548, 2.43, '#ab8b6c');
    }
    trim(mid, ledge - 0.19, -2.326, 12.2, 0.258, 2.606, pale);
    for (let j = 0; j <= 48; j++) wall(j * 0.25, ledge, 0.12, 0.063, 0.91, iron);
    trim(mid, ledge + 0.88, 0, 12, 0.095, 0.23, iron);
    for (const x of [0.18, 3.3, 8.7, 11.82]) {
      trim(x, ledge, -0.2, 0.27, 1.08, 0.52, stone);
      trim(x, ledge + 1.04, -0.25, 0.4, 0.14, 0.62, pale);
    }
  }

  function geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(faces);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
  return { build, arch, geometry };
}

export function avenue(scene, { addMesh, painted }) {
  const finish = painted('shopfronts', 2048, shopAtlas, { vertexColors: true, roughness: 0.86 }, 1024);
  const random = brush(194512);
  const sections = [];
  function row(x, z, quarter, size, bays, seed, modest = false) {
    const lot = frontage(random);
    const span = size / bays.reduce((a, b) => a + b, 0);
    let offset = 0;
    for (const [i, count] of bays.entries()) {
      const width = count * span;
      const floors = (modest ? 2 : 3) + Math.floor(random() * 3);
      lot.build(offset + width / 2, width, count, floors, seed + i, modest);
      offset += width;
    }
    install(lot, x, z, quarter);
  }
  function install(lot, x, z, quarter) {
    const building = addMesh(scene, lot.geometry(), finish, x, 0, z);
    const yaw = quarter * Math.PI / 2;
    building.name = 'boulevard-' + sections.length;
    building.rotation.y = yaw;
    building.castShadow = false;
    building.receiveShadow = false;
    building.updateMatrix();
    building.matrixAutoUpdate = false;
    sections.push({ building, x, z, dx: Math.sin(yaw), dz: Math.cos(yaw) });
  }
  // Four sides around the pedestrian apron. Gaps along the traffic lane
  // continue beyond the restaurant so the distant street never ends in grass.
  row(-9.4, -12.03, 0, 43.2, [4, 3, 5, 4], 0);
  row(-49.4, -12.03, 0, 40, [5, 4, 3, 3], 4, true);
  row(33.8, -12.03, 0, 38.9, [4, 3, 3, 4], 8, true);
  row(-4.62, 27.72, 1, 27.72, [4, 3, 4], 7);
  row(28.62, 0, -1, 27.72, [3, 4, 3], 11);
  row(28.62, 27.74, 2, 33.24, [4, 5, 3], 3);
  row(-4.62, 0.09, 2, 42, [4, 4, 3, 4], 16, true);
  row(70.62, 0.09, 2, 42, [4, 4, 4, 3], 21, true);

  // T-junctions are beyond both vehicle despawn points. Draw one
  // distinctive pedestrian bridge over the western end of the road.
  row(-58.02, 10.5, 1, 34, [4, 4, 5], 9, true);
  row(82.02, -21, -1, 32, [4, 5, 3], 2, true);
  const bridge = frontage(random);
  bridge.arch();
  install(bridge, -33.4, 0, 1);

  function update(camera) {
    const v = camera.position, e = camera.matrixWorld.elements;
    for (const { building, x, z, dx, dz } of sections) {
      // This also cuts away distant walls from the building tools. An
      // orthographic lens sees a parallel bundle of rays, not an eye point.
      building.visible = camera.isOrthographicCamera
        ? (12 - x) * dx + (12 - z) * dz > 1 && e[8] * dx + e[10] * dz > 0.045
        : (v.x - x) * dx + (v.z - z) * dz > 0.01;
    }
  }
  return { update };
}
