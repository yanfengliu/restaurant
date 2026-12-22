import { MathUtils, Vector3 } from 'three';
import { aimEyes, eyeLine, lookAtPoint } from './gaze.js';
import { pencilTip } from './orderPad.js';

const { smoothstep: smooth } = MathUtils;
const point = new Vector3();

// Move from a dish name to its price, then down to the next line. The
// target follows the crease, including the brief lift off the table.
function read(card, elapsed) {
  const cycle = elapsed * 1.58;
  const t = cycle % 1;
  const price = smooth(t, 0.41, 0.52) - smooth(t, 0.85, 0.98);
  const row = Math.floor(cycle) % 3;
  const x = 0.058 - 0.158 * price;
  return point.set(x * Math.cos(card.fold), Math.abs(x) * Math.sin(card.fold), 0.026 - row * 0.036)
    .applyQuaternion(card.tilt).add(card.anchor);
}

// Both sides of the exchange use the actual posed head, including the
// chair slide and nod. All actors have finished their body pose this frame.
function face(people, subject) {
  const person = people.get(subject?.id);
  return person && eyeLine(person, point);
}

function attend(group, people, dt) {
  const u = group.userData, m = u.motion;
  const { service: s } = u.frame;
  const { plan } = u;
  const weight = m.actionWeight;
  const local = (p, amount = 1) => lookAtPoint(group, p.applyMatrix4(group.matrixWorld), amount, dt);
  const reply = s.conversation;
  if (s.chairGrip) {
    const grip = s.chairGrip;
    point.set(grip.x, group.position.y + 0.94, grip.z);
    return lookAtPoint(group, point, smooth(grip.weight, 0, 0.6), dt);
  }
  if (m.gesture === 'write' && m.writing) {
    // Look up to acknowledge the order, down at the marks and back to
    // the customer at the end of the second line.
    const other = face(people, plan.look);
    if (other && (m.writeTime < 0.57 || m.writeTime > 1.35)) {
      return lookAtPoint(group, other, smooth(weight, 0, 0.37), dt);
    }
    return local(pencilTip(m.writing.pencil, point), smooth(weight, 0.4, 0.89));
  }
  if (reply && !reply.server) return lookAtPoint(group, face(people, plan.waiter), 1, dt);
  if (m.gesture === 'menu' && m.hold) {
    return local(read(m.hold, Math.max(0, s.progress - 1.63)), smooth(weight, 0, 0.37));
  }
  if (m.sandwich) {
    point.copy(m.sandwich);
    point.y += 0.018;
    return local(point, weight);
  }
  if (m.fork) {
    point.set(0, 0, 0.163).applyQuaternion(m.fork.rotation).add(m.fork.position);
    return local(point, weight);
  }
  if (s.plating?.blade) return lookAtPoint(group, s.plating.blade, weight, dt);
  if (plan.dish) {
    point.copy(plan.dish);
    point.y += group.position.y;
    return lookAtPoint(group, point, 1, dt);
  }
  if (plan.waiter) return lookAtPoint(group, face(people, plan.waiter), 1, dt);
  if (plan.watch) {
    const subject = plan.watch;
    const p = face(people, subject) || point.set(subject.x + 0.5, 1.18, subject.z + 0.5);
    return lookAtPoint(group, p, smooth(u.observing, 0.025, 0.157), dt);
  }
  if (plan.look?.type && weight) {
    return lookAtPoint(group, point.set(plan.look.x + 0.5, 1.08, plan.look.z + 0.5), weight, dt);
  }
  // Follow the upcoming bend before the head catches up. Keep a walking
  // diner's gaze off the floor unless they are about to sit.
  return aimEyes(u.mesh, ((s.gaze || 0) - m.gaze) * m.walk, -0.092 * m.walk - 0.22 * (s.balance || 0), Infinity, 1, dt);
}

export function focus(group, people, dt) {
  if (dt === 0) return;
  const follow = attend(group, people, dt);
  const { mesh, motion } = group.userData;
  mesh.morphTargetInfluences[0] = motion.blink + (1 - motion.blink) * follow;
}
