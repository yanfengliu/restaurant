import { BoxGeometry, Group, MathUtils, Quaternion, Vector3 } from 'three';

const { smoothstep: smooth } = MathUtils;
const across = new Vector3(1, 0, 0);
const reverse = new Quaternion(0, 1, 0, 0);
const pageWidth = 0.146, depth = 0.214, caliper = 0.0024;
const home = new Vector3(0, caliper / 2 + 0.00015, 0.286);

function leaf(side) {
  const geometry = new BoxGeometry(pageWidth, caliper, depth);
  const { position, normal, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) + side * pageWidth / 2;
    const top = normal.getY(i);
    // The inside edge of the card is scored, leaving room for the fold.
    if (Math.abs(x) < 0.001) position.setX(i, side * 0.00042);
    else position.setX(i, x);
    const v = (position.getZ(i) / depth + 0.5) * 0.496 + 0.002;
    uv.setXY(i, top ? 0.5 - top * x / (2 * pageWidth) : 0.01, top ? v + (top > 0 ? 0.5 : 0) : 0.875);
  }
  geometry.clearGroups();
  return geometry;
}

// The menu belongs to this setting from the moment a chair is placed.
// Its two leaves share the same hinge in every table orientation.
export function setMenu(mat, paint, addMesh) {
  const sheet = new Group();
  sheet.name = 'menu-card';
  sheet.quaternion.copy(reverse);
  sheet.position.copy(home);
  for (const side of [-1, 1]) addMesh(sheet, leaf(side), paint);
  mat.add(sheet);
  return sheet;
}

export function moveMenu(sheet, actor) {
  const m = actor?.userData.motion;
  const hold = m?.gesture === 'menu' && m.hold;
  if (!hold || !hold.fold) {
    if (!sheet.userData.raised) return false;
    sheet.position.copy(home);
    sheet.quaternion.copy(reverse);
    sheet.children[0].rotation.z = sheet.children[1].rotation.z = 0;
    sheet.userData.raised = false;
  } else {
    const table = sheet.parent;
    sheet.position.copy(hold.anchor).applyMatrix4(actor.matrixWorld);
    table.worldToLocal(sheet.position);
    table.getWorldQuaternion(sheet.quaternion).invert().multiply(actor.quaternion).multiply(hold.tilt);
    sheet.children[0].rotation.z = -hold.fold;
    sheet.children[1].rotation.z = hold.fold;
    sheet.userData.raised = true;
  }
  return true;
}

const spine = new Vector3(0, 0, 1);
// Cubic Bezier controls in the right leaf frame. Palm in metres, palm
// and thumb rotation vectors in radians, then finger curl.
const keys = [
  [0.197261, 0.068093, -0.008161, -1.348438, -1.416859, 1.026234, -0.680042, -0.15929, -0.225122, 0.439939],
  [0.180781, 0.073897, 0.034251, -1.067815, -1.499328, 1.230399, -0.06544, 0.452778, -0.02955, 0.625423],
  [0.186291, 0.040329, -0.038895, -0.847882, 0.672189, 0.116942, -0.414885, 0.234504, 2.024547, 0.493173],
  [0.187025, 0.028035, 0.006135, -0.676801, 0.232331, -0.339359, 0.051241, -0.247919, 0.885665, 0.478469],
];

function hand(sign, fold) {
  const u = Math.min(1, Math.max(0, fold / 0.31)), v = 1 - u;
  const at = i => v ** 3 * keys[0][i] + 3 * u * v * v * keys[1][i] +
    3 * u * u * v * keys[2][i] + u ** 3 * keys[3][i];
  const vector = i => new Vector3(at(i), at(i + 1), at(i + 2));
  const palm = vector(0).applyAxisAngle(spine, fold);
  const turn = vector(3), sweep = turn.length();
  const orientation = new Quaternion().setFromAxisAngle(spine, fold)
    .multiply(new Quaternion().setFromAxisAngle(turn.normalize(), sweep));
  const normal = new Vector3(-1, 0, 0).applyQuaternion(orientation);
  const direction = new Vector3(0, -1, 0).applyQuaternion(orientation);
  const thumb = vector(6);
  palm.x *= sign;
  normal.x *= sign;
  direction.x *= sign;
  thumb.y *= sign;
  thumb.z *= sign;
  // Spread the elbows before the first contact so the cuffs stay above the rim.
  const elbow = 0.123549 + 0.775 * (1 - smooth(u, 0.208, 0.942));
  return { palm, normal, direction, curl: at(9), elbow, angle: thumb.length(), axis: thumb.normalize() };
}

const flat = [hand(-1, 0), hand(1, 0)];
const open = [hand(-1, 0.31), hand(1, 0.31)];

export function holdMenu(weight, distance, clock, palmLeft, palmRight) {
  // Touch the edge while the sheet is flat. The thumbs press down as
  // the first two fingers curl under the rising corners, in reverse on return.
  const grip = smooth(weight, 0, 0.455);
  const fold = 0.31 * smooth(weight, 0.455, 0.95);
  const [left, right] = fold === 0 ? flat : fold === 0.31 ? open : [hand(-1, fold), hand(1, fold)];
  const lift = smooth(weight, 0.704, 1);
  const breath = Math.sin(clock * 2.2);
  const angle = (1.211 - 0.013 * breath) * smooth(weight, 0.455, 0.944);
  const tilt = new Quaternion().setFromAxisAngle(across, -angle);
  // The bottom of the crease bears on the table until the diner
  // takes the weight. Follow the moving seat rather than the chair tile.
  const anchor = new Vector3(0, 0.842 + home.y + depth / 2 * Math.sin(angle) + lift * (0.074 + 0.002 * breath),
    distance - home.z - depth / 2 * (1 - Math.cos(angle)) - 0.052 * lift);
  const wide = Math.sin(Math.PI * grip);
  const clearance = 0.024 * wide + 0.008 * (1 - grip) * smooth(weight, 0, 0.14);
  function grasp(palm, pose, side) {
    palm.lerp(pose.palm.clone().applyQuaternion(tilt).add(anchor), grip);
    palm.x += side * clearance;
    palm.y += wide * 0.052;
    palm.z -= clearance * 0.39;
  }
  grasp(palmLeft, left, -1);
  grasp(palmRight, right, 1);
  return { anchor, tilt, left, right, grip, lift, fold, recover: 0.24 * wide * (1 - grip) };
}
