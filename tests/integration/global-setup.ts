import { runMigrations } from "../../src/infra/db/migrate.ts";
import { TEST_DATABASE_URL } from "./env.ts";

// Vitest runs globalSetup once before any test file. Migrating here means integration
// tests always see the current schema, like running `db:migrate` before a CI test job.
export default async function setup(): Promise<void> {
  await runMigrations(TEST_DATABASE_URL);
}
