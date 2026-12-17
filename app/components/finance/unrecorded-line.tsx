import type { BaseCurrency } from "@/domain/money/money";
import { es } from "~/i18n/es";
import { formatMoney } from "~/lib/format-money";

/** "En promedio se te escapan X al mes sin registrar", shown only once there is an average. */
export function UnrecordedLine({
  average,
  currency,
}: {
  average: string | null;
  currency: BaseCurrency;
}) {
  if (average === null) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {es.dashboard.unrecordedAverage(formatMoney(average, currency))}
    </p>
  );
}
