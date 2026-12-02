import { z } from "zod";
import {
  AI_MODELS,
  BASE_CURRENCIES,
  type SettingsIssue,
  THEMES,
  type UserSettings,
} from "@/domain/settings/settings";
import { es } from "~/i18n/es";
import { parseLocalizedAmount } from "~/lib/amount-input";

export type SettingsErrors = Partial<Record<keyof UserSettings, string>>;

export type ParsedSettingsForm =
  | { ok: true; patch: Partial<UserSettings> }
  | { ok: false; errors: SettingsErrors };

// A text input always submits a string (possibly empty). Zod turns "" into null, and any
// other text into an integer or a validation error: the browser's `min`/`max` attributes
// are only hints, so the server must still check.
const optionalInt = z
  .string()
  .trim()
  .transform((text, ctx) => {
    if (text === "") return null;
    if (!/^\d+$/.test(text)) {
      ctx.addIssue({ code: "custom", message: "invalid" });
      return z.NEVER;
    }
    return Number(text);
  });

const amountField = z.string().transform((text, ctx) => {
  const parsed = parseLocalizedAmount(text);
  if (parsed.kind === "invalid") {
    ctx.addIssue({ code: "custom", message: "invalid" });
    return z.NEVER;
  }
  return parsed.kind === "amount" ? parsed.value : null;
});

// Fields that are always on the form (blank is meaningful) vs. fields that only change
// when they were sent (so a partial form, like the theme switcher, cannot reset the rest).
const formSchema = z.object({
  baseCurrency: z.enum(BASE_CURRENCIES).optional(),
  timezone: z.string().min(1).optional(),
  theme: z.enum(THEMES).optional(),
  aiModel: z.enum(AI_MODELS).optional(),
  fixedIncomeAmount: amountField,
  fixedIncomeDay: optionalInt,
  reviewEveryDays: z.string().trim().regex(/^\d+$/).transform(Number).optional(),
});

/**
 * Turns the settings form into a patch for `updateSettings`. This only checks the SHAPE of
 * each field; business rules (ranges, "amount and day go together") live in the domain.
 */
export function parseSettingsForm(form: FormData): ParsedSettingsForm {
  // FormData.get returns string | File | null; keep only strings, drop missing keys.
  const raw: Record<string, string> = {};
  for (const [key, value] of form.entries()) if (typeof value === "string") raw[key] = value;

  const parsed = formSchema.safeParse({
    ...raw,
    // A blank money/day input means "no fixed income", so a missing key reads as "".
    fixedIncomeAmount: raw.fixedIncomeAmount ?? "",
    fixedIncomeDay: raw.fixedIncomeDay ?? "",
  });
  if (!parsed.success) {
    const errors: SettingsErrors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as keyof UserSettings;
      errors[field] ??= es.settings.errors.invalid;
    }
    return { ok: false, errors };
  }

  // Unchecked checkboxes are not sent at all: absence means false.
  const patch: Partial<UserSettings> = {
    fixedIncomeAmount: parsed.data.fixedIncomeAmount,
    fixedIncomeDay: parsed.data.fixedIncomeDay,
    fixedIncomeAuto: raw.fixedIncomeAuto !== undefined,
  };
  // Optional fields join the patch only when sent, so a partial form never resets the rest.
  if (parsed.data.baseCurrency) patch.baseCurrency = parsed.data.baseCurrency;
  if (parsed.data.timezone) patch.timezone = parsed.data.timezone;
  if (parsed.data.theme) patch.theme = parsed.data.theme;
  if (parsed.data.aiModel) patch.aiModel = parsed.data.aiModel;
  if (parsed.data.reviewEveryDays !== undefined) {
    patch.reviewEveryDays = parsed.data.reviewEveryDays;
  }
  return { ok: true, patch };
}

/** Maps domain validation issues to the Spanish message shown under each field. */
export function settingsIssuesToErrors(issues: SettingsIssue[]): SettingsErrors {
  const errors: SettingsErrors = {};
  for (const { field, code } of issues) errors[field] ??= es.settings.errors[code];
  return errors;
}
