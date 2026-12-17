import type Decimal from "decimal.js";
import { z } from "zod";
import { parseIsoDate } from "@/domain/time/calendar";
import { es } from "~/i18n/es";
import { parseLocalizedAmount } from "~/lib/amount-input";
import { parsePercentageInput } from "./percentage";

// Shared Zod fields for the finance forms. Each one turns raw form text into a domain
// value, or adds an issue whose message is the Spanish text shown under the field.
const f = es.finance.form;

export const requiredAmount = z.string().transform((text, ctx): Decimal => {
  const parsed = parseLocalizedAmount(text);
  if (parsed.kind === "amount") return parsed.value;
  ctx.addIssue({ code: "custom", message: parsed.kind === "empty" ? f.required : f.invalidAmount });
  return z.NEVER;
});

export const percentage = z.string().transform((text, ctx): Decimal => {
  const parsed = parsePercentageInput(text);
  if (parsed !== "invalid") return parsed;
  ctx.addIssue({ code: "custom", message: f.invalidPercentage });
  return z.NEVER;
});

export const isoDate = z.string().transform((text, ctx) => {
  const parsed = parseIsoDate(text.trim());
  if (parsed) return parsed;
  ctx.addIssue({ code: "custom", message: text.trim() === "" ? f.required : f.invalidDate });
  return z.NEVER;
});

export const id = z.uuid({ message: f.invalid });
/** An optional id: "" (the "none" option of a select) becomes null. */
export const optionalId = z
  .string()
  .transform((text) => (text === "" ? null : text))
  .pipe(z.uuid({ message: f.invalid }).nullable());
export const note = z.string().default("");

/** The select value that stands for Sin asignar, whose budget id is null. */
export const UNASSIGNED_VALUE = "sin-asignar";
/** A required budget choice where Sin asignar is allowed: "sin-asignar" becomes null. */
export const budgetRef = z
  .string()
  .refine((text) => text !== "", { message: f.required })
  .transform((text) => (text === UNASSIGNED_VALUE ? null : text))
  .pipe(z.uuid({ message: f.invalid }).nullable());

export type FormErrors = Record<string, string>;
export type ParsedForm<T> = { ok: true; value: T } | { ok: false; errors: FormErrors };

/** Runs a schema over the form's text fields; first message per field wins. */
export function parseForm<T>(schema: z.ZodType<T>, form: FormData): ParsedForm<T> {
  const raw: Record<string, string> = {};
  for (const [key, value] of form) if (typeof value === "string") raw[key] = value;
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { ok: true, value: parsed.data };
  const errors: FormErrors = {};
  for (const issue of parsed.error.issues) {
    const field = String(issue.path[0] ?? "form");
    // A missing field arrives as Zod's own English message; show our Spanish one instead.
    errors[field] ??= issue.code === "invalid_type" ? f.required : issue.message;
  }
  return { ok: false, errors };
}

/** Maps InvalidInputError issues from the use cases to Spanish field messages. */
export function issuesToErrors(issues: { field: string; code: string }[]): FormErrors {
  const messages: Record<string, string> = es.finance.errors;
  const errors: FormErrors = {};
  for (const { field, code } of issues)
    errors[field] ??= messages[code] ?? es.finance.errors.generic;
  return errors;
}

/**
 * The message for the form's top alert: `errors.form`, or else any error on a field the
 * form has no input for (a use case may report on "income" or "period"), so no failure
 * is ever silent.
 */
export function formLevelError(
  errors: FormErrors,
  renderedFields: readonly string[],
): string | undefined {
  if (errors.form) return errors.form;
  return Object.entries(errors).find(([field]) => !renderedFields.includes(field))?.[1];
}
