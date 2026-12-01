import type { SessionUser } from "~/lib/session.server";

/** What the protected app layout hands its child pages through `<Outlet context>`. */
// Outlet context: a parent route passes values to whichever child renders in its <Outlet>,
// like React context scoped to one layout. Pages read it with `useOutletContext`.
export type AppOutletContext = { user: SessionUser };
