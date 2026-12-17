import type { Page } from "@playwright/test";
import { es } from "../../../app/i18n/es";
import { expect } from "./test";

/** COP as formatMoney prints it: "$", a non-breaking space, dots for thousands. */
export const cop = (digits: string) => `$ ${digits}`;

export async function createBudget(
  page: Page,
  name: string,
  percentage: string,
  kind: keyof typeof es.finance.kinds = "spending",
  options: { investment?: boolean } = {},
) {
  await page.goto("/presupuestos");
  // Scope to the "Nuevo presupuesto" region: every existing budget has its own (hidden)
  // edit form with the same labels, so a page-wide getByLabel would match several inputs.
  const form = page.getByRole("region", { name: es.finance.budgets.newTitle });
  await form.getByLabel(es.fields.name, { exact: true }).fill(name);
  await form.getByLabel(es.finance.budgets.kind).selectOption({ label: es.finance.kinds[kind] });
  await form.getByLabel(es.finance.budgets.percentage).fill(percentage);
  if (options.investment) await form.getByLabel(es.finance.budgets.investment).check();
  await form.getByRole("button", { name: es.finance.budgets.create }).click();
  const active = page.getByRole("region", { name: es.finance.budgets.activeTitle });
  await expect(active.getByText(name, { exact: true })).toBeVisible();
}

/** Registers an income in mode Todos; `receivedOn` (YYYY-MM-DD) defaults to today. */
export async function registerIncome(page: Page, amount: string, receivedOn?: string) {
  await page.goto("/ingresos");
  await page.getByLabel(es.finance.amount, { exact: true }).fill(amount);
  if (receivedOn) await page.getByLabel(es.finance.date, { exact: true }).fill(receivedOn);
  await page.getByRole("radio", { name: es.finance.incomes.modes.all }).check();
  await page.getByRole("button", { name: es.finance.incomes.register }).click();
  // Post/Redirect/Get: after the redirect the month list shows the new income (only when
  // it is dated this month: the page lists the current month).
  if (!receivedOn) {
    await expect(page.getByText(cop(amount), { exact: true }).first()).toBeVisible();
  }
  // After a successful save the form starts empty again, so a second click can't
  // silently register the same income twice.
  await expect(page.getByLabel(es.finance.amount, { exact: true })).toHaveValue("");
}

/** The dashboard card whose heading is `name` (an <article> has the implicit role "article"). */
export function card(page: Page, name: string) {
  return page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
}
