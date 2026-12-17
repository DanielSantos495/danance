import type * as React from "react";
import { Label } from "~/components/ui/label";

// Shared form building blocks (first written for /ajustes): a native <select> styled like
// the Input component, a labelled field with its hint or error, and a titled section.
export const selectClass =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm dark:bg-input/30 dark:[&>option]:bg-popover";

/** Label + control + hint/error, wired together for screen readers (id, aria-describedby). */
export function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error && (
        <p id={`${id}-note`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-note`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    // A <section> with aria-labelledby is a "region" landmark: assistive tech (and our
    // E2E tests) can find it by its heading.
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <div className="flex flex-col gap-1">
        <h2 id={id} className="font-heading text-lg font-medium">
          {title}
        </h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}
