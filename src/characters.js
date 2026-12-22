import * as THREE from 'three';
import { configureCharacterMaterial } from './wardrobe.js';
import { template, surfaceData, surfaceGeometry, gripArc } from './characterSurface.js';
import { graspHandle } from './turner.js';
import { holdMenu } from './menu.js';
import { holdSandwich } from './sandwich.js';
import { bitePose } from './cutlery.js';
import { placeFoot } from './footwork.js';
import { writeOrder, dressServer } from './orderPad.js';
import asset from './assets/character.json' with { type: 'json' };

const clamp = THREE.MathUtils.clamp;
const up = new THREE.Vector3(0, 1, 0), front = new THREE.Vector3(0, 0, 1);
const rest = asset.bones.map(bone => {
  const matrix = new THREE.Matrix4().fromArray(bone.local);
  const position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3();
  matrix.decompose(position, quaternion, scale);
  const world = new THREE.Matrix4().fromArray(bone.inverse).invert();
  return { position, quaternion, scale, world, orientation: new THREE.Quaternion().setFromRotationMatrix(world) };
});
const names = Object.fromEntries(asset.bones.map((bone, i) => [bone.name, i]));
const neckUp = up.clone().applyQuaternion(rest[names.neck].orientation.clone().invert());

export function appearanceKey(data, isStaff) {
  const skills = data.skills;
  return JSON.stringify([isStaff, isStaff ? null : data.id, data.name, skills?.cooking, skills?.speed, skills?.clumsiness]);
}

export function createCharacter(data, isStaff = true, detail = false, prepared) {
  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const seed = [...String(data.name || data.id || 'Guest')].reduce((sum, c) => sum + c.charCodeAt(0), 0);
  const geometry = surfaceGeometry(prepared ?? surfaceData(data, isStaff, detail));
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  configureCharacterMaterial(material);
  const mesh = new THREE.SkinnedMesh(geometry, material); mesh.castShadow = mesh.receiveShadow = true; body.add(mesh);
  const bones = asset.bones.map((bone, i) => {
    const result = new THREE.Bone(); result.name = bone.name;
    result.position.copy(rest[i].position); result.quaternion.copy(rest[i].quaternion); result.scale.copy(rest[i].scale);
    return result;
  });
  bones.forEach((bone, i) => (asset.bones[i].parent < 0 ? mesh : bones[asset.bones[i].parent]).add(bone));
  const inverses = asset.bones.map(bone => new THREE.Matrix4().fromArray(bone.inverse));
  // A wide sandwich needs an opposed thumb. Give each guest two extra
  // joints without changing the source rig, fork pose or morph textures.
  if (!isStaff) {
    for (const side of ['L', 'R']) {
      const sign = side === 'L' ? -1 : 1;
      const joint = new THREE.Bone(), hand = names['hand' + side];
      joint.name = 'thumb' + side;
      joint.position.set(0.37 * sign, 0.778, 0.033).applyMatrix4(inverses[hand]);
      bones[hand].add(joint);
      bones.push(joint);
      const inverse = new THREE.Matrix4().makeTranslation(joint.position.clone().negate());
      inverses.push(inverse.multiply(inverses[hand]));
    }
  }
  // Share the forearm pivot and bind pose. These siblings support the
  // elbow surface through a deep bend without moving the wrist or hand.
  for (const side of ['L', 'R']) {
    const forearm = names['forearm' + side], joint = bones[forearm].clone(false);
    joint.name = 'elbow' + side;
    bones[forearm].parent.add(joint);
    bones.push(joint);
    inverses.push(inverses[forearm].clone());
  }
  const skeleton = new THREE.Skeleton(bones, inverses);
  mesh.updateMatrixWorld(true); mesh.bind(skeleton, new THREE.Matrix4()); skeleton.computeBoneTexture();
  // This envelope includes the inspected poses, interpolations, and the bounded
  // runtime IK reach. Raycasting still tests the actual skinned triangles.
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.72, 0.20), 1.55);
  mesh.boundingBox = null;
  const carried = new THREE.Group(); carried.visible = false; bones[names.handR].add(carried);
  const palmLocal = rest[names.handR].world.clone().invert().multiply(new THREE.Matrix4().makeTranslation(0.35, 0.777, 0.050));
  carried.position.setFromMatrixPosition(palmLocal);
  const indicator = new THREE.Group(), token = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.035, 12), new THREE.MeshStandardMaterial({ color: '#e3c982' }));
  token.rotation.x = Math.PI / 2; indicator.add(token); indicator.visible = false; group.add(indicator);
  const byName = Object.fromEntries(bones.map(bone => [bone.name, bone]));
  const palms = Object.fromEntries(['L', 'R'].map(side => {
    const sign = side === 'L' ? -1 : 1, index = names[`hand${side}`];
    return [side, new THREE.Vector3(sign * 0.35, 0.777, 0.024).applyMatrix4(rest[index].world.clone().invert())];
  }));
  let disposed = false;
  group.userData = {
    objectId: data.id, data, isStaff, seed, body, mesh, bones: byName, skeleton, carried, indicator, baseY: 0,
    head: byName.head, leftLeg: byName.thighL, rightLeg: byName.thighR,
    leftArm: byName.upperArmL, rightArm: byName.upperArmR,
    lowerLegs: [byName.shinL, byName.shinR], feet: [byName.footL, byName.footR], forearms: [byName.forearmL, byName.forearmR],
    appearance: appearanceKey(data, isStaff), palms, motion: { initialized: false, cycle: 0.72, walk: 0, seated: 0, carry: 0, feet: {} },
    disposeCharacter() {
      if (disposed) return; disposed = true;
      skeleton.dispose(); geometry.dispose(); material.dispose(); token.geometry.dispose(); token.material.dispose();
    },
  };
  updateCharacter(group, { snap: true });
  group.userData.motion.initialized = false;
  return group;
}

function worldPoint(bone) { return new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld); }
function worldOrientation(bone) { return new THREE.Quaternion().setFromRotationMatrix(bone.matrixWorld); }
// During IK, update only the joint and its immediate follower when needed.
// The full pose pass below updates held dishes after the wrist settles.
function setWorldOrientation(bone, orientation) {
  bone.quaternion.copy(worldOrientation(bone.parent).invert().multiply(orientation));
  bone.updateWorldMatrix();
}
function turn(bone, radians, axis = new THREE.Vector3(1, 0, 0)) {
  const index = names[bone.name], localAxis = axis.clone().applyQuaternion(rest[index].orientation.clone().invert());
  bone.quaternion.multiplyQuaternions(rest[index].quaternion, new THREE.Quaternion().setFromAxisAngle(localAxis, radians));
}
function aim(bone, target) {
  const orientation = worldOrientation(bone);
  const axis = new THREE.Vector3(0, 0, -1).applyQuaternion(orientation);
  const direction = target.clone().sub(worldPoint(bone)).normalize();
  const delta = new THREE.Quaternion().setFromUnitVectors(axis.normalize(), direction);
  setWorldOrientation(bone, delta.multiply(orientation));
}
function solveLimb(upper, lower, end, target, bend) {
  const origin = worldPoint(upper), a = origin.distanceTo(worldPoint(lower)), b = worldPoint(lower).distanceTo(worldPoint(end));
  const direction = target.clone().sub(origin), distance = clamp(direction.length(), Math.abs(a - b) + 0.0001, a + b - 0.0001); direction.normalize();
  const along = (a * a - b * b + distance * distance) / (2 * distance);
  const normal = bend.clone().addScaledVector(direction, -bend.dot(direction)).normalize();
  const joint = origin.clone().addScaledVector(direction, along).addScaledVector(normal, Math.sqrt(Math.max(0, a * a - along * along)));
  aim(upper, joint);
  lower.updateWorldMatrix();
  aim(lower, origin.addScaledVector(direction, distance));
}
function palmOrientation(side, direction, normal) {
  const localLong = new THREE.Vector3(0, 0, -1), localNormal = front.clone().applyQuaternion(rest[names[`hand${side}`]].orientation.clone().invert());
  const basis = (long, palm) => {
    const normalAxis = palm.clone().normalize(), sideAxis = normalAxis.clone().cross(long).normalize(), longAxis = sideAxis.clone().cross(normalAxis).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(sideAxis, normalAxis, longAxis));
  };
  return basis(direction, normal).multiply(basis(localLong, localNormal).invert());
}
const thumbFrames = {};
for (const side of ['L', 'R']) {
  const hand = rest[names['hand' + side]].orientation;
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(hand);
  const lateral = front.clone().cross(forward).normalize();
  const basis = new THREE.Matrix4().makeBasis(lateral, front, lateral.clone().cross(front));
  thumbFrames[side] = hand.clone().invert().multiply(new THREE.Quaternion().setFromRotationMatrix(basis));
}

function oppose(joint, side, hand, weight) {
  const rotation = joint.quaternion;
  if (!hand || !weight) return rotation.identity();
  const axis = hand.axis.clone().applyQuaternion(thumbFrames[side]);
  rotation.setFromAxisAngle(axis, weight * hand.angle);
}

function twist(bone, angle) {
  bone.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, -1), angle));
}
function signedPalmTurn(bone, normal) {
  const orientation = worldOrientation(bone);
  const axis = new THREE.Vector3(0, 0, -1).applyQuaternion(orientation);
  const local = front.clone().applyQuaternion(rest[names[bone.name]].orientation.clone().invert());
  const current = local.applyQuaternion(orientation);
  current.addScaledVector(axis, -current.dot(axis)).normalize();
  const desired = normal.clone().addScaledVector(axis, -normal.dot(axis)).normalize();
  return Math.atan2(axis.dot(current.clone().cross(desired)), current.dot(desired));
}
function foldElbow(upper, lower, wrist, normal, orientation, side) {
  // Use the elbow plane as the reference for the forearm. Measure
  // rotation with the wrist straight, as if the fingertips followed it.
  const sign = side === 'R' ? 1 : -1;
  const elbow = worldPoint(lower);
  const axis = wrist.clone().sub(elbow).normalize();
  const inward = worldPoint(upper).sub(elbow);
  inward.addScaledVector(axis, -axis.dot(inward)).normalize();
  const fingers = new THREE.Vector3(0, 0, -1).applyQuaternion(orientation);
  const straight = normal.clone().applyQuaternion(new THREE.Quaternion().setFromUnitVectors(fingers, axis));
  // A diner goes from palm down to fingers wrapped around the food.
  // Keep the roll continuous either side of palm down.
  const flex = signedPalmTurn(upper, axis);
  const turn = Math.PI / 2 + Math.atan2(-inward.dot(straight), sign * axis.dot(inward.clone().cross(straight)));
  twist(upper, flex + sign * 0.285 * turn);
  upper.updateWorldMatrix();
  lower.updateWorldMatrix();
  aim(lower, wrist);
  const neutral = signedPalmTurn(lower, inward);
  twist(lower, neutral + sign * clamp(turn * 0.87, -1.3, 2.5));
  lower.updateWorldMatrix();
}

function armContact(group, side, palm, normal, direction, grip) {
  const u = group.userData, upper = u.bones[`upperArm${side}`], lower = u.bones[`forearm${side}`], hand = u.bones[`hand${side}`];
  const orientation = palmOrientation(side, direction, normal);
  const wrist = palm.clone().sub(u.palms[side].clone().applyQuaternion(orientation));
  const bend = up.clone().negate();
  const spread = side === 'R' && u.motion.corner ? 0.634 * u.motion.rim : u.motion.elbows;
  if (spread) {
    // Spread the elbow out from the ribs above a sink curb or far cover.
    const outward = new THREE.Vector3(side === 'L' ? -1 : 1, 0.34, -0.48).applyQuaternion(group.quaternion);
    bend.lerp(outward, spread);
  }
  solveLimb(upper, lower, hand, wrist, bend);
  if (grip === 'table') {
    foldElbow(upper, lower, wrist, normal, orientation, side);
  } else {
    // Use the same branch through the draw from the apron or the turn of
    // the pan. Mirroring the counter also mirrors the supporting hand.
    const note = side === 'R' && u.motion.gesture === 'write';
    const roll = () => {
      const angle = signedPalmTurn(lower, normal);
      if (!note && grip !== 'pan') return angle;
      const sign = side === 'R' ? 1 : -1;
      const turn = sign * angle;
      return sign * Math.max(-2.89, turn > (note ? 1.2 : 2.16) ? turn - 2 * Math.PI : turn);
    };
    twist(upper, roll() * 0.35);
    upper.updateWorldMatrix();
    lower.updateWorldMatrix();
    aim(lower, wrist);
    twist(lower, roll() * 0.65);
    lower.updateWorldMatrix();
  }
  setWorldOrientation(hand, orientation);
}

// Pretransform each weighted shoe point into its influencing bones' local
// frames once. This is the same linear skinning as the shader (identity bind),
// including blended heel vertices, without 124 matrix products per actor.
const sole = template.shoes.map(index => {
  const weights = [];
  for (let j = 4 * index; j < 4 * index + 4; j++) {
    const w = Math.fround(template.skinWeight[j]);
    if (!w) continue;
    const bone = template.skinIndex[j];
    const v = new THREE.Vector3().fromArray(template.positions, 3 * index);
    v.applyMatrix4(new THREE.Matrix4().fromArray(asset.bones[bone].inverse)).multiplyScalar(w);
    weights.push({ bone, x: v.x, y: v.y, z: v.z, w });
  }
  return weights;
});

function groundCharacter(group, support) {
  const u = group.userData;
  let gap = Infinity;
  for (const weights of sole) {
    let x = 0, y = 0, z = 0;
    for (const p of weights) {
      const m = u.skeleton.bones[p.bone].matrixWorld.elements;
      x += m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12] * p.w;
      y += m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13] * p.w;
      z += m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14] * p.w;
    }
    gap = Math.min(gap, y - support(x, z));
  }
  u.body.position.y -= gap;
  u.body.updateMatrixWorld(true);
  u.mesh.boundingBox = null;
  u.indicator.position.y = u.bones.head.matrixWorld.elements[13] - group.position.y + 0.51;
}



// Solve contacts in the actor's frame, then put the wrists back under the
// skinned armature. The same palm anchors drive utensils and actual tableware.
const down = new THREE.Vector3(0, -1, 0);
const crossBody = new THREE.Vector3(1, 0, 0);
const rimDistance = 0.157, rimRise = 0.054;

// A shallow plate sits between the finger pads and thumb. The deeper
// bowl needs a higher thumb and a curled index finger against its wall.
// The offsets locate the actual palm, not the point on the glazed lip.
function edgeGrip(side, yaw, pitch, roll, curl, keys) {
  // Pairs in mm measured against the swept fingertips and ceramic profile.
  // Interpolate uniformly in time. A straight lift would cross the foot ring.
  const path = new THREE.CatmullRomCurve3(keys.map(([reach, height]) =>
    new THREE.Vector3(reach * 0.001, (height + 26) * 0.001, 0)), false, 'catmullrom', 0.43);
  return { side, yaw, pitch, roll, curl, path };
}
const edgeGrips = {
  plate: edgeGrip(0.03675, 0.174, -0.08, 0.635, 0.071, [
    [0, -26], [15, -30], [29, -33], [44, -35], [59, -35], [73, -35], [88, -35], [103, -35],
    [117, -35], [132, -35], [147, -35], [163, -35], [180, -33], [198, -29], [219, -23],
    [247, -19], [269, -6], [268, 10], [254, 23], [240, 30], [232.92, 31.96],
  ]),
  bowl: edgeGrip(0.03184, 0.197, 0.0565, -0.474, 0.533, [
    [0, -26], [15, -30], [30, -33], [44, -35], [59, -35], [74, -35], [89, -35], [104, -35],
    [119, -35], [133, -35], [149, -35], [165, -35], [181, -32], [199, -27], [218, -17],
    [235, -5], [244, 11], [249, 21], [248, 31], [236, 38], [235.15, 40.15],
  ]),
};
const mouthInHead = new THREE.Vector3(0, 1.536, 0.109).applyMatrix4(rest[names.head].world.clone().invert());
const smooth = THREE.MathUtils.smoothstep;

function reach(group, side, weight, point, normal, direction, grip) {
  if (weight < 0.001) return;
  const { bones } = group.userData;
  const arm = [bones['upperArm' + side], bones['forearm' + side], bones['hand' + side]];
  const relaxed = weight < 0.999 ? arm.map(bone => bone.quaternion.clone()) : null;
  armContact(group, side, point.applyMatrix4(group.matrixWorld), normal, direction, grip);
  if (relaxed) {
    arm.forEach((bone, index) => bone.quaternion.slerp(relaxed[index], 1 - weight));
    arm[0].updateWorldMatrix(false, true);
  }
}

// Speech keys come from the two-person exchange. For a meal, open ahead
// of contact, close on the food and chew as the hands lower. The motion
// ends before the next reach, even for a particularly quick diner.
export function articulation(service, bitePhase, weight) {
  const reply = service.conversation;
  if (reply) return reply.words;
  if (!service.meal) return 0;
  const open = smooth(bitePhase, 0.334, 0.435) - smooth(bitePhase, 0.479, 0.551);
  const chewing = smooth(bitePhase, 0.547, 0.595) - smooth(bitePhase, 0.86, 0.97);
  const angle = (bitePhase - 0.555) * service.meal.interval * 11.65;
  const amount = 0.25 + 0.17 * Math.sin(angle + 0.22 * Math.sin(angle));
  return weight * ((service.action === 'sandwich' ? 0.97 : 0.71) * open + amount * chewing);
}

// Relative placement within the hand stays fixed while raising the tool,
// solving against the blade, and withdrawing at the end of the ticket.
const turnerInHand = [false, true].map(flip => {
  const grasp = graspHandle('tool', flip, new THREE.Vector3(), new THREE.Quaternion());
  return { offset: grasp.palm, rotation: palmOrientation(grasp.side, grasp.direction, grasp.normal).invert() };
});

function skilletArms(group, pose, weight, forward) {
  const m = group.userData.motion;
  const pan = graspHandle('pan', pose.flip, pose.grip, pose.gripRotation);
  const tool = graspHandle('tool', pose.flip, pose.tool, pose.rotation);
  const fold = pose.fold;
  if (fold) {
    pan.palm.lerp(pose.cover, fold);
    pan.palm.y += 0.108 * Math.sin(fold * Math.PI);
    pan.normal.lerp(down, fold).normalize();
    pan.direction.lerp(forward, fold).normalize();
  }
  for (const hand of [pan, tool]) {
    m.elbows = hand === tool ? pose.spread : hand.spread;
    reach(group, hand.side, weight, group.worldToLocal(hand.palm), hand.normal, hand.direction, hand === pan ? 'pan' : 'tool');
  }
  m.panCurl = pan.curl * (1 - smooth(fold, 0, 0.32));
  m.toolCurl = tool.curl;
  m.flip = pose.flip;
}

function serviceArms(group, heading, forward, distance, service) {
  const u = group.userData, m = u.motion;
  const { clock = 0, action = '', progress = 0, handoff = null } = service ?? {};
  const active = m.gesture;
  const weight = m.actionWeight;
  const wave = Math.sin(clock * 5.2 + u.seed);
  const right = crossBody.clone().applyQuaternion(heading);
  const left = right.clone().negate();
  m.bite = 0;
  m.sandwich = null;
  m.hold = null;
  m.fork = null;
  if (service?.resting && m.seated > 0.001) {
    // Brace against the upper legs, following their actual changing angle.
    // Move outward first so relaxed arms clear the knees during the rise.
    const free = 1 - smooth(m.seated, 0.45, 0.97);
    const weight = smooth(m.seated, 0.013, 0.482);
    for (const side of ['L', 'R']) {
      const hip = worldPoint(u.bones['thigh' + side]);
      const knee = worldPoint(u.bones['shin' + side]);
      const leg = knee.clone().sub(hip).normalize();
      const normal = leg.clone().cross(right).normalize();
      const centre = hip.lerp(knee, 0.63).addScaledVector(normal, 0.111 + 0.04 * Math.sin(free * Math.PI))
        .addScaledVector(side === 'L' ? left : right, 0.009 + free * 0.16);
      reach(group, side, weight, group.worldToLocal(centre), normal.negate(), leg);
    }
  } else if (m.seated > 0.001 || service?.rising) {
    // On standing the chair slides back before the hands release. Keep
    // controlling the wrists until the fingertips are beyond the oak.
    const rising = service?.rising;
    const brace = rising ? 1 - smooth(progress, 0.114, 0.435) : m.seated;
    const edge = Math.max(0.35, distance - 0.43 - (rising ? service.chairSlide : 0));
    const palmLeft = new THREE.Vector3(-0.25, 0.868, edge);
    const palmRight = new THREE.Vector3(0.25, 0.868, edge);
    let recover = 0;
    if (service) {
      // Keep the working hand between the card and the fork. Shift the
      // fingertips occasionally, lifting them over the folded linen.
      const beat = clock * 0.94 + u.seed;
      const shift = smooth(Math.cos(beat), 0.14, 0.97);
      const restTime = Math.sin(2.3 * clock + u.seed);
      palmLeft.set(-0.19 - 0.007 * restTime, 0.899, edge + 0.018);
      palmRight.set(0.19, 0.8955 + 0.007 * shift, edge + 0.013 * Math.sin(beat) * shift);
      if (action === 'sandwich' && service.meal) {
        // Widen the resting hands during the approach, before the first
        // grip can engage. Gather them again over the last empty plate.
        const ready = smooth(progress, 0, 0.33) * smooth(service.meal.duration - progress, 0.015, 0.302);
        palmLeft.lerp(new THREE.Vector3(-0.217 - 0.01 * restTime, 0.9, edge - 0.016), ready);
        palmRight.lerp(new THREE.Vector3(0.217, 0.9, edge - 0.011 + 0.01 * restTime), ready);
      }
      if (active === 'sandwich' && service.meal) {
        const mouth = group.worldToLocal(mouthInHead.clone().applyMatrix4(u.bones.head.matrixWorld));
        const hold = holdSandwich(service.meal, progress, distance, mouth, weight);
        m.hold = hold;
        palmLeft.lerp(hold.left.palm.clone().applyQuaternion(hold.tilt).add(hold.anchor), hold.grip);
        palmRight.lerp(hold.right.palm.clone().applyQuaternion(hold.tilt).add(hold.anchor), hold.grip);
        const clearance = Math.sin(Math.PI * hold.grip) * 0.052;
        palmLeft.y += clearance; palmRight.y += clearance;
        m.bite = hold.lift;
        m.sandwich = hold.center;
      }
      if (action === 'eat' && service.meal) {
        const mouth = group.worldToLocal(mouthInHead.clone().applyMatrix4(u.bones.head.matrixWorld));
        const fork = bitePose(service.meal, progress, distance, mouth);
        m.bite = fork.lift;
        m.fork = fork;
        // Close on the handle before lifting it from the linen.
        const take = smooth(progress, 0.05, 0.431) * smooth(service.meal.duration - progress, 0, 0.116);
        fork.take = take;
        palmRight.lerp(fork.palm, take);
        const clear = Math.sin(take * Math.PI);
        palmRight.x += clear * 0.024;
        palmRight.y += clear * 0.041;
      }
      if (action === 'accept' || (service.meal && progress < 0.337)) {
        // Clear the edge horizontally before dropping to the lap. Reversing
        // this path lifts the fingertips above the timber ahead of the reach.
        const clear = service.meal ? 1 - smooth(progress, 0, 0.337) : smooth(service.receiving ?? 0.41, 0, 0.41);
        const withdraw = smooth(clear, 0, 0.62), lower = smooth(clear, 0.49, 1);
        recover = 0.61 * withdraw * (1 - lower);
        for (const hand of [palmLeft, palmRight]) {
          hand.x = THREE.MathUtils.lerp(hand.x, Math.sign(hand.x) * 0.156, withdraw);
          hand.z = THREE.MathUtils.lerp(hand.z, 0.203, withdraw);
          hand.y = THREE.MathUtils.lerp(hand.y, 0.712, lower) + 0.037 * Math.sin(Math.PI * withdraw);
        }
      }
    }
    const supporting = down.clone(), normal = down.clone();
    const dir = forward.clone(), offHand = forward.clone();
    // Roll each palm towards its own thigh during the change of height.
    // Reverse this path while settling, with hands nearer the knees.
    const draw = rising ? smooth(progress, 0, 0.185) : 1 - smooth(m.seated, 0.51, 1);
    if (rising) {
      const lift = 0.034 * Math.sin(Math.PI * draw);
      palmLeft.lerp(new THREE.Vector3(-0.315, 0.851, 0.238), draw);
      palmRight.lerp(new THREE.Vector3(0.315, 0.851, 0.238), draw);
      palmLeft.y += lift;
      palmRight.y += lift;
    } else {
      const slide = smooth(service?.chairSlide || 0, 0, 0.116);
      const tuck = Math.max(active === 'menu' ? slide ** 0.375 : slide, 1 - smooth(m.seated, 0.82, 0.998));
      palmLeft.lerp(new THREE.Vector3(-0.219, 0.912, 0.238), tuck);
      palmRight.lerp(new THREE.Vector3(0.219, 0.912, 0.238), tuck);
      palmLeft.y -= 0.068 * draw;
      palmRight.y -= 0.068 * draw;
      if (active === 'menu') {
        m.hold = holdMenu(weight, distance, clock, palmLeft, palmRight);
        recover = m.hold.recover;
      }
    }
    if (draw) {
      const pitch = (rising ? -0.36 : 0.64) * draw, roll = (rising ? Math.PI / 2 : 1.44) * draw;
      offHand.applyAxisAngle(right, pitch);
      dir.applyAxisAngle(right, pitch);
      supporting.applyAxisAngle(forward, roll).applyAxisAngle(right, pitch);
      normal.applyAxisAngle(forward, -roll).applyAxisAngle(right, pitch);
      m.elbows = (rising ? 0.171 : 0.066) * draw;
    }
    const grip = m.hold;
    // Clear the oak with the full sleeve before the hands close. Relax
    // the elbows as the forearms rise, keeping the palm anchors fixed.
    const flare = m.sandwich ? 0.442 * smooth(grip.grip, 0.04, 0.64) * (1 - smooth(grip.lift, 0, 0.46)) : 0;
    if (grip) {
      const reach = grip.grip;
      const orientation = heading.clone().multiply(grip.tilt);
      supporting.lerp(grip.left.normal.clone().applyQuaternion(orientation), reach).normalize();
      offHand.lerp(grip.left.direction.clone().applyQuaternion(orientation), reach).normalize();
      normal.lerp(grip.right.normal.clone().applyQuaternion(orientation), reach).normalize();
      dir.lerp(grip.right.direction.clone().applyQuaternion(orientation), reach).normalize();
      m.elbows = flare + grip.left.elbow * reach * (0.7 + 0.3 * grip.lift);
    }
    if (recover) supporting.applyAxisAngle(right, -recover);
    reach(group, 'L', brace, palmLeft, supporting, offHand, 'table');
    if (grip) m.elbows = flare + grip.right.elbow * grip.grip * (0.7 + 0.3 * grip.lift);
    if (m.fork) {
      m.elbows = (0.55 - 0.13 * m.fork.hold - 0.2 * m.fork.lift) * m.fork.take;
      normal.lerp(m.fork.normal.applyQuaternion(heading), m.fork.take).normalize();
      dir.lerp(m.fork.long.applyQuaternion(heading), m.fork.take).normalize();
    }
    if (recover) normal.applyAxisAngle(right, -recover);
    reach(group, 'R', brace, palmRight, normal, dir, 'table');
  }
  if (service?.chairGrip) {
    const grip = service.chairGrip;
    // Lift over the crown before wrapping the fingertips down its front.
    // Keep the elbow outside the ribs as the post moves under the hand.
    const sign = grip.side === 'L' ? -1 : 1;
    const target = group.worldToLocal(new THREE.Vector3(grip.x, group.position.y + 0.98836, grip.z));
    const normal = new THREE.Vector3(0.176 * sign, -0.978, -0.108).applyQuaternion(heading);
    const direction = new THREE.Vector3(-0.107 * sign, -0.128, 0.986).applyQuaternion(heading);
    const pulled = service.chairSlide > 0.1;
    const clear = new THREE.Vector3(0.29 * sign, 0.98, pulled ? 0.128 : 0.18);
    target.lerp(clear, 1 - smooth(grip.weight, 0.565, pulled ? 1 : 0.942));
    target.y += (pulled ? 0.118 : 0.15) * Math.sin(grip.weight * Math.PI);
    m.elbows = 0.24 + service.chairSlide * 0.53;
    reach(group, grip.side, 1 - (1 - grip.weight) ** 2, target, normal, direction);
    m.elbows = 0;
  }
  if (m.seated < 0.01 && weight > 0.001) {
    const stir = 5.3 * clock + 0.38 * Math.sin(4 * clock);
    const chop = Math.sin(11 * clock);
    if (active === 'fry' && service?.plating?.frying) {
      const { hold, grip, fingers, normal, roll } = service.plating;
      m.elbows = 0.19 + 0.382 * roll;
      // Open away from the grip so the thumb clears the wood on release.
      const tool = group.worldToLocal(grip.clone().addScaledVector(normal, -0.0265 - (1 - hold) * 0.053));
      tool.y -= (1 - hold) * 0.033;
      reach(group, 'R', weight, tool, normal, fingers);
      const spare = new THREE.Vector3(-0.28 - roll * 0.061, 1.034 + 0.012 * wave, 0.399);
      reach(group, 'L', weight, spare, down, forward);
    }
    if (active === 'cook' && service?.plating?.tool) {
      skilletArms(group, service.plating, weight, forward);
    }
    if (active === 'fry' || active === 'cook') {
      if (action === active && service?.plating) {
        // A ticket releases its cook on the ready tick. Blend out from
        // these rotations instead of locking a hand to a vanished target.
        m.workRelease ??= ['upperArmL', 'forearmL', 'handL', 'upperArmR', 'forearmR', 'handR']
          .map(name => ({ bone: u.bones[name], pose: new THREE.Quaternion() }));
        for (const { bone, pose } of m.workRelease) pose.copy(bone.quaternion);
      } else if (m.workRelease) {
        for (const { bone, pose } of m.workRelease) bone.quaternion.slerp(pose, weight);
      }
    }
    if (active === 'prep') {
      const offHand = new THREE.Vector3(-0.138, 1.034, 0.515);
      const toolHand = new THREE.Vector3(0.206 + 0.035 * Math.sin(stir), 1.074 + 0.052 * chop, 0.534 + 0.045 * Math.sin(stir));
      reach(group, 'L', weight, offHand, down, forward);
      reach(group, 'R', weight, toolHand, left, forward);
    }
    if (active === 'write') writeOrder(group, weight, wave, reach);
    if (active === 'clean') {
      reach(group, 'L', weight, new THREE.Vector3(-0.16, 1.005, 0.52 - 0.025 * wave), down, forward);
      reach(group, 'R', weight, new THREE.Vector3(0.12 + wave * 0.16, 1.002, 0.56 + 0.06 * Math.cos(clock * 5.2 + u.seed)), down, forward);
    }
  }
  // Interpolate in contact space from the lip of the worktop to a level
  // forearm. A pickup starts BEFORE the engine switches the dish owner.
  if (service?.parcel?.hold) {
    const { hold, leftHandle, rightHandle, across, along } = service.parcel;
    m.elbows = 0.17;
    reach(group, 'L', hold, group.worldToLocal(leftHandle.clone()), across, along);
    reach(group, 'R', hold, group.worldToLocal(rightHandle.clone()), across.clone().negate(), along);
  }
  const contact = handoff && action !== 'blocked' ? handoff : null;
  if (contact) {
    m.contact = contact.clone();
    m.touch = service.touch;
    m.rack = service.rack;
    m.brace = service.brace;
    m.corner = service.corner;
    m.sink = service.sink;
    m.edgeGrip = edgeGrips[service.edgeGrip];
  }
  const touch = m.touch || 0;
  // At a diagonal, raise the supporting forearm while it is still in
  // the aisle. Once over the table, follow the palm target at full weight.
  const strength = Math.max(m.carry, smooth(touch, 0, m.corner ? 0.285 : 0.66));
  m.elbows = service?.basin ? 1 : m.sink ? smooth(touch, 0.07, 0.66) : 0;
  m.rim = smooth(touch, 0.29, 0.91);
  m.tilt = m.rack ? smooth(touch, 0.05, 0.85) : 0;
  m.holdRise = m.rim * (rimRise + (m.corner ? 0.012 : 0) + m.tilt * 0.075);
  m.holdReach = m.rim * (rimDistance - m.tilt * 0.042);
  m.holdSide = m.curl = 0;
  const lip = m.edgeGrip;
  if (lip && touch > 0) {
    // Slide out below the base before turning up and closing on the edge.
    const slide = u.carried.children.length ? smooth(touch, 0.049, 0.911) : 1;
    const roll = smooth(slide, 0.53, 1);
    const at = lip.path.getPoint(slide);
    m.rim = slide;
    m.holdSide = lip.side * slide;
    m.holdReach = at.x;
    m.holdRise = at.y;
    m.curl = lip.curl * roll;
    m.edgeTurn = roll;
  }
  if (service?.basin) {
    const p = service.basin, kind = service.vessel;
    const center = group.worldToLocal(new THREE.Vector3(p.x, group.position.y + p.y, p.z));
    const height = { stemglass: 0.246, glass: 0.169, cup: 0.119, pan: 0.055, bowl: 0.086 }[kind] || 0.025;
    const narrow = height > 0.1;
    // Rotate above the rim. Interpolating two solved poses instead makes
    // the scrubber dive through the bowl on the way to the grip.
    const scrub = 1 - touch, arc = Math.sin(Math.PI * scrub);
    const stroke = progress * 7.43 + u.seed;
    const wave = Math.cos(stroke);
    const brace = center.clone().add(new THREE.Vector3(narrow ? -0.067 : -0.13,
      Math.min(height, 0.1) + 0.031, -0.051));
    const rub = center.clone().add(new THREE.Vector3(
      narrow ? 0.074 : 0.016 + wave * 0.064,
      narrow ? Math.min(height, 0.165) * (0.54 + 0.17 * wave) + 0.049 : 0.082 + (height - 0.025) * 0.46 + 0.004 * wave,
      -0.067 + Math.sin(stroke) * (narrow ? 0.036 : 0.048)));
    const roll = Math.PI * scrub;
    const normal = up.clone().multiplyScalar(Math.cos(roll)).addScaledVector(left, Math.sin(roll));
    const palm = handoff.clone().add(new THREE.Vector3(0, rimRise, -rimDistance)).lerp(rub, scrub);
    palm.y += 0.105 * arc;
    palm.z -= 0.069 * arc;
    reach(group, 'R', 1, palm, normal, forward);
    const helper = new THREE.Vector3(-0.049, 1.053, 0.47).lerp(brace, scrub);
    helper.y += 0.081 * arc;
    helper.z -= 0.064 * arc;
    reach(group, 'L', 1, helper, up.clone().multiplyScalar(Math.cos(roll)).addScaledVector(right, Math.sin(roll)), forward);
  } else if (strength > 0.001) {
    const palm = new THREE.Vector3(0.34, 1.06, 0.35);
    if (service) {
      palm.set(0.091, 1.048 + Math.sin(clock * 3.2) * 0.006, 0.482);
      // The near hand comes under the rim once the dish clears the pass.
      // Release that edge before lowering it onto the table.
      const clear = m.corner ? smooth(m.release || 0, 0.254, 0.453) : 1 - smooth(touch, 0.02, 0.58);
      const cradle = u.carried.children.length ? m.carry * (m.sink ? 1 : clear) : 0;
      const rim = palm.clone().add(new THREE.Vector3(-0.14, 0.006, -0.012));
      reach(group, 'L', cradle, rim, up.clone().addScaledVector(right, 0.19).normalize(), forward);
    }
    if (m.contact && m.touch > 0.001) {
      palm.lerp(m.contact, m.touch);
      palm.x += m.holdSide;
      palm.y += Math.sin(Math.PI * m.touch) * (m.rack ? 0.133 : 0.072) + m.holdRise;
      palm.z -= m.holdReach;
      if (m.corner) {
        const arc = Math.sin(Math.PI * m.touch);
        palm.z -= 0.187 * arc;
        palm.y += 0.072 * arc;
      }
    }
    // Roll about the forearm at a continuous rate as the plate turns up.
    const roll = 2.735 * m.tilt;
    const normal = m.tilt ? up.clone().multiplyScalar(Math.cos(roll)).addScaledVector(left, Math.sin(roll)) : up;
    if (lip && m.edgeTurn > 0 && touch > 0) {
      const turn = m.edgeTurn;
      const orientation = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(-lip.pitch * turn, lip.yaw * turn, -lip.roll * turn, 'YXZ'));
      orientation.premultiply(heading);
      reach(group, 'R', strength, palm, up.clone().applyQuaternion(orientation), front.clone().applyQuaternion(orientation));
    } else reach(group, 'R', strength, palm, normal, forward);
    if (m.brace) {
      const { x, z, weight } = m.brace;
      const support = group.worldToLocal(new THREE.Vector3(x, group.position.y + 0.885, z));
      const contact = weight * smooth(touch, 0.28, 0.763);
      const raise = 1 - smooth(touch, 0.70, 0.941);
      support.y += 0.109 * raise;
      support.z -= 0.197 * raise;
      reach(group, 'L', contact, support, down, forward);
    }
  }
}

function animateTools(group) {
  const u = group.userData, m = u.motion;
  if (!u.tools) return;
  if (u.notebook) dressServer(group);
  for (const tool of u.tools) {
    if (tool.name === 'write') continue;
    tool.visible = tool.name === m.gesture && m.actionWeight > 0.08;
    if (!tool.visible) continue;
    const side = tool.name === 'cook' && m.flip ? 'L' : tool.userData.side;
    const bone = u.bones['hand' + side];
    tool.position.copy(u.palms[side]).applyMatrix4(bone.matrixWorld);
    group.worldToLocal(tool.position);
    tool.scale.setScalar(smooth(m.actionWeight, 0.08, 0.55));
    if (tool.name === 'cook') {
      const held = turnerInHand[Number(Boolean(m.flip))];
      tool.quaternion.copy(group.quaternion).invert().multiply(worldOrientation(bone)).multiply(held.rotation);
      tool.position.addScaledVector(held.offset.clone().applyQuaternion(tool.quaternion), -tool.scale.x);
    }
  }
}



/** Smooth displayed placement; a normal pause freezes the last rendered frame. */
export function updateCharacterPlacement(group, { x, y, z, heading, dt, paused = false, reset = false, interpolated = false }) {
  const dx = x - group.position.x, dz = z - group.position.z, remaining = Math.hypot(dx, dz);
  const snap = reset || !group.userData.motion.initialized || (!paused && remaining > 4);
  if (paused && !snap) return { distance: 0, moving: false, snap: false };
  const before = group.position.clone();
  if (snap || interpolated) {
    // Leave enough time to round a chair and clear the backrest. This also
    // bounds the lateral acceleration from a late aisle reservation.
    const u = group.userData;
    const limit = u.isStaff ? 2.75 : 2.15;
    let ratio = snap || !remaining ? 1 : Math.min(limit * dt / remaining, 1);
    if (snap) {
      u.motion.paceX = u.motion.paceZ = u.motion.pivotPause = 0;
    } else if (dt > 0) {
      const vx = u.motion.paceX || 0, vz = u.motion.paceZ || 0;
      const prior = remaining > 0 ? (dx * vx + dz * vz) / remaining : 0;
      // Plant the foot before a reversal. Keep the original contact
      // timing for the final approach to a work surface or chair.
      if (prior < -0.05 && u.frame?.moving && !u.frame.seated && !u.frame.service.chairGrip &&
          !u.frame.service.touch && !u.frame.service.clearSeat && (u.stride.inTransit || u.data.task === 'idle')) {
        u.motion.pivotPause = Math.min(0.08, -prior / 26);
      }
      if (u.motion.pivotPause > 0) {
        if (u.frame?.moving && !u.frame.service.touch && !u.frame.service.chairGrip) {
          // Average the remaining step length across the whole frame.
          const t = Math.min(dt, u.motion.pivotPause);
          ratio *= 1 - t / dt;
        }
        u.motion.pivotPause = Math.max(0, u.motion.pivotPause - dt);
      }
      u.motion.paceX = dx * ratio / dt;
      u.motion.paceZ = dz * ratio / dt;
    }
    group.position.set(before.x + dx * ratio, y, before.z + dz * ratio);
  }
  else {
    const blend = 1 - Math.exp(-dt * 10);
    if (remaining > 0.002) { group.position.x += dx * blend; group.position.z += dz * blend; }
    group.position.y = y;
  }
  const turn = Math.atan2(Math.sin(heading - group.rotation.y), Math.cos(heading - group.rotation.y));
  const motion = group.userData.motion;
  if (snap || !interpolated) {
    motion.angularSpeed = 0;
    group.rotation.y += turn * (snap ? 1 : 1 - Math.exp(-dt * 14));
  } else {
    // A bounded pivot stops a tray from swinging through the guest or stove
    // when a route doubles back. Integrate smaller arcs at high game speeds.
    const holding = group.userData.carried.children.length > 0;
    const rate = holding ? 4.53 : 8.4;
    const acceleration = holding ? 26 : 48;
    const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps;
    let remaining = turn;
    // A half-turn has two equally short arcs. Commit to the next bend
    // instead of letting the sign of a rounding error choose at each rate.
    if (Math.abs(turn) > Math.PI - 0.018) {
      const [a, b] = group.userData.data.path ?? [];
      const cross = b ? (b.x - a.x) * Math.cos(heading) - (b.z - a.z) * Math.sin(heading) : 0;
      const direction = Math.abs(motion.angularSpeed) > 0.58 ? motion.angularSpeed : Math.abs(cross) > 0.01 ? cross : 1;
      if (turn * direction < 0) remaining -= Math.sign(turn) * 2 * Math.PI;
    }
    for (let i = 0; i < steps; i++) {
      const speed = Math.sign(remaining) * Math.min(rate, Math.sqrt(1.75 * acceleration * Math.abs(remaining)), 21 * Math.abs(remaining));
      const previous = motion.angularSpeed || 0;
      motion.angularSpeed = previous + clamp(speed - previous, -acceleration * h, acceleration * h);
      const yaw = (previous + motion.angularSpeed) * h / 2;
      if (yaw * remaining >= remaining * remaining) {
        group.rotation.y += remaining; motion.angularSpeed = 0; break;
      }
      group.rotation.y += yaw; remaining -= yaw;
    }
  }
  const travelX = group.position.x - before.x, travelZ = group.position.z - before.z;
  const distance = snap ? 0 : Math.hypot(travelX, travelZ);
  if (distance > 1e-6 && interpolated) {
    const velocity = motion.travel ??= new THREE.Vector3();
    const alpha = motion.walk < 0.02 ? 1 : 1 - Math.exp(-35 * dt);
    velocity.x += (travelX / distance - velocity.x) * alpha;
    velocity.z += (travelZ / distance - velocity.z) * alpha;
  } else if (snap) motion.travel = null;
  return { distance, moving: !paused && (interpolated ? distance > dt * 0.07 : remaining > 0.008), snap };
}

/** Pose only: all simulation coordinates, ids and reservations stay unchanged. */
export function updateCharacter(group, { dt = 0, distance = 0, moving = false, seated = false, tableDistance = 1, paused = false, support = () => group.position.y, snap = false, service = null } = {}) {
  const u = group.userData, motion = u.motion, bones = u.bones, carrying = u.isStaff && u.carried.children.length > 0;
  const context = `${seated}:${carrying}:${service?.action ?? ''}`;
  if (paused && motion.initialized && motion.context === context && !snap) {
    // Building a floor while paused may change the support plane. Preserve the
    // frozen local pose while keeping its soles on that edited surface.
    group.updateWorldMatrix(true, true);
    groundCharacter(group, support); u.skeleton.update(); return;
  }
  const initial = snap || !motion.initialized || (paused && motion.context !== context);
  const blend = initial ? 1 : 1 - Math.exp(-dt * 12);
  if (service) {
    const sit = seated ? 1 : 0;
    motion.seatingTime = service.sit ?? (initial ? sit : clamp((motion.seatingTime || 0) + dt * (sit ? 2.34 : -3.37), 0, 1));
    motion.seated = service.benchSeat ?? smooth(motion.seatingTime, 0, 1);
  } else {
    motion.seated += ((seated ? 1 : 0) - motion.seated) * blend;
  }
  motion.walk += ((moving && !seated ? service?.strideAmount ?? 1 : 0) - motion.walk) * blend;
  motion.carry += ((carrying ? 1 : 0) - motion.carry) * (initial ? 1 : 1 - Math.exp(-dt * 8));
  const action = service?.action || '';
  motion.clock = service?.clock || 0;
  if (action === 'cook') motion.flip = service.flip;
  if (initial || !motion.gesture || motion.actionWeight < 0.005) motion.gesture = action;
  const active = action && motion.gesture === action;
  if (motion.gesture === 'menu') {
    motion.actionWeight = service?.menuWeight ?? Number(Boolean(active));
  } else if (motion.gesture === 'fry' || motion.gesture === 'cook') {
    // Finish a large pivot before reaching for a hot handle. Solving for a
    // target behind the shoulder can flip the arm partway through the blend.
    const facing = service?.plating?.yaw;
    const ready = active && (facing === undefined || Math.cos(group.rotation.y - facing) > 0.852);
    motion.workBlend = initial ? Number(Boolean(ready))
      : clamp((motion.workBlend || 0) + (ready ? 2.48 : -2.86) * dt, 0, 1);
    motion.actionWeight = smooth(motion.workBlend, 0, 1);
  } else if (motion.gesture === 'write') {
    // Ease into the reach and let an interrupted reach reverse smoothly.
    const rate = motion.writeRate || 0, step = 26 * dt;
    motion.writeRate = clamp(active ? 0.977 : -1.02, rate - step, rate + step);
    motion.actionWeight = initial ? Number(Boolean(active))
      : clamp((motion.actionWeight || 0) + motion.writeRate * dt, 0, 1);
    if (!motion.actionWeight || motion.actionWeight === 1) motion.writeRate = 0;
    if (active) {
      // A server already at the table may have missed the approach. Wait
      // for pencil contact before making a mark, then catch up to the exchange.
      const time = service.progress ?? 0;
      const catchUp = initial ? time : (motion.writeTime || 0) + 1.75 * dt;
      motion.writeTime = Math.min(time, motion.actionWeight < 0.97 ? 0.68 : catchUp);
    }
  } else {
    motion.workBlend = 0;
    motion.actionWeight = THREE.MathUtils.lerp(motion.actionWeight || 0, active ? 1 : 0, blend);
  }
  if (carrying && motion.touch > 0.6) motion.carry = 1;
  if (service?.basin) {
    motion.carry = 0;
    motion.actionWeight = 1 - service.touch;
  }
  if (service?.handoff) {
    motion.lastTouch = service.touch;
    motion.release = 0;
  } else {
    motion.release = (motion.release || 0) + dt;
    const withdraw = carrying ? (motion.brace ? 0.42 : 0.283) : motion.rack ? 0.51 : 0.345;
    motion.touch = (motion.lastTouch || 0) * (1 - smooth(motion.release, 0.015, withdraw));
  }
  if (initial) { motion.contact = null; motion.bite = 0; motion.touch = 0; motion.lastTouch = 0; }
  const turning = smooth(Math.abs(motion.angularSpeed || 0), 1.7, 6.5);
  const length = 1.16 - 0.18 * turning;
  if (!paused) motion.cycle = (motion.cycle + Math.min(distance, 0.4) / length) % 1;
  if (initial || distance > 1 || (!moving && motion.walk < 0.001 && motion.cycle !== 0.72)) {
    motion.feet = {};
    motion.cycle = 0.72;
  }
  for (let i = 0; i < rest.length; i++) {
    const bone = u.skeleton.bones[i], r = rest[i];
    bone.position.copy(r.position); bone.quaternion.copy(r.quaternion); bone.scale.copy(r.scale);
  }

  const phase = motion.cycle * Math.PI * 2, stride = motion.walk * (1 - motion.seated);
  const clock = motion.clock, breath = Math.sin(clock * 1.85 + u.seed);
  const washing = service?.basin ? motion.actionWeight : 0;
  const reply = service?.conversation;
  const working = ['cook', 'prep', 'fry', 'clean'].includes(motion.gesture) ? motion.actionWeight : 0.31 * washing;
  // Match the lean to the same release as the elbows. Losing the order
  // clears the target, but the upper body still has to travel back.
  if (service?.plating || initial || motion.gesture !== 'cook') motion.workLean = service?.plating?.lean || 0;
  const finishing = (motion.workLean || 0) * working;
  const pour = (service?.plating?.roll || 0) * working;
  const dining = service?.meal;
  const bitePhase = dining ? (service.progress % dining.interval) / dining.interval : 0;
  const lift = smooth(bitePhase, 0.2, 0.447) - smooth(bitePhase, 0.56, 0.823);
  const reachMeal = motion.gesture === 'sandwich'
    ? smooth(bitePhase, 0.06, 0.19) - smooth(bitePhase, 0.815, 0.958) : 0;
  const act = service ? 1 : 0;
  const reachForward = service?.basin ? 1 - 0.29 * washing : Math.max(motion.touch || 0, service?.touch || 0);
  // A high-sided washer requires a shorter step and an upright chest. A
  // full tabletop bow would put the head inside the raised steel hood.
  const rackReach = (service?.handoff ? service.rack : motion.rack) ? reachForward : 0;
  // An occupied side can put a dirty cover diagonally across the table.
  // Transfer the load to the forward foot and flex the hips, keeping both
  // upper arm and forearm at their authored lengths.
  const depth = (service?.handoff || motion.contact)?.z || 0;
  const lean = smooth(depth, 0.729, 1.06) * Math.max(0, reachForward - rackReach);
  const parcel = service?.parcel;
  const balancing = act * motion.carry * (1 - reachForward) + (parcel?.hold || 0);
  u.body.position.set(0, 0, 0);
  // Lower the pelvis through double-support and let the trunk counter-rotate
  // against the legs. The small sway stays over the loaded foot.
  if (service?.benchSeat) bones.root.position.y += 0.012 * motion.seated;
  bones.root.position.y -= (0.2275 + 0.046 * act) * motion.seated + 0.109 * reachForward - 0.018 * lean - 0.056 * rackReach + (0.064 + 0.032 * Math.cos(phase * 2 - 0.22)) * stride;
  bones.root.position.z += (0.05 - 0.041 * act) * motion.seated + 0.05 * working + 0.101 * finishing + 0.137 * reachForward + 0.038 * lean - 0.089 * rackReach + 0.035 * balancing;
  bones.root.position.x += -0.061 * pour - 0.025 * Math.sin(phase) * stride + 0.012 * breath * (1 - motion.walk) * act;
  turn(bones.pelvis, 0.108 * Math.cos(phase) * stride, up);
  const balance = service?.balance || 0;
  turn(bones.spine, balance + (service?.benchLean || 0) + (0.21 + 0.13 * reachMeal - 0.035 * lift) * motion.seated + 0.23 * working + 0.184 * finishing + 0.345 * reachForward + 0.578 * lean - 0.245 * rackReach + 0.113 * balancing + 0.045 * stride + 0.012 * breath * act);
  if (!service) turn(bones.chest, -0.195 * Math.cos(phase) * stride * (1 - 0.78 * balancing) + 0.05 * working * Math.sin(clock * 4.2), up);
  if (service) {
    const restLook = Math.sin(clock * 0.85 + u.seed) * Math.sin(clock * 0.54) * (1 - stride);
    const desired = service.gaze || 0;
    motion.gaze = initial ? desired : THREE.MathUtils.lerp(motion.gaze || 0, desired, 1 - Math.exp(-dt * 9.4));
    const glance = motion.gaze + restLook * (working || reply || dining ? 0.028 : 0.159);
    const shoulder = clamp(glance, -1, 1) * (working > 0.02 || motion.touch > 0.02 || motion.carry > 0.02 ? 0 : motion.seated ? 0.154 : 0.11);
    turn(bones.chest, shoulder, up);
    const rail = service.chairGrip;
    const check = rail ? smooth(rail.weight, 0.04, 0.84) : 0;
    const glanceDown = 0.39 * check;
    const turnToRail = (rail?.side === 'L' ? -1 : 1) * glanceDown;
    const glanceBlend = initial ? 1 : 1 - Math.exp(-dt * 19);
    const turnNeck = clamp(glance - shoulder + turnToRail, -0.78, 0.78);
    motion.neckYaw = THREE.MathUtils.lerp(motion.neckYaw || 0, turnNeck, glanceBlend);
    turn(bones.neck, motion.neckYaw, up);
    const receiving = parcel ? parcel.hold * (0.065 + 0.253 * parcel.reach) : 0;
    const writing = motion.gesture === 'write' ? motion.actionWeight : 0;
    const mark = writing ? smooth(motion.writeTime, 0.47, 0.75) - smooth(motion.writeTime, 1.235, 1.476) : 0;
    const note = writing * (0.278 + 0.25 * mark);
    const listen = reply && !reply.server ? reply.attention : 0;
    const read = motion.gesture === 'menu' ? motion.actionWeight * 0.34 * (1 - listen) : 0;
    const attend = note + read + 0.085 * (reply?.nod || 0) - 0.365 * listen;
    motion.headPitch = THREE.MathUtils.lerp(motion.headPitch || 0, attend, glanceBlend);
    turn(bones.head, -0.48 * balance + 0.30 * working + 0.16 * reachForward + 0.07 * motion.seated +
      (motion.gesture === 'sandwich' ? -0.309 : 0.078) * lift + 0.035 * Math.sin(clock * 2.7 + u.seed) + motion.headPitch + receiving + glanceDown);
    // A server alongside the chair lies beyond the lower neck's range.
    // Finish turning at the head without pulling the hands off the card.
    const aside = reply && !reply.server ? 0.49 * motion.gaze : 0;
    const ease = initial ? 1 : 1 - Math.exp(-dt * (aside ? 14 : 8.2));
    motion.headYaw = THREE.MathUtils.lerp(motion.headYaw || 0, aside, ease);
    if (Math.abs(motion.headYaw) > 0.0001) {
      bones.head.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(neckUp, motion.headYaw));
    }
    const sinceBlink = (clock + u.seed * 0.83) % (3.2 + (u.seed % 7) * 0.35);
    let blink = smooth(sinceBlink, 0, 0.063) * (1 - smooth(sinceBlink, 0.065, 0.17));
    if (motion.gesture === 'sandwich' && dining) {
      // Narrow the eyes as the crown crosses the bottom of the visual field.
      const bite = Math.floor(service.progress / dining.interval);
      const blinkAtContact = bite === 0 || Math.sin(7.9 * bite + u.seed) > 0.25;
      const close = smooth(bitePhase, 0.434, 0.473) - smooth(bitePhase, 0.508, 0.563);
      blink = Math.max(blink, lift * 0.17 + close * (blinkAtContact ? 0.83 : 0.18));
    }
    motion.blink = blink;
    u.mesh.morphTargetInfluences[0] = blink;
    u.mesh.morphTargetInfluences[1] = articulation(service, bitePhase, motion.actionWeight);
  }
  for (const [side, sign] of [['L', -1], ['R', 1]]) {
    const arm = bones['upperArm' + side];
    turn(arm, -sign * Math.cos(phase) * 0.34 * stride + act * (0.075 + 0.025 * breath));
    if (service) {
      const inward = front.clone().applyQuaternion(rest[names[arm.name]].orientation.clone().invert());
      arm.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(inward, -sign * 0.17));
    }
    turn(bones['forearm' + side], -0.12 - 0.05 * motion.walk - act * (0.115 + 0.025 * breath));
    // Ease into the palms-down branch before solving a seated reach.
    const dining = service?.resting ? 0 : motion.seated;
    twist(bones['forearm' + side], sign * (-0.9 + 1.8 * dining));
  }
  // Only the hips and legs feed the shoe contact solve. Grounding then
  // updates the whole body at its corrected height before any arm reaches.
  bones.pelvis.updateWorldMatrix(true, false);
  bones.thighL.updateWorldMatrix(false, true);
  bones.thighR.updateWorldMatrix(false, true);
  const heading = worldOrientation(group), forward = front.clone().applyQuaternion(heading);
  const strideFrame = { heading, forward, length, moving, seated, service, support, dt };
  for (const [side, sign, offset] of [['L', -1, 0], ['R', 1, 0.5]]) {
    const foot = placeFoot(group, side, sign, offset, strideFrame);
    solveLimb(bones[`thigh${side}`], bones[`shin${side}`], bones[`foot${side}`], foot.target, forward);
    setWorldOrientation(bones[`foot${side}`], foot.orientation.clone().multiply(rest[names[`foot${side}`]].orientation));
  }
  // Skinning can dip below rest bounds between key poses. Test the actual shoe
  // surface each frame against grass/floor, rather than trusting bind endpoints.
  groundCharacter(group, support);
  serviceArms(group, heading, forward, tableDistance, service);
  for (const side of ['L', 'R']) {
    const forearm = bones['forearm' + side], bind = rest[names[forearm.name]];
    bones['elbow' + side].quaternion.copy(bind.quaternion).slerp(forearm.quaternion, 0.5);
  }
  if (bones.thumbL) {
    oppose(bones.thumbL, 'L', motion.hold?.left, motion.hold?.grip);
    oppose(bones.thumbR, 'R', motion.fork ?? motion.hold?.right, motion.fork?.close ?? motion.hold?.grip);
  }
  group.updateMatrixWorld(true); u.skeleton.update();
  const grasping = u.mesh.morphTargetInfluences;
  const w = motion.actionWeight, hold = motion.gesture;
  const relaxed = service && !motion.carry && !motion.touch ? 0.145 * (1 - w) : 0;
  let gripL = relaxed, gripR = relaxed;
  if (hold === 'write') {
    const take = smooth(w, 0, 0.432);
    gripL = THREE.MathUtils.lerp(relaxed, 0.037, take);
    const close = smooth(w, 0.365, 0.45);
    gripR = THREE.MathUtils.lerp(relaxed, 0.921 * (0.35 + 0.65 * close), smooth(w, 0, 0.365));
  }
  if (motion.fork) gripR = motion.fork.close;
  if (motion.curl) gripR = motion.curl;
  if (hold === 'prep') gripR = w * 0.85;
  if (hold === 'cook') {
    const pan = w * (motion.panCurl || 0), tool = w * (motion.toolCurl || 0);
    gripL = motion.flip ? tool : pan;
    gripR = motion.flip ? pan : tool;
  }
  if (hold === 'fry') gripR = 0.92 * w * (service?.plating?.hold || 0);
  if (motion.hold) {
    const open = hold === 'menu' ? relaxed * (1 - smooth(w, 0, 0.118)) : 0;
    gripL = open + motion.hold.grip * motion.hold.left.curl;
    gripR = open + motion.hold.grip * motion.hold.right.curl;
  }
  if (parcel?.hold) gripL = gripR = 0.64 * parcel.hold;
  if (hold === 'wash' || hold === 'clean') gripR = 0.46 * w;
  if (service?.chairGrip) {
    const grasp = THREE.MathUtils.lerp(relaxed, 0.467, smooth(service.chairGrip.weight, 0.15, 0.8));
    if (service.chairGrip.side === 'L') gripL = grasp;
    else gripR = grasp;
  }
  grasping[2] = gripL; grasping[3] = gripR;
  grasping[4] = gripArc(gripL); grasping[5] = gripArc(gripR);
  animateTools(group);
  u.carried.visible = carrying;
  if (carrying) {
    // Pickup pronation is continuous. Ware stays level and directly above the
    // moving palm rather than inheriting its temporary wrist angle.
    const palm = u.palms.R.clone().applyMatrix4(bones.handR.matrixWorld);
    palm.addScaledVector(up, 0.026 - motion.holdRise)
      .addScaledVector(forward, motion.holdReach);
    if (motion.holdSide) palm.addScaledVector(crossBody.clone().applyQuaternion(heading), -motion.holdSide);
    u.carried.position.copy(bones.handR.worldToLocal(palm));
    const orientation = motion.tilt ? heading.clone().slerp(motion.rack, motion.tilt) : heading;
    u.carried.quaternion.copy(worldOrientation(bones.handR).invert().multiply(orientation));
  }
  u.indicator.position.y = worldPoint(bones.head).y - group.position.y + 0.43;
  motion.initialized = true; motion.context = context;
}

export function characterBounds(group) {
  const u = group.userData;
  group.updateWorldMatrix(true, false); group.updateMatrixWorld(true); u.mesh.computeBoundingBox();
  const bounds = u.mesh.boundingBox.clone().applyMatrix4(u.mesh.matrixWorld);
  u.mesh.boundingBox = null;
  return bounds;
}

// Used by the cross-tool bridge check; source indices survive material seams.
export function characterSourceVertex(group, index) {
  const compiled = template.source.indexOf(index), mesh = group.userData.mesh;
  if (compiled < 0) throw new Error(`Missing character vertex ${index}`);
  return mesh.applyBoneTransform(compiled, new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, compiled));
}

// Clothing and hair vary by person. The shared Blender core stays fixed.
export const characterMetrics = Object.freeze({
  bodyVertices: asset.positions.length / 3, baseCompiledVertices: template.positions.length / 3,
  baseTriangles: template.indices.length / 3, bones: asset.bones.length + 2, guestBones: asset.bones.length + 4,
  bodyDrawCalls: 1, indicatorDrawCalls: 1,
});
