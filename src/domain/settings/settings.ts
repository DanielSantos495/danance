import type Decimal from "decimal.js";
import { type BaseCurrency, MAX_AMOUNT, MINOR_DECIMALS } from "../money/money.ts";
import type { IsoDate } from "../time/calendar.ts";

// Re-exported so existing imports keep working; currencies live with the money rules.
export { BASE_CURRENCIES, type BaseCurrency } from "../money/money.ts";

// `as const` tuples: the runtime list (used by validation and DB CHECKs) and the union type
// are derived from one source, so they cannot drift apart.
export const THEMES = ["light", "dark", "system"] as const;
export const AI_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] as const;

export type Theme = (typeof THEMES)[number];
export type AiModel = (typeof AI_MODELS)[number];

/** A user's preferences. Money is a Decimal (never a JS number) to avoid float rounding. */
export type UserSettings = {
  baseCurrency: BaseCurrency;
  timezone: string;
  fixedIncomeAmount: Decimal | null;
  fixedIncomeDay: number | null;
  fixedIncomeAuto: boolean;
  /**
   * Server-managed: the local day the fixed income was set up, its day changed or auto was
   * turned on. Due dates before it are offered as a card, never registered by surprise.
   */
  fixedIncomeSince: IsoDate | null;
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
  fixedIncomeSince: null,
  reviewEveryDays: 14,
  theme: "system",
  aiModel: "claude-opus-5-5",
};

export type SettingsIssue = {
  // keyof turns the property names of UserSettings into a union of string literals.
  field: keyof UserSettings;
  code:
    | "required_together"
    | "out_of_range"
    | "invalid"
    | "requires_fixed_income"
    | "locked"
    | "too_many_decimals";
};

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
    else if (amount.lte(0) || amount.gte(MAX_AMOUNT)) {
      issues.push({ field: "fixedIncomeAmount", code: "out_of_range" });
    } else if (amount.decimalPlaces() > MINOR_DECIMALS[settings.baseCurrency]) {
      // Same rule as an income (COP: whole pesos, USD: cents). Checked against the currency
      // being saved, so switching USD → COP with "1500.25" stored is refused too.
      issues.push({ field: "fixedIncomeAmount", code: "too_many_decimals" });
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
