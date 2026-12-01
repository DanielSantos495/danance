import { healthResponse } from "~/lib/health";

// Resource route: it exports a loader but no default component, so React Router
// serves its Response directly (like an API endpoint) instead of rendering HTML.
export function loader() {
  return healthResponse({});
}
