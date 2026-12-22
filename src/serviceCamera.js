import * as THREE from 'three';
import { RECIPES } from './catalog.js';

const duration = new Map(RECIPES.map(r => [r.id, r.cookTime]));
const names = new Map(RECIPES.map(r => [r.id, r.name]));
const { clamp, smoothstep } = THREE.MathUtils;
const mix = THREE.MathUtils.lerp;
const pi = Math.PI;
const serviceJobs = {
  'machine-collect': 'Clearing the table', 'dish-collect': 'Clearing the table',
  'machine-load': 'Loading the rack', 'machine-unload': 'Unloading the rack',
  'dish-wash': 'At the sink', 'dish-to-sink': 'Back to the sink',
  'machine-return': 'Restocking dishes', 'dish-return': 'Restocking dishes',
  cleaning: 'Tending the room',
};

// A story belongs to a diner, an employee or a delivery. A guest's ticket
// can outlive several staff assignments. Never advance the service clock
// or invent a meal to keep a camera position occupied.
export function serviceStories(game, visit) {
  const stories = [];
  const tables = game.objects.filter(o => o.type === 'table');
  for (const guest of game.guests) {
    const table = tables.find(o => o.id === guest.tableId);
    if (!table) continue;
    const order = game.orders.find(o => o.guestId === guest.id);
    const server = game.staff.find(s => s.guestId === guest.id && !s.blocked);
    const chef = order && game.staff.find(s => s.orderId === order.id && s.task === 'cooking' && !s.blocked);
    const place = 'Table ' + (tables.indexOf(table) + 1);
    const plate = names.get(order?.recipeId || guest.mealRecipeId);
    const story = { id: guest.id, guest, table, order, server, chef, place };
    const add = (kind, score, actor, kicker, caption, subject) =>
      stories.push({ ...story, kind, score, actor, kicker, caption, subject });
    if (guest.state === 'arriving') {
      const entrance = game.objects.find(o => o.type === 'door' &&
        (guest.path.some(p => p.x === o.x && p.z === o.z) || Math.hypot(o.x - guest.x, o.z - guest.z) < 3.3));
      add('entry', 40, guest, 'Arrival', guest.name + ' · ' + place, entrance);
    }
    else if (guest.state === 'waiting') {
      if (server) add('order', 72, server, place, server.name + ' takes the order');
      else add('order', 27, guest, place, 'Reading the menu');
    } else if (guest.state === 'eating') {
      add('dine', guest.timer < 3.8 ? 76 : 19, guest, place, plate || 'At the table');
    } else if (guest.state === 'ordered' && order) {
      const source = game.objects.find(o => o.id === order.sourceId);
      if (server?.task === 'serving') add('carry', 104, server, server.name + ' · ' + place, plate, source);
      else if (server?.task === 'pickup' && source) add('pickup', 93, server, server.name + ' · Ready to serve', plate, source);
      else if (chef) {
        const station = game.objects.find(o => o.id === chef.taskTarget);
        if (station) add('cook', chef.path.length ? 56 : 81, chef, 'Chef ' + chef.name + ' · ' + place, plate, station);
      } else if (order.state === 'ready' && source) add('ready', 48, null, place + ' · Ready to serve', plate, source);
      else add('wait', 15, guest, place + ' · Ordered', plate);
    }
  }
  for (const actor of game.staff) {
    const caption = serviceJobs[actor.task];
    if (!caption || actor.blocked) continue;
    const subject = game.objects.find(o => o.id === actor.taskTarget);
    const fixed = subject && !actor.path.length;
    stories.push({ id: actor.id, actor, subject, kind: fixed ? 'station' : 'staff',
      score: actor.task === 'dish-wash' ? 82 : fixed ? 63 : 44, kicker: actor.name, caption });
  }
  if (visit?.timing && visit.route) {
    const { t, timing, accepted } = visit;
    const { park, outbound, arrive, leave, home, depart } = timing;
    if (t >= park - 6.44 && t < depart + 6.44) {
      const loading = t > park - 1.2 && t < outbound + 0.22;
      const back = visit.returning && t >= home - 0.92 && t <= depart;
      const door = t >= arrive - 1.19 && t < leave + 0.59;
      const kind = door ? 'door' : loading || back ? 'van' : 'street';
      const caption = t < park - 1.2 ? 'Meeting the van' : loading ? 'Collecting produce'
        : t < 0 ? 'Bringing in supplies' : door ? accepted ? 'Delivery accepted' : 'Delivery declined'
          : !accepted && t < depart ? 'Returning the goods' : 'Back to the boulevard';
      stories.push({ id: 'delivery', kind, score: door || back || loading ? 157 : t < 0 ? 67 : 32,
        kicker: 'Nico · Receiving', caption });
    }
  }
  if (!stories.length) {
    const actor = game.staff.find(s => s.task !== 'idle') || game.staff[0];
    stories.push({ id: 'room', kind: 'room', actor, score: 0, kicker: game.name,
      caption: game.open ? game.guests.length ? 'In the dining room' : 'Ready for guests' : 'Between services' });
  }
  return stories.sort((a, b) => b.score - a.score);
}

// Prefer following a single meal through a transfer. If an order stalls,
// give another table or the wash station a turn in the foreground.
export function chooseStory(choices, previous, manual, age) {
  const first = choices[0];
  const current = choices.find(s => s.id === previous);
  if (!current) return first;
  if (manual || current === first) return current;
  if (age < 1.7 && first.score < 140) return current;
  if (current.kind === 'dine' && current.guest.timer < 3.8 && first.score < 140) return current;
  if (current.score >= 56 && current.id !== 'delivery' && age < 24 && first.score < 140) return current;
  if (current.id === 'delivery' && current.score >= 60) return current;
  return first;
}

const align = (x, z) => Math.atan2(x, z);
const at = object => ({ x: object.x + 0.5, z: object.z + 0.5 });
const shot = (key, x, y, z, yaw, radius, lift, fov = 36) => ({ key, x, y, z, yaw, radius, lift, fov });
const angleTo = (from, to) => align(to.x - from.x, to.z - from.z);
const between = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Layouts use metres. Radius is the horizontal lens distance. Lift is
// measured relative to the optical target, independent of its height.
export function compose(story, position, visit) {
  const { id, kind, table, guest, actor, subject } = story;
  const p = actor && position(actor);
  const diner = guest && position(guest);
  const dest = subject && at(subject);
  const key = id + '/' + kind;
  if (kind === 'room') {
    if (!p) return shot(key, 12, 0.3, 12, -0.53, 14, 11, 47);
    return shot(key, mix(p.x, 12, 0.42), 1.25, p.z - 0.14, 0.55, 4.85, 0.88, 39);
  }
  if (kind === 'entry') {
    // Wait just inside the vestibule, then draw back with the arriving diner.
    const side = subject?.rotation % 180;
    const dx = side ? Math.sign(table.x - subject.x) : 0;
    const dz = side ? 0 : subject ? Math.sign(table.z - subject.z) : 1;
    const along = dest ? (diner.x - dest.x) * dx + (diner.z - dest.z) * dz : 4.2;
    const dolly = smoothstep(along, 0, 4.2);
    const hold = Math.max(0, 0.42 - along);
    return shot(key, diner.x + dx * hold - 0.075 * dz, 1.15, diner.z + dz * hold + 0.075 * dx,
      align(dx, dz) - 0.1 - 0.22 * dolly, 3.28 - dolly * 0.51, 0.59, 38);
  }
  if (kind === 'order' || kind === 'dine' || kind === 'wait') {
    const centre = at(table);
    // Base the sight line on the booked chair and the server's destination.
    // Tracking the guest's hips here would whip the camera round as they sit.
    const seat = at(guest);
    const forward = angleTo(seat, centre);
    const face = kind === 'order';
    const anchor = face ? { x: seat.x + Math.sin(forward) * 0.105, z: seat.z + Math.cos(forward) * 0.105 } : diner;
    const scale = face ? 0.28 : 0.36;
    const x = mix(anchor.x, centre.x, scale), z = mix(anchor.z, centre.z, scale);
    const aside = story.server && face ? 0.35 : 0;
    const stop = story.server?.path.at(-1) || story.server;
    const side = !aside || Math.sin(angleTo(seat, at(stop)) - forward) > 0 ? 1 : -1;
    return shot(key, x + Math.cos(forward) * aside * side, face ? 1.26 : 1.13,
      z - Math.sin(forward) * aside * side, forward - (face ? 0.32 : 0.81) * side,
      face ? 2.72 : 2.06, face ? 0.73 : 0.48, face ? 35 : 32);
  }
  if (kind === 'cook' || kind === 'pickup' || kind === 'ready' || kind === 'station') {
    const waiting = kind === 'pickup' || kind === 'ready';
    const spot = actor?.path.at(-1);
    const worker = spot ? at(spot) : p || { x: dest.x, z: dest.z + 1 };
    const facing = angleTo(dest, worker);
    // A wide talk shot, a dedicated detail of the cook's hands and then
    // the angle over the pass. The next person steps into the pickup lane.
    if (kind === 'cook' && !spot && story.order.progress > duration.get(story.order.recipeId) * 0.638) {
      return shot(key + '/finish', mix(dest.x, worker.x, 0.21), subject.type === 'fryer' ? 1.35 : 1.146,
        mix(dest.z, worker.z, 0.21), facing + 1.17, 1.23, 0.99, 31);
    }
    if (waiting) {
      return shot(key, mix(dest.x, worker.x, 0.49), 1.31, mix(dest.z, worker.z, 0.49), facing + 2.22,
        1.54, 1.19, 42);
    }
    return shot(key, mix(dest.x, worker.x, 0.43), 1.32,
      mix(dest.z, worker.z, 0.43), facing + 1.09, 2.55, 0.86, 36);
  }
  if (kind === 'carry') {
    const amount = 1 - smoothstep(between(p, diner), 1.03, 3.23);
    const centre = at(table);
    return shot(key, mix(p.x, mix(diner.x, centre.x, 0.32), 0.54 * amount), 1.22 - amount * 0.06,
      mix(p.z, diner.z, amount * 0.42), angleTo(diner, centre) + 1.66 - amount * 0.86,
      mix(2.08, 2.56, amount), mix(1.08, 0.91, amount), mix(44, 38, amount));
  }
  if (kind === 'staff') {
    const tip = dest ? angleTo(p, dest) : 0;
    return shot(key, p.x, 1.13, p.z, tip - 0.83, 3.12, 0.91, 38);
  }
  const runner = position(null);
  if (kind === 'door') {
    const target = visit.route.to;
    const yaw = align(target.dx, target.dz);
    return shot(key, target.x + target.dx * 0.23, 1.23, target.z + target.dz * 0.23, yaw + 2.12, 2.22, 0.49, 34);
  }
  if (kind === 'van') return shot(key, 4.65, 1.24, -2.89, 0.855, 2.31, 0.82, 35);
  return shot(key, runner.x, 1.05, runner.z, visit.t < 0 ? 0.89 : -1.13, 3.44, 0.84, 40);
}

const solids = {
  wall: [2.8, 0.5, 0.14], window: [2.8, 0.5, 0.14], door: [2.8, 0.5, 0.14],
  shelf: [1.8], bigshelf: [1.9], plant: [1.55, 0.33], fridge: [1.95], dishwasher: [1.79],
  lamp: [1.66, 0.2], table: [0.92], counter: [1], stove: [1.06], prep: [1], sink: [1.05],
  fryer: [1.34, 0.29], chair: [1, 0.24], flowerbox: [0.9], bin: [0.92, 0.32], toilet: [0.93],
};

export function obstacles(game) {
  const result = [];
  for (const item of game.objects) {
    if (!solids[item.type]) continue;
    const [y, width = 0.45, depth = width] = solids[item.type];
    const side = item.rotation % 180 !== 0;
    const dx = side ? depth : width, dz = side ? width : depth;
    result.push({ id: item.id, x: item.x + 0.5, z: item.z + 0.5, y, dx, dz, wall: width !== depth });
  }
  return result;
}

// Test a finite segment, including the space occupied by the lens. Checking
// once at a cut avoids chasing the faces of passing guests on every frame.
function barrier(s, yaw, box) {
  const x = Math.sin(yaw) * s.radius, z = Math.cos(yaw) * s.radius;
  const rx = box.x - s.x, rz = box.z - s.z;
  if (Math.abs(rx - x * 0.5) > Math.abs(x) * 0.5 + box.dx + 0.08 ||
      Math.abs(rz - z * 0.5) > Math.abs(z) * 0.5 + box.dz + 0.08) return false;
  const ax = (rx - box.dx - 0.08) / (x || 1e-8), bx = (rx + box.dx + 0.08) / (x || 1e-8);
  const az = (rz - box.dz - 0.08) / (z || 1e-8), bz = (rz + box.dz + 0.08) / (z || 1e-8);
  const a = Math.max(0.08, Math.min(ax, bx), Math.min(az, bz));
  return a <= Math.min(1.05, Math.max(ax, bx), Math.max(az, bz)) && s.y + a * s.lift < box.y + 0.12 ? a : 0;
}

const turns = [0, 0.35, -0.35, 0.72, -0.72, 1.12, -1.12, 1.57, -1.57, 2.17, -2.17, 2.76, -2.76, pi];
// A busser may be clear at the cut but walk between the dish and the
// diner a moment later. Sweep the already planned aisle, including the
// remainder of the current interpolated step. Nothing steers the actor.
function projectWalk(person, from, routes) {
  if (!person?.path?.length || person.blocked || person.exitBlocked) return;
  let left = 2.6, x = from.x, z = from.z;
  for (let i = -1; i < person.path.length && left > 0; ++i) {
    const next = i < 0 ? person : person.path[i];
    const dx = next.x + 0.5 - x, dz = next.z + 0.5 - z;
    const span = Math.hypot(dx, dz);
    if (span < 0.01) continue;
    const k = 0.5 * Math.min(1, left / span);
    routes.push({ x: x + k * dx, z: z + k * dz, y: 1.87,
      dx: 0.23 + k * Math.abs(dx), dz: 0.23 + k * Math.abs(dz) });
    x = next.x + 0.5; z = next.z + 0.5;
    left -= span;
  }
}

export function clearance(s, blocks, people, story, visit) {
  let best = Infinity, turn = 0;
  const around = [], routes = [];
  const table = story.kind === 'dine' || story.kind === 'wait';
  for (const [id, model] of people) {
    if (id === story.actor?.id || id === story.guest?.id) continue;
    const { x, z } = model.position;
    const distance = Math.hypot(s.x - x, s.z - z);
    if (distance <= s.radius + 3) projectWalk(model.userData.data, model.position, routes);
    if (distance <= s.radius + 0.4) {
      around.push({ x, z, y: model.userData.frame?.seated ? 1.42 : 1.92, dx: 0.24, dz: 0.24 });
    }
  }
  if (visit?.truck) around.push({ x: visit.truck.x, z: visit.truck.z, y: 2.3, dx: 2.18, dz: 0.89 });
  for (const angle of turns) {
    const yaw = s.yaw + angle;
    // The reverse three-quarter view also leaves the food and face
    // side by side. Looking down the table centreline stacks them.
    let cost = table ? Math.min(Math.abs(angle), 0.32 + Math.abs(angle - 1.62)) : Math.abs(angle);
    for (const box of blocks) {
      if (story.subject?.id === box.id || story.table?.id === box.id) continue;
      if (barrier(s, yaw, box)) cost += box.wall ? 24 : 7;
    }
    for (const box of around) if (barrier(s, yaw, box)) cost += 5;
    if (routes.some(box => barrier(s, yaw, box))) cost += 3.4;
    if (cost < best) { best = cost; turn = angle; }
    if (!cost) break;
  }
  return turn;
}

export function serviceCamera(onChange) {
  const camera = new THREE.PerspectiveCamera(36, 1, 0.041, 112);
  const focus = new THREE.Vector3();
  let key, story, storyStart, cutTime, last, lastTick, turn = 0, label, prior;
  let active = false, locked = false, blocks = [], choices = [], future;
  let orbit = 0, elevation = 0, zoom = 1;
  const aim = new THREE.Vector3();
  function publish() {
    const current = active && story ? story.kicker + '|' + story.caption + '|' + locked + '|' + choices.length : '';
    if (current === label) return;
    label = current;
    onChange?.(active, story, locked, choices.length);
  }
  function toggle(enabled) {
    if (enabled === active) return;
    active = enabled;
    story = future = key = lastTick = last = null;
    locked = false;
    choices = [];
    if (!enabled) { label = null; publish(); }
  }
  function inspect(id) {
    if (!active) return;
    const index = choices.findIndex(s => s.id === story?.id);
    const next = id ? choices.find(s => s.id === id || s.actor?.id === id) : choices[(index + 1) % choices.length];
    if (next) {
      future = next.id;
      lastTick = null;
      key = null;
    }
  }
  function pin() {
    locked = !locked;
    publish();
  }
  function sample(game, visit, people, courier, aspect) {
    const now = game.elapsed + game.accumulator;
    if (lastTick !== game.elapsed || future) {
      choices = serviceStories(game, visit);
      const next = (future && choices.find(c => c.id === future)) ||
        chooseStory(choices, story?.id, locked, now - storyStart);
      if (story?.id !== next.id) {
        storyStart = now;
        if (!future) locked = false;
      }
      // Keep the doorway's axis through the turn into the seating aisle,
      // even when the path no longer contains the entrance tile.
      if (story?.id === next.id && next.kind === 'entry' && story.kind === 'entry' && story.subject) {
        next.subject = story.subject;
      }
      story = next;
      lastTick = game.elapsed;
      future = null;
      publish();
    }
    const pose = actor => actor ? people.get(actor.id)?.position || at(actor) : courier.position;
    let s = compose(story, pose, visit);
    // Keep the lens in place for the assignment tick and the turn away
    // from a pass. A single frame of a different shot reads as a flash.
    if (key === story.id + '/order' && story.kind === 'wait' && now - story.order.createdAt < 1) s = prior;
    if (key === story.id + '/pickup' && story.kind === 'carry' && story.subject &&
        between(pose(story.actor), at(story.subject)) < 1.31) s = prior;
    if (key === story.id + '/carry' && story.kind === 'dine' && story.guest.timer + game.accumulator < 0.55) s = prior;
    prior = s;
    const cut = s.key !== key;
    if (cut) {
      key = s.key;
      cutTime = now;
      orbit = elevation = 0;
      zoom = 1;
      turn = clearance(s, blocks, people, story, visit);
    }
    const dt = clamp(now - (last ?? now), 0, 0.5);
    const k = cut || dt > 0.35 ? 1 : 1 - Math.exp(-dt * 9);
    const age = Math.max(0, now - cutTime);
    const yaw = s.yaw + turn + orbit;
    const radius = s.radius * zoom * (1 - 0.053 * smoothstep(age, 0, 6));
    aim.set(s.x, s.y, s.z);
    focus.lerp(aim, k);
    // Shorten the camera arm before a manual orbit passes through a wall.
    // Preserve framing with a wider field while there is still room for it.
    const wide = story.kind === 'room' && !story.actor;
    const lift = wide ? s.lift : Math.min(2.6 - focus.y, s.lift * zoom + elevation);
    let limit = 1;
    if (orbit || zoom > 1 || elevation || story.kind === 'staff') {
      const next = { x: focus.x, y: focus.y, z: focus.z, radius, lift };
      for (const box of blocks) {
        if (story.subject?.id === box.id || story.table?.id === box.id) continue;
        const hit = barrier(next, yaw, box);
        if (hit > 0) limit = Math.min(limit, Math.max(0.17, hit - 0.018));
      }
    }
    camera.position.set(focus.x + Math.sin(yaw) * radius * limit,
      focus.y + lift * limit, focus.z + Math.cos(yaw) * radius * limit);
    camera.lookAt(focus);
    const fov = Math.min(68, s.fov * Math.max(1, 1.42 / aspect) / limit);
    if (camera.aspect !== aspect || camera.fov !== fov) {
      camera.aspect = aspect;
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    last = now;
    return camera;
  }
  return {
    get active() { return active; },
    get story() { return story; },
    camera, focus, toggle, inspect, pin, sample,
    layout(game) { blocks = obstacles(game); lastTick = null; key = null; },
    orbit(dx, dy) { orbit += dx; elevation = clamp(elevation + dy, -0.82, 1.36); },
    zoom(delta) { zoom = clamp(zoom * Math.exp(-delta), 0.54, 1.62); },
  };
}
