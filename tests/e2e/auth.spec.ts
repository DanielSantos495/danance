import { es } from "../../app/i18n/es";
import {
  newUser,
  signUpAndVerify,
  submitSignIn,
  submitSignUp,
  verificationLink,
} from "./support/auth";
import { firstLink, latestEmailTo } from "./support/outbox";
import { expect, test } from "./support/test";

// End-to-end tests drive a real browser against the production build, the way a user
// would: every layer (React, loaders, Better Auth, Postgres, the mailer) runs for real.

test("signs up, verifies by email and lands on the home page", async ({ page }) => {
  const user = newUser();
  await submitSignUp(page, user);
  await expect(page.getByRole("heading", { name: es.auth.checkEmail.title })).toBeVisible();

  await page.goto(await verificationLink(user.email));

  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: es.home.greeting(user.name) })).toBeVisible();
});

test("sends signed-out visitors to sign in and back", async ({ page }) => {
  const user = newUser();
  await signUpAndVerify(page, user);
  await page.context().clearCookies();

  await page.goto("/ajustes");
  await expect(page).toHaveURL("/ingresar?next=%2Fajustes");

  await submitSignIn(page, user.email, user.password);
  await expect(page).toHaveURL("/ajustes");
  await expect(page.getByRole("heading", { name: es.settings.title })).toBeVisible();
});

test("resets a forgotten password", async ({ page }) => {
  const user = newUser();
  const newPassword = "otra-clave-mas-larga-456";
  await signUpAndVerify(page, user);
  await page.context().clearCookies();

  await page.goto("/olvide-mi-contrasena");
  // Only emails written after this moment count, so the verification email is skipped.
  const since = Date.now();
  await page.getByLabel(es.fields.email, { exact: true }).fill(user.email);
  await page.getByRole("button", { name: es.auth.forgotPassword.submit }).click();
  await expect(page.getByText(es.auth.forgotPassword.sent)).toBeVisible();

  const mail = await latestEmailTo(user.email, { since });
  await page.goto(firstLink(mail.text, "/api/auth/reset-password/"));
  await expect(page).toHaveURL(/\/restablecer-contrasena\?token=/);
  await page.getByLabel(es.fields.newPassword, { exact: true }).fill(newPassword);
  await page.getByRole("button", { name: es.auth.resetPassword.submit }).click();
  await expect(page.getByText(es.auth.signIn.passwordChanged)).toBeVisible();

  await submitSignIn(page, user.email, user.password);
  await expect(page.getByText(es.auth.errors.invalidCredentials)).toBeVisible();

  await submitSignIn(page, user.email, newPassword);
  await expect(page.getByRole("heading", { name: es.home.greeting(user.name) })).toBeVisible();
});

test("signs out", async ({ page }) => {
  await signUpAndVerify(page, newUser());

  await page.getByRole("button", { name: es.nav.signOut }).click();
  await expect(page).toHaveURL("/ingresar");

  await page.goto("/");
  await expect(page).toHaveURL("/ingresar?next=%2F");
});

test("explains an expired or reused link", async ({ page }) => {
  const user = newUser();
  await submitSignUp(page, user);
  const link = await verificationLink(user.email);
  await page.goto(link);
  await expect(page.getByRole("heading", { name: es.home.greeting(user.name) })).toBeVisible();

  // Same link again from a signed-out browser (another device, or after signing out).
  await page.context().clearCookies();
  await page.goto(link);

  await expect(page.getByText(es.auth.linkInvalid)).toBeVisible();
});
