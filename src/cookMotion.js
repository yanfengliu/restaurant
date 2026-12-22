import { Euler, MathUtils, Quaternion, Vector3 } from 'three';
import { pattyBottom } from './burgerSize.js';
import { SKILLET, skilletGrip } from './skillet.js';
import { bladeCentre, bladeSlope } from './turner.js';

const up = new Vector3(0, 1, 0);
const smooth = MathUtils.smoothstep;

// Position the working edge first, then solve back to the grip. Positive Z
// in the stroke frame points away from the chef, toward the food.
export function workPan(pose, pan, yaw, flip, remaining, height, press = false) {
  const sign = flip ? -1 : 1;
  const phase = 3.9 * remaining + 0.32 * Math.sin(1.7 * remaining);
  const sweep = Math.cos(phase), behind = Math.sin(phase);
  const clear = press ? 0.024 * smooth(behind, -0.34, 0.86) : 0;
  const tilt = press ? 0.11 * clear / 0.024 : 0.168 + 0.081 * sweep;
  pose.flip = flip;
  pose.yaw = yaw + Math.PI;
  pose.gripRotation ??= new Quaternion();
  pose.gripRotation.setFromAxisAngle(up, yaw + skilletGrip({ flip, yaw }, 0, true));
  pose.grip ??= new Vector3();
  pose.grip.copy(SKILLET.grip).applyQuaternion(pose.gripRotation).add(pan);
  pose.lean = 0.4 + 0.041 * behind;
  pose.fold = 0;
  pose.spread = 0.22;
  pose.blade.set(sign * sweep * (press ? 0.022 : 0.04),
    SKILLET.floorY + height + 0.0026 + clear, behind * (press ? 0.011 : 0.038));
  pose.blade.applyAxisAngle(up, pose.yaw).add(pan);
  pose.slope = bladeSlope + tilt;
  pose.scoopYaw = sign * (press ? 0.114 : 0.239) * sweep;
  pose.stir = behind;
}

export function setTurner(pose) {
  pose.rotation ??= new Quaternion();
  pose.rotation.setFromEuler(new Euler(pose.slope, pose.yaw + pose.scoopYaw, 0, 'YXZ'));
  pose.tool ??= new Vector3();
  pose.tool.copy(bladeCentre).applyQuaternion(pose.rotation).negate().add(pose.blade);
}

// Slide along the floor from the near edge. The bent neck leaves space
// above the iron rim. The turner stays level under the meat in transit.
// On the landing pull the blade out toward the cook before raising it.
export function liftBurger(pose, pan, patty, time, lift) {
  const lower = smooth(time, -0.22, 0.03);
  const gather = smooth(time, -0.62, -0.2);
  const slide = smooth(time, -0.006, 0.34);
  const pull = smooth(time, 1.11, 1.47);
  const clear = smooth(time, 1.36, 1.68);
  const reset = smooth(time, 1.57, 2.18);
  const tip = 0.61 * (1 - slide);
  // Keep the working edge under the patty. As the other hand reaches
  // for the crown, fan the handle out to the cook's free side.
  const sign = pose.flip ? -1 : 1;
  const draw = Math.sin(reset * Math.PI);
  const swivel = sign * MathUtils.lerp(-0.46 + 0.155 * slide - 0.25 * lift - 0.21 * pull, -0.46, reset);
  // Rock the tang over the skillet grip as the leading edge leaves the heel.
  const rock = 0.17 * smooth(time, 1.27, 1.37) * (1 - smooth(time, 1.41, 1.55));
  const open = 0.58 * (1 - slide) + 0.71 * smooth(time, 1.07, 1.3) -
    0.134 * smooth(time, 1.51, 1.72) - 0.32 * reset;
  // Advance the leading edge at pan height. The meat tips onto the far
  // edge as the blade slips underneath, then settles onto the steel.
  const toward = pose.yaw + sign * (-0.46 + 0.155 * slide + 0.411 * pull - 0.567 * reset - 0.491 * draw);
  const standOff = 0.141 * (1 - slide);
  const settled = smooth(time, 1.433, 1.595);
  const liftOff = 0.0032 * (1 - lift) + 0.0215 * lift;
  const support = patty.position.clone();
  support.y += pattyBottom - 0.0016 + liftOff + 0.014 * Math.sin(rock);
  const lateral = -sign * 0.018 * smooth(time, 1.18, 1.35);
  support.add(new Vector3(lateral, 0.06 * Math.sin(tip) + (1 - lower) * 0.062 + 0.104 * clear,
    -standOff - 0.16 * pull).applyAxisAngle(up, toward));
  patty.position.y += liftOff * (slide - settled);
  const tilt = Math.max(0, 0.06 * Math.sin(tip) + (0.071 - standOff) * Math.tan(tip)) / 0.099;
  if (tilt > 0) {
    patty.position.y += 0.054 * Math.sin(tilt);
    patty.rotateOnWorldAxis(new Vector3(1, 0, 0).applyAxisAngle(up, toward), tilt);
  }
  if (reset) {
    const withdrawn = new Vector3(0.033, 0.172, -0.008).applyAxisAngle(up, pose.yaw).add(pan);
    support.lerp(withdrawn, reset);
  }
  pose.blade.lerp(support, gather);
  pose.slope = MathUtils.lerp(pose.slope, bladeSlope + tip + rock + 0.117 * reset - 0.109 * draw, gather);
  pose.scoopYaw = MathUtils.lerp(pose.scoopYaw, swivel, gather);
  pose.spread += gather * open;
  const stand = 0.11 + 0.22 * slide + 0.79 * smooth(time, 0.67, 1.31) - 0.124 * reset;
  pose.fold = smooth(time, 0.54, 1.28);
  pose.lean = MathUtils.lerp(pose.lean, stand + (pose.flip ? 0.15 * pose.fold : 0), gather);
  setTurner(pose);
}
