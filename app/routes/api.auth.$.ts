import { getContainer } from "@/composition/container";
import type { Route } from "./+types/api.auth.$";

// Resource route for Better Auth: GETs (email links, OAuth callbacks) arrive in the loader,
// POSTs (sign-in, sign-up...) in the action. Both pass the raw Fetch `Request` through, the
// same Request/Response objects a browser's fetch() uses, so no adapter layer is needed.
// No try/catch here: createAuth already wraps `handler` so an unexpected error is logged
// through pino (query params dropped) and answered with a generic 500.
export function loader({ request }: Route.LoaderArgs) {
  return getContainer().auth.handler(request);
}

export function action({ request }: Route.ActionArgs) {
  return getContainer().auth.handler(request);
}
