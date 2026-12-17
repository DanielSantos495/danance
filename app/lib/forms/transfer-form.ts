import { z } from "zod";
import type { TransferInput } from "@/application/finance/transfer-use-cases";
import { es } from "~/i18n/es";
import {
  budgetRef,
  isoDate,
  note,
  type ParsedForm,
  parseForm,
  requiredAmount,
} from "./finance-fields";

// `.refine` on the whole object: a rule that needs two fields at once. `path` puts the
// message under the destination select, where the user fixes it.
const schema = z
  .object({
    fromBudgetId: budgetRef,
    toBudgetId: budgetRef,
    amount: requiredAmount,
    occurredOn: isoDate,
    note,
  })
  .refine((value) => value.fromBudgetId !== value.toBudgetId, {
    path: ["toBudgetId"],
    message: es.finance.errors.same_budget,
  });

export function parseTransferForm(form: FormData): ParsedForm<TransferInput> {
  return parseForm(schema, form);
}
