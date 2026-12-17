import Decimal from "decimal.js";
import type { BudgetDraft } from "../../src/domain/finance/budgets.ts";
import { DEFAULT_SETTINGS } from "../../src/domain/settings/settings.ts";
import { createFixedClock } from "./fixed-clock.ts";
import { createInMemoryFinance } from "./in-memory-finance.ts";
import { createInMemoryUserSettingsRepository } from "./in-memory-user-settings-repository.ts";
import { createSequentialIds } from "./sequential-ids.ts";

/**
 * Fixture for finance use-case tests: in-memory storage, a clock fixed at
 * 2026-12-10 10:00 in Bogotá, predictable ids and Bogotá/COP settings for `userId`.
 */
export async function createFinanceHarness(userId = "user-1") {
  const finance = createInMemoryFinance();
  const settings = createInMemoryUserSettingsRepository();
  await settings.save(userId, DEFAULT_SETTINGS);
  const clock = createFixedClock("2026-12-10T15:00:00Z");
  const deps = { uow: finance.uow, settings, clock, newId: createSequentialIds() };
  return { ...finance, settings, clock, deps, userId };
}

export const draft = (
  name: string,
  pct: number | string,
  overrides: Partial<BudgetDraft> = {},
): BudgetDraft => ({
  name,
  kind: "spending",
  percentage: new Decimal(pct),
  role: null,
  ...overrides,
});
