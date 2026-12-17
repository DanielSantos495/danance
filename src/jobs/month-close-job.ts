import type { LeftoverUseCases } from "../application/finance/leftover-use-cases.ts";
import type { JobLogger } from "./worker.ts";

/**
 * The `month.close` handler. Thin like `income.fixed`: the use case is idempotent (the
 * month_close row), so a retried or duplicated run never creates a card twice.
 */
export function monthCloseJob(
  useCases: Pick<LeftoverUseCases, "closeDueMonths">,
  logger: JobLogger,
): () => Promise<void> {
  return async () => {
    const { closed, items } = await useCases.closeDueMonths();
    // Counts only: budget names and amounts are personal data.
    logger.info({ closed, items }, "month close job done");
  };
}
