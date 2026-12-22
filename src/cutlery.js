import * as THREE from 'three';

const { smoothstep: smooth } = THREE.MathUtils;
const reversed = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

// Table-local coordinates with the diner to the south. The working hand
// is positive X in diner space, or negative X on the table.
export function linen(compact) {
  return compact ? { x: -0.277, z: 0.305 } : { x: -0.252, z: 0.281 };
}

export function forkName(yaw) {
  return 'fork-' + THREE.MathUtils.euclideanModulo(Math.round(yaw * 2 / Math.PI), 4);
}

export function setFork(mat, compact, tools) {
  const { softBox, box, palette } = tools;
  const fork = new THREE.Group();
  const { x, z } = linen(compact);
  fork.position.set(x, 0.016, z + 0.068);
  fork.quaternion.copy(reversed);
  fork.name = forkName(mat.rotation.y);
  fork.userData.home = fork.position.clone();
  fork.userData.compact = compact;
  mat.add(fork);
  softBox(fork, 0.014, 0.009, 0.153, 0.004, palette.steel, 0, 0, 0.047);
  box(fork, 0.026, 0.004, 0.017, palette.steel, 0, 0, 0.129);
  for (const i of [-1, 0, 1]) box(fork, 0.004, 0.004, 0.033, palette.steel, 0.01 * i, 0, 0.153);
  return fork;
}

// The fork constrains the palm and its own food. Work backwards from the
// tines to stay clear of a deep bowl. The changing portion is the same one
// the kitchen mesh draws. All times are fractions of this diner's bite.
export function bitePose(meal, progress, distance, mouth) {
  const { recipe, interval, duration, compact } = meal;
  // Change the contact height at the mouth, while the fork has zero
  // influence from the bowl. A discrete portion change at rest would pop.
  const cycles = Math.round(duration / interval);
  const bite = Math.floor(progress / interval + 0.5);
  const portion = Math.max(1, Math.ceil(3 * (cycles - bite) / cycles));
  const phase = (progress % interval) / interval;
  const { x, z } = linen(compact);
  const rest = new THREE.Vector3(-x, 0.858, distance - z - 0.068);
  const pickup = smooth(progress, 0.475, 0.794);
  const lower = smooth(duration - progress, 0.12, 0.54);
  const hold = pickup * lower;
  const lift = smooth(phase, 0.254, 0.449) - smooth(phase, 0.55, 0.813);
  const rolled = recipe === 'pasta';
  const bowl = rolled || recipe === 'risotto';
  const twirl = rolled ? smooth(phase, 0.15, 0.257) - smooth(phase, 0.257, 0.432) : 0;
  const y = bowl ? 0.029 + portion * 0.021 : recipe === 'salad' ? 0.045 : 0.037;
  const tip = new THREE.Vector3(0.04, 0.845 + y, distance - 0.305);
  const angle = new THREE.Euler(0.58 - 1.19 * lift, -0.58 - 1.37 * lift, twirl * 1.27, 'YXZ');
  const rotation = new THREE.Quaternion().setFromEuler(angle);
  const position = tip.lerp(mouth.clone().add(new THREE.Vector3(0.004, -0.003, 0.007)), lift);
  const arc = Math.sin(lift * Math.PI);
  position.y += arc * 0.117;
  position.x += arc * 0.067;
  position.sub(new THREE.Vector3(0, 0, 0.163).applyQuaternion(rotation));
  const taking = smooth(phase, 0.224, 0.266) - smooth(phase, 0.445, 0.518);
  const travel = Math.sin(hold * Math.PI);
  position.lerp(rest, 1 - hold);
  position.y += travel * 0.077;
  rotation.slerp(new THREE.Quaternion(), 1 - hold);
  const grip = smooth(progress, 0.303, 0.471) * smooth(duration - progress, 0, 0.159);
  // Roll the palm onto the handle, then flex the elbow on the way up.
  // Fingers share the shaft's position, not its direction. A diner
  // changes the angle between fork and forearm while twirling pasta.
  const long = new THREE.Vector3(-0.103 - 0.16 * lift, -0.055 + 0.715 * hold + 0.56 * lift + arc * 0.42,
    1 - 0.16 * hold - 0.93 * lift - arc * 0.194).normalize();
  const normal = new THREE.Vector3(-0.064 - 0.706 * hold, -1 + 0.487 * hold + 0.284 * lift,
    -0.27 * lift + 0.054 * hold);
  const side = long.clone().cross(normal).normalize();
  normal.crossVectors(side, long).applyAxisAngle(long, -0.379 * twirl).normalize();
  const palm = new THREE.Vector3(0, 0, 0.021).applyQuaternion(rotation).add(position);
  palm.addScaledVector(long, -0.039).addScaledVector(normal, -0.057 + 0.020 * hold).addScaledVector(side, 0.028);
  return { position, rotation, grip, lift, hold, mouthful: taking * hold, long, palm, normal };
}

export function moveFork(fork, actor) {
  const pose = actor?.userData.motion.fork;
  if (!pose || pose.hold <= 0) {
    if (!fork.userData.moved) return false;
    fork.position.copy(fork.userData.home);
    fork.quaternion.copy(reversed);
    fork.userData.moved = false;
    return true;
  }
  fork.position.copy(pose.position).applyMatrix4(actor.matrixWorld);
  fork.parent.worldToLocal(fork.position);
  fork.parent.getWorldQuaternion(fork.quaternion).invert().multiply(actor.quaternion).multiply(pose.rotation);
  fork.userData.moved = true;
  return true;
}
