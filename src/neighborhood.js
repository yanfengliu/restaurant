import * as THREE from 'three';
import { brush, lawn } from './finishes.js';

export const road = -0.082;
const top = 0.036, sides = [-1, 1];
const TAU = Math.PI * 2;

function flecks(ctx, rand, count) {
  for (const color of ['#fff4dd13', '#33393225']) {
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const x = 512 * rand(), y = 512 * rand(), r = 0.4 + rand() * 1.6;
      ctx.fillRect(x, y, r, r);
    }
  }
}

function pavement(ctx, rand) {
  ctx.fillStyle = '#73776e';
  ctx.fillRect(0, 0, 512, 512);
  // Pressed mortar in 20 cm squares. A pair of curling leaves forms a
  // single repeat, rotated at the next joint. Keep the recesses matte.
  for (let i = 0; i < 64; i++) {
    ctx.save();
    const x = i % 8, y = i >> 3;
    ctx.translate(x * 64 + 32, y * 64 + 32);
    ctx.fillStyle = ['#aaa99b', '#b6b2a3', '#b1b0a4', '#a6a79e'][Math.floor(rand() * 4)];
    ctx.fillRect(-31.25, -31.3, 62.45, 62.6);
    ctx.fillStyle = '#eee5ce89';
    ctx.fillRect(-31, -31, 62, 1.7);
    ctx.fillRect(-31, -31, 1.7, 62);
    if ((x + y) % 2) ctx.scale(-1, 1);
    for (const side of sides) {
      ctx.beginPath();
      ctx.moveTo(-26 * side, -26 * side);
      ctx.bezierCurveTo(-24 * side, -6 * side, -17 * side, 2 * side, -3 * side, -3 * side);
      ctx.bezierCurveTo(2 * side, -17 * side, -6 * side, -24 * side, -26 * side, -26 * side);
      ctx.fillStyle = '#434f4a46';
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#62655c76';
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-24 * side, -17 * side);
      ctx.quadraticCurveTo(-17 * side, 1 * side, -3 * side, -4 * side);
      ctx.strokeStyle = '#e3dccaad';
      ctx.stroke();
    }
    ctx.restore();
  }
  flecks(ctx, rand, 9700);
}

function asphalt(ctx, rand) {
  ctx.fillStyle = '#434b4a';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 40; i++) {
    const x = rand() * 512, y = rand() * 512;
    const patch = ctx.createRadialGradient(x, y, 0, x, y, 44);
    patch.addColorStop(0, '#25222128');
    patch.addColorStop(1, '#25222100');
    ctx.fillStyle = patch;
    ctx.fillRect(x - 44, y - 44, 88, 88);
  }
  flecks(ctx, rand, 21000);
}

export function neighborhood(tools, garden, install) {
  const { palette: p, material, painted, box, cyl, craft } = tools;
  const { hoop, post, cane, slab, turned, oval } = craft;
  const grass = painted('herb-lawn', 512, lawn, { roughness: 1 });
  const contacts = [];
  const stone = painted('leaves', 512, pavement, { roughness: 0.91 });
  const tar = painted('street', 512, asphalt, { roughness: 0.89 });
  const curb = material('#bab5a5'), border = material('#86897f'), stripe = material('#e4dfc9');
  const iron = material('#28403b'), bronze = material('#987340'), clinker = material('#94563b');
  const earth = material('#674029'), green = material('#375c3d');
  const timber = [material('#a05b37'), material('#bc7650'), material('#a2653b')];

  function ground(root, x, z, w, d, level, mat, repeat) {
    const base = box(root, w, 0.18, d, mat, x, level - 0.09, z);
    const { uv, position } = base.geometry.attributes;
    const uv1 = new THREE.BufferAttribute(new Float32Array(position.count * 2), 2);
    for (let i = 0; i < position.count; i++) {
      const px = x + position.getX(i), pz = z + position.getZ(i);
      uv.setXY(i, px / repeat, pz / repeat);
      uv1.setXY(i, (px + 8) / 40, 1 - (pz + 12) / 40);
    }
    base.geometry.setAttribute('uv1', uv1);
    base.castShadow = false;
    return base;
  }
  function plant(root, x, z, seed, y = top) {
    const tree = garden.tree(new THREE.Group(), seed);
    tree.position.set(x, y, z);
    // Street trees are pruned back to the curb. Even the overhanging
    // branches must leave room for a future wall on the first row.
    if (z < 0) tree.scale.set(0.91, 1, 0.77);
    root.add(tree);
  }
  function treeWell(root, x, z, seed) {
    contacts.push([x, z, 0.78, 0.68, 0.51], [x, z, 1.83, 1.38, 0.19]);
    const inside = new THREE.Group();
    inside.position.set(x, top, z);
    box(inside, 1.57, 0.012, 1.16, earth, 0, 0.006, 0);
    for (const side of sides) {
      box(inside, 1.8, 0.063, 0.12, curb, 0, 0.0315, side * 0.64);
      box(inside, 0.12, 0.063, 1.16, curb, side * 0.84, 0.0315, 0);
    }
    const rand = brush(seed);
    for (let i = 0; i < 30; i++) {
      const angle = rand() * TAU;
      const r = 0.62 + rand() * 0.22;
      const x = 0.77 * r * Math.cos(angle), z = 0.54 * r * Math.sin(angle);
      const leaf = oval(inside, [0.088, 0.042 + 0.055 * rand(), 0.069], i % 2 ? green : p.leafLight, x, 0.037, z, 5, 3);
      leaf.rotation.set(0.36, angle, 0.33);
      if (i % 5 === 0) oval(inside, [0.038, 0.028, 0.035], p.red, x, 0.119, z, 5, 3);
    }
    root.add(inside);
    plant(root, x, z, seed, top + 0.012);
  }

  function bench(parent, x, z, yaw = 0) {
    contacts.push([x, z, 1.43, 0.66, 0.51, -yaw]);
    const frame = new THREE.Group();
    frame.position.set(x, top, z);
    frame.rotation.y = yaw;
    for (const side of sides) {
      const u = side * 0.702;
      cane(frame, [[u, 0.027, 0.2], [u, 0.388, 0.189], [u, 0.402, -0.11],
        [u, 0.372, -0.197], [u, 0.024, -0.238]], 0.032, iron);
      post(frame, [u, 0.327, -0.191], [u, 0.879, -0.314], 0.024, iron);
      for (const v of [0.2, -0.238]) {
        contacts.push([x + u * Math.cos(yaw) + v * Math.sin(yaw), z + v * Math.cos(yaw) - u * Math.sin(yaw), 0.171, 0.126, 0.76]);
        cyl(frame, 0.069, 0.027, iron, u, 0.014, v, 10, 0.043);
      }
      const arm = 0.827 * side;
      cane(frame, [[arm, 0.426, 0.107], [arm, 0.551, 0.174],
        [arm, 0.631, 0.12], [arm, 0.631, -0.221], [arm, 0.546, -0.217]], 0.018, iron);
    }
    for (let i = 0; i < 5; i++) {
      box(frame, 1.818, 0.044, 0.081, timber[i % 3], 0, 0.44, 0.216 - i * 0.1);
    }
    for (let i = 0; i < 3; i++) {
      const y = 0.574 + i * 0.122, z = -0.211 - i * 0.028;
      box(frame, 1.818, 0.103, 0.038, timber[2 - i], 0, y, z).rotation.x = -0.225;
      for (const side of sides) {
        post(frame, [side * 0.702, y, z + 0.011], [side * 0.702, y, z + 0.025], 0.012, iron, 0.01, 6);
      }
    }
    parent.add(frame);
  }

  function postLight(root, x, z) {
    contacts.push([x, z, 0.41, 0.36, 0.82]);
    const pole = new THREE.Group();
    pole.position.set(x, top, z);
    turned(pole, [[0, 0], [0.142, 0], [0.142, 0.049], [0.125, 0.058], [0.1, 0.119],
      [0.081, 0.618], [0.099, 0.658], [0.098, 0.696], [0.06, 0.744], [0.041, 3.112],
      [0.072, 3.168], [0.072, 3.228], [0.108, 3.264], [0.113, 3.311], [0, 3.311]], iron, 0, 0, 0, 10);
    hoop(pole, 0.082, 0.012, bronze, 0, 0.72, 0, 12);
    hoop(pole, 0.069, 0.012, bronze, 0, 3.169, 0, 12);
    oval(pole, [0.192, 0.235, 0.192], p.white, 0, 3.486, 0, 12, 9);
    turned(pole, [[0.21, 3.56], [0.211, 3.592], [0.083, 3.736], [0.028, 3.755],
      [0.023, 3.811], [0, 3.832]], iron, 0, 0, 0, 16);
    root.add(pole);
  }

  // Only the pavement needs this extra contact field. All the street
  // furniture is fixed, so collect in world space before baking the layers.
  const blocks = [];
  const yard = new THREE.Group();
  ground(yard, 12, 12, 160, 160, -0.113, grass, 5.2);
  ground(yard, 12, 12, 24, 24, top, grass, 5.2);
  // The complete 24 by 24 plot remains unobstructed at every ownership
  // level. The flush walk and its terracotta edge stop under the threshold.
  ground(yard, 11.5, 3.28, 2.2, 6.56, top + 0.0008, stone, 1.6);
  for (const side of sides) {
    box(yard, 0.13, 0.022, 6.56, border, 11.5 + side * 1.146, top - 0.008, 3.28);
    box(yard, 0.043, 0.022, 6.56, clinker, 11.5 + side * 1.051, top - 0.008, 3.28);
  }
  blocks.push(['commons', yard]);



  const boulevard = new THREE.Group();
  ground(boulevard, 12, -6, 140, 6.4, road, tar, 4);
  for (const side of sides) {
    const z = -6 + side * 4.6;
    ground(boulevard, 12, z, 140, 2.8, top, stone, 1.6);
    box(boulevard, 140, 0.009, 0.057, border, 12, top - 0.001, z + side * 0.277);
    // The ramp sits over the gutter, outside the active traffic lane.
    for (let x = -18; x < 42; x++) {
      if (x >= 10 && x <= 12) continue;
      box(boulevard, 0.992, 0.127, 0.2, x % 7 ? curb : border, x + 0.5, road + 0.0635, z - side * 1.387);
    }
    box(boulevard, 3, 0.038, 0.666, curb, 11.5, -0.041, z - side * 1.724).rotation.x = -side * 0.18;
    for (const x of [9.78, 13.22, 17.8]) {
      const pz = z - side * 1.69;
      box(boulevard, 0.478, 0.008, 0.33, iron, x, road + 0.004, pz);
      for (let i = 0; i < 9; i++) box(boulevard, 0.017, 0.007, 0.293, border, x + (i - 4) * 0.049, road + 0.01, pz);
    }
    for (const [x, seed] of [[-3.4, 15], [2.45, 5], [8.28, 7], [15.27, 12], [21.68, 9], [26.6, 4]]) {
      treeWell(boulevard, x, z - side * 0.416, seed * (side > 0 ? 1 : 3));
    }
    for (const x of [-1.45, 6.52, 17.34, 24.2]) postLight(boulevard, x, z - side * 0.892);
    for (const x of [side > 0 ? 0 : 4.826, 18.96]) bench(boulevard, x, z - side * 0.835, side > 0 ? 0 : Math.PI);
    for (const x of [9.91, 13.09]) {
      const pz = z - side * 1.022;
      cyl(boulevard, 0.064, 0.735, iron, x, top + 0.3675, pz, 10, 0.044);
      cyl(boulevard, 0.049, 0.052, stripe, x, top + 0.632, pz, 10);
    }
  }
  for (let x = -51; x <= 75; x += 3) {
    if (x < 9 || x > 14) box(boulevard, 1.29, 0.01, 0.103, stripe, x, road + 0.001, -6);
  }
  for (let i = 0; i < 7; i++) box(boulevard, 2.717, 0.01, 0.395, stripe, 11.5, road + 0.001, -3.742 - i * 0.752);
  blocks.push(['street', boulevard]);

  for (const side of sides) {
    const gardenWalk = new THREE.Group();
    const x = 12 + side * 14.3;
    ground(gardenWalk, x, 12.96, 4.6, 25.92, top, stone, 1.6);
    // Borders in the paving give the grove a clear pedestrian aisle.
    for (let i = -1; i <= 1; i += 2) {
      const px = x + i * 1.886;
      box(gardenWalk, 0.133, 0.014, 25.92, border, px, top - 0.003, 12.96);
    }
    for (const z of [4.46, 15.03, 22.71]) {
      bench(gardenWalk, x + 1.071 * side, z, -side * Math.PI / 2);
    }
    const places = side < 0 ? [[1.5, 12], [6.3, 8], [12.8, 7], [19.4, 2], [24.64, 18]]
      : [[2, 14], [8, 19], [16.94, 6], [20.14, 8], [24.63, 11]];
    for (const [z, seed] of places) treeWell(gardenWalk, x + 0.475 * side, z, seed);
    for (const z of [3.022, 10.42, 18.15]) postLight(gardenWalk, x + 1.439 * side, z);
    blocks.push([side < 0 ? 'west' : 'east', gardenWalk]);
  }
  const alley = new THREE.Group();
  ground(alley, 12, 25.86, 24, 3.72, top, stone, 1.6);
  for (const [x, seed] of [[1.96, 21], [6.54, 5], [15.51, 21], [21.25, 8]]) treeWell(alley, x, 26.575, seed);
  for (const x of [4.25, 18.52]) bench(alley, x, 26.65, Math.PI);
  blocks.push(['alley', alley]);
  const atlas = painted('streetside-ao', 1024, ctx => {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.scale(25.6, 25.6);
    for (const [x, z, w, h, alpha, angle = 0] of contacts) {
      ctx.save();
      ctx.translate(x + 8, z + 12);
      ctx.rotate(angle);
      ctx.scale(w, h);
      const gradient = ctx.createRadialGradient(0, 0, 0.22, 0, 0, 1);
      gradient.addColorStop(0, 'rgba(0,0,0,' + alpha + ')');
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
  });
  if (atlas.map) {
    atlas.map.colorSpace = THREE.NoColorSpace;
    atlas.map.channel = 1;
    atlas.map.wrapS = atlas.map.wrapT = THREE.ClampToEdgeWrapping;
    stone.aoMap = atlas.map;
  }
  for (const [name, root] of blocks) install(name, [root]);
}
