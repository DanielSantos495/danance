import { redirect } from "react-router";
import { getContainer } from "@/composition/container";
import type { Route } from "./+types/sign-out";

// Action-only resource route: there is no loader or component, so it only answers POSTs
// (the "Salir" form). The form has no fields, so there is no input to parse.
export async function action({ request }: Route.ActionArgs) {
  // asResponse: Better Auth returns a full Response, including the Set-Cookie headers that
  // expire the session cookies; it also deletes the session row in the database.
  const response = await getContainer().auth.api.signOut({
    headers: request.headers,
    asResponse: true,
  });
  // Copy each cookie separately (getSetCookie keeps them apart; see session.server.ts).
  const headers = new Headers();
  for (const cookie of response.headers.getSetCookie()) headers.append("Set-Cookie", cookie);
  return redirect("/ingresar", { headers });
}
