import { es } from "../../app/i18n/es";
import { newUser, signUpAndVerify } from "./support/auth";
import { expect, test } from "./support/test";

const TOKEN = "pk_test_ABCDEFGH1234";

// Each test signs up a fresh user, so settings and secrets never leak between tests.
test.beforeEach(async ({ page }) => {
  await signUpAndVerify(page, newUser());
  await page.goto("/ajustes");
  await expect(page.getByRole("heading", { name: es.settings.title, level: 1 })).toBeVisible();
});

test("saves general and fixed-income settings", async ({ page }) => {
  await page.getByLabel(es.settings.fixedIncome.amount).fill("8.000.000");
  await page.getByLabel(es.settings.fixedIncome.day).fill("15");
  await page.getByRole("switch", { name: es.settings.fixedIncome.auto }).check();
  await page.getByLabel(es.settings.leftovers.reviewEveryDays).fill("10");
  await page.getByRole("button", { name: es.settings.save }).click();
  await expect(page.getByText(es.settings.saved)).toBeVisible();

  await page.reload();
  await expect(page.getByLabel(es.settings.fixedIncome.amount)).toHaveValue("8.000.000");
  await expect(page.getByLabel(es.settings.fixedIncome.day)).toHaveValue("15");
  await expect(page.getByRole("switch", { name: es.settings.fixedIncome.auto })).toBeChecked();
  await expect(page.getByLabel(es.settings.leftovers.reviewEveryDays)).toHaveValue("10");
});

test("shows field errors for an amount without a day", async ({ page }) => {
  await page.getByLabel(es.settings.fixedIncome.amount).fill("8.000.000");
  await page.getByRole("button", { name: es.settings.save }).click();
  await expect(page.getByText(es.settings.errors.required_together)).toBeVisible();
});

test("stores a secret write-only", async ({ page }) => {
  const market = page.getByRole("region", { name: es.settings.market.title });

  await market.getByLabel(es.settings.market.token).fill(TOKEN);
  await market.getByRole("button", { name: es.settings.secret.save }).click();
  await expect(market.getByText("1234")).toBeVisible();
  await expect(market.getByText(es.settings.secretSaved)).toBeVisible();
  // The typed value must not survive in the DOM after saving.
  await expect(market.getByLabel(es.settings.market.token)).toHaveValue("");

  await market.getByLabel(es.settings.market.token).fill("pk_test_ZZZZZZZZ9876");
  await market.getByRole("button", { name: es.settings.secret.replace }).click();
  await expect(market.getByText("9876")).toBeVisible();

  await market.getByRole("button", { name: es.settings.secret.remove }).click();
  await expect(market.getByText(es.settings.secretSaved)).toHaveCount(0);
  await expect(market.getByRole("button", { name: es.settings.secret.save })).toBeVisible();
});

test("rejects a malformed secret", async ({ page }) => {
  const market = page.getByRole("region", { name: es.settings.market.title });
  await market.getByLabel(es.settings.market.token).fill("short");
  await market.getByRole("button", { name: es.settings.secret.save }).click();
  await expect(market.getByText(es.settings.secretErrors.invalid)).toBeVisible();
});

test("never sends a saved secret back to the browser", async ({ page }) => {
  const market = page.getByRole("region", { name: es.settings.market.title });
  await market.getByLabel(es.settings.market.token).fill(TOKEN);
  await market.getByRole("button", { name: es.settings.secret.save }).click();
  await expect(market.getByText("1234")).toBeVisible();

  // `page.request` shares the browser's cookies: this is exactly what the server sends.
  const html = await page.request.get("/ajustes");
  expect(await html.text()).not.toContain("ABCDEFGH");
  // Single fetch: client navigations get the loader data from `<path>.data`.
  const data = await page.request.get("/ajustes.data");
  expect(data.status()).toBe(200);
  const body = await data.text();
  expect(body).toContain("1234");
  expect(body).not.toContain("ABCDEFGH");
});

test("applies the saved theme right away", async ({ page }) => {
  await page.getByLabel(es.settings.general.theme).selectOption("dark");
  await page.getByRole("button", { name: es.settings.save }).click();
  await expect(page.getByText(es.settings.saved)).toBeVisible();
  // The action also sets the theme cookie, so the server renders the new theme.
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
