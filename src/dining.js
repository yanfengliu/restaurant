import * as THREE from 'three';
import { linen, setFork } from './cutlery.js';
import { setMenu } from './menu.js';
import { menuStock } from './menuPrint.js';
import { brush } from './finishes.js';

const TAU = 2 * Math.PI;
const sides = [-1, 1];

export function diningRoom({ material, painted, palette: p, box, softBox, cyl, addMesh, craft }) {
  const { slab, hoop, oval, turned, post, cane } = craft;
  const ash = material('#c58850', { roughness: 0.51 });
  const light = material('#e5a963', { roughness: 0.51 });
  const walnut = material('#70412a', { roughness: 0.51 });
  const cast = material('#354742', { roughness: 0.39, metalness: 0.25 });
  const ivory = material('#fff6d9');
  const ceramic = material('#258576', { roughness: 0.29 });
  const menus = menuStock(painted);
  const cloth = new Map();
  function checks(color) {
    if (cloth.has(color)) return cloth.get(color);
    const mat = painted('cloth-' + color, 256, (ctx, random) => {
      ctx.fillStyle = '#f8e8c5'; ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.62;
      for (let i = 0; i < 256; i += 64) {
        ctx.fillRect(i, 0, 32, 256); ctx.fillRect(0, i, 256, 32);
      }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 256; i += 2) {
        ctx.fillStyle = i % 4 ? '#421f1515' : '#fffbea3a';
        ctx.fillRect(i, 0, 1, 256); ctx.fillRect(0, i, 256, 1);
      }
      for (let i = 0; i < 2800; i++) {
        ctx.fillStyle = i % 2 ? '#80583816' : '#ffffff42';
        ctx.fillRect(random() * 256, random() * 256, 1, 3);
      }
    }, { roughness: 0.97 });
    cloth.set(color, mat);
    return mat;
  }
  function chair(parent, color) {
    const fabric = checks(color || '#498578');
    for (const side of sides) {
      for (const front of sides) {
        const x = side * 0.217;
        const baseZ = front === 1 ? 0.185 : -0.246;
        const topZ = front === 1 ? 0.147 : -0.188;
        post(parent, [x, 0.016, baseZ], [x * 0.87, 0.41, topZ], 0.014, ash, 0.023);
        cyl(parent, 0.015, 0.029, p.brass, x, 0.016, baseZ, 10);
        cyl(parent, 0.013, 0.004, p.trim, x, 0.002, baseZ, 10);
      }
      post(parent, [side * 0.205, 0.226, 0.17], [side * 0.205, 0.226, -0.22], 0.012, light);
      post(parent, [-0.204, 0.186, side * 0.184 - 0.026], [0.204, 0.186, side * 0.184 - 0.026], 0.011, light);
      // The rear legs curve outward to cradle a bowed upholstered back.
      cane(parent, [[side * 0.19, 0.398, -0.19], [side * 0.214, 0.52, -0.158],
        [side * 0.236, 0.794, -0.182], [side * 0.238, 0.936, -0.19]], 0.0185, ash, 10, 8);
      oval(parent, [0.0185, 0.014, 0.0185], light, side * 0.238, 0.936, -0.19, 8, 4);
      for (const y of [0.787, 0.887]) post(parent,
        [side * 0.23, y, -0.185], [side * 0.255, y, -0.185], 0.008, p.brass);
    }
    slab(parent, 0.469, 0.052, 0.408, 0.076, 0.01, ash, 0, 0.392, -0.023);
    const cushion = slab(parent, 0.477, 0.058, 0.413, 0.077, 0.024, fabric, 0, 0.444, -0.023);
    cushion.rotation.x = 0.027;
    const geo = new THREE.BufferGeometry();
    addMesh(parent, geo, fabric, 0, 0.831, -0.237);
    const list = [], uv = [], index = [];
    const rowSize = 29;
    // Sample a rounded rectangle in the thickness/height section, then sweep
    // it across the backrest. U and V maintain the seat's check dimensions.
    for (let col = 0; col <= 14; col++) {
      const x = 0.23 * (col - 7) / 7;
      const z = 0.063 * (x / 0.23) ** 2;
      for (let j = 0; j < rowSize; j++) {
        const angle = TAU * j / (rowSize - 1);
        const py = Math.sign(Math.sin(angle)) * Math.abs(Math.sin(angle)) ** 0.385;
        const pz = Math.sign(Math.cos(angle)) * Math.abs(Math.cos(angle)) ** 0.53;
        const end = col === 0 || col === 14 ? 0.91 : 1;
        list.push(x, py * 0.094 * end, z + 0.03 * pz * end - 0.018 * py);
        uv.push((x + 0.235) / 0.47, py * 0.21 + 0.38);
        if (!col || !j) continue;
        const i = col * rowSize + j;
        index.push(i - rowSize - 1, i - 1, i, i - rowSize - 1, i, i - rowSize);
      }
    }
    for (const end of [0, 14]) {
      const base = end * rowSize, mid = list.length / 3;
      list.push(end ? 0.23 : -0.23, 0, 0.063); uv.push(0.5, 0.38);
      for (let j = 0; j < rowSize - 1; j++) {
        if (end) index.push(mid, base + j + 1, base + j);
        else index.push(mid, base + j, base + j + 1);
      }
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index); geo.computeVertexNormals();
    for (const side of sides) {
      const path = [];
      for (let j = -5; j <= 5; j++) path.push([0.045 * j, 0.831 + 0.091 * side, -0.237 + 0.061 * (j / 5) ** 2 - side * 0.018]);
      cane(parent, path, 0.0052, ivory, 10, 5);
    }
  }

  function flowerSpray(parent, random, color) {
    const petals = [p.red, material('#ff8a60'), ivory, material('#ffb129')];
    const jar = color ? material(color, { roughness: 0.29 }) : ceramic;
    turned(parent, [[0.001, 0], [0.039, 0], [0.046, 0.008], [0.052, 0.07], [0.047, 0.091],
      [0.027, 0.109], [0.025, 0.143], [0.03, 0.15], [0.023, 0.151], [0.02, 0.112]], jar, 0, 0, 0, 16);
    hoop(parent, 0.044, 0.003, p.brass, 0, 0.095, 0, 16);
    for (let i = 0; i < 6; i++) {
      const theta = i * 2.4 + random() * 0.45;
      const r = i < 4 ? 0.062 : 0.028;
      const x = r * Math.cos(theta), z = r * Math.sin(theta), h = 0.2 + random() * 0.111;
      post(parent, [0, 0.106, 0], [x, h, z], 0.0028, p.leaf, 0.0019, 5);
      const leaf = oval(parent, [0.015, 0.004, 0.037], i % 2 ? p.leaf : p.leafLight, x * 1.03, h * 0.79, z * 1.09, 6, 4);
      leaf.rotation.set(-0.49, Math.PI / 2 - theta, 0, 'YXZ');
      if (i === 4) continue;
      const flower = new THREE.Group();
      flower.rotation.set(0.46 * Math.sin(theta), 0, -0.67 * Math.cos(theta));
      flower.position.set(x, h, z); parent.add(flower);
      const petal = petals[i % 4];
      for (let j = 0; j < 6; j++) {
        const a = j * TAU / 6;
        const bud = oval(flower, [0.011, 0.007, 0.019], petal, 0.017 * Math.sin(a), 0, 0.017 * Math.cos(a), 5, 3);
        bud.rotation.set(-0.41, a, 0, 'YXZ');
      }
      oval(flower, [0.012, 0.01, 0.012], p.brass, 0, 0.007, 0, 7, 4);
    }
  }

  function place(parent, yaw, simple) {
    const mat = new THREE.Group();
    mat.rotation.y = yaw;
    mat.position.y = 0.842;
    parent.add(mat);
    // Keep the central 0.36 m clear for service. The napkin is folded
    // under the fork, on the same side as the diner's working hand.
    const napkin = new THREE.Group();
    const fold = linen(simple);
    napkin.position.set(fold.x, 0, fold.z);
    mat.add(napkin);
    const weave = material('#fff1d6');
    slab(napkin, 0.097, 0.009, 0.228, 0.007, 0.003, weave, 0, 0.005, 0, 2);
    for (const dx of [-0.031, 0.031]) box(napkin, 0.004, 0.0017, 0.226, p.sage, dx, 0.01, 0);
    setFork(mat, simple, { softBox, box, palette: p });
    setMenu(mat, menus.material, addMesh);
    if (simple) return;
    softBox(mat, 0.018, 0.012, 0.094, 0.006, walnut, 0.251, 0.007, 0.333);
    box(mat, 0.013, 0.004, 0.105, p.steel, 0.25, 0.004, 0.237);
    const x = 0.258, z = 0.093;
    const glass = turned(mat, [[0.001, 0.001], [0.038, 0.001], [0.041, 0.012], [0.046, 0.116],
      [0.043, 0.116], [0.038, 0.018], [0.001, 0.018]], p.glass, x, 0, z, 16);
    glass.castShadow = false;
    hoop(mat, 0.0445, 0.0019, ivory, x, 0.116, z, 20).castShadow = false;
    cyl(mat, 0.037, 0.066, material('#c5e8df', { transparent: true, opacity: 0.47, depthWrite: false }),
      x, 0.049, z, 16, 0.041).castShadow = false;
    for (const a of [0.4, 1.88, 3.59, 5.16]) {
      post(mat, [x + 0.04 * Math.sin(a), 0.024, z + 0.04 * Math.cos(a)],
        [x + 0.045 * Math.sin(a), 0.104, z + 0.045 * Math.cos(a)], 0.0014, ivory, 0.0013, 4).castShadow = false;
    }
  }

  function table(g, color, seed, seats = [0, Math.PI]) {
    const random = brush(seed * 9137 + 25);
    turned(g, [[0.001, 0.001], [0.276, 0.001], [0.277, 0.016], [0.271, 0.031], [0.239, 0.04],
      [0.125, 0.05], [0.102, 0.069], [0.09, 0.09], [0.081, 0.13]], cast, 0, 0, 0, 28);
    hoop(g, 0.269, 0.005, p.brass, 0, 0.029, 0);
    cyl(g, 0.092, 0.626, walnut, 0, 0.407, 0, 18, 0.078);
    for (let i = 0; i < 18; i++) {
      const a = i * TAU / 18;
      post(g, [Math.sin(a) * 0.088, 0.138, Math.cos(a) * 0.088],
        [Math.sin(a) * 0.076, 0.69, Math.cos(a) * 0.076], 0.008, ash, 0.007, 5);
    }
    for (const h of [0.122, 0.698]) cyl(g, h < 0.2 ? 0.098 : 0.085, 0.038, p.brass, 0, h, 0, 24);
    cyl(g, 0.081, 0.063, cast, 0, 0.74, 0, 24, 0.214);
    slab(g, 0.81, 0.044, 0.81, 0.113, 0.009, walnut, 0, 0.765, 0);
    slab(g, 0.937, 0.016, 0.937, 0.076, 0.006, light, 0, 0.787, 0);
    const surface = slab(g, 0.948, 0.049, 0.948, 0.079, 0.011, p.oak, 0, 0.8175, 0, 6);
    surface.rotation.y = (seed % 4) * Math.PI / 2;
    const center = new THREE.Group();
    center.position.y = 0.842;
    g.add(center);
    if (seats.length >= 3) center.scale.set(0.63, 0.51, 0.63);
    flowerSpray(center, random, color);
    for (const yaw of seats) place(g, yaw, seats.length >= 3);
  }
  return { chair, table, flowerSpray, menus };
}
