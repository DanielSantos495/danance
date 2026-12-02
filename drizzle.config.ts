import { defineConfig } from "drizzle-kit";

// Read by `drizzle-kit generate`: it diffs the TypeScript schema against the previous
// snapshot and writes a new SQL migration file into `out`.
export default defineConfig({
  schema: "./src/infra/db/schema/index.ts",
  out: "./src/infra/db/migrations",
  dialect: "postgresql",
  // Maps camelCase TypeScript fields to snake_case SQL columns automatically.
  casing: "snake_case",
});
