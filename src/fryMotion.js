import * as THREE from 'three';
import { FRYER } from './fryer.js';

const { contact, pivot, landing, grip, oilY } = FRYER;
const { sin, cos, PI } = Math;
const smooth = THREE.MathUtils.smoothstep;
const V = THREE.Vector3;
const pourAxis = new V(0, 0, 1);
const localPivot = new V().copy(pivot);
const localGrip = new V().copy(grip);
// Lock the palm against the side of the grip. The fingers run diagonally
// across the top so the thumb can oppose them under the same handle.
const normal = new V(-0.94, -0.32, 0.12).normalize();
const fingers = new V(-0.30, 0.61, -0.74).normalize();
const pitch = new THREE.Quaternion(), axisX = new V(1, 0, 0);
const identity = new THREE.Quaternion();
const turn = new THREE.Quaternion(), origin = new V(), point = new V(), rotated = new V();
const axisY = new V(0, 1, 0);

// Time runs from the cook's commitment to the actual ready tick. The lip
// clears the oil tank before rolling, then returns level before descending.
export function basketPath(remaining, position, rotation) {
  const t = Number.isFinite(remaining) ? 3.72 - remaining : 0;
  const lift = smooth(t, 0.07, 0.67) - smooth(t, 2.97, 3.47);
  const drain = smooth(t, 0.55, 0.7) - smooth(t, 1.13, 1.27);
  const across = smooth(t, 1.16, 1.99) - smooth(t, 2.52, 3.06);
  const tip = smooth(t, 1.49, 2.08) - smooth(t, 2.34, 2.91);
  rotation.setFromAxisAngle(pourAxis, -1.96 * tip + drain * 0.048 * sin(t * 17));
  rotation.premultiply(pitch.setFromAxisAngle(axisX, lift * 0.144));
  rotation.premultiply(pitch.setFromAxisAngle(axisY, -0.4 * across));
  position.copy(localPivot).applyQuaternion(rotation).negate().add(localPivot);
  position.x += 0.217 * across;
  position.y += 0.188 * lift + 0.019 * drain * sin(23 * t) - 0.062 * tip;
  position.z += 0.245 * across + 0.021 * drain * cos(18 * t);
}

// A constrained slide followed by free fall. Track the same fifteen potato
// pieces from two rows in the basket to three layers on the plate.
export function fallingPiece(piece, i, remaining, position, rotation) {
  const t = 3.72 - remaining;
  const exit = 1.966 + i * 0.024;
  const airborne = Math.max(t - exit, 0);
  const u = smooth(airborne, 0.062, 0.231);
  const tilt = ((piece.yaw < 0 ? -1 : 1) * PI / 2 - piece.yaw) * (1 - u);
  if (airborne >= 0.34) {
    position.copy(piece).multiplyScalar(0.9).add(landing);
    rotation.identity();
    return;
  }
  basketPath(remaining + airborne, origin, turn);

  // Two queues roll along a rounded corner of the basket. Hermite distance
  // keeps neighboring pieces spaced through the turn, even at the lip.
  const rank = Math.floor(i / 2);
  const duration = exit - 1.568;
  const f = THREE.MathUtils.clamp((exit - t) / duration, 0, 1);
  const radius = 0.034;
  const wall = 0.115, curve = wall + PI / 2 * radius;
  const s0 = curve - 0.014 + rank * 0.0225;
  const s = s0 * f * f * (3 - 2 * f) + duration * 0.503 * f * (1 - f) ** 2;
  const angle = Math.min(PI / 2, Math.max(0, (s - wall) / radius));
  position.set(
    pivot.x - 0.019 - radius * (1 - cos(angle)) - Math.max(0, s - curve),
    contact.y + 0.047 - radius * sin(angle) + Math.max(0, wall - s),
    contact.z + (i % 2 ? -1 : 1) * (0.071 + 0.002 * cos(i * 2.7))
  );
  position.applyQuaternion(turn).add(origin);
  rotation.setFromAxisAngle(axisY, tilt).premultiply(turn.slerp(identity, u));
  if (airborne <= 0) return;
  point.copy(piece).multiplyScalar(0.9).add(landing);
  const v = 0.19;
  const fall = (Math.sqrt(v * v + 19.62 * (position.y - point.y)) - v) / 9.81;
  const flight = Math.min(airborne / fall, 1);
  const bounce = smooth(airborne - fall, 0, 0.072);
  position.x += flight * (point.x - position.x);
  position.z += flight * (point.z - position.z);
  position.y -= 4.905 * Math.min(airborne, fall) ** 2 + v * Math.min(airborne, fall);
  position.y += 0.006 * sin(PI * bounce);
}

function fillGeometry(food, remaining) {
  const { mesh, rest, normals, pieces } = food;
  const { position, normal } = mesh.geometry.attributes;
  const centre = new V(), q = new THREE.Quaternion();
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    fallingPiece(piece, i, remaining, centre, q);
    centre.sub(landing).multiplyScalar(1 / 0.9);
    for (let j = piece.start; j < piece.end; j++) {
      rotated.fromBufferAttribute(rest, j).sub(piece).applyQuaternion(q).add(centre);
      position.setXYZ(j, rotated.x, rotated.y, rotated.z);
      rotated.fromBufferAttribute(normals, j).applyQuaternion(q);
      normal.setXYZ(j, rotated.x, rotated.y, rotated.z);
    }
  }
  position.needsUpdate = normal.needsUpdate = true;
}

export function fryStation(source, parent, food, material) {
  const basket = source.getObjectByName('fry-basket');
  const motion = { frying: true, yaw: source.rotation.y + PI, grip: new V(), normal: new V(), fingers: new V() };
  const bubbles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
    material('#ffe288', { roughness: 0.16, metalness: 0.17 }), 66);
  const cell = new THREE.Matrix4();
  bubbles.frustumCulled = false;
  bubbles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  parent.add(bubbles);
  parent.position.copy(source.position);
  parent.quaternion.copy(source.quaternion);
  food.mesh.position.copy(landing);
  let last;
  function draw(active, elapsed, remaining) {
    const current = active ? remaining : Infinity;
    if (current === last) return false;
    last = current;
    const moving = current < 3.72;
    basketPath(current, basket.position, basket.quaternion);
    if (!active) return true;
    motion.grip.copy(localGrip).applyQuaternion(basket.quaternion).add(basket.position)
      .applyQuaternion(source.quaternion).add(source.position);
    motion.hold = smooth(remaining, 0.018, 0.25);
    motion.roll = smooth(remaining, 0.67, 1.21) * (1 - smooth(remaining, 1.82, 2.44));
    // Turn out of the grip while the thumb and fingers open.
    turn.setFromAxisAngle(axisY, -0.44 * (1 - motion.hold)).premultiply(basket.quaternion).premultiply(source.quaternion);
    motion.normal.copy(normal).applyQuaternion(turn);
    motion.fingers.copy(fingers).applyQuaternion(turn);
    food.mesh.visible = moving && current <= 3.62;
    if (food.mesh.visible) fillGeometry(food, current);
    const heat = smooth(remaining, 2.67, 3.52) * smooth(elapsed, 0, 0.39);
    bubbles.visible = heat > 0;
    if (bubbles.visible) {
      for (let i = 0; i < bubbles.count; i++) {
        const age = (i * 0.67 + elapsed * (2.8 + 1.3 * sin(i * 23))) % 1;
        const r = heat * (0.005 + (i % 5) * 0.0016) * sin(PI * age);
        cell.makeScale(r, r * 0.74, r);
        cell.setPosition(contact.x + 0.085 * sin(i * 47 + 0.13 * age), oilY + 0.002 * age,
          contact.z + 0.148 * sin(i * 39));
        bubbles.setMatrixAt(i, cell);
      }
      bubbles.instanceMatrix.needsUpdate = true;
    }
    return moving;
  }
  return { motion, draw, dispose: () => bubbles.dispose() };
}
