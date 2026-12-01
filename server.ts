// Production server. It replaces `react-router-serve`, which logs full URLs (query strings
// hold email-verification and password-reset tokens). Run with `node server.ts`: Node 22
// strips the TypeScript types itself, so this file uses relative `.ts` imports, no path
// aliases and no enums, and needs no build step.
import { createRequestHandler } from "@react-router/express";
import express from "express";
import type { ServerBuild } from "react-router";
import { getEnv } from "./src/infra/config/env.ts";
import { requestLogger } from "./src/infra/http/request-logger.ts";
import { createLogger } from "./src/infra/logging/logger.ts";

// react-router-serve used to force this; React and the CSP switch in entry.server.tsx read it.
process.env.NODE_ENV ??= "production";

const logger = createLogger({ level: getEnv().LOG_LEVEL });
const app = express();

app.disable("x-powered-by");
app.use(requestLogger(logger));

// Hashed build files never change under the same name, so browsers may keep them forever.
app.use(
  "/assets",
  express.static("build/client/assets", { immutable: true, maxAge: "1y", index: false }),
);
// Other public files (favicon...) keep their name across deploys: cache only briefly.
app.use(express.static("build/client", { maxAge: "1h", index: false }));

// Everything else goes to React Router. The build output only exists after `pnpm build`, so
// it is imported through a variable (TypeScript cannot resolve it) and typed by hand.
const buildPath = "./build/server/index.js";
app.all("*splat", createRequestHandler({ build: () => import(buildPath) as Promise<ServerBuild> }));

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => logger.info({ port }, "server listening"));
