import type { captcha } from "better-auth/plugins";
import type { Env } from "../config/env.ts";

// Parameters<typeof f>[0]: the type of f's first argument, taken from the library itself,
// so this file breaks at compile time if Better Auth renames an option.
type CaptchaOptions = Parameters<typeof captcha>[0];

/**
 * Turnstile settings for Better Auth's captcha plugin. The token travels in the
 * `x-captcha-response` header, and the server checks it with Cloudflare's siteverify API.
 */
export function captchaOptions(
  env: Pick<Env, "APP_ENV" | "BETTER_AUTH_URL" | "TURNSTILE_SECRET_KEY">,
): CaptchaOptions {
  const options: CaptchaOptions = {
    provider: "cloudflare-turnstile",
    secretKey: env.TURNSTILE_SECRET_KEY,
  };
  // A widget can list several domains (for example production plus localhost). Siteverify
  // reports which hostname the challenge was solved on, so production accepts only its own:
  // a token solved on any other page doesn't open our sign-up or sign-in. Like checking an
  // order's `shop` domain in a Shopify webhook before trusting it.
  if (env.APP_ENV !== "production") return options;
  return { ...options, allowedHostnames: [new URL(env.BETTER_AUTH_URL).hostname] };
}
