import { MathUtils, Quaternion, Vector3 } from 'three';
import { burgerPose } from './cuisine.js';
import { grips } from './sandwichGrips.js';

const { clamp, smoothstep: smooth } = MathUtils;
const serving = 0.9;
const across = new Vector3(1, 0, 0);

// The cook faces the opposite way from the diner. Rotate meal-local
// displacements through a half turn into the seated person's coordinates.
function offset(a, b) {
  return new Vector3(b.x - a.x, a.y - b.y, b.z - a.z).multiplyScalar(serving);
}

export function holdSandwich(meal, progress, distance, mouth, weight) {
  const total = meal.totalBites;
  const cycle = clamp(progress / meal.interval, 0, total - 1e-7);
  const n = Math.floor(cycle), phase = cycle - n;
  const before = burgerPose(n, total), after = burgerPose(meal.bites, total);
  const visible = after || before;
  // The fingers open on the way down after finishing the final piece.
  const release = after ? smooth(phase, 0.82, 0.97) : smooth(phase, 0.56, 0.85);
  const grip = (smooth(phase, 0.055, 0.2) - release) * weight;
  const lift = (smooth(phase, 0.207, 0.45) - smooth(phase, 0.56, 0.81)) * weight;
  const center = new Vector3(0, 0.845 + serving * visible.center.y, distance - 0.27);
  // Hold the contacted edge at the lips while the cut changes the bounding
  // centre. Set the remaining piece down centred on the same ceramic plate.
  const tilt = new Quaternion().setFromAxisAngle(across, 0.165 * lift);
  const end = mouth.clone().add(offset(visible.center, before.mouth).applyQuaternion(tilt));
  end.y -= 0.004;
  center.lerp(end, lift);
  center.y += 0.041 * Math.sin(lift * Math.PI);
  const { left, right } = grips[total][n];
  const anchor = center.clone().add(offset(before.center, visible.center).applyQuaternion(tilt));
  return { center, anchor, tilt, left, right, grip, lift };
}
