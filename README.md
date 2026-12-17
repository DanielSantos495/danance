# danance

Personal finance with percentage budgets, plus a USD investment portfolio tracker, for people who earn in Colombian pesos and invest in dollars.

The goal is to show how your money and investments are doing **in plain sentences**, not in a wall of charts: the code computes every number, and an optional AI layer only narrates them.

> **Status:** Phase 0 (foundations) is done: accounts, settings, security and the delivery pipeline. Budgets, incomes and expenses come in Phase 1. See [delivery phases](docs/superpowers/specs/2026-11-29-danance-design.md#14-delivery-phases).

## What it will do

- **Budgets by percentage:** each income is split across budgets (Groceries 30%, Rent 35%…). Whatever isn't assigned stays visible as *Unassigned*.
- **Leftovers that don't disappear:** at the start of each month the app asks what to do with money left in a budget: move it to investments or savings, keep it, or record it as "spent without recording".
- **Portfolio in USD and COP:** contributions in two steps (plan, then confirm what the broker actually executed), average cost, time-weighted returns, and how much of the gain came from the asset versus the exchange rate.
- **Narratives:** a monthly summary in Spanish, from templates or from Claude when the user brings an API key.

## Architecture

A modular monolith with **ports and adapters** (hexagonal architecture):

```
app/             React Router routes and UI: the delivery layer
src/domain/      Pure business rules: no I/O, no framework
src/application/ Use cases that coordinate the domain through ports
src/ports/       Interfaces the application needs (repositories, mailer, vault…)
src/infra/       Adapters: Postgres (Drizzle), Better Auth, Resend, crypto, logging
src/composition/ The only place where adapters are wired to ports
```

The dependency rule (inner layers never import outer ones) is enforced in CI by dependency-cruiser, not just by convention.

**Stack:** TypeScript (strict) · React Router 8 (SSR, framework mode) · PostgreSQL 17 + Drizzle · Better Auth · Zod · decimal.js · Tailwind v4 + shadcn/ui · Vitest · Playwright · Biome · Docker · GitHub Actions.

**Hosting:** Railway runs the app and Postgres; Cloudflare is the front door (DNS, TLS, edge cache for static assets only, Turnstile, encrypted off-site backups in R2).

## Security highlights

- Sessions in `httpOnly` cookies, mandatory email verification, captcha and rate limiting by real client IP.
- Third-party tokens encrypted with AES-256-GCM, bound to their owner and provider through additional authenticated data.
- Per-request CSP nonce, same-origin check on every mutation, `private, no-store` on every page.
- Logs never carry tokens, emails, query strings or raw database errors.
- Every repository method is scoped by user, with tests proving one user can't reach another's data.

See [SECURITY.md](SECURITY.md) to report a vulnerability.

## Run it locally

Requirements: Node 22.13+, pnpm 11 (`corepack enable`), Docker.

```bash
pnpm install
docker compose up -d postgres
cp .env.example .env
pnpm db:migrate
pnpm dev
```

Open http://localhost:5173. In development, emails are not sent: each one is saved as a JSON file in `.tmp/outbox/`, including the verification link.

## Checks

```bash
pnpm typecheck    # TypeScript
pnpm lint         # Biome
pnpm deps:check   # architecture rules
pnpm test         # unit + integration tests (needs the Postgres container)
pnpm test:e2e     # Playwright, desktop and mobile
```

## Documentation

- [Design](docs/superpowers/specs/2026-11-29-danance-design.md): intent, functional spec, architecture, data model, security.
- [Phase 0 plan](docs/superpowers/plans/2026-12-01-phase-0-foundations.md): how the foundations were built, task by task.
- [Production runbook](docs/ops/runbook.md): every dashboard setting, and where each secret lives (never the values).

## License

No license has been chosen yet, so all rights are reserved. You're welcome to read the code.
