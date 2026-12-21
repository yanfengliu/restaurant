// Generated from Simu/runtime/motion.ts. Edit the source in Simu.
// MIT (c) 2026 Yanfeng Liu. Source SHA-256 9a0db686f2bd3d87c231eccdd45c213d34a89143a845ed901b6efd5c4342fe71
interface PointXZ { x: number; z: number }

/** Spend a movement budget on a host-approved route, including every corner
 * crossed in the interval. The path is a queue of remaining destinations. */
export function followPathXZ(
  actor: PointXZ & { path?: PointXZ[] },
  distance: number,
  tolerance = 0,
): boolean {
  if (!(distance >= 0 && Number.isFinite(distance)) || !(tolerance >= 0 && Number.isFinite(tolerance)))
    throw new RangeError('Invalid travel budget');
  while (actor.path?.length && distance > 0) {
    const target = actor.path[0]!;
    const dx = target.x - actor.x, dz = target.z - actor.z;
    const length = Math.hypot(dx, dz);
    if (length <= distance + tolerance) {
      actor.x = target.x;
      actor.z = target.z;
      actor.path.shift();
      distance -= length;
    } else {
      actor.x += dx / length * distance;
      actor.z += dz / length * distance;
      break;
    }
  }
  return !actor.path?.length;
}
