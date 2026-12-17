import { z } from "zod";
import { BUDGET_KINDS, type BudgetDraft } from "@/domain/finance/budgets";
import { es } from "~/i18n/es";
import { type ParsedForm, parseForm, percentage } from "./finance-fields";

export { parsePercentageInput } from "./percentage";

const schema = z
  .object({
    name: z.string(),
    kind: z.enum(BUDGET_KINDS, { message: es.finance.form.required }),
    percentage,
    // A checkbox sends "on" when ticked and nothing at all when not.
    investment: z.literal("on").optional(),
  })
  .transform(
    (v): BudgetDraft => ({
      name: v.name,
      kind: v.kind,
      percentage: v.percentage,
      role: v.investment ? "investment" : null,
    }),
  );

/** Shape-checks the budget form; the domain applies the rules (names, totals, roles). */
export function parseBudgetForm(form: FormData): ParsedForm<BudgetDraft> {
  return parseForm(schema, form);
}
