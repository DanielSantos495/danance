# danance — Design Document

- **Status:** Approved by the owner (2026-12-01)
- **Date:** 2026-11-29
- **Scope:** Personal finance (percentage-based budgets) + USD investment portfolio tracker
- **Language note:** repository docs and code are in English; the product UI is in Spanish.

---

## 1. Intent

The owner earns in Colombian pesos (COP), splits every income into budgets by percentage, and invests in USD (stocks, ETFs, crypto) through a broker. Existing tools drown them in tables and charts.

**The main goal of danance is to make it easy to understand how your money and your investments evolve, without lots of numbers and charts.** Every feature is judged against that goal: the app computes the numbers precisely and then *explains* them in plain Spanish.

The second goal belongs to the builder: **learn real engineering by building a real product.** danance is multi-user, secure and production-grade from day one, even though its first and only user is the owner. Others may use it later.

## 2. Goals, non-goals, anti-goals

### Goals (v1)

- **G1.** Register incomes and split them automatically into percentage-based budgets, so you always know how much is available in each budget.
- **G2.** Savings goals ("backup"): a percentage of each income flows into a savings pot until it reaches a target. You can withdraw from the pot.
- **G3.** Leftovers carry over month to month, stay visible, and the app nudges you to decide what to do with them (including admitting "I spent it without recording it").
- **G4.** Several USD portfolios with target allocations, a two-step contribution flow (plan, then confirm the real fills), withdrawals, and history.
- **G5.** Invested amount, gain amount and return % per asset, per portfolio and overall, in USD **and** in COP. Portfolio and overall returns are time-weighted, so deposits do not distort them. The COP view separates the asset effect from the exchange-rate effect.
- **G6.** Plain-language narratives: template-based for everyone, AI-generated when the user provides an AI key.
- **G7.** Production-grade foundation: authentication (email + Google), strict per-user data isolation, encrypted third-party secrets, tests, CI and deploy.

### Non-goals (v1)

- Native apps or app stores. danance is a responsive web app, installable as a PWA.
- Bank or broker synchronization. All data is entered by the user.
- Non-quoted assets (bank CDs/CDTs, pension funds, real estate). Only stocks, ETFs and crypto.
- Trading features: real-time streaming, order placement, intraday charts.
- Tax reports, dividends tracking, money-weighted returns (XIRR). These come later.
- Offline writes in the PWA.
- **Investment advice.** The app describes what happened. It never recommends buying or selling specific securities. The contribution suggestion is plain arithmetic toward the user's *own* target percentages.

### Anti-goals (a failure even if it "works")

- A dashboard full of tables and charts.
- Any figure produced by the LLM. Code computes, the LLM narrates.
- Balances that do not reconcile, from float arithmetic or mutable stored balances.
- One user ever seeing another user's data.
- Third-party secrets stored in plaintext, logged, or sent to the browser.

## 3. Constraints

- **TypeScript** end to end. **pnpm 11** (Node ≥ 22.13), never npm. Dockerfiles use `corepack enable` and `pnpm install --prod --frozen-lockfile`.
- **JavaScript style:** `const` / `let` only, never `var`.
- **English** for code, comments, logs and docs. **Spanish** for the product UI (strings centralized for future i18n). Money formatted with the `es-CO` locale.
- **Git:** the owner performs all commits and pushes. Automation never commits or pushes.
- **Market data:** Profit.com Data API free plan, **100 requests/day per token**, 30 requests/second, personal-use license. Each user brings their own token.
- **AI:** bring-your-own-key (BYOK). Each user pays for their own usage.
- **Platform:** web only, responsive (desktop + phone), installable PWA.
- **Budget:** near-zero running cost while there is a single user.
- **Existing accounts:** the owner already has a Railway account (hosting) and a domain on Cloudflare.

## 4. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A** | **Modular full-stack monolith.** One TypeScript app (React Router framework mode), Postgres, a pure domain core, adapters for external services, one worker process for jobs. | One deploy, one language, fast to first value. Real architecture (ports and adapters) without multi-service ops. Needs discipline to keep business logic out of the framework. |
| B | Separate frontend (React SPA/PWA) + API (Node: Hono/Fastify) + Postgres + job queue. | Most backend learning (API design, cross-domain auth); API reusable by a native app. Roughly double the work before the first feature, for a native app that was explicitly ruled out. |
| C | Backend-as-a-service (Supabase, InsForge). | Fastest launch, generous free tier. Business logic spreads across SQL policies, serverless functions and the frontend; harder to test; you learn the tool more than the engineering; vendor lock-in. |
| — | Microservices | Rejected: they solve multi-team organizational problems; for one developer they are pure operational complexity. |

**Chosen: A** (owner's decision). Rationale: real product fast, clean boundaries that allow extracting a module later ("monolith first"). React Router (framework mode) is also what Shopify Hydrogen and the official Shopify app template use, so the skills transfer to the owner's day job.

---

## 5. Functional specification

### 5.1 Accounts and settings

**Sign-up / sign-in**

- Email + name + password, with **mandatory email verification** before use and **password reset**.
- **Google** sign-up and sign-in.
- One user can have several login methods. Accounts are linked **only when the email is verified** (Google-verified emails count). This prevents pre-hijacking: someone registering your email first, unverified, and inheriting your data on link.

**Settings**

| Setting | Notes |
|---|---|
| Base currency | Default COP. All budgets and incomes are in the base currency. |
| Timezone | Default `America/Bogota`. Month boundaries and job times use it. |
| Fixed monthly income | Optional: amount and day of month. |
| Fixed income auto-registration | Optional toggle. **On:** a job registers and distributes the income on that day. **Off:** on that day the app shows a pre-filled income to confirm with one tap. |
| Profit API token | Optional. Write-only in the UI (shows last 4 characters), "test connection" button. |
| AI API key + model | Optional. Default model `claude-opus-5-5`; selectable `claude-sonnet-5-5` and `claude-haiku-5-5`. Write-only, last 4 shown. |
| Leftover reminder frequency | Default every 14 days. |
| Theme | Light / dark / system. |

Without a Profit token, prices are entered manually. Without an AI key, narratives come from templates. **The app must be fully usable with neither.**

### 5.2 Personal finance

**Budgets**

- A budget has a name, a percentage, and a kind: `spending` or `savings`.
- At most one budget can carry the **investment role**. It is preselected as the funding source when adding a portfolio contribution.
- The sum of active percentages is at most 100%. The remainder goes to **Unassigned** (*Sin asignar*), which is always visible.
- Changing percentages affects **future** incomes only.

**Incomes**

- Amount (base currency), date, note, and a distribution mode:
  - **All:** split across active budgets by percentage.
  - **Single:** 100% to one chosen budget.
  - **None:** 100% to Unassigned.
- Several incomes per month are allowed. Each is distributed independently.

- Fixed incomes (auto or confirmed) use the **All** mode by default.
- Voiding an income voids its allocation entries in the same transaction.

**Expenses**

- Each expense is its own record: amount, date, budget (or Unassigned), note.
- **Overspending is allowed**: a budget can go negative, because real life does. The card shows it in red ("te pasaste por 80.000"), and a negative balance never generates a leftover review item.

**What a budget card shows**

| Field | Meaning |
|---|---|
| Assigned this month | Allocations received this month |
| Spent this month | Expenses this month |
| Available | All-time balance (derived, never stored) |
| Leftover tag | The part of Available carried from previous months, e.g. "🏷 Incluye 250.000 sobrantes de noviembre" |

**Savings goals ("backup")**

- A `savings` budget is a **pot**. It can have **one active goal** with a target amount: the pot balance to reach.
- The budget percentage applies while a goal is active.
- When the pot balance reaches the target, the goal is **completed and archived** (history kept, never deleted). The budget percentage is set to 0, so that share flows to Unassigned from then on, and the user is notified: "Meta cumplida. ¿Crear una nueva?"
- To grow the pot, the user creates a new goal on the same pot with a higher target.
- The pot section offers **withdraw / reduce amount**: amount, note, and an optional destination budget.

**Transfers** between budgets are supported. The leftover review uses them.

**Leftovers and reconciliation**

- Leftovers accumulate month to month.
- On the first day of each month, for every budget (and Unassigned) with a positive balance carried from previous months, a **review item** is created and shown as a card:

```
💡 Te sobraron 250.000 en Mercado. ¿Qué hacemos?
   [Mover a Inversión ▾]  [Dejarlo ahí]  [Me lo gasté sin registrar]
```

- **Move:** a transfer to the investment budget, a savings pot, or another budget.
- **Keep:** dismissed for this period. The tag stays.
- **Spent without recording:** an **unrecorded-expense adjustment**, optionally reassigned to a budget, with a note.
- While unresolved, the card is re-shown every N days (setting, default 14).
- Unrecorded adjustments are a first-class metric: "en promedio se te escapan 300.000 al mes sin registrar".

**Corrections**

- Ledger records are never edited in place.
- "Edit" in the UI = void the original (`voided_at`, reason) + create a new record.
- "Delete" = void. Voided records are excluded from every calculation but kept for history.

**History**

- Income history (list + monthly totals), expenses by budget and month.

### 5.3 Portfolios

- A user can have many portfolios (long term, short term, trading…). Portfolio currency is **USD in v1**.
- Creating a portfolio from the dashboard offers, **optionally**, to create an investment budget ("Inversión", with a percentage) if none exists. The offer can be skipped.
- Each portfolio can define **target percentages per asset**, summing to 100%.

**Asset catalog**

- Shared (not per user): symbol, name, class (`stock` | `etf` | `crypto`), currency, exchange, logo.
- Assets are found through Profit reference search, or created manually when there is no token.

**Contribution — two steps**

1. **Plan.** The user picks the portfolio and enters:
   - USD arriving at the broker.
   - Optionally, the COP that left their pocket.
   - Optionally, a budget to deduct the COP from. The investment-role budget is preselected, and "Ninguno" or any other budget can be chosen.

   The app suggests how much to buy of each asset (rebalance-with-contribution, §9.5) and the approximate units at the last known price. The plan is saved as a **draft**, so the user can come back after buying.

2. **Confirm.** The user enters what the broker actually executed: per asset units, price and fee, plus the actual USD received, the actual COP paid, and the date. On confirm, the deposit, the trades and the budget ledger entry (if linked) are written in **one database transaction**. Only then does it count in history.

**Contribution without a COP side** (dollars already at the broker) is allowed. The COP cost basis then falls back to the market FX of that date.

**FX spread shown per deposit**

```
Salió de tu presupuesto:  2.000.000 COP
Llegó al broker:              480,00 USD  → tasa real 4.166,67
Tasa de mercado ese día:      4.100,00    → el cambio te costó ~1,6%
```

**Withdrawal**

- Sell trades (units, price, fee) and/or a cash withdrawal out of the portfolio (USD out, COP received, date).
- An optional destination budget for the COP, following the same optional-link rule.

**Cash per portfolio** is derived (§9.7). It absorbs rounding leftovers.

**Metrics**

- **Per asset:** units, average cost, market value, unrealized gain ($ and %), current weight vs target.
- **Per portfolio and overall:** net invested, value (positions + cash), gain ($), time-weighted return (% for the month, year to date and since inception, §9.8), realized gain.
- Every metric in USD and in COP, with the **asset effect vs FX effect** split (§9.9).

**History:** deposits, withdrawals and trades, filterable by portfolio and asset.

### 5.4 Market data

- **Port** `MarketDataProvider`: `searchAssets`, `getQuote`, `getDailyHistory`, `getFxRate`.
- **Adapter** for Profit.com (`https://api.profit.com/data-api/...`, token as query parameter, which the adapter masks in every error and log line, §10):

| Purpose | Profit endpoint |
|---|---|
| Asset search | `reference/stocks`, `reference/etfs`, `reference/crypto` |
| Latest price | `market-data/quote/{ticker}` |
| Daily history | `market-data/historical/daily/{ticker}?start_date&end_date` |
| USD/COP | quote on the forex pair |
| Later (AI context) | `fundamentals/etf/sector_allocation`, `region_allocation`, `holdings` |

**Budget-aware caching (100 calls/day)**

- The UI **never** calls Profit directly.
- A daily snapshot job stores one close per held asset plus USD/COP in `price_daily` / `fx_rate_daily`.
- When an asset is first used, its daily history is backfilled from the first trade date (1 call).
- A manual "refresh" is throttled (per asset, minimum 15 minutes) and stops at **90 calls/day per user** (tracked in `provider_usage`).
- **Staleness:** a price older than 3 days (stocks/ETFs) or 1 day (crypto) shows a "precio desactualizado" badge.
- **Without a token:** manual price entry per asset. For the COP view, the app uses a manually entered USD/COP rate, or else the effective rate of the user's most recent deposit.

### 5.5 AI and narratives

**Principle: code computes, the LLM narrates.**

- The domain layer produces a compact JSON of precomputed facts. The LLM receives only that: no raw transactions, no names or emails.
- No LLM output is ever parsed back into numbers.

**v1 use cases**

- Monthly summary covering finances and portfolios.
- One-line explanations on the portfolio and budget cards.

**Later:** a Q&A chat using tool use over read-only domain functions (e.g. `getPortfolioSummary`), never direct database access.

**Template fallback:** every narrative kind has a deterministic Spanish template, used when there is no AI key, or on error or refusal.

**Generation and caching**

- The monthly summary is generated on day 1 after the market snapshot, and on demand.
- It is cached in `ai_summary` keyed by `(user, kind, period, input_hash, prompt_version)`, so an identical input is never paid for twice.
- Token usage is recorded per call.

**Provider:** port `AIProvider`, Anthropic SDK adapter (`@anthropic-ai/sdk`). The user's decrypted key is used server-side only.

**Guardrails**

- Describe, never advise (no buy/sell recommendations).
- Spanish output.
- Respect the model's refusal stop reason and fall back to the template.

### 5.6 Dashboard

Narrative first, numbers second. From top to bottom:

1. **This month in one sentence** (template or AI): e.g. "Vas bien: llevas 72% del mes y has gastado 65% de lo presupuestado. Tus inversiones suben 3,1% en dólares."
2. **Pending review cards** (leftovers, a fixed income to confirm, a completed goal).
3. **Budget cards**: available, leftover tag, progress bar.
4. **Savings pots** with goal progress and a withdraw action.
5. **Portfolio cards**: value, gain in USD and COP, and a one-line explanation. A "Crear portafolio" button when there are none.

At most one small chart per card (e.g. a progress bar or sparkline). No data tables on the dashboard; detail screens hold the tables.

### 5.7 Prompt workstream

**Prompt engineering is a parallel workstream** (another agent is already on it). Its goal: the best answers with the fewest tokens, without letting token savings produce mediocre answers. This design defines only the boundary it must plug into (§7.4).

---

## 6. Key flows

### 6.1 Income registration and distribution

```mermaid
flowchart TD
  A[User registers income<br/>or fixed-income job fires] --> B{Distribution mode}
  B -->|All| C[Split by active budget %<br/>largest-remainder rounding]
  B -->|Single| D[100% to chosen budget]
  B -->|None| E[100% to Unassigned]
  C --> F[Share not covered by % → Unassigned]
  C & D & E & F --> G[(Append ledger entries<br/>in one transaction)]
  G --> H{A savings goal reached its target?}
  H -->|Yes| I[Complete + archive goal<br/>set its % to 0, notify]
  H -->|No| J[Done — balances derived on read]
  I --> J
```

### 6.2 Contribution (two steps)

```mermaid
sequenceDiagram
  actor U as User
  participant App as danance
  participant MD as Price cache
  participant B as Broker (outside the app)
  U->>App: New contribution (portfolio, USD in, COP out?, budget?)
  App->>MD: Latest closes + USD/COP
  App-->>U: Suggested buys per asset (toward targets)
  App->>App: Save as draft
  U->>B: Buys the assets manually
  U->>App: Confirm real fills (units, price, fee) + real USD/COP
  App->>App: One DB transaction: deposit + trades + budget entry
  App-->>U: Positions, cash and FX spread paid
```

### 6.3 Monthly close and leftover review

```mermaid
flowchart TD
  A[Day 1 of month · job · user timezone] --> B[For each budget + Unassigned:<br/>balance carried from previous months]
  B --> C{Leftover > 0?}
  C -->|No| Z[Nothing]
  C -->|Yes| D[Leftover tag + review item]
  D --> E{User decision}
  E -->|Move| F[Transfer to investment / savings / other budget]
  E -->|Keep| G[Dismiss for this period — tag stays]
  E -->|Spent without recording| H[Unrecorded-expense adjustment<br/>optional budget + note]
  E -->|No answer| I[Re-show every N days · default 14]
  I --> E
```

### 6.4 Daily market snapshot

```mermaid
flowchart TD
  A[pg-boss cron · daily] --> B[Assets held, grouped by user with a Profit token]
  B --> C[Quote per asset + USD/COP · respects daily call budget]
  C --> D{OK?}
  D -->|Yes| E[(Upsert price_daily / fx_rate_daily)]
  D -->|429 / error| F[Retry with backoff · keep last price, mark stale]
  E --> G[All valuations read from the cache]
  F --> G
```

### 6.5 AI monthly summary

```mermaid
flowchart LR
  A[Domain computes monthly facts] --> B[Compact JSON input]
  B --> C{User has AI key?}
  C -->|No| T[Template narrative]
  C -->|Yes| D{Cached for same input + prompt version?}
  D -->|Yes| R[Return cached]
  D -->|No| E[AIProvider · Claude]
  E --> F{OK?}
  F -->|Yes| S[(Store ai_summary + token usage)]
  F -->|Refusal / error| T
```

---

## 7. Architecture

### 7.1 System context

```mermaid
flowchart LR
  PWA[Browser / installed PWA]
  subgraph danance [danance · one codebase, one Docker image]
    WEB[Web process<br/>React Router 8 SSR<br/>routes · loaders · actions]
    WRK[Worker process<br/>pg-boss jobs]
    APP[Application layer<br/>use cases]
    DOM[Domain core<br/>pure TypeScript]
    ADP[Infrastructure adapters]
    WEB --> APP
    WRK --> APP
    APP --> DOM
    APP --> ADP
  end
  PWA <--> CF[Cloudflare<br/>DNS · TLS · proxy · Turnstile]
  CF <--> WEB
  WEB <--> GOOGLE[Google OAuth]
  ADP --> PG[(PostgreSQL)]
  ADP --> PROFIT[Profit.com Data API]
  ADP --> CLAUDE[Anthropic API]
  ADP --> RESEND[Resend · email]
```

The web process and the worker run from the **same image** with different start commands. pg-boss uses the same Postgres, so no Redis is needed.

### 7.2 Layers and the dependency rule

| Layer | Contains | May import |
|---|---|---|
| `domain` | Money, budgets, distribution, savings goals, positions, returns, FX decomposition, rebalancing. Pure functions and types. No I/O, no framework, no `Date.now()`. | nothing outside `domain` |
| `application` | Use cases (e.g. `registerIncome`, `confirmContribution`, `runMonthlyClose`). Orchestrates domain + ports, owns transactions. | `domain`, `ports` |
| `ports` | Interfaces: repositories, `MarketDataProvider`, `AIProvider`, `Mailer`, `SecretVault`, `Clock`. | `domain` types |
| `infra` | Adapters: Drizzle repositories, Profit, Anthropic, Resend, AES-GCM vault, system clock. | everything above |
| `app` (React Router) | Routes, loaders/actions, UI components. Loaders and actions call **use cases only**: never Drizzle, never adapters. | `application`, shared types |
| `jobs` | pg-boss handlers and schedules. Thin: they call use cases. | `application` |

The rule is enforced in CI with **dependency-cruiser**.

### 7.3 Folder structure (proposed)

```
danance/
  app/                      # React Router 8 (delivery layer)
    routes/
    components/
    root.tsx
  src/
    domain/                 # pure TS — money, ledger, budgets, portfolio math, fx
    application/            # use cases
    ports/                  # interfaces
    infra/
      db/                   # drizzle schema, repositories, migrations
      market-data/profit/
      ai/anthropic/
      email/resend/
      crypto/               # SecretVault (AES-256-GCM)
    ai/
      narratives/           # templates (fallback) + input builders
      prompts/              # versioned prompt modules (prompt workstream)
    jobs/                   # pg-boss handlers + schedules
  worker.ts                 # worker entrypoint
  tests/e2e/                # Playwright
  docker-compose.yml        # local Postgres
  Dockerfile
```

### 7.4 Key ports

```ts
interface MarketDataProvider {
  searchAssets(query: string, auth: ProviderAuth): Promise<AssetRef[]>;
  getQuote(symbol: string, auth: ProviderAuth): Promise<Quote>;
  getDailyHistory(symbol: string, from: IsoDate, to: IsoDate, auth: ProviderAuth): Promise<DailyClose[]>;
  getFxRate(base: Currency, quote: Currency, auth: ProviderAuth): Promise<FxRate>;
}

interface AIProvider {
  generate<K extends NarrativeKind>(req: {
    kind: K;
    input: NarrativeInput[K];   // precomputed facts, Zod-validated
    apiKey: string;
    model: AiModel;
  }): Promise<{ output: NarrativeOutput[K]; usage: TokenUsage; promptVersion: string }>;
}

// Contract for the prompt workstream: one module per narrative kind
interface PromptModule<I, O> {
  kind: NarrativeKind;
  version: string;            // stored with every generated summary
  system: string;
  render(input: I): string;   // user message built from the facts JSON
  outputSchema: ZodType<O>;   // structured output (e.g. headline + bullets)
}

interface Clock { now(): Date }   // injected everywhere time matters → testable month closes
```

Example `MonthlySummaryInput` (illustrative, final shape agreed with the prompt workstream):

```json
{
  "period": "2026-11",
  "baseCurrency": "COP",
  "finance": {
    "income": 8000000, "spent": 5900000, "unrecorded": 300000,
    "budgets": [{ "name": "Mercado", "pct": 15, "spent": 950000, "assigned": 1200000, "vsAvgPct": 30 }],
    "savingsGoals": [{ "name": "Fondo de emergencia", "balance": 6400000, "target": 10000000 }]
  },
  "portfolios": [{
    "name": "Largo plazo",
    "monthReturnUsdPct": 6.2, "monthReturnCopPct": 1.95, "fxEffectPct": -4.0,
    "topContributor": "VOO", "topDetractor": "BND",
    "weightsVsTarget": [{ "symbol": "VOO", "weight": 70, "target": 60 }]
  }],
  "fxSpreadAvgPct": 1.6
}
```

### 7.5 Background jobs (pg-boss)

| Job | Schedule | Idempotency |
|---|---|---|
| `market.snapshot` | Daily after US close (~22:30 UTC); crypto at ~00:15 UTC | Upsert on `(asset_id, date)` |
| `income.fixed` | Daily 06:00 in the user's timezone; acts when the day matches | Unique `(user_id, period)` for auto incomes |
| `month.close` | Day 1, 06:00 in the user's timezone | Unique `(user_id, budget_id, period)` on review items |
| `review.remind` | Daily | `next_remind_at` |
| `ai.monthly-summary` | Day 1, after `market.snapshot` | Cache key in `ai_summary` |

Every job must be **idempotent**: running it twice produces the same result. Retries use exponential backoff.

### 7.6 Edge and deployment (Cloudflare + Railway)

Railway is where danance **runs**. Cloudflare is the **front door**: how users reach it and what traffic gets through.

| Concern | Railway | Cloudflare (free plan) |
|---|---|---|
| Compute | Web + worker containers (same image) | — |
| Data | PostgreSQL | R2: off-site backups |
| Secrets | Environment variables | — |
| Deploys | Auto-deploy from `main` after CI passes; staging and production environments | — |
| Network | Origin behind the proxy | DNS, TLS, DDoS protection, static-asset caching |
| Email | — | DNS records for Resend; Email Routing for inbound (`soporte@`) |
| Bots | — | Turnstile on auth forms |

**The domain is the stable interface; Railway is the adapter behind it.** Google OAuth redirect URIs, the Resend sending domain, session cookies and the installed PWA are all bound to the domain. Moving off Railway later means changing one DNS record, invisible to users.

**Domain (owner, 2026-12-07)**

- The app hostname is **`danance.curyapps.com`**.
- The zone `curyapps.com` already serves a live site on the apex, and its Email Routing is already active. The owner plans to turn the apex into a hub for several apps later.
- Each app gets its own subdomain, never a path such as `curyapps.com/danance`. The browser isolates origins (scheme + host + port), not paths. A path would share an origin with every other page on the apex, so any script there could call danance with the user's session.
- Every Cloudflare setting is scoped to `danance.curyapps.com`, unless it is also safe for the apex site and for future apps. Zone-wide settings are listed in the runbook.

**DNS**

- The app hostname is a proxied CNAME to the Railway service.
- Resend's SPF and DKIM records (it sends from a subdomain, so they don't collide with Email Routing on the root), plus a DMARC record. Without them, verification and reset emails land in spam.
- Email Routing forwards `soporte@` to the owner's inbox. Outbound mail uses a `no-reply@` sender through Resend.

**Rules that matter**

- **TLS mode "Full" for the danance hostname**, set by a Configuration Rule so the zone's mode for the apex site stays untouched; never "Flexible" (redirect loops, and the Cloudflare → Railway hop unencrypted). Railway's docs say "Full (strict)" does not work behind the proxy, because Railway can't always issue a certificate for a proxied hostname. The hop stays encrypted; what "Full" skips is validating the origin certificate. HSTS on.
- **Cache only hashed static assets** (`/assets/*`). HTML, loader data and API responses are never cached at the edge: they hold personal finances, and an edge cache could serve one user's page to another. As defense in depth, authenticated responses send `Cache-Control: private, no-store`, so a misconfigured cache rule can't leak data.
- **Real client IP:** behind the proxy every request seems to come from Cloudflare. Better Auth's rate limiting reads `CF-Connecting-IP`; otherwise all users share one limit and an attacker can lock everyone out.
- **Origin lock:** remove the public `*.up.railway.app` domain once the custom domain works, if Railway allows it. Before opening to other users, a Cloudflare Transform Rule adds a secret header that the app requires, so nobody can reach Railway directly and spoof `CF-Connecting-IP`.

**Backups (3-2-1 idea: a copy at a different provider)**

- A daily `pg_dump`, encrypted client-side before upload (e.g. `age`), stored in Cloudflare R2 with a 30-day lifecycle rule.
- A restore drill when it is first set up: a backup that was never restored is not a backup.
- `DATA_ENCRYPTION_KEY` is stored apart from the backups (the owner's password manager). If it is lost, the encrypted third-party tokens can't be recovered and users must re-enter them; the financial data itself is unaffected.
- The scheduling mechanism (a Railway cron service or a worker job) is the builder's call.
- Railway's own daily volume backups, if the plan includes them, are a first and faster restore path. R2 stays the off-site copy.
- Railway settings live in the dashboard and are recorded in a runbook in the repository: Railway's config-as-code files are deprecated.

**Not used:** Cloudflare Workers/Pages for compute. They are serverless; danance needs a long-lived worker and a regular Postgres connection.

---

## 8. Data model

```mermaid
erDiagram
  USER ||--o{ ACCOUNT : "logs in with"
  USER ||--|| USER_SETTINGS : has
  USER ||--o{ USER_SECRET : stores
  USER ||--o{ BUDGET : owns
  BUDGET ||--o{ SAVINGS_GOAL : targets
  USER ||--o{ INCOME : receives
  USER ||--o{ LEDGER_ENTRY : records
  BUDGET ||--o{ LEDGER_ENTRY : "balance of"
  INCOME ||--o{ LEDGER_ENTRY : "allocated as"
  USER ||--o{ REVIEW_ITEM : gets
  USER ||--o{ PORTFOLIO : owns
  PORTFOLIO ||--o{ PORTFOLIO_TARGET : "aims for"
  ASSET ||--o{ PORTFOLIO_TARGET : "targeted in"
  PORTFOLIO ||--o{ CASH_MOVEMENT : "deposits / withdrawals"
  PORTFOLIO ||--o{ TRADE : contains
  ASSET ||--o{ TRADE : "traded as"
  CASH_MOVEMENT ||--o{ TRADE : funds
  CASH_MOVEMENT ||--o| LEDGER_ENTRY : "funded from budget"
  ASSET ||--o{ PRICE_DAILY : "priced by"
  USER ||--o{ AI_SUMMARY : reads
```

**Conventions**

- IDs are UUIDv7 (time-ordered), generated in the app.
- Money columns are `NUMERIC(20,4)`, quantities `NUMERIC(28,10)`, prices and FX rates `NUMERIC(20,8)`, percentages `NUMERIC(5,2)`.
- Accounting dates are `DATE` in the user's timezone. Timestamps are `timestamptz` (UTC).
- Every user-owned table has `user_id NOT NULL` plus an index starting with `user_id`.
- Soft void via `voided_at` / `void_reason` on ledger-like tables.

| Table | Key columns | Notes |
|---|---|---|
| `user`, `session`, `account`, `verification` | managed by Better Auth | `account.provider_id` ∈ {credential, google} |
| `user_settings` | `user_id` PK, `base_currency`, `timezone`, `fixed_income_amount?`, `fixed_income_day?`, `fixed_income_auto`, `review_every_days`, `theme`, `ai_model` | |
| `user_secret` | PK `(user_id, provider)`, `ciphertext`, `iv`, `auth_tag`, `key_version`, `last4`, `updated_at` | provider ∈ {profit, anthropic}; ciphertext bound to `(user_id, provider)` via AAD (§10) |
| `budget` | `id`, `user_id`, `name`, `kind` (spending/savings), `percentage`, `role?` (investment, max one per user), `status` (active/archived), `sort_order` | |
| `savings_goal` | `id`, `user_id`, `budget_id`, `target_amount`, `status` (active/completed/cancelled), `completed_at` | max one active per budget |
| `income` | `id`, `user_id`, `amount`, `currency`, `received_on`, `source` (manual/fixed_auto/fixed_confirmed), `distribution_mode` (all/single/none), `target_budget_id?`, `note`, `voided_at` | |
| `ledger_entry` | `id`, `user_id`, `budget_id?` (NULL = Unassigned), `type`, `amount` (signed), `currency`, `occurred_on`, `income_id?`, `cash_movement_id?`, `transfer_group_id?`, `note`, `voided_at` | **append-only**; balance = `SUM(amount)` of non-voided rows |
| `review_item` | `id`, `user_id`, `budget_id?`, `period` (YYYY-MM), `amount`, `status` (pending/moved/kept/written_off), `next_remind_at`, `resolved_at` | unique `(user_id, budget_id, period)` |
| `portfolio` | `id`, `user_id`, `name`, `currency` (USD), `status` | |
| `portfolio_target` | PK `(portfolio_id, asset_id)`, `target_pct` | sum = 100 when defined |
| `asset` | `id`, `provider`, `provider_symbol`, `symbol`, `name`, `asset_class`, `currency`, `exchange`, `logo_url` | shared catalog, unique `(provider, provider_symbol)` |
| `cash_movement` | `id`, `user_id`, `portfolio_id`, `type` (deposit/withdrawal), `status` (draft/confirmed), `usd_amount`, `local_amount?`, `local_currency`, `fx_market?`, `budget_id?`, `plan` (jsonb, drafts), `occurred_on`, `voided_at` | `fx_effective = local_amount / usd_amount` |
| `trade` | `id`, `user_id`, `portfolio_id`, `asset_id`, `cash_movement_id?`, `side` (buy/sell), `quantity`, `price`, `fee`, `executed_on`, `voided_at` | |
| `price_daily` | PK `(asset_id, date)`, `close`, `source`, `fetched_at` | shared cache |
| `fx_rate_daily` | PK `(base, quote, date)`, `rate`, `source`, `fetched_at` | shared cache |
| `provider_usage` | PK `(user_id, provider, date)`, `calls` | enforces the 90/day stop |
| `ai_summary` | `id`, `user_id`, `kind`, `period`, `input_hash`, `prompt_version`, `model`, `content` (jsonb), `input_tokens`, `output_tokens`, `created_at` | |

**Ledger entry types:** `allocation`, `expense`, `transfer_in`, `transfer_out`, `savings_withdrawal`, `unrecorded_adjustment`, `investment_funding`, `portfolio_return`.

Positions, balances, cash and returns are **derived** from these tables, never stored as mutable totals. If reads become slow, add materialized views later.

---

## 9. Domain rules and calculations

### 9.1 Money

- All arithmetic uses `decimal.js`. Never JS `number` for money (`0.1 + 0.2 = 0.30000000000000004`).
- Minor units: COP is rounded to whole pesos for allocations and display, USD to cents.
- Quantities keep up to 10 decimals (fractional shares, crypto).

### 9.2 Distribution (sum of parts must equal the whole)

- Split the income by percentage, then round with the **largest-remainder method**: floor every share to the minor unit, then hand the leftover units one by one to the shares with the largest fractional remainders.
- The share not covered by percentages goes to Unassigned.
- **Property:** Σ allocations = income, always (property-tested).

### 9.3 Balances and month view

- `available(budget) = SUM(amount)` over non-voided ledger entries.
- `assignedThisMonth` and `spentThisMonth` filter by `occurred_on` within the month (user timezone).
- `carriedLeftover = max(0, balance at the end of the previous month)`. This drives the tag and the review items.

### 9.4 Savings goal completion

- After any write touching a savings pot: if `balance ≥ target`, the goal is completed and the pot's percentage set to 0, in the same transaction.

### 9.5 Rebalance-with-contribution (never sells)

1. Let `v_i` be the current value of asset `i` at the latest close, `t_i` its target (Σ t_i = 1), and `C` = new USD + existing cash.
2. Compute `T = Σ v_i + C`, the desired value `d_i = t_i·T`, and the gap `g_i = max(0, d_i − v_i)`.
3. If `Σ g_i ≥ C`, then `buy_i = C · g_i / Σ g_i`. Otherwise `buy_i = g_i + (C − Σ g_i) · t_i`.
4. Round down to cents; the remainder stays as cash.
5. Approximate units = `buy_i / price_i`. A toggle switches to "whole units only" for brokers without fractional shares (floor the units, return the remainder to cash).

### 9.6 Positions (average cost)

- **Buy:** `qty += q`, `cost_basis += q·price + fee`.
- **Sell:** `realized = (q·price − fee) − avg_cost·q`, then `cost_basis −= avg_cost·q` and `qty −= q`.
- Selling more than held is a validation error.

### 9.7 Portfolio cash

`cash = Σ deposits − Σ withdrawals − Σ(buys·price + fee) + Σ(sells·price − fee)`

Confirming a contribution or withdrawal that would make cash negative is blocked with a clear message.

### 9.8 Gains and returns (USD)

**Gain (money, average cost)**

- `net_invested = Σ deposits − Σ withdrawals`
- `value = Σ qty·close + cash`
- `gain = value − net_invested`. What the user's money earned, in dollars.
- Per asset: `unrealized = qty·close − cost_basis` (§9.6), with % over `cost_basis`. This is a position metric ("vs. tu costo promedio"), not the portfolio return.

**Return (%): time-weighted (TWR), linked daily**

`gain / net_invested` is not used as a return: every deposit dilutes it (10,000 USD up 10% plus a 10,000 USD deposit today would read 5%). TWR measures how the investments did, independent of when and how much the user deposits. The money effect of that timing is already in `gain`.

- External flows are only confirmed, non-voided deposits and withdrawals (`cash_movement`). Trades and cash stay inside the portfolio: a trade never moves the return, fees lower it.
- `V_d` = portfolio value at the close of day `d` (§9.11). `CF_d` = deposits − withdrawals dated `d`.
- `r_d = V_d / (V_{d−1} + CF_d) − 1`. Flows count at the **start of the day**: contributions are usually bought the same day, so their fees and that day's price move are part of the return.
- If `V_{d−1} + CF_d ≤ 0` (empty portfolio), `r_d = 0`.
- `TWR(a, b] = Π (1 + r_d) − 1` over the days after `a` up to `b` (geometric linking). Periods: month, year to date, since inception. Months compound into the year: `1 + r_year = Π (1 + r_month)`.
- Overall: the same formula on the summed `V_d` and `CF_d` of all portfolios, never an average of portfolio returns.
- Never annualized below one year. Since inception shows the cumulative return, plus the annualized one, `(1 + TWR)^(365 / days) − 1`, once it covers at least 365 days.
- Per-asset return for a period (e.g. the month's top mover): `close_b / close_a − 1`.
- Data: the daily backfill (§5.4) gives a close for every held asset from its first trade. Without a token, values carry the last manual price; a return whose period has a flow on a day valued with a stale price (§5.4 thresholds) is labeled "aproximada".
- Derived on read like everything else. If the daily value series gets slow, materialize it (§8).

### 9.9 COP view and FX decomposition

**Amounts**

- `cop_net` = COP actually paid on deposits − COP received on withdrawals. When the COP side is missing, use `fx_market · usd`.
- `value_cop = value_usd · fx_today`
- `gain_cop = value_cop − cop_net`
- `asset_effect_cop = gain_usd · fx_today`
- `fx_effect_cop = gain_cop − asset_effect_cop` (= `net_invested_usd · fx_today − cop_net`). This includes the bank spread.

**Returns**

- COP return: the same TWR (§9.8) with `V_d_cop = V_d · fx_d` and `CF_d_cop` = COP actually paid or received (fallback `fx_market · usd`). The bank spread shows up as a loss on the deposit day: money that left the pocket and never reached the broker.
- FX effect on the return: `fx_effect% = (1 + twr_cop) / (1 + twr_usd) − 1`, so `1 + twr_cop = (1 + twr_usd) · (1 + fx_effect%)`. It includes the spread.
- The link is multiplicative, not additive: USD +6.2% with an FX effect of −4.0% gives COP +1.95% (not 2.2%).

### 9.10 FX spread per deposit

`spread = (fx_effective − fx_market) / fx_market`

### 9.11 Valuation date

Use the latest close on or before the valuation date. Staleness thresholds are in §5.4.

---

## 10. Security and privacy

**Tenant isolation**

- `user_id` on every user-owned row.
- Every repository method requires `userId`. There is no unscoped "find by id".
- Every repository has an integration test proving user B cannot read or modify user A's data.
- Postgres row-level security can be added later as defense in depth.

**Authentication** (Better Auth)

- Database sessions in `httpOnly`, `Secure`, `SameSite=Lax` cookies.
- Mandatory email verification and rate limiting on auth endpoints, keyed on the real client IP (`CF-Connecting-IP`, §7.6).
- Turnstile (Better Auth captcha plugin) on sign-up, sign-in and password reset, which also protects the sending domain's reputation from bot sign-ups. The CSP must allow `challenges.cloudflare.com`.
- Password hashing with scrypt (Better Auth's default, a memory-hard algorithm like argon2).
- Google OAuth with state/PKCE. Account linking only through verified emails (Google is a trusted provider).

**Third-party secrets**

- AES-256-GCM with a master key from the environment (`DATA_ENCRYPTION_KEY`, 32 bytes) and a `key_version` column for rotation.
- Each ciphertext is bound to its row through GCM additional authenticated data: `AAD = "{user_id}:{provider}"`. A ciphertext copied into another user's row, or into another provider's row, fails to decrypt instead of handing user B the token of user A. The AAD is derived, not stored, and stays the same when a key rotation re-encrypts the value. A unit test proves that decrypting with a different `user_id` or `provider` throws.
- Decrypted only inside server-side adapters at call time.
- Never logged (pino redaction), never returned to the client.
- **The Profit token travels in the URL** (§5.4), so pino's key-based redaction is not enough: it masks known object keys, not text inside a URL or an error message. The Profit adapter keeps the full URL from escaping. It builds requests through one helper, keeps the HTTP client's own request logging off, and rethrows every failure as its own error type whose message and fields carry the URL with `token=***`. Adapter tests assert that neither thrown errors nor log lines contain the token.

**Input and transport**

- Zod validation in every loader and action.
- CSRF defense: SameSite cookies + origin check on mutations.
- Security headers (CSP, HSTS). No sensitive data in URLs.
- Authenticated responses send `Cache-Control: private, no-store`; the edge caches only hashed static assets (§7.6).

**AI privacy:** only aggregated facts are sent to the LLM, with no PII.

**Before opening to other users**

- Account deletion (cascade) and data export.
- A privacy policy compliant with Colombia's data protection law (Ley 1581 de 2012).
- Origin lock with a secret header from Cloudflare (§7.6).

**Backups:** daily, encrypted, off-site in Cloudflare R2, with a restore drill, from Phase 0 (§7.6).

---

## 11. Tech stack

| Concern | Choice | Why |
|---|---|---|
| Language | TypeScript (strict) | One language end to end |
| Runtime / packages | Node 22 LTS+, pnpm 11 | Owner's standard; supply-chain protections (`minimumReleaseAge`, no install scripts) |
| Framework | React Router 8, framework mode (SSR, Vite) | Loaders/actions on web standards; same lineage as Hydrogen and the Shopify app template; v8 is the current major (2026-12) and makes middleware stable |
| UI | Tailwind CSS v4 + shadcn/ui | Accessible primitives, easy light/dark/system theming |
| Database | PostgreSQL 17+ | Exact `NUMERIC`, transactions, constraints |
| ORM / migrations | Drizzle ORM + drizzle-kit | SQL-shaped and typed, with explicit migrations: you learn SQL instead of hiding it |
| Auth | Better Auth | Email/password, verification, reset, Google, rate limiting, Drizzle adapter |
| Email | Resend | Simple API, free tier |
| Validation | Zod | One schema language for forms, actions and AI contracts |
| Money | decimal.js | Exact decimal arithmetic |
| Jobs | pg-boss | Postgres-backed queue with cron and retries; no Redis |
| Market data | Profit.com Data API (adapter) | Best free plan for this use case |
| AI | `@anthropic-ai/sdk` | Claude, BYOK |
| PWA | Web manifest + service worker | Installable, app-shell caching (plugin vs hand-rolled is the builder's call) |
| Tests | Vitest, fast-check, Playwright | Unit / property / integration / E2E |
| Lint / format | Biome + dependency-cruiser | One fast tool; layer rule enforced in CI |
| Logging | pino | Structured JSON, secret redaction |
| Container | Docker (multi-stage, `corepack enable`, `pnpm install --prod --frozen-lockfile`) | One image for web + worker |
| Hosting | Railway (web + worker + Postgres) | Runs a long-lived worker; low cost; owner's existing account |
| Edge / DNS | Cloudflare (free plan): DNS, TLS proxy, Turnstile, Email Routing, R2 | Owner's existing domain; one free provider for the front door, bot protection and off-site backups |
| Local dev | Docker Compose (Postgres) | Parity with production |
| CI | GitHub Actions | Typecheck, lint, dependency rules, tests, build |

Exact versions are pinned at scaffold time (respecting pnpm's `minimumReleaseAge`).

## 12. Hosting and cost (single user)

| Item | Cost |
|---|---|
| Railway Hobby (web + worker + Postgres) | ~US$5/month (usage-based) |
| Resend | Free (3,000 emails/month) |
| Profit Data API | Free (each user's own token) |
| Anthropic API | Paid by each user's key (~US$0.05–0.10 per monthly summary on Opus 5.5) |
| Domain | Already owned (Cloudflare, renewal at cost) |
| Cloudflare (DNS, proxy, Turnstile, Email Routing) | Free |
| Cloudflare R2 (backups) | Free tier (10 GB storage) |

**US$0 fallback:** Vercel Hobby + Neon free + Vercel Cron. Jobs become HTTP-triggered functions with no persistent worker, and Hobby is non-commercial. Kept as an option if cost matters more than the worker model.

## 13. Testing strategy

- **Domain:** test-driven with Vitest. Every rule in §9 has tests, and conservation laws are property-tested with fast-check (allocations sum to income; transfers net to zero; a deposit or withdrawal on a day with no price move leaves the TWR unchanged; monthly TWRs compound to the period TWR).
- **Use cases:** in-memory fakes for ports, plus a fixed `Clock` for month boundaries.
- **Infrastructure:** integration tests against a real Postgres (Docker), including a **cross-tenant isolation test per repository**. The Profit adapter is tested against recorded JSON fixtures, never live in CI.
- **E2E (Playwright):** sign-up + verification, income distribution, contribution two-step, leftover review.
- **CI gates:** typecheck, Biome, dependency-cruiser, unit, integration, build.

## 14. Delivery phases

Each phase ends with something usable and deployed.

| Phase | Content |
|---|---|
| **0. Foundations** | Scaffold (RR7 + TS + Biome + Vitest), Docker Compose Postgres, Drizzle, Better Auth (email + Google + verification + reset), settings with encrypted secrets, app shell + theme, Dockerfile, Railway deploy, CI, Cloudflare (DNS, proxy, Resend records, Turnstile), off-site backups to R2 with a restore drill |
| **1. Finance core** | Budgets, incomes (3 modes), expenses, ledger + derived balances, savings pots/goals + withdrawals, fixed income (auto/confirm), voiding, dashboard v1 |
| **2. Leftovers** | Monthly close job, leftover tags, review items + reminders, transfers, unrecorded adjustments |
| **3. Portfolios** | Asset catalog (Profit search + manual), portfolios, targets, two-step contribution, trades, withdrawals, cash, positions, history |
| **4. Market data & valuation** | Snapshot + backfill jobs, USD/COP, gains and daily-linked TWR in USD/COP, FX decomposition, spread, staleness, call budget |
| **5. Narratives & AI** | Template narratives, `AIProvider` + Claude, monthly summary job, cache, model selection; plug in the optimized prompts |
| **6. Launch readiness** | PWA installability, account deletion/export, privacy policy, error monitoring, origin lock (secret header) |

---

## 15. Decisions made by Claude (please review)

These were not explicitly decided by the owner. Each is a reasoned default that can be changed.

1. Savings goal target = **total pot balance to reach** (not an increment). On completion, the pot's percentage becomes 0.
2. **Unassigned** = budget entries with no budget (`budget_id NULL`). Expenses without a budget come out of it.
3. Fixed income with auto **off** → a pre-filled income to confirm on that day.
4. Percentage changes apply to **future** incomes only.
5. Corrections = **void + re-enter**, never in-place edits.
6. Leftover review re-shown every **14 days** by default (configurable); the first card appears on day 1 of the month.
7. The investment-role budget is preselected as the contribution funding source; "Ninguno" is always available.
8. Contribution suggestion = **rebalance with new money, never sell**, with a whole-units toggle.
9. Gains use **average cost**; returns are **time-weighted (TWR)**, linked daily, in USD and COP (§9.8, §9.9). Money-weighted (XIRR) comes later. *Changed by the owner on 2026-12-01 (was simple % over net invested).*
10. Negative portfolio cash is **blocked**.
11. Default AI model `claude-opus-5-5`, user-selectable cheaper models.
12. Manual refresh throttle: 15 minutes per asset, hard stop at 90 Profit calls/day per user.
13. Hosting on **Railway (~US$5/month)** behind the owner's **Cloudflare** domain (proxied, TLS "Full", as Railway requires behind the proxy), with the US$0 Vercel fallback documented.
14. **Biome** instead of ESLint + Prettier; **pg-boss** instead of Redis-based queues.
15. Product UI in Spanish; repository docs and code in English.
16. Timezone setting (default `America/Bogota`) added, because month boundaries depend on it.
17. Overspending allowed (negative budget balance, shown in red); negative balances never create leftover reviews.
18. Fixed incomes use the "All" distribution mode; voiding an income voids its allocations.
19. Without a Profit token, the COP view uses a manual USD/COP rate or the last deposit's effective rate.
20. Dashboard is narrative-first: one sentence, pending cards, budget/pot/portfolio cards, no tables.
21. The edge caches **only hashed static assets**; authenticated responses are `private, no-store`.
22. **Turnstile** on auth forms from Phase 0, because sign-up is public as soon as the app is deployed.
23. **Daily encrypted off-site backups to R2 from Phase 0** (when real data starts arriving), not at launch readiness.
24. **React Router 8** instead of 7: it is the current major at scaffold time (2026-12), same framework mode, and its stable middleware carries the security headers and the origin check.

## 16. Open items

- **Prompt workstream integration** (Phase 5): agree on the `PromptModule` contract (§7.4), the narrative input schemas, and where the other agent's prompts and evals live in this repo.
- **Market data licensing before a public launch:** a shared price cache filled with one user's key and shown to others may count as redistribution under Profit's personal-use terms. Options: per-user fetching, or a commercial data plan. Decide before opening to other users.
- **Verify Profit specifics with a real token** (short spike at the start of Phase 3): ticker formats for US stocks/ETFs and crypto, the USD/COP pair symbol, quote freshness, whether batch quotes exist, and whether the token can be sent in a header instead of the query string (if so, the adapter uses the header).

## 17. Left to the builder

Exact library versions; UI component design and copy; index design beyond the `user_id` rule; exact job times; the PWA plugin vs hand-rolled service worker; file-level naming inside each layer; the backup scheduling mechanism.
