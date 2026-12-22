import * as THREE from 'three';
import { DAY_SECONDS, INGREDIENT_DAYS } from './engine.js';
import { road } from './neighborhood.js';
import { vehicles } from './vehicles.js';

const daySpan = DAY_SECONDS * INGREDIENT_DAYS;
const stopX = 5.3;
const speed = 7.15, acceleration = 2.18;
const toRoad = 14, offCentre = 0.406;

// Dwell across the delivery event. The engine advances the next date in
// that same step, so count from the closest date even after a saved reload.
export function deliveryOffset(game, fraction = game.accumulator) {
  const due = (game.supplies.ingredientNextDay - 1) * DAY_SECONDS;
  const time = game.calendarSeconds + fraction - due;
  return time < -daySpan * 0.5 && game.supplies.ingredientNextDay > INGREDIENT_DAYS ? time + daySpan : time;
}

function travel(seconds) {
  const bend = speed / acceleration;
  return seconds < bend ? acceleration * seconds ** 2 / 2 : speed * (seconds - bend / 2);
}

// A lane change with zero curvature and yaw at either end. Include the
// extra distance travelled along the curve in wheel rotation. At this
// slope the second-order arc length approximation is within 0.02 mm.
export function deliveryPose(offset, scheduled = true) {
  const t = scheduled ? Math.min(0, offset + 2.1) + Math.max(0, offset - 2.4) : offset;
  const distance = scheduled ? Math.sign(t) * travel(Math.abs(t)) : speed * t;
  const x = stopX + distance;
  const u = scheduled ? Math.min(1, Math.abs(distance) / toRoad) : 1;
  const ramp = 1 - u ** 3 * (10 - 15 * u + 6 * u * u);
  const slope = 30 * (1 - u) ** 2 * u ** 2 * offCentre / toRoad;
  const curvature = 60 * u * (1 - u) * (1 - 2 * u) * offCentre / toRoad ** 2;
  const integral = u ** 5 * (0.2 - 2 * u / 3 + 6 * u ** 2 / 7 - u ** 3 / 2 + u ** 4 / 9);
  const extra = scheduled ? 450 * offCentre ** 2 / toRoad * integral : 0;
  const flashing = scheduled && offset >= -3.4 && offset < 3.1;
  return {
    x, z: -4.4 + offCentre * ramp,
    yaw: Math.atan(slope) * Math.sign(t),
    steer: Math.atan(2.687 * curvature / (1 + slope * slope) ** 1.5),
    advance: distance + Math.sign(t) * extra,
    signal: flashing && Math.sin((offset + 3.4) * 2.68 * Math.PI) > -0.08,
  };
}

// The far lane runs west, with a full off-camera interval between passes.
export function passingPose(clock) {
  const distance = 7.45 * (THREE.MathUtils.euclideanModulo(clock + 9.85, 26.4) - 13.2);
  return { x: 12 - distance, z: -7.6, yaw: Math.PI, advance: distance, steer: 0 };
}

export function traffic(tools, batches) {
  const makers = vehicles(tools);
  const indicators = tools.material('#ff870f', { roughness: 0.14, metalness: 0.33, emissive: '#ff8104', emissiveIntensity: 0 });

  function mount(name, { body, wheels, radius }) {
    const shell = batches.replace(name, [body]);
    const axles = new THREE.Group();
    axles.add(...wheels);
    const sync = batches.repeat(name + '-wheels', [wheels]);
    let lastX = null;
    function drive({ x, z, yaw, advance, steer }) {
      const visible = x >= -56 && x <= 80;
      if (lastX === x || (!visible && !shell.visible)) return;
      lastX = x;
      shell.visible = visible;
      if (!visible) { sync(false); return; }
      shell.position.set(x, road, z);
      shell.rotation.y = yaw;
      axles.position.copy(shell.position);
      axles.rotation.y = yaw;
      for (const wheel of wheels) {
        const rolling = advance + wheel.position.z * (yaw === Math.PI ? 0 : yaw);
        wheel.rotation.set(0, wheel.position.x > 0 ? steer : 0, -rolling / radius, 'YXZ');
      }
      sync();
    }
    function shade(mark) {
      if (!shell.visible) return;
      const m = axles.matrixWorld.elements;
      const { x, z } = shell.position;
      // The stripes sit 6 mm above the asphalt.
      mark(x, road + 0.006, z, 7.98 * radius, 4.29 * radius, 0.78, shell.rotation.y);
      for (const wheel of wheels) {
        const { x: a, z: b } = wheel.position;
        mark(x + m[0] * a + m[8] * b, road + 0.006, z + m[2] * a + m[10] * b, 0.28, 0.206, 0.87, shell.rotation.y);
      }
    }
    return { drive, shade };
  }
  const compact = mount('hatchback', makers.compact());
  const van = mount('delivery', makers.van(indicators));
  let scheduled, visit;

  function sync(game, reset) {
    const offset = deliveryOffset(game);
    const date = Math.round(game.calendarSeconds + game.accumulator - offset);
    // Latch the driver's itinerary before the van enters the block. Editing
    // a recurring batch cannot make a vehicle teleport under the camera.
    if (reset || visit !== date || Math.abs(offset) > 16) {
      visit = date;
      scheduled = Object.values(game.supplies.ingredientBatches).some(amount => amount > 0);
    }
  }

  function draw(game, fraction) {
    const route = deliveryPose(deliveryOffset(game, fraction), scheduled);
    indicators.emissiveIntensity = route.signal ? 4.8 : 0;
    van.drive(route);
    compact.drive(passingPose(game.calendarSeconds + fraction));
  }

  function shade(mark) { compact.shade(mark); van.shade(mark); }
  return { sync, draw, shade };
}
