import { Link } from "react-router";
import { es } from "~/i18n/es";

/** The danance wordmark, linking home. */
export function Brand() {
  return (
    <Link
      to="/"
      className="inline-flex items-center gap-2 rounded-md font-heading text-lg font-semibold tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {/* Decorative mark: hidden from screen readers, the text already names the link. */}
      <svg aria-hidden="true" viewBox="0 0 28 28" className="size-7">
        <rect width="28" height="28" rx="8" className="fill-primary" />
        <path
          d="M7 18.5 11.5 14l3 3L21 10.5M21 10.5h-4.5M21 10.5V15"
          fill="none"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="stroke-primary-foreground"
        />
      </svg>
      {es.app.name}
    </Link>
  );
}
