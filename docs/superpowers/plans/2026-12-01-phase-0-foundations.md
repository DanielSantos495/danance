# danance Phase 0 — Foundations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A deployed, production-grade skeleton of danance. It covers sign-up and sign-in (email + Google) with verification, password reset and Turnstile; a themed Spanish app shell; a settings page with encrypted write-only secrets; CI; Railway behind Cloudflare; and daily encrypted off-site backups.

**Architecture:** A modular monolith on React Router 8 framework mode, with a pure `src/domain` and use cases in `src/application`. Interfaces live in `src/ports` and adapters in `src/infra`. A single composition root in `src/composition` wires adapters into use cases, and loaders and actions only talk to it. dependency-cruiser enforces the layer rule in CI.

**Tech Stack:**
- **App:** React Router 8 (SSR, Vite) on Node 22, TypeScript strict, pnpm 11, Tailwind v4 + shadcn/ui.
- **Data and auth:** PostgreSQL 17 with Drizzle ORM + drizzle-kit, Better Auth, Zod, decimal.js.
- **Services:** pino for logging, Resend for email.
- **Tests and tooling:** Vitest, Playwright, Biome, dependency-cruiser, Docker, GitHub Actions.
- **Infrastructure:** Railway, Cloudflare (DNS, proxy, Turnstile, Email Routing, R2), plus `age` and `rclone` for backups.

**Spec:** `docs/superpowers/specs/2026-11-29-danance-design.md`. This plan implements the Phase 0 row of §14, drawing on §3, §5.1, §7, §8 (`user_settings`, `user_secret`, auth tables), §10, §11 and §13. Phases 1–6 get their own plans.

## Global Constraints

- **TypeScript:** `strict` plus `noUncheckedIndexedAccess`. Use `const`/`let` only, never `var`; a Biome rule enforces this at error level.
- **Package manager:** pnpm 11 only, with `packageManager` pinned in `package.json` and `engines.node` set to `>=22.13`. Never use npm, npx or yarn; use `pnpm dlx`.
- **pnpm settings** live in `pnpm-workspace.yaml`:
  - `minimumReleaseAge: 1440`
  - `strictDepBuilds: true`
  - `allowBuilds` lists only the packages whose build scripts are proven necessary, each with a comment saying why.
- **Language:** English for code, comments, logs and docs. Spanish for every UI string, all kept in `app/i18n/es.ts`. Tests reference strings through `es`, never as literals. Use `<html lang="es-CO">`.
- **Git** (rules in the repo's `CLAUDE.md`):
  - Work happens on the branch `phase-0-foundations`.
  - Every task ends at a **checkpoint** where the controller commits with `git commit -s` and the suggested Conventional Commit message, with no AI attribution.
  - Stage explicit paths only. Never stage `evals/`.
  - Never force-push.
- **Comments:** new code follows the project skill `learning-comments` (`.claude/skills/learning-comments/SKILL.md`).
- **Money:** `decimal.js` in code and `NUMERIC(20,4)` in Postgres. Never JS `number` for money.
- **IDs:** UUIDv7 generated in the app by `newId()`, including Better Auth's IDs (`advanced.database.generateId`). Better Auth tables keep `text` id columns; danance tables use `uuid`. `user_id` columns are `text` foreign keys to `user.id` with `ON DELETE CASCADE`.
- **User-owned tables:** every one has `user_id NOT NULL` and a primary key or index that starts with `user_id`. Every repository method takes `userId`.
- **Timestamps** are `timestamptz`.
- **Postgres 17** everywhere: Compose, CI, Railway and the backup image.
- **Layers (§7.2):**
  - `app/` imports only `src/application`, `src/domain` and `src/composition`. Never `src/infra`, `drizzle-orm`, `pg` or the Drizzle adapter.
  - `src/composition` is the only place that wires adapters together.
- **Validation and secrets:** Zod parses every loader and action input. Secrets are never logged, never returned to the browser and never placed in URLs.
- **Environments:** `APP_ENV` (`development | test | e2e | production`) selects the deployment rules. `NODE_ENV` only means build mode.

## Review Focus

1. **Pre-hijacking.** Someone registers the owner's email with a password and never verifies it. Later the owner signs in with Google. Expected: the owner gets in, and the attacker's password stops working. Test: `neutralizes an unverified password account when Google links` (Task 6).
2. **Client IP behind Cloudflare.** Requests from different IPs must have independent auth rate limits, so one attacker can't lock everyone out. Test: `rate limits sign-in per cf-connecting-ip` (Task 6).
3. **A saved secret reaching the browser** through HTML or `.data` payloads. Expected: only `last4` ever leaves the server. Test: `never sends a saved secret back to the browser` (Task 10).
4. **A cross-site POST to an app action.** Expected: 403 and no side effect. Test: `rejects cross-origin POST` (Task 9).
5. **Personal pages cached at the edge.** Expected: every document, data and resource response is `private, no-store`, and only `/assets/*` can be cached. Tests: `marks dynamic responses no-store` (Task 9) plus the curl check in Task 14.

## File map (end of Phase 0)

```
app/
  i18n/es.ts                      # every UI string
  lib/                            # health, safe-redirect, theme, session, csp, security, amount-input, forms
  components/                     # ui/ (shadcn), turnstile, theme-switcher
  routes/                         # healthz, api.auth.$, auth pages, app layout, home, settings, sign-out, theme
  root.tsx  routes.ts  entry.server.tsx  app.css
src/
  domain/settings/settings.ts     # settings types, defaults, validateSettings
  domain/secrets/secret-provider.ts
  ports/                          # mailer, secret-vault, repositories/*
  application/settings/           # use cases, aad
  infra/config/env.ts  infra/logging/logger.ts
  infra/db/                       # client, id, migrate, schema/, migrations/, repositories/
  infra/crypto/aes-gcm-vault.ts
  infra/email/                    # outbox/, resend/, templates/
  infra/auth/                     # auth.ts, neutralize-unverified-credentials.ts
  composition/container.ts
scripts/migrate.ts
tests/ architecture/ fakes/ integration/ e2e/
ops/backup/                       # Dockerfile, backup.sh, restore-drill.sh, test-local.sh
docs/ops/runbook.md
Dockerfile .dockerignore docker-compose.yml docker/postgres/init.sql
.github/workflows/ci.yml
biome.json .dependency-cruiser.cjs vitest.config.ts playwright.config.ts drizzle.config.ts
pnpm-workspace.yaml tsconfig.json react-router.config.ts vite.config.ts .env.example .env.e2e
```

`docs/` and `evals/` already exist. `evals/` belongs to the prompt workstream: never edit it, and keep it out of Biome.

---

### Task 1: Scaffold and toolchain

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.json`, `react-router.config.ts`, `vite.config.ts`, `app/root.tsx`, `app/routes.ts`, `app/app.css`, `biome.json`, `vitest.config.ts`, `.gitignore`, `app/lib/health.ts`, `app/routes/healthz.ts`
- Test: `app/lib/health.test.ts`

**Interfaces:**
- Produces:
  - `healthResponse(checks: Record<string, boolean>): Response`
  - package scripts `dev`, `build`, `start`, `typecheck`, `lint` (`biome check .`), `lint:ci` (`biome ci .`), `test`, `test:unit`
  - path aliases `~/*` → `app/*` and `@/*` → `src/*`

- [x] **Step 1: initialize the repository.** Done: `git init -b main`, plus a first commit with the docs and the project skills.
- [ ] **Step 2: Scaffold into a scratch folder,** because the repo root is not empty. Run `pnpm create react-router@latest .tmp/scaffold --no-install --no-git-init`. If a flag is rejected, check `--help` and use the equivalent.
  - Copy everything except `.git`, `Dockerfile`, `README.md` and any lockfile into the repo root, keeping `docs/` and `evals/` untouched.
  - Delete `.tmp/scaffold`.
  - Confirm that `react-router` in `package.json` is `8.x`.
- [ ] **Step 3: Configure pnpm.**
  - In `package.json`, set `"name": "danance"`, `"private": true`, `"type": "module"`, `"packageManager": "pnpm@11.<latest 11.x>"` and `"engines": { "node": ">=22.13" }`.
  - Create `pnpm-workspace.yaml` with the settings listed in Global Constraints.
  - Run `pnpm install`. On `ERR_PNPM_IGNORED_BUILDS`, approve only the packages that need their scripts (`pnpm approve-builds <pkg>`) and comment each one in `allowBuilds`.
- [ ] **Step 4: Configure TypeScript.** Use `strict` and `noUncheckedIndexedAccess`, and add `"@/*": ["./src/*"]` next to the template's `~/*`. Make Vite resolve `@/` too, through the template's tsconfig-paths mechanism or `resolve.alias`.
- [ ] **Step 5: Set up Biome.**
  - Run `pnpm add -D @biomejs/biome` and create `biome.json`: 2-space indent, line width 100, recommended rules, and the no-`var` rule at error level.
  - Ignore `build/`, `.react-router/`, `evals/`, `src/infra/db/migrations/`, `test-results/` and `playwright-report/`.
  - Remove any ESLint or Prettier config the template brought.
- [ ] **Step 6: Set up Vitest.** Run `pnpm add -D vitest`. In `vitest.config.ts`, define the project `unit`, which includes `app/**/*.test.{ts,tsx}`, `src/**/*.test.ts` and `tests/architecture/**/*.test.ts`, and excludes `**/*.int.test.ts`. Add `test:unit` and `test` scripts.
- [ ] **Step 7: Update `.gitignore`.** Add `node_modules`, `build`, `.react-router`, `.tmp`, `.env`, `.env.*`, `!.env.example`, `!.env.e2e`, `test-results`, `playwright-report` and `coverage`.
- [ ] **Step 8: Write the failing test** `app/lib/health.test.ts`.

```ts
import { describe, expect, it } from "vitest";
import { healthResponse } from "./health";

describe("healthResponse", () => {
  it("returns 200 when every check passes", async () => {
    const res = healthResponse({ database: true });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", checks: { database: true } });
  });
  it("returns 503 when a check fails", async () => {
    const res = healthResponse({ database: false });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "degraded", checks: { database: false } });
  });
});
```

- [ ] **Step 9: Confirm the test fails.** Run `pnpm test:unit`. Expected: FAIL, because `./health` cannot be resolved.
- [ ] **Step 10: Implement `healthResponse`** in `app/lib/health.ts`.
  - Add the resource route `app/routes/healthz.ts`, whose loader returns `healthResponse({})`, and register it with `route("healthz", "routes/healthz.ts")`.
  - Replace the template's home page with an empty placeholder.
- [ ] **Step 11: Verify.**
  - `pnpm test:unit` passes.
  - `pnpm typecheck` and `pnpm lint` are clean.
  - With `pnpm dev` running, `curl -s localhost:5173/healthz` prints `{"status":"ok","checks":{}}`.
- [ ] **Step 12: Checkpoint.** Suggested commit: `chore: scaffold React Router 8 app with pnpm, Biome and Vitest`.

---

### Task 2: Enforce the layer rule

**Files:**
- Create: `.dependency-cruiser.cjs`, `tests/architecture/dependency-rules.test.ts`
- Create fixtures:
  - `tests/architecture/fixture/src/domain/reads-files.ts`, which imports `node:fs`
  - `tests/architecture/fixture/src/domain/imports-infra.ts`, which imports `../infra/db.ts`
  - `tests/architecture/fixture/src/application/imports-infra.ts`
  - `tests/architecture/fixture/src/ports/imports-application.ts`
  - `tests/architecture/fixture/app/routes/imports-infra.ts`
  - `tests/architecture/fixture/src/infra/db.ts`
  - `tests/architecture/fixture/src/application/use-case.ts`

**Interfaces:**
- Produces:
  - rule names `domain-is-pure`, `application-depends-inward`, `ports-depend-on-domain-only`, `app-uses-composition-not-infra` and `no-circular`
  - script `deps:check` (`depcruise app src --config .dependency-cruiser.cjs`)

Rules (paths relative to the cruise `baseDir`):

| Rule | From | Forbidden targets |
|---|---|---|
| `domain-is-pure` | `^src/domain/` | Anything outside `^src/domain/`, except the npm package `decimal.js`. Node core modules count as forbidden. |
| `application-depends-inward` | `^src/application/` | `^src/(infra\|composition)/`, `^app/` |
| `ports-depend-on-domain-only` | `^src/ports/` | `^src/(application\|infra\|composition)/`, `^app/` |
| `app-uses-composition-not-infra` | `^app/` | `^src/infra/` and the npm packages `drizzle-orm`, `pg`, `@better-auth/drizzle-adapter` |
| `no-circular` | any | circular dependencies |

- [ ] **Step 1: Write the failing test.** Its local helper `violatedRules(baseDir: string): Promise<string[]>` calls `cruise(["src", "app"], { baseDir, ruleSet, tsConfig: { fileName: "tsconfig.json" } })` from `dependency-cruiser` and returns the sorted, unique `rule.name` of every violation.

```ts
it("reports every layer violation in the fixture", async () => {
  expect(await violatedRules("tests/architecture/fixture")).toEqual(
    expect.arrayContaining([
      "app-uses-composition-not-infra",
      "application-depends-inward",
      "domain-is-pure",
      "ports-depend-on-domain-only",
    ]),
  );
});
it("finds no violations in the real codebase", async () => {
  expect(await violatedRules(".")).toEqual([]);
});
```

- [ ] **Step 2: Confirm it fails.** `pnpm add -D dependency-cruiser`, then `pnpm test:unit tests/architecture`. Expected: FAIL, because there is no rule set yet.
- [ ] **Step 3: Write the rules** in `.dependency-cruiser.cjs` and export the rule set so the test can import it. Add the `deps:check` script.
- [ ] **Step 4: Verify.** `pnpm test:unit tests/architecture` and `pnpm deps:check` both pass.
- [ ] **Step 5: Checkpoint.** Suggested commit: `chore: enforce layer dependencies with dependency-cruiser`.

---

### Task 3: Environment, logging, Postgres and the test harness

**Files:**
- Create:
  - local infrastructure: `docker-compose.yml`, `docker/postgres/init.sql`, `.env.example`, `drizzle.config.ts`
  - source: `src/infra/config/env.ts`, `src/infra/logging/logger.ts`, `src/infra/db/client.ts`, `src/infra/db/id.ts`, `src/infra/db/migrate.ts`, `src/infra/db/schema/index.ts`, `src/composition/container.ts`, `scripts/migrate.ts`
  - integration helpers: `tests/integration/global-setup.ts`, `tests/integration/db.ts`, `tests/integration/env.ts`
- Modify: `vitest.config.ts` (add the `integration` project), `app/routes/healthz.ts`
- Test: `src/infra/config/env.test.ts`, `src/infra/logging/logger.test.ts`, `src/infra/db/id.test.ts`, `src/infra/db/client.int.test.ts`

**Interfaces:**
- Consumes: `healthResponse` (Task 1).
- Produces:
  - **Env:**
    - `type AppEnv = "development" | "test" | "e2e" | "production"`
    - `type Env` with the keys `APP_ENV`, `DATABASE_URL`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, `DATA_ENCRYPTION_KEY: Uint8Array` (decoded), `GOOGLE_CLIENT_ID?`, `GOOGLE_CLIENT_SECRET?`, `MAIL_TRANSPORT: "resend" | "outbox"`, `MAIL_FROM`, `RESEND_API_KEY?`, `OUTBOX_DIR` (default `.tmp/outbox`), `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` and `LOG_LEVEL` (`debug|info|warn|error`, default `info`)
    - `parseEnv(source: Record<string, string | undefined>): Env`, which throws `EnvError`. Its message names the bad keys and never echoes their values.
    - `getEnv(): Env`, memoized over `process.env`
  - **Logging:** `createLogger(options: { level: Env["LOG_LEVEL"]; destination?: { write(line: string): void } }): Logger` (pino), plus the exported `REDACT_PATHS`.
  - **Database:**
    - `type Db` (Drizzle `node-postgres` database, `casing: "snake_case"`)
    - `createDb(url: string): { db: Db; pool: Pool }`
    - `pingDatabase(pool: Pool, timeoutMs?: number): Promise<boolean>`
    - `newId(): string` (UUIDv7)
    - `runMigrations(databaseUrl: string, migrationsFolder?: string): Promise<"applied" | "none">`. The default folder is `src/infra/db/migrations`. It returns `"none"` when `meta/_journal.json` doesn't exist yet. This file uses only relative `.ts` imports and `import type`, so Node can run it with type stripping.
  - **Composition:** `getContainer(): Container` (memoized) with `{ env, logger, db, pingDatabase(): Promise<boolean> }`. Later tasks add `mailer`, `auth` and `settings`.
  - **Test helpers:**
    - `testEnv(overrides?: Record<string, string>): Env`
    - `testDb(): Db`
    - `resetDb(): Promise<void>`: truncates every `public` table with `RESTART IDENTITY CASCADE`
    - integration database URL `TEST_DATABASE_URL`, default `postgres://danance:danance@localhost:5432/danance_test`

**Pinned values:**
- Compose service `postgres` with image `postgres:17`, user, password and database all `danance`, ports `${POSTGRES_PORT:-5432}:5432`, a `pg_isready` healthcheck and a named volume.
- `init.sql` creates the databases `danance_test`, `danance_e2e` and `danance_restore`.
- In `APP_ENV=production`, `parseEnv` also requires:
  - `MAIL_TRANSPORT=resend` and `RESEND_API_KEY`
  - an `https:` `BETTER_AUTH_URL`
  - a `TURNSTILE_SECRET_KEY` that is not one of Cloudflare's test secrets (prefixes `1x`, `2x`, `3x`)
- `BETTER_AUTH_SECRET` must be at least 32 characters, and `DATA_ENCRYPTION_KEY` must base64-decode to exactly 32 bytes.

- [ ] **Step 1: Write the failing unit tests.**

```ts
// src/infra/config/env.test.ts
const valid = {
  APP_ENV: "development",
  DATABASE_URL: "postgres://danance:danance@localhost:5432/danance",
  BETTER_AUTH_URL: "http://localhost:5173",
  BETTER_AUTH_SECRET: "x".repeat(32),
  DATA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
  MAIL_TRANSPORT: "outbox",
  MAIL_FROM: "danance <no-reply@example.com>",
  TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
  TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
};
it("decodes the encryption key and applies defaults", () => {
  const env = parseEnv(valid);
  expect(env.DATA_ENCRYPTION_KEY).toHaveLength(32);
  expect(env.OUTBOX_DIR).toBe(".tmp/outbox");
  expect(env.LOG_LEVEL).toBe("info");
});
it("rejects a 31-byte key without echoing it", () => {
  const key = Buffer.alloc(31, 1).toString("base64");
  const error = captureError(() => parseEnv({ ...valid, DATA_ENCRYPTION_KEY: key }));
  expect(error.message).toContain("DATA_ENCRYPTION_KEY");
  expect(error.message).not.toContain(key);
});
it("requires resend, https and real Turnstile keys in production", () => {
  const error = captureError(() => parseEnv({ ...valid, APP_ENV: "production" }));
  for (const key of ["MAIL_TRANSPORT", "BETTER_AUTH_URL", "TURNSTILE_SECRET_KEY"]) {
    expect(error.message).toContain(key);
  }
});
it("requires RESEND_API_KEY when mail goes through Resend", () => {
  expect(() => parseEnv({ ...valid, MAIL_TRANSPORT: "resend" })).toThrow(/RESEND_API_KEY/);
});

// src/infra/logging/logger.test.ts
it("redacts secrets, cookies and authorization headers", () => {
  const lines: string[] = [];
  const logger = createLogger({ level: "info", destination: { write: (l) => lines.push(l) } });
  logger.info({
    apiKey: "sk-ant-123", token: "pk_abc", password: "hunter2hunter2",
    nested: { secret: "s3cr3t" },
    headers: { cookie: "session=1", authorization: "Bearer x" },
  }, "hello");
  const out = lines.join("");
  for (const value of ["sk-ant-123", "pk_abc", "hunter2hunter2", "s3cr3t", "session=1", "Bearer x"]) {
    expect(out).not.toContain(value);
  }
});

// src/infra/db/id.test.ts
it("generates time-ordered UUIDv7", () => {
  const a = newId();
  const b = newId();
  expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(a < b).toBe(true);
});
```

`captureError(fn): Error` is a three-line local helper in the test file.

- [ ] **Step 2: Confirm they fail.** Run `pnpm test:unit src/infra`. Expected: FAIL, because the modules don't exist.
- [ ] **Step 3: Implement the code under test.**
  - Add the dependencies: `pnpm add zod pino drizzle-orm pg uuidv7` and `pnpm add -D drizzle-kit @types/pg`.
  - Implement `env.ts`, `logger.ts` and `id.ts`.
  - For `REDACT_PATHS`, cover top-level and one-level-nested `apiKey`, `token`, `password`, `secret`, `plaintext` and `ciphertext`, plus `headers.cookie`, `headers.authorization` and their `*.headers.*` forms.
- [ ] **Step 4: Run the unit tests.** Run `pnpm test:unit src/infra`. Expected: PASS.
- [ ] **Step 5: Add the integration test** `src/infra/db/client.int.test.ts`.

```ts
it("pings a live database", async () => {
  const { pool } = createDb(process.env.TEST_DATABASE_URL!);
  expect(await pingDatabase(pool)).toBe(true);
  await pool.end();
});
it("reports an unreachable database as down within the timeout", async () => {
  const { pool } = createDb("postgres://danance:danance@127.0.0.1:1/none");
  const started = Date.now();
  expect(await pingDatabase(pool, 1000)).toBe(false);
  expect(Date.now() - started).toBeLessThan(3000);
  await pool.end();
});
```

- [ ] **Step 6: Build the integration harness.**
  - Create `docker-compose.yml` and `init.sql`, then run `docker compose up -d postgres`.
  - Create `drizzle.config.ts`: schema `./src/infra/db/schema/index.ts`, out `./src/infra/db/migrations`, dialect `postgresql`, `casing: "snake_case"`.
  - Implement `client.ts` and `migrate.ts`.
  - Create `scripts/migrate.ts`. It reads `DATABASE_URL`, calls `runMigrations`, prints `migrations: applied` or `migrations: none`, and exits with code 1 on error without printing the URL.
  - Add the `integration` Vitest project: include `**/*.int.test.ts`, globalSetup `tests/integration/global-setup.ts` (which runs `runMigrations(TEST_DATABASE_URL)`), and `fileParallelism: false`.
  - Add the scripts `test:integration`, `db:generate` (`drizzle-kit generate`) and `db:migrate` (`node --env-file-if-exists=.env scripts/migrate.ts`). Update `test` to run both projects.
  - **Loading `.env` in development:** Vite doesn't put `.env` into `process.env` for server code, so `vite.config.ts` merges `loadEnv(mode, process.cwd(), "")` into `process.env`. Production gets real environment variables from Railway.
- [ ] **Step 7: Wire the container and health route.**
  - Implement `src/composition/container.ts`.
  - The `healthz` loader becomes `healthResponse({ database: await getContainer().pingDatabase() })`.
  - Write `.env.example` with every `Env` key, placeholder values and a one-line comment each.
  - Copy it to `.env` with working local values. Generate `BETTER_AUTH_SECRET` and `DATA_ENCRYPTION_KEY` with `openssl rand -base64 32`, and use the Turnstile test keys.
- [ ] **Step 8: Verify.**
  - `pnpm test` passes.
  - `pnpm db:migrate` prints `migrations: none`.
  - With `pnpm dev` running, `curl -s localhost:5173/healthz` prints `{"status":"ok","checks":{"database":true}}`.
  - After `docker compose stop postgres`, the same curl returns 503 with `"database":false`. Restart Postgres afterwards.
- [ ] **Step 9: Checkpoint.** Suggested commit: `feat: add env validation, logging, Postgres and test harness`.

---

### Task 4: Secret vault (AES-256-GCM with AAD)

**Files:**
- Create: `src/domain/secrets/secret-provider.ts`, `src/ports/secret-vault.ts`, `src/infra/crypto/aes-gcm-vault.ts`, `src/application/settings/aad.ts`
- Test: `src/infra/crypto/aes-gcm-vault.test.ts`, `src/application/settings/aad.test.ts`

**Interfaces:**
- Produces:
  - `SECRET_PROVIDERS = ["profit", "anthropic"] as const` and `type SecretProvider`
  - `type EncryptedSecret = { ciphertext: Uint8Array; iv: Uint8Array; authTag: Uint8Array; keyVersion: number }`
  - `interface SecretVault { encrypt(plaintext: string, aad: string): EncryptedSecret; decrypt(secret: EncryptedSecret, aad: string): string }`
  - `class SecretDecryptionError extends Error`: its message never contains the plaintext, the AAD or key material
  - `createAesGcmVault(config: { keys: ReadonlyMap<number, Uint8Array>; currentVersion: number }): SecretVault`
  - `secretAad(userId: string, provider: SecretProvider): string`, which returns `` `${userId}:${provider}` `` (§10)

- [ ] **Step 1: Write the failing tests.**

```ts
const k1 = new Uint8Array(32).fill(1);
const k2 = new Uint8Array(32).fill(2);
const vault = createAesGcmVault({ keys: new Map([[1, k1]]), currentVersion: 1 });

it("round-trips with the same AAD", () => {
  const s = vault.encrypt("pk_live_123456", "u1:profit");
  expect(vault.decrypt(s, "u1:profit")).toBe("pk_live_123456");
  expect(s.keyVersion).toBe(1);
  expect(s.iv).toHaveLength(12);
  expect(s.authTag).toHaveLength(16);
});
it("uses a fresh IV for every encryption", () => {
  const a = vault.encrypt("same", "u1:profit");
  const b = vault.encrypt("same", "u1:profit");
  expect(Buffer.from(a.iv).equals(Buffer.from(b.iv))).toBe(false);
});
it("refuses another user's or another provider's AAD", () => {
  const s = vault.encrypt("pk_live_123456", "u1:profit");
  expect(() => vault.decrypt(s, "u2:profit")).toThrow(SecretDecryptionError);
  expect(() => vault.decrypt(s, "u1:anthropic")).toThrow(SecretDecryptionError);
});
it("refuses a tampered ciphertext", () => {
  const s = vault.encrypt("pk_live_123456", "u1:profit");
  const tampered = { ...s, ciphertext: s.ciphertext.map((b, i) => (i === 0 ? b ^ 1 : b)) };
  expect(() => vault.decrypt(tampered, "u1:profit")).toThrow(SecretDecryptionError);
});
it("refuses an unknown key version", () => {
  const s = vault.encrypt("x".repeat(10), "a");
  expect(() => vault.decrypt({ ...s, keyVersion: 9 }, "a")).toThrow(SecretDecryptionError);
});
it("rejects keys that are not 32 bytes", () => {
  expect(() => createAesGcmVault({ keys: new Map([[1, new Uint8Array(16)]]), currentVersion: 1 })).toThrow();
});
it("decrypts old versions after a rotation and encrypts with the new one", () => {
  const old = createAesGcmVault({ keys: new Map([[1, k1]]), currentVersion: 1 }).encrypt("token-1234", "a");
  const rotated = createAesGcmVault({ keys: new Map([[1, k1], [2, k2]]), currentVersion: 2 });
  expect(rotated.decrypt(old, "a")).toBe("token-1234");
  expect(rotated.encrypt("token-1234", "a").keyVersion).toBe(2);
});
// aad.test.ts
it("binds a secret to its user and provider", () => {
  expect(secretAad("u1", "profit")).toBe("u1:profit");
});
```

- [ ] **Step 2: Confirm they fail.** Run `pnpm test:unit src/infra/crypto src/application`. Expected: FAIL.
- [ ] **Step 3: Implement the vault** with `node:crypto` `createCipheriv("aes-256-gcm")`, a 12-byte random IV and `setAAD(Buffer.from(aad, "utf8"))`. Map every failure to `SecretDecryptionError`.
- [ ] **Step 4: Verify.** The tests pass and `pnpm deps:check` is clean.
- [ ] **Step 5: Checkpoint.** Suggested commit: `feat: add AES-256-GCM secret vault bound to user and provider`.

---

### Task 5: Mailer port and Spanish auth emails

**Files:**
- Create: `src/ports/mailer.ts`, `src/infra/email/outbox/outbox-mailer.ts`, `src/infra/email/resend/resend-mailer.ts`, `src/infra/email/templates/auth-emails.ts`, `tests/fakes/memory-mailer.ts`
- Modify: `src/composition/container.ts` (add `mailer`)
- Test: `src/infra/email/outbox/outbox-mailer.int.test.ts`, `src/infra/email/resend/resend-mailer.test.ts`, `src/infra/email/templates/auth-emails.test.ts`

**Interfaces:**
- Consumes: `newId()` and `Env` (Task 3).
- Produces:
  - `type MailMessage = { to: string; subject: string; html: string; text: string }`
  - `interface Mailer { send(message: MailMessage): Promise<void> }` and `class MailDeliveryError extends Error`
  - `createOutboxMailer(options: { dir: string }): Mailer`. It writes `<dir>/<epochMs>-<newId()>.json` containing `MailMessage & { sentAt: string }`.
  - `type ResendClient = { emails: { send(p: { from: string; to: string; subject: string; html: string; text: string }): Promise<{ data: unknown; error: { message: string } | null }> } }`
  - `createResendMailer(options: { client: ResendClient; from: string }): Mailer`
  - `verificationEmail(input: { name: string; url: string }): Omit<MailMessage, "to">` with subject **"Confirma tu correo en danance"**
  - `passwordResetEmail(input: { name: string; url: string }): Omit<MailMessage, "to">` with subject **"Restablece tu contraseña de danance"**
  - `createMemoryMailer(): Mailer & { sent: MailMessage[] }`
  - Container `mailer`: the outbox mailer when `MAIL_TRANSPORT=outbox`; otherwise the Resend mailer with `new Resend(env.RESEND_API_KEY)` and `env.MAIL_FROM`.

- [ ] **Step 1: Write the failing tests.**

```ts
it("writes each message as a JSON file in the outbox", async () => {
  const dir = await mkdtemp(join(tmpdir(), "outbox-"));
  await createOutboxMailer({ dir }).send({ to: "a@example.com", subject: "s", html: "<p>h</p>", text: "h" });
  const [file] = await readdir(dir);
  expect(JSON.parse(await readFile(join(dir, file!), "utf8"))).toMatchObject({ to: "a@example.com", subject: "s" });
});
it("sends through Resend with the configured sender", async () => {
  const send = vi.fn().mockResolvedValue({ data: { id: "1" }, error: null });
  await createResendMailer({ client: { emails: { send } }, from: "danance <no-reply@example.com>" })
    .send({ to: "a@example.com", subject: "s", html: "h", text: "t" });
  expect(send).toHaveBeenCalledWith({ from: "danance <no-reply@example.com>", to: "a@example.com", subject: "s", html: "h", text: "t" });
});
it("raises MailDeliveryError when Resend reports an error", async () => {
  const send = vi.fn().mockResolvedValue({ data: null, error: { message: "domain not verified" } });
  await expect(createResendMailer({ client: { emails: { send } }, from: "x" }).send(msg))
    .rejects.toThrow(MailDeliveryError);
});
it("builds the verification email with the link and an escaped name", () => {
  const mail = verificationEmail({ name: "<b>Ana</b>", url: "https://app.example.com/api/auth/verify-email?token=t" });
  expect(mail.subject).toBe("Confirma tu correo en danance");
  expect(mail.html).toContain("&lt;b&gt;Ana&lt;/b&gt;");
  expect(mail.html).toContain("https://app.example.com/api/auth/verify-email?token=t");
  expect(mail.text).toContain("https://app.example.com/api/auth/verify-email?token=t");
  expect(mail.text).not.toMatch(/<[a-z]/i);
});
// same three assertions for passwordResetEmail with its own subject
```

- [ ] **Step 2: Confirm they fail.** Expected: FAIL.
- [ ] **Step 3: Implement the mailers.** Run `pnpm add resend`, then implement the port, both adapters, the templates (inline-styled HTML plus a plain-text version) and the memory fake. Wire `mailer` into the container.
- [ ] **Step 4: Verify.** `pnpm test` and `pnpm deps:check` pass.
- [ ] **Step 5: Checkpoint.** Suggested commit: `feat: add mailer port with outbox and Resend adapters`.

---

### Task 6: Better Auth server

**Files:**
- Create: `src/infra/auth/auth.ts`, `src/infra/auth/neutralize-unverified-credentials.ts`, `src/infra/db/schema/auth.ts`, the first migration in `src/infra/db/migrations/`, `app/routes/api.auth.$.ts`, `app/lib/session.server.ts`
- Create test helpers:
  - `tests/integration/turnstile-stub.ts`
  - `tests/integration/auth-requests.ts`
  - `tests/integration/users.ts`, with `createTestUser(options?: { emailVerified?: boolean; withPassword?: boolean; withSession?: boolean }): Promise<{ id: string; email: string }>`
- Modify: `src/infra/db/schema/index.ts`, `src/composition/container.ts` (add `auth`), `app/routes.ts`
- Test: `src/infra/auth/auth.int.test.ts`, `src/infra/auth/neutralize-unverified-credentials.int.test.ts`

**Interfaces:**
- Consumes: `Db`, `Env`, `Logger`, `newId` (Task 3); `Mailer`, `verificationEmail`, `passwordResetEmail` and `createMemoryMailer` (Task 5).
- Produces:
  - `createAuth(deps: { db: Db; env: Env; mailer: Mailer; logger: Logger }): Auth`, with `type Auth = ReturnType<typeof createAuth>`
  - `AUTH_RATE_LIMITS = { signIn: { window: 60, max: 5 }, signUp: { window: 60, max: 3 }, passwordReset: { window: 300, max: 3 } } as const`
  - `neutralizeUnverifiedCredentials(db: Db, account: { userId: string; providerId: string }): Promise<"noop" | "neutralized">`
  - `type SessionUser = { id: string; name: string; email: string }`
  - `getSessionUser(request: Request): Promise<SessionUser | null>`
  - `requireUser(request: Request): Promise<SessionUser>`, which throws `redirect("/ingresar?next=<encoded path+search>")`
  - The route `/api/auth/*` → `app/routes/api.auth.$.ts`. Its loader and action return `getContainer().auth.handler(request)`.

**Pinned configuration** (`betterAuth({...})`):

| Option | Value |
|---|---|
| `database` | `drizzleAdapter(db, { provider: "pg", schema })` from `@better-auth/drizzle-adapter` |
| `baseURL` / `secret` | `env.BETTER_AUTH_URL` / `env.BETTER_AUTH_SECRET`; `trustedOrigins: [env.BETTER_AUTH_URL]` |
| `emailAndPassword` | `enabled: true`, `requireEmailVerification: true`, `minPasswordLength: 12` (OWASP ASVS), `maxPasswordLength: 128`, `revokeSessionsOnPasswordReset: true`, `resetPasswordTokenExpiresIn: 3600`, `sendResetPassword` → `mailer.send(passwordResetEmail(...))` **not awaited** (errors are logged) |
| `emailVerification` | `sendOnSignUp: true`, `sendOnSignIn: true`, `autoSignInAfterVerification: true`, `expiresIn: 3600`, `sendVerificationEmail` → `mailer.send(verificationEmail(...))` **not awaited** |
| `socialProviders.google` | Only when both Google env vars are set: `{ clientId, clientSecret, prompt: "select_account" }` |
| `account.accountLinking` | `enabled: true`, `trustedProviders: []` (links rely on Google's own email verification), `allowDifferentEmails: false` |
| `databaseHooks.account.create.after` | `(account) => neutralizeUnverifiedCredentials(db, account)` |
| `rateLimit` | `enabled: true` in every environment, `storage: "memory"` (one instance; revisit before adding replicas), `customRules` from `AUTH_RATE_LIMITS` for `/sign-in/email`, `/sign-up/email` and `/request-password-reset` |
| `advanced` | `ipAddress.ipAddressHeaders: ["cf-connecting-ip"]`; `database.generateId: () => newId()` |
| `plugins` | `captcha({ provider: "cloudflare-turnstile", secretKey: env.TURNSTILE_SECRET_KEY })`, which protects `/sign-up/email`, `/sign-in/email` and `/request-password-reset` by default |

`neutralizeUnverifiedCredentials` is the pre-hijacking defense (§5.1). In one transaction, when `providerId !== "credential"` and the user's `emailVerified` is false, it:
1. deletes that user's `credential` accounts;
2. deletes all of the user's sessions;
3. sets `emailVerified` to true, because Google verified the email.

Otherwise it returns `"noop"`.

- [ ] **Step 1: Generate the auth schema.**
  - Run `pnpm add better-auth @better-auth/drizzle-adapter`.
  - Write `createAuth` with the configuration above, keeping the hook body as a `"noop"` stub for now.
  - Generate the schema with `pnpm dlx auth@latest generate`, writing to `src/infra/db/schema/auth.ts`. If the CLI can't load the config (path aliases or env), write the four core tables (`user`, `session`, `account`, `verification`) by hand from Better Auth's database docs.
  - Columns must be snake_case. Keep the property names and change only the column strings if the generator emits camelCase.
  - Add indexes on `session.user_id` and `account.user_id`.
  - Export the tables from `schema/index.ts` and run `pnpm db:generate`.
- [ ] **Step 2: Write the failing tests.**
  - `turnstile-stub.ts` replaces `fetch` only for `https://challenges.cloudflare.com/turnstile/v0/siteverify` and returns `{ success: true }`; everything else goes through.
  - `auth-requests.ts` builds `Request`s against `auth.handler` with the helpers `signUp`, `signIn`, `requestReset`, `resetPassword` and `get`. Each takes an options object `{ ip?: string; captcha?: string | null; cookie?: string }`. The default IP is unique per call, the default captcha is `"XXXX.DUMMY.TOKEN.XXXX"`, and every request sends `Origin: env.BETTER_AUTH_URL`.

```ts
it("rejects sign-up without a captcha token", async () => {
  const res = await signUp({ captcha: null });
  expect(res.status).toBe(400);
  expect(await countUsers()).toBe(0);
});
it("signs up unverified with a UUIDv7 id and emails a verification link", async () => {
  expect((await signUp()).ok).toBe(true);
  const user = await findUserByEmail("ana@example.com");
  expect(user?.emailVerified).toBe(false);
  expect(user?.id).toMatch(UUID_V7);
  await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
  expect(mailer.sent[0]).toMatchObject({ to: "ana@example.com", subject: "Confirma tu correo en danance" });
  expect(mailer.sent[0]!.text).toContain("/api/auth/verify-email?token=");
});
it("refuses to sign in before verification and sends a fresh link", async () => {
  await signUp();
  const res = await signIn();
  expect(res.status).toBe(403);
  expect(res.headers.get("set-cookie")).toBeNull();
  await vi.waitFor(() => expect(mailer.sent).toHaveLength(2));
});
it("verifies, then signs in with an httpOnly SameSite=Lax session cookie", async () => {
  await signUp();
  await get(linkFrom(mailer.sent[0]!));
  const res = await signIn();
  expect(res.ok).toBe(true);
  expect(res.headers.get("set-cookie")).toMatch(/HttpOnly/i);
  expect(res.headers.get("set-cookie")).toMatch(/SameSite=Lax/i);
});
it("resets the password and revokes existing sessions", async () => {
  const { userId } = await signUpVerifyAndSignIn();
  await requestReset();
  await vi.waitFor(() => expect(lastMailTo("ana@example.com").subject).toBe("Restablece tu contraseña de danance"));
  expect((await resetPassword(tokenFrom(lastMailTo("ana@example.com")), "otra-clave-muy-larga")).ok).toBe(true);
  expect(await countSessions(userId)).toBe(0);
  expect((await signIn({ password: "otra-clave-muy-larga" })).ok).toBe(true);
});
it("rate limits sign-in per cf-connecting-ip", async () => {
  for (let i = 0; i < AUTH_RATE_LIMITS.signIn.max; i++) {
    expect((await signIn({ ip: "203.0.113.7", password: "wrong-password-123" })).status).not.toBe(429);
  }
  expect((await signIn({ ip: "203.0.113.7" })).status).toBe(429);
  expect((await signIn({ ip: "203.0.113.8" })).status).not.toBe(429);
});
it("wires the pre-hijacking hook", () => {
  expect(auth.options.databaseHooks?.account?.create?.after).toBeTypeOf("function");
});

// neutralize-unverified-credentials.int.test.ts
it("neutralizes an unverified password account when Google links", async () => {
  const user = await createTestUser({ emailVerified: false, withPassword: true, withSession: true });
  await insertAccount({ userId: user.id, providerId: "google" });
  expect(await neutralizeUnverifiedCredentials(db, { userId: user.id, providerId: "google" })).toBe("neutralized");
  expect(await providerIdsOf(user.id)).toEqual(["google"]);
  expect(await countSessions(user.id)).toBe(0);
  expect((await findUser(user.id))?.emailVerified).toBe(true);
});
it("leaves verified users untouched", async () => {
  const user = await createTestUser({ emailVerified: true, withPassword: true });
  expect(await neutralizeUnverifiedCredentials(db, { userId: user.id, providerId: "google" })).toBe("noop");
  expect(await providerIdsOf(user.id)).toContain("credential");
});
it("ignores credential accounts", async () => {
  const user = await createTestUser({ emailVerified: false, withPassword: true });
  expect(await neutralizeUnverifiedCredentials(db, { userId: user.id, providerId: "credential" })).toBe("noop");
});
```

Each test calls `resetDb()` first and builds `auth` with `createAuth({ db: testDb(), env: testEnv(), mailer, logger })`.

- [ ] **Step 3: Confirm they fail.** Run `pnpm test:integration src/infra/auth`. Expected: the captcha, verification and rate-limit tests may already pass from configuration alone; the neutralize tests must FAIL against the stub.
- [ ] **Step 4: Finish the code.**
  - Implement `neutralizeUnverifiedCredentials`.
  - Wire `auth` into the container.
  - Add the `api/auth/*` route.
  - Implement `session.server.ts` with `auth.api.getSession({ headers: request.headers })`.
- [ ] **Step 5: Verify.** `pnpm test`, `pnpm typecheck` and `pnpm deps:check` all pass.
- [ ] **Step 6: Checkpoint.** Suggested commit: `feat: add Better Auth with verification, reset, Google, Turnstile and rate limits`.

---

### Task 7: Settings and secrets backend

**Files:**
- Create:
  - domain: `src/domain/settings/settings.ts`
  - ports: `src/ports/repositories/user-settings-repository.ts`, `src/ports/repositories/user-secret-repository.ts`
  - infra: `src/infra/db/schema/settings.ts`, a migration, `src/infra/db/repositories/drizzle-user-settings-repository.ts`, `src/infra/db/repositories/drizzle-user-secret-repository.ts`
  - application: `src/application/settings/settings-use-cases.ts`
  - fakes: `tests/fakes/in-memory-user-settings-repository.ts`, `tests/fakes/in-memory-user-secret-repository.ts`
- Modify: `src/infra/db/schema/index.ts`, `src/composition/container.ts` (add `settings`)
- Test: `src/domain/settings/settings.test.ts`, `src/application/settings/settings-use-cases.test.ts`, `src/infra/db/repositories/settings-repositories.int.test.ts`

**Interfaces:**
- Consumes: `SecretVault`, `secretAad`, `SecretProvider` (Task 4); `Db`, `createTestUser` (Tasks 3 and 6).
- Produces:
  - **Domain:**
    - `BASE_CURRENCIES = ["COP", "USD"] as const`
    - `THEMES = ["light", "dark", "system"] as const`
    - `AI_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] as const`
    - `type UserSettings = { baseCurrency: BaseCurrency; timezone: string; fixedIncomeAmount: Decimal | null; fixedIncomeDay: number | null; fixedIncomeAuto: boolean; reviewEveryDays: number; theme: Theme; aiModel: AiModel }`
    - `DEFAULT_SETTINGS`: `COP`, `America/Bogota`, `null`, `null`, `false`, `14`, `system`, `claude-opus-5-5`
    - `type SettingsIssue = { field: keyof UserSettings; code: "required_together" | "out_of_range" | "invalid" | "requires_fixed_income" }`
    - `validateSettings(settings: UserSettings): SettingsIssue[]`
  - **Ports:**
    - `UserSettingsRepository { find(userId): Promise<UserSettings | null>; save(userId, settings: UserSettings): Promise<void> }`, where `save` is an upsert
    - `type SecretMeta = { provider: SecretProvider; last4: string; updatedAt: Date }`
    - `UserSecretRepository { find(userId, provider): Promise<(EncryptedSecret & { last4: string; updatedAt: Date }) | null>; save(userId, provider, secret: EncryptedSecret, last4: string): Promise<void>; remove(userId, provider): Promise<boolean>; listMeta(userId): Promise<SecretMeta[]> }`
  - **Adapters:** `createDrizzleUserSettingsRepository(db: Db)` and `createDrizzleUserSecretRepository(db: Db)`.
  - **Application:**
    - `createSettingsUseCases(deps: { settings: UserSettingsRepository; secrets: UserSecretRepository; vault: SecretVault }): SettingsUseCases`
    - `SettingsUseCases` has `getSettings(userId)`, `updateSettings(userId, patch: Partial<UserSettings>)`, `listSecrets(userId)`, `saveSecret(userId, provider, value: string): Promise<SecretMeta>` and `removeSecret(userId, provider): Promise<void>`
    - `class InvalidSettingsError { issues: SettingsIssue[] }` and `class InvalidSecretError`
  - **Container:** `settings: SettingsUseCases`.

**Rules:**
- `validateSettings`:
  - `fixedIncomeAmount` and `fixedIncomeDay` are both null or both set.
  - The amount is greater than 0 and has at most 4 decimals.
  - The day is between 1 and 31.
  - `reviewEveryDays` is an integer between 1 and 90.
  - `timezone` is in `Intl.supportedValuesOf("timeZone")`.
  - `fixedIncomeAuto` requires an amount.
- `saveSecret`:
  - It trims the value and requires 8 to 512 characters with no whitespace; otherwise it throws `InvalidSecretError`.
  - `last4` is the last 4 characters.
  - It encrypts with `secretAad(userId, provider)`.

**Tables** (CHECK constraints instead of Postgres enums, so later migrations stay simple):
- `user_settings`:
  - `user_id text PK → user.id ON DELETE CASCADE`
  - `base_currency text` and `theme text`, each with a CHECK against its constant list
  - `timezone text`, `ai_model text`
  - `fixed_income_amount numeric(20,4) NULL CHECK (> 0)`
  - `fixed_income_day smallint NULL CHECK (1..31)`
  - `CHECK ((fixed_income_amount IS NULL) = (fixed_income_day IS NULL))`
  - `fixed_income_auto boolean NOT NULL DEFAULT false`
  - `review_every_days smallint NOT NULL DEFAULT 14 CHECK (1..90)`
  - `updated_at timestamptz`
- `user_secret`:
  - `PK (user_id, provider)`, with `user_id → user.id ON DELETE CASCADE` and `provider CHECK IN ('profit','anthropic')`
  - `ciphertext bytea`, `iv bytea`, `auth_tag bytea`
  - `key_version smallint`, `last4 text`, `updated_at timestamptz`

- [ ] **Step 1: Write the failing tests.**

```ts
// settings.test.ts
it("accepts the defaults", () => expect(validateSettings(DEFAULT_SETTINGS)).toEqual([]));
it.each([
  [{ fixedIncomeAmount: new Decimal("8000000") }, { field: "fixedIncomeDay", code: "required_together" }],
  [{ fixedIncomeAmount: new Decimal("0"), fixedIncomeDay: 15 }, { field: "fixedIncomeAmount", code: "out_of_range" }],
  [{ fixedIncomeAmount: new Decimal("1.23456"), fixedIncomeDay: 15 }, { field: "fixedIncomeAmount", code: "invalid" }],
  [{ fixedIncomeAmount: new Decimal("1"), fixedIncomeDay: 32 }, { field: "fixedIncomeDay", code: "out_of_range" }],
  [{ reviewEveryDays: 0 }, { field: "reviewEveryDays", code: "out_of_range" }],
  [{ timezone: "Mars/Olympus" }, { field: "timezone", code: "invalid" }],
  [{ fixedIncomeAuto: true }, { field: "fixedIncomeAuto", code: "requires_fixed_income" }],
])("flags %o", (patch, issue) => {
  expect(validateSettings({ ...DEFAULT_SETTINGS, ...patch })).toContainEqual(issue);
});

// settings-use-cases.test.ts (in-memory fakes + a real vault with a test key)
it("returns defaults for a user without settings", async () => {
  expect(await uc.getSettings("u1")).toEqual(DEFAULT_SETTINGS);
});
it("merges and persists a valid patch", async () => {
  await uc.updateSettings("u1", { fixedIncomeAmount: new Decimal("8000000"), fixedIncomeDay: 15, fixedIncomeAuto: true });
  expect((await uc.getSettings("u1")).fixedIncomeDay).toBe(15);
});
it("rejects an invalid patch and saves nothing", async () => {
  await expect(uc.updateSettings("u1", { fixedIncomeAuto: true })).rejects.toBeInstanceOf(InvalidSettingsError);
  expect(await settingsRepo.find("u1")).toBeNull();
});
it("stores a secret encrypted and bound to the user and provider", async () => {
  const meta = await uc.saveSecret("u1", "profit", "  pk_test_ABCDEFGH1234  ");
  expect(meta).toMatchObject({ provider: "profit", last4: "1234" });
  const stored = await secretsRepo.find("u1", "profit");
  expect(Buffer.from(stored!.ciphertext).toString("utf8")).not.toContain("ABCDEFGH");
  expect(vault.decrypt(stored!, secretAad("u1", "profit"))).toBe("pk_test_ABCDEFGH1234");
});
it("lists metadata only", async () => {
  await uc.saveSecret("u1", "profit", "pk_test_ABCDEFGH1234");
  const list = await uc.listSecrets("u1");
  expect(Object.keys(list[0]!).sort()).toEqual(["last4", "provider", "updatedAt"]);
});
it.each(["short", "has space inside", "x".repeat(513)])("rejects the secret %s", async (value) => {
  await expect(uc.saveSecret("u1", "profit", value)).rejects.toBeInstanceOf(InvalidSecretError);
});

// settings-repositories.int.test.ts
it("round-trips settings with exact NUMERIC precision", async () => {
  const a = await createTestUser();
  await settingsRepo.save(a.id, { ...DEFAULT_SETTINGS, fixedIncomeAmount: new Decimal("1234567.8912"), fixedIncomeDay: 30 });
  expect((await settingsRepo.find(a.id))!.fixedIncomeAmount!.toFixed(4)).toBe("1234567.8912");
});
it("keeps each user's settings and secrets apart", async () => {
  const a = await createTestUser();
  const b = await createTestUser();
  await settingsRepo.save(a.id, { ...DEFAULT_SETTINGS, timezone: "America/Lima" });
  await secretRepo.save(a.id, "profit", vault.encrypt("pk_test_ABCDEFGH1234", secretAad(a.id, "profit")), "1234");
  expect(await settingsRepo.find(b.id)).toBeNull();
  expect(await secretRepo.find(b.id, "profit")).toBeNull();
  expect(await secretRepo.listMeta(b.id)).toEqual([]);
  expect(await secretRepo.remove(b.id, "profit")).toBe(false);
  expect(await secretRepo.find(a.id, "profit")).not.toBeNull();
});
it("deletes settings and secrets with the user", async () => { /* delete user row → both repos return null */ });
```

- [ ] **Step 2: Confirm they fail.** Expected: FAIL.
- [ ] **Step 3: Implement the backend.**
  - Run `pnpm add decimal.js`.
  - Implement the domain, ports, fakes, use cases, Drizzle schema and repositories.
  - Run `pnpm db:generate`.
  - Wire `settings` into the container.
- [ ] **Step 4: Verify.** `pnpm test` and `pnpm deps:check` pass.
- [ ] **Step 5: Checkpoint.** Suggested commit: `feat: add user settings and encrypted write-only secrets`.

---

### Task 8: App shell, theme and auth pages

**Files:**
- Create:
  - lib: `app/i18n/es.ts`, `app/lib/theme.server.ts`, `app/lib/safe-redirect.ts`, `app/lib/auth-client.ts`
  - components: `app/components/turnstile.tsx`, `app/components/theme-switcher.tsx`, shadcn components (`button`, `input`, `label`, `card`, `select`, `switch`, `alert`)
  - routes: the files in the table below
  - Playwright: `playwright.config.ts`, `.env.e2e`, `tests/e2e/global-setup.ts`, `tests/e2e/support/outbox.ts`, `tests/e2e/support/auth.ts`
- Modify: `app/root.tsx`, `app/app.css`, `app/routes.ts`
- Test: `app/lib/safe-redirect.test.ts`, `app/lib/theme.server.test.ts`, `tests/e2e/auth.spec.ts`, `tests/e2e/theme.spec.ts`

**Interfaces:**
- Consumes: `requireUser` and `getSessionUser` (Task 6); `getContainer().settings` and the `Theme` type (Task 7).
- Produces:
  - **Theme:**
    - `readTheme(request: Request): Promise<Theme>` (defaults to `"system"`, and invalid values become `"system"`)
    - `themeCookieHeader(theme: Theme): Promise<string>`. The `theme` cookie is httpOnly, `SameSite=Lax`, `Path=/`, lasts one year, and is `Secure` when `BETTER_AUTH_URL` is https.
  - **Redirects:** `safeRedirectPath(value: unknown, fallback = "/"): string`
  - **Auth client:** `authClient = createAuthClient()` (`better-auth/react`)
  - **Turnstile:**
    - `<TurnstileWidget siteKey onToken onExpire />`. It loads `https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit`.
    - The token goes in the `x-captcha-response` header of the Better Auth client call.
  - **Root loader** returns `{ theme: Theme; publicConfig: { turnstileSiteKey: string; googleEnabled: boolean } }`.
  - **E2E helpers:**
    - `uniqueEmail(): string`
    - `latestEmailTo(address: string): Promise<{ subject: string; text: string; html: string }>`, which polls the outbox for up to 10 s
    - `firstLink(text: string, contains: string): string`
    - `signUpAndVerify(page: Page, user: { name: string; email: string; password: string }): Promise<void>`

**Routes** (explicit in `app/routes.ts`; access rules are enforced in the loaders):

| Path | File | Access |
|---|---|---|
| layout | `routes/auth-layout.tsx` | Public. Signed-in users are redirected to `/`. |
| `/registro` | `routes/sign-up.tsx` | Public: name, email, password, Turnstile, "Continuar con Google" |
| `/ingresar` | `routes/sign-in.tsx` | Public. Shows a message when the `error` param is present (expired or reused link); `next` param handled via `safeRedirectPath` |
| `/verifica-tu-correo` | `routes/check-email.tsx` | Public |
| `/olvide-mi-contrasena` | `routes/forgot-password.tsx` | Public. Always shows the same "si existe una cuenta…" message. |
| `/restablecer-contrasena` | `routes/reset-password.tsx` | Public. Reads `token`. |
| layout | `routes/app-layout.tsx` | `requireUser`. Header has the brand, Inicio, Ajustes, the theme switcher and Salir. |
| `/` (index) | `routes/home.tsx` | Greeting plus an empty state (Phase 1 fills it) |
| `/salir` | `routes/sign-out.ts` | Action only. Calls `auth.api.signOut({ headers, asResponse: true })`, forwards its `Set-Cookie`, then redirects to `/ingresar`. |
| `/preferencias/tema` | `routes/theme.ts` | Action only. Validates `theme`, sets the cookie, and runs `settings.updateSettings(user.id, { theme })` when signed in. Redirects to `safeRedirectPath(redirectTo)`. |

**Theme without a flash and without inline scripts:**
- `<html lang="es-CO" data-theme={theme}>`.
- In `app.css`, define `@custom-variant dark` as matching `[data-theme=dark]`, and `[data-theme=system]` under `@media (prefers-color-scheme: dark)`.
- shadcn's dark tokens move from `.dark` to those same two selectors.

**E2E setup:**
- `.env.e2e` is committed and contains test-only values:
  - `APP_ENV=e2e`, `BETTER_AUTH_URL=http://localhost:3000` and `DATABASE_URL=…/danance_e2e`
  - `MAIL_TRANSPORT=outbox` and `OUTBOX_DIR=.tmp/e2e-outbox`
  - Turnstile test keys: site `1x00000000000000000000AA`, secret `1x0000000000000000000000000000000AA`
  - fixed test values for `BETTER_AUTH_SECRET` and `DATA_ENCRYPTION_KEY`
- Playwright's `webServer` runs `pnpm build && pnpm start` on port 3000. `playwright.config.ts` loads `.env.e2e` with `process.loadEnvFile` and passes those values to the server.
- The global setup migrates and resets `danance_e2e`, then empties the outbox.
- Projects: `chromium` and `mobile-chrome` (a Pixel-class viewport).

- [ ] **Step 1: Write the failing unit tests.**

```ts
it.each([
  ["/ajustes", "/ajustes"], ["/ajustes?x=1", "/ajustes?x=1"],
  ["//evil.com", "/"], ["https://evil.com", "/"], ["/\\evil.com", "/"], ["ajustes", "/"], [null, "/"],
])("safeRedirectPath(%o) → %s", (input, expected) => expect(safeRedirectPath(input)).toBe(expected));

it("reads the theme cookie and falls back to system", async () => {
  expect(await readTheme(requestWithCookie(await themeCookieHeader("dark")))).toBe("dark");
  expect(await readTheme(new Request("http://x/"))).toBe("system");
  expect(await readTheme(requestWithCookie("theme=neon"))).toBe("system");
});
```

- [ ] **Step 2: Confirm they fail,** then implement `safe-redirect.ts` and `theme.server.ts` until they pass.
- [ ] **Step 3: Write the failing E2E specs.** First run `pnpm add -D @playwright/test` and `pnpm exec playwright install chromium`, and add the `test:e2e` script.
  - `auth.spec.ts`:
    - `signs up, verifies by email and lands on the home page`: after submitting `/registro`, the page shows `es.auth.checkEmail.title`. Opening the outbox link shows `es.home.greeting` with the name.
    - `sends signed-out visitors to sign in and back`: `/ajustes` redirects to `/ingresar?next=%2Fajustes`, and signing in returns to `/ajustes`.
    - `resets a forgotten password`: the old password fails and the new one works.
    - `signs out`: afterwards `/` redirects to `/ingresar`.
    - `explains an expired or reused link`: reusing a verification link shows `es.auth.linkInvalid`.
  - `theme.spec.ts`:
    - `renders the chosen theme on the server`: choose "Oscuro", then `page.request.get("/")` returns HTML containing `data-theme="dark"`.
    - `persists the theme for signed-in users`: after choosing a theme, the settings page shows it selected. This passes once Task 10 lands; mark it `test.fixme` until then.
- [ ] **Step 4: Build the UI.**
  - Run `pnpm dlx shadcn@latest init` and add the components listed above.
  - Build `es.ts`, the root, both layouts, the pages, the Turnstile widget, the theme switcher, and the sign-out and theme actions.
  - Every action parses its input with Zod.
  - The Google button appears only when `publicConfig.googleEnabled` is true.
  - Layouts are mobile-first and single-column under 640 px.
- [ ] **Step 5: Verify.** `pnpm test`, `pnpm typecheck`, `pnpm lint` and `pnpm deps:check` are clean, and `docker compose up -d postgres && pnpm test:e2e` passes. Google sign-in is checked manually in Task 13.
- [ ] **Step 6: Checkpoint.** Suggested commit: `feat: add app shell, theme and auth pages in Spanish`.

---

### Task 9: HTTP hardening (headers, no-store, CSP, origin check)

**Files:**
- Create: `app/lib/security.server.ts`, `app/lib/csp.server.ts`, `app/entry.server.tsx` (via `pnpm react-router reveal entry.server`)
- Modify: `app/root.tsx` (export `middleware`)
- Test: `app/lib/security.server.test.ts`, `app/lib/csp.server.test.ts`, `tests/e2e/security.spec.ts`

**Interfaces:**
- Produces:
  - `isSameOriginRequest(request: Request, appOrigin: string): boolean`
  - `applySecurityHeaders(headers: Headers, options: { https: boolean }): void`
  - `securityMiddleware`: a React Router server middleware. It runs the origin check first and returns `403 Forbidden` without calling `next()`; then it calls `next()` and applies the headers.
  - `createNonce(): string`: 16 random bytes in base64
  - `buildContentSecurityPolicy(nonce: string, options: { https: boolean }): string`

**Pinned values:**
- `isSameOriginRequest`:
  - `GET`, `HEAD` and `OPTIONS` are always allowed.
  - For other methods, the `Origin` header must equal `appOrigin`.
  - If `Origin` is missing, `Sec-Fetch-Site` must be `same-origin` or `none`. Anything else returns false.
- `applySecurityHeaders`:
  - `Cache-Control: private, no-store`, only if the response hasn't already set Cache-Control
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
  - `X-Frame-Options: DENY`
  - when `https`: `Strict-Transport-Security: max-age=31536000; includeSubDomains`
- CSP, sent on documents only and only when `NODE_ENV=production`, set in `handleRequest` with the nonce also passed to `<ServerRouter nonce>` and to `renderToPipeableStream`:
  `default-src 'self'; script-src 'self' 'nonce-{nonce}' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'; frame-src https://challenges.cloudflare.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://accounts.google.com; object-src 'none'`, plus `; upgrade-insecure-requests` when `https`.

- [ ] **Step 1: Write the failing unit tests.**

```ts
const origin = "https://app.example.com";
const post = (headers: Record<string, string>) => new Request(`${origin}/salir`, { method: "POST", headers });
it("allows safe methods from anywhere", () => {
  expect(isSameOriginRequest(new Request(`${origin}/`), origin)).toBe(true);
});
it("allows same-origin mutations", () => {
  expect(isSameOriginRequest(post({ Origin: origin }), origin)).toBe(true);
  expect(isSameOriginRequest(post({ "Sec-Fetch-Site": "same-origin" }), origin)).toBe(true);
});
it("rejects cross-site mutations", () => {
  expect(isSameOriginRequest(post({ Origin: "https://evil.example" }), origin)).toBe(false);
  expect(isSameOriginRequest(post({ "Sec-Fetch-Site": "cross-site" }), origin)).toBe(false);
  expect(isSameOriginRequest(post({}), origin)).toBe(false);
});
it("sets no-store unless the route chose a cache policy", () => {
  const fresh = new Headers();
  applySecurityHeaders(fresh, { https: true });
  expect(fresh.get("cache-control")).toBe("private, no-store");
  expect(fresh.get("strict-transport-security")).toBe("max-age=31536000; includeSubDomains");
  const chosen = new Headers({ "cache-control": "public, max-age=60" });
  applySecurityHeaders(chosen, { https: false });
  expect(chosen.get("cache-control")).toBe("public, max-age=60");
  expect(chosen.get("strict-transport-security")).toBeNull();
});
it("builds the CSP with the nonce", () => {
  const csp = buildContentSecurityPolicy("abc", { https: true });
  expect(csp).toContain("script-src 'self' 'nonce-abc' https://challenges.cloudflare.com");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("upgrade-insecure-requests");
  expect(buildContentSecurityPolicy("abc", { https: false })).not.toContain("upgrade-insecure-requests");
});
```

- [ ] **Step 2: Write the failing E2E spec** `security.spec.ts`.
  - `marks dynamic responses no-store`: `/ingresar`, its single-fetch data URL (`/ingresar.data`), `/healthz` and `/api/auth/get-session` each return a `cache-control` that contains `no-store`. A JS asset referenced by the page returns `cache-control` containing `immutable`.
  - `sends a CSP with a fresh nonce per request`: two document requests have different nonces, and every `<script>` in the HTML carries the nonce of its own response.
  - `rejects cross-origin POST`: `page.request.post("/salir", { headers: { Origin: "https://evil.example" } })` returns 403. The same with `/preferencias/tema` returns 403 with no `set-cookie`.
- [ ] **Step 3: Implement the hardening.** Write `security.server.ts` and `csp.server.ts`, reveal and edit `entry.server.tsx`, and export `middleware = [securityMiddleware]` from `root.tsx`.
- [ ] **Step 4: Verify.** `pnpm test` and `pnpm test:e2e` pass.
- [ ] **Step 5: Checkpoint.** Suggested commit: `feat: add security headers, CSP nonce, no-store and origin check`.

---

### Task 10: Settings page

**Files:**
- Create: `app/routes/settings.tsx` (`/ajustes`, inside the app layout), `app/lib/amount-input.ts`, `app/lib/forms/settings-form.ts`
- Modify: `app/i18n/es.ts`, `app/routes.ts`, `tests/e2e/theme.spec.ts` (remove the `fixme`)
- Test: `app/lib/amount-input.test.ts`, `app/lib/forms/settings-form.test.ts`, `tests/e2e/settings.spec.ts`

**Interfaces:**
- Consumes: `getContainer().settings` (Task 7), `requireUser` (Task 6), `themeCookieHeader` (Task 8).
- Produces:
  - `type ParsedAmount = { kind: "empty" } | { kind: "amount"; value: Decimal } | { kind: "invalid" }`
  - `parseLocalizedAmount(input: string): ParsedAmount`. es-CO format: `.` separates thousands and `,` separates decimals. The value must be positive.
  - `formatAmountForInput(value: Decimal | null): string`. es-CO grouping, no currency symbol, trailing zeros removed.
  - `parseSettingsForm(form: FormData): { ok: true; patch: Partial<UserSettings> } | { ok: false; errors: Partial<Record<keyof UserSettings, string>> }`. Zod-based; a missing checkbox means `false`; an empty amount and day mean `null`.
  - `settingsIssuesToErrors(issues: SettingsIssue[]): Partial<Record<keyof UserSettings, string>>`, which maps issues to Spanish messages from `es.settings.errors`.
  - The action takes an `intent` field: `update-settings` | `save-secret` | `remove-secret`. The secret forms send `provider` and `value`.
  - The loader returns `{ settings, secrets: SecretMeta[], timezones: string[] }`. It **never** returns ciphertext or plaintext.

**Sections:**
- General: base currency, timezone and theme.
- Ingreso fijo: amount, day and the auto-registration switch.
- Sobrantes: reminder interval in days.
- Inteligencia artificial: model and API key.
- Datos de mercado: Profit token.

Secret fields are `type="password"` with `autocomplete="off"`. A saved secret shows `es.settings.secretSaved` with its `last4` and date, plus Replace and Delete. "Probar conexión" arrives with the adapters in Phases 3 and 5. Saving the theme here also sets the theme cookie.

- [ ] **Step 1: Write the failing unit tests.**

```ts
it.each([
  ["8.000.000", "8000000"], ["1.234,5", "1234.5"], ["950000", "950000"], ["0,25", "0.25"],
])("parses %s", (input, expected) => {
  const parsed = parseLocalizedAmount(input);
  expect(parsed.kind === "amount" && parsed.value.toString()).toBe(expected);
});
it.each(["1.2.3,4,5", "-5", "12abc", "0"])("rejects %s", (input) => {
  expect(parseLocalizedAmount(input).kind).toBe("invalid");
});
it("treats blank as empty", () => expect(parseLocalizedAmount("  ").kind).toBe("empty"));
it("formats for the input", () => {
  expect(formatAmountForInput(new Decimal("8000000.0000"))).toBe("8.000.000");
  expect(formatAmountForInput(new Decimal("1234.5"))).toBe("1.234,5");
  expect(formatAmountForInput(null)).toBe("");
});
it("reads an unchecked switch as false and blanks as null", () => {
  const form = new FormData();
  form.set("fixedIncomeAmount", "");
  form.set("fixedIncomeDay", "");
  form.set("timezone", "America/Bogota");
  const parsed = parseSettingsForm(form);
  expect(parsed.ok && parsed.patch).toMatchObject({ fixedIncomeAmount: null, fixedIncomeDay: null, fixedIncomeAuto: false });
});
it("maps domain issues to Spanish messages", () => {
  expect(settingsIssuesToErrors([{ field: "fixedIncomeDay", code: "required_together" }]).fixedIncomeDay)
    .toBe(es.settings.errors.required_together);
});
```

- [ ] **Step 2: Write the failing E2E spec** `settings.spec.ts`. Each test signs up and verifies a fresh user.
  - `saves general and fixed-income settings`: set the amount to `8.000.000`, the day to 15, turn on auto, and set the reminder to 10 days. After a reload, the inputs show those values.
  - `shows field errors for an amount without a day`: the page shows `es.settings.errors.required_together`.
  - `stores a secret write-only`: save `pk_test_ABCDEFGH1234` as the Profit token. The page shows "1234". Replace and Delete work.
  - `never sends a saved secret back to the browser`: after saving, neither the HTML from `page.request.get("/ajustes")` nor the body of `page.request.get("/ajustes.data")` contains `ABCDEFGH`.
- [ ] **Step 3: Implement the page,** the helpers and the route. Remove the `fixme` in `theme.spec.ts`.
- [ ] **Step 4: Verify.** `pnpm test` and `pnpm test:e2e` pass.
- [ ] **Step 5: Checkpoint.** Suggested commit: `feat: add settings page with write-only secrets`.

---

### Task 11: Production container image

**Files:**
- Create: `Dockerfile`, `.dockerignore`

**Interfaces:**
- Consumes: `scripts/migrate.ts` (Task 3), the `start` script (Task 1).
- Produces: one image that serves the app (default `CMD`) and runs migrations (`node scripts/migrate.ts`). It listens on `PORT`, default 3000.

**Pinned:**
- Multi-stage build on `node:22-bookworm-slim`, pinned by digest, with `RUN corepack enable` before any pnpm command. Stages:
  1. `deps`: `pnpm install --frozen-lockfile`
  2. `build`: `pnpm build`
  3. `prod-deps`: `pnpm install --prod --frozen-lockfile`
  4. `runtime`: `NODE_ENV=production`, `USER node`
- The runtime stage copies `package.json`, the production `node_modules`, `build/`, `scripts/migrate.ts`, `src/infra/db/migrate.ts` and `src/infra/db/migrations/`. Nothing else.
- `.dockerignore` excludes `.git`, `node_modules`, `.env*`, `.tmp`, `tests`, `evals`, `docs`, `ops`, `test-results`, `playwright-report` and `coverage`.

- [ ] **Step 1: Write both files.**
- [ ] **Step 2: Build.** `docker build -t danance:local .` succeeds.
- [ ] **Step 3: Check the image contents.** `docker run --rm danance:local id -u` prints a non-zero uid. `docker run --rm danance:local sh -c 'ls -a; ls .env* tests 2>&1'` shows no `.env` file and no `tests`.
- [ ] **Step 4: Run migrations from the image.** `docker run --rm -e DATABASE_URL=postgres://danance:danance@host.docker.internal:5432/danance danance:local node scripts/migrate.ts` prints `migrations: applied` (or `none` if already applied).
- [ ] **Step 5: Run the app.** Run `docker run --rm -p 3000:3000 --env-file .env.e2e -e DATABASE_URL=postgres://danance:danance@host.docker.internal:5432/danance danance:local`. Then `curl -s localhost:3000/healthz` prints `{"status":"ok","checks":{"database":true}}`.
- [ ] **Step 6: Checkpoint.** Suggested commit: `build: add multi-stage production image`.

---

### Task 12: Continuous integration

**Files:**
- Create: `.github/workflows/ci.yml`

**Pinned:**
- **Triggers:** `push` to `main` and `pull_request`. `permissions: contents: read`, plus `concurrency` that cancels superseded runs on the same ref.
- **Supply chain:** every third-party action is pinned to a full commit SHA, with the version in a comment.
- **Setup:** `pnpm/action-setup` (reads `packageManager`), `actions/setup-node` with Node 22 and the pnpm cache, then `pnpm install --frozen-lockfile`.
- **Jobs:**
  - `checks`: `pnpm typecheck`, `pnpm lint:ci`, `pnpm deps:check`
  - `tests`: a `postgres:17` service; create `danance_test` with `psql`; run `pnpm test` with `TEST_DATABASE_URL`
  - `e2e`: a `postgres:17` service; create `danance_e2e`; run `pnpm exec playwright install --with-deps chromium`; run `pnpm test:e2e` with `.env.e2e`, overriding `DATABASE_URL` to the service; upload `playwright-report` when the job fails
  - `image`: `docker build .`. It verifies the image builds and is never pushed.

Railway's "Wait for CI" waits for this workflow (§7.6).

- [ ] **Step 1: Write the workflow.**
- [ ] **Step 2 (Owner): Create an empty private GitHub repository** called `danance`. The controller then adds the `origin` remote, merges the phase branch into `main` and pushes. Never force-push.
- [ ] **Step 3: Verify.** On GitHub → Actions, every job of the `CI` run is green.
- [ ] **Step 4: Checkpoint.** Suggested commit: `ci: add GitHub Actions pipeline`.

---

### Task 13: External accounts and Railway production

**Files:**
- Create: `docs/ops/runbook.md`. It records every dashboard setting below, plus a secrets inventory saying where each secret lives. It never contains secret values.

Claude prepares the values and checks results; the **Owner** clicks through every dashboard and holds every credential. "`<host>`" means the app hostname, `danance.curyapps.com`, and "`<domain>`" means `curyapps.com` (spec §7.6, chosen by the owner on 2026-12-07). The apex already serves a live site: nothing in these tasks may change it, except where a step says so.

- [ ] **Step 1 (Owner): Google Cloud.**
  - Create an OAuth "Web application" client for production: JS origin `https://<host>`, redirect URI `https://<host>/api/auth/callback/google`.
  - Create a second client for development with `http://localhost:5173` and `http://localhost:5173/api/auth/callback/google`.
  - Set the consent screen to External, in testing mode, with the owner as a test user. Publishing happens in Phase 6.
- [ ] **Step 2 (Owner): Resend.**
  - Add the domain `<host>` (`danance.curyapps.com`), not the apex: each app on the hub keeps its own sender reputation. Its records go to Cloudflare as DNS-only, exactly as Resend lists them. They all sit under `<host>` (MX and SPF TXT on `send.danance`, DKIM TXT on `resend._domainkey.danance`), so none collides with Email Routing on the apex.
  - Wait for "Verified".
  - Create an API key with "Sending access" restricted to that domain.
- [ ] **Step 3 (Owner): Turnstile.** Create a widget for `<host>` in Managed mode, and note the site key and secret.
- [ ] **Step 4 (Owner): Railway project `danance`, production environment only.**
  - **Postgres:**
    - In the database's query tab, run `SHOW server_version;` and expect `17.x`. If it's lower, use Railway's major-version upgrade before any data exists.
    - Turn on daily Backups if the plan includes them.
  - **Web service** from the GitHub repo. The Dockerfile is auto-detected.
    - Pre-deploy command: `node scripts/migrate.ts`
    - Healthcheck path: `/healthz`
    - "Wait for CI": on
    - Restart policy: on failure
  - **Variables:**
    - `APP_ENV=production` and `DATABASE_URL=${{Postgres.DATABASE_URL}}`
    - `BETTER_AUTH_URL=https://<host>`
    - `BETTER_AUTH_SECRET` and `DATA_ENCRYPTION_KEY`, each from `openssl rand -base64 32`. Save both in the password manager **before** the first deploy.
    - The Google, Resend (`MAIL_TRANSPORT=resend`, `MAIL_FROM="danance <no-reply@<host>>"`) and Turnstile keys
    - `LOG_LEVEL=info`
  - **Custom domain `<host>`:** in Cloudflare, add the CNAME Railway shows (proxied) and its TXT record (DNS-only).
- [ ] **Step 5: Verify.**
  - `curl -s https://<host>/healthz` prints `{"status":"ok","checks":{"database":true}}`.
  - Sign up with a real address. The verification email reaches the **inbox**, and Gmail's "Show original" shows `SPF: PASS` and `DKIM: PASS`.
  - Sign in with Google.
  - Save a Profit token on `/ajustes` and see its last 4 characters.
- [ ] **Step 6: Checkpoint.** Suggested commit: `docs: add production runbook`.

---

### Task 14: Cloudflare edge

**Files:**
- Modify: `docs/ops/runbook.md` (the Cloudflare section)

- [ ] **Step 1 (Owner): SSL/TLS.** The zone also serves the apex site, so the mode is scoped to `<host>`.
  - Add a Configuration Rule for hostname equals `<host>` that sets SSL to **Full**, not "Full (strict)": Railway requires this behind the proxy (§7.6). Leave the zone-wide mode as it is.
  - Turn on Always Use HTTPS (zone-wide). The apex already serves HTTPS, so this only moves its `http://` visitors to `https://`. Check that `curl -sI http://<domain>/` returns a 301.
  - Set the minimum TLS version to 1.2.
- [ ] **Step 1b (Owner): HSTS, last.** Deferred by the owner on 2026-12-14 until the first stable MVP; it does not block Phase 0. Do it only after every Task 14 check passes on `<host>`.
  - Turn on HSTS with a `max-age` of 6 months and include subdomains.
  - This commits the apex and every future subdomain to HTTPS for 6 months. Confirm first that `https://<domain>/` loads cleanly.
- [ ] **Step 2 (Owner): Cache rules.**
  - Hostname `<host>` and URI path starting with `/assets/` → eligible for cache, respecting the origin's TTL.
  - Every other path on `<host>` → bypass cache.
- [ ] **Step 3 (Owner): Email.**
  - Add the DMARC TXT record `_dmarc` with `v=DMARC1; p=none; rua=mailto:soporte@<domain>`. After two weeks of passing reports, change it to `p=quarantine`.
  - Email Routing is already active on the zone. Add one rule that forwards `soporte@<domain>` to the owner's inbox. Leave the existing MX and SPF records alone.
- [ ] **Step 4 (Owner): Remove the `*.up.railway.app` domain** if Railway allows it. Then confirm that `https://<host>/healthz` still answers 200.
- [ ] **Step 5: Verify with curl.**
  - `curl -sI https://<host>/ingresar` shows `server: cloudflare`, `cache-control: private, no-store`, `cf-cache-status: DYNAMIC` or `BYPASS`, a `strict-transport-security` header and a `content-security-policy` header containing `nonce-`.
  - Fetch the same `/assets/<file>.js` twice with `curl -sI`. The second response shows `cf-cache-status: HIT` and a `cache-control` containing `immutable`.
  - `curl -sI http://<host>/` returns a 301 to `https://`.
  - Send six POSTs in a row to `https://<host>/api/auth/sign-in/email` with the header `Origin: https://<host>` and a JSON body for a fake account. The first five return 4xx (missing captcha) and the sixth returns `429`. This proves `CF-Connecting-IP` reaches the rate limiter.
- [ ] **Step 6: Checkpoint.** Suggested commit: `docs: record Cloudflare edge settings`.

---

### Task 15: Off-site encrypted backups and the restore drill

**Files:**
- Create: `ops/backup/Dockerfile`, `ops/backup/backup.sh`, `ops/backup/restore-drill.sh`, `ops/backup/test-local.sh`
- Modify: `docker-compose.yml` (adds service `backup` with profile `ops`, which builds `ops/backup` and mounts `./.tmp/backups:/backups`), `docs/ops/runbook.md` (backup and restore procedure)

**Interfaces:**
- **Image:** `FROM postgres:17-alpine`, matching the Railway major version. It installs `age` and `rclone` with `apk add --no-cache` and copies the three scripts.
- **`backup.sh`** (`set -euo pipefail`):
  - Inputs:
    - `DATABASE_URL` and `BACKUP_AGE_RECIPIENT` (an age public key)
    - `BACKUP_REMOTE`, default `r2:${R2_BUCKET}`; a plain path such as `/backups` works for local tests
    - for R2: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`, exported as `RCLONE_CONFIG_R2_*`:
      - `TYPE=s3`, `PROVIDER=Cloudflare`
      - `ENDPOINT=https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
      - `NO_CHECK_BUCKET=true`, `ACL=private`
  - Uploads, with `<ts>` = `date -u +%Y%m%dT%H%M%SZ`:
    - `<remote>/danance/YYYY/MM/danance-<ts>.dump.age`: `pg_dump --format=custom --no-owner --no-acl` piped through `age -r`
    - `<remote>/danance/YYYY/MM/danance-<ts>.manifest.json.age`: `{"createdAt": "<ISO>", "tables": {"<table>": <exact count>, ...}}` for every base table in `public`
  - Exit: 0 on success, non-zero on any failure. Logs never print `DATABASE_URL` or keys.
- **`restore-drill.sh <object-path-without-extension>`:**
  - Inputs: `AGE_IDENTITY_FILE`, `RESTORE_DATABASE_URL` and `BACKUP_REMOTE` (or the R2 variables).
  - Steps:
    1. Download and decrypt both files.
    2. Restore into `RESTORE_DATABASE_URL` with `pg_restore --clean --if-exists --no-owner --no-acl`.
    3. Recount the tables and compare them with the manifest.
  - Output: prints `restore drill OK: <n> tables match` and exits 0; on any difference it prints it and exits 1.
- **`test-local.sh`:**
  1. Generates a temporary age key.
  2. Seeds one row into a scratch table in local `danance`.
  3. Runs `backup.sh` with `BACKUP_REMOTE=/backups`.
  4. Runs `restore-drill.sh` into `danance_restore`.
  5. Removes the scratch table, then exits with the drill's code.

- [x] **Step 1: Write the image and the scripts.**
- [x] **Step 2: Verify locally.** `docker compose --profile ops run --rm backup /ops/test-local.sh` ends with `restore drill OK` and exit code 0.
> **Deferred (owner, 2026-12-14):** Steps 3–6 wait until the MVP is ready for real users, together with edge HSTS (Task 14, Step 1b) and Google sign-in (Task 13, Step 1). Steps 1–2 are done: the image and scripts are on `main` and the local drill passes. They must be done before the first real user signs up.
> **Done 2026-12-16:** the owner set up Steps 3–5; the first drill against R2 passed (6 tables). Pending: rotate the keys, which were exposed in a working file (runbook §9, "Key rotation").

- [x] **Step 3 (Owner): Set up Cloudflare R2.**
  - Create the bucket `danance-backups`.
  - Add a lifecycle rule that deletes objects after 30 days.
  - Create an API token with Object Read & Write scoped to that bucket only.
- [x] **Step 4 (Owner): Create the backup encryption key.**
  - Run `docker compose --profile ops run --rm --no-deps backup age-keygen -pq`.
  - Store the **private key** in the password manager, next to `DATA_ENCRYPTION_KEY` and never inside R2.
  - The **public key** becomes `BACKUP_AGE_RECIPIENT`.
- [x] **Step 5 (Owner): Create the Railway cron service `backup`** from the same repo:
  - Root Directory `/ops/backup` (the root `.dockerignore` hides `ops/`), Dockerfile builder
  - Cron schedule `0 8 * * *` (08:00 UTC = 03:00 Bogotá)
  - Restart policy: never
  - Watch paths: `ops/backup/**`
  - Variables: `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `BACKUP_AGE_RECIPIENT` and the `R2_*` values
- [x] **Step 6: Run the first backup and drill it.**
  - Trigger a run from the dashboard and confirm both objects appear in R2.
  - Locally, run `restore-drill.sh` against the R2 object, with `AGE_IDENTITY_FILE` pointing to a temporary file holding the private key (deleted afterwards) and `RESTORE_DATABASE_URL` set to local `danance_restore`.
  - Expected: `restore drill OK`.
- [x] **Step 7: Checkpoint.** Suggested commit: `ops: add encrypted off-site Postgres backups with restore drill`.

---

## Phase 0 is done when

- A new visitor to `https://<host>` can sign up (with Turnstile), verify by email, sign in with a password or Google, reset the password and sign out. All of it is in Spanish, with a light, dark or system theme.
- `/ajustes` saves the §5.1 settings and stores the Profit and AI keys write-only and encrypted.
- CI is green on `main`. Railway deploys only after CI passes and runs migrations before each release.
- The Task 14 curl checks pass.
- A daily encrypted backup lands in R2, and one restore drill has passed. _Done 2026-12-16; key rotation pending._
