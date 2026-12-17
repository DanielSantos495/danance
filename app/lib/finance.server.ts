import { data, redirect } from "react-router";
import {
  ArchivedBudgetError,
  BudgetNotEmptyError,
  InvalidInputError,
  NotFoundError,
} from "@/application/finance/errors";
import { getContainer } from "@/composition/container";
import { todayIn } from "@/domain/time/calendar";
import { es } from "~/i18n/es";
import { type FormErrors, issuesToErrors } from "~/lib/forms/finance-fields";

/** The user's currency and "today" in their timezone, for defaults and formatting. */
export async function financeContext(userId: string) {
  const settings = await getContainer().settings.getSettings(userId);
  // The web edge may read the real clock; domain and use cases get it injected instead.
  return { currency: settings.baseCurrency, today: todayIn(settings.timezone, new Date()) };
}

/** What every finance action answers: which form it was, and its field errors if any. */
export type FinanceActionResult = {
  intent: string;
  /** The record the form was about (a budget, a pot), so the page can put errors beside it. */
  target?: string;
  ok: boolean;
  errors?: FormErrors;
};

/** A 400 answer for a form that failed validation, shown beside the form that sent it. */
export function formFailure(intent: string, errors: FormErrors, target?: string) {
  return data<FinanceActionResult>({ intent, target, ok: false, errors }, { status: 400 });
}

/**
 * Runs one use case for an action and turns the expected business errors into form errors.
 * Anything else (a bug, the database down) is rethrown and becomes the 500 error page.
 */
export async function runFinanceIntent(
  intent: string,
  work: () => Promise<unknown>,
  target?: string,
  redirectTo?: string,
) {
  try {
    await work();
    // Post/Redirect/Get: after a successful write, send the browser to a fresh GET, so a
    // reload doesn't re-submit the form and every input starts empty again.
    if (redirectTo) return redirect(redirectTo);
    return data<FinanceActionResult>({ intent, target, ok: true });
  } catch (error) {
    const messages = es.finance.errors;
    if (error instanceof InvalidInputError) {
      return formFailure(intent, issuesToErrors(error.issues), target);
    }
    if (error instanceof ArchivedBudgetError) {
      return formFailure(intent, { form: messages.archived }, target);
    }
    if (error instanceof BudgetNotEmptyError) {
      return formFailure(intent, { form: messages.not_empty }, target);
    }
    if (error instanceof NotFoundError) {
      return formFailure(intent, { form: messages.not_found }, target);
    }
    throw error;
  }
}

/** Formats a stored percentage ("12.50") the es-CO way ("12,5"). */
export function formatPercent(value: string): string {
  return value.replace(/\.?0+$/, "").replace(".", ",") || "0";
}
