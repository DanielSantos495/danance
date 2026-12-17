import { index, layout, type RouteConfig, route } from "@react-router/dev/routes";

// Routes are declared in code (not by file names). Paths in `route()` are relative to `app/`.
export default [
  route("healthz", "routes/healthz.ts"),
  // Splat route: `*` matches every path below /api/auth (sign-in, callbacks...), so one
  // file hands all of them to Better Auth's own router.
  route("api/auth/*", "routes/api.auth.$.ts"),
  // Action-only resource routes: forms POST here and get redirected back.
  route("salir", "routes/sign-out.ts"),
  route("preferencias/tema", "routes/theme.ts"),

  // Layout route: no URL segment of its own; it wraps its children with shared UI (an
  // <Outlet />) and a loader that runs for all of them, like a Shopify layout/theme.liquid.
  // Public pages: signed-in visitors are sent home.
  layout("routes/auth-layout.tsx", [
    route("registro", "routes/sign-up.tsx"),
    route("ingresar", "routes/sign-in.tsx"),
    route("verifica-tu-correo", "routes/check-email.tsx"),
    route("olvide-mi-contrasena", "routes/forgot-password.tsx"),
    route("restablecer-contrasena", "routes/reset-password.tsx"),
  ]),

  // Private pages: the layout's loader requires a session for every child.
  layout("routes/app-layout.tsx", [
    index("routes/home.tsx"),
    route("ingresos", "routes/incomes.tsx"),
    route("gastos", "routes/expenses.tsx"),
    route("presupuestos", "routes/budgets.tsx"),
    route("ahorros", "routes/savings.tsx"),
    route("ajustes", "routes/settings.tsx"),
  ]),
] satisfies RouteConfig;
