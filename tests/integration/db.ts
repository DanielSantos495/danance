import { sql } from "drizzle-orm";
import { createDb, type Db } from "../../src/infra/db/client.ts";
import { TEST_DATABASE_URL } from "./env.ts";

let shared: ReturnType<typeof createDb> | undefined;

/** One shared connection pool per test worker, pointed at the integration database. */
export function testDb(): Db {
  shared ??= createDb(TEST_DATABASE_URL);
  return shared.db;
}

/**
 * Empties every `public` table between tests so each starts from a known state.
 * RESTART IDENTITY resets sequences; CASCADE also clears tables that reference others.
 * Drizzle's own bookkeeping lives in the `drizzle` schema, so migrations stay recorded.
 */
export async function resetDb(): Promise<void> {
  const db = testDb();
  const result = await db.execute<{ tablename: string }>(
    sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
  );
  if (result.rows.length === 0) return;
  const tables = result.rows.map((row) => `"public"."${row.tablename}"`).join(", ");
  await db.execute(sql.raw(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`));
}
