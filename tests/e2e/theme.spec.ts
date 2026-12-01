import { es } from "../../app/i18n/es";
import { newUser, signUpAndVerify } from "./support/auth";
import { expect, test } from "./support/test";

test("renders the chosen theme on the server", async ({ page }) => {
  await signUpAndVerify(page, newUser());

  await page.getByRole("button", { name: es.theme.dark }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  // `page.request` shares the browser's cookies, so this is the raw HTML the server sends
  // on the next visit: the theme must already be there before any JavaScript runs.
  const html = await (await page.request.get("/")).text();
  expect(html).toContain('data-theme="dark"');
});

test("persists the theme for signed-in users", async ({ page }) => {
  await signUpAndVerify(page, newUser());
  await page.getByRole("button", { name: es.theme.dark }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  // The settings page shows the value saved in the database for this user.
  await page.goto("/ajustes");
  await expect(page.getByLabel(es.theme.label, { exact: true })).toHaveValue("dark");
});

test("restores the saved theme on a device without the theme cookie", async ({ page, context }) => {
  await signUpAndVerify(page, newUser());
  await page.getByRole("button", { name: es.theme.dark }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  // Same session, but no theme cookie: like signing in on a new phone.
  await context.clearCookies({ name: "theme" });

  // The protected layout re-sends the cookie from the saved setting...
  const response = await page.request.get("/");
  expect(response.headers()["set-cookie"] ?? "").toMatch(/theme=/);
  // ...so the next server render already uses the saved theme.
  await page.goto("/ajustes");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
