import { defineConfig } from "vitest/config";

export default defineConfig({
  // Reuse Vite's tsconfig-paths resolution so `~/` and `@/` work inside tests too.
  resolve: { tsconfigPaths: true },
  test: {
    // A "project" is a named test group with its own include/exclude globs.
    // `unit` is the fast group (no database); integration tests (*.int.test.ts) live in
    // their own project, so `pnpm test:unit` never touches Postgres.
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: [
            "app/**/*.test.{ts,tsx}",
            "src/**/*.test.ts",
            "tests/architecture/**/*.test.ts",
          ],
          exclude: ["**/*.int.test.ts", "**/node_modules/**"],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["**/*.int.test.ts"],
          exclude: ["**/node_modules/**"],
          // Runs once before all integration files (applies migrations to the test DB).
          globalSetup: ["tests/integration/global-setup.ts"],
          // Files share one database, so they must run one at a time or they would
          // truncate each other's rows mid-test.
          fileParallelism: false,
        },
      },
    ],
  },
});
