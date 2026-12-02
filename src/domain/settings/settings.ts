import Decimal from "decimal.js";

// `as const` tuples: the runtime list (used by validation and DB CHECKs) and the union type
// are derived from one source, so they cannot drift apart.
export const BASE_CURRENCIES = ["COP", "USD"] as const;
export const THEMES = ["light", "dark", "system"] as const;
export const AI_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] as const;

export type BaseCurrency = (typeof BASE_CURRENCIES)[number];
export type Theme = (typeof THEMES)[number];
export type AiModel = (typeof AI_MODELS)[number];

/** A user's preferences. Money is a Decimal (never a JS number) to avoid float rounding. */
export type UserSettings = {
  baseCurrency: BaseCurrency;
  timezone: string;
  fixedIncomeAmount: Decimal | null;
  fixedIncomeDay: number | null;
  fixedIncomeAuto: boolean;
  reviewEveryDays: number;
  theme: Theme;
  aiModel: AiModel;
};

export const DEFAULT_SETTINGS: UserSettings = {
  baseCurrency: "COP",
  timezone: "America/Bogota",
  fixedIncomeAmount: null,
  fixedIncomeDay: null,
  fixedIncomeAuto: false,
  reviewEveryDays: 14,
  theme: "system",
  aiModel: "claude-opus-5-5",
};

export type SettingsIssue = {
  // keyof turns the property names of UserSettings into a union of string literals.
  field: keyof UserSettings;
  code: "required_together" | "out_of_range" | "invalid" | "requires_fixed_income";
};

const MAX_DECIMALS = 4;
// NUMERIC(20,4) = 20 digits in total, 4 after the point, so at most 16 before it. Postgres
// rejects anything larger with an overflow error, so catch it here as a validation issue.
const MAX_INTEGER_DIGITS = 16;
const AMOUNT_LIMIT = new Decimal(10).pow(MAX_INTEGER_DIGITS);

/** Pure validation: returns every problem found (an empty array means valid). */
export function validateSettings(settings: UserSettings): SettingsIssue[] {
  const issues: SettingsIssue[] = [];
  const { fixedIncomeAmount: amount, fixedIncomeDay: day } = settings;

  if ((amount === null) !== (day === null)) {
    // Report on whichever half is missing.
    issues.push({
      field: amount === null ? "fixedIncomeAmount" : "fixedIncomeDay",
      code: "required_together",
    });
  }
  if (amount !== null) {
    if (!amount.isFinite()) issues.push({ field: "fixedIncomeAmount", code: "invalid" });
    else if (amount.lte(0) || amount.gte(AMOUNT_LIMIT)) {
      issues.push({ field: "fixedIncomeAmount", code: "out_of_range" });
    } else if (amount.decimalPlaces() > MAX_DECIMALS) {
      issues.push({ field: "fixedIncomeAmount", code: "invalid" });
    }
  }
  if (day !== null && (!Number.isInteger(day) || day < 1 || day > 31)) {
    issues.push({ field: "fixedIncomeDay", code: "out_of_range" });
  }
  if (
    !Number.isInteger(settings.reviewEveryDays) ||
    settings.reviewEveryDays < 1 ||
    settings.reviewEveryDays > 90
  ) {
    issues.push({ field: "reviewEveryDays", code: "out_of_range" });
  }
  if (!Intl.supportedValuesOf("timeZone").includes(settings.timezone)) {
    issues.push({ field: "timezone", code: "invalid" });
  }
  if (settings.fixedIncomeAuto && amount === null) {
    issues.push({ field: "fixedIncomeAuto", code: "requires_fixed_income" });
  }
  return issues;
}
