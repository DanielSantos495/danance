import { z } from "zod";
import type { WithdrawalInput } from "@/application/finance/savings-use-cases";
import {
  id,
  isoDate,
  note,
  optionalId,
  type ParsedForm,
  parseForm,
  requiredAmount,
} from "./finance-fields";

const schema = z.object({
  budgetId: id,
  amount: requiredAmount,
  occurredOn: isoDate,
  note,
  destinationBudgetId: optionalId.default(null),
});

export function parseWithdrawalForm(form: FormData): ParsedForm<WithdrawalInput> {
  return parseForm(schema, form);
}
