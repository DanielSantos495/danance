import { expect, it } from "vitest";
import { TEST_DATABASE_URL } from "../../../tests/integration/env.ts";
import { createDb, pingDatabase } from "./client.ts";

// Integration test: talks to a real Postgres (docker compose up -d postgres) instead of
// a mock, so it proves the driver, URL and network path actually work.
it("pings a live database", async () => {
  const { pool } = createDb(TEST_DATABASE_URL);
  expect(await pingDatabase(pool)).toBe(true);
  await pool.end();
});

it("reports an unreachable database as down within the timeout", async () => {
  const { pool } = createDb("postgres://danance:danance@127.0.0.1:1/none");
  const started = Date.now();
  expect(await pingDatabase(pool, 1000)).toBe(false);
  expect(Date.now() - started).toBeLessThan(3000);
  await pool.end();
});
