import { MathUtils, Quaternion, Vector3 } from 'three';
import { WASH_SECONDS } from './engine.js';
import { panPlacement } from './kitchen.js';

const { smoothstep: smooth, clamp } = MathUtils;
const angleGap = (to, from) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

// Sample the last fixed step in display time. Keep two *positions*, never
// references to a mutable actor. Edits and new saves reconcile immediately.
export function sampleRoute(track, actor, elapsed, reset = false) {
  const x = actor.x + 0.5, z = actor.z + 0.5;
  const inTransit = Boolean(actor.path?.length && !actor.blocked && !actor.exitBlocked);
  if (!track || reset || elapsed < track.time || elapsed > track.time + 0.5 ||
      (elapsed === track.time && (x !== track.x || z !== track.z))) {
    return { x, z, fromX: x, fromZ: z, time: elapsed, span: 0, inTransit };
  }
  track.inTransit = inTransit;
  if (elapsed !== track.time) {
    track.fromX = track.x; track.fromZ = track.z;
    track.span = elapsed - track.time;
    track.time = elapsed; track.x = x; track.z = z;
  }
  return track;
}

export function sampleStride(track, remainder, out, plan) {
  const t = track.span ? clamp(remainder / track.span, 0, 1) : 1;
  const dx = track.x - track.fromX, dz = track.z - track.fromZ;
  out.x = track.fromX + dx * t; out.z = track.fromZ + dz * t;
  const distance = Math.hypot(dx, dz);
  out.moving = distance > 0.0001;
  out.inTransit = track.inTransit;
  out.reaching = plan?.look?.type === 'table' ? plan.dish : null;
  out.legX = dx; out.legZ = dz;
  out.endX = track.x; out.endZ = track.z;
  out.dx = distance ? dx / distance : 0;
  out.dz = distance ? dz / distance : 0;
  out.offsetX = 0; out.offsetZ = 0;
  return out;
}

// Opposite traffic in a single-tile aisle shares the lane. Move right in
// each actor's local frame, easing in and out over an approach of one metre.
export function passOnRight(a, b) {
  const x = a.x - b.x, z = a.z - b.z, d2 = x * x + z * z;
  if (d2 > 1.1 ** 2) return;
  if (!a.moving && !b.moving) {
    // If a pass stalls at a counter, only a person still in transit can
    // step back. Keep the person at work within reach of their station.
    if (!a.inTransit && !b.inTransit) return;
    if (d2 >= 0.25 || d2 < 1e-8) return;
    const d = Math.sqrt(d2);
    const n = (0.5 - d) / d * (a.inTransit && b.inTransit ? 0.5 : 1);
    if (a.inTransit) { a.offsetX += x * n; a.offsetZ += z * n; }
    if (b.inTransit) { b.offsetX -= x * n; b.offsetZ -= z * n; }
    return;
  }
  const dot = a.dx * b.dx + a.dz * b.dz;
  if (a.moving && b.moving && dot > -0.4) {
    // Two walkers crossing an aisle can each take half a sidestep.
    // Preserve the approach to a seat or a handoff.
    if (!a.inTransit || !b.inTransit || dot > 0.65 || d2 >= 1) return;
    // Only yield when this pair of actual leg segments intersects the
    // clearance radius. Extrapolating through the next turn causes swerves.
    const dx = a.legX - b.legX, dz = a.legZ - b.legZ, span2 = dx * dx + dz * dz;
    if (span2 < 1e-8) return;
    const ex = a.endX - b.endX, ez = a.endZ - b.endZ;
    const t = clamp((ex * dx + ez * dz) / span2, 0, 1);
    if ((ex - t * dx) ** 2 + (ez - t * dz) ** 2 >= 0.36 ** 2) return;
    const d = Math.sqrt(d2), span = Math.sqrt(span2);
    const nx = dz / span, nz = -dx / span, gap = ex * nx + ez * nz;
    const n = 0.5 * (0.5 - Math.abs(gap)) * smooth(1 - d, 0, 0.7) * (gap < -1e-6 ? -1 : 1);
    a.offsetX += nx * n; a.offsetZ += nz * n;
    b.offsetX -= nx * n; b.offsetZ -= nz * n;
    return;
  }
  const vx = -x, vz = -z, distance = Math.hypot(x, z);
  const lateral = a.moving ? a.dz * vx - a.dx * vz : b.dx * vz - b.dz * vx;
  if (Math.abs(lateral) > 0.55) return;
  const amount = smooth(1.1 - distance, 0, 0.83) * (1 - Math.abs(lateral) / 0.55);
  // Walk behind someone leaning over a table. The approach begins
  // while the staff member still has both feet in the middle of the aisle.
  const hand = !a.moving ? a.reaching : !b.moving ? b.reaching : null;
  const lean = !hand ? 0 : a.moving
    ? a.dz * (hand.x - b.x) - a.dx * (hand.z - b.z)
    : b.dz * (hand.x - a.x) - b.dx * (hand.z - a.z);
  const side = Math.abs(lateral) < 0.15 && Math.abs(lean) > 0.36 ? lean : lateral;
  const offset = (a.moving && b.moving ? 0.27 : 0.36) * amount * (side > 0.05 ? -1 : 1);
  for (const person of [a, b]) {
    if (!person.moving) continue;
    person.offsetX += offset * person.dz;
    person.offsetZ -= offset * person.dx;
  }
}



// This is a view of the service ledger. Never decide who owns a table or a
// plate here. Project the point used by both the resting dish and the wrist.
export function placeSetting(seat, table, out = new Vector3()) {
  return out.set(0.27 * (seat.x - table.x), 0.845, 0.27 * (seat.z - table.z));
}

// The fixed tick that crosses 46% of a sandwich lift takes the next bite.
// A 13–22 second meal has 4–6 lifts. At a 250 ms tick the change falls
// inside the 45–56% mouth hold, even when rendering between engine ticks.
export function mealCycle(guest) {
  const duration = Math.max(1, guest.mealTime || 15);
  const burger = guest.mealRecipeId === 'burger';
  const count = Math.max(1, Math.round(duration / 3.65));
  const cycles = burger ? clamp(count, 4, 7) : count;
  const interval = duration / cycles;
  const completed = Math.min(cycles, Math.floor(guest.timer / interval));
  const portion = Math.ceil(3 * (cycles - completed) / cycles);
  const meal = { interval, portion, duration, recipe: guest.mealRecipeId };
  if (burger) {
    meal.totalBites = cycles;
    meal.bites = clamp(Math.floor(guest.timer / interval + 0.54), 0, cycles);
  }
  return meal;
}

const facingDiner = new Quaternion(0, 1, 0, 0);
const centre = new Vector3(), held = new Vector3();

// The loose part lives in the world layer so the plate can stay batched.
// Table ownership begins before the diner has finished withdrawing their
// hands. Keep the bun centred on its ceramic base until the actual lift.
export function placeSandwich(meal, plate, diner) {
  const { bite, sandwich } = diner.userData.motion;
  meal.quaternion.copy(diner.quaternion);
  if (diner.userData.motion.hold) meal.quaternion.multiply(diner.userData.motion.hold.tilt);
  meal.quaternion.multiply(facingDiner);
  const scale = meal.scale.x;
  const middle = meal.geometry.boundingBox.getCenter(centre);
  plate.getWorldPosition(meal.position);
  meal.position.y += middle.y * scale;
  if (bite > 0 && sandwich) {
    diner.localToWorld(held.copy(sandwich));
    meal.position.copy(held);
  }
  meal.position.sub(middle.multiplyScalar(scale).applyQuaternion(meal.quaternion));
}

// A person off duty for a moment still watches the room. Visits and
// colleagues give the eyes a real subject without reserving work or
// drawing from the engine's random stream.
function watchRoom(game, actor, findObject) {
  const p = actor.priorities;
  if (!p) return null;
  let choice, best = -Infinity;
  function notice(other, interest) {
    if (!other || other === actor) return;
    const d = Math.hypot(other.x - actor.x, other.z - actor.z);
    if (d < 0.2 || d > 10) return;
    const score = interest - d * 0.37;
    if (score > best) { best = score; choice = other; }
  }
  if (p.serving !== 'off') {
    for (const guest of game.guests) {
      notice(guest, guest.state === 'waiting' ? 9 : guest.state === 'arriving' ? 7 : guest.state === 'ordered' ? 4 : 2);
    }
    for (const order of game.orders) {
      if (order.state === 'ready' || order.state === 'cooking') notice(findObject(order.sourceId), order.state === 'ready' ? 10 : 6);
    }
  }
  if (p.cooking !== 'off') {
    for (const order of game.orders) {
      if (order.state === 'ready') notice(findObject(order.sourceId), 7);
    }
    for (const guest of game.guests) if (guest.state === 'waiting' || guest.state === 'ordered') notice(guest, 5);
  }
  if (p.dishwashing !== 'off') {
    for (const guest of game.guests) if (guest.state === 'eating') {
      notice(guest, 3 + 4 * guest.timer / Math.max(1, guest.mealTime));
    }
    for (const unit of game.supplies?.ware ?? []) {
      if (unit.state === 'dirty') notice(findObject(unit.locationId), 9);
      if (unit.state === 'rackWashing') notice(findObject(unit.dishwasherId), 7);
    }
  }
  for (const worker of game.staff) notice(worker, worker.task === 'idle' ? 0.3 : 2.6);
  return choice;
}

// The order takes 1.5 seconds including the last approach step. Alternate
// the guest's request and the server's acknowledgment on this common clock.
export function exchange(timer, server) {
  const pulse = (start, peak, end) => smooth(timer, start, peak) - smooth(timer, peak, end);
  const words = server ? 0.28 * pulse(0.285, 0.364, 0.474) + 0.39 * pulse(1.206, 1.28, 1.357)
      + 0.27 * pulse(1.331, 1.39, 1.478)
    : 0.44 * pulse(0.507, 0.6, 0.733) + 0.28 * pulse(0.698, 0.743, 0.842)
      + 0.58 * pulse(0.852, 0.964, 1.08) + 0.26 * pulse(1.055, 1.105, 1.189);
  const nod = server ? pulse(1.178, 1.303, 1.49) : pulse(0.475, 0.675, 0.956);
  const attention = smooth(timer, 0.21, 0.48) - smooth(timer, 1.33, 1.52);
  return { words, nod, attention, server };
}

export function servicePlan(game, actor, findObject, findWare) {
  const plan = { action: '', seated: false, tableDistance: 1 };
  const atRest = !actor.path.length && !actor.blocked;
  const guest = actor.guestId && game.guests.find(g => g.id === actor.guestId);
  const order = actor.orderId && game.orders.find(o => o.id === actor.orderId);
  if (!actor.role) {
    const table = findObject(actor.tableId), chair = findObject(actor.seatId);
    if (!table || !chair) return plan;
    const fx = table.x - chair.x, fz = table.z - chair.z;
    let side = 1;
    const walkable = direction => {
      const x = chair.x + direction * fz, z = chair.z - direction * fx;
      return !game.objects.some(o => o.x === x && o.z === z && !['door', 'painting', 'clock'].includes(o.type));
    };
    if (!walkable(1) && walkable(-1)) side = -1;
    plan.seat = { x: chair.x + 0.5, z: chair.z + 0.5, fx, fz, side };
    if ((actor.state === 'leaving' || actor.state === 'toilet') && actor.timer < 0.75) {
      // Back out on the free shoulder when a busser has already
      // stepped up to lift the dish on the other side of this chair.
      const busser = game.staff.find(s => (s.task === 'dish-collect' || s.task === 'machine-collect') &&
        s.taskTarget === table.id && !s.path.length && !s.blocked && Math.abs(s.x - chair.x) + Math.abs(s.z - chair.z) === 1);
      if (busser) {
        const exit = (busser.z - chair.z) * fx - (busser.x - chair.x) * fz;
        const x = chair.x + exit * fz, z = chair.z - exit * fx;
        const occupied = p => Math.abs(p.x - x) + Math.abs(p.z - z) < 0.75;
        if (exit && walkable(exit) && !game.staff.some(occupied) && !game.guests.some(occupied)) plan.seat.exit = exit;
      }
    }
    if (!['waiting', 'ordered', 'eating'].includes(actor.state)) return plan;
    plan.seated = true;
    plan.look = table;
    plan.tableDistance = Math.hypot(table.x - actor.x, table.z - actor.z);
    if (actor.state === 'waiting') plan.action = 'menu';
    if (actor.state === 'eating') {
      plan.action = !actor.mealRecipeId ? '' : actor.mealRecipeId === 'burger' ? 'sandwich' : 'eat';
      plan.meal = mealCycle(actor);
    }
    plan.waiter = game.staff.find(s => s.guestId === actor.id && !s.path.length && !s.blocked);
    if (plan.waiter?.task === 'serving') plan.action = 'accept';
    if (plan.waiter?.task === 'taking-order') plan.exchange = plan.waiter;
    return plan;
  }
  if (!atRest || actor.task === 'idle') {
    if (actor.task === 'idle' && atRest) plan.watch = watchRoom(game, actor, findObject);
    // Start turning the head and shoulders on approach. The path remains the
    // engine's. A server can see where to put a plate before reaching a seat.
    if (actor.path.length && !actor.blocked) {
      const ahead = actor.path.at(-1);
      const goal = actor.task === 'serving' ? guest && findObject(guest.tableId)
        : actor.task === 'taking-order' ? guest
        : findObject(actor.task === 'pickup' ? order?.sourceId : actor.taskTarget);
      if (goal) {
        const p = actor.task === 'serving' ? placeSetting(guest, goal) : { x: 0, z: 0 };
        plan.arrival = {
          x: ahead.x + 0.5, z: ahead.z + 0.5,
          yaw: Math.atan2(goal.x + p.x - ahead.x, goal.z + p.z - ahead.z) - (actor.task === 'serving' ? 0.33 : 0),
        };
      }
    }
    return plan;
  }
  const destination = findObject(actor.task === 'pickup' ? order?.sourceId : actor.taskTarget);
  plan.look = destination;
  switch (actor.task) {
    case 'cooking':
      if (order?.state === 'cooking') {
        plan.action = destination?.type === 'fryer' ? 'fry' : ['stove', 'oven'].includes(destination?.type) ? 'cook' : 'prep';
        if (destination?.type === 'stove') plan.flip = panPlacement(destination, actor).flip;
      }
      break;
    case 'taking-order':
      plan.look = guest; plan.action = 'write'; plan.exchange = actor;
      break;
    case 'cleaning': plan.action = 'clean'; break;
    case 'dish-wash':
      plan.action = 'wash';
      plan.dish = findWare(actor.wareId);
      plan.vessel = game.supplies.ware.find(w => w.id === actor.wareId)?.type;
      break;
    case 'serving': {
      const table = guest && findObject(guest.tableId);
      if (!table) break;
      const p = placeSetting(guest, table);
      plan.dish = p.add(new Vector3(table.x + 0.5, 0, table.z + 0.5));
      plan.look = table;
      break;
    }
    case 'pickup': case 'dish-collect': case 'machine-collect': case 'machine-unload':
      plan.dish = findWare(actor.wareId);
      break;
    case 'machine-load': case 'machine-return': case 'dish-return': case 'dish-to-sink': case 'meal-dispose':
      if (destination) {
        const dy = destination.type === 'dishwasher' ? 1.01 : 0.945;
        plan.dish = new Vector3(destination.x + 0.5, dy, destination.z + 0.5);
      }
      break;
  }
  if (plan.dish && ['stove', 'table', 'fryer', 'prep'].includes(plan.look?.type)) {
    plan.edgeGrip = game.supplies?.ware.find(w => w.id === actor.wareId)?.type;
  }
  return plan;
}

// A chair occupies a cell. Route to the cell in the engine, then use the
// open shoulder to get around its back. The presentation works entirely in
// the seat's axes. Unreserved chairs stay where the player built them.
export const chairInset = 0.128;

export function approachSeat(u, step, time, reset) {
  const { seat } = u.plan;
  if (!seat) return step;
  const state = u.data.state;
  const { fx, fz } = seat, sx = fz, sz = -fx;
  const dx = u.stride.x - seat.x, dz = u.stride.z - seat.z;
  const x = dx * sx + dz * sz, z = dx * fx + dz * fz;
  const range = Math.hypot(x, z);
  const coming = state === 'arriving', waiting = state === 'waiting';
  const departing = state === 'leaving' || state === 'toilet';
  if (reset) {
    // A save may start inside the pull. The route no longer holds the
    // incoming aisle, so use the open shoulder until a new path arrives.
    u.lane = waiting ? seat.side : null;
    u.exitSide = null; u.backRoute = false;
    u.leaveStanding = waiting && time < 1.46 && u.data.timer + u.data.patience <= 1.25;
  }
  if (departing && (time > 1.34 || u.data.toiletReached)) return step;
  if (range > (departing ? 2.1 : 1.38)) return step;
  if (coming && !u.lane) {
    // Use the last aisle tile even while rounding the bend leading to it.
    const next = u.data.path?.at(-2);
    const from = next ? sx * (next.x + 0.5 - seat.x) + sz * (next.z + 0.5 - seat.z) : x;
    u.lane = Math.abs(from) > 0.48 ? Math.sign(from) : seat.side;
    // If patience expires before the seated scoot could finish, pause
    // beside the chair. Starting a pull here would strand it mid-slide.
    const distance = Math.abs(u.data.x + 0.5 - seat.x) + Math.abs(u.data.z + 0.5 - seat.z);
    u.leaveStanding = u.data.patience <= 1.25 + 0.25 * Math.ceil(distance / 0.45);
  }
  let side = u.lane || seat.side;
  if (departing) {
    // A route can leave through a different shoulder from the arrival.
    const dx = (u.data.path[0]?.x ?? u.data.x) + 0.5 - seat.x;
    const dz = (u.data.path[0]?.z ?? u.data.z) + 0.5 - seat.z;
    if (!u.exitSide) {
      u.backRoute = sx * dx + sz * dz === 0;
      u.exitSide = Math.sign(sx * dx + sz * dz) || seat.exit || side;
    }
    side = u.exitSide;
  }
  const approach = coming || (waiting && time < 1.46);
  const squeeze = 1 - smooth(range, 0.655, 1.365);
  if (u.leaveStanding) {
    const hold = 1 - smooth(range, 0.26, 1.08);
    step.x += (seat.x + sx * u.lane * 0.564 - fx * 0.455 - step.x) * hold;
    step.z += (seat.z + sz * u.lane * 0.564 - fz * 0.455 - step.z) * hold;
    step.heading += angleGap(Math.atan2(fx, fz), step.heading) * (departing ? 1 - smooth(time, 0.12, 0.71) : hold);
    step.seated = false;
    step.service.strideAmount = 1 - 0.32 * (departing ? 1 - smooth(time, 1.12, 1.34) : squeeze);
    step.service.chairSlide = 0;
    step.service.clearSeat = 0.58 * hold;
    step.service.action = '';
    return step;
  }
  // The last stride finishes after the reservation turns into a wait.
  // Keep the chair still until the hand reaches the corner of the rail.
  const phase = coming ? 0 : time;
  const lateralPhase = departing ? smooth(time, 0.128, 0.428)
    : approach ? 1 - smooth(phase, 0.475, 0.813) : 0;
  const push = departing ? smooth(time, 0.733, 0.95) : 0;
  const aisle = side * (0.564 - (u.backRoute ? 0.078 * push : 0)) * lateralPhase;
  const yaw = Math.atan2(fx, fz);
  // Grip the post to draw the chair out, then step round the front.
  // The hips take over for the seated scoot and reverse it on standing.
  const pull = departing ? smooth(time, 0.025, 0.249) * (1 - push)
    : approach ? smooth(phase, 0.06, 0.267) * (1 - smooth(phase, 1.035, 1.445)) : 0;
  const stand = departing ? smooth(time, 0.025, 0.317) : approach ? 1 - smooth(phase, 0.73, 1.145) : 0;
  const slide = 0.197 * pull;
  const offset = chairInset + 0.324 * stand - slide;
  const reach = departing ? smooth(time, 0.336, 0.642)
    : approach ? 1 - smooth(phase, 0.267, 0.525) : 0;
  const corner = departing ? -0.45 + 0.01 * pull : -0.365 - 0.075 * pull - 0.065 * smooth(range, 0.28, 0.8);
  const stance = offset + (corner - offset) * reach;
  const lane = departing ? 1 - smooth(time, 1.001, 1.27) : squeeze;
  // Leave the corner through the open side before turning into traffic.
  const clear = departing ? 1 - smooth(time, 1.045, 1.33) : lane;
  const lateral = x + (aisle - x) * (u.backRoute ? clear : lane);
  const forward = z + (stance - z) * (u.backRoute ? lane : clear);
  step.x = seat.x + sx * lateral + fx * forward + u.stride.offsetX * (1 - lane);
  step.z = seat.z + sz * lateral + fz * forward + u.stride.offsetZ * (1 - lane);
  const align = departing ? 1 - smooth(time, 1.013, 1.3) : squeeze;
  step.heading += angleGap(yaw, step.heading) * align;
  const sitting = step.seated && (!approach || time >= 0.73);
  if (!sitting || (approach && phase < 1.20)) step.service.action = '';
  step.seated = sitting;
  step.tableDistance = 1 - chairInset + slide;
  step.service.chairSlide = slide;
  // Keep the hips on the same clock as the seat, even when paused,
  // reloading a fractional step or advancing a frame at a time.
  if (approach) {
    step.service.sit = clamp((phase - 0.73) * 2.34, 0, 1);
    step.service.balance = 0.365 * smooth(phase, 0.652, 0.892) * (1 - smooth(phase, 0.892, 1.259));
  }
  if (departing) {
    // Transfer weight forwards before the hips leave the cushion. Flexion
    // peaks early in the rise, then the shoulders come back over the feet.
    step.service.balance = 0.313 * smooth(time, 0, 0.16) * (1 - smooth(time, 0.16, 0.393));
    step.service.sit = clamp(1 - (time - 0.065) * 3.27, 0, 1);
    step.service.rising = time < 0.435;
  }
  // Plant the inside foot clear of the rear leg while pushing the rail.
  const plant = departing ? smooth(time, 0.65, 0.795) * (1 - smooth(time, 0.91, 1.09)) : 0;
  if (departing || approach) step.service.strideAmount = 1 - 0.22 * lane - 0.61 * plant;
  step.service.clearSeat = departing ? 1 - smooth(time, 0.31, 0.51)
    : approach ? smooth(phase, 0.157, 0.43) * (1 - smooth(phase, 0.75, 1.0)) : 0;
  const grasp = departing ? smooth(time, 0.447, 0.733) * (1 - smooth(time, 0.95, 1.27))
    : approach ? (1 - smooth(range, 0.35, 0.8)) * (1 - smooth(phase, 0.267, 0.54)) : 0;
  if (grasp) {
    // Palm centre sits 25 mm inboard and 57 mm behind the rounded
    // post at (+/-0.238, 0.936, -0.19), thumb on the aisle face.
    const z = chairInset - slide - 0.24657;
    step.service.chairGrip = {
      x: seat.x + fx * z + sx * side * 0.21286,
      z: seat.z + fz * z + sz * side * 0.21286,
      side: side > 0 ? 'L' : 'R', weight: grasp,
    };
  }
  if (waiting && approach) step.moving = time < 0.73;
  return step;
}


// The last two quarter-second beats are spent turning toward the pass,
// bending, then transferring the dish. Use local space so the same gesture
// works from either side of a table. Step back before changing tasks.
export function choreograph(u, heading, clock, fraction, dt, reset) {
  const { data, stride: s, plan } = u;
  const x = data.x + 0.5, z = data.z + 0.5;
  const pace = Math.hypot(s.x - x, s.z - z);
  const next = data.path[0];
  const direction = s.moving ? Math.atan2(s.dx, s.dz)
    : next ? Math.atan2(next.x - data.x, next.z - data.z) : heading;
  const resting = !s.moving || pace < 0.06;
  const seated = plan.seated && resting;
  const progress = data.timer + fraction;
  // A server can raise the pad during the final step toward the table.
  let action = resting || plan.action === 'write' ? plan.action : '';
  // A short visit may end before the guest can even get the card up.
  // Let each reader finish in their own time. Commit to putting the card
  // down once a waiter takes the order, including a canceled exchange.
  let menuWeight;
  if (action === 'menu') {
    const end = plan.exchange ? data.timer + 1.5 - plan.exchange.timer : Infinity;
    const patience = data.timer + (data.patience ?? Infinity);
    const attention = 5.72 + 0.82 * Math.sin(u.seed ?? 0);
    u.readUntil = Math.min(end, patience, attention, reset ? Infinity : u.readUntil ?? Infinity);
    const until = u.readUntil - progress;
    menuWeight = u.readUntil < 2.15 ? 0 : clamp(Math.min((progress - 1.2) * 1.92, 1 + (until - 0.49) * 2.18), 0, 1);
    if (!menuWeight) action = '';
  } else if (reset || data.state !== 'waiting') {
    u.readUntil = undefined;
  }
  const conversation = plan.exchange && exchange(plan.exchange.timer + fraction, Boolean(data.role));
  const sink = plan.look?.type === 'sink' && Boolean(plan.dish);
  const washing = action === 'wash' && plan.dish;
  let yaw = direction, touch = 0, stepX = 0, stepZ = 0, handoff = null, gaze = 0, brace = null, corner = false;
  if (plan.look) {
    let goal = Math.atan2(plan.look.x - data.x, plan.look.z - data.z);
    if (plan.dish && (data.timer > 0 || washing)) {
      const dx = plan.dish.x - x, dz = plan.dish.z - z;
      const distance = Math.hypot(dx, dz) || 1;
      // Keep both feet at the bowl between set-down and pickup. Only
      // release the rim once a hand is ready to brace the opposite side.
      const t = washing ? 1 : clamp((progress - 0.25) / 0.5, 0, 1);
      touch = washing ? 1 - smooth(progress, 0.025, 0.36) + smooth(progress, WASH_SECONDS - 0.49, WASH_SECONDS - 0.07)
        : smooth(t, 0.17, 0.98);
      const collecting = data.task === 'machine-collect' || data.task === 'dish-collect';
      corner = collecting && plan.look.type === 'table' &&
        Math.abs(data.x - plan.look.x) === 1 && Math.abs(data.z - plan.look.z) === 1;
      const forward = smooth(t, 0.015, 0.88);
      const advance = clamp(distance - (plan.rack ? 0.765 : sink ? 0.713 : 0.621), 0, plan.rack ? 0.22 : corner ? 0.486 : 0.61);
      stepX = advance * forward * dx / distance;
      stepZ = advance * forward * dz / distance;
      if (corner && distance > 1.34) {
        // Step along the long edge. The free hand steadies the upper body
        // just inside that corner, leaving room for both hips and feet.
        const longX = Math.abs(dx) > Math.abs(dz);
        stepX = Math.sign(dx) * forward * (longX ? 0.548 : 0.208);
        stepZ = Math.sign(dz) * forward * (longX ? 0.208 : 0.548);
        brace = { x: plan.look.x + 0.5 - Math.sign(dx) * 0.414,
          z: plan.look.z + 0.5 - Math.sign(dz) * 0.414, weight: smooth(t, 0.16, 0.78) };
      }
      const span = Math.hypot(dx - stepX, dz - stepZ) || 1;
      const arm = plan.rack ? 0.87 : corner ? 1.06 : sink ? 0.71 : 0.68;
      // Keep the centre of the ware over the hand through the step.
      goal = Math.atan2(dx - stepX, dz - stepZ) - Math.asin(clamp(0.202 / span, 0, 0.75));
      handoff = new Vector3(0.202, plan.dish.y - 0.026,
        Math.min(arm, Math.sqrt(Math.max(0, span ** 2 - 0.202 ** 2))));
    }
    const lookAhead = data.task === 'serving' ? 1.15 : 0.52;
    yaw += angleGap(goal, yaw) * (1 - smooth(pace, 0.005, lookAhead));
    if (plan.waiter) {
      const look = Math.atan2(plan.waiter.x - data.x, plan.waiter.z - data.z);
      gaze = clamp(angleGap(look, yaw), -1.018, 1.018);
    } else gaze = clamp(angleGap(goal, heading), -0.42, 0.42);
  } else if (plan.watch && resting) {
    const look = Math.atan2(plan.watch.x - data.x, plan.watch.z - data.z);
    const turn = angleGap(look, heading);
    // Look first. An idle employee lets their shoulders follow a large
    // turn, retaining some interest in the original station.
    u.observing = reset ? 0 : (u.observing || 0) + dt;
    gaze = clamp(turn, -0.86, 0.86) * smooth(u.observing, 0.12, 0.47);
    yaw = heading + Math.sign(turn) * Math.max(0, Math.abs(turn) - 0.42) * smooth(u.observing, 0.5, 1.53);
  } else if (plan.arrival) {
    const a = plan.arrival;
    const distance = Math.hypot(a.x - s.x, a.z - s.z);
    const turn = angleGap(a.yaw, direction);
    const lookAhead = data.task === 'serving' ? 1.15 : 0.52;
    if (data.task === 'taking-order' && distance < 1.32) action = 'write';
    yaw = direction + turn * (1 - smooth(distance, 0.005, lookAhead));
    gaze = clamp(turn, -0.43, 0.43) * (1 - smooth(distance, 0, lookAhead + 0.63));
  } else if (s.moving && next) {
    const approach = Math.atan2(next.x - data.x, next.z - data.z);
    gaze = clamp(angleGap(approach, direction), -0.31, 0.31);
  }
  if (!plan.watch || !resting) u.observing = 0;
  if (plan.dish || reset) {
    u.stepX = stepX; u.stepZ = stepZ; u.release = 0;
  } else {
    // Stay over the planted foot for the first instant after transfer.
    u.release = (u.release || 0) + dt;
    const settle = 1 - smooth(u.release, 0.02, data.task === 'serving' ? 0.265 : 0.41);
    stepX = (u.stepX || 0) * settle; stepZ = (u.stepZ || 0) * settle;
  }
  const passX = clamp(s.offsetX, -0.345, 0.345);
  const passZ = clamp(s.offsetZ, -0.345, 0.345);
  return approachSeat(u, {
    x: s.x + passX + stepX, z: s.z + passZ + stepZ, heading: yaw,
    seated, tableDistance: plan.tableDistance, moving: (s.moving || (s.inTransit && (passX !== 0 || passZ !== 0))) && !seated,
    service: { clock, progress, gaze, conversation, menuWeight,
      // Arrival already credits the first fixed step. Begin the guest's
      // withdrawal at the same instant as the server starts leaning in.
      receiving: action === 'accept' ? Math.max(0, plan.waiter.timer - 0.25 + fraction) : undefined,
      action, touch, handoff, brace, corner, sink, basin: washing, vessel: plan.vessel, edgeGrip: plan.edgeGrip, meal: plan.meal, flip: plan.flip, rack: plan.rack },
  }, progress, reset);
}



// Passing lanes use the route. A delayed shoulder turn can bring the
// animated bodies closer again. Project only the closing motion onto
// their current separation axis, leaving hands and seated guests pinned.
function freeToMove(u) {
  const p = u.frame;
  if (u.data.task === 'idle') return true;
  if (!u.stride.inTransit || p.seated || p.service.chairGrip || p.service.touch || p.service.clearSeat) return false;
  const end = u.plan.arrival;
  return !end || (end.x - p.x) ** 2 + (end.z - p.z) ** 2 > 0.85 ** 2;
}

function yieldStep(u, dx, dz) {
  const p = u.frame, s = u.stride;
  p.x += clamp(dx, Math.min(0, s.x - 0.345 - p.x), Math.max(0, s.x + 0.345 - p.x));
  p.z += clamp(dz, Math.min(0, s.z - 0.345 - p.z), Math.max(0, s.z + 0.345 - p.z));
}

export function separateWalkers(actors) {
  for (let i = 1; i < actors.length; i++) {
    const a = actors[i], u = a.userData, p = u.frame;
    if (u.resetPlacement) continue;
    for (let j = 0; j < i; j++) {
      const b = actors[j], v = b.userData, q = v.frame;
      const dx = a.position.x - b.position.x, dz = a.position.z - b.position.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= 0.71 ** 2 || d2 < 0.00001 || v.resetPlacement) continue;
      const d = Math.sqrt(d2), nx = dx / d, nz = dz / d;
      const gap = (p.x - q.x) * nx + (p.z - q.z) * nz;
      if (gap > 0.46) continue;
      const wa = freeToMove(u), wb = freeToMove(v);
      if (!wa && !wb) continue;
      const push = Math.min(0.32, (0.46 - gap) / (wa && wb ? 2 : 1)) * smooth(0.71 - d, 0, 0.25);
      if (wa) yieldStep(u, nx * push, nz * push);
      if (wb) yieldStep(v, -nx * push, -nz * push);
    }
  }
}
