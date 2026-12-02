import type { Pool } from "pg";
import { expect, it } from "vitest";
import { pingDatabase } from "./client.ts";

// Stub (a minimal hand-made stand-in): `query` returns a promise that never settles, like a
// connection attempt to a black-holed host. Only this path exercises the Promise.race timeout.
it("reports a hanging query as down once the timeout elapses", async () => {
  const hanging = { query: () => new Promise(() => {}) } as unknown as Pool;
  const started = Date.now();
  expect(await pingDatabase(hanging, 100)).toBe(false);
  expect(Date.now() - started).toBeLessThan(1000);
});
