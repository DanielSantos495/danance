# danance Phase 1 — Finance Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner can manage percentage budgets and savings pots, register incomes in three modes, record expenses, withdraw from pots, void and correct mistakes, have the fixed income registered (automatically or with one tap), and see it all on a narrative-first dashboard.

**Architecture:** Pure finance rules in `src/domain/finance` and `src/domain/time`. Use cases in `src/application/finance` own every write through one `FinanceUnitOfWork` port: a Postgres transaction holding a per-user advisory lock. The ledger is append-only and every balance is a `SUM` over non-voided rows. A new pg-boss worker process, built from the same image, runs the hourly fixed-income job.

**Tech Stack:** Phase 0's stack, plus `pg-boss` (jobs) and `fast-check` (property tests, dev only).

**Spec:** `docs/superpowers/specs/2026-11-29-danance-design.md`. This plan implements the Phase 1 row of §14: §5.2 (budgets, incomes, expenses, savings goals, corrections, history; **not** leftovers or transfers, which are Phase 2), §5.6 items 1–4, §6.1, §7.5 `income.fixed`, §8 (`budget`, `savings_goal`, `income`, `ledger_entry`), §9.1–9.4 and §15 decisions 1–5, 16–18.

## Global Constraints

Everything in Phase 0's Global Constraints still holds, notably:
- pnpm only.
- `const`/`let` only.
- English code, Spanish UI strings in `app/i18n/es.ts`.
- `learning-comments` on new code.
- Zod in every loader and action.
- `user_id` on every user-owned table, with an index that starts with it.
- UUIDv7 ids generated in the app.
- Never stage `evals/`.

Phase 1 adds:

- **Branch:** `phase-1-finance-core`. Every task ends at a checkpoint: `git commit -s` with the suggested Conventional Commit message, no AI attribution.
- **Money:**
  - `decimal.js` everywhere. Money columns `NUMERIC(20,4)`, percentages `NUMERIC(5,2)`.
  - Amounts must be whole minor units: COP whole pesos, USD cents. An amount with more decimals is rejected, never rounded silently.
- **Percentages:**
  - Each is from 0 to 100 with at most 2 decimals.
  - The sum over active budgets is ≤ 100; the remainder is Unassigned (*Sin asignar*).
- **Dates:**
  - Accounting dates are `DATE` strings (`IsoDate`, `YYYY-MM-DD`) in the user's timezone, from `user_settings.timezone`.
  - "Today" always comes from the injected `Clock` plus that timezone, never `new Date()` inside domain or application code.
  - Incomes, expenses and withdrawals cannot be dated after today.
- **Ledger:**
  - Append-only. Corrections are void plus re-enter. Voided rows keep `voided_at` and `void_reason` and are excluded from every sum.
  - Signs:
    - Positive: `allocation`, `transfer_in`, `portfolio_return`.
    - Negative: `expense`, `transfer_out`, `savings_withdrawal`, `unrecorded_adjustment`, `investment_funding`.
  - A CHECK constraint enforces the signs.
- **Writes:** every finance write goes through `FinanceUnitOfWork.write(userId, work)`, which runs in one transaction under `pg_advisory_xact_lock` for that user.
- **Jobs:** idempotent, and thin: a handler calls one use case.

## Decisions for this phase (owner: please review)

Defaults chosen where the spec is silent:

1. Base currency is **locked** once the user has any ledger entry. Changing it later would mix currencies in one sum.
2. The investment role is allowed only on `spending` budgets.
3. A `savings` budget gets its percentage whether or not it has an active goal. A goal's target must be **above** the pot's current balance.
4. Expenses come from `spending` budgets or Unassigned. Pots lose money only through withdrawals, which cannot exceed the pot balance. Pots never go negative; spending budgets may.
5. Archiving a budget requires a zero balance. An archived budget can be unarchived; it comes back at 0%.
6. Voiding an income or an expense that touches an archived budget is refused, with "reactívalo primero". Without this rule, archived budgets could hold hidden negative balances.
7. A goal completed by an income **stays completed** if that income is voided later. History is never rewritten.
8. Fixed income:
   - The idempotency key is the table `fixed_income_period (user_id, period)`.
   - With auto on, the hourly job registers the income from 06:00 local time on the due day, catching up for 2 more days. The due day is clamped to the month's last day, so day 31 in February means the 28th or 29th.
   - In every other case, including auto on but a missed window, the dashboard shows a card to confirm or skip.
   - Once a period has a row it is never registered again, even if that income is voided.
9. A completed goal stays as a pending dashboard card until the user acknowledges it. This adds one column, `savings_goal.acknowledged_at`, which is not in spec §8.
10. Withdrawing to a destination budget writes `savings_withdrawal` (−) on the pot and `transfer_in` (+) on the destination, linked by `transfer_group_id`.
11. The worker is a second Railway service, `worker`, running the same image with `node build/worker/worker.js`. It costs roughly US$0.5–1 per month on Hobby.
12. Pages:
    - `/` dashboard
    - `/ingresos`
    - `/gastos`
    - `/presupuestos`
    - `/ahorros`
    - `/ajustes`

    History pages take `?mes=YYYY-MM`.

## Review Focus

1. **Base currency changed after data exists.** Expected: the settings save is refused with a field error, and balances never mix COP and USD. Test: `refuses to change base currency once the ledger has entries` (Task 6).
2. **Two tabs racing.** Two `createBudget` calls at 60% each, sent at the same moment. Expected: one succeeds and one fails with `total_over_100`; the sum never passes 100. Test: `serializes concurrent budget writes per user` (Task 5).
3. **Fixed income edge cases.** The job runs twice. The user voids the auto income. The user sets up fixed income after the day has passed. Expected:
   - One registration per period.
   - Never re-registered after a void.
   - A confirm card, not a surprise income.

   Tests: `registers once when the job runs twice`, `does not re-register a voided fixed income`, `shows a confirm card when the auto window was missed` (Task 9).
4. **Month boundary near midnight.** At 2026-12-01T03:00Z it is still 2026-11-30 in Bogotá. Expected: the "today" default and the month view use 2026-11-30. Also, day 31 in February resolves to the month's last day. Tests: `todayIn uses the user's timezone`, `fixedIncomeDate clamps to the last day` (Task 1).
5. **Odd amounts.** An income of 1.000.001 at 50/30/20 must allocate exactly 500.001 / 300.000 / 200.000. An amount of 0,5 COP is rejected. A huge amount past `NUMERIC(20,4)` is rejected. Tests: `hands leftover units to the largest remainders`, `rejects fractions of the minor unit` (Tasks 1–2).

## File map (new or changed in Phase 1)

```
src/domain/time/calendar.ts            # IsoDate, Period, todayIn, ranges, clamping
src/domain/money/money.ts              # minor units, amount validation, MAX_AMOUNT
src/domain/finance/{budgets,distribution,income,ledger,savings,fixed-income,overview}.ts
src/ports/{clock,id-generator,finance-unit-of-work}.ts
src/ports/repositories/{budget,savings-goal,income,ledger,fixed-income-period}-repository.ts
src/application/finance/{budget,income,expense,savings,fixed-income,overview}-use-cases.ts
src/application/finance/{errors,goal-completion,user-calendar}.ts
src/infra/db/schema/finance.ts + migration 0002
src/infra/db/repositories/drizzle-finance-*.ts, drizzle-finance-unit-of-work.ts
src/infra/time/system-clock.ts
src/jobs/{worker,fixed-income-job}.ts, src/composition/job-container.ts
vite.worker.config.ts
app/routes/{home,incomes,expenses,budgets,savings}.tsx
app/lib/forms/{income,expense,budget,goal,withdrawal}-form.ts, app/lib/format-money.ts
app/components/finance/*.tsx
tests/fakes/{in-memory-finance,fixed-clock,sequential-ids}.ts
tests/e2e/finance.spec.ts
```

---

### Task 1: Calendar and money primitives

**Files:**
- Create: `src/domain/time/calendar.ts`, `src/domain/money/money.ts`, with their `.test.ts` files.
- Modify: `src/domain/settings/settings.ts`, to import `MAX_AMOUNT` from `money.ts` instead of its own `AMOUNT_LIMIT`.
- Modify: `package.json`, adding `fast-check` as a dev dependency (run `supply-chain-risk-auditor` first).

**Interfaces (produces):**
- Branded types:
  - `type IsoDate = string & { readonly __brand: "IsoDate" }`
  - `type Period = string & { readonly __brand: "Period" }` (`YYYY-MM`)
- `parseIsoDate(text: string): IsoDate | null`. Rejects impossible dates such as `2026-02-30`.
- `parsePeriod(text: string): Period | null`
- `todayIn(timezone: string, now: Date): IsoDate`
- `localHourIn(timezone: string, now: Date): number`
- `periodOf(date: IsoDate): Period`
- `previousPeriod(p: Period): Period`
- `periodRange(p: Period): { from: IsoDate; to: IsoDate }`. Both ends inclusive.
- `daysInPeriod(p: Period): number`
- `addDays(date: IsoDate, days: number): IsoDate`
- `fixedIncomeDate(p: Period, day: number): IsoDate`
- `MINOR_DECIMALS: Record<BaseCurrency, number> = { COP: 0, USD: 2 }`
- `MAX_AMOUNT = new Decimal(10).pow(16)`
- `type AmountIssue = "not_positive" | "too_many_decimals" | "too_large"`
- `validateAmount(amount: Decimal, currency: BaseCurrency): AmountIssue | null`

- [x] **Step 1: Write the failing tests.**
  - `todayIn uses the user's timezone`: `todayIn("America/Bogota", new Date("2026-12-01T03:00:00Z")) === "2026-11-30"`.
  - `fixedIncomeDate clamps to the last day`:
    - `(2027-02, 31)` → `"2027-02-28"`
    - `(2028-02, 31)` → `"2028-02-29"`
    - `(2026-12, 15)` → `"2026-12-15"`
  - `periodRange covers the whole month`: `2026-11` → `{ from: "2026-11-01", to: "2026-11-30" }`.
  - `previousPeriod crosses the year`: `2027-01` → `2026-12`.
  - `parseIsoDate rejects impossible dates`: `2026-02-30` → null; `2026-13-01` → null.
  - `rejects fractions of the minor unit`:
    - `validateAmount(new Decimal("0.5"), "COP") === "too_many_decimals"`
    - `validateAmount(new Decimal("10.25"), "USD") === null`
    - `validateAmount(new Decimal("10.255"), "USD") === "too_many_decimals"`
  - `rejects zero, negative and oversized amounts`: `0` and `-1` → `"not_positive"`; `MAX_AMOUNT` → `"too_large"`.
- [x] **Step 2: Run** `pnpm vitest run src/domain/time src/domain/money`. Expected: FAIL, because the modules don't exist yet.
- [x] **Step 3: Implement both modules.**
  - Date math works on UTC calendar fields (`Date.UTC`), so the host timezone never leaks in.
  - `todayIn` and `localHourIn` use `Intl.DateTimeFormat(..., { timeZone })` `formatToParts`.
- [x] **Step 4: Run** the same tests, then `pnpm test:unit`. Expected: PASS, and the settings tests stay green.
- [x] **Step 5: Checkpoint.** `feat(domain): add calendar and money primitives`

### Task 2: Income distribution (largest remainder)

**Files:**
- Create: `src/domain/finance/distribution.ts`, `src/domain/finance/income.ts`, `src/domain/finance/distribution.test.ts`

**Interfaces:**
- Consumes: `MINOR_DECIMALS` (Task 1).
- Produces:
  - `DISTRIBUTION_MODES = ["all", "single", "none"] as const`
  - `INCOME_SOURCES = ["manual", "fixed_auto", "fixed_confirmed"] as const`
  - `type Income = { id; amount: Decimal; currency: BaseCurrency; receivedOn: IsoDate; source; distributionMode; targetBudgetId: string | null; note: string; voidedAt: Date | null; voidReason: string | null }`
  - `type Allocation = { budgetId: string | null; amount: Decimal }`. `null` means Unassigned.
  - `distributeIncome(input: { amount: Decimal; currency: BaseCurrency; mode: DistributionMode; budgets: { id: string; percentage: Decimal }[]; targetBudgetId: string | null }): Allocation[]`

**Algorithm** (the tests don't fully determine it, so it is fixed here):
- Mode `single` → `[{ budgetId: target, amount }]`. Mode `none` → `[{ budgetId: null, amount }]`.
- Mode `all`:
  1. Participants are the budgets in input order, then Unassigned with `100 − Σ%` when that is > 0.
  2. Each exact share is `amount × pct / 100`. Floor it to `MINOR_DECIMALS` and record its fractional remainder in minor units.
  3. Hand the missing units, one at a time, to the shares with the largest remainders. Ties go to the earlier participant.
  4. Drop zero shares from the result.

- [x] **Step 1: Write the failing tests.**
  - `hands leftover units to the largest remainders`: 1.000.001 COP split 50/30 → `[500001, 300000, null: 200000]`.
  - `sends everything to Unassigned when no budgets exist`.
  - `single and none modes`.
  - `rounds USD to cents`: 100.00 split three ways at 33.33 each → `[33.34, 33.33, 33.33, null: 0.00 dropped]`. Σ = 100.
  - Property `allocations always sum to the income` (fast-check):
    - Inputs: random whole-unit amounts from 1 to 10¹², and up to 8 percentages with 2 decimals each, whose sum is ≤ 100.
    - Checks: Σ equals the amount exactly; every share is ≥ 0; every share is within one minor unit of its exact value.
- [x] **Step 2: Run** `pnpm vitest run src/domain/finance/distribution.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement** `distributeIncome` as described above.
- [x] **Step 4: Run** the tests again. Expected: PASS.
- [x] **Step 5: Checkpoint.** `feat(domain): distribute incomes with largest-remainder rounding`

### Task 3: Budget, ledger, savings and fixed-income rules

**Files:**
- Create in `src/domain/finance/`: `budgets.ts`, `ledger.ts`, `savings.ts`, `fixed-income.ts`, `overview.ts`, each with a `.test.ts`.

**Interfaces (produces):**
- **`budgets.ts`:**
  - `BUDGET_KINDS = ["spending","savings"]`, `BUDGET_ROLES = ["investment"]`, `BUDGET_STATUSES = ["active","archived"]`
  - `type Budget = { id; name; kind; percentage: Decimal; role: BudgetRole | null; status; sortOrder: number }`
  - `type BudgetDraft = { name: string; kind; percentage: Decimal; role: BudgetRole | null }`
  - `validateBudgetDraft(draft, otherActive: Budget[]): BudgetIssue[]`
    - Codes: `name_required`, `name_too_long` (over 40 characters after trim), `name_taken` (case-insensitive among active), `percentage_out_of_range`, `percentage_precision`, `total_over_100`, `role_taken`, `role_requires_spending`.
  - `unassignedPercentage(active: Budget[]): Decimal`
- **`ledger.ts`:**
  - `LEDGER_ENTRY_TYPES`, all 8 types from spec §8.
  - `ENTRY_SIGN: Record<LedgerEntryType, 1 | -1>`
  - `type LedgerEntry = { id; budgetId: string | null; type; amount: Decimal; currency; occurredOn: IsoDate; incomeId: string | null; transferGroupId: string | null; note: string; voidedAt: Date | null; voidReason: string | null }`
  - `type BudgetMonth = { budgetId: string | null; available: Decimal; assigned: Decimal; spent: Decimal }`
    - `assigned` is the sum of this month's `allocation` and `transfer_in`.
    - `spent` is the absolute value of this month's `expense` entries.
- **`savings.ts`:**
  - `SAVINGS_GOAL_STATUSES`
  - `type SavingsGoal = { id; budgetId; targetAmount: Decimal; status; completedAt: Date | null; acknowledgedAt: Date | null }`
  - `isGoalReached(balance, target): boolean`. True when `balance ≥ target`.
  - `validateGoalTarget(target, currency, balance): AmountIssue | "not_above_balance" | null`
  - `validateWithdrawal(amount, currency, balance): AmountIssue | "exceeds_balance" | null`
  - `goalProgressPct(balance, target): number`. An integer from 0 to 100, floored.
- **`fixed-income.ts`:**
  - `type FixedIncomeConfig = { amount: Decimal; day: number; auto: boolean } | null`
  - `fixedIncomeStatus({ config, today, localHour, handled }): { kind: "not_configured" } | { kind: "not_due" | "handled" | "auto_pending" | "confirm"; period: Period; date: IsoDate }`
    - `auto_pending`: auto is on, today is within `[date, date+2]`, and the period is not handled.
    - `confirm`: today ≥ date, the period is not handled, and we are not in the auto window.
  - `shouldAutoRegister(status, today, localHour): boolean`. True for `auto_pending` and (`today > date` or `localHour ≥ 6`).
- **`overview.ts`:**
  - `monthPace({ today, assigned, spent }): { monthPct: number; spentPct: number | null }`. Integers; `spentPct` is null when `assigned` is 0. `assigned` and `spent` are this month's totals over spending budgets plus Unassigned; pots are left out, because saving is not spending.
  - `type MonthSentence = { kind: "no_income" } | { kind: "on_track" | "ahead"; monthPct; spentPct }`. `ahead` means `spentPct > monthPct + 10`.

- [x] **Step 1: Write the failing tests.** At least one per issue code and status kind, plus:
  - `total_over_100 counts only other active budgets`: editing a 50% budget to 60% with others at 40% is OK; with others at 45% it fails.
  - `a missed auto window becomes confirm`: day 10, today the 13th, auto on → `confirm`.
  - `auto waits until 06:00 on the due day`: today = date, `localHour` 5 → `shouldAutoRegister` is false; at 6 it is true.
  - `goal reached at exactly the target`.
  - `withdrawal cannot exceed the pot`.
- [x] **Step 2: Run** `pnpm vitest run src/domain/finance`. Expected: FAIL.
- [x] **Step 3: Implement** the five modules. All pure: no `Date.now()`, no I/O.
- [x] **Step 4: Run** the tests again. Expected: PASS.
- [x] **Step 5: Checkpoint.** `feat(domain): add budget, ledger, savings and fixed-income rules`

### Task 4: Finance schema and migration

**Files:**
- Create: `src/infra/db/schema/finance.ts`, plus the migration `src/infra/db/migrations/0002_*.sql` generated by `pnpm db:generate`.
- Modify: `src/infra/db/schema/index.ts`
- Test: `src/infra/db/schema/finance-constraints.int.test.ts`

**Tables.** Follow spec §8 plus decisions 8–9. Ids are `uuid`; `user_id` is a `text` FK to `user.id` `ON DELETE CASCADE`. Enum-like columns use CHECK with `inList`, as in `settings.ts`.
- **`budget`:**
  - Columns: `id`, `user_id`, `name`, `kind`, `percentage NUMERIC(5,2)`, `role` (nullable), `status`, `sort_order int`, `created_at`.
  - Partial unique index `(user_id) WHERE role='investment' AND status='active'`.
  - Index `(user_id, status, sort_order)`.
- **`savings_goal`:**
  - Columns: `id`, `user_id`, `budget_id` (FK), `target_amount`, `status`, `created_at`, `completed_at`, `acknowledged_at`.
  - Partial unique index `(budget_id) WHERE status='active'`.
  - Index `(user_id, status)`.
- **`income`:**
  - Columns: `id`, `user_id`, `amount`, `currency`, `received_on date`, `source`, `distribution_mode`, `target_budget_id` (nullable FK), `note`, `created_at`, `voided_at`, `void_reason`.
  - CHECK: `target_budget_id IS NOT NULL` if and only if `distribution_mode = 'single'`.
  - Index `(user_id, received_on)`.
- **`ledger_entry`:**
  - Columns: `id`, `user_id`, `budget_id` (nullable FK), `type`, `amount`, `currency`, `occurred_on date`, `income_id` (nullable FK), `transfer_group_id uuid` (nullable), `note`, `created_at`, `voided_at`, `void_reason`.
  - Sign CHECK per the Global Constraints.
  - Indexes `(user_id, budget_id)`, `(user_id, occurred_on)` and `(user_id, income_id)`.
  - `cash_movement_id` arrives in Phase 3.
- **`fixed_income_period`:**
  - Columns: PK `(user_id, period)`, `status` (`registered` | `skipped`), `income_id` (nullable FK), `created_at`.

- [x] **Step 1: Write the failing integration tests.** Each insertion goes straight through Drizzle:
  - `rejects a positive expense`
  - `rejects a second active investment budget`
  - `rejects a second active goal on one pot`
  - `rejects a single-mode income without a target`
  - `rejects a duplicate fixed-income period`
- [x] **Step 2: Run** `pnpm test:integration -- finance-constraints`. Expected: FAIL, because the tables don't exist.
- [x] **Step 3: Implement** the schema, then run `pnpm db:generate`. Read the generated SQL before keeping it.
- [x] **Step 4: Run** `pnpm test:integration`. Expected: PASS, and Phase 0's integration tests stay green.
- [x] **Step 5: Checkpoint.** `feat(db): add budget, savings goal, income and ledger tables`

### Task 5: Ports, repositories and the unit of work

**Files:**
- Create the ports:
  - `src/ports/clock.ts`, `src/ports/id-generator.ts`, `src/ports/finance-unit-of-work.ts`
  - `src/ports/repositories/{budget,savings-goal,income,ledger,fixed-income-period}-repository.ts`
- Create the adapters:
  - `src/infra/time/system-clock.ts`
  - `src/infra/db/repositories/drizzle-finance-repositories.ts`
  - `src/infra/db/repositories/drizzle-finance-unit-of-work.ts`
- Create the fakes: `tests/fakes/in-memory-finance.ts`, `tests/fakes/fixed-clock.ts`, `tests/fakes/sequential-ids.ts`
- Test: `src/infra/db/repositories/finance-repositories.int.test.ts`

**Interfaces (produces).** Every method takes `userId` first.
- `interface Clock { now(): Date }`
- `type IdGenerator = () => string`
- `interface FinanceRepositories { budgets; goals; incomes; ledger; fixedIncomePeriods }`
- `interface FinanceUnitOfWork { write<T>(userId: string, work: (repos: FinanceRepositories) => Promise<T>): Promise<T>; read: FinanceRepositories }`
- `BudgetRepository`:
  - `listActive(userId)`: sorted by `sortOrder`, then `id`.
  - `listAll(userId)`, `find(userId, id)`, `insert(userId, budget)`, `update(userId, budget)`.
- `SavingsGoalRepository`: `findActive(userId, budgetId)`, `find(userId, id)`, `listPendingAcknowledgement(userId)`, `insert`, `update`.
- `IncomeRepository`:
  - `insert`, `find(userId, id)`, `markVoided(userId, id, reason, at)`.
  - `listBetween(userId, from, to)`: includes voided rows, newest first.
  - `monthlyTotals(userId, fromPeriod, toPeriod): { period; total: Decimal }[]`.
- `LedgerRepository`:
  - `append(userId, entries)`, `find(userId, id)`.
  - `voidByIncome(userId, incomeId, reason, at)`, `voidById(...)`, `voidByTransferGroup(...)`.
  - `balances(userId): Map<string | null, Decimal>`
  - `monthTotals(userId, from, to): BudgetMonth[]`
  - `listExpenses(userId, { from, to, budgetId?: string | null })`
  - `hasAny(userId): Promise<boolean>`
- `FixedIncomePeriodRepository`:
  - `find(userId, period)`
  - `insert(userId, row): Promise<boolean>`: false when it already existed (`ON CONFLICT DO NOTHING`).

**Implementation notes:**
- `write` is `db.transaction(tx => { SELECT pg_advisory_xact_lock(hashtextextended(userId, 0)); return work(reposFor(tx)) })`.
- Repositories accept `Db` or a transaction.
- Sums use SQL `SUM(amount) FILTER (WHERE voided_at IS NULL)` and are mapped to `Decimal` from the `NUMERIC` string.
- The in-memory fake implements the same contracts over arrays. `write` snapshots its state with `structuredClone` (rebuilding the `Decimal`s) and restores it when `work` throws, so fakes roll back like Postgres.

- [x] **Step 1: Write the failing integration tests.**
  - `isolates every finance repository by user`: user B's `find`, `balances`, `listBetween`, `listExpenses` and `voidById` never see or change user A's rows.
  - `balances ignore voided entries`.
  - `monthTotals respects the period range`: an entry on 2026-11-30 is excluded from 2026-12.
  - `rolls back the whole write on error`.
  - `serializes concurrent budget writes per user`: two `write` calls each read the active total and insert 60% if it fits. Run them with `Promise.all`; exactly one insert lands.
- [x] **Step 2: Run** `pnpm test:integration -- finance-repositories`. Expected: FAIL.
- [x] **Step 3: Implement** the ports, adapters and fakes.
- [x] **Step 4: Run** `pnpm test:integration`, `pnpm deps:check` and `pnpm typecheck`. Expected: all green.
- [x] **Step 5: Checkpoint.** `feat(finance): add finance repositories with a per-user unit of work`

### Task 6: Budget use cases and the base-currency lock

**Files:**
- Create: `src/application/finance/errors.ts`, `src/application/finance/user-calendar.ts`, `src/application/finance/budget-use-cases.ts` (+ `.test.ts`)
- Modify: `src/application/settings/settings-use-cases.ts` (+ test), `src/domain/settings/settings.ts`. `SettingsIssue["code"]` gains `"locked"`.

**Interfaces (produces):**
- Errors:
  - `InvalidInputError<C extends string>(issues: { field: string; code: C }[])`
  - `NotFoundError`
  - `BudgetNotEmptyError`
  - `ArchivedBudgetError`
- `userCalendar(settings: UserSettingsRepository, clock: Clock, userId): Promise<{ currency: BaseCurrency; timezone: string; today: IsoDate; localHour: number }>`
- `createBudgetUseCases({ uow, settings, clock, newId })` returns:
  - `list(userId)` → `{ budgets: (Budget & { available: Decimal })[]; unassignedPct: Decimal }`
  - `create(userId, draft): Budget`. The new budget's `sortOrder` is the current max + 1.
  - `update(userId, id, draft): Budget`. The kind can't change once the budget has entries.
  - `archive(userId, id)`. Requires a zero balance. Archiving a pot cancels its active goal.
  - `unarchive(userId, id)`. Comes back at 0%; the name must not clash with an active budget.

- [x] **Step 1: Write the failing tests** (fakes and a fixed clock):
  - `creates budgets until the total reaches 100`
  - `rejects a draft that pushes the total past 100`
  - `refuses to archive a budget with money`
  - `archiving a pot cancels its active goal`
  - `unarchive restores at 0%`
  - `refuses to change base currency once the ledger has entries`: `updateSettings` with `baseCurrency: "USD"` after one allocation throws `InvalidSettingsError` with `{ field: "baseCurrency", code: "locked" }`. The same change succeeds with an empty ledger.
- [x] **Step 2: Run** `pnpm vitest run src/application`. Expected: FAIL.
- [x] **Step 3: Implement.** `settings-use-cases` gets a new dependency, `ledger: Pick<LedgerRepository, "hasAny">`. Wire it in `src/composition/container.ts`.
- [x] **Step 4: Run** `pnpm test:unit` and `pnpm typecheck`. Expected: PASS.
- [x] **Step 5: Checkpoint.** `feat(finance): add budget use cases and lock base currency`

### Task 7: Incomes and goal completion

**Files:**
- Create: `src/application/finance/goal-completion.ts`, `src/application/finance/income-use-cases.ts` (+ `.test.ts`)

**Interfaces:**
- Consumes: `distributeIncome` (Task 2), `isGoalReached` (Task 3), the unit of work (Task 5).
- Produces:
  - `completeReachedGoals(repos, userId, budgetIds: (string | null)[], now: Date): Promise<SavingsGoal[]>`
    - For each pot among `budgetIds` with an active goal: if its balance reaches the target, set the goal to `completed` and the pot's `percentage` to 0.
    - Runs inside the caller's `write`.
  - `type IncomeInput = { amount: Decimal; receivedOn: IsoDate; note: string; mode: DistributionMode; targetBudgetId: string | null }`
  - `createIncomeUseCases({ uow, settings, clock, newId })` returns:
    - `register(userId, input, source = "manual"): Income`
    - `void(userId, id, reason: string | null)`
    - `correct(userId, id, input): Income`. Void plus register in one `write`.
    - `listMonth(userId, period)` → `{ incomes: (Income & { allocations: Allocation[] })[]; total: Decimal }`
    - `monthlyTotals(userId, months = 12)`
    - `registerInTx(repos, userId, input, source, cal)`: shared with Task 9 so fixed incomes reuse one path.

- [x] **Step 1: Write the failing tests:**
  - `register all-mode writes one allocation per share and one income`
  - `single mode requires an active budget`
  - `rejects a future date`. The date comes from the user's timezone.
  - `rejects fractions of the minor unit`
  - `completes a goal the income reaches and sets the pot to 0%`
  - `void removes the income's allocations from balances`
  - `voiding keeps a completed goal completed`
  - `refuses to void an income touching an archived budget`
  - `correct replaces the income atomically`: if the new input is invalid, the original stays unvoided.
  - `percentage changes affect only future incomes`
- [x] **Step 2: Run** `pnpm vitest run src/application/finance/income-use-cases.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement.** Allocation entries use `type: "allocation"`, `occurredOn: receivedOn` and `incomeId`.
- [x] **Step 4: Run** the tests again. Expected: PASS.
- [x] **Step 5: Checkpoint.** `feat(finance): register, void and correct incomes`

### Task 8: Expenses and savings pots

**Files:**
- Create: `src/application/finance/expense-use-cases.ts`, `src/application/finance/savings-use-cases.ts` (+ tests)

**Interfaces (produces):**
- `createExpenseUseCases({ uow, settings, clock, newId })` returns:
  - `record(userId, { amount, spentOn, budgetId: string | null, note }): LedgerEntry`. The budget must be an active `spending` budget, or null for Unassigned.
  - `void(userId, id, reason)`
  - `correct(userId, id, input)`
  - `listMonth(userId, period, budgetId?: string | null)` → `{ expenses; totalsByBudget: { budgetId: string | null; total: Decimal }[] }`
- `createSavingsUseCases({ uow, settings, clock, newId })` returns:
  - `list(userId)` → pots, each with `balance`, `activeGoal`, `progressPct` and its completed goals.
  - `createGoal(userId, { budgetId, target, percentage })`: sets the pot's percentage after validating the 100% total.
  - `acknowledgeGoal(userId, goalId)`
  - `withdraw(userId, { budgetId, amount, occurredOn, note, destinationBudgetId: string | null })`
  - `voidWithdrawal(userId, entryId, reason)`: voids the whole transfer group.

- [x] **Step 1: Write the failing tests:**
  - `overspending is allowed and shows a negative balance`
  - `expenses cannot come from a pot`
  - `goal target must be above the current balance`
  - `withdraw to a destination nets to zero`. A fast-check property: for any valid amount, Σ over both entries is 0.
  - `withdrawal cannot exceed the pot`
  - `withdrawing into another pot can complete that pot's goal`
  - `void withdrawal restores both balances`
- [x] **Step 2: Run** `pnpm vitest run src/application/finance`. Expected: FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run** the tests again. Expected: PASS.
- [x] **Step 5: Checkpoint.** `feat(finance): add expenses and savings pot withdrawals`

### Task 9: Fixed income and the overview read model

**Files:**
- Create: `src/application/finance/fixed-income-use-cases.ts`, `src/application/finance/overview-use-cases.ts` (+ tests)
- Modify: `UserSettingsRepository`, its Drizzle adapter and its fake, adding `listUsersWithAutoFixedIncome(): Promise<{ userId: string; settings: UserSettings }[]>`. This is the one cross-user read, used only by the job; everything after it is scoped by `userId`.

**Interfaces (produces):**
- `createFixedIncomeUseCases({ uow, settings, clock, newId, incomes })` returns:
  - `confirm(userId, { period, amount, receivedOn })`: registers with source `fixed_confirmed` and mode `all`, and inserts the period row as `registered`.
  - `skip(userId, period)`: inserts the period row as `skipped`.
  - `registerDueAutoIncomes(): Promise<{ registered: number }>`
    - For each auto user: compute `fixedIncomeStatus`, then `shouldAutoRegister`.
    - Inside one `write`: insert the period row first. If it already existed, stop. Otherwise register the income (`fixed_auto`, mode `all`) and link `income_id`.
    - A failure for one user is logged and skipped; it never stops the other users.
- `createOverviewUseCases({ uow, settings, clock })` returns `get(userId): Overview`:
  - `today`, `period`, `currency`
  - `sentence: MonthSentence`
  - `unassigned: BudgetMonth`
  - `budgets: (Budget & BudgetMonth)[]`: active spending budgets.
  - `pots: { budget; balance; goal; progressPct }[]`
  - `pending: ({ kind: "fixed_income"; period; date; amount } | { kind: "goal_completed"; goalId; budgetName; target })[]`
  - `hasBudgets: boolean`

- [x] **Step 1: Write the failing tests:**
  - `registers once when the job runs twice`
  - `does not re-register a voided fixed income`
  - `shows a confirm card when the auto window was missed`
  - `confirm card disappears after confirm or skip`
  - `auto registration waits until 06:00 local time`
  - `one user's failure does not stop the others`
  - `overview sentence is no_income before any income this month`
  - `overview lists a completed goal until acknowledged`
- [x] **Step 2: Run** `pnpm vitest run src/application/finance`. Expected: FAIL.
- [x] **Step 3: Implement.** Then add `budgets`, `incomes`, `expenses`, `savings`, `fixedIncome` and `overview` to the `Container`.
- [x] **Step 4: Run** `pnpm test:unit`, `pnpm typecheck` and `pnpm deps:check`. Expected: green.
- [x] **Step 5: Checkpoint.** `feat(finance): add fixed income and the dashboard read model`

### Task 10: Worker process with pg-boss

**Files:**
- Create: `src/jobs/worker.ts`, `src/jobs/fixed-income-job.ts`, `src/composition/job-container.ts`, `vite.worker.config.ts`
- Test: `src/jobs/worker.int.test.ts`
- Modify:
  - `package.json`: add the dependency `pg-boss` after `supply-chain-risk-auditor`, and change the `build` script to `react-router build && vite build --config vite.worker.config.ts`.
  - `.dependency-cruiser.cjs`: `pg-boss` may be imported only from `src/jobs/`, and `src/jobs/` may import only `src/application`, `src/composition` and `pg-boss`.
  - `Dockerfile`: a comment that `build/worker` ships inside `build/`.
  - `docs/ops/runbook.md`: new section "Railway worker service".

**Interfaces:**
- Consumes: `fixedIncome.registerDueAutoIncomes` (Task 9).
- Produces:
  - `startWorker({ databaseUrl, logger, handlers }): Promise<{ stop(): Promise<void> }>`
    - Creates `PgBoss`, starts it, then calls `createQueue("income.fixed")` and `schedule("income.fixed", "5 * * * *", null, { tz: "UTC" })`. Hourly; every user's local 06:00 falls in some UTC hour.
    - Calls `work("income.fixed", handler)`.
    - Handles `SIGTERM` with a graceful `stop()`.
  - `fixedIncomeJob(useCases, logger)`: logs `{ registered }` and never logs amounts or user ids at info level.
- Build:
  - `vite.worker.config.ts`: `build.ssr: "src/jobs/worker.ts"`, `outDir: "build/worker"`, `resolve.tsconfigPaths: true`, dependencies left external.
  - The output is `build/worker/worker.js`, run with `node build/worker/worker.js`.

- [x] **Step 1: Write the failing integration test.** `schedules income.fixed and runs its handler`:
  - Start the worker against the test database with a spy handler.
  - Assert `getSchedules()` contains `income.fixed`.
  - `send("income.fixed")` and wait until the spy is called (poll, 10 s timeout).
  - `stop()`.
- [x] **Step 2: Run** `pnpm test:integration -- worker`. Expected: FAIL.
- [x] **Step 3: Implement.** Check pg-boss's own docs for the API of the pinned version.
- [x] **Step 4: Run:**
  - `pnpm test:integration`
  - `pnpm build && ls build/worker/worker.js`
  - `docker build -t danance:worker-check .`
  - `docker run --rm --network host -e ... danance:worker-check node build/worker/worker.js`, using local dev env values: it logs "worker started"; stop it with Ctrl-C.

  Expected: all succeed.
- [x] **Step 5: Checkpoint.** `feat(jobs): add pg-boss worker with the hourly fixed-income job`

### Task 11: Budgets and savings pages

**Files:**
- Create: `app/routes/budgets.tsx` (`/presupuestos`), `app/routes/savings.tsx` (`/ahorros`), `app/lib/format-money.ts`, `app/lib/forms/budget-form.ts`, `app/lib/forms/goal-form.ts`, `app/lib/forms/withdrawal-form.ts` (+ tests), `app/components/finance/money.tsx`
- Modify: `app/routes.ts`, `app/routes/app-layout.tsx` (nav), `app/i18n/es.ts`

**Interfaces:**
- `formatMoney(amount: string, currency: BaseCurrency): string`: `Intl.NumberFormat("es-CO", { style: "currency", currency, maximumFractionDigits: MINOR_DECIMALS[currency] })`.
- Loaders send money as strings (`Decimal.toFixed()`), never as `Decimal` objects.
- `parsePercentageInput(text): Decimal | "invalid"`: accepts `12`, `12,5` and `12,50`.
- Form parsers return `{ ok: true; value } | { ok: false; errors }` like `settings-form.ts`, using `parseLocalizedAmount`.
- Actions use the `intent` discriminated-union pattern from `settings.tsx`:
  - `/presupuestos`: `create`, `update`, `archive`, `unarchive`.
  - `/ahorros`: `create-goal`, `acknowledge-goal`, `withdraw`, `void-withdrawal`.
- `InvalidInputError` issues map to field errors through `es`.

**UI:**
- `/presupuestos`:
  - One row per active budget: name, kind, percentage, available, edit.
  - A live "Sin asignar: X%" line.
  - A create form.
  - An archived list with unarchive.
- `/ahorros`:
  - One card per pot: balance, goal progress bar, and a withdraw form with an optional destination.
  - The goal history.
- Both pages follow the `Section`/`Field` patterns and the accessibility of `settings.tsx`.

- [x] **Step 1: Write the failing unit tests** for the three form parsers and `formatMoney`:
  - `formatMoney("1500000", "COP") === "$ 1.500.000"`. Assert with the exact output of Node 22's ICU and keep it in the test.
  - `parsePercentageInput("12,5")` equals 12.5.
- [x] **Step 2: Run** `pnpm vitest run app/lib`. Expected: FAIL.
- [x] **Step 3: Implement** the parsers, the routes and the strings.
- [x] **Step 4: Run** `pnpm test:unit`, `pnpm typecheck` and `pnpm lint`. Then run `pnpm dev`: create two budgets, a pot with a goal, and a withdrawal.
- [x] **Step 5: Checkpoint.** `feat(ui): add budgets and savings pages`

### Task 12: Incomes and expenses pages

**Files:**
- Create: `app/routes/incomes.tsx` (`/ingresos`), `app/routes/expenses.tsx` (`/gastos`), `app/lib/forms/income-form.ts`, `app/lib/forms/expense-form.ts` (+ tests), `app/components/finance/month-picker.tsx`
- Modify: `app/routes.ts`, `app/i18n/es.ts`

**Behavior:**
- `?mes=YYYY-MM` is parsed with `parsePeriod`; it defaults to the current period.
- `?corregir=<uuid>` pre-fills the form from that record. The action's `correct` intent voids and re-enters it.
- `/ingresos`:
  - A form with amount, date (default today in the user's timezone), note and mode. The mode is a radio group: Todos / Un presupuesto / Sin asignar. The budget select appears for "Un presupuesto".
  - The month's list shows each income's allocations ("Mercado 500.001 · Arriendo 300.000 · Sin asignar 200.000").
  - The month total, plus a 12-month totals list.
- `/gastos`:
  - A form with amount, date, budget (active spending budgets plus Sin asignar) and note.
  - The month's list, filterable by budget, with totals by budget.
- `/ingresos` also handles the dashboard's fixed-income card: the intents `confirm-fixed` (period, amount, date) and `skip-fixed` (period) call `fixedIncome.confirm` and `fixedIncome.skip`, then redirect to `/`.
- Voided rows stay visible, struck through, labeled "Anulado" with the reason.
- "Anular" posts `intent=void`. Its button asks for confirmation through `onClick` with `window.confirm(es.common.confirmVoid)`; without JavaScript the form still works.

- [x] **Step 1: Write the failing unit tests** for the income and expense form parsers:
  - Mode `single` without a budget → error.
  - Empty date → error.
  - `"1.000.001"` → `Decimal(1000001)`.
- [x] **Step 2: Run** `pnpm vitest run app/lib/forms`. Expected: FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run** `pnpm test:unit`, `pnpm typecheck` and `pnpm lint`. Then check by hand in `pnpm dev`.
- [x] **Step 5: Checkpoint.** `feat(ui): add income and expense pages with void and correct`

### Task 13: Dashboard v1

**Files:**
- Modify: `app/routes/home.tsx` (the loader now calls `overview.get`), `app/i18n/es.ts`
- Create: `app/components/finance/{month-sentence,budget-card,pot-card,pending-card,unassigned-card}.tsx`, `app/lib/month-sentence.ts` (+ test)

**Behavior (spec §5.6, items 1–4; portfolios come in Phase 3):**
1. **The month in one sentence.** `monthSentenceText(sentence: MonthSentence): string` picks the `es.dashboard.sentence.*` template:
   - `no_income`: "Aún no registras ingresos este mes."
   - `on_track`: "Vas bien: llevas {monthPct}% del mes y has gastado {spentPct}% de lo asignado."
   - `ahead`: "Ojo: llevas {monthPct}% del mes y ya gastaste {spentPct}% de lo asignado."
2. **Pending cards:**
   - Fixed income: "¿Recibiste tu ingreso fijo de {mes}?". The buttons Confirmar and Omitir post to `/ingresos` with the intents `confirm-fixed` and `skip-fixed`; the amount and date are editable.
   - Completed goal: "Meta cumplida en {pot}. ¿Crear una nueva?". It links to `/ahorros` and has an Entendido button that posts `acknowledge-goal`.
3. **Budget cards** and the always-visible Sin asignar card:
   - Available, plus a progress bar of spent over assigned.
   - When available < 0, it shows "te pasaste por {x}" in the destructive color and with text, never color alone.
4. **Pot cards** with goal progress and a link to withdraw.
- Empty state when `hasBudgets` is false: a call to action to `/presupuestos`.
- Quick actions: "Registrar ingreso" and "Registrar gasto".
- No tables.

- [x] **Step 1: Write the failing unit test.** `monthSentenceText picks the template per kind`, asserting the three exact strings through `es`.
- [x] **Step 2: Run** `pnpm vitest run app/lib/month-sentence.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement** the dashboard and its components.
- [x] **Step 4: Run** `pnpm test:unit`, `pnpm typecheck` and `pnpm lint`. Then check by hand on a phone-width viewport (375 px) and on desktop, in light and dark.
- [x] **Step 5: Checkpoint.** `feat(ui): add the narrative-first dashboard`

### Task 14: End-to-end tests and release

**Files:**
- Create: `tests/e2e/finance.spec.ts`
- Modify: `docs/ops/runbook.md`, and this plan's checkboxes.

- [x] **Step 1: Write the E2E tests.** Each test signs up a fresh user, as `settings.spec.ts` does.
  - `distributes an income across budgets`:
    - Create Mercado at 50 and Arriendo at 30.
    - Register 1.000.001 in mode Todos.
    - The dashboard shows Mercado `$ 500.001`, Arriendo `$ 300.000` and Sin asignar `$ 200.000`.
  - `shows overspending`: an expense of 600.000 on Mercado → "te pasaste por $ 99.999".
  - `completes a savings goal`:
    - Pot Emergencia at 10% with a goal of 100.000.
    - Register 1.000.000 → the card "Meta cumplida en Emergencia" appears, and `/presupuestos` shows Emergencia at 0%.
  - `voids an income`: after voiding, Mercado's available returns to `$ 0`.
  - `confirms the fixed income`:
    - Set the fixed income in `/ajustes` (day 1, auto off).
    - The dashboard shows the card; Confirmar registers it and the card disappears.
- [x] **Step 2: Run** `pnpm test:e2e`. Expected: PASS. Fix the app, not the tests, unless a test is wrong about the spec.
- [x] **Step 3: Full gate.** Run `pnpm typecheck && pnpm lint:ci && pnpm deps:check && pnpm test && pnpm build`. Expected: all green.
- [x] **Step 4 (Owner): Railway worker service**, following the runbook section from Task 10:
  - New service `worker` from the same repo.
  - Start command `node build/worker/worker.js`.
  - No public networking, no pre-deploy command.
  - Variables: references to the web service's variables.
  - Restart policy: on failure.
- [x] **Step 5: Release.**
  - Merge `phase-1-finance-core` into `main`, then push.
  - Production check: `/healthz` is OK, and the worker logs "worker started".
  - In production, create one budget and one income, then void the income.
  - Mark this plan's steps.
  - Done 2026-12-17: merged as `6c3a339`, `/healthz` OK, worker logs "worker started". The production smoke test (budget, income, void) is left to the owner.

## Phase 1 is done when

- In production, a user can create budgets and pots, register incomes in the three modes, record expenses, withdraw from a pot, and void or correct any of them. Every balance reconciles.
- A configured fixed income is registered automatically, or offered for one-tap confirmation, exactly once per month.
- The dashboard shows the sentence, the pending cards, the budget cards with Sin asignar, and the pot cards.
- CI is green; the worker service runs on Railway.
