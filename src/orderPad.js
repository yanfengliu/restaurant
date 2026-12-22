import * as THREE from 'three';

// The book travels sideways on the apron. Its back is toward the server's
// open palm. Put the pencil in a separate loop so both hands can reach it.
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'ZYX'));
const smooth = THREE.MathUtils.smoothstep;
export const padAngle = -0.27, pencilAngle = -0.54, paperHeight = 0.034;
const pad = {
  rest: v(-0.054, 0.975, 0.161), rotation: q(1.774, -3.162, 1.414),
  anchor: v(0, 0.020, 0), work: q(padAngle, 0, 0),
  offset: v(0, 0.0104, 0.065), normal: v(-0.149, 0.961, -0.234), fingers: v(0, 0.237, 0.972)
};
const pen = {
  rest: v(0.110, 1.006, 0.157), rotation: q(0.433, -0.91, -0.365),
  anchor: v(-0.012, 0, 0), work: q(0, 0, pencilAngle),
  offset: v(-0.031, 0.0328, 0.0436).applyQuaternion(q(0, 0, -pencilAngle)),
  normal: v(-0.899, -0.419, 0.124), fingers: v(-0.008, 0.3, 0.954)
};
const nib = v(-0.012, -0.093, 0).applyQuaternion(pen.work);
const rows = [[0.68, 0.929], [1.074, 1.363]];
const samples = 48;

function stroke(time, weight = 1) {
  const first = smooth(time, ...rows[0]), second = smooth(time, ...rows[1]);
  const across = smooth(time, 0.945, 1.066);
  // A late arrival or an interrupted order can leave the lead over an
  // unfinished line. Raise it before either wrist turns away from the page.
  const jump = 1 - smooth(time, 0.6, 0.674) + Math.sin(Math.PI * across) + smooth(time, 1.365, 1.49);
  const lift = Math.max(jump, 1 - smooth(weight, 0.86, 0.966));
  // The flat graphite tip meets the page along its lower edge.
  return v(-0.031 + 0.058 * (first - across) + 0.046 * second, paperHeight + 0.00033 + 0.022 * lift,
    0.022 - 0.043 * across + 0.006 * Math.sin(66 * time));
}

function ink(kit, book, from, to) {
  // Expose a strip at the same rate as the graphite travels. Use time
  // samples so that the width of the line follows the nib through turns.
  const points = [], triangles = [];
  const marks = Array.from({ length: samples + 1 }, (_, i) => stroke(from + (to - from) * i / samples));
  const tangents = marks.map((p, i) => p.clone().sub(marks[i - 1] || p).normalize()
    .add((marks[i + 1] || p).clone().sub(p).normalize()).normalize());
  for (let i = 0; i <= samples; i++) {
    const a = marks[i], j = i * 2;
    // Keep each end of the cross section ahead of the previous edge
    // and behind the next. Short chords alone miss very sharp turns.
    let width = 0.00096;
    for (const d of [-1, 1]) if (marks[i + d]) {
      const step = marks[i + d].clone().sub(a).dot(tangents[i + d]) * d;
      width = Math.min(width, 0.8 * step);
    }
    const side = tangents[i].clone().multiplyScalar(width);
    for (const sign of [-1, 1]) points.push(a.x + side.z * sign, paperHeight + 0.00012, a.z - side.x * sign);
    if (i) triangles.push(j - 2, j, j - 1, j, j + 1, j - 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  const mesh = kit.addMesh(book, geometry, kit.palette.deep);
  mesh.castShadow = false;
  return mesh;
}

export function orderPad(kit, hand, group) {
  const { box, softBox, cyl, material, palette } = kit;
  const { brass, enamel, lightwood, black } = palette;
  const book = hand('write', 'L');
  // 89 by 171 mm stock, with leather extending 5 mm beyond the page.
  softBox(book, 0.099, 0.008, 0.181, 0.0035, enamel, 0, 0.024, 0);
  box(book, 0.089, 0.006, 0.171, material('#f6fae9'), 0, 0.031, 0);
  box(book, 0.053, 0.003, 0.012, brass, 0, 0.0355, 0.078);
  box(book, 0.088, 0.0002, 0.012, palette.sage, 0, paperHeight, 0.06);
  for (let i = 0; i <= 9; i++) box(book, 0.082, 0.00015, 0.00083, palette.sage, 0, paperHeight, 0.052 - i * 0.014);
  box(book, 0.0009, 0.00015, 0.126, palette.sage, 0.032, paperHeight, -0.011);
  const pencil = hand('write');
  cyl(pencil, 0.006, 0.147, material('#a52b1d'), -0.012, 0, 0, 6);
  cyl(pencil, 0.002, 0.016, lightwood, -0.012, -0.081, 0, 6, 0.006);
  cyl(pencil, 0.00055, 0.004, black, -0.012, -0.091, 0, 6, 0.002);
  cyl(pencil, 0.0066, 0.012, brass, -0.012, 0.066, 0, 8);

  const belt = new THREE.Group();
  const leather = material('#834736'), edge = material('#4d2a21');
  const backing = new THREE.Group();
  backing.position.copy(pad.rest);
  backing.quaternion.copy(pad.rotation);
  belt.add(backing);
  softBox(backing, 0.073, 0.016, 0.176, 0.005, leather, 0, 0.028, 0);
  box(backing, 0.014, 0.046, 0.117, edge, 0, 0.046, 0);
  for (const z of [-0.065, 0.065]) {
    box(backing, 0.01, 0.025, 0.028, leather, 0.0548, 0.0075, z);
    box(backing, 0.012, 0.004, 0.028, leather, 0.045, -0.0035, z);
    cyl(backing, 0.003, 0.002, brass, 0.047, -0.006, z, 8);
  }
  const sleeve = new THREE.Group();
  sleeve.position.copy(pen.rest); sleeve.quaternion.copy(pen.rotation);
  belt.add(sleeve);
  kit.craft.hoop(sleeve, 0.0085, 0.0023, brass, 0, -0.066, 0, 12);
  kit.craft.turned(sleeve, [[0, -0.097], [0.0095, -0.097], [0.0095, -0.067], [0.007, -0.067], [0.007, -0.095], [0, -0.095]], leather, 0, 0, 0, 12);
  box(belt, 0.037, 0.057, 0.033, leather, 0.108, 0.938, 0.106);
  kit.groupProp?.(book);
  kit.groupProp?.(pencil);
  kit.groupProp?.(belt);
  const lines = rows.map(([from, to]) => ink(kit, book, from, to));
  group.add(belt);
  group.userData.notebook = { book, pencil, belt, lines };
}

function lift(tool, waist, rotation, working, weight) {
  const left = tool === pad;
  const rise = smooth(weight, 0.45, 0.564);
  const amount = smooth(weight, 0.542, 0.960);
  const spin = smooth(weight, 0.59, 0.946);
  const origin = tool.rest.clone().applyMatrix4(waist);
  const orientation = rotation.clone().multiply(tool.rotation);
  if (rise) {
    const end = tool.anchor.clone().applyQuaternion(tool.work).add(working);
    const clear = left ? v(-0.019, 0, 0) : v(0, 0.034, 0);
    origin.addScaledVector(clear.applyQuaternion(orientation), rise);
    origin.lerp(end, amount);
    const out = 4 * amount * (1 - amount);
    origin.y += (left ? 0.035 : 0.037) * out;
    origin.z += (left ? 0.044 : 0.027) * out;
    origin.x += (left ? -0.02 : 0.064) * out;
    orientation.slerp(tool.work, spin);
  }
  origin.sub(tool.anchor.clone().applyQuaternion(orientation));
  return { origin, orientation };
}

function take(group, pose, tool, amount, reach) {
  const left = tool === pad;
  const orientation = pose.orientation.clone().multiply(tool.work.clone().invert());
  const point = pose.origin.clone().sub(tool.offset.clone().applyQuaternion(pose.orientation));
  const forward = group.quaternion.clone().multiply(orientation);
  group.userData.motion.elbows = THREE.MathUtils.lerp(left ? 0.46 : 0.55, 0.20, smooth(amount, 0.48, 0.93));
  const weight = left ? smooth(amount, 0, 0.45) : smooth(amount, 0, 0.41);
  if (left) {
    point.z += 0.092 * Math.sin(Math.PI * weight);
  } else {
    const retreat = 1 - smooth(amount, 0.365, 0.45);
    point.addScaledVector(v(0.055, 0.017, -0.024).applyQuaternion(pose.orientation), retreat);
  }
  reach(group, left ? 'L' : 'R', weight, point, tool.normal.clone().applyQuaternion(forward), tool.fingers.clone().applyQuaternion(forward));
}

// A common rest frame makes the two props ride the turning pelvis, even
// while the server is walking. All transforms below are local to the actor.
function beltFrame(group) {
  const { bones, skeleton } = group.userData;
  const waist = bones.pelvis;
  return group.matrixWorld.clone().invert().multiply(waist.matrixWorld).multiply(skeleton.boneInverses[skeleton.bones.indexOf(waist)]);
}

export function writeOrder(group, weight, wave, reach) {
  const waist = beltFrame(group);
  const rotation = new THREE.Quaternion().setFromRotationMatrix(waist);
  const base = v(-0.08, 1.147 + wave * 0.005, 0.43);
  const m = group.userData.motion;
  const tip = stroke(m.writeTime, weight).applyQuaternion(pad.work).add(base);
  const page = lift(pad, waist, rotation, base, weight);
  const pencil = lift(pen, waist, rotation, tip.sub(nib), weight);
  take(group, page, pad, weight, reach);
  take(group, pencil, pen, weight, reach);
  m.writing = { page, pencil, waist };
}

// Local point at the graphite. Both the writing stroke and the server's
// line of sight follow the same rotating pencil.
export function pencilTip(pencil, out) {
  return out.set(-0.012, -0.093, 0).applyQuaternion(pencil.orientation).add(pencil.origin);
}

export function dressServer(group) {
  const { notebook, motion, data } = group.userData;
  const active = motion.gesture === 'write' && motion.writing;
  const visible = Boolean(active || (data.priorities?.serving && data.priorities.serving !== 'off'));
  const { book, pencil, belt, lines } = notebook;
  book.visible = pencil.visible = belt.visible = visible;
  if (!visible) return;
  const waist = active ? active.waist : beltFrame(group);
  belt.position.setFromMatrixPosition(waist);
  belt.quaternion.setFromRotationMatrix(waist);
  for (const [tool, item, pose] of [[book, pad, active?.page], [pencil, pen, active?.pencil]]) {
    const { origin, orientation } = pose || lift(item, waist, belt.quaternion, null, 0);
    tool.position.copy(origin);
    tool.quaternion.copy(orientation);
  }
  for (let i = 0; i < lines.length; i++) {
    const [a, b] = rows[i];
    const n = active ? THREE.MathUtils.clamp(Math.round(samples * (motion.writeTime - a) / (b - a)), 0, samples) : 0;
    lines[i].visible = n > 0;
    lines[i].geometry.setDrawRange(0, 6 * n);
  }
}
