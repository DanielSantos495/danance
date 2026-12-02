import { test as base } from "@playwright/test";

// Every request in a test run comes from 127.0.0.1, so Better Auth's per-IP rate limits
// (3 sign-ups per minute...) would soon block the whole suite. In production Cloudflare puts
// the real client IP in `cf-connecting-ip`; here each test gets its own fake IP the same way.
// 198.18.0.0/15 is reserved for benchmarks, so these never collide with a real address.
let testCounter = 0;

/**
 * Playwright `test` with a per-test client IP. Import `test` from here, not from
 * "@playwright/test", in every e2e spec.
 */
// Fixture override: `context` is the browser context Playwright builds for each test; we
// wrap it so every request to OUR server carries the header. Third-party requests (the
// Turnstile iframe) are left untouched, so the header cannot break their CORS checks.
export const test = base.extend({
  context: async ({ context, baseURL }, use, testInfo) => {
    testCounter += 1;
    const ip = `198.18.${testInfo.workerIndex % 250}.${(testCounter % 250) + 1}`;
    await context.route(`${baseURL}/**`, (route) =>
      route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": ip } }),
    );
    await use(context);
  },
});

export { expect } from "@playwright/test";
