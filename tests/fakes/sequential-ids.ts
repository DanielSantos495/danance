import type { IdGenerator } from "../../src/ports/id-generator.ts";

/** Predictable ids ("id-1", "id-2", ...) so test failures are easy to read. */
export function createSequentialIds(prefix = "id"): IdGenerator {
  let next = 0;
  return () => {
    next += 1;
    return `${prefix}-${next}`;
  };
}
