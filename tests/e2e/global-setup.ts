import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { createDb } from "../../src/infra/db/client.ts";
import { runMigrations } from "../../src/infra/db/migrate.ts";

// Playwright runs this once before any test: bring the e2e
// database to the current schema, empty it, and clear old emails, so every run starts clean.
export default async function globalSetup(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  // Safety catch: this TRUNCATEs every table. A DATABASE_URL exported in the shell wins
  // over .env.e2e, so refuse to run against anything that is not the e2e database.
  if (!databaseUrl || new URL(databaseUrl).pathname !== "/danance_e2e") {
    throw new Error("e2e global setup: DATABASE_URL must point at the danance_e2e database");
  }

  await runMigrations(databaseUrl);

  const { db, pool } = createDb(databaseUrl);
  try {
    const result = await db.execute<{ tablename: string }>(
      sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
    );
    if (result.rows.length > 0) {
      const tables = result.rows.map((row) => `"public"."${row.tablename}"`).join(", ");
      await db.execute(sql.raw(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`));
    }
  } finally {
    await pool.end();
  }

  await rm(resolve(process.env.OUTBOX_DIR ?? ".tmp/e2e-outbox"), { recursive: true, force: true });
}
