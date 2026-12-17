import type { Page } from "@playwright/test";
import { monthName } from "../../app/components/finance/month-picker";
import { es } from "../../app/i18n/es";
import { newUser, signUpAndVerify } from "./support/auth";
import { closeMonthFor } from "./support/close-month";
import { card, cop, createBudget, registerIncome } from "./support/finance";
import { expect, test } from "./support/test";

const L = es.dashboard.leftover;

/** Today's month in Bogotá (the users' timezone), and the 15th of the month before it. */
function previousMonth() {
  // en-CA formats dates as YYYY-MM-DD, which is exactly an ISO date.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
  const [year, month] = today.split("-").map(Number) as [number, number];
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;
  const period = `${prevYear}-${String(prevMonth).padStart(2, "0")}`;
  return { period, day15: `${period}-15` };
}

const prev = previousMonth();

// Every test: Mercado 50% and Inversión 30% (investment role), a 1.000.000 income dated last
// month (Mercado 500.000, Inversión 300.000, Sin asignar 200.000), then last month is closed.
test.beforeEach(async ({ page }) => {
  const user = newUser();
  await signUpAndVerify(page, user);
  page.on("dialog", (dialog) => dialog.accept());
  await createBudget(page, "Mercado", "50");
  await createBudget(page, "Inversión", "30", "spending", { investment: true });
  await registerIncome(page, "1.000.000", prev.day15);
  await closeMonthFor(user.email);
  await page.goto("/");
});

/** The leftover card asking about `budget`'s `amount`. */
function leftoverCard(page: Page, amount: string, budget: string) {
  return card(page, L.question(cop(amount), budget));
}

test("reviews a leftover by moving it", async ({ page }) => {
  const mercado = leftoverCard(page, "500.000", "Mercado");
  await expect(mercado).toBeVisible();
  await expect(
    card(page, "Mercado").getByText(L.tag(cop("500.000"), monthName(prev.period))),
  ).toBeVisible();

  await mercado.locator("summary", { hasText: L.move }).click();
  // Inversión (the investment budget) is preselected as the destination.
  await expect(mercado.getByLabel(L.moveTo)).toHaveValue(/.+/);
  await expect(mercado.getByLabel(L.moveTo).locator("option:checked")).toHaveText("Inversión");
  await mercado.getByLabel(es.finance.amount, { exact: true }).first().fill("200.000");
  await mercado.getByRole("button", { name: L.moveSubmit, exact: true }).click();

  await expect(leftoverCard(page, "500.000", "Mercado")).toHaveCount(0);
  await expect(card(page, "Mercado").getByText(cop("300.000"), { exact: true })).toBeVisible();
  await expect(card(page, "Inversión").getByText(cop("500.000"), { exact: true })).toBeVisible();
});

test("writes off an unrecorded leftover", async ({ page }) => {
  const mercado = leftoverCard(page, "500.000", "Mercado");
  await mercado.locator("summary", { hasText: L.writeOff }).click();
  await mercado.getByLabel(es.finance.amount, { exact: true }).last().fill("100.000");
  await mercado.getByRole("button", { name: L.writeOffSubmit, exact: true }).click();

  await expect(leftoverCard(page, "500.000", "Mercado")).toHaveCount(0);
  await expect(page.getByText(es.dashboard.unrecordedAverage(cop("100.000")))).toBeVisible();

  await page.goto(`/gastos?mes=${prev.period}`);
  const section = page.getByRole("region", { name: es.finance.expenses.unrecordedTitle });
  await expect(section.getByText(cop("100.000"), { exact: true })).toBeVisible();
});

test("shows an invalid amount on its card", async ({ page }) => {
  const mercado = leftoverCard(page, "500.000", "Mercado");
  await mercado.locator("summary", { hasText: L.writeOff }).click();
  await mercado.getByLabel(es.finance.amount, { exact: true }).last().fill("abc");
  await mercado.getByRole("button", { name: L.writeOffSubmit, exact: true }).click();
  await expect(mercado.getByText(es.finance.form.invalidAmount)).toBeVisible();
});

test("snoozes a leftover", async ({ page }) => {
  const mercado = leftoverCard(page, "500.000", "Mercado");
  await mercado.getByRole("button", { name: L.snooze, exact: true }).click();

  await expect(leftoverCard(page, "500.000", "Mercado")).toHaveCount(0);
  // "Después" only hides the card: the money and its tag stay.
  await expect(
    card(page, "Mercado").getByText(L.tag(cop("500.000"), monthName(prev.period))),
  ).toBeVisible();
});

test("moves money between budgets", async ({ page }) => {
  await page.goto("/presupuestos");
  const move = page.getByRole("region", { name: es.finance.transfers.title });
  await move.getByLabel(es.finance.transfers.from).selectOption("sin-asignar");
  await move
    .getByLabel(es.finance.transfers.to)
    .selectOption({ label: es.finance.transfers.withBalance("Mercado", cop("500.000")) });
  await move.getByLabel(es.finance.amount, { exact: true }).fill("50.000");
  await move.getByRole("button", { name: es.finance.transfers.submit, exact: true }).click();
  await expect(move.getByLabel(es.finance.amount, { exact: true })).toHaveValue("");

  await page.goto("/");
  await expect(card(page, "Mercado").getByText(cop("550.000"), { exact: true })).toBeVisible();

  await page.goto("/presupuestos");
  await move.locator("summary", { hasText: es.finance.void }).click();
  await move.getByRole("button", { name: es.finance.void, exact: true }).click();
  await expect(move.getByText(es.finance.voided, { exact: true })).toBeVisible();

  await page.goto("/");
  await expect(card(page, "Mercado").getByText(cop("500.000"), { exact: true })).toBeVisible();
  await expect(
    card(page, es.finance.unassigned).getByText(cop("200.000"), { exact: true }),
  ).toBeVisible();
});
