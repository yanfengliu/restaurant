import * as THREE from 'three';
import { dial, limewash, mural, portico } from './mural.js';

const rightAngle = Math.PI / 2;
const pairs = [-1, 1];
const key = (x, z) => x + ',' + z;

function frame(parent, x = 0, y = 0, z = 0, yaw = 0, name = '') {
  const item = new THREE.Group();
  item.name = name;
  item.position.set(x, y, z);
  item.rotation.y = yaw;
  parent.add(item);
  return item;
}

// A run owns a single painting. Only straight, uninterrupted bays count.
// A new opening splits it and changes the signatures of both neighbours.
export function elevations(structure, hasFloor, hangings) {
  const output = new Map();
  for (const wall of structure.values()) {
    const x = wall.x, z = wall.z, transverse = wall.rotation % 180 !== 0;
    const ux = transverse ? 0 : 1, uz = transverse ? 1 : 0;
    const reverse = [90, 180].includes(wall.rotation);
    if (wall.type === 'door') {
      const ahead = hasFloor(x + uz, z + ux), behind = hasFloor(x - uz, z - ux);
      const facing = [180, 270].includes(wall.rotation) ? -1 : 1;
      output.set(wall.id, { entry: !ahead || !behind, facing: facing * (ahead ? 1 : -1) });
      continue;
    }
    if (wall.type !== 'wall') continue;
    const get = n => structure.get(key(x + n * ux, z + n * uz));
    const canPaint = n => get(n)?.type === 'wall' && (get(n).rotation % 180 !== 0) === transverse &&
      get(n - 1) && get(n + 1) && !hangings.has(get(n).id);
    if (canPaint(0)) {
      let left = 0, right = 0;
      while (canPaint(-left - 1)) left++;
      while (canPaint(right + 1)) right++;
      if (left + right >= 2) {
        const length = left + right + 1, panels = Math.ceil(length / 5);
        const index = reverse ? right : left;
        const segment = Math.floor(index * panels / length);
        const start = Math.ceil(segment * length / panels);
        output.set(wall.id, { panel: index - start, span: Math.ceil((segment + 1) * length / panels) - start });
        continue;
      }
    }
    if (!hangings.has(wall.id) && (get(-1)?.type === 'window' || get(1)?.type === 'window')) {
      output.set(wall.id, { fixture: true });
    }
  }
  return output;
}

// Door travel follows the same positions as the feet. It is fully open
// before a shoulder comes within 55 cm of the sill, including on reload.
export function doorOpening(x, z, facing, actors) {
  let nearest = 1.48;
  const nx = Math.round(Math.sin(facing)), nz = Math.round(Math.cos(facing));
  for (const group of actors) {
    const dx = group.position.x - x, dz = group.position.z - z;
    const a = Math.abs(dx * nx + dz * nz), b = Math.abs(dx * nz - dz * nx);
    if (a > nearest || b > 0.81) continue;
    const data = group.userData.data;
    let near = false;
    for (let i = 0; i < 3 && i < data.path.length; i++) {
      if (data.path[i].x + 0.5 === x && data.path[i].z + 0.5 === z) near = true;
    }
    const stride = group.userData.stride;
    const crossing = stride.moving && Math.abs(nx * stride.dx + nz * stride.dz) > 0.65;
    if (near || a < 0.64 || crossing) {
      nearest = Math.min(nearest, Math.hypot(a, Math.max(0, b - 0.29) * 2.82));
    }
  }
  return 1 - THREE.MathUtils.smoothstep(nearest, 0.56, 1.48);
}

export function architecture({ material, painted, palette: p, box, cyl, addMesh, craft }) {
  const { oval, post, hoop, turned } = craft;
  const teal = material('#104744', { roughness: 0.42 });
  const shadow = material('#092f34', { roughness: 0.42 });
  const bead = material('#266257', { roughness: 0.42 });
  const butter = material('#f4d5a1');
  const stone = material('#e2b386');
  const linen = material('#fff0c9');
  const leaf = material('#728440');
  const orange = material('#d55731', { roughness: 0.42 });
  const alabaster = material('#fff1c9', { emissive: '#ffb045', emissiveIntensity: 1.52, roughness: 0.32 });
  const fresco = painted('marina', 1024, mural, { roughness: 0.88 }, 512);
  const stucco = painted('plaster', 384, limewash, { roughness: 0.91 }, 512);
  const sconces = material('#ffffff', { emissive: '#ffb453', roughness: 0.91 });
  sconces.map = stucco.map;
  // Irradiance from the wall lamp falls with distance and angle to the
  // plaster surface. Both faces have a lamp 0.206 m from the wall.
  const pool = painted('wall-light', 128, ctx => {
    const image = ctx.createImageData(128, 208);
    const d = 0.206;
    for (let j = 0; j < 208; j++) for (let i = 0; i < 128; i++) {
      const x = (i + 0.5) / 128 - 0.5;
      const y = 2.531 - (j + 0.5) / 208 * 1.618 - 2.08;
      const incidence = d / Math.sqrt(x * x + y * y + d * d);
      const shape = 1 - THREE.MathUtils.smoothstep(Math.abs(x), 0.373, 0.5);
      const brightness = Math.round(255 * shape * incidence ** 3);
      const start = 4 * (i + 128 * j);
      image.data.fill(brightness, start, start + 3);
      image.data[start + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
  }, {}, 208).map;
  if (pool) {
    pool.colorSpace = THREE.NoColorSpace;
    sconces.emissiveMap = pool;
    sconces.emissive.setRGB(0.94, 0.447, 0.095);
  }
  const fascia = painted('lettering', 1024, portico, { roughness: 0.44 }, 256);
  const clock = painted('clock', 256, dial);
  const louvre = material('#8db4af', { transparent: true, opacity: 0.42, depthWrite: false, roughness: 0.25 });
  const low = 'section-cap', high = 'section-wall';

  function blocking(mesh) {
    mesh.userData.blocksSun = true;
    return mesh;
  }
  function flat(parent, w, h, mat, x, y, z) {
    const item = addMesh(parent, new THREE.PlaneGeometry(w, h), mat, x, y, z);
    item.castShadow = false;
    return item;
  }
  function panel(parent, length, top = 0.916) {
    const n = Math.round(length / 0.10);
    box(parent, length, top - 0.118, 0.195, teal, 0, (top + 0.118) / 2, 0);
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * length;
      box(parent, 0.023, top - 0.16, 0.212, bead, x, (top + 0.12) / 2, 0);
    }
    box(parent, length, 0.063, 0.224, shadow, 0, top - 0.048, 0);
    box(parent, length, 0.016, 0.231, p.brass, 0, top - 0.029, 0);
    box(parent, length, 0.05, 0.252, teal, 0, top + 0.004, 0);
    blocking(box(parent, length, 0.145, 0.219, shadow, 0, 0.073, 0));
    box(parent, length, 0.032, 0.235, bead, 0, 0.132, 0);
  }

  function crown(parent, length) {
    blocking(box(parent, length, 0.068, 0.236, stone, 0, 2.545, 0));
    box(parent, length, 0.076, 0.246, teal, 0, 2.614, 0);
    box(parent, length, 0.014, 0.258, p.brass, 0, 2.648, 0);
    box(parent, length, 0.033, 0.28, shadow, 0, 2.67, 0);
    box(parent, length, 0.067, 0.305, teal, 0, 2.713, 0);
  }

  function plinth(parent, length) {
    box(parent, length, 0.129, 0.208, shadow, 0, 0.065, 0);
    box(parent, length, 0.12, 0.226, teal, 0, 0.188, 0);
    box(parent, length, 0.019, 0.239, p.brass, 0, 0.235, 0);
    box(parent, length, 0.06, 0.261, bead, 0, 0.274, 0);
  }

  function sconce(parent) {
    parent.name = 'wall-light';
    const brass = p.brass;
    const plate = cyl(parent, 0.107, 0.025, teal, 0, 1.87, 0.104, 20);
    plate.rotation.x = rightAngle;
    hoop(parent, 0.092, 0.009, brass, 0, 1.87, 0.117).rotation.x = 0;
    post(parent, [0, 1.87, 0.11], [0, 1.87, 0.315], 0.017, brass);
    turned(parent, [[0, 0], [0.03, 0], [0.035, 0.078], [0.074, 0.094], [0.078, 0.12], [0, 0.12]],
      brass, 0, 1.831, 0.296);
    oval(parent, [0.139, 0.159, 0.139], alabaster, 0, 2.08, 0.296, 18, 12);
    hoop(parent, 0.138, 0.004, brass, 0, 2.07, 0.296);
  }

  function solid(parent, length, details) {
    panel(parent, length);
    crown(parent, length);
    blocking(box(parent, length, 0.845, 0.177, teal, 0, 0.53, 0));
    blocking(box(parent, length, 1.618, 0.18, details?.fixture && length === 1 ? sconces : stucco, 0, 1.722, 0));
    for (const sign of pairs) {
      const face = frame(parent, 0, 0, 0, sign > 0 ? 0 : Math.PI);
      if (details?.span) {
        const { span, panel } = details;
        const painting = flat(face, length, 1.575, fresco, 0, 1.728, 0.092);
        const uv = painting.geometry.attributes.uv;
        const index = sign > 0 ? panel : span - 1 - panel;
        for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + index) / span);
      } else if (details?.fixture && length === 1) {
        sconce(face);
      }
    }
  }

  function column(parent, bottom, top) {
    box(parent, 0.242, top - bottom, 0.242, stone, 0, (top + bottom) / 2, 0);
    box(parent, 0.253, 0.063, 0.253, butter, 0, bottom + 0.03, 0);
    box(parent, 0.259, 0.053, 0.259, butter, 0, top - 0.043, 0);
  }
  function pier(high, low) {
    column(high, 0.934, 2.542);
    blocking(box(high, 0.238, 0.946, 0.238, teal, 0, 0.473, 0));
    for (const [y, depth, w] of [[0.09, 0.18, 0.262], [0.903, 0.096, 0.27],
      [2.53, 0.09, 0.266], [2.614, 0.123, 0.314], [2.714, 0.071, 0.351]]) {
      box(high, w, depth, w, y > 2.51 && y < 2.56 ? butter : teal, 0, y, 0);
    }
    box(high, 0.32, 0.017, 0.32, p.brass, 0, 2.647, 0);
    box(low, 0.288, 0.306, 0.288, teal, 0, 0.153, 0);
    box(low, 0.183, 0.008, 0.183, bead, 0, 0.308, 0);
  }

  function arch(parent, tint, x, h, z) {
    // A round brass head over a structural wooden arch.
    const mesh = addMesh(parent, new THREE.TorusGeometry(0.393, 0.038, 8, 28, Math.PI), tint, x, h, z);
    blocking(mesh);
    for (const sign of pairs) {
      addMesh(parent, new THREE.TorusGeometry(0.367, 0.011, 6, 28, Math.PI), p.brass, x, h, sign * 0.031);
    }
  }



  function light(parent) {
    panel(parent, 1, 0.708);
    crown(parent, 1);
    const h = 2.048;
    blocking(box(parent, 1, 0.70, 0.177, teal, 0, 0.364, 0));
    box(parent, 1, 0.072, 0.302, butter, 0, 0.751, 0);
    // Return stucco into a real masonry opening, including the reveal.
    const span = new THREE.Shape();
    span.moveTo(-0.5, h);
    span.lineTo(-0.395, h);
    span.absarc(0, h, 0.395, Math.PI, 0, true);
    span.lineTo(0.5, h);
    span.lineTo(0.5, 2.52);
    span.lineTo(-0.5, 2.52);
    span.closePath();
    const lintel = new THREE.ExtrudeGeometry(span, { depth: 0.168, bevelEnabled: false, curveSegments: 14 });
    blocking(addMesh(parent, lintel, butter, 0, 0, -0.084));
    arch(parent, teal, 0, h, 0);
    for (const sign of pairs) {
      blocking(box(parent, 0.083, h - 0.76, 0.169, butter, sign * 0.4585, (h + 0.76) / 2, 0));
      blocking(box(parent, 0.059, h - 0.742, 0.118, teal, sign * 0.387, (h + 0.742) / 2, 0));
      box(parent, 0.012, h - 0.79, 0.093, stone, sign * 0.352, (h + 0.79) / 2, 0);
      box(parent, 0.89, 0.029, 0.024, stone, 0, h + 0.002, sign * 0.082);
    }
    blocking(box(parent, 0.83, 0.073, 0.137, teal, 0, h - 0.017, 0));
    blocking(box(parent, 0.033, 1.24, 0.069, bead, 0, 1.398, 0));
    box(parent, 0.738, 0.028, 0.058, bead, 0, 1.266, 0);
    const glass = box(parent, 0.757, 1.26, 0.009, p.glass, 0, 1.401, 0);
    glass.castShadow = false;
    const fan = new THREE.CircleGeometry(0.374, 26, 0, Math.PI);
    addMesh(parent, fan, p.glass, 0, h, 0.005).castShadow = false;
    const outer = addMesh(parent, fan.clone(), p.glass, 0, h, -0.005);
    outer.rotation.y = Math.PI;
    outer.castShadow = false;
    for (let i = 1; i <= 6; i++) {
      const a = Math.PI * i / 7;
      blocking(post(parent, [0, h, 0], [0.376 * Math.cos(a), h + 0.376 * Math.sin(a), 0], 0.011, teal, 0.014, 6));
    }
    const jewel = cyl(parent, 0.082, 0.091, p.brass, 0, h + 0.015, 0, 18);
    jewel.rotation.x = rightAngle;
    for (const sign of pairs) {
      cyl(parent, 0.061, 0.01, orange, 0, h + 0.015, 0.049 * sign, 16).rotation.x = rightAngle;
    }
    for (let i = 0; i < 4; i++) {
      const slat = blocking(box(parent, 0.695, 0.013, 0.074, linen, 0, 1.952 - i * 0.053, 0.057));
      slat.rotation.x = 0.54;
    }
    for (const x of [-0.261, 0.261]) box(parent, 0.006, 0.226, 0.008, stone, x, 1.895, 0.092);
  }

  function door(parent, cap, style) {
    const entry = style?.entry ?? true;
    // The rail is on the street side. Each glass leaf moves independently
    // on that rail. Internal doors use fluted, opaque panels below eye level.
    const opening = frame(parent, 0, 0, 0, style?.facing === -1 ? Math.PI : 0);
    box(opening, 0.944, 0.023, 0.47, p.brass, 0, 0.013, -0.071);
    box(cap, 0.944, 0.023, 0.47, p.brass, 0, 0.013, -0.071);
    for (const sign of pairs) {
      blocking(box(opening, 0.077, 2.216, 0.189, teal, sign * 0.4615, 1.108, 0));
      box(opening, 0.015, 2.2, 0.202, p.brass, sign * 0.429, 1.1, 0);
      box(cap, 0.096, 0.297, 0.271, teal, sign * 0.452, 0.15, 0);
      box(cap, 0.101, 0.018, 0.272, p.brass, sign * 0.451, 0.298, 0);
      const wing = frame(opening, sign * 0.2195, 0, -0.187, 0, 'entry-leaf');
      wing.userData = { side: sign, variant: entry ? 'glass' : 'screen' };
      const wood = entry ? orange : teal;
      for (const edge of pairs) box(wing, 0.037, 2.163, 0.059, wood, edge * 0.199, 1.115, 0);
      for (const [y, h] of [[0.089, 0.106], [0.757, 0.054], [2.147, 0.098]]) {
        box(wing, 0.422, h, 0.047, wood, 0, y, 0);
      }
      box(wing, 0.381, 0.612, 0.029, wood, 0, 0.438, 0);
      box(wing, 0.351, 0.533, 0.036, p.oak, 0, 0.432, 0);
      const pane = box(wing, 0.375, 1.326, 0.012, entry ? p.glass : louvre, 0, 1.441, 0);
      pane.castShadow = false;
      box(wing, 0.386, 0.028, 0.044, p.brass, 0, 1.823, 0);
      box(wing, 0.021, 0.289, 0.039, wood, 0, 1.966, 0);
      if (!entry) for (let j = -4; j <= 4; j++) {
        box(wing, 0.031, 1.042, 0.032, leaf, j * 0.04, 1.301, 0);
      }
      for (const side of pairs) {
        box(wing, 0.381, 0.074, 0.006, p.brass, 0, 0.142, side * 0.026);
        post(wing, [0, 0.911, 0.059 * side], [0, 1.164, 0.059 * side], 0.013, p.brass);
        for (const y of [0.934, 1.139]) post(wing, [0, y, 0], [0, y, 0.06 * side], 0.012, p.brass);
      }
    }
    blocking(box(parent, 1, 0.339, 0.222, teal, 0, 2.357, 0));
    box(opening, 1.746, 0.067, 0.104, shadow, 0, 2.237, -0.188);
    crown(parent, 1);
    if (entry) for (const side of pairs) {
      const face = frame(opening, 0, 2.386, side > 0 ? 0.158 : -0.275, side < 0 ? Math.PI : 0);
      box(face, 1.383, 0.339, 0.143, p.brass, 0, 0, -0.013);
      flat(face, 1.355, 0.317, fascia, 0, 0, 0.059);
    } else {
      for (const side of pairs) {
        for (let j = -2; j <= 2; j++) {
          const plaque = box(opening, 0.096, 0.096, 0.032, j % 2 ? p.brass : butter, j * 0.186, 2.373, side * 0.113);
          plaque.rotation.z = Math.PI / 4;
        }
      }
    }
  }

  function wall(group, type, connections = [], details) {
    const tall = frame(group, 0, 0, 0, 0, high);
    const cap = frame(group, 0, 0, 0, 0, low);
    cap.visible = false;
    const along = connections.filter(c => c.x), across = connections.filter(c => c.z);
    if (type === 'door') door(tall, cap, details);
    else if (type === 'window') {
      light(tall);
      plinth(cap, 1);
    } else if (!along.length || !across.length || along.length === 2) {
      const yaw = across.length && !along.length ? rightAngle : 0;
      solid(frame(tall, 0, 0, 0, yaw), 1, details);
      plinth(frame(cap, 0, 0, 0, yaw), 1);
    } else pier(tall, cap);

    // An opening keeps its own axis. At intersections, stop each return on
    // the outer face instead of leaving exposed seams or coplanar panels.
    const joint = type === 'wall' && along.length === 1 && across.length;
    const returns = joint ? connections : type !== 'wall' || along.length === 2 ? across : [];
    for (const { x, z } of returns) {
      const length = joint ? 0.38 : 0.401, offset = (1 - length) / 2;
      const yaw = z ? rightAngle : 0;
      const upper = frame(tall, offset * x, 0, offset * z, yaw);
      if (type === 'door') {
        blocking(box(upper, length, 0.31, 0.18, butter, 0, 2.37, 0));
        crown(upper, length);
      } else {
        solid(upper, length);
        plinth(frame(cap, offset * x, 0, offset * z, yaw), length);
      }
    }
    // Use one cut-independent blocker pass for the thick wall and window
    // joinery. Real sun should stream through the same aperture after a cut.
    for (const side of [tall, cap]) side.traverse(node => {
      if (node.isMesh) node.castShadow = false;
    });
  }



  function painting(parent) {
    const h = 1.69;
    box(parent, 0.776, 0.683, 0.055, p.oak, 0, h, -0.433);
    box(parent, 0.732, 0.643, 0.021, p.brass, 0, h, -0.396);
    box(parent, 0.721, 0.63, 0.017, linen, 0, h, -0.384);
    flat(parent, 0.613, 0.506, fresco, 0, h, -0.372);
    for (const x of [-0.273, 0.273]) post(parent, [x, h + 0.225, -0.431], [x, h + 0.421, -0.448], 0.006, p.brass);
  }

  function timepiece(parent) {
    const housing = frame(parent, 0, 1.822, -0.407);
    for (const [radius, depth, z, mat] of [
      [0.297, 0.091, 0, teal], [0.278, 0.014, 0.046, p.brass], [0.26, 0.009, 0.057, linen],
    ]) cyl(housing, radius, depth, mat, 0, 0, z, 36).rotation.x = rightAngle;
    addMesh(housing, new THREE.CircleGeometry(0.254, 48), clock, 0, 0, 0.063);
    for (const [name, w, h, z] of [['hour', 0.021, 0.133, 0.072], ['minute', 0.014, 0.191, 0.089]]) {
      const pivot = frame(housing, 0, 0, z, 0, name);
      box(pivot, w, h + 0.033, 0.01, shadow, 0, h / 2 - 0.016, 0);
      pivot.rotation.z = name === 'hour' ? 1.06 : -0.96;
    }
    cyl(housing, 0.021, 0.044, p.brass, 0, 0, 0.083, 16).rotation.x = rightAngle;
  }
  return { wall, painting, timepiece };
}

export function cutWall(group, low) {
  if (group.userData.cut === low) return false;
  group.getObjectByName('section-wall').visible = !low;
  group.getObjectByName('section-cap').visible = low;
  group.userData.cut = low;
  return true;
}

// Discard temporary mesh wrappers after the static batch is built. They
// refer to geometry owned by the source, including when that bay is hidden.
export function sunlightShell(roots, material) {
  const shapes = [];
  for (const root of roots) {
    root.updateWorldMatrix(true, true);
    root.traverse(node => {
      if (!node.userData.blocksSun) return;
      const shell = new THREE.Mesh(node.geometry, material);
      shell.matrixAutoUpdate = false;
      shell.matrix.copy(node.matrixWorld);
      shell.matrixWorldNeedsUpdate = true;
      shell.castShadow = true;
      shapes.push(shell);
    });
  }
  return shapes;
}

export function fixtures(batches) {
  const doors = [], faces = [];
  let syncDoors, syncClocks;
  function rebuild(walls) {
    doors.length = faces.length = 0;
    const variants = { glass: [], screen: [], hour: [], minute: [] };
    for (const source of walls) {
      if (!source.visible || source.userData.cut) continue;
      const data = source.userData.data;
      if (data.type === 'door') {
        const leaves = source.getObjectsByProperty('name', 'entry-leaf');
        for (const leaf of leaves) variants[leaf.userData.variant].push(leaf);
        doors.push({ source, leaves });
      }
      if (data.type === 'clock') {
        const hour = source.getObjectByName('hour'), minute = source.getObjectByName('minute');
        variants.hour.push(hour);
        variants.minute.push(minute);
        faces.push({ hour, minute });
      }
    }
    syncDoors = batches.repeat('portals', [variants.glass, variants.screen]);
    syncClocks = batches.repeat('dial', [variants.hour, variants.minute]);
  }

  function draw(actors, time) {
    let changed = false;
    for (const entry of doors) {
      const { source, leaves } = entry;
      const { x, z } = source.position;
      const open = doorOpening(x, z, source.rotation.y, actors);
      if (open === entry.open) continue;
      entry.open = open;
      for (const leaf of leaves) leaf.position.x = leaf.userData.side * (0.2195 + 0.414 * open);
      changed = true;
    }
    if (changed) syncDoors();
    // The office calendar advances in days. A clock on the dining room wall
    // marks the actual seconds of service, with the first shift at noon.
    let tick = false;
    const seconds = Math.floor(time);
    for (const face of faces) {
      if (face.seconds === seconds) continue;
      face.seconds = seconds;
      face.hour.rotation.z = -seconds * Math.PI / 21600;
      face.minute.rotation.z = -seconds * Math.PI / 1800;
      tick = true;
    }
    if (tick) syncClocks();
  }
  return { rebuild, draw };
}
