import { type RouteConfig, route } from "@react-router/dev/routes";

// Routes are declared in code (not by file names). Paths in `route()` are relative to `app/`.
export default [
  route("healthz", "routes/healthz.ts"),
  // Splat route: `*` matches every path below /api/auth (sign-in, callbacks...), so one
  // file hands all of them to Better Auth's own router.
  route("api/auth/*", "routes/api.auth.$.ts"),
] satisfies RouteConfig;
