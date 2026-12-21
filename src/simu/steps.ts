// Generated from Simu/runtime/steps.ts. Edit the source in Simu.
// MIT (c) 2026 Yanfeng Liu. Source SHA-256 63f4deff9989c6faa4d5f0750aaa53acdf9fbbb2a6a6b2457a6faca3f3235339
// Keep elapsed time and the remainder in the host's save. Rendering never
// contributes time. The caller sets the unit for all three arguments.
function check(pending: number, step: number, tolerance: number): void {
  if (!Number.isFinite(pending) || !Number.isFinite(step) || !(step > 0) ||
      !(tolerance >= 0 && tolerance < step) || pending < -tolerance ||
      !Number.isSafeInteger(Math.floor((pending + tolerance) / step)))
    throw new RangeError('Invalid fixed step interval');
}

/** Consume whole steps by division. A boundary rounded up within tolerance
 * leaves a signed debt. The host decides whether to retain or forgive it. */
export function splitSteps(pending: number, step: number, tolerance = 0): { steps: number; remainder: number } {
  check(pending, step, tolerance);
  const whole = Math.floor((pending + tolerance) / step);
  // At a large boundary, adding the tolerance before division can round
  // down. Pay any whole step still present in the smaller carry now, before
  // a paused frame can consume it without receiving more elapsed time.
  const carry = Math.max(-tolerance, pending - whole * step);
  const extra = Math.floor((carry + tolerance) / step);
  const steps = whole + extra;
  if (!Number.isSafeInteger(steps) || !Number.isFinite(steps * step))
    throw new RangeError('Unrepresentable fixed step interval');
  // Rounding the product can otherwise make a legal carry fail validation
  // on the next paused frame. Never borrow more than the configured tolerance.
  const remainder = Math.max(-tolerance, carry - extra * step) || 0;
  return { steps, remainder };
}

/** Preserve the repeated subtraction used by existing saves. The update
 * limit deliberately discards excess time, including any fractional tail. */
export function runSteps(
  pending: number,
  step: number,
  advance: (seconds: number) => void,
  limit: number,
  tolerance = 0,
): number {
  check(pending, step, tolerance);
  if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('Invalid step limit');
  for (let i = 0; i < limit; i++) {
    if (pending + tolerance < step) return pending;
    advance(step);
    pending = Math.max(0, pending - step);
  }
  return 0;
}
