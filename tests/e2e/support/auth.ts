import { expect, type Page } from "@playwright/test";
import { es } from "../../../app/i18n/es";
import { firstLink, latestEmailTo, uniqueEmail } from "./outbox";

export type TestUser = { name: string; email: string; password: string };

/** A new user with a unique email and a password that meets the 12-character minimum. */
export function newUser(): TestUser {
  return { name: "Ana Prueba", email: uniqueEmail(), password: "clave-de-prueba-123" };
}

/** Fills the sign-up form (Turnstile's test key passes on its own) and submits it. */
export async function submitSignUp(page: Page, user: TestUser): Promise<void> {
  await page.goto("/registro");
  await page.getByLabel(es.fields.name, { exact: true }).fill(user.name);
  await page.getByLabel(es.fields.email, { exact: true }).fill(user.email);
  await page.getByLabel(es.fields.password, { exact: true }).fill(user.password);
  // The button stays disabled until Turnstile hands over a token; click() waits for that
  // (Playwright's auto-waiting "actionability" checks), so no manual sleep is needed.
  await page.getByRole("button", { name: es.auth.signUp.submit }).click();
  await expect(page.getByRole("heading", { name: es.auth.checkEmail.title })).toBeVisible();
}

/** The verification link from the newest email sent to `email`. */
export async function verificationLink(email: string): Promise<string> {
  const mail = await latestEmailTo(email);
  return firstLink(mail.text, "/api/auth/verify-email");
}

/**
 * Signs up through the UI and opens the emailed verification link, which also signs the
 * user in (autoSignInAfterVerification). Ends on the home page.
 */
export async function signUpAndVerify(page: Page, user: TestUser): Promise<void> {
  await submitSignUp(page, user);
  await page.goto(await verificationLink(user.email));
  await expect(page.getByRole("heading", { name: es.home.greeting(user.name) })).toBeVisible();
}

/** Fills and submits the sign-in form on the current page (it must be /ingresar). */
export async function submitSignIn(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel(es.fields.email, { exact: true }).fill(email);
  await page.getByLabel(es.fields.password, { exact: true }).fill(password);
  await page.getByRole("button", { name: es.auth.signIn.submit }).click();
}
