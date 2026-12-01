import { defineConfig, devices } from "@playwright/test";

// Load the committed test-only environment into this process, so global setup (migrations,
// reset) and the web server below use the same values. `loadEnvFile` never overrides a
// variable already set in the shell, so global setup double-checks it got the e2e database.
process.loadEnvFile(".env.e2e");

const PORT = Number(process.env.PORT ?? 3000);
const baseURL = `http://localhost:${PORT}`;

// The keys the server needs, copied from .env.e2e (now in process.env).
const SERVER_ENV_KEYS = [
  "APP_ENV",
  "DATABASE_URL",
  "BETTER_AUTH_URL",
  "BETTER_AUTH_SECRET",
  "DATA_ENCRYPTION_KEY",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "MAIL_TRANSPORT",
  "MAIL_FROM",
  "OUTBOX_DIR",
  "TURNSTILE_SITE_KEY",
  "TURNSTILE_SECRET_KEY",
  "LOG_LEVEL",
  "PORT",
] as const;

// Object.fromEntries + filter: a plain `Record<string, string>` without undefined values,
// which is the type `webServer.env` accepts.
const serverEnv = Object.fromEntries(
  SERVER_ENV_KEYS.flatMap((key) => {
    const value = process.env[key];
    return value === undefined ? [] : [[key, value]];
  }),
);

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  // Every test signs up its own user, so tests are independent and can run in parallel.
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    // Traces (DOM snapshots, network, console) only for failures that were retried.
    trace: "on-first-retry",
    locale: "es-CO",
    timezoneId: "America/Bogota",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    // Pixel-class phone: checks the mobile-first, single-column layouts.
    { name: "mobile-chrome", use: { ...devices["Pixel 7"] } },
  ],
  // E2E runs the PRODUCTION build (what users get), not the dev server, so bundling or
  // SSR-only bugs show up here too. Playwright waits for /healthz before the first test.
  webServer: {
    command: "pnpm build && pnpm start",
    url: `${baseURL}/healthz`,
    env: serverEnv,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
