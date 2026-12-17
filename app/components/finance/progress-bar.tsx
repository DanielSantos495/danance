import { cn } from "~/lib/utils";

/** A horizontal bar for 0–100 (values above 100 fill the bar), with an accessible name. */
export function ProgressBar({
  value,
  label,
  tone = "default",
}: {
  value: number;
  label: string;
  tone?: "default" | "danger";
}) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    // role="progressbar" + aria-valuenow lets a screen reader say "45 percent".
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      className="h-2 w-full overflow-hidden rounded-full bg-muted"
    >
      <div
        className={cn("h-full rounded-full", tone === "danger" ? "bg-destructive" : "bg-primary")}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
