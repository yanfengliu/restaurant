import * as THREE from 'three';

const Y = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;
const point = p => new THREE.Vector3(...p);

// Local modelling tools. Positions, radius profiles and stock sizes are in
// metres. The scene keeps ownership of every material and geometry.
export function workshop(addMesh) {
  function post(parent, a, b, r1, mat, r2 = r1, sides = 10) {
    const from = point(a), to = point(b);
    const vector = to.clone().sub(from);
    const foot = from.lerp(to, 0.5);
    const geo = new THREE.CylinderGeometry(r2, r1, vector.length(), sides);
    const item = addMesh(parent, geo, mat, foot.x, foot.y, foot.z);
    item.quaternion.setFromUnitVectors(Y, vector.normalize());
    return item;
  }
  function cane(parent, path, radius, mat, segments = Math.max(6, path.length * 2), radial = 6, closed = false) {
    const curve = new THREE.CatmullRomCurve3(path.map(point), closed);
    return addMesh(parent, new THREE.TubeGeometry(curve, segments, radius, radial, closed), mat);
  }
  function turned(parent, profile, mat, x = 0, y = 0, z = 0, sides = 20) {
    const points = profile.map(([radius, h]) => new THREE.Vector2(radius, h));
    return addMesh(parent, new THREE.LatheGeometry(points, sides), mat, x, y, z);
  }
  function hoop(parent, r, section, mat, x, y, z, sides = 24) {
    const mesh = addMesh(parent, new THREE.TorusGeometry(r, section, 6, sides), mat, x, y, z);
    mesh.rotation.x = Math.PI / 2;
    return mesh;
  }
  function oval(parent, radii, mat, x, y, z, sides = 10, rows = 6) {
    const mesh = addMesh(parent, new THREE.SphereGeometry(1, sides, rows), mat, x, y, z);
    mesh.scale.set(...radii);
    return mesh;
  }

  // Round corners separately from the vertical edge fillet. The face uses a
  // single uninterrupted UV field through the entire rolled edge.
  function slab(parent, w, h, d, radius, fillet, mat, x, y, z, steps = 4) {
    const positions = [], uv = [], indices = [];
    const arc = steps + 1, len = arc * 4;
    const edge = Math.min(fillet, h * 0.44, radius * 0.88);
    const vert = (px, py, pz) => {
      positions.push(px, py, pz); uv.push(px / w + 0.5, 0.5 - pz / d);
    };
    const ring = (inset, height) => {
      const count = positions.length / 3, r = radius - inset;
      for (let i = 0; i < len; i++) {
        const q = Math.floor(i / arc), a = (q + i % arc / steps) * TAU / 4;
        const cx = (q === 0 || q === 3 ? 1 : -1) * (w / 2 - radius);
        const cz = (q < 2 ? 1 : -1) * (d / 2 - radius);
        vert(cx + Math.cos(a) * r, height, cz + Math.sin(a) * r);
        if (count) {
          const n = count + i, next = count + (i + 1) % len;
          indices.push(n - len, n, next, n - len, next, next - len);
        }
      }
    };
    ring(edge, -h / 2);
    ring(edge * 0.293, -h / 2 + edge * 0.293);
    ring(0, -h / 2 + edge);
    ring(0, h / 2 - edge);
    ring(edge * 0.293, h / 2 - edge * 0.293);
    ring(edge, h / 2);
    const bottom = positions.length / 3, top = bottom + 1;
    vert(0, -h / 2, 0); vert(0, h / 2, 0);
    for (let i = 0; i < len; i++) {
      const next = (i + 1) % len;
      indices.push(bottom, i, next, top, 5 * len + next, 5 * len + i);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return addMesh(parent, geometry, mat, x, y, z);
  }
  return { post, cane, turned, hoop, oval, slab };
}
