import { sampleRunner } from '../../src/runner.js';
import { strict as assert } from 'node:assert';
import { createGame, deserialize, dispatch, serialize } from '../../src/engine.js';

export const layouts = [
  'starter',
  'alternate',
  'twoDoors',
  'west',
  'east',
  'blocked',
  'narrow',
  'expanded',
  'leftGap',
  'rightGap',
  'perimeter',
  'gate',
  'outdoor',
  'outdoorEdge',
  'blockedEntry',
  'trapped',
  'empty',
  'toilet',
  'outdoorFar',
];
export function build(name, seed = 741852) {
  const empty = ['outdoor', 'outdoorEdge', 'outdoorFar', 'empty', 'trapped'].includes(name);
  const game = createGame(empty ? 'empty' : 'sandbox');
  game.seed = seed;
  const act = a => {
    const r = dispatch(game, a);
    assert.ok(r.ok, r.message + ' ' + JSON.stringify(a));
  };
  const add = (itemType, x, z, rotation = 0) => act({ type: 'PLACE', itemType, x, z, rotation });
  const remove = (x, z) => act({ type: 'REMOVE', id: game.objects.find(o => o.x === x && o.z === z).id });
  const expand = () => {
    act({ type: 'EXPAND' });
    act({ type: 'EXPAND' });
  };
  if (['alternate', 'west', 'east', 'blocked', 'toilet'].includes(name)) {
    remove(11, 6);
    add('wall', 11, 6);
  }
  if (name === 'alternate') add('door', 12, 6);
  if (name === 'twoDoors') {
    add('door', 6, 10);
    add('door', 17, 10);
  }
  if (name === 'west') add('door', 6, 10);
  if (name === 'east') add('door', 17, 10);
  if (name === 'toilet') add('door', 17, 14);
  if (name === 'narrow') add('plant', 12, 5);
  if (name === 'expanded') {
    expand();
    add('plant', 11, 1);
    add('plant', 12, 2);
    add('wall', 9, 3);
    add('lamp', 10, 3);
  }
  if (name === 'blockedEntry') {
    expand();
    add('wall', 11, 3);
  }
  if (['leftGap', 'rightGap', 'perimeter', 'gate'].includes(name)) {
    expand();
    for (let x = 0; x < 24; x++)
      if (name === 'leftGap' ? x !== 2 : name === 'rightGap' ? x !== 20 : true) add('wall', x, 1);
    if (name === 'gate') {
      for (const x of [0, 23]) for (let z = 2; z <= 21; z++) add('wall', x, z, 90);
      for (let x = 0; x < 24; x++) add('wall', x, 22);
      add('door', 9, 1);
    }
  }
  if (name === 'trapped') {
    expand();
    for (let x = 9; x <= 13; x++)
      for (let z = 1; z <= 6; z++) if (x === 9 || x === 13 || z === 1 || z === 6) add('wall', x, z);
    add('shelf', 11, 4);
  }
  if (name === 'outdoor') {
    add('shelf', 8, 8);
    add('fridge', 9, 8);
    add('prep', 10, 8);
    add('stove', 11, 8);
    add('table', 10, 11);
    add('chair', 9, 11, 90);
    add('flowerbox', 9, 6);
    add('lamp', 7, 9);
  }
  if (name === 'outdoorEdge') {
    expand();
    add('shelf', 4, 0);
  }
  if (name === 'outdoorFar') {
    expand();
    add('shelf', 23, 23);
  }
  if (empty && name !== 'empty') act({ type: 'INGREDIENT_BATCH', ingredientId: 'potato', quantity: 12 });
  return deserialize(serialize(game));
}

// Clearance against the public pavement as well as the player-built floor.
function obstacles(game) {
  const a = [];
  const box = (x, z, w, h, id) => a.push({ x, z, w, h, id });
  const tree = (x, z) => box(x, z, 0.9, 0.7, 'tree');
  for (const x of [-3.4, 2.45, 8.28, 15.27, 21.68, 26.6]) tree(x, -1.816);
  for (const x of [-1.45, 6.52, 17.34, 24.2]) box(x, -2.292, 0.142, 0.142, 'lamp');
  for (const x of [0, 18.96]) box(x, -2.235, 0.91, 0.343, 'bench');
  for (const x of [9.91, 13.09]) box(x, -2.422, 0.064, 0.064, 'bollard');
  for (const s of [-1, 1]) {
    const x = 12 + s * 14.3;
    for (const z of [4.46, 15.03, 22.71]) box(x + s * 1.071, z, 0.343, 0.91, 'bench');
    for (const z of s < 0 ? [1.5, 6.3, 12.8, 19.4, 24.64] : [2, 8, 16.94, 20.14, 24.63]) tree(x + s * 0.475, z);
    for (const z of [3.022, 10.42, 18.15]) box(x + s * 1.439, z, 0.142, 0.142, 'lamp');
  }
  for (const x of [1.96, 6.54, 15.51, 21.25]) tree(x, 26.575);
  for (const x of [4.25, 18.52]) box(x, 26.65, 0.91, 0.343, 'bench');
  for (const o of game.objects) {
    if (o.parentId) continue;
    const x = o.x + 0.5,
      z = o.z + 0.5;
    if (['wall', 'window', 'door'].includes(o.type)) {
      const side = o.rotation % 180 !== 0;
      const thin = o.type === 'door' ? 0.223 : 0.175;
      box(x, z, side ? thin : 0.5, side ? 0.5 : thin, o.type);
      if (o.type === 'door')
        for (const d of [-0.2195, 0.2195])
          box(x + (side ? 0 : d), z + (side ? d : 0), side ? 0.263 : 0.015, side ? 0.015 : 0.263, 'handle');
    } else box(x, z, 0.5, 0.5, o.type);
  }
  return a;
}
export function inspect(game, route, reach = route.reach) {
  const boxes = obstacles(game),
    r = { body: 9, load: 9, reverse: 9 };
  const check = (k, x, z) => {
    for (const b of boxes) {
      const dx = Math.max(0, Math.abs(x - b.x) - b.w),
        dz = Math.max(0, Math.abs(z - b.z) - b.h);
      if (dx * dx + dz * dz < r[k] * r[k]) {
        r[k] = Math.hypot(dx, dz);
        r[k + 'At'] = [x, z, b.x, b.z, b.id];
      }
    }
  };
  const n = Math.ceil(route.length / 0.008),
    p = {};
  let yaw,
    turnRate = 0;
  for (let j = 0; j <= n; j++) {
    sampleRunner(route, (j / n) * route.length, p);
    const t = Math.atan2(p.dx, p.dz);
    if (j)
      turnRate = Math.max(
        turnRate,
        (Math.abs(Math.atan2(Math.sin(t - yaw), Math.cos(t - yaw))) * 1.62 * n) / route.length
      );
    yaw = t;
    check('body', p.x, p.z);
    check('load', p.x + reach * p.dx, p.z + reach * p.dz);
    check('reverse', p.x - reach * p.dx, p.z - reach * p.dz);
  }
  // Include both turn directions as a conservative bound on the carried box.
  const target = Math.atan2(route.to.dx, route.to.dz);
  const angle = Math.atan2(Math.sin(target - yaw), Math.cos(target - yaw));
  for (let k = 0; k <= 180; k++)
    check('load', p.x + Math.sin(yaw + (angle * k) / 180) * reach, p.z + Math.cos(yaw + (angle * k) / 180) * reach);
  for (let k = 0; k < 360; k++)
    check('reverse', p.x + Math.cos((k * Math.PI) / 180) * 0.22, p.z + Math.sin((k * Math.PI) / 180) * 0.22);
  r.turnRate = turnRate;
  return r;
}
