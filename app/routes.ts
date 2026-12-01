import { type RouteConfig, route } from "@react-router/dev/routes";

// Routes are declared in code (not by file names). Paths in `route()` are relative to `app/`.
export default [route("healthz", "routes/healthz.ts")] satisfies RouteConfig;
