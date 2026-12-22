import * as THREE from 'three';
import { ITEMS } from './catalog.js';
import { crownTop, pattyBottom, pattyThickness } from './burgerSize.js';
import { SKILLET } from './skillet.js';
import { workPan, liftBurger } from './cookMotion.js';

const sides = [-1, 1];
const halfPi = Math.PI / 2;

// Service coordinates are local to the worktop. The bright inset at the
// front right is deliberately separated from the iron and the chopping area.
export const pass = { x: 0.18, y: 0.95, z: 0.2 };
export const basin = { x: -0.097, y: 0.932, z: 0.053 };
export const aerator = { x: basin.x, y: 1.199, z: 0.027 };
export const hotRing = { x: -0.213, y: 0.932, z: 0.218 };

// A wall range may carry a high shelf. Keep the same oven and grates,
// but leave a two-sided island open where a chef could stand behind it.
export function openRange(station, objects) {
  const angle = (station.rotation || 0) * Math.PI / 180;
  const x = station.x - Math.round(Math.sin(angle)), z = station.z - Math.round(Math.cos(angle));
  return x >= 0 && z >= 0 && x < 24 && z < 24 &&
    !objects.some(o => o.x === x && o.z === z && ITEMS[o.type].solid);
}

export function panPlacement(station, cook) {
  const yaw = Math.atan2(cook.x - station.x, cook.z - station.z);
  const angle = (station.rotation || 0) * Math.PI / 180;
  const side = (Math.round((yaw - angle) / halfPi) + 4) % 4;
  // The right-front quadrant belongs to the pass. A chef approaching from
  // the oven's right uses their other hand at the right-rear burner.
  const flip = side === 1;
  const x = side === 1 || side === 2 ? 0.204 : hotRing.x;
  const z = side ? -0.188 : hotRing.z;
  return {
    yaw, flip,
    offset: new THREE.Vector3(x, hotRing.y, z).applyAxisAngle(THREE.Object3D.DEFAULT_UP, angle),
  };
}

// Assembly takes the last 2.35 seconds of a committed order. Position the
// lower bun and dressed crown on the pass, move the patty on the spatula,
// close the sandwich and centre it. All poses are world-space, in metres.
export function plateBurger(parts, pan, plate, rotation, remaining, pose, approach) {
  workPan(pose, pan, approach?.yaw ?? rotation, approach?.flip || false, remaining, pattyThickness - 0.00118, true);
  const [heel, patty, top] = parts;
  const smooth = THREE.MathUtils.smoothstep;
  const time = 2.35 - remaining;
  const lift = smooth(time, 0.34, 1.11);
  const close = smooth(time, 1.32, 1.95);
  const reach = smooth(time, 1.423, 1.91);
  const centre = smooth(time, 1.81, 2.23);
  const offset = (1 - centre) * 0.07;
  // Place the halves side by side from the cook's approach. From the
  // right, the crown would otherwise block the turner on the way out.
  const { flip } = pose, across = flip ? rotation - Math.PI / 2 : rotation;
  const dx = Math.cos(across) * offset, dz = -Math.sin(across) * offset;
  heel.position.copy(plate);
  heel.position.x -= dx; heel.position.z -= dz;
  // Both halves lean on the sloped porcelain. The heel rolls back onto
  // its flat base as the cook slides it towards the middle of the plate.
  const rim = smooth(offset, 0.035, 0.061);
  const settle = -rim * (0.01 + Math.max(0, offset - 0.063) * 3.5);
  heel.rotation.set(flip ? -settle : 0, rotation, flip ? 0 : settle, 'YXZ');
  heel.position.y += rim * 0.00008 + Math.max(0, offset - 0.0637) * 0.171;
  patty.rotation.set(0, rotation, 0);
  patty.position.copy(pan);
  patty.position.y += SKILLET.floorY - pattyBottom + 0.000003;
  patty.position.lerp(heel.position, lift);
  patty.position.y += 0.151 * Math.sin(lift * Math.PI);
  top.position.copy(heel.position);
  // Clear the meat and the steel before moving the crown across.
  top.position.x += dx * 2 * (1 - reach);
  top.position.z += dz * 2 * (1 - reach);
  const tilt = 0.086 * (1 - close);
  top.rotation.set(flip ? -tilt : 0, rotation, flip ? 0 : tilt, 'YXZ');
  top.position.y = plate.y + 0.139 * Math.sin(close * Math.PI) - 0.02218 * (1 - close);
  top.position.y += (heel.position.y - plate.y) * close;
  liftBurger(pose, pan, patty, time, lift);
  const rest = settle * smooth(time, 1.433, 1.595);
  if (flip) patty.rotateX(-rest);
  else patty.rotateZ(rest);
  // Approach the outer half of the crown, clear of the hot patty.
  const outside = 0.012 * (1 - reach);
  pose.cover.set(flip ? 0.026 : outside, crownTop + 0.021 + 0.051 * smooth(time, 2.1, 2.35), flip ? outside : 0.026)
    .applyQuaternion(top.quaternion).add(top.position);
}

// The game reserves cabinet capacity before a busser picks anything up.
// Plan against those same identities, with clean units below returning ones.
// Allow ten tall glasses without clipping the shelf above, and nest crockery
// only with compatible crockery. +Z is the open front of the cabinet.
export function cabinetSlots(units, clearTops = new Set()) {
  const cabinets = new Map(), positions = new Map();
  const nesting = { plate: [10, 0.019], bowl: [5, 0.037], pan: [4, 0.045] };
  for (const unit of units) {
    const id = unit.storageId || unit.returnStorageId;
    if (!id) continue;
    if (!cabinets.has(id)) cabinets.set(id, []);
    cabinets.get(id).push(unit);
  }
  for (const [id, contents] of cabinets) {
    let stack = 0;
    for (const type of ['pan', 'plate', 'bowl', 'stemglass', 'cup', 'glass']) {
      const items = contents.filter(item => item.type === type);
      items.sort((a, b) => Number(a.state !== 'clean') - Number(b.state !== 'clean'));
      const [max, rise] = nesting[type] || [1, 0];
      let level = 0;
      for (const ware of items) {
        const x = [-0.275, 0.275, 0][stack % 3];
        const y = Math.floor(stack / 3) % 2 ? 0.192 : 0.463;
        const z = stack >= 6 ? -0.184 : type === 'pan' ? 0.086 : 0.156;
        // Unoccupied counters double as a drying station. Keep the first
        // stack of each dining size on the worktop, within the porter's reach.
        const top = clearTops.has(id) && ['plate', 'bowl'].includes(type) && items.indexOf(ware) < max;
        positions.set(ware.id, top
          ? { x: type === 'plate' ? 0.214 : -0.214, y: 0.9 + 1.23 * rise * level, z: 0.104, scale: 0.9 }
          : { x, y: y + rise * level, z, scale: 0.74 });
        if (++level === max) { stack++; level = 0; }
      }
      if (level) stack++;
    }
  }
  return positions;
}

// Keep the hood raised until the loading hand clears it, lower over the
// slides, leave it closed for washing and lift before the cycle ends.
export function hoodLift(cycle) {
  const smooth = THREE.MathUtils.smoothstep;
  return 0.505 * (1 - smooth(cycle, 0.09, 0.213) + smooth(cycle, 0.877, 1));
}

const upright = new Set(['plate', 'bowl', 'pan']);
export function rackPose(unit, slot) {
  const vertical = upright.has(unit.type);
  const scale = unit.type === 'pan' ? 0.51 : vertical ? 0.88 : 0.72;
  const radius = unit.type === 'pan' ? 0.089 : 0.154;
  return {
    x: -0.247 + 0.13 * slot, y: 0.871 + (vertical ? radius : 0),
    z: slot % 2 ? 0.109 : 0.089,
    tilt: vertical ? Math.PI / 2 : 0, scale,
  };
}

// Preserve the spacing of loaded plates when someone takes one from the
// middle. On load, reconstruct the order from the timestamps in the rack.
export function rackSlots(ware, previous = new Map()) {
  const output = new Map(), taken = new Map();
  const rack = ware.filter(item => item.dishwasherId);
  rack.sort((a, b) => a.rackSince - b.rackSince);
  for (const item of rack) {
    const id = item.dishwasherId;
    if (!taken.has(id)) taken.set(id, new Set());
    const old = previous.get(item.id);
    if (old && old.machine === id && old.since === item.rackSince) {
      taken.get(id).add(old.index);
      output.set(item.id, old);
    }
  }
  for (const item of rack) if (!output.has(item.id)) {
    const machine = item.dishwasherId, used = taken.get(machine);
    let index = 0;
    while (used.has(index)) index++;
    used.add(index);
    output.set(item.id, { machine, since: item.rackSince, index });
  }
  return output;
}

export function kitchen({ material, painted, palette: p, box, softBox, cyl, craft }) {
  const { slab, post, hoop, turned, oval, cane } = craft;
  const chrome = material('#eff5f4', { metalness: 0.84, roughness: 0.19 });
  const iron = material('#303839', { metalness: 0.51, roughness: 0.34 });
  const seal = material('#172829');
  const lacquer = material('#166464', { roughness: 0.29 });
  const linen = material('#f9ecd3', { roughness: 0.29 });
  const icing = material('#fff6db', { roughness: 0.39, metalness: 0.025 });
  const cobalt = material('#28526a', { roughness: 0.29 });
  const amber = material('#ec7633', { roughness: 0.39, metalness: 0.25 });
  const copper = material('#e98546', { roughness: 0.29, metalness: 0.63 });
  const cork = material('#c88544', { roughness: 0.51 });
  const pressed = painted('brushed', 256, (ctx, random) => {
    const sheen = ctx.createLinearGradient(0, 0, 166, 256);
    ['#bfc8c7', '#e0e8e3', '#c8ccca', '#d8dcd9', '#bfc8c7'].forEach((c, i) => sheen.addColorStop(i / 4, c));
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1750; i++) {
      ctx.fillStyle = random() > 0.53 ? '#ffffff20' : '#192d390c';
      ctx.fillRect(random() * 320 - 80, random() * 256, random() * 118, 0.9);
    }
  }, { metalness: 0.73, roughness: 0.34 });
  const butcher = painted('butcher-block', 256, (ctx, random) => {
    ctx.fillStyle = '#ca8547'; ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 16) {
      const offset = random() * 120;
      for (let y = -offset; y < 256; y += 124) {
        ctx.fillStyle = ['#e8b165', '#cd8843', '#dc9950', '#f1bb77'][Math.floor(random() * 4)];
        ctx.fillRect(x, y, 15.5, 123.6);
        for (let i = 0; i < 30; i++) {
          ctx.fillStyle = i % 2 ? '#59230013' : '#fffad427';
          ctx.fillRect(x + 15 * random(), y, 0.7, 124 * random());
        }
      }
    }
    for (let i = 0; i < 130; i++) {
      const x = 155 + random() * 45, y = 88 + random() * 108;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.strokeStyle = i % 3 ? '#fff5cf58' : '#7b441834';
      ctx.lineWidth = 0.8;
      ctx.lineTo(x - 35 - random() * 55, y + (random() - 0.5) * 95);
      ctx.stroke();
    }
  }, { roughness: 0.69 });

  function dial(g, x, y, z, r, angle) {
    for (const [size, depth, forward, finish] of [[1.13, 0.008, 0, chrome], [0.87, 0.039, 0.018, iron],
      [0.81, 0.007, 0.038, p.brass], [0.68, 0.009, 0.042, seal]]) {
      cyl(g, r * size, depth, finish, x, y, z + forward, 16).rotation.x = halfPi;
    }
    box(g, r * 0.11, r * 0.45, 0.004, linen, x + Math.sin(angle) * r * 0.37,
      y + Math.cos(angle) * r * 0.37, z + 0.048).rotation.z = -angle;
  }

  function handle(g, x, y, z, length, vertical = false, mat = p.brass, radius = 0.014) {
    const grip = new THREE.Group();
    g.add(grip);
    grip.position.set(x, y, z);
    if (vertical) grip.rotation.z = halfPi;
    const span = length / 2;
    for (const sign of sides) {
      const px = sign * (span - 0.023);
      post(grip, [px, 0, -0.003], [px, 0, 0.009], radius * 1.82, mat);
      post(grip, [px, 0, 0], [px, 0, 0.049], radius, mat);
      oval(grip, [radius * 1.32, radius * 1.32, radius * 1.32], mat, px, 0, 0.051);
    }
    post(grip, [-span, 0, 0.051], [span, 0, 0.051], radius, mat, radius, 14);
  }

  function legs(g, width = 0.373, depth = 0.326) {
    for (const x of [-width, width]) for (const z of [-depth, depth]) {
      cyl(g, 0.034, 0.018, seal, x, 0.009, z);
      cyl(g, 0.023, 0.049, chrome, x, 0.042, z);
      cyl(g, 0.033, 0.087, pressed, x, 0.102, z, 12, 0.043);
    }
  }

  function ironwork(g, x, z, radius) {
    cyl(g, radius + 0.008, 0.007, p.steelDark, x, 0.888, z, 24);
    hoop(g, radius * 0.82, 0.007, chrome, x, 0.893, z, 20);
    cyl(g, radius * 0.55, 0.017, seal, x, 0.896, z, 24);
    cyl(g, radius * 0.49, 0.012, p.brass, x, 0.903, z, 20);
    cyl(g, radius * 0.475, 0.012, iron, x, 0.911, z, 20);
    hoop(g, radius * 0.94, 0.012, iron, x, 0.922, z, 24);
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, rx = Math.sin(a), rz = Math.cos(a);
      box(g, 0.014, 0.024, radius * 0.68, iron, x + rx * radius * 0.819, 0.926, z + rz * radius * 0.819).rotation.y = a;
      if (i % 2 === 0) box(g, 0.023, 0.034, 0.028, iron, x + rx * radius * 0.954, 0.903, z + rz * radius * 0.954).rotation.y = a;
    }
  }

  function landing(g, bottom) {
    const { x, y, z } = pass;
    slab(g, 0.391, y - bottom - 0.023, 0.392, 0.033, 0.005, p.steelDark, x, (bottom + y - 0.023) / 2, z);
    slab(g, 0.398, 0.024, 0.4, 0.036, 0.004, chrome, x, y - 0.014, z);
    slab(g, 0.375, 0.008, 0.377, 0.027, 0.002, linen, x, y - 0.004, z);
    for (let i = -2; i <= 2; i++) box(g, 0.034, 0.005, 0.005, p.brass, x + i * 0.043, y - 0.01, z + 0.2);
  }

  function range(g, enamel = lacquer, island = false) {
    legs(g);
    slab(g, 0.919, 0.701, 0.797, 0.036, 0.012, enamel, 0, 0.478, -0.009);
    slab(g, 0.924, 0.046, 0.807, 0.035, 0.007, pressed, 0, 0.149, -0.005);
    softBox(g, 0.88, 0.504, 0.041, 0.014, seal, 0, 0.43, 0.389);
    softBox(g, 0.863, 0.491, 0.048, 0.018, enamel, 0, 0.43, 0.408);
    softBox(g, 0.724, 0.285, 0.012, 0.006, p.brass, 0, 0.405, 0.434);
    softBox(g, 0.705, 0.263, 0.011, 0.005, iron, 0, 0.405, 0.443);
    box(g, 0.648, 0.205, 0.004, seal, 0, 0.405, 0.45);
    for (const y of [0.37, 0.445]) box(g, 0.633, 0.007, 0.007, p.steelDark, 0, y, 0.454);
    box(g, 0.653, 0.213, 0.009, p.glass, 0, 0.405, 0.461).castShadow = false;
    handle(g, 0, 0.611, 0.429, 0.75, false, p.brass, 0.019);
    for (const x of [-0.315, 0.315]) {
      post(g, [x - 0.064, 0.205, 0.434], [x + 0.064, 0.205, 0.434], 0.016, chrome);
    }
    softBox(g, 0.931, 0.153, 0.076, 0.019, pressed, 0, 0.765, 0.392);
    for (const [i, x] of [-0.337, -0.209, -0.068, 0.068, 0.209, 0.337].entries()) {
      dial(g, x, 0.761, 0.429, 0.042, (i % 3 - 1) * 0.33);
    }
    slab(g, 0.963, 0.057, 0.884, 0.036, 0.009, pressed, 0, 0.852, -0.005);
    slab(g, 0.937, 0.011, 0.833, 0.026, 0.003, p.steelDark, 0, 0.88, -0.011);
    box(g, 0.939, 0.011, 0.027, chrome, 0, 0.877, 0.432);
    ironwork(g, hotRing.x, hotRing.z, 0.155);
    ironwork(g, 0.204, -0.188, 0.15);
    ironwork(g, -0.213, -0.188, 0.137);
    landing(g, 0.885);
    if (island) {
      box(g, 0.939, 0.011, 0.027, chrome, 0, 0.877, -0.432);
      return g;
    }
    softBox(g, 0.933, 0.498, 0.041, 0.012, pressed, 0, 1.117, -0.409);
    // A shallow, braced warming shelf. A dark seam below the rolled edge
    // keeps the metal readable against both plaster and glass.
    for (const x of [-0.411, 0.411]) {
      post(g, [x, 1.205, -0.395], [x, 1.337, -0.229], 0.009, chrome);
      box(g, 0.018, 0.499, 0.016, chrome, x, 1.117, -0.389);
    }
    slab(g, 0.943, 0.035, 0.219, 0.023, 0.007, pressed, 0, 1.351, -0.328);
    box(g, 0.874, 0.015, 0.017, p.brass, 0, 1.36, -0.221);
    for (let i = -5; i <= 5; i++) box(g, 0.051, 0.014, 0.006, seal, i * 0.073, 0.998, -0.387);
    for (let i = 0; i < 3; i++) seasoning(g, -0.346 + i * 0.107, 1.368, -0.322, i);
    return g;
  }

  function seasoning(g, x, y, z, kind) {
    const neck = [0.084, 0.117, 0.101][kind];
    turned(g, [[0.001, 0], [0.037, 0], [0.041, 0.008], [0.041, neck - 0.009],
      [0.034, neck], [0.032, neck + 0.012]], [linen, p.wood, amber][kind], x, y, z, 14);
    cyl(g, 0.033, 0.014, p.brass, x, y + neck + 0.012, z, 14);
    for (const h of [0.021, 0.033]) hoop(g, 0.041, 0.002, kind === 0 ? lacquer : linen, x, y + h, z, 14);
  }



  function cabinet(g, enamel = lacquer, open = false) {
    legs(g);
    slab(g, 0.937, 0.06, 0.765, 0.023, 0.006, p.steelDark, 0, 0.16, -0.021);
    box(g, 0.894, 0.67, 0.038, enamel, 0, 0.5, -0.374);
    for (const x of [-0.443, 0.443]) box(g, 0.043, 0.695, 0.775, enamel, x, 0.506, -0.005);
    if (open) {
      for (const h of [0.192, 0.463]) {
        slab(g, 0.882, 0.027, 0.735, 0.016, 0.004, pressed, 0, h - 0.0135, 0.008);
        box(g, 0.842, 0.011, 0.012, p.brass, 0, h - 0.012, 0.376);
      }
    } else {
      box(g, 0.88, 0.678, 0.02, seal, 0, 0.512, 0.374);
      for (const side of sides) {
        const x = side * 0.228;
        softBox(g, 0.444, 0.66, 0.046, 0.018, enamel, x, 0.512, 0.404);
        softBox(g, 0.363, 0.523, 0.018, 0.008, enamel === lacquer ? p.deep : p.cream, x, 0.496, 0.423);
        softBox(g, 0.342, 0.507, 0.016, 0.008, enamel, x, 0.495, 0.429);
        for (let i = -5; i <= 5; i++) {
          box(g, 0.012, 0.481, 0.014, enamel, x + i * 0.029, 0.496, 0.438);
        }
        handle(g, x - side * 0.147, 0.645, 0.435, 0.202, true, p.brass, 0.012);
      }
    }
    softBox(g, 0.913, 0.099, 0.038, 0.006, enamel, 0, 0.788, 0.39);
    box(g, 0.916, 0.014, 0.025, p.brass, 0, 0.819, 0.412);
  }

  function board(g, loose = false) {
    const dx = loose ? 0 : -0.245;
    const level = loose ? 0.9 : 0.912;
    const width = loose ? 0.67 : 0.394;
    slab(g, width, 0.041, 0.571, 0.048, 0.006, butcher, dx, level + 0.02, 0.064);
    post(g, [dx - 0.095, level + 0.041, 0.305], [dx + 0.079, level + 0.041, 0.305], 0.012, p.darkwood);
    // A knife on its side, with a tapered tip and rivets.
    const knife = new THREE.Group();
    knife.position.set(dx - 0.104, level + 0.054, 0.051);
    knife.rotation.y = -0.15;
    g.add(knife);
    softBox(knife, 0.033, 0.022, 0.136, 0.009, iron, 0, 0, 0.108);
    for (const z of [0.065, 0.131]) cyl(knife, 0.004, 0.003, p.brass, 0, 0.012, z, 8);
    box(knife, 0.054, 0.006, 0.142, chrome, 0.012, -0.004, -0.031);
    box(knife, 0.048, 0.006, 0.068, chrome, 0.006, -0.004, -0.123).rotation.y = 0.21;
    if (loose) return;
    const skin = material('#df4826', { roughness: 0.39, metalness: 0.025 });
    for (const [x, z] of [[-0.246, -0.09], [-0.132, -0.041]]) {
      oval(g, [0.058, 0.054, 0.056], skin, x, 1.006, z, 14, 8);
      for (let i = 0; i < 5; i++) {
        const a = i * 1.257;
        oval(g, [0.007, 0.004, 0.018], p.leaf, x + Math.sin(a) * 0.012, 1.06, z + Math.cos(a) * 0.012, 6, 4).rotation.y = a;
      }
    }
    for (let i = 0; i < 3; i++) {
      const x = dx + 0.032 + 0.018 * i, y = 0.96 + 0.016 * i, z = 0.185 - i * 0.039;
      cyl(g, 0.055, 0.016, skin, x, y, z, 16);
      cyl(g, 0.047, 0.002, material('#ffa54d'), x, y + 0.008, z, 16);
      for (let j = 0; j < 3; j++) {
        const a = j * 2.094;
        oval(g, [0.009, 0.001, 0.015], p.red, x + 0.023 * Math.sin(a), y + 0.009, z + 0.023 * Math.cos(a), 6, 4).rotation.y = a + halfPi;
      }
    }
  }

  function prep(g, enamel) {
    cabinet(g, enamel);
    slab(g, 0.978, 0.064, 0.869, 0.032, 0.006, pressed, 0, 0.88, 0);
    landing(g, 0.912);
    board(g);
    softBox(g, 0.937, 0.14, 0.045, 0.008, pressed, 0, 0.958, -0.413);
    for (let i = 0; i < 2; i++) {
      const x = -0.326 + i * 0.112;
      const h = i ? 0.205 : 0.24;
      turned(g, [[0.001, 0], [0.041, 0], [0.044, 0.011], [0.044, h - 0.045], [0.034, h - 0.027],
        [0.02, h - 0.019], [0.02, h]], i ? amber : p.leaf, x, 0.913, -0.305, 12);
      cyl(g, 0.022, 0.018, iron, x, h + 0.92, -0.305);
      cyl(g, 0.006, 0.051, chrome, x, h + 0.945, -0.305, 8, 0.004);
      cyl(g, 0.045, 0.068, linen, x, 0.998, -0.305);
    }
    // Three small ingredient pans occupy the cold side of the bench.
    for (let i = 0; i < 3; i++) {
      const x = 0.022 + i * 0.158, z = -0.199;
      slab(g, 0.151, 0.063, 0.286, 0.022, 0.007, pressed, x, 0.944, z);
      slab(g, 0.129, 0.006, 0.261, 0.016, 0.001, p.steelDark, x, 0.976, z);
      for (let j = 0; j < 14; j++) {
        const color = [j % 2 ? p.leaf : p.leafLight, j % 3 ? p.cream : linen, j % 3 ? amber : p.red][i];
        oval(g, [0.021, 0.014, 0.031], color, x + 0.037 * Math.cos(j * 4.4), 0.983 + 0.008 * (j % 3),
          z + 0.103 * Math.sin(j * 3.7), 6, 4).rotation.y = j;
      }
    }
  }

  function counter(g, enamel = lacquer) {
    cabinet(g, enamel, true);
    slab(g, 0.99, 0.06, 0.921, 0.034, 0.008, linen, 0, 0.87, 0);
    slab(g, 0.97, 0.012, 0.909, 0.036, 0.004, p.brass, 0, 0.839, 0);
    for (const s of sides) {
      post(g, [s * 0.431, 0.188, 0.396], [s * 0.431, 0.834, 0.396], 0.021, enamel);
      box(g, 0.016, 0.555, 0.018, p.brass, s * 0.43, 0.472, 0.413);
    }
    box(g, 0.843, 0.552, 0.015, p.deep, 0, 0.468, -0.348);
  }

  function cooler(g, enamel = linen) {
    const light = material('#e6f3e9', { emissive: '#c4f4ff', emissiveIntensity: 0.24 });
    const glass = material('#bdede5', { transparent: true, opacity: 0.13, roughness: 0.12, depthWrite: false });
    for (const x of [-0.349, 0.349]) for (const z of [-0.31, 0.31]) {
      cyl(g, 0.052, 0.062, iron, x, 0.031, z, 14);
    }
    for (const [h, y] of [[0.172, 0.139], [0.195, 1.679]]) {
      softBox(g, 0.926, h, 0.798, 0.048, enamel, 0, y, 0);
    }
    box(g, 0.886, 1.493, 0.042, enamel, 0, 0.904, -0.377);
    for (const x of [-0.426, 0.426]) {
      softBox(g, 0.076, 1.496, 0.798, 0.034, enamel, x, 0.894, 0);
      for (const y of [0.29, 1.36]) {
        box(g, 0.035, 0.174, 0.038, p.brass, x, y, 0.413);
      }
    }
    box(g, 0.778, 1.354, 0.014, light, 0, 0.922, -0.35);
    for (let i = 0; i < 11; i++) box(g, 0.013, 1.316, 0.018, linen, 0.069 * (i - 5), 0.915, -0.338);
    for (const y of [0.265, 0.725, 1.185]) {
      slab(g, 0.78, 0.019, 0.672, 0.021, 0.003, pressed, 0, y - 0.0095, 0.012);
      box(g, 0.775, 0.03, 0.014, chrome, 0, y - 0.015, 0.354);
      box(g, 0.751, 0.009, 0.014, light, 0, y - 0.021, 0.362);
    }
    // Rounded glazed door, two seals, hinge barrels and ventilation slots.
    for (const x of [-0.382, 0.382]) {
      box(g, 0.045, 1.39, 0.027, seal, x, 0.909, 0.398);
      softBox(g, 0.049, 1.357, 0.053, 0.012, lacquer, x * 0.984, 0.909, 0.424);
      box(g, 0.007, 1.289, 0.009, p.brass, x * 0.931, 0.909, 0.45);
    }
    for (const y of [0.258, 1.56]) {
      box(g, 0.789, 0.066, 0.027, seal, 0, y, 0.398);
      softBox(g, 0.796, 0.053, 0.054, 0.013, lacquer, 0, y, 0.424);
    }
    box(g, 0.737, 1.284, 0.014, glass, 0, 0.909, 0.407).castShadow = false;
    handle(g, -0.354, 0.919, 0.447, 0.649, true, p.brass, 0.018);
    for (const y of [0.318, 1.458]) cyl(g, 0.024, 0.125, chrome, 0.411, y, 0.433, 12);
    for (let i = 0; i < 15; i++) {
      const x = (i - 7) * 0.045;
      box(g, 0.018, 0.082, 0.009, p.steelDark, x, 0.136, 0.4);
      box(g, 0.012, 0.078, 0.009, seal, x, 0.136, 0.401);
    }
    softBox(g, 0.133, 0.056, 0.013, 0.005, iron, -0.278, 1.683, 0.403);
    box(g, 0.049, 0.008, 0.008, light, -0.302, 1.683, 0.41);
    cyl(g, 0.01, 0.009, p.sage, -0.239, 1.682, 0.41).rotation.x = halfPi;
    for (const x of [-0.049, 0, 0.049]) {
      const motif = oval(g, [0.012, 0.033, 0.006], p.brass, x * 0.46 + 0.26, 1.686 + (x === 0 ? 0.011 : 0), 0.401);
      motif.rotation.z = x * -14;
    }
  }

  function shelf(g, large, finish = lacquer) {
    const levels = large ? 6 : 3, spacing = large ? 0.33 : 0.45;
    const height = 0.225 + (levels - 1) * spacing;
    for (const x of [-0.465, 0.465]) for (const z of [-0.266, 0.266]) {
      cyl(g, 0.028, 0.023, seal, x, 0.0115, z);
      cyl(g, 0.019, 0.063, chrome, x, 0.046, z);
      cyl(g, 0.022, height + 0.19, finish, x, (height + 0.19) / 2 + 0.06, z, 10);
      cyl(g, 0.023, 0.023, p.brass, x, height + 0.248, z, 10);
    }
    for (const s of sides) {
      post(g, [s * 0.466, 0.176, -0.274], [-s * 0.466, height, -0.274], 0.012, finish, 0.012, 6);
      post(g, [s * 0.464, height + 0.199, -0.265], [s * 0.464, height + 0.199, 0.263], 0.011, p.brass);
    }
    for (let i = 0; i < levels; i++) {
      const y = 0.225 + i * spacing;
      slab(g, 0.986, 0.045, 0.631, 0.036, 0.006, finish, 0, y - 0.034, 0, 3);
      slab(g, 0.941, 0.024, 0.603, 0.024, 0.005, p.oak, 0, y - 0.012, 0, 2);
      for (const z of [-0.306, 0.306]) {
        box(g, 0.928, 0.011, 0.012, p.brass, 0, y - 0.019, z + Math.sign(z) * 0.009);
      }
      for (const x of [-0.464, 0.464]) {
        post(g, [x, y + 0.073, -0.272], [x, y + 0.073, 0.265], 0.008, p.brass, 0.008, 6);
      }
      box(g, 0.164, 0.051, 0.012, p.brass, 0, y - 0.035, 0.323);
      box(g, 0.136, 0.034, 0.006, linen, 0, y - 0.034, 0.33);
      for (let j = 0; j <= i; j++) box(g, 0.004, 0.02, 0.003, p.trim, 0.013 * (j - i / 2), y - 0.034, 0.336);
    }
  }

  function sink(g, enamel = lacquer) {
    cabinet(g, enamel);
    // A recessed left bowl and separate drainboard. The inner wall and
    // bevel are visible from the aisle and from the overhead build view.
    const { x, z } = basin;
    slab(g, 0.982, 0.044, 0.844, 0.034, 0.006, pressed, 0, 0.858, 0);
    const brushed = material('#658182', { roughness: 0.29, metalness: 0.63 });
    slab(g, 0.602, 0.023, 0.558, 0.073, 0.008, brushed, x, 0.888, z);
    slab(g, 0.551, 0.009, 0.512, 0.077, 0.004, p.steelDark, x, 0.897, z);
    for (const [w, d, px, pz] of [[0.098, 0.861, -0.434, 0], [0.292, 0.861, 0.337, 0],
      [0.61, 0.131, x, 0.366], [0.61, 0.235, x, -0.315]]) {
      slab(g, w, 0.077, d, 0.025, 0.006, pressed, px, 0.913, pz);
    }
    for (let i = 0; i < 6; i++) {
      const px = 0.244 + i * 0.039;
      box(g, 0.014, 0.008, 0.537, p.steelDark, px, 0.955, z);
      box(g, 0.005, 0.008, 0.527, chrome, px + 0.006, 0.956, z);
    }
    cyl(g, 0.059, 0.003, chrome, x, 0.903, z, 20);
    cyl(g, 0.044, 0.004, iron, x, 0.905, z, 20);
    for (const dx of [-0.026, -0.009, 0.009, 0.026]) box(g, 0.006, 0.003, 0.08, chrome, x + dx, 0.908, z);
    // A rubber drain mat keeps crockery off the steel bottom. Raised ribs
    // support the foot ring and leave the centre open over the strainer.
    for (const side of sides) {
      box(g, 0.411, 0.013, 0.012, seal, x, 0.908, z + side * 0.161);
      for (let i = 0; i < 4; i++) {
        box(g, 0.012, basin.y - 0.914, 0.369, seal,
          x + side * (0.054 + 0.046 * i), (basin.y + 0.914) / 2, z);
      }
    }
    softBox(g, 0.944, 0.175, 0.046, 0.009, pressed, 0, 1.009, -0.409);
    cyl(g, 0.041, 0.023, p.brass, x, 0.962, -0.288, 16);
    cyl(g, 0.032, 0.113, chrome, x, 1.025, -0.288, 16);
    cane(g, [[x, 1.071, -0.288], [x, 1.29, -0.288], [x, 1.396, -0.21],
      [x, 1.385, -0.054], [x, 1.313, 0.027], [x, 1.255, 0.027]], 0.016, chrome, 23, 10);
    cyl(g, 0.024, 0.066, p.brass, x, 1.238, 0.027, 16);
    cyl(g, 0.022, 0.008, seal, x, aerator.y + 0.004, aerator.z, 12);
    for (const side of sides) {
      const pivot = x + side * 0.141;
      cyl(g, 0.031, 0.047, chrome, pivot, 0.975, -0.294, 14);
      post(g, [pivot, 1.004, -0.293], [pivot + side * 0.083, 1.012, -0.284], 0.0095, p.brass, 0.014);
      cyl(g, 0.016, 0.007, side < 0 ? p.red : cobalt, pivot, 1.014, -0.293, 12);
    }
    cyl(g, 0.054, 0.176, p.sage, 0.333, 1.04, -0.265, 16, 0.042);
    cyl(g, 0.043, 0.045, linen, 0.333, 1.035, -0.265);
    cyl(g, 0.02, 0.05, seal, 0.333, 1.138, -0.265);
    box(g, 0.021, 0.013, 0.09, seal, 0.333, 1.167, -0.226);
    slab(g, 0.334, 0.306, 0.537, 0.04, 0.01, p.deep, 0, 0.5, -0.166);
  }

  function bin(g, enamel = lacquer) {
    turned(g, [[0.001, 0], [0.24, 0], [0.256, 0.023], [0.256, 0.091],
      [0.281, 0.659], [0.289, 0.701], [0.266, 0.704], [0.241, 0.592],
      [0.206, 0.586], [0.002, 0.586]], enamel, 0, 0, 0, 24);
    cyl(g, 0.244, 0.01, seal, 0, 0.605, 0, 24);
    hoop(g, 0.267, 0.027, iron, 0, 0.692, 0);
    hoop(g, 0.282, 0.009, chrome, 0, 0.665, 0);
    hoop(g, 0.251, 0.013, iron, 0, 0.054, 0);
    slab(g, 0.149, 0.026, 0.127, 0.023, 0.006, chrome, 0, 0.039, 0.274);
    box(g, 0.18, 0.129, 0.049, iron, 0, 0.69, -0.271);
    post(g, [-0.093, 0.725, -0.259], [0.093, 0.725, -0.259], 0.035, chrome);
    const lid = new THREE.Group();
    lid.position.set(0, 0.726, -0.259);
    lid.rotation.x = -0.277;
    g.add(lid);
    cyl(lid, 0.293, 0.027, chrome, 0, 0, 0.259, 28, 0.289);
    cyl(lid, 0.275, 0.023, enamel, 0, 0.021, 0.259, 28, 0.247);
    hoop(lid, 0.25, 0.007, p.brass, 0, 0.029, 0.259);
  }

  function washer(g) {
    legs(g, 0.339, 0.273);
    slab(g, 0.87, 0.605, 0.743, 0.029, 0.011, pressed, 0, 0.428, 0);
    softBox(g, 0.817, 0.548, 0.047, 0.022, iron, 0, 0.433, 0.363);
    softBox(g, 0.8, 0.532, 0.043, 0.013, pressed, 0, 0.433, 0.377);
    for (const x of [-0.337, 0.337]) for (const y of [0.218, 0.639]) {
      cyl(g, 0.01, 0.006, chrome, x, y, 0.401, 8).rotation.x = halfPi;
    }
    for (let i = -4; i <= 4; i++) {
      box(g, 0.014, 0.095, 0.009, iron, i * 0.037, 0.343, 0.403);
      box(g, 0.01, 0.088, 0.011, p.steelDark, i * 0.037 - 0.003, 0.344, 0.405);
    }
    slab(g, 0.919, 0.104, 0.844, 0.026, 0.008, lacquer, 0, 0.763, 0);
    slab(g, 0.948, 0.038, 0.858, 0.026, 0.008, chrome, 0, 0.83, 0);
    for (const x of [-0.42, 0.42]) {
      post(g, [x, 0.148, -0.373], [x, 1.806, -0.373], 0.027, chrome);
      cyl(g, 0.034, 0.08, iron, x, 1.745, -0.373);
    }
    post(g, [-0.442, 1.766, -0.374], [0.442, 1.766, -0.374], 0.025, chrome);
    softBox(g, 0.873, 0.082, 0.018, 0.007, seal, 0, 0.763, 0.426);
    for (const [i, color] of [p.red, p.leafLight].entries()) {
      cyl(g, 0.022, 0.011, chrome, -0.376 + i * 0.059, 0.761, 0.436, 14).rotation.x = halfPi;
      cyl(g, 0.017, 0.008, color, -0.376 + i * 0.059, 0.761, 0.444, 14).rotation.x = halfPi;
    }
    dial(g, 0.368, 0.761, 0.433, 0.027, 0.6);
    box(g, 0.591, 0.026, 0.006, p.steelDark, 0, 0.761, 0.438);
    const progress = box(g, 1, 0.019, 0.006, material('#95ebdd', { emissive: '#18978f' }), 0, 0.761, 0.443);
    progress.name = 'dishwasher-progress';
    progress.scale.x = 0.001;
    progress.castShadow = false;
    const rack = material('#4b8cac', { roughness: 0.51 });
    for (const s of sides) {
      box(g, 0.029, 0.091, 0.593, rack, s * 0.346, 0.904, 0);
      box(g, 0.708, 0.091, 0.025, rack, 0, 0.904, s * 0.287);
      box(g, 0.717, 0.012, 0.035, cobalt, 0, 0.946, s * 0.287);
    }
    for (let i = -3; i <= 3; i++) box(g, 0.677, 0.021, 0.026, rack, 0, 0.86, i * 0.078);
    for (let i = 0; i < 6; i++) {
      const x = -0.331 + 0.133 * i;
      box(g, 0.022, 0.027, 0.566, cobalt, x, 0.863, 0);
      for (const z of [-0.164, 0, 0.164]) cyl(g, 0.012, 0.128, rack, x, 0.925, z, 8, 0.009);
    }
    const hood = new THREE.Group(); g.add(hood);
    hood.name = 'dishwasher-hood';
    hood.position.y = hoodLift(0);
    slab(hood, 0.847, 0.076, 0.746, 0.047, 0.011, pressed, 0, 1.237, 0);
    slab(hood, 0.734, 0.016, 0.612, 0.03, 0.004, p.steelDark, 0, 1.276, 0);
    for (const s of sides) {
      softBox(hood, 0.041, 0.381, 0.69, 0.01, pressed, s * 0.395, 1.049, 0);
      softBox(hood, 0.809, 0.374, 0.052, 0.019, pressed, 0, 1.044, s * 0.342);
      box(hood, 0.765, 0.026, 0.016, iron, 0, 0.887, s * 0.367);
      box(hood, 0.768, 0.019, 0.012, p.brass, 0, 0.916, s * 0.371);
    }
    handle(hood, 0, 1.068, 0.365, 0.789, false, chrome, 0.022);
  }

  return { range, prep, board, shelf, cooler, counter, sink, bin, washer };
}
