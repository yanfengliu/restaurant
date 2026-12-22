import * as THREE from 'three';

const { clamp, smoothstep: smooth } = THREE.MathUtils;
const crossBody = new THREE.Vector3(1, 0, 0), front = new THREE.Vector3(0, 0, 1);
const ankleHeight = 0.097;

// Aim for the middle of the upcoming stance. The engine already knows
// the next bend and where the route ends. Carry the current sidestep
// offset through the bend rather than aiming past the counter.
function nextStep(group, restTarget, sign, travel, swing, length) {
  const { stride, data, frame, motion } = group.userData;
  const point = restTarget.clone();
  const byChair = frame?.service.chairSlide !== undefined;
  const lead = length * ((byChair ? 0.23 : 0.272) + (1 - swing) * 0.45);
  if (!stride?.moving || !frame || byChair) return point.addScaledVector(travel, lead);
  let x = stride.x, z = stride.z, remaining = lead;
  for (let i = -1; i < data.path.length && remaining > 0.0001; i++) {
    const dx = (i < 0 ? stride.endX : data.path[i].x + 0.5) - x;
    const dz = (i < 0 ? stride.endZ : data.path[i].z + 0.5) - z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.0001) continue;
    const t = Math.min(1, remaining / distance);
    x += dx * t; z += dz * t;
    remaining -= distance;
  }
  point.x += x - stride.x;
  point.z += z - stride.z;
  const yaw = group.rotation.y, gap = frame.heading - yaw;
  const rate = Math.abs(motion.angularSpeed || 0);
  const ahead = Math.min(rate * lead / 1.8, Math.PI / 2);
  const nextYaw = yaw + clamp(Math.atan2(Math.sin(gap), Math.cos(gap)), -ahead, ahead);
  point.x += sign * 0.112 * (Math.cos(nextYaw) - Math.cos(yaw));
  point.z -= sign * 0.112 * (Math.sin(nextYaw) - Math.sin(yaw));
  return point;
}

// Return the ankle goal and shoe orientation in the room, before the
// two-bone solve and final grounding against the skinned shoe surface.
export function placeFoot(group, side, sign, offset, stride) {
  const { motion } = group.userData;
  const { heading, forward, length, moving, seated, service, support, dt } = stride;
  const restTarget = new THREE.Vector3(sign * 0.112, 0, -0.005).applyMatrix4(group.matrixWorld);
  restTarget.y = support(restTarget.x, restTarget.z) + ankleHeight;
  const step = (motion.cycle + offset) % 1, stance = step < 0.55;
  let foot = motion.feet[side];
  if (!foot) foot = motion.feet[side] = { plant: restTarget.clone(), start: restTarget.clone(), stance, heading: heading.clone() };
  let target = restTarget.clone(), footHeading = heading.clone();
  if (motion.walk > 0.001) {
    if (foot.settle && (moving || seated)) {
      foot.plant.copy(foot.target); foot.start.copy(foot.target);
      foot.heading.copy(foot.orientation); foot.landing = null; foot.settle = null;
    }
    // Lift in the planted orientation. Snapping to the new route here
    // could pivot a planted shoe through 85 degrees in one display frame.
    if (foot.stance && !stance) {
      foot.start.copy(foot.plant);
      foot.landing = null;
    }
    if (!foot.stance && stance) {
      foot.plant.copy(foot.landing || restTarget); foot.heading.copy(heading);
      foot.plant.y = support(foot.plant.x, foot.plant.z) + ankleHeight;
    }
    if (stance) { target.copy(foot.plant); footHeading.copy(foot.heading); }
    else {
      const t = (step - 0.55) / 0.45;
      // Lead the actual trajectory. A waiter can face the table while
      // sidestepping along the aisle, or back out after serving.
      const travel = motion.travel ?? forward;
      const next = nextStep(group, restTarget, sign, travel, t, length);
      const landing = foot.landing ??= next;
      if (landing !== next) {
        // Redirect the swing early. A route change just before contact
        // belongs to the next step, once the other heel leaves the floor.
        const correction = dt * 4.4 * (1 - smooth(t, 0.78, 0.97));
        const delta = Math.hypot(next.x - landing.x, next.z - landing.z);
        if (delta > 0) landing.lerp(next, Math.min(1, correction / delta));
      }
      landing.y = support(landing.x, landing.z) + ankleHeight;
      target.copy(foot.start).lerp(landing, t * t * (3 - 2 * t)); target.y += Math.sin(t * Math.PI) ** 2 * 0.10;
      footHeading.copy(foot.heading).slerp(heading, t * t * (3 - 2 * t));
      // Let the heel rise behind the trailing toe, then lift the toe for landing.
      const roll = 0.29 * Math.sin(2 * Math.PI * t) * Math.sin(Math.PI * t) ** 2;
      footHeading.multiply(new THREE.Quaternion().setFromAxisAngle(crossBody, roll));
    }
    foot.stance = stance;
    // The same blend must drive heel roll and ankle lift. Applying a
    // full toe roll on the first step raises the pelvis to clear the floor.
    footHeading.slerp(heading, 1 - motion.walk);
  } else {
    foot.plant.copy(restTarget); foot.start.copy(restTarget);
    foot.heading.copy(heading); foot.stance = stance; foot.settle = null;
  }
  if (service && motion.walk > 0.02) {
    // A hard corner can strand the previous foot behind the body. Limit
    // the reach relative to the rotated hip and let the toe roll free.
    const hipX = forward.z, hipZ = -forward.x;
    const lateral = (target.x - group.position.x) * hipX + (target.z - group.position.z) * hipZ;
    // Give the toe and the heel their own clearance. When the torso
    // turns over a planted foot the laces can point across the midline.
    const aim = front.clone().applyQuaternion(footHeading);
    const inward = -(aim.x * hipX + aim.z * hipZ) * sign;
    const inside = 0.064 + Math.max(0.104 * inward, -0.023 * inward);
    const outside = lateral - sign * clamp(lateral * sign, inside, 0.288);
    if (outside) {
      target.x -= outside * hipX;
      target.z -= outside * hipZ;
      if (stance) foot.plant.copy(target);
    }
    const dx = target.x - restTarget.x, dz = target.z - restTarget.z;
    const extent = Math.hypot(dx, dz), reach = 0.364;
    if (extent > reach) {
      target.x = restTarget.x + dx * reach / extent;
      target.z = restTarget.z + dz * reach / extent;
      if (stance) foot.plant.copy(target);
    }
  }
  // Limit the unblended contact. Saving the displayed ankle as the
  // next plant applied the walk blend twice, moving the foot sideways
  // precisely as it took weight.
  if (motion.walk > 0.001) {
    if (service && !moving && !seated && foot.target && !service.clearSeat && !service.chairGrip) {
      // On stopping, finish the unweighted step, then bring in the
      // supporting foot. Sliding both feet home reads as skating.
      const settle = foot.settle ??= { origin: foot.target, heading: foot.orientation.clone(), time: 0 };
      settle.time += dt;
      const first = step >= 0.5;
      const t = smooth(settle.time, first ? 0 : 0.181, first ? 0.181 : 0.342);
      const lift = Math.min(0.046, settle.origin.distanceTo(restTarget) * 0.28);
      target.copy(settle.origin).lerp(restTarget, t);
      target.y += lift * Math.sin(Math.PI * t);
      footHeading.copy(settle.heading).slerp(heading, t);
    } else {
      target.lerp(restTarget, 1 - motion.walk);
    }
    if (foot.orientation) footHeading.copy(foot.orientation.rotateTowards(footHeading, dt * 12.8));
  }
  const seatedTarget = new THREE.Vector3(sign * 0.112, 0, 0.40).applyMatrix4(group.matrixWorld);
  seatedTarget.y = support(seatedTarget.x, seatedTarget.z) + ankleHeight;
  if (service?.clearSeat) {
    // The last travelling heel cannot stay planted behind a cushion
    // during the sidestep. Bring it through before flexing the knees.
    const lag = restTarget.clone().sub(target).dot(forward);
    if (lag > 0.028) target.addScaledVector(forward, (lag - 0.028) * service.clearSeat);
  }
  target.lerp(seatedTarget, motion.seated);
  (foot.orientation ??= new THREE.Quaternion()).copy(footHeading);
  foot.target = target;
  return foot;
}
