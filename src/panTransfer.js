import { MathUtils, Quaternion, Vector3 } from 'three';
import { workPan, setTurner } from './cookMotion.js';
import { SKILLET } from './skillet.js';

const { smoothstep: smooth, lerp, clamp } = MathUtils;
const up = new Vector3(0, 1, 0);
const height = { pasta: 0.029, risotto: 0.021, steak: 0.0375, 'chef-special': 0.0397 };
const unit = 0.9;
const lead = 2.85;

function pourState(p) {
  const dx = p.plate.x - p.base.x, dz = p.plate.z - p.base.z;
  const along = Math.atan2(-dz, dx);
  const direction = new Vector3(Math.cos(along), 0, -Math.sin(along));
  const cross = new Vector3(-direction.z, 0, direction.x);
  const rotation = p.rotation - along;
  const yaw = p.approach.yaw + p.grip.rotation.y;
  // Tip across the handle. Rotate only to the nearer of the two possible
  // orientations of that axis so the wrist doesn't reverse on an island.
  const turn = 0.5 * Math.atan2(Math.sin(2 * (along - yaw)), Math.cos(2 * (along - yaw)));
  const cuts = p.dish.cuts.map((cut, i, all) => {
    const from = cut.start, to = all[i + 1]?.start ?? p.dish.pan.length / 3;
    const x = p.dish.pan[3 * from] * unit, z = p.dish.pan[3 * from + 2] * unit;
    return { from, to, cx: x * Math.cos(rotation) + z * Math.sin(rotation) };
  });
  return { direction, cross, turn, cuts, cos: Math.cos(rotation), sin: Math.sin(rotation),
    pivot: new Quaternion(), heading: new Quaternion(), offset: new Vector3() };
}

// The stream has packed, indexed float positions and unchanged topology.
// Accumulate area-weighted normals directly into the same dynamic buffer.
function surfaceNormals(geometry) {
  const { position, normal } = geometry.attributes;
  const corners = geometry.index.array, p = position.array, n = normal.array;
  n.fill(0);
  for (let i = 0; i < corners.length; i += 3) {
    const a = 3 * corners[i], b = 3 * corners[i + 1], c = 3 * corners[i + 2];
    const ux = p[c] - p[b], uy = p[c + 1] - p[b + 1], uz = p[c + 2] - p[b + 2];
    const vx = p[a] - p[b], vy = p[a + 1] - p[b + 1], vz = p[a + 2] - p[b + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    n[a] += x; n[a + 1] += y; n[a + 2] += z;
    n[b] += x; n[b + 1] += y; n[b + 2] += z;
    n[c] += x; n[c + 1] += y; n[c + 2] += z;
  }
  for (let i = 0; i < n.length; i += 3) {
    const x = n[i], y = n[i + 1], z = n[i + 2];
    const scale = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    n[i] *= scale; n[i + 1] *= scale; n[i + 2] *= scale;
  }
  normal.needsUpdate = true;
}

// A short sheet of sauce curls over the lip. Order the stream by the
// distance to that edge, then fold it down into the receiving bowl.
// The centre of each steak or chicken slice traverses the same path
// as one piece. This is a volume cue, not a fluid or collision solver.
function slide(p, pour, angle) {
  const { mesh, pan, plated } = p.dish;
  const { cos, sin, direction, cross, cuts, offset } = p.flow;
  const along = offset.subVectors(p.pan.position, p.plate).dot(direction);
  const across = offset.dot(cross), elevation = offset.y;
  const c = Math.cos(angle), s = Math.sin(angle);
  const { position } = mesh.geometry.attributes;
  // Food already close to the rim still starts flat on the pan. Gather
  // it toward the spill gradually as the very first wave rolls forward.
  const release = smooth(pour, 0, 0.06);
  function stream(from, to, solid) {
    const travel = (solid ? 0.412 : 0.488) * pour;
    for (let i = from; i < to; i++) {
      const j = 3 * i;
      const x = unit * (pan[j] * cos + pan[j + 2] * sin);
      const z = unit * (pan[j + 2] * cos - pan[j] * sin);
      const progress = (solid ? solid.cx : x) + travel;
      const touch = solid ? 0.203 : 0.196;
      const drop = clamp((progress - touch) / (solid ? 0.119 : 0.134), 0, 1);
      if (drop >= 1) {
        position.setXYZ(i, plated[j], plated[j + 1], plated[j + 2]);
        continue;
      }
      const bank = release * smooth(progress, 0.055, 0.176);
      const side = solid ? z : z * (1 - 0.55 * bank);
      const forward = Math.min(touch, progress) + (solid ? x - solid.cx : 0);
      const xEdge = Math.max(0, forward);
      const edge = Math.sqrt(xEdge * xEdge + side * side);
      const rise = solid ? smooth(progress, 0.059, 0.134) : release * smooth(edge, 0.131, 0.179);
      const y = SKILLET.floorY + 0.00015 + 0.072 * rise + unit * pan[j + 1];
      const run = along + c * forward + s * y + 0.038 * drop;
      const high = elevation - s * forward + c * y;
      const down = drop * (0.23 + 0.77 * drop);
      const settle = smooth(drop, 0.31, 1);
      position.setXYZ(i,
        lerp((run * cos - (across + side) * sin) / unit, plated[j], settle),
        lerp(high / unit, plated[j + 1], down),
        lerp((run * sin + (across + side) * cos) / unit, plated[j + 2], settle));
    }
  }
  if (cuts.length) for (const cut of cuts) stream(cut.from, cut.to, cut);
  else stream(0, position.count);
  position.needsUpdate = true;
  surfaceNormals(mesh.geometry);
}

export function plateEntree(p, clock) {
  const { pose, plate, pan, base, approach, dish, ingredients } = p;
  const { yaw, flip } = approach;
  const remaining = p.end - clock, t = lead - remaining;
  const cook = clamp((clock - p.start) / (p.end - p.start - lead), 0, 1);
  const cut = dish.cuts.length > 0;
  workPan(pose, base, yaw, flip, remaining, height[p.recipe], cut);
  const { direction, cross, turn, pivot, heading, offset } = p.flow ??= pourState(p);
  const lift = smooth(t, 0.14, 0.92) - smooth(t, 1.99, 2.77);
  const tip = smooth(t, 0.62, 1.27) - smooth(t, 1.855, 2.29);
  const travel = smooth(t, 0.35, 1.21) - smooth(t, 1.87, 2.57);
  const pour = smooth(t, 1.045, 1.91);
  const push = smooth(t, 0, 0.32) - smooth(t, 2.48, 2.81);
  const angle = 1.12 * tip;
  const distance = SKILLET.radius * Math.cos(1.12) + SKILLET.lipY * Math.sin(1.12);
  const lip = plate.y + (cut ? 0.105 : 0.148);
  pivot.setFromAxisAngle(cross, -angle);
  // Keep part of the opening angle during the tip. A completely
  // crosswise handle forces the wrist down over a nearly vertical forearm.
  const hold = (flip ? -1 : 1) * 0.425;
  heading.setFromAxisAngle(up, yaw + (turn + hold) * travel);
  pan.quaternion.multiplyQuaternions(pivot, heading);
  offset.copy(plate).addScaledVector(direction, -distance);
  pan.position.copy(base).lerp(offset, travel);
  pan.position.y = base.y + (lip - base.y + 0.055) * lift + 0.077 * tip;
  // Leave the trivet, jets and point light on the stove when lifting.
  p.burner.quaternion.copy(pan.quaternion).invert();
  p.burner.position.subVectors(base, pan.position).applyQuaternion(p.burner.quaternion);
  p.burner.quaternion.multiply(p.source.quaternion);
  pose.gripRotation.multiplyQuaternions(pan.quaternion, p.grip.quaternion);
  pose.grip.copy(SKILLET.grip).applyQuaternion(pose.gripRotation).add(pan.position);
  // From the side the blade travels farther toward the lip of the bowl.
  pose.lean = lerp(pose.lean, flip ? 0.43 : 0.207, lift);
  pose.spread = lerp(pose.spread, 0.36, push);
  const guide = offset.set(0, 0.131 + 0.03 * tip, 0).addScaledVector(direction, -0.052 + 0.2 * smooth(t, 1.04, 1.76));
  guide.applyQuaternion(pivot).add(pan.position);
  pose.blade.lerp(guide, push);
  pose.slope = lerp(pose.slope, 0.396 - 0.07 * tip, push);
  pose.scoopYaw = lerp(pose.scoopYaw, (-0.24 - 0.2 * travel) * (flip ? -1 : 1), push);
  setTurner(pose);
  const flowing = pour > 0 && pour < 1;
  dish.update(cook, pour, pose.stir * (1 - push), flowing);
  if (pour === 0) {
    ingredients.position.set(0, SKILLET.floorY + 0.00015, 0).applyQuaternion(pivot).add(pan.position);
    ingredients.quaternion.multiplyQuaternions(pivot, p.source.quaternion);
  } else {
    ingredients.position.copy(plate);
    ingredients.quaternion.copy(p.source.quaternion);
    if (flowing) slide(p, pour, angle);
  }
  return lift;
}
