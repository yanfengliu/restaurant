import * as THREE from 'three';
import { basin, aerator } from './kitchen.js';
import { WASH_SECONDS } from './engine.js';

const { smoothstep: smooth, clamp } = THREE.MathUtils;
const TAU = Math.PI * 2;
const open = 0.17, shut = WASH_SECONDS - 0.74;

// A narrow jet accelerates under gravity. The trailing end keeps falling
// after shutoff. The impact and splashes sleep when no dish is being washed.
export function flow(progress, vessel) {
  const rim = { stemglass: 0.235, glass: 0.158, cup: 0.106, pan: 0.03, bowl: 0.047 }[vessel] || 0.029;
  const drop = aerator.y - basin.y - rim;
  const travel = (-0.67 + Math.sqrt(0.67 ** 2 + 19.62 * drop)) / 9.81;
  const fall = t => {
    t = clamp(t, 0, travel);
    return Math.min(drop, 0.67 * t + 4.905 * t * t);
  };
  const since = progress - open - travel;
  return {
    head: fall(progress - open), tail: fall(progress - shut), drop, rim,
    foam: smooth(since, 0, 0.45) * (1 - smooth(progress - shut, 0, 0.48)),
    spray: smooth(since, 0, 0.09) * (1 - smooth(progress - shut - travel, 0, 0.14)),
  };
}

export function createRinse(scene, lights) {
  const water = new THREE.MeshStandardMaterial({ color: 0xaddfed, metalness: 0.13, roughness: 0.14,
    transparent: true, opacity: 0.76, depthWrite: false });
  const suds = new THREE.MeshStandardMaterial({ color: 0xe2f9f9, roughness: 0.21, metalness: 0.12 });
  lights?.bind(water);
  lights?.bind(suds);
  const drop = new THREE.SphereGeometry(1, 7, 5), jet = new THREE.CylinderGeometry(0.011, 0.008, 1, 8);
  const layers = [];
  const matrix = new THREE.Matrix4();
  function layer() {
    const root = new THREE.Group();
    const stream = new THREE.Mesh(jet, water);
    const foam = new THREE.InstancedMesh(drop, suds, 52);
    foam.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    foam.frustumCulled = false;
    root.add(stream, foam);
    scene.add(root);
    const result = { root, stream, foam };
    layers.push(result);
    return result;
  }

  // Include a dormant tap and its instances in the opening shader pass.
  // Loading the first foam shader during service can stall a whole turn.
  layer().root.visible = false;
  let count = 0;
  function sync(staff, objects, ware) {
    count = 0;
    for (const porter of staff) {
      if (porter.task !== 'dish-wash' || porter.blocked || porter.path.length) continue;
      const source = objects.get(porter.sinkId);
      if (!source) continue;
      const wash = layers[count++] || layer();
      wash.porter = porter;
      wash.vessel = ware.find(w => w.id === porter.wareId)?.type;
      wash.root.position.copy(source.position);
      wash.root.quaternion.copy(source.quaternion);
      wash.root.visible = true;
    }
    for (let i = count; i < layers.length; i++) layers[i].root.visible = false;
  }

  function draw(fraction) {
    for (let j = 0; j < count; j++) {
      const { porter, vessel, stream, foam } = layers[j];
      const t = porter.timer + fraction;
      const f = flow(t, vessel);
      stream.visible = f.head - f.tail > 0.0001;
      if (stream.visible) {
        stream.position.set(aerator.x, aerator.y - (f.head + f.tail) / 2, aerator.z);
        const pulse = 1 + Math.sin(51 * t) * 0.07;
        stream.scale.set(pulse, f.head - f.tail, pulse);
      }
      foam.visible = f.foam + f.spray > 0.001;
      if (!foam.visible) continue;
      const narrow = f.rim > 0.1;
      let n = 0;
      for (let i = 0; i < 36; i++) {
        const a = i * 2.39996 + Math.sin(3.8 * t) * 0.38;
        const r = Math.sqrt((i + 0.5) / 36) * (narrow ? 0.047 : 0.123);
        const size = f.foam * (0.015 + 0.006 * Math.sin(i * 4.11 + t * 8));
        const y = basin.y + f.rim - 0.006 + Math.sin(i * 3 + t * 9) * 0.004;
        matrix.makeScale(size * 1.5, size, size * 1.5).setPosition(
          basin.x + Math.cos(a) * r, y, basin.z + Math.sin(a) * r);
        foam.setMatrixAt(n++, matrix);
      }
      for (let i = 0; i < 16; i++) {
        const a = i * 2.39996, phase = (t * (3.18 + (i % 3) * 0.45) + i * 0.23) % 1;
        const r = 0.01 + phase * (0.088 + 0.042 * Math.sin(i * 7));
        const size = (0.004 + 0.002 * Math.sin(i)) * f.spray * Math.sin(TAU / 2 * phase);
        const y = aerator.y - f.drop + phase * (1 - phase) * (narrow ? 0.075 : 0.22 + (i % 4) * 0.049);
        matrix.makeScale(size, size * 1.32, size).setPosition(
          aerator.x + Math.cos(a) * r, y, aerator.z + Math.sin(a) * r);
        foam.setMatrixAt(n++, matrix);
      }
      foam.instanceMatrix.needsUpdate = true;
    }
  }
  function dispose() {
    for (const { root, foam } of layers) { root.removeFromParent(); foam.dispose(); }
    for (const resource of [water, suds, drop, jet]) resource.dispose();
  }
  return { sync, draw, dispose };
}
