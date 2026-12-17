import type { BaseCurrency } from "@/domain/money/money";
import { formatMoney } from "~/lib/format-money";
import { cn } from "~/lib/utils";

/** An amount in the user's currency. Digits are tabular so columns of money line up. */
export function Money({
  amount,
  currency,
  className,
}: {
  amount: string;
  currency: BaseCurrency;
  className?: string;
}) {
  return <span className={cn("tabular-nums", className)}>{formatMoney(amount, currency)}</span>;
}
