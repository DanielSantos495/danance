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

// test.fixme: a known-pending test. Playwright skips it and lists it as "fixme", so it can't
// be forgotten. Task 10 (the settings page) removes the fixme.
test.fixme("persists the theme for signed-in users", async ({ page }) => {
  await signUpAndVerify(page, newUser());
  await page.getByRole("button", { name: es.theme.dark }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  // The settings page shows the value saved in the database for this user.
  await page.goto("/ajustes");
  await expect(page.getByLabel(es.theme.label)).toContainText(es.theme.dark);
});
