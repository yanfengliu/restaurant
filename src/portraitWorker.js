import { surfaceData } from './characterSurface.js';

// Only the name, appearance seed and job skills are used here. The worker
// cannot see the restaurant, take a turn or change a guest's decisions.
self.onmessage = ({ data: { id, person, staff, detail = true } }) => {
  const surface = surfaceData(person, staff, detail);
  self.postMessage({ id, surface }, Object.values(surface).map(a => a.buffer));
};
