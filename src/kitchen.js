import * as THREE from 'three';

const sides = [-1, 1];
const halfPi = Math.PI / 2;

// Service coordinates are local to the worktop. The bright inset at the
// front right is deliberately separated from the iron and the chopping area.
export const pass = { x: 0.18, y: 0.95, z: 0.2 };
export const hotRing = { x: -0.213, y: 0.932, z: 0.218 };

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
export function plateBurger(parts, pan, plate, rotation, remaining, pose) {
  const [heel, patty, top] = parts;
  const smooth = THREE.MathUtils.smoothstep;
  const time = 2.35 - remaining;
  const lift = smooth(time, 0.34, 1.11);
  const close = smooth(time, 1.32, 1.95);
  const centre = smooth(time, 1.81, 2.23);
  const offset = (1 - centre) * 0.089;
  const dx = Math.cos(rotation) * offset, dz = -Math.sin(rotation) * offset;
  heel.position.copy(plate);
  heel.position.x -= dx; heel.position.z -= dz;
  patty.position.copy(pan);
  patty.position.y += 0.057;
  patty.position.lerp(heel.position, lift);
  patty.position.y += 0.151 * Math.sin(lift * Math.PI);
  top.position.copy(heel.position);
  top.position.x += dx * 2 * (1 - close);
  top.position.z += dz * 2 * (1 - close);
  top.position.y += 0.157 * Math.sin(close * Math.PI) - 0.056 * (1 - close);
  pose.scoop = smooth(time, 0, 0.34);
  pose.fold = smooth(time, 0.633, 1.30);
  pose.scoopYaw = -0.46 * lift;
  pose.slope = 0.31 + 0.051 * Math.sin(lift * Math.PI);
  pose.blade.copy(patty.position);
  pose.blade.y += 0.037 + 0.053 * smooth(time, 1.109, 1.54);
  pose.blade.x -= Math.cos(rotation) * 0.186 * smooth(time, 1.111, 1.6);
  pose.blade.z += Math.sin(rotation) * 0.186 * smooth(time, 1.111, 1.6);
  pose.cover.copy(top.position);
  pose.cover.y += 0.167 + 0.051 * smooth(time, 2.1, 2.35);
  pose.lean = smooth(time, 0.525, 1.23);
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

  function range(g, enamel = lacquer) {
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

  return { range, prep, board };
}
