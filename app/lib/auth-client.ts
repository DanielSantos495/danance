import { createAuthClient } from "better-auth/react";
import { es } from "~/i18n/es";

/**
 * Browser-side Better Auth client. Its methods (`signUp.email`, `signIn.email`...) POST to
 * our own `/api/auth/*` resource route; with no `baseURL` it uses the page's origin.
 */
// Client SDK: like Shopify's Storefront API client, a typed wrapper over fetch() so pages
// call `authClient.signIn.email(...)` instead of hand-building requests and parsing JSON.
export const authClient = createAuthClient();

/** Header Better Auth's captcha plugin reads the Turnstile token from. */
export const CAPTCHA_HEADER = "x-captcha-response";

/**
 * Where the emailed sign-up verification link lands. On success Better Auth signs the user
 * in, so the auth layout forwards them to "/". Landing here signed OUT means the link did
 * not work (expired, or already used), so the sign-in page explains that.
 */
export const VERIFICATION_CALLBACK = "/ingresar?enlace=verificacion";

/** Shape of the `error` Better Auth's client returns instead of throwing. */
type AuthClientError = { status: number; code?: string | undefined };

/** Maps a Better Auth client error to a Spanish message for the form. */
export function authErrorMessage(error: AuthClientError): string {
  const errors = es.auth.errors;
  // 429 = rate limited (too many attempts from this IP in the time window).
  if (error.status === 429) return errors.tooManyRequests;
  switch (error.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return errors.invalidCredentials;
    case "PASSWORD_TOO_SHORT":
      return errors.passwordTooShort;
    case "PASSWORD_TOO_LONG":
      return errors.passwordTooLong;
    case "INVALID_EMAIL":
      return errors.invalidEmail;
    case "MISSING_RESPONSE":
    case "VERIFICATION_FAILED":
    case "UNKNOWN_ERROR":
      // Codes from the captcha plugin: the Turnstile token was missing or rejected.
      return errors.captcha;
    default:
      return errors.generic;
  }
}
