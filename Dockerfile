# syntax=docker/dockerfile:1

# Multi-stage build: heavy stages (dev dependencies, compiler, bundler) are thrown away and
# only the small `runtime` stage is shipped. Think of it like a build step in a Shopify theme
# pipeline: the output is what matters, not the tools used to produce it.
#
# Base image pinned by digest (tag: node:22-bookworm-slim). A tag can be re-pointed to new
# content at any time; a digest cannot, so the build is reproducible and tamper-evident.
# To upgrade: docker pull node:22-bookworm-slim, then copy the new RepoDigest here.
FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS base
# corepack ships with Node and downloads the exact pnpm version pinned in package.json
# ("packageManager"), so local, CI and the image all use the same pnpm.
RUN corepack enable
WORKDIR /app

# Stage 1 - deps: every dependency, including dev ones (the build needs vite, typescript...).
FROM base AS deps
# Layer caching: Docker reuses a layer when its inputs did not change. Copying only the
# manifests first means source edits do not re-run the (slow) install.
# pnpm-workspace.yaml holds the pnpm settings (release-age guard, strictDepBuilds).
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# Stage 2 - build: compile the React Router app into build/client and build/server, and the
# pg-boss worker into build/worker (it ships inside build/, so the runtime stage needs no
# extra COPY; the Railway `worker` service starts it with `node build/worker/worker.js`).
FROM deps AS build
COPY . .
RUN pnpm build

# Stage 3 - prod-deps: only runtime dependencies, so test tools and bundlers stay out.
FROM base AS prod-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile

# Stage 4 - runtime: the image that actually runs on Railway.
FROM base AS runtime
# NODE_ENV=production switches React and Express to their faster production modes.
# (APP_ENV, which selects deployment rules, is set by the platform, not baked in here.)
ENV NODE_ENV=production
ENV PORT=3000

# Copy only what runs. Everything else (tests, docs, dev tooling) is absent from the image,
# so it cannot leak and the image stays small. --chown gives files to the unprivileged user.
COPY --chown=node:node package.json ./
COPY --chown=node:node --from=prod-deps /app/node_modules ./node_modules
COPY --chown=node:node --from=build /app/build ./build
# Node 22 strips TypeScript types at runtime, so these .ts files run as they are: no compile step.
# server.ts is the production server; it and migrate.ts import the few files and folders below.
COPY --chown=node:node server.ts ./
COPY --chown=node:node scripts/migrate.ts ./scripts/migrate.ts
COPY --chown=node:node app/lib/security-headers.ts ./app/lib/security-headers.ts
COPY --chown=node:node src/infra/config ./src/infra/config
COPY --chown=node:node src/infra/http ./src/infra/http
COPY --chown=node:node src/infra/logging ./src/infra/logging
COPY --chown=node:node src/infra/db/migrate.ts ./src/infra/db/migrate.ts
COPY --chown=node:node src/infra/db/migrations ./src/infra/db/migrations

# Non-root user: if the app is ever compromised, the attacker is not root inside the
# container. The `node` user (uid 1000) already exists in the official image.
USER node
EXPOSE 3000
# Default command = the web server (same as `pnpm start`). Railway's pre-deploy step
# overrides it with `node scripts/migrate.ts`, so one image does both jobs.
CMD ["node", "server.ts"]
