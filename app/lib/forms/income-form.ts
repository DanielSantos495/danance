import { z } from "zod";
import type { IncomeInput } from "@/application/finance/income-use-cases";
import { DISTRIBUTION_MODES } from "@/domain/finance/income";
import { es } from "~/i18n/es";
import {
  isoDate,
  note,
  optionalId,
  type ParsedForm,
  parseForm,
  requiredAmount,
} from "./finance-fields";

const schema = z
  .object({
    amount: requiredAmount,
    receivedOn: isoDate,
    note,
    mode: z.enum(DISTRIBUTION_MODES, { message: es.finance.form.required }),
    targetBudgetId: optionalId.default(null),
  })
  // superRefine: a check across fields (the budget matters only in mode "single"); the
  // issue's `path` puts the message under the budget select.
  .superRefine((v, ctx) => {
    if (v.mode === "single" && v.targetBudgetId === null) {
      ctx.addIssue({ code: "custom", path: ["targetBudgetId"], message: es.finance.form.required });
    }
  })
  .transform(
    (v): IncomeInput => ({ ...v, targetBudgetId: v.mode === "single" ? v.targetBudgetId : null }),
  );

export function parseIncomeForm(form: FormData): ParsedForm<IncomeInput> {
  return parseForm(schema, form);
}
