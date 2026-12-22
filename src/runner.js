import { ITEMS } from './catalog.js';
import { ingredientReceived } from './engine.js';

// A one-tile ring follows the public pavement outside the 24 by 24 plot.
// The path through this ring stays 0.6 m from the nearest tree well. The
// open curb at the van is on the inside of the cargo hatch at x = 4.65 m.
const width = 26;
const cell = (x, z) => (z + 1) * width + x + 1;
const point = i => ({ x: i % width - 0.5, z: Math.floor(i / width) - 0.5 });
const start = cell(4, -1);
const van = { x: 4.65, z: -2.36, dx: 0, dz: -1 };
const steps = [1, -1, width, -width];

function flood(origins, allowed) {
  const depth = new Int16Array(width * width);
  const queue = [];
  for (const i of origins) if (!depth[i] && allowed(i)) {
    depth[i] = 1;
    queue.push(i);
  }
  for (let n = 0; n < queue.length; n++) {
    const i = queue[n];
    for (const step of steps) {
      const j = i + step;
      if (j < 0 || j >= depth.length || depth[j]) continue;
      if ((step === 1 && j % width === 0) || (step === -1 && i % width === 0)) continue;
      if (allowed(j)) { depth[j] = depth[i] + 1; queue.push(j); }
    }
  }
  return depth;
}

function landing(game, objects) {
  const outside = flood([start], i => !objects[i]);
  // The public arrival point determines storage access for deliveries.
  const service = flood([cell(11, 3)], i => i >= width && i < width * (width - 1) && i % width > 0 &&
    i % width < width - 1 && !ITEMS[objects[i]?.type]?.solid);
  const stores = [];
  let best, cost = Infinity;
  function consider(item, step, distance) {
    const i = cell(item.x, item.z) - step;
    if (!outside[i] || outside[i] + distance >= cost) return;
    cost = outside[i] + distance;
    best = { item, step, i };
  }
  for (const item of game.objects) {
    const kind = ITEMS[item.type].storageKind;
    if (kind !== 'shelf' && kind !== 'fridge') continue;
    for (const step of steps) {
      const i = cell(item.x, item.z) - step;
      if (!service[i]) continue;
      if (outside[i]) consider(item, step, 0);
      else stores.push(i);
    }
  }
  // Approach only a door whose inner side connects to food storage.
  // No driver through a staff washroom or an enclosed, inaccessible room.
  const inside = flood(stores, i => service[i] && !outside[i]);
  const kitchen = flood(stores, i => inside[i] && objects[i]?.type !== 'door');
  for (const item of game.objects) if (item.type === 'door') {
    const axis = item.rotation % 180 ? 1 : width;
    for (const step of [axis, -axis]) {
      const behind = cell(item.x, item.z) + step;
      if (!inside[behind]) continue;
      if (!kitchen[behind] && steps.some(d => objects[behind + d]?.type === 'toilet')) continue;
      consider(item, step, inside[behind] * 0.23);
    }
  }
  if (!best) return null;
  const path = [];
  let i = best.i, previous;
  while (i !== start) {
    const shorter = d => outside[i + d] === outside[i] - 1 && (Math.abs(d) > 1 ||
      Math.floor(i / width) === Math.floor((i + d) / width));
    const preferred = previous ?? -best.step;
    const step = shorter(preferred) ? preferred : steps.find(shorter);
    if (previous !== step) path.push(point(i));
    previous = step;
    i += step;
  }
  path.push({ x: van.x, z: -0.5 }, van);
  return { ...best, path: path.reverse() };
}

// Round each turn within its reserved aisle, and cache arc lengths once.
// Between turns a straight run takes only two samples.
function smoothRoute(path) {
  const samples = [];
  let length = 0;
  function append(x, z, dx, dz) {
    const last = samples.at(-1);
    if (last) length += Math.hypot(x - last.x, z - last.z);
    const inv = 1 / Math.hypot(dx, dz);
    samples.push({ x, z, dx: dx * inv, dz: dz * inv, length });
  }
  append(path[0].x, path[0].z, path[1].x - path[0].x, path[1].z - path[0].z);
  for (let i = 1; i < path.length - 1; i++) {
    const a = path[i - 1], b = path[i], c = path[i + 1];
    const ab = Math.hypot(b.x - a.x, b.z - a.z), bc = Math.hypot(c.x - b.x, c.z - b.z);
    const bend = Math.min(0.85, ab * 0.45, bc * 0.45);
    const x = bend * (b.x - a.x) / ab, z = bend * (b.z - a.z) / ab;
    const u = bend * (c.x - b.x) / bc, v = bend * (c.z - b.z) / bc;
    for (let k = 0; k <= 16; k++) {
      const t = k / 16, s = 1 - t;
      append(b.x - s * s * x + t * t * u, b.z - s * s * z + t * t * v, s * x + t * u, s * z + t * v);
    }
  }
  const end = path.at(-1), prior = path.at(-2);
  append(end.x, end.z, end.x - prior.x, end.z - prior.z);
  return { samples, length };
}

// Reserve the swept body on both legs, including a margin over the 24 cm
// radius. The list also lets a renovation check just the affected route.
function corridor(samples, reach = 0) {
  const cells = new Set();
  function cover(ax, az, bx, bz, margin) {
    const left = Math.floor(Math.min(ax, bx) - margin), right = Math.floor(Math.max(ax, bx) + margin);
    const top = Math.floor(Math.min(az, bz) - margin), bottom = Math.floor(Math.max(az, bz) + margin);
    for (let x = left; x <= right; x++) for (let z = top; z <= bottom; z++) cells.add(cell(x, z));
  }
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    if (!reach) cover(a.x, a.z, b.x, b.z, 0.25);
    else for (const d of [reach, -reach]) {
      cover(a.x + a.dx * d, a.z + a.dz * d, b.x + b.dx * d, b.z + b.dz * d, 0.25);
    }
  }
  if (reach) {
    const p = samples.at(-1);
    // A rejected box stays close to the chest through the turn.
    cover(p.x, p.z, p.x, p.z, 0.47);
  }
  return cells;
}

// A load may project over the edge of an architectural tile. Its actual
// panel is centred in the tile, unlike a full-depth cabinet or planter.
const bulky = o => o && !['door', 'window', 'wall'].includes(o.type);

export function runnerRoute(game) {
  const objects = [];
  for (const o of game.objects) if (!o.parentId) objects[cell(o.x, o.z)] = o;
  const stop = landing(game, objects);
  if (!stop) return null;
  const { item, path, step } = stop;
  const dx = step % width, dz = Math.trunc(step / width);
  const door = item.type === 'door';
  const a = path.at(-2), b = path.at(-1);
  const aligned = (b.x - a.x) * dz === (b.z - a.z) * dx;
  const paths = [];
  if (door && path.length > 2) {
    // Arrivals fan out from (11, 3). Stage on the far shoulder of each
    // entrance and keep this same lane for the return, even on reload.
    const sign = Math.sign((item.x - 11) * dz - (item.z - 3) * dx) || 1;
    for (const shift of [0.57 * sign, -0.57 * sign]) {
      const side = (p, depth) => ({ x: p.x + depth * dx + shift * dz, z: p.z + depth * dz - shift * dx });
      const end = side(b, 0.19);
      const base = path.slice(0, -2);
      // If the shortest line hugs the outside wall, make the final
      // approach perpendicular to the sill, away from arriving guests.
      if (!aligned) paths.push([...base, { x: a.x - dx, z: a.z - dz }, side(b, -1), end]);
      else {
        const prior = base.at(-1);
        if (dx && Math.abs(prior.z - a.z) > 3.5) {
          const turn = side(a, -1);
          paths.push([...base, { x: turn.x, z: prior.z + Math.sign(a.z - prior.z) * 2 }, turn, end]);
        }
        paths.push([...base, side(a, 0), end]);
      }
      // A planter can occupy the front path itself. Try the adjoining
      // aisle from the public pavement, then come in beside the entrance.
      if (dz === 1 && b.z >= 3.5) {
        const x = b.x + 2 * Math.sign(shift);
        paths.push([van, { x: van.x, z: -0.5 }, { x, z: -0.5 }, { x, z: b.z - 1 }, side(b, -1), end]);
      }
    }
    // When boxed in on both sides, leave the one-tile aisle to guests.
    if (aligned && Math.hypot(a.x - b.x, a.z - b.z) > 1.8) {
      for (const shift of [0.57 * sign, -0.57 * sign]) {
        const turn = { x: a.x + shift * dz, z: a.z - shift * dx };
        paths.push([...path.slice(0, -2), turn, { x: b.x - 1.15 * dx + shift * dz, z: b.z - 1.15 * dz - shift * dx }]);
      }
    }
  }
  const depth = door ? 0.19 : -0.2;
  paths.push([...path.slice(0, -1), { x: b.x + depth * dx, z: b.z + depth * dz }]);
  paths.push(path);
  for (const points of paths) {
    if (points.some((p, i) => i && (p.x < -0.5 || p.x > 24.5 || p.z < -0.5 || p.z > 24.5))) continue;
    const route = smoothRoute(points);
    if (route.samples.some((p, i) => !Number.isFinite(p.dx) || (i && p.length <= route.samples[i - 1].length))) continue;
    const cells = corridor(route.samples);
    if ([...cells].some(i => objects[i])) continue;
    const end = points.at(-1);
    const x = item.x + 0.5 - end.x, z = item.z + 0.5 - end.z, n = Math.hypot(x, z);
    const to = { ...end, dx: x / n, dz: z / n };
    const reach = points === path ? 0.22 : 0.33;
    const cargo = corridor(route.samples, reach);
    if ([...cargo].some(i => bulky(objects[i]))) continue;
    const result = { ...route, from: { ...van }, to, doorId: door ? item.id : null, cells, cargo, reach,
      target: { id: item.id, x: item.x, z: item.z, rotation: item.rotation, type: item.type } };
    return runnerTiming(result).park >= -52 ? result : null;
  }
  return null;
}

export function runnerRouteValid(game, route) {
  if (!route) return false;
  const t = route.target;
  if (route.dock && !game.objects.some(o => o.id === route.dock.id && o.x + 0.5 === route.dock.x &&
      o.z + 0.5 === route.dock.z && (o.rotation - t.rotation) % 180 === 0)) return false;
  return game.objects.some(o => o.id === t.id && o.type === t.type && o.x === t.x && o.z === t.z &&
    o.rotation === t.rotation) && game.objects.every(o => {
      const i = cell(o.x, o.z);
      return !route.cells.has(i) && !(bulky(o) && route.cargo.has(i));
    });
}

export function sampleRunner(route, distance, out = {}) {
  const samples = route.samples;
  let lo = 0, hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if (samples[mid].length < distance) lo = mid;
    else hi = mid;
  }
  const a = samples[lo], b = samples[hi];
  const t = Math.max(0, Math.min(1, (distance - a.length) / (b.length - a.length)));
  out.x = a.x + (b.x - a.x) * t; out.z = a.z + (b.z - a.z) * t;
  const x = a.dx + (b.dx - a.dx) * t, z = a.dz + (b.dz - a.dz) * t;
  const inv = 1 / Math.sqrt(x * x + z * z);
  out.dx = x * inv; out.dz = z * inv;
  return out;
}

export function runnerTiming(route) {
  const arrive = -0.94, leave = 1.14;
  const outbound = arrive - route.length / 1.4 - 0.36;
  const home = leave + route.length / 1.62 + 0.36;
  return { park: outbound - 2.72, pickup: outbound - 1.61, outbound, arrive, leave, home, depart: home + 1.99 };
}

// A finite ramp at both ends. The length is the actual smoothed path length.
export function distanceAt(t, start, end, length) {
  const duration = end - start, ramp = Math.min(0.36, duration / 2);
  const elapsed = Math.min(duration, Math.max(0, t - start));
  const speed = length / (duration - ramp);
  if (elapsed < ramp) return speed * elapsed * elapsed / (2 * ramp);
  if (duration - elapsed < ramp) return length - speed * (duration - elapsed) ** 2 / (2 * ramp);
  return speed * (elapsed - ramp / 2);
}

export function runnerReceipt(game, offset) {
  // A paid receipt still in the news list belongs to the previous visit
  // until the engine advances the calendar at the exact due date.
  return offset >= 0 && ingredientReceived(game);
}

// An insulated receiving drawer fits next to a door if a return wall can
// carry it and the pavement under the tray is empty. Leave the public lane
// clear when extending the last section of the approach toward the drawer.
export function receivingRoute(game, route) {
  if (!route?.doorId) return route;
  const direct = wallApproach(game, route);
  if (direct.dock || route.target.rotation % 180 || route.to.z > route.target.z + 0.5) return direct;

  // A planter in front of a street door can block a straight approach.
  // Try the neighbouring aisle and turn sideways to the same shutter.
  const { target } = route;
  if (target.z < 2) return route;
  for (const sign of [1, -1]) {
    const wall = game.objects.find(o => o.x === target.x + sign && o.z === target.z);
    if (!wall || !['wall', 'window'].includes(wall.type) || wall.rotation % 180) continue;
    const dock = { x: wall.x + 0.5, z: wall.z + 0.5, dx: 0, dz: 1, id: wall.id };
    for (const offset of [0, 0.99 * sign]) {
      const to = { x: dock.x, z: dock.z - (offset ? 1.01 : 1.085), dx: 0, dz: 1 };
      const x = to.x + offset;
      if (x < -0.5 || x > 24.5 || Math.abs(x - van.x) < 1) continue;
      const points = [van, { x: van.x, z: -0.5 }, { x, z: -0.5 }];
      if (offset) points.push({ x, z: to.z });
      const line = smoothRoute([...points, to]);
      const result = { ...route, ...line, dock, to, reach: 0.33,
        cells: corridor(line.samples), cargo: corridor(line.samples, 0.33) };
      if (runnerRouteValid(game, result) && runnerTiming(result).park >= -52) return result;
    }
  }
  return route;
}

function wallApproach(game, route) {
  const { target, to } = route;
  const side = target.rotation % 180 !== 0;
  const x = target.x + 0.5, z = target.z + 0.5;
  const dx = side ? Math.sign(x - to.x) : 0, dz = side ? 0 : Math.sign(z - to.z);
  const offset = (to.x - x) * dz - (to.z - z) * dx;
  if (Math.abs(Math.abs(offset) - 0.57) > 0.001 || Math.abs((x - to.x) * dx + (z - to.z) * dz - 0.81) > 0.001) return route;
  const shift = Math.sign(offset);
  const at = (a, b) => game.objects.find(o => o.x === a && o.z === b);
  const wall = at(target.x + shift * dz, target.z - shift * dx);
  if (!wall || !['wall', 'window'].includes(wall.type) || (wall.rotation - target.rotation) % 180) return route;
  for (let i = 1; i <= 2; i++) if (at(wall.x - i * dx, wall.z - i * dz)) return route;
  const dock = { x: wall.x + 0.5, z: wall.z + 0.5, dx, dz, id: wall.id };
  const stop = { x: dock.x - 1.085 * dx, z: dock.z - 1.085 * dz, dx, dz };
  const before = route.length - 1.36;
  if (before < 0) return route;
  const match = sampleRunner(route, before);
  if (match.dx * dx + match.dz * dz < 0.99) return route;
  const samples = route.samples.filter(p => p.length < before);
  let length = before;
  let prior = { ...match, length };
  samples.push(prior);
  for (let i = 1; i <= 24; i++) {
    const f = i / 24, ease = f * f * (3 - 2 * f), speed = 6 * f * (1 - f);
    const tx = (1.36 - 0.275) * dx + 0.43 * speed * shift * dz;
    const tz = (1.36 - 0.275) * dz - 0.43 * speed * shift * dx;
    const inv = 1 / Math.hypot(tx, tz);
    const ax = match.x + 1.085 * f * dx + 0.43 * ease * shift * dz;
    const az = match.z + 1.085 * f * dz - 0.43 * ease * shift * dx;
    length += Math.hypot(ax - prior.x, az - prior.z);
    prior = { x: ax, z: az, dx: tx * inv, dz: tz * inv, length };
    samples.push(prior);
  }
  if (Math.hypot(prior.x - stop.x, prior.z - stop.z) > 0.001) return route;
  const result = { ...route, samples, length, dock, to: stop, cells: corridor(samples), cargo: corridor(samples, route.reach) };
  return runnerRouteValid(game, result) ? result : route;
}

const wait = { x: 0, z: -2.175, yaw: 0, seat: 1 };
const pavement = smoothRoute([
  { x: wait.x, z: wait.z + 0.405 }, { x: wait.x, z: -0.5 },
  { x: van.x, z: -0.5 }, van,
]);
const ease = (t, a, b) => {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const heading = p => Math.atan2(p.dx, p.dz);
const toward = (a, b, u) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * u;

// The receiving porter starts and ends each visit on the pavement bench.
// Resting time, approach, turns and the return are determined from the same
// clock as the van. A saved visit can be sampled directly at any point.
export function runnerPose(route, t, timing) {
  if (!route || !timing) return wait;
  const { park, outbound, arrive, leave, home, depart } = timing;
  const start = park - 6.44, end = depart + 6.44;
  if (t < start || t >= end) return wait;
  const point = {};
  if (t < park || t > depart) {
    const back = t > depart;
    const age = back ? end - t : t - start;
    if (age < 1.84) {
      // The ankles are 405 mm ahead of the seated root. Transfer the
      // weight over them, then turn on the pavement with the bench clear.
      const seat = 1 - ease(age, 0.24, 0.94);
      return {
        x: wait.x, z: wait.z + 0.405 * (1 - seat), seat,
        lean: 0.43 * Math.sin(Math.PI * ease(age, 0.03, 0.997)),
        yaw: back ? Math.PI * ease(age, 1.09, 1.82) : 0,
      };
    }
    const distance = distanceAt(age, 1.84, 6.44, pavement.length);
    sampleRunner(pavement, distance, point);
    point.yaw = heading(point) + (back ? Math.PI : 0);
    return point;
  }
  const returning = t > 0;
  // A shorter lane after a renovation means more time at the handoff.
  // Keep the velocity of a porter already walking on the shared pavement.
  const arrival = Math.min(arrive, outbound + route.length / 1.4 + 0.36);
  const returnStart = Math.max(leave, home - route.length / 1.62 - 0.36);
  let distance = returning ? route.length - distanceAt(t, returnStart, home, route.length)
    : distanceAt(t, outbound, arrival, route.length);
  if (!returning && route.diversion) {
    const { original, from, scale, ramp } = route.diversion;
    const d = distanceAt(t, outbound, arrive, original);
    // Increase pace over half a metre without a position or velocity step.
    const extra = Math.max(0, d - from);
    distance = d + scale * (extra < ramp ? extra * extra / (2 * ramp) : extra - 0.5 * ramp);
  }
  sampleRunner(route, distance, point);
  const facing = heading(route.to);
  if (t < outbound) point.yaw = Math.PI * (1 - ease(t, outbound - 1.06, outbound - 0.03));
  else if (t <= arrive) point.yaw = heading(point);
  else if (t < leave) {
    point.yaw = toward(heading(point), facing, ease(t, arrive, -0.53));
    point.yaw = toward(point.yaw, heading(point) + Math.PI, ease(t, 0.4, leave));
  } else if (t <= home) point.yaw = heading(point) + Math.PI;
  else point.yaw = Math.PI * (1 - ease(t, home + 0.87, depart));
  return point;
}

// If an aisle closes after the porter has turned off the pavement, blend
// into the neighbouring lane while both are still heading to the door.
function joinLane(game, route, next, from) {
  if (!next.dock || next.dock.id !== route.dock?.id || next.dock.dz !== 1) return null;
  const start = sampleRunner(route, from);
  if (start.dz < 0.99 || start.z < -0.4 || Math.abs(start.x - next.dock.x) > 1.5) return null;
  const z = next.dock.z - 2.75;
  if (z - start.z < 1.7) return null;
  const i = next.samples.findIndex((a, i, points) => i && a.z > z && points[i - 1].z <= z && a.dz > 0.99);
  if (i < 1) return null;
  const end = next.samples[i];
  const points = route.samples.filter(p => p.length < from);
  let length = from;
  let previous = { ...start, length };
  points.push(previous);
  for (let k = 1; k <= 22; k++) {
    const u = k / 22;
    const x = start.x + (end.x - start.x) * u * u * (3 - 2 * u);
    const pz = start.z + (z - start.z) * u;
    const dx = (end.x - start.x) * 6 * u * (1 - u), dz = z - start.z;
    const inv = 1 / Math.hypot(dx, dz);
    length += Math.hypot(x - previous.x, pz - previous.z);
    previous = { x, z: pz, dx: dx * inv, dz: dz * inv, length };
    points.push(previous);
  }
  for (const p of next.samples.slice(i)) {
    length += Math.hypot(p.x - previous.x, p.z - previous.z);
    points.push({ ...p, length });
    previous = p;
  }
  const result = { ...next, length, samples: points, cells: corridor(points), cargo: corridor(points, next.reach) };
  return runnerRouteValid(game, result) ? result : null;
}

// A renovation can change the preferred entrance even when the lane in
// use is still clear. Preserve that trip, or use a new approach if it
// shares the porter's current position and does not demand a sprint.
export function reviseApproach(game, route, next, t, timing) {
  if (!route || !timing || t >= timing.depart + 6.44) return next;
  if (runnerRouteValid(game, route)) return route;
  const here = runnerPose(route, t, timing);
  const samePose = alt => Math.hypot(alt.x - here.x, alt.z - here.z) < 0.012 && Math.cos(alt.yaw - here.yaw) > 0.999;
  const original = (timing.arrive - timing.outbound - 0.36) * 1.4;
  const maxLength = original * 1.9 / 1.62;
  if (next && next.length <= maxLength) {
    const other = runnerPose(next, t, timing);
    if (samePose(other)) return next;
    if (next.dock && next.dock.id === route.dock?.id && t >= timing.arrive && t <= timing.leave &&
        Math.hypot(other.x - here.x, other.z - here.z) <= 0.08) return next;
    const from = distanceAt(t, timing.outbound, timing.arrive, original);
    if (t < timing.arrive && original - from > 0.8 && next.length > original) {
      const joined = joinLane(game, route, next, from);
      const choice = joined ?? next;
      const ramp = 0.5;
      const scale = (choice.length - original) / (original - from - ramp / 2);
      const detour = { ...choice, diversion: { original, from, scale, ramp } };
      if (choice.length <= maxLength && scale <= 0.4 && samePose(runnerPose(detour, t, timing))) return detour;
    }
  }
  // Stand short of the first newly blocked tile. No drawer on a shortened
  // trip. Keep the empty case for the return as at a narrow entrance.
  const obstacles = game.objects.filter(o => !o.parentId && (route.cells.has(cell(o.x, o.z)) ||
    (bulky(o) && route.cargo.has(cell(o.x, o.z)))));
  let length = route.length;
  const p = {};
  for (let d = 0.04; obstacles.length && d < length; d += 0.04) {
    sampleRunner(route, d, p);
    if (obstacles.some(o => Math.max(0, Math.abs(p.x - o.x - 0.5) - 0.5) ** 2 +
        Math.max(0, Math.abs(p.z - o.z - 0.5) - 0.5) ** 2 < 0.6 ** 2)) length = d - 0.04;
  }
  length = Math.max(0.6, length);
  const to = sampleRunner(route, length);
  const samples = route.samples.filter(p => p.length < length);
  samples.push({ ...to, length });
  return { ...route, samples, length, diversion: null, dock: null, to, cells: corridor(samples), cargo: corridor(samples, route.reach) };
}

export function bayCycle(t, timing, declined) {
  if (!timing) return { open: 0, extend: 0 };
  const { park, pickup, home, depart } = timing;
  const out = ease(t, park + 0.05, park + 0.56) - ease(t, pickup + 0.88, pickup + 1.37);
  const tray = ease(t, park + 0.59, pickup - 0.15) - ease(t, pickup + 0.42, pickup + 0.81);
  if (!declined) return { open: out, extend: tray };
  return {
    open: out + ease(t, home - 1.25, home - 0.62) - ease(t, home + 1.28, depart - 0.11),
    extend: tray + ease(t, home - 0.58, home - 0.09) - ease(t, home + 0.84, home + 1.26),
  };
}
