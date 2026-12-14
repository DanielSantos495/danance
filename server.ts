// Production server. It replaces `react-router-serve`, which logs full URLs (query strings
// hold email-verification and password-reset tokens). Run with `node server.ts`: Node 22
// strips the TypeScript types itself, so this file uses relative `.ts` imports, no path
// aliases and no enums, and needs no build step.
import { createRequestHandler } from "@react-router/express";
import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import type { ServerBuild } from "react-router";
import { applySecurityHeaders } from "./app/lib/security-headers.ts";
import { getEnv } from "./src/infra/config/env.ts";
import { trustPlatformProxy } from "./src/infra/http/proxy-trust.ts";
import { requestLogger } from "./src/infra/http/request-logger.ts";
import { createLogger } from "./src/infra/logging/logger.ts";

// react-router-serve used to force this; React and the CSP switch in entry.server.tsx read it.
process.env.NODE_ENV ??= "production";

const env = getEnv();
const logger = createLogger({ level: env.LOG_LEVEL });
const app = express();

// Security headers for every response that is not a hashed build file. React Router's own
// middleware cannot cover 404s (it runs only when a route matches), so they are set here.
// They are written at the last moment, when Node sends the status line: by then the route
// or express.static has set its own Cache-Control, which applySecurityHeaders keeps.
const securityHeaders: RequestHandler = (_req, res, next) => {
  const writeHead = res.writeHead;
  // Monkey-patching: wrap the original method and call it afterwards (the same trick the
  // `on-headers` package uses). Both explicit and implicit header writes go through it.
  res.writeHead = function (this: typeof res, ...args: Parameters<typeof writeHead>) {
    const headers = new Headers();
    const cacheControl = res.getHeader("cache-control");
    if (cacheControl !== undefined) headers.set("Cache-Control", String(cacheControl));
    applySecurityHeaders(headers, { https: env.BETTER_AUTH_URL.startsWith("https:") });
    // setHeader replaces: the copies React Router's middleware appended are not doubled.
    for (const [name, value] of headers) res.setHeader(name, value);
    return writeHead.apply(this, args);
  } as typeof res.writeHead;
  next();
};

app.disable("x-powered-by");
// Before any handler reads req.protocol: React Router builds request.url from it.
trustPlatformProxy(app);
app.use(requestLogger(logger));

// Hashed build files never change under the same name, so browsers may keep them forever.
app.use(
  "/assets",
  express.static("build/client/assets", { immutable: true, maxAge: "1y", index: false }),
);
// Registered after /assets: a hashed file that exists is served above and keeps "immutable";
// everything else (including a missing asset) passes through here.
app.use(securityHeaders);
// Other public files (favicon...) keep their name across deploys: cache only briefly.
app.use(express.static("build/client", { maxAge: "1h", index: false }));

// Everything else goes to React Router. The build output only exists after `pnpm build`, so
// it is imported through a variable (TypeScript cannot resolve it) and typed by hand.
const buildPath = "./build/server/index.js";
app.all("*splat", createRequestHandler({ build: () => import(buildPath) as Promise<ServerBuild> }));

// Error-handling middleware (four arguments): Express's fallback prints errors with
// console.error, which skips pino's redaction. Log through pino and answer a bare 500.
const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  logger.error({ err, method: req.method, path: req.path }, "unhandled server error");
  if (res.headersSent) res.destroy();
  else res.status(500).end();
};
app.use(errorHandler);

const port = Number(process.env.PORT ?? 3000);
// Express 5 passes listen errors (port in use, no permission) to this callback instead of
// throwing. Without a check the process would log "listening" and serve nothing.
const server = app.listen(port, (error) => {
  if (error) {
    logger.fatal({ err: error, port }, "server failed to start");
    process.exit(1);
  }
  logger.info({ port }, "server listening");
});

// In the container Node runs as PID 1, which gets no default signal handling: without these
// handlers `docker stop` waits 10s and then kills it. Close stops accepting new connections
// and lets in-flight requests finish; the timer is a backstop that exits before the 10s kill.
function shutdown(signal: NodeJS.Signals): void {
  logger.info({ signal }, "shutting down");
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 8_000).unref();
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
