import { vi } from "vitest";

export const TURNSTILE_SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Makes Cloudflare's captcha check succeed without touching the network. Only the siteverify
 * URL is intercepted; every other `fetch` goes through to the real implementation.
 * @returns A function that restores the original `fetch`.
 */
export function stubTurnstile(): () => void {
  const realFetch = globalThis.fetch;
  // Spy with a fake implementation: the real global is swapped for the test's duration,
  // like overriding `window.fetch` in a browser test, then restored by `mockRestore`.
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === TURNSTILE_SITEVERIFY_URL) return Response.json({ success: true });
    return realFetch(input, init);
  });
  return () => spy.mockRestore();
}
