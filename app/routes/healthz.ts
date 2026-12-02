import { getContainer } from "@/composition/container";
import { healthResponse } from "~/lib/health";

// Resource route: it exports a loader but no default component, so React Router
// serves its Response directly (like an API endpoint) instead of rendering HTML.
export async function loader() {
  return healthResponse({ database: await getContainer().pingDatabase() });
}
