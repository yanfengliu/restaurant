import * as THREE from 'three';
import { runnerPose } from './runner.js';
import { road } from './neighborhood.js';
import { createCuisine } from './cuisine.js';
import { createCharacter, updateCharacter, updateCharacterPlacement } from './characters.js';

const smooth = THREE.MathUtils.smoothstep;
const vec = THREE.Vector3;
const sides = [-1, 1];
const dark = '#293839';
const trayY = 0.867;
const depth = 0.328;
const extension = 0.38;

// The service window stands on its own iron legs. The segmented brass
// shutter follows a pair of curved tracks over the insulated compartment.
export function receivingBay({ material, palette, box, softBox, craft }, batches) {
  const { brass, steel, cream } = palette;
  const { slab, post } = craft;
  const enamel = material('#1e5652', { metalness: 0.35, roughness: 0.34 });
  const band = material('#b5773d', { roughness: 0.53 });
  const rails = new THREE.Group();
  const recess = material(dark), shell = new THREE.Group(), tray = new THREE.Group();
  // The floor beneath the wall is cut back to the plinth. Continue the
  // socket down to the outside paving, even on an elevated dining floor.
  slab(shell, 0.616, 0.069, 0.424, 0.024, 0.005, recess, 0, -0.0305, -depth);
  slab(shell, 0.606, 0.009, 0.416, 0.021, 0.002, enamel, 0, 0.005, -depth);
  for (const s of sides) {
    for (const z of [-0.459, -0.202]) {
      const x = s * 0.249;
      post(shell, [x, 0.012, z], [x, 0.825, z], 0.02, enamel, 0.025);
      post(shell, [x, 0.009, z], [x, 0.057, z], 0.034, brass, 0.026);
    }
    post(shell, [s * 0.249, 0.43, -0.204], [s * 0.249, 0.807, -0.443], 0.013, brass);
    box(shell, 0.527, 0.033, 0.029, enamel, 0, s > 0 ? 0.12 : 0.736, -0.207);
    softBox(shell, 0.052, 0.408, 0.351, 0.007, enamel, 0.26 * s, 1.016, -depth);
    box(shell, 0.014, 0.372, 0.016, brass, 0.245 * s, 1.017, -0.506);
    box(shell, 0.024, 0.012, 0.291, steel, 0.212 * s, 0.832, -depth);
    box(rails, 0.018, 0.008, 0.295, brass, 0.204 * s, 0.839, 0);
    box(tray, 0.018, 0.009, 0.29, steel, 0.211 * s, 0.843, 0);
  }
  box(shell, 0.511, 0.36, 0.024, recess, 0, 1.012, -0.155);
  slab(shell, 0.588, 0.045, 0.379, 0.024, 0.006, enamel, 0, 0.8, -depth);
  slab(shell, 0.589, 0.016, 0.38, 0.022, 0.005, brass, 0, 0.818, -depth);
  slab(shell, 0.594, 0.051, 0.383, 0.029, 0.007, enamel, 0, 1.224, -depth);
  slab(shell, 0.57, 0.011, 0.36, 0.021, 0.003, brass, 0, 1.252, -depth);
  slab(shell, 0.55, 0.011, 0.334, 0.019, 0.003, cream, 0, 1.26, -depth);
  slab(tray, 0.454, 0.023, 0.302, 0.016, 0.005, cream, 0, trayY - 0.0115, 0);
  const roof = batches.replace('receiving', [shell]);
  const shelf = batches.replace('receiving-tray', [tray]);
  const slide = batches.replace('receiving-slide', [rails]);
  const drum = new THREE.Group();
  const slats = Array.from({ length: 10 }, () => {
    const slat = new THREE.Group();
    softBox(slat, 0.469, 0.032, 0.011, 0.003, band);
    box(slat, 0.464, 0.003, 0.004, brass, 0, 0.013, -0.006);
    drum.add(slat);
    return slat;
  });
  const sync = batches.repeat('receiving-shutter', [slats]);
  sync(false);
  let last;
  function display(dock, y, open, travel) {
    roof.visible = shelf.visible = slide.visible = Boolean(dock);
    if (!dock) {
      if (last) sync(false);
      last = null;
      return;
    }
    roof.position.set(dock.x, y, dock.z);
    roof.rotation.y = Math.atan2(dock.dx, dock.dz);
    shelf.quaternion.copy(roof.quaternion);
    shelf.position.set(0, 0, -depth - travel * extension).applyQuaternion(roof.quaternion).add(roof.position);
    slide.position.set(0, 0, -depth - 0.5 * travel * extension).applyQuaternion(roof.quaternion).add(roof.position);
    slide.quaternion.copy(roof.quaternion);
    if (last?.dock === dock && last.open === open && last.y === y) return;
    last = { dock, open, y };
    drum.position.copy(roof.position);
    drum.quaternion.copy(roof.quaternion);
    const radius = 0.063;
    for (let i = 0; i < slats.length; i++) {
      const s = 0.0328 * i + open * 0.315;
      const angle = Math.min(Math.PI / 2, Math.max(0, s - 0.271) / radius);
      const roofRun = Math.max(0, s - 0.271 - radius * Math.PI / 2);
      slats[i].rotation.x = angle;
      slats[i].position.set(0, 0.843 + Math.min(0.271, s) + radius * Math.sin(angle),
        -0.5 + radius * (1 - Math.cos(angle)) + roofRun);
    }
    sync();
  }
  return { display, shelf, roof };
}

// The same returnable produce case rests in the van, travels between the
// palms and sits in the receiver. The handle wells are open on both sides.
export function caseModel(tools, batches) {
  const { palette, material, box, craft } = tools;
  const ingredient = tools.ingredientModel || createCuisine(tools).ingredientModel;
  const { slab, post, oval } = craft;
  const body = new THREE.Group();
  const frame = material('#36584f'), teak = material('#cb844b'), cedar = material('#e3ab61');
  const stain = material('#845236'), label = material('#f9d691');
  slab(body, 0.342, 0.018, 0.254, 0.014, 0.003, frame, 0, 0.009, 0);
  for (const side of sides) {
    for (const s of sides) {
      box(body, 0.021, 0.21, 0.022, stain, side * 0.15, 0.12, s * 0.107);
      box(body, 0.016, 0.062, 0.048, teak, side * 0.166, 0.16, s * 0.099);
    }
    box(body, 0.016, 0.116, 0.244, teak, side * 0.166, 0.073, 0);
    post(body, [side * 0.17, 0.186, -0.111], [side * 0.17, 0.186, 0.111], 0.01, frame);
    for (let i = 0; i < 3; i++) {
      box(body, 0.321, 0.056, 0.011, i === 1 ? teak : cedar, 0, i * 0.063 + 0.045, side * 0.124);
      for (const s of sides) box(body, 0.005, 0.005, 0.002, palette.steel, 0.149 * s, i * 0.063 + 0.045, side * 0.13);
    }
    box(body, 0.096, 0.072, 0.004, label, 0, 0.109, side * 0.131);
    oval(body, [0.023, 0.023, 0.003], material('#ef602a'), 0, 0.105, side * 0.134);
    oval(body, [0.015, 0.006, 0.003], frame, 0.01 * side, 0.128, side * 0.135).rotation.z = side * 0.5;
  }
  for (const s of sides) {
    box(body, 0.349, 0.017, 0.015, frame, 0, 0.206, 0.122 * s);
    box(body, 0.017, 0.018, 0.23, frame, 0.166 * s, 0.206, 0);
  }
  // Reuse the models from the restaurant shelves. Rebuild the combined
  // draw only when a new trip changes the contents.
  const cache = new Map();
  let packed;
  function contents(key, index) {
    const id = key + index;
    if (cache.has(id)) return cache.get(id);
    const slot = new THREE.Group();
    if (key === 'steak' || key === 'chicken') {
      slab(slot, 0.13, 0.088, 0.196, 0.016, 0.005, palette.cream, 0, 0.176, 0);
      box(slot, 0.019, 0.002, 0.189, label, 0, 0.221, 0);
      box(slot, 0.068, 0.003, 0.049, key === 'steak' ? stain : frame, 0, 0.222, 0.047);
    } else {
      const goods = ingredient(key, true);
      const bb = new THREE.Box3().setFromObject(goods, true);
      const size = bb.getSize(new vec()), middle = bb.getCenter(new vec());
      const scale = Math.min(0.141 / size.x, 0.218 / size.z, 0.107 / size.y);
      goods.scale.setScalar(scale);
      goods.position.set(-middle.x * scale, 0.24 - bb.max.y * scale, -middle.z * scale);
      slot.add(goods);
    }
    const y = new THREE.Box3().setFromObject(slot, true).min.y;
    // Kraft paper below the visible top layer keeps the load supported.
    slab(slot, 0.135, y - 0.021, 0.204, 0.009, 0.003, cedar, 0, (y + 0.021) / 2, 0);
    slot.position.x = index ? 0.074 : -0.074;
    cache.set(id, slot);
    return slot;
  }
  return {
    box: batches.replace('delivery-tote', [body]),
    stock: batches.replace('delivery-produce', []),
    pack(manifest) {
      if (packed === manifest) return;
      packed = manifest;
      const [first, second = first] = manifest;
      this.stock = batches.replace('delivery-produce', first ? [contents(first, 0), contents(second, 1)] : []);
    },
  };
}

function drawerCycle(t, paid, enabled) {
  if (!enabled) return { open: 0, travel: 0 };
  const delay = paid ? 0 : 0.4;
  return {
    open: smooth(t, -2.38, -1.86) - smooth(t, 0.93 + delay, 1.51 + delay),
    travel: smooth(t, -1.79, -1.22) - smooth(t, 0.4 + delay, 0.89 + delay),
  };
}

const stop = new vec(), carried = new vec();
const turnTo = (from, to, amount) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * amount;

// The parcel moves between three support frames. A paid shipment stays at
// the drawer. On a failed charge the porter lifts it again and retraces the
// same lane with the produce still inside. At a door without room for a
// drawer, carry the reusable case back empty after a successful exchange.
export function transfer(actor, parcel, state, locker, ground) {
  const { route, t, timing, accepted, returning, bay } = state;
  if (state.manifest && timing && t >= timing.park && t < timing.depart) parcel.pack(state.manifest);
  const { box, stock } = parcel;
  const dock = route?.dock;
  const drawer = drawerCycle(t, accepted, Boolean(dock && timing));
  const y = dock ? ground(dock.x, dock.z) : 0;
  locker.display(dock, y, drawer.open, drawer.travel);
  parcel.hold = parcel.reach = 0;
  if (!timing || !route || t < timing.park || t > timing.depart || (!returning && t > 1.51)) {
    box.visible = stock.visible = false;
    return;
  }
  const { pickup, home } = timing;
  const touch = returning ? home + 0.51 : pickup;
  const atVan = returning ? smooth(t, home + 0.025, touch) : 1 - smooth(t, touch, touch + 0.45);
  const atDoor = smooth(t, -0.74, -0.15) - (returning ? smooth(t, 0.06, 0.51) : 0);
  const release = returning ? smooth(t, touch, home + 0.81)
    : smooth(t, 0.005, 0.36);
  parcel.hold = smooth(t, pickup - 0.35, pickup - 0.02) * (1 - release);
  parcel.reach = Math.max(atVan, atDoor);
  box.visible = true;
  stock.visible = !(accepted && !dock && t >= 0);
  const actorYaw = actor.rotation.y;
  const tucked = smooth(t, 0.33, 0.49) - smooth(t, 1.21, 1.53);
  const reach = THREE.MathUtils.lerp(route.reach, 0.22, tucked);
  const bounce = Math.sin(4 * Math.PI * actor.userData.motion.cycle) * 0.009 * actor.userData.motion.walk;
  carried.set(0, 1.025 + bounce, reach).applyQuaternion(actor.quaternion).add(actor.position);
  let yaw = actorYaw;
  if (atVan > 0) {
    stop.set(4.65, road + 1.048, -3.994 + 0.66 + bay.extend * 0.485);
    carried.lerp(stop, atVan);
    carried.y += 0.034 * Math.sin(Math.PI * atVan);
    yaw = turnTo(actorYaw, Math.PI, atVan);
  } else if (atDoor && dock) {
    const d = depth + extension * drawer.travel;
    stop.set(dock.x - dock.dx * d, y + trayY, dock.z - dock.dz * d);
    carried.lerp(stop, atDoor);
    carried.y += 0.021 * Math.sin(Math.PI * atDoor);
    yaw = turnTo(actorYaw, Math.atan2(dock.dx, dock.dz), atDoor);
  } else if (atDoor) {
    carried.y -= 0.087 * atDoor;
  }
  box.position.copy(carried);
  box.rotation.y = yaw;
  stock.position.copy(box.position);
  stock.rotation.y = yaw;
  parcel.across.set(1, 0, 0).applyQuaternion(box.quaternion);
  parcel.along.set(0, 0.6 - 0.40 * parcel.reach, 1).normalize().applyQuaternion(box.quaternion);
  parcel.leftHandle.set(-0.191, 0.182, -0.013).applyQuaternion(box.quaternion).add(box.position);
  parcel.rightHandle.set(0.191, 0.182, -0.013).applyQuaternion(box.quaternion).add(box.position);
}

export function receiving(scene, tools, batches, lights, ground) {
  const locker = receivingBay(tools, batches);
  const parcel = { ...caseModel(tools, batches), across: new vec(), along: new vec(), leftHandle: new vec(), rightHandle: new vec() };
  const actor = createCharacter({ id: 'porter-71', name: 'Nico', path: [] }, false);
  lights.bind(actor.userData.mesh.material);
  actor.userData.stride = {};
  scene.add(actor);
  function draw(state, clock, dt, paused, reset) {
    const pose = runnerPose(state.route, state.t, state.timing);
    const { x, z, yaw, seat } = pose;
    const placing = updateCharacterPlacement(actor, {
      x, y: ground(x, z), z, heading: yaw, dt, paused, reset, interpolated: true,
    });
    transfer(actor, parcel, state, locker, ground);
    const service = { clock, action: '', progress: 0, parcel,
      strideAmount: Math.min(1, placing.distance / Math.max(0.0001, dt * 1.34)),
      resting: true, benchSeat: seat ?? 0, benchLean: pose.lean,
      gaze: seat ? Math.sin(clock * 0.67) * 0.56 * seat : 0 };
    updateCharacter(actor, { ...placing, dt, paused, seated: seat > 0.5, moving: seat === undefined && placing.moving, support: ground, service });
    const stride = actor.userData.stride;
    stride.moving = placing.moving;
    stride.dx = Math.sin(yaw);
    stride.dz = Math.cos(yaw);
  }
  return { actor, draw, parcel, locker, dispose: () => actor.userData.disposeCharacter() };
}
