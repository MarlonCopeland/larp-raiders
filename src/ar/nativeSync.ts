/**
 * Helpers that keep per-frame ViroGameLoopUtils writes (each one a native bridge command)
 * down to values that actually changed.
 */

/** Smallest scale we ever send: a true 0 can produce degenerate matrices on some devices. */
export const MIN_SCALE = 0.001;

/** True when `next` differs from `last` (or there is no `last`) by more than `eps` on any axis. */
export function vecChanged(last: readonly number[] | null, next: readonly number[], eps: number): boolean {
  if (!last || last.length !== next.length) return true;
  for (let i = 0; i < next.length; i++) if (Math.abs(next[i] - last[i]) > eps) return true;
  return false;
}
