import type { FixedIncomeUseCases } from "../application/finance/fixed-income-use-cases.ts";
import type { JobLogger } from "./worker.ts";

/**
 * The `income.fixed` handler. Thin on purpose: it calls one use case, which is idempotent
 * (the fixed_income_period row), so a retried or duplicated job can never pay twice.
 */
export function fixedIncomeJob(
  useCases: Pick<FixedIncomeUseCases, "registerDueAutoIncomes">,
  logger: JobLogger,
): () => Promise<void> {
  return async () => {
    const { registered } = await useCases.registerDueAutoIncomes();
    // Only a count at info level: amounts and user ids are personal data.
    logger.info({ registered }, "fixed income job done");
  };
}
