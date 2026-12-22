import * as THREE from 'three';
import { roomLayout } from './engine.js';

const halfTiles = 48;
const tile = (i, j) => Math.floor(i / 2) + ',' + Math.floor(j / 2);

// Extend the enclosed floor to the centre lines of its surrounding walls.
// Half tiles preserve the inside corners of doglegs and courtyard returns.
function footprint(game, { interior, outside }) {
  const height = new Float32Array(halfTiles ** 2);
  const floor = new Set(game.floors.map(({ x, z }) => x + ',' + z));
  for (const { x, z } of interior) {
    for (let j = 2 * z - 1; j <= 2 * z + 2; j++) for (let i = 2 * x - 1; i <= 2 * x + 2; i++) {
      if (!outside.has(tile(i, j))) height[j * halfTiles + i] = -1;
    }
  }

  // The crown ends 2.7465 m above its base. Leave 12 mm embedded in
  // the lowest crown of each connected building, including pre-floored saves.
  const steps = [-1, 1, -halfTiles, halfTiles];
  for (let i = 0; i < height.length; i++) {
    if (height[i] !== -1) continue;
    const queue = [i];
    height[i] = 0;
    let base = 0.1;
    for (const index of queue) {
      if (!floor.has(tile(index % halfTiles, index / halfTiles))) base = 0.036;
      for (const step of steps) if (height[index + step] === -1) {
        height[index + step] = 0;
        queue.push(index + step);
      }
    }
    for (const index of queue) height[index] = base + 2.734;
  }
  return height;
}

// One run ends at a change of support. All coordinates are in half tiles.
function spans(at, build) {
  let start = 0, height = 0;
  for (let i = 1; i < halfTiles; i++) {
    const next = at(i);
    if (next === height) continue;
    if (height) build(start, i, height);
    start = i;
    height = next;
  }
}

function wash(ctx, random) {
  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const radius = i % 6 ? 0.4 + 2 * random() : 7 + 30 * random();
    const x = 256 * random(), y = 256 * random(), angle = Math.PI * random();
    ctx.fillStyle = i % 6 ? '#8266530b' : '#ca996e08';
    const width = radius * (0.1 + 0.45 * random());
    for (const u of [x, x < radius ? x + 256 : x - 256]) {
      if (u < -radius || u > 256 + radius) continue;
      for (const v of [y, y < radius ? y + 256 : y - 256]) {
        if (v < -radius || v > 256 + radius) continue;
        ctx.beginPath();
        ctx.ellipse(u, v, radius, width, angle, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
  }
}

// Shallow plaster vaults. Bias samples towards the spring line for the
// rolled shadow against each rib. All neighbouring strips meet exactly.
function vaults(height, lamps) {
  const points = [], normals = [], colors = [], uv = [], faces = [];
  const mid = [0.17, 0.25, 0.25, 0.33];
  for (let j = 1; j < halfTiles - 1; j++) {
    spans(i => height[j * halfTiles + i], (start, end, top) => {
      const stride = end - start + 1;
      for (const distance of [0, mid[(j - 1) % 4], 0.5]) {
        const z = j / 2 + distance, arc = (z - 0.5) % 2 - 1;
        const y = top - 0.046 * arc ** 2, slope = -0.092 * arc;
        const unit = 1 / Math.hypot(1, slope);
        const left = Math.floor((z - 0.24) * 2) * halfTiles;
        const right = Math.floor((z + 0.24) * 2) * halfTiles;
        for (let i = start; i <= end; i++) {
          const x = i / 2, k = points.length / 3;
          const edge = !height[left + i - 1] || !height[left + i] || !height[right + i - 1] || !height[right + i];
          const shade = (1 - 0.5 * arc ** 8) * (edge ? 0.68 : x % 4 === 2 ? 0.77 : 1);
          let bounce = 0;
          for (const lamp of lamps) {
            const d = (x - lamp.x) ** 2 + (z - lamp.z) ** 2;
            if (d < 2) bounce += 0.55 * (1 - d / 2) ** 5;
          }
          points.push(x, y, z);
          normals.push(0, -unit, slope * unit);
          colors.push(shade + bounce, shade + bounce * 0.65, shade + bounce * 0.26);
          uv.push(x / 2.6, z / 2);
          if (i > start && distance > 0) faces.push(k - stride - 1, k - stride, k, k - stride - 1, k, k - 1);
        }
      }
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geometry.setIndex(faces);
}

// Cut two quirks into the underside of the oak, with a broader step on
// the transverse bearers. Keep the grain running along each piece of stock.
function timber(length, cross, row) {
  // Width, drop, light retained by the moulding at each cut.
  const side = [[0.083, cross ? -0.016 : 0.022, 0.39], [0.083, 0.048, 0.72], [0.076, 0.055, 0.88],
    [0.067, 0.055, 0.59], [0.067, 0.079, 0.8], [0.057, 0.089, 1], [0.045, 0.089, 0.97],
    [0.041, 0.085, 0.49], [0.035, 0.085, 0.49], [0.031, 0.089, 0.92]];
  const profile = [...side.map(([x, y, light]) => [-x, y, light]), ...side.reverse()];
  const points = [], uv = [], faces = [], colors = [];
  for (let i = 1; i < profile.length; i++) {
    const k = points.length / 3;
    for (const [z, drop, light] of [profile[i - 1], profile[i]]) {
      const shade = cross ? light * 0.82 : light;
      const band = 0.1 + row % 5 / 5;
      const grain = z * 0.66 + Math.sign(z) * (0.089 - drop) * 0.3;
      for (const x of [0, length]) {
        points.push(x, cross ? -0.014 - drop : -drop, cross ? z * 1.25 : z);
        colors.push(shade, shade, shade);
        uv.push(x / 2.6 + row * 0.31, band + grain);
      }
    }
    faces.push(k, k + 1, k + 3, k, k + 3, k + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

export function ceiling({ addMesh, box, cyl, material, painted, palette, craft, clearChildren }, batches) {
  const alloy = { roughness: 0.32, metalness: 0.52 };
  const jade = material('#226059', alloy), gold = material('#efb563', alloy);
  const opal = material('#fff5de', { vertexColors: true, roughness: 0.34, emissive: '#ffcf87', emissiveIntensity: 0.58 });
  const oak = material('#fff7ef', { vertexColors: true, roughness: 0.53 });
  oak.map = palette.oak.map;
  let plaster, layer, visible = false;

  function ribs(root, height, cross) {
    const along = cross ? halfTiles : 1, across = cross ? 1 : halfTiles;
    for (let row = cross ? 4 : 5; row < halfTiles - 1; row += cross ? 8 : 4) {
      const at = i => row * across + i * along;
      spans(i => height[at(i) - across] && height[at(i)], (start, end, top) => {
        // Short returns bear directly on the crown. Reserve the banded
        // shoes for longer runs, including on highly split floor plans.
        const length = (end - start) / 2;
        if (length < 1.5) return;
        const rib = new THREE.Group();
        rib.position.set((cross ? row : start) / 2, top, (cross ? start : row) / 2);
        if (cross) rib.rotation.y = -Math.PI / 2;
        root.add(rib);
        addMesh(rib, timber(length, cross, row), oak);
        if (length < 4.5) return;
        const depth = cross ? 0.218 : 0.176, down = cross ? 0.014 : 0;
        for (const end of [0.231, length - 0.231]) {
          box(rib, 0.102, 0.074, depth, jade, end, -0.058 - down, 0);
          for (const side of [-1, 1]) box(rib, 0.012, 0.078, depth + 0.004, gold, end + side * 0.042, -0.059 - down, 0);
        }
      });
    }
  }

  // Pressed brass and jade hold a shallow milk-glass bowl. Omit fixtures
  // beside partitions and the outside edges of narrow rooms.
  function flushLights(root, height, interior) {
    const rooms = new Set(interior.map(({ x, z }) => x + ',' + z));
    const lamps = [];
    for (let x = 4; x < 24; x += 4) for (let j = 1; j < 24; j += 4) {
      if (![j - 1, j, j + 1].every(z => rooms.has(x + ',' + z) && rooms.has((x - 1) + ',' + z))) continue;
      const z = j + 0.5, y = height[2 * j * halfTiles + 2 * x];
      lamps.push({ x, z });
      const ring = (profile, finish) => craft.turned(root, profile, finish, x, y, z, 24).geometry;
      const rim = ring([[0.182, -0.022], [0.206, -0.018], [0.212, -0.01], [0.208, 0.005]], gold);
      const { position } = rim.attributes;
      // The six pressed lobes taper into a circular inner seat.
      for (let i = 0; i < position.count; i++) if (i % 4 !== 0) {
        const relief = 1 + 0.045 * Math.cos(Math.floor(i / 4) * Math.PI / 2);
        position.setX(i, position.getX(i) * relief);
        position.setZ(i, position.getZ(i) * relief);
      }
      ring([[0.166, -0.029], [0.17, -0.024], [0.182, -0.022]], jade);
      ring([[0.15, -0.042], [0.166, -0.035], [0.166, -0.029]], gold);
      const bowl = ring([[0.016, -0.085], [0.088, -0.078], [0.136, -0.063], [0.15, -0.042]], opal);
      const tint = [];
      for (let i = 0; i < bowl.attributes.position.count; i++) {
        const glow = [2.3, 1.94, 1.28, 0.58][i % 4];
        tint.push(glow, glow, glow);
      }
      bowl.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
      cyl(root, 0.014, 0.014, gold, x, y - 0.087, z, 12, 0.023);
    }
    return lamps;
  }

  function rebuild(game) {
    const root = new THREE.Group(), rooms = roomLayout(game);
    try {
      if (rooms.interior.length) {
        const height = footprint(game, rooms);
        const lamps = flushLights(root, height, rooms.interior);
        plaster ??= painted('vault', 256, wash, { vertexColors: true, roughness: 0.91, emissive: '#fff4dc', emissiveIntensity: 0.085 });
        addMesh(root, vaults(height, lamps), plaster);
        ribs(root, height, false);
        ribs(root, height, true);
        root.traverse(part => { part.castShadow = part.receiveShadow = false; });
      }
      layer = batches.replace('ceiling', [root]);
      layer.visible = visible;
    } finally {
      clearChildren(root);
    }
  }

  function setVisible(enabled) {
    visible = enabled;
    if (layer) layer.visible = enabled;
  }
  return { rebuild, setVisible };
}
