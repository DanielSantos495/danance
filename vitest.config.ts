import { defineConfig } from "vitest/config";

export default defineConfig({
  // Reuse Vite's tsconfig-paths resolution so `~/` and `@/` work inside tests too.
  resolve: { tsconfigPaths: true },
  test: {
    // A "project" is a named test group with its own include/exclude globs.
    // `unit` is the fast group (no database); integration tests (*.int.test.ts)
    // will get their own project later, so `pnpm test:unit` never touches Postgres.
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
    ],
  },
});
