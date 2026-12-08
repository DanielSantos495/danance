import { describe, expect, it } from "vitest";
import { captchaOptions } from "./captcha-options.ts";

const base = {
  BETTER_AUTH_URL: "https://danance.curyapps.com",
  TURNSTILE_SECRET_KEY: "secret-under-test",
};

describe("captchaOptions", () => {
  it("accepts only the app's own hostname in production", () => {
    const options = captchaOptions({ ...base, APP_ENV: "production" });
    expect(options).toEqual({
      provider: "cloudflare-turnstile",
      secretKey: "secret-under-test",
      allowedHostnames: ["danance.curyapps.com"],
    });
  });

  // Cloudflare's always-pass test keys report a placeholder hostname, not ours, so a
  // hostname filter would reject every local and E2E sign-in.
  it.each(["development", "test", "e2e"] as const)("skips the hostname check in %s", (appEnv) => {
    const options = captchaOptions({ ...base, APP_ENV: appEnv });
    expect(options).not.toHaveProperty("allowedHostnames");
  });
});
