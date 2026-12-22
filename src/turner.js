import * as THREE from 'three';

// The top of the turner is the constraint. Positive Z runs from wrist
// to food. An offset tang clears the pan rim with the blade horizontal.
export const bladeCentre = new THREE.Vector3(0, -0.045, 0.25);
export const bladeSlope = 0.31;

function blade() {
  const outline = new THREE.Shape();
  outline.moveTo(-0.037, -0.06);
  outline.lineTo(0.037, -0.06);
  outline.quadraticCurveTo(0.043, -0.06, 0.043, -0.054);
  outline.lineTo(0.037, 0.02);
  outline.bezierCurveTo(0.034, 0.045, 0.01, 0.041, 0.009, 0.061);
  outline.lineTo(0.008, 0.097);
  outline.lineTo(-0.008, 0.097);
  outline.lineTo(-0.009, 0.061);
  outline.bezierCurveTo(-0.01, 0.041, -0.034, 0.045, -0.037, 0.02);
  outline.lineTo(-0.043, -0.054);
  outline.quadraticCurveTo(-0.043, -0.06, -0.037, -0.06);
  for (let i = -2; i <= 2; i++) {
    const slot = new THREE.Path(), x = i * 0.013, end = 0.026 - 0.005 * Math.abs(i);
    slot.absarc(x, -0.042, 0.003, 0, -Math.PI, true);
    slot.absarc(x, end, 0.003, Math.PI, 0, true);
    outline.holes.push(slot);
  }
  return new THREE.ExtrudeGeometry(outline, {
    curveSegments: 3, depth: 0.0018, bevelThickness: 0.0005, bevelSize: 0.00043, bevelSegments: 1,
  }).translate(0, 0, -0.0009).rotateX(-Math.PI / 2);
}

export function turner(tool, { addMesh, softBox, box, material, cyl, palette }) {
  const metal = material('#d6dadd', { roughness: 0.245, metalness: 0.75 });
  const handle = material('#8b4426', { roughness: 0.55 });
  softBox(tool, 0.032, 0.022, 0.162, 0.008, handle, 0, 0, 0.012);
  for (const z of [-0.043, 0.066]) cyl(tool, 0.0038, 0.0228, palette.brass, 0, 0, z, 12);
  // Carry the thin flat tang all the way past the food. The two bends
  // then climb over the near rim, with the ferrule just inside the wood.
  const bend = new THREE.Vector3(0, 0, -0.096).applyAxisAngle(new THREE.Vector3(1, 0, 0), -bladeSlope).add(bladeCentre);
  const tang = [[0, 0.082], [0, 0.106], [-0.065, 0.135], [bend.y, bend.z]];
  for (let i = 1; i < tang.length; i++) {
    const [y, z] = tang[i], [h, d] = tang[i - 1];
    box(tool, 0.016, 0.0027, Math.hypot(z - d, y - h) + 0.001, metal, 0, (h + y) / 2, (d + z) / 2)
      .rotation.x = Math.atan2(h - y, z - d);
  }
  const head = addMesh(tool, blade(), metal);
  head.name = 'turner-blade';
  head.position.copy(bladeCentre);
  head.rotation.x = -bladeSlope;
}

// Palm centre, inward normal, finger direction, closing fraction and
// elbow spread in each handle frame. Fitted to the skinned fingers.
const grips = {
  pan: {
    p: [-0.0245, 0.0448, 0.0007], n: [0.212, -0.971, -0.115],
    d: [0.546, 0.215, -0.810], curl: 0.476, spread: 0.04,
  },
  tool: {
    p: [-0.0459, -0.0200, -0.0225], n: [0.935, 0.275, 0.226],
    d: [-0.336, 0.471, 0.816], curl: 0.657, spread: 0.22,
  },
};

export function graspHandle(kind, flip, origin, quaternion) {
  const { p, n, d, curl, spread } = grips[kind];
  const rotate = ([x, y, z]) => new THREE.Vector3(flip ? -x : x, y, z).applyQuaternion(quaternion);
  const normal = rotate(n).normalize();
  return {
    side: (kind === 'pan') !== Boolean(flip) ? 'L' : 'R',
    palm: rotate(p).add(origin), normal,
    direction: rotate(d).projectOnPlane(normal).normalize(),
    curl, spread,
  };
}
