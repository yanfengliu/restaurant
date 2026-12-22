import { MathUtils, Matrix4, Vector3 } from 'three';
import rig from './assets/character.json' with { type: 'json' };

const { clamp } = MathUtils;
const head = rig.bones.find(b => b.name === 'head');
const restToHead = new Matrix4().fromArray(head.inverse);
const bind = restToHead.clone().invert();
const inverse = new Matrix4(), direction = new Vector3();
const requested = new WeakMap(), cache = new WeakMap();

function track(geometry, i) {
  const { position, normal } = geometry.attributes;
  const data = geometry.userData.sight;
  const first = data[i], end = data[i + 1];
  return {
    first, count: end - first, center: data[i + 2] * 0.001, width: data[i + 3] * 0.001,
    height: data[i + 4] * 0.001, slope: data[i + 5],
    original: position.array.slice(first, end), normals: normal.array.slice(first, end),
  };
}

function move(geometry, eye, u, v) {
  const { position, normal, finish } = geometry.attributes;
  const { original, normals, first, count, center, width, height, slope } = eye;
  if (!u && !v) {
    position.array.set(original, first);
    normal.array.set(normals, first);
  } else {
    // Project a circular iris onto the sloping corneal dome. The tangent
    // ellipse shortens along the direction of the gaze only.
    const cos = Math.sqrt(1 - u * u - v * v), k = 1 / (1 + cos);
    const mid = center - Math.sign(width) * 0.00071;
    const inv = 1 / width;
    for (let i = 0; i < count; i += 3) {
      const x = original[i], y = original[i + 1];
      const d = (x - center) * inv, h = y - height - (x - center) * slope;
      const shift = k * (u * (x - mid) + v * (y - height - 0.00053));
      // Reflections travel less than the pupil across a turning eye.
      const radius = finish.array[first + i] < 0.2 ? 0.00845 : 0.0118;
      const dx = u * (radius - shift), dy = v * (radius - shift);
      const dd = dx * inv, dh = dy - slope * dx;
      // Ease the covered edge back behind the cheek and brow.
      const before = h - 0.00053, after = before + dh;
      const a0 = before - clamp(before, -0.0058, 0.0058), a1 = after - clamp(after, -0.0058, 0.0058);
      const z = -190 * (a1 * a1 - a0 * a0) + (-0.00465 - 0.00764 * d - 0.00382 * dd) * dd - 27 * dh * (2 * h + dh);
      const j = first + i;
      position.array[j] = x + dx;
      position.array[j + 1] = y + dy;
      position.array[j + 2] = original[i + 2] + z;

      // Inverse transpose of the projection keeps specular light on
      // the turning surface, including across the rim of the iris.
      const a = normals[i], b = normals[i + 1], c = normals[i + 2];
      const gy = 54 * h + 380 * a0, tilt = 54 * dh + 380 * (a1 - a0);
      const gx = (-0.00465 - 0.00764 * d) * inv + gy * slope;
      const q = k / cos * ((a + c * gx) * u + (b - c * gy) * v);
      const nx = a + q * u + c * (0.00764 * dd * inv - tilt * slope);
      const ny = b + q * v + c * tilt;
      const scale = 1 / Math.sqrt(nx * nx + ny * ny + c * c);
      normal.array[j] = nx * scale;
      normal.array[j + 1] = ny * scale;
      normal.array[j + 2] = c * scale;
    }
  }
  position.addUpdateRange(first, count);
  normal.addUpdateRange(first, count);
}

// Keep the active target through portrait swaps, including paused camera
// changes. Call once when installing a high-detail surface on a live actor.
export function refreshEyes(mesh) {
  const g = mesh.geometry, target = requested.get(mesh);
  if (!target || !g.userData.sight) return;
  let state = cache.get(g);
  const { x: u, y: v, z: near } = target;
  if (!state) {
    if (!u && !v && !near) return;
    state = { left: track(g, 0), right: track(g, 6), yaw: 0, pitch: 0, near: 0 };
    cache.set(g, state);
  }
  if (state.yaw === u && state.pitch === v && state.near === near) return;
  state.yaw = u; state.pitch = v; state.near = near;
  const { position, normal } = g.attributes;
  position.clearUpdateRanges(); normal.clearUpdateRanges();
  move(g, state.left, u + near, v);
  move(g, state.right, u - near, v);
  position.needsUpdate = normal.needsUpdate = true;
}

// Keep gradual changes below 0.024 mm from continually uploading a portrait.
const snap = value => Math.round(512 * value) / 512;
const vertical = pitch => Math.sin(clamp(pitch || 0, -0.344, 0.26));

export function gazeLids(pitch) {
  return 0.62 * Math.max(0, -vertical(pitch));
}

// Head-relative radians, +X rightward and +Y upward. A near target in
// metres draws both pupils inward, limited to keep food at the mouth
// from crossing the eyes. The return value lets the upper lid follow
// the gaze independently of blinks. Calling with just mesh restores rest.
export function aimEyes(mesh, yaw = 0, pitch = 0, range = Infinity, amount = 1, dt = Infinity) {
  let target = requested.get(mesh);
  if (!target) {
    if (!yaw && !pitch && !Number.isFinite(range)) return 0;
    requested.set(mesh, target = { x: 0, y: 0, z: 0, current: new Vector3() });
  }
  const weight = clamp(amount || 0, 0, 1);
  const v = vertical(pitch), u = Math.sin(clamp(yaw || 0, -0.46, 0.46)) * Math.sqrt(1 - v * v);
  const near = range > 0 ? Math.min(0.108, 0.032 / range) : 0;
  // Resolve a quick glance over several samples. Keep the unsnapped
  // target for integration, or a slow movement can stall at 240 Hz.
  const p = target.current;
  const dx = u * weight - p.x, dy = v * weight - p.y;
  const alpha = dt === Infinity ? 1 : Math.min(1 - Math.exp(-47 * dt), 9 * dt / Math.max(0.0001, Math.hypot(dx, dy)));
  p.x += alpha * dx; p.y += alpha * dy;
  p.z += alpha * (near * weight - p.z);
  target.x = snap(p.x); target.y = snap(p.y); target.z = snap(p.z);
  refreshEyes(mesh);
  return alpha === 1 ? weight * gazeLids(pitch) : 0.62 * Math.max(0, -p.y);
}

// Between the two eyes of a conversation partner, even while nodding.
export function eyeLine(actor, out) {
  const { head, mesh } = actor.userData;
  return out.set(0, (mesh.geometry.userData.sight?.[4] ?? 1607) * 0.001, 0.098)
    .applyMatrix4(restToHead).applyMatrix4(head.matrixWorld);
}

// Call once the current head pose has reached its world matrix. The eye
// line on a compact surface is approximated to within 2 mm. Reduce yaw
// sensitivity for a target directly under the chin.
export function lookAtPoint(group, point, amount = 1, dt = Infinity) {
  const { mesh, bones } = group.userData;
  if (!point) return aimEyes(mesh, 0, 0, Infinity, 0, dt);
  const p = direction.copy(point).applyMatrix4(inverse.copy(bones.head.matrixWorld).invert()).applyMatrix4(bind);
  p.y -= (mesh.geometry.userData.sight?.[4] ?? 1607) * 0.001; p.z -= 0.089;
  const yaw = Math.atan2(p.x, Math.max(p.z, 0.8 * Math.abs(p.y)));
  return aimEyes(mesh, yaw, Math.atan2(p.y, Math.hypot(p.x, p.z)), p.length(), amount, dt);
}
