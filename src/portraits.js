import { surfaceGeometry } from './characterSurface.js';
import { refreshEyes } from './gaze.js';

// A portrait changes only the surface on the existing skinned draw.
// Key by live model, not save id. A late reply must never paint a new
// diner after a load, job change or restart that happens to reuse an id.
export function portraits(createWorker, invalidate) {
  let worker, arrival, serial = 0, active = true;
  const records = new Map(), pending = new Map();

  function stop() {
    active = false;
    worker?.terminate();
    worker = null;
    pending.clear();
    arrival = null;
  }

  function accept({ data: { id, surface } }) {
    if (arrival?.id === id) {
      arrival.surface = surface;
      return;
    }
    const record = pending.get(id);
    if (!record) return;
    pending.delete(id);
    record.high = surfaceGeometry(surface);
    if (record.close) invalidate();
  }

  function prepare(actor) {
    if (!active || !createWorker || records.has(actor)) return;
    const { data, mesh, isStaff } = actor.userData;
    const person = { id: data.id, name: data.name, skills: data.skills };
    const slot = { id: ++serial, low: mesh.geometry, high: null, close: false };
    try {
      if (!worker) {
        worker = createWorker();
        worker.onmessage = accept;
        worker.onmessageerror = worker.onerror = stop;
      }
      records.set(actor, slot);
      pending.set(slot.id, slot);
      worker.postMessage({ id: slot.id, staff: isStaff, person });
    } catch {
      // With workers disabled, the compact geometry is still fully animated.
      stop();
    }
  }

  // Reserve one compact surface, including the hands and blink channels.
  // It can be replaced right up to the tick when the entrance opens.
  const matches = guest => arrival && guest.id === arrival.guest.id && guest.name === arrival.guest.name;
  function expect(guest) {
    if (!worker || !guest) { arrival = null; return; }
    if (matches(guest)) return;
    const person = { id: guest.id, name: guest.name };
    arrival = { id: ++serial, guest: person };
    try {
      worker.postMessage({ id: arrival.id, staff: false, person, detail: false });
    } catch {
      stop();
    }
  }
  function take(guest) {
    if (!matches(guest)) return;
    const surface = arrival.surface;
    arrival = null;
    return surface;
  }

  function release(actor) {
    const slot = records.get(actor);
    if (!slot) return;
    pending.delete(slot.id);
    records.delete(actor);
    actor.userData.mesh.geometry = slot.low;
    slot.high?.dispose();
  }

  function frame(camera, height) {
    if (!records.size) return;
    const p = camera.projectionMatrix.elements, m = camera.matrixWorldInverse.elements;
    const perspective = camera.isPerspectiveCamera;
    const factor = height * p[5] * 0.126;
    for (const [group, slot] of records) {
      const { mesh, head } = group.userData;
      const h = head.matrixWorld.elements;
      const x = h[12], y = h[13], z = h[14];
      const d = perspective ? -(x * m[2] + y * m[6] + z * m[10] + m[14]) : 1;
      // A 252 mm face needs detail when it spans about 58 physical pixels.
      // A separate release threshold keeps a nod from exchanging surfaces.
      slot.close = group.visible && d > 0 && factor > d * (slot.close ? 46 : 58) &&
        Math.abs(x * m[0] + y * m[4] + z * m[8] + m[12]) < d / p[0] + 0.38 &&
        Math.abs(x * m[1] + y * m[5] + z * m[9] + m[13]) < d / p[5] + 0.43;
      const previous = mesh.geometry;
      mesh.geometry = slot.close && slot.high ? slot.high : slot.low;
      // A delayed portrait may arrive while the camera is paused. The pose
      // will not run again until the next tick, so copy its fixation here.
      if (mesh.geometry === slot.high && previous !== slot.high) refreshEyes(mesh);
    }
  }

  function dispose() {
    stop();
    for (const actor of records.keys()) release(actor);
  }
  return { prepare, expect, take, release, frame, dispose };
}
