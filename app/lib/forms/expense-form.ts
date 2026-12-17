import { z } from "zod";
import type { ExpenseInput } from "@/application/finance/expense-use-cases";
import {
  isoDate,
  note,
  optionalId,
  type ParsedForm,
  parseForm,
  requiredAmount,
} from "./finance-fields";

const schema = z.object({
  amount: requiredAmount,
  spentOn: isoDate,
  // The select's "Sin asignar" option sends "" (Unassigned = null).
  budgetId: optionalId.default(null),
  note,
});

export function parseExpenseForm(form: FormData): ParsedForm<ExpenseInput> {
  return parseForm(schema, form);
}
