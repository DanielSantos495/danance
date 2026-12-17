import type { Page } from "@playwright/test";
import { es } from "../../app/i18n/es";
import { newUser, signUpAndVerify } from "./support/auth";
import { expect, test } from "./support/test";

// Every test signs up a fresh user (default base currency COP), so balances never leak.
test.beforeEach(async ({ page }) => {
  await signUpAndVerify(page, newUser());
  // VoidForm asks window.confirm(); Playwright dismisses dialogs by default, which would
  // cancel the submit. Accepting mirrors a user who clicks "Aceptar".
  page.on("dialog", (dialog) => dialog.accept());
});

/** COP as formatMoney prints it: "$", a non-breaking space, dots for thousands. */
const cop = (digits: string) => `$ ${digits}`;

async function createBudget(
  page: Page,
  name: string,
  percentage: string,
  kind: keyof typeof es.finance.kinds = "spending",
) {
  await page.goto("/presupuestos");
  // Scope to the "Nuevo presupuesto" region: every existing budget has its own (hidden)
  // edit form with the same labels, so a page-wide getByLabel would match several inputs.
  const form = page.getByRole("region", { name: es.finance.budgets.newTitle });
  await form.getByLabel(es.fields.name, { exact: true }).fill(name);
  await form.getByLabel(es.finance.budgets.kind).selectOption({ label: es.finance.kinds[kind] });
  await form.getByLabel(es.finance.budgets.percentage).fill(percentage);
  await form.getByRole("button", { name: es.finance.budgets.create }).click();
  const active = page.getByRole("region", { name: es.finance.budgets.activeTitle });
  await expect(active.getByText(name, { exact: true })).toBeVisible();
}

async function registerIncome(page: Page, amount: string) {
  await page.goto("/ingresos");
  await page.getByLabel(es.finance.amount, { exact: true }).fill(amount);
  await page.getByRole("radio", { name: es.finance.incomes.modes.all }).check();
  await page.getByRole("button", { name: es.finance.incomes.register }).click();
  // Post/Redirect/Get: after the redirect the month list shows the new income.
  await expect(page.getByText(cop(amount), { exact: true }).first()).toBeVisible();
  // After a successful save the form starts empty again, so a second click can't
  // silently register the same income twice.
  await expect(page.getByLabel(es.finance.amount, { exact: true })).toHaveValue("");
}

/** The dashboard card whose heading is `name` (an <article> has the implicit role "article"). */
function card(page: Page, name: string) {
  return page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
}

test("distributes an income across budgets", async ({ page }) => {
  await createBudget(page, "Mercado", "50");
  await createBudget(page, "Arriendo", "30");
  await registerIncome(page, "1.000.001");

  await page.goto("/");
  // Largest remainder: 500.000,5 / 300.000,3 / 200.000,2 → the leftover peso goes to Mercado.
  await expect(card(page, "Mercado").getByText(cop("500.001"), { exact: true })).toBeVisible();
  await expect(card(page, "Arriendo").getByText(cop("300.000"), { exact: true })).toBeVisible();
  await expect(
    card(page, es.finance.unassigned).getByText(cop("200.000"), { exact: true }),
  ).toBeVisible();
});

test("shows overspending", async ({ page }) => {
  await createBudget(page, "Mercado", "50");
  await createBudget(page, "Arriendo", "30");
  await registerIncome(page, "1.000.001");

  await page.goto("/gastos");
  await page.getByLabel(es.finance.amount, { exact: true }).fill("600.000");
  await page.getByLabel(es.finance.budget, { exact: true }).selectOption({ label: "Mercado" });
  await page.getByRole("button", { name: es.finance.expenses.record }).click();
  await expect(page.getByText(cop("600.000"), { exact: true }).first()).toBeVisible();
  await expect(page.getByLabel(es.finance.amount, { exact: true })).toHaveValue("");

  await page.goto("/");
  await expect(card(page, "Mercado").getByText(es.dashboard.overBy(cop("99.999")))).toBeVisible();
});

test("completes a savings goal", async ({ page }) => {
  await createBudget(page, "Mercado", "50");
  await createBudget(page, "Emergencia", "10", "savings");

  await page.goto("/ahorros");
  const pot = page.getByRole("region", { name: "Emergencia" });
  // The goal form sits inside a closed <details>; open it like a user would.
  await pot.locator("summary", { hasText: es.finance.savings.createGoal }).click();
  await pot.getByLabel(es.finance.savings.target).fill("100.000");
  await pot.getByRole("button", { name: es.finance.savings.createGoal }).click();
  await expect(pot.getByText(es.finance.savings.progress(0))).toBeVisible();

  await registerIncome(page, "1.000.000");

  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: es.dashboard.goalCompleted("Emergencia") }),
  ).toBeVisible();
  // A reached goal stops the pot's share: it is set to 0% so new incomes skip it.
  await page.goto("/presupuestos");
  const active = page.getByRole("region", { name: es.finance.budgets.activeTitle });
  await expect(active.getByText(`${es.finance.kinds.savings} · 0%`)).toBeVisible();
});

test("withdraws from a pot and starts the form empty", async ({ page }) => {
  await createBudget(page, "Mercado", "50");
  await createBudget(page, "Emergencia", "10", "savings");
  await registerIncome(page, "1.000.000");

  await page.goto("/ahorros");
  const pot = page.getByRole("region", { name: "Emergencia" });
  await pot.locator("summary", { hasText: es.finance.savings.withdrawTitle }).click();
  await pot.getByLabel(es.finance.amount, { exact: true }).fill("30.000");
  await pot.getByRole("button", { name: es.finance.savings.withdraw, exact: true }).click();
  await expect(pot.getByText(cop("70.000"), { exact: true })).toBeVisible();
  // A second click must not withdraw the same amount again.
  await expect(pot.getByLabel(es.finance.amount, { exact: true })).toHaveValue("");
});

test("voids an income", async ({ page }) => {
  await createBudget(page, "Mercado", "50");
  await registerIncome(page, "1.000.000");

  // <details>/<summary>: the void form opens on click, then its submit asks to confirm.
  await page.locator("summary", { hasText: es.finance.void }).click();
  await page.getByRole("button", { name: es.finance.void, exact: true }).click();
  await expect(page.getByText(es.finance.voided, { exact: true })).toBeVisible();

  await page.goto("/");
  await expect(card(page, "Mercado").getByText(cop("0"), { exact: true })).toBeVisible();
});

test("confirms the fixed income", async ({ page }) => {
  await page.goto("/ajustes");
  await page.getByLabel(es.settings.fixedIncome.amount).fill("2.000.000");
  await page.getByLabel(es.settings.fixedIncome.day).fill("1");
  await page.getByRole("button", { name: es.settings.save }).click();
  await expect(page.getByText(es.settings.saved)).toBeVisible();

  await page.goto("/");
  const question = page.getByRole("heading", { name: /¿Recibiste tu ingreso fijo/ });
  await expect(question).toBeVisible();
  await page.getByRole("button", { name: es.dashboard.confirm }).click();
  // Confirming registers the income and redirects home, where the card is gone for good.
  await expect(page).toHaveURL("/");
  await expect(question).toHaveCount(0);
  await page.goto("/ingresos");
  await expect(
    page.getByText(es.finance.incomes.sources.fixed_confirmed, { exact: false }),
  ).toBeVisible();
});

test("fits the screen width on every finance page", async ({ page }) => {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("a viewport is configured for every project");
  for (const path of ["/", "/ingresos", "/gastos", "/presupuestos", "/ahorros"]) {
    await page.goto(path);
    // Anything wider than the screen makes mobile Chrome zoom the whole page out.
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width, path).toBeLessThanOrEqual(viewport.width);
  }
});
