import type { Clock } from "../../src/ports/clock.ts";

/** Fake clock: returns a fixed instant that a test can move with `set`. */
export function createFixedClock(iso: string): Clock & { set(iso: string): void } {
  let current = new Date(iso);
  return {
    now: () => new Date(current),
    set(next) {
      current = new Date(next);
    },
  };
}
