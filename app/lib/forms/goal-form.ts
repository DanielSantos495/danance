import type Decimal from "decimal.js";
import { z } from "zod";
import { id, type ParsedForm, parseForm, percentage, requiredAmount } from "./finance-fields";

export type GoalFormValue = { budgetId: string; target: Decimal; percentage: Decimal };

const schema = z.object({ budgetId: id, target: requiredAmount, percentage });

export function parseGoalForm(form: FormData): ParsedForm<GoalFormValue> {
  return parseForm(schema, form);
}
