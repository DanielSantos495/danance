// CLI entry for `pnpm db:migrate` and for deploys: `node scripts/migrate.ts`.
// Erasable TypeScript only (see src/infra/db/migrate.ts).
import { runMigrations } from "../src/infra/db/migrate.ts";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("migrations: DATABASE_URL is not set");
  process.exit(1);
}

try {
  const result = await runMigrations(databaseUrl);
  console.log(`migrations: ${result}`);
} catch (error) {
  // Print the message only: errors from `pg` can embed the connection string.
  const reason = error instanceof Error ? error.constructor.name : "unknown error";
  console.error(`migrations: failed (${reason})`);
  process.exit(1);
}
