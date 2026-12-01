import type { Env } from "../../src/infra/config/env.ts";

/** Default credentials used by the auth integration tests. */
export const ANA = {
  name: "Ana",
  email: "ana@example.com",
  password: "clave-muy-segura-123",
} as const;

/** Turnstile's documented dummy token; the stubbed siteverify accepts it. */
export const DUMMY_CAPTCHA = "XXXX.DUMMY.TOKEN.XXXX";

export type AuthRequestOptions = {
  ip?: string;
  /** `null` sends no captcha header at all. */
  captcha?: string | null;
  cookie?: string;
  email?: string;
  password?: string;
  name?: string;
};

type Handler = { handler(request: Request): Promise<Response> };

// Each call gets its own client IP (198.18.0.0/15 is reserved for benchmarking), because the
// in-memory rate limiter lives for the whole test process and would otherwise count requests
// from earlier tests against later ones.
let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `198.18.${Math.floor(ipCounter / 250) % 250}.${(ipCounter % 250) + 1}`;
}

/**
 * Request builders that call `auth.handler` directly with a real `Request`, the same object
 * React Router hands to the resource route, so no HTTP server is needed.
 */
export function authRequests(auth: Handler, env: Env) {
  const base = `${env.BETTER_AUTH_URL}/api/auth`;

  function headersFor(options: AuthRequestOptions): Headers {
    const headers = new Headers({
      "content-type": "application/json",
      // A browser always sends Origin on POST; Better Auth's CSRF check requires it.
      origin: env.BETTER_AUTH_URL,
      "cf-connecting-ip": options.ip ?? nextIp(),
    });
    const captcha = options.captcha === undefined ? DUMMY_CAPTCHA : options.captcha;
    if (captcha !== null) headers.set("x-captcha-response", captcha);
    if (options.cookie) headers.set("cookie", options.cookie);
    return headers;
  }

  function post(path: string, body: unknown, options: AuthRequestOptions): Promise<Response> {
    return auth.handler(
      new Request(`${base}${path}`, {
        method: "POST",
        headers: headersFor(options),
        body: JSON.stringify(body),
      }),
    );
  }

  return {
    signUp(options: AuthRequestOptions = {}) {
      return post(
        "/sign-up/email",
        {
          name: options.name ?? ANA.name,
          email: options.email ?? ANA.email,
          password: options.password ?? ANA.password,
        },
        options,
      );
    },
    signIn(options: AuthRequestOptions = {}) {
      return post(
        "/sign-in/email",
        { email: options.email ?? ANA.email, password: options.password ?? ANA.password },
        options,
      );
    },
    requestReset(options: AuthRequestOptions = {}) {
      return post("/request-password-reset", { email: options.email ?? ANA.email }, options);
    },
    resetPassword(token: string, newPassword: string, options: AuthRequestOptions = {}) {
      return post("/reset-password", { token, newPassword }, options);
    },
    /** GET an absolute URL (e.g. a link from an email) through the handler. */
    get(url: string, options: AuthRequestOptions = {}) {
      return auth.handler(new Request(url, { method: "GET", headers: headersFor(options) }));
    },
  };
}
