import type { MonthSentence } from "@/domain/finance/overview";
import { es } from "~/i18n/es";

/** The dashboard's one-line summary of the month, in Spanish. */
export function monthSentenceText(sentence: MonthSentence): string {
  const templates = es.dashboard.sentence;
  // `switch` on the discriminant: inside each case TypeScript knows which fields exist,
  // so `sentence.monthPct` is only reachable where it is defined.
  switch (sentence.kind) {
    case "no_income":
      return templates.no_income;
    case "on_track":
      return templates.on_track(sentence.monthPct, sentence.spentPct);
    case "ahead":
      return templates.ahead(sentence.monthPct, sentence.spentPct);
  }
}
