# danance Phase 2 — Leftovers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Money left over in a budget at the end of the month stays visible and gets a decision. On the 1st, each spending budget and Sin asignar with a carried positive balance gets a review card: move it, keep it, or admit "me lo gasté sin registrar". The user can also move money between budgets at any time and see how much slips away unrecorded each month.

**Architecture:**
- Pure rules live in `src/domain/finance/leftovers.ts` and `transfers.ts`.
- Two new tables: `review_item`, and `month_close`, which is the close's idempotency key.
- Two new use-case modules, `transfer-use-cases.ts` and `leftover-use-cases.ts`. Every write goes through the existing `FinanceUnitOfWork`.
- A second pg-boss queue, `month.close`, runs on the existing worker.
- The dashboard reads leftover tags, review cards and the unrecorded metric from `overview.get`. Card actions post to an action-only route, `/sobrantes`.

**Tech Stack:** Phase 1's stack. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-29-danance-design.md`. This plan implements the Phase 2 row of §14, covering:
- §5.2: Transfers, and Leftovers and reconciliation.
- §5.6 item 2 (leftover cards) and item 3 (leftover tag).
- §6.3.
- §7.5: `month.close`. `review.remind` is replaced, see decision 1.
- §8: `review_item`.
- §9.3: `carriedLeftover`.
- §13: the property "transfers net to zero".
- §15: decisions 6 and 17.

## Global Constraints

Everything in Phase 1's Global Constraints still holds:
- pnpm only, and `const`/`let` only.
- English code, with Spanish UI strings in `app/i18n/es.ts`.
- `learning-comments` on new code.
- Zod in every loader and action.
- `user_id` on every user-owned table, with an index that starts with it. UUIDv7 ids.
- `decimal.js` for money, and whole minor units only.
- An append-only ledger with signed amounts.
- Every write goes through `FinanceUnitOfWork.write`.
- "Today" comes from `Clock` plus the user's timezone.
- Jobs are idempotent and thin.
- Never stage `evals/`.

Phase 2 adds:

- **Branch and checkpoints:** branch `phase-2-leftovers`. Every task ends at a checkpoint: `git commit -s` with the suggested Conventional Commit message, and no AI attribution.
- **Who gets reviews:** only **active `spending` budgets and Sin asignar** get leftover tags and review items. Savings pots never do.
- **Transfer entries:** a transfer is always two ledger rows, `transfer_out` (−) and `transfer_in` (+). They share a `transfer_group_id` and sum to exactly zero.
- **Unrecorded leftovers:** an unrecorded leftover is one `unrecorded_adjustment` (−) row on the reviewed budget.

## Decisions for this phase (owner: please review)

The owner chose decisions 1–4 on 2026-12-17. Decisions 5–12 are defaults where the spec is silent.

1. **Reminder = a "Después" button.** It hides the card for `review_every_days` days (setting, default 14). A card left untouched stays visible. There are no emails and no `review.remind` job: visibility is computed when the page is read, from `review_item.next_remind_on`.
2. **Only spending budgets and Sin asignar.** A pot's balance exists to accumulate, so it is never reviewed and never tagged.
3. **"Me lo gasté sin registrar"** writes an `unrecorded_adjustment` on the reviewed budget, with an editable amount and a note. It is never reassigned to another budget.
   - It is dated on the **last day of the reviewed month**, which is when the money actually went.
4. **Any action resolves the card**, even a partial one. Whatever is left stays in the tag and is reviewed again at the next close.
5. **When the close runs:**
   - The hourly job closes only the **immediately previous** month.
   - It runs as soon as the user's local date is in a new month. There is no 06:00 wait, because nothing is shown to the user at that moment.
   - The idempotency key is `month_close (user_id, period)`.
   - Closing a month with no leftovers still writes its row.
   - On the first deploy, existing users get November closed. There is no November data, so no cards appear.
6. **Older pending cards are superseded.** When month P closes, every still-pending item of an earlier month gets the new status `superseded`, because the new item covers the whole carried amount. The result is at most one card per budget.
7. **The item amount is frozen at close.**
   - Actions are capped by the budget's **current** positive balance, and the amount field defaults to `min(item.amount, available)`.
   - A pending item is hidden while its budget has `available ≤ 0` or is archived. Nothing is left to decide; the next close supersedes it.
8. **Transfers:**
   - Sources: active spending budgets and Sin asignar. Pots keep using withdrawals.
   - Destinations: any active budget, pots included, or Sin asignar, but not the source.
   - `0 < amount ≤ available(source)`, and dated today or earlier.
   - A transfer into a pot runs `completeReachedGoals`.
   - Voiding a transfer is refused when it would leave a pot negative, or when it touches an archived budget. This follows Phase 1 decision 6.
9. **History is never rewritten.** Voiding a transfer or an adjustment made from a review leaves the review item resolved.
10. **The schema stores `next_remind_on DATE`, in the user's timezone,** instead of the spec's `next_remind_at`. Snoozing works in whole days.
11. **The unrecorded metric.**
    - Formula: the absolute sum of non-voided `unrecorded_adjustment` rows over the user's last 6 closed months, divided by the number of those months.
    - Wording: "En promedio se te escapan {x} al mes sin registrar".
    - Placement: shown on the dashboard, under the sentence, and on `/gastos`.
    - It is shown only when the sum is above 0.
12. **Where actions post:**
    - Leftover-card actions go to the action-only route `/sobrantes`, which redirects to `/`. A GET to it also redirects to `/`.
    - Transfers live on `/presupuestos`, in a new "Mover dinero" section, so the nav doesn't grow.

## Review Focus

1. **Sin asignar closed twice.** Postgres treats NULLs as distinct, so a plain unique on `(user_id, budget_id, period)` would allow duplicate Unassigned items. Expected: one item. Tests:
   - `review_item is unique per period for Unassigned too` (Task 2), which relies on `NULLS NOT DISTINCT`.
   - `closing twice creates items once` (Task 5).
2. **The leftover was spent before the user decides.** Expected: the action is capped at the current available, and the card disappears when available ≤ 0. Tests: `move is capped by the current balance`, `hides a pending item whose budget is empty` (Task 5).
3. **Month boundary near midnight.** At 2027-01-01T03:00Z it is still 2026-12-31 in Bogotá. Expected: December is not closed yet. At 2027-01-01T05:00Z it is. Test: `does not close before the local month ends` (Task 5).
4. **Transfers conserve money.** Expected: the two legs always sum to 0. Voiding a transfer into a pot that was later withdrawn is refused. Tests: `transfer legs net to zero` (property, Task 1), `refuses to void a transfer that would leave a pot negative` (Task 4).
5. **A card left from last month.** November's card is still pending when December closes. Expected: November's item becomes `superseded`, and the dashboard shows a single Mercado card with December's carried amount. Test: `supersedes older pending items at close` (Task 5).

## File map (new or changed in Phase 2)

```
src/domain/finance/{leftovers,transfers}.ts (+ tests)
src/ports/repositories/{review-item,month-close}-repository.ts, ledger-repository.ts (changed)
src/ports/finance-unit-of-work.ts (changed)
src/infra/db/schema/finance.ts + migration 0004
src/infra/db/repositories/drizzle-finance-repositories.ts (changed)
src/application/finance/{transfer,leftover}-use-cases.ts (+ tests), overview-use-cases.ts (changed)
src/composition/{finance,job-container}.ts (changed)
src/jobs/{month-close-job,worker}.ts
app/routes/{leftovers,budgets,expenses,home}.tsx, app/routes.ts
app/lib/forms/{transfer,leftover}-form.ts (+ tests)
app/components/finance/{leftover-card,transfer-form,unrecorded-line}.tsx, budget-card.tsx (changed)
tests/fakes/in-memory-finance.ts (changed)
tests/e2e/{leftovers.spec.ts,support/close-month.ts}
```

---

### Task 1: Leftover and transfer rules

**Files:**
- Create: `src/domain/finance/leftovers.ts`, `src/domain/finance/transfers.ts`, and their `.test.ts` files.

**Interfaces (produces):**
- `REVIEW_ITEM_STATUSES = ["pending", "moved", "kept", "written_off", "superseded"] as const`, and `type ReviewItemStatus`.
- `type ReviewItem`, with fields:
  - `id`, `budgetId: string | null`, `period: Period`, `amount: Decimal`
  - `status: ReviewItemStatus`, `nextRemindOn: IsoDate | null`, `resolvedAt: Date | null`
- `carriedLeftover(balanceAtPreviousMonthEnd: Decimal): Decimal` returns `max(0, x)`.
- `leftoverTag(carried: Decimal, available: Decimal): Decimal` returns `max(0, min(carried, available))`. This is the part of the current balance that came from earlier months.
- `planClose(input)` returns `{ create: { budgetId: string | null; amount: Decimal }[]; supersede: string[] }`. Its input:
  - `reviewable: (string | null)[]`: the active spending budget ids plus `null`.
  - `balancesAtEnd: Map<string | null, Decimal>`
  - `pendingOlder: ReviewItem[]`

  It creates one item per reviewable id whose carried leftover is above 0, and supersedes every id in `pendingOlder`.
- `isReviewVisible(item: ReviewItem, input)` decides whether a card shows. Its input is `{ today: IsoDate; available: Decimal; budgetActive: boolean }`. It returns true only when all of these hold:
  - status is `pending`,
  - `nextRemindOn` is null or ≤ today,
  - `available > 0`,
  - the budget is active.
- `snoozeUntil(today: IsoDate, everyDays: number): IsoDate`
- `unrecordedAverage(total: Decimal, closedMonths: number): Decimal | null` returns null when `closedMonths` is 0 or `total` is 0. Otherwise it returns `total / closedMonths`, rounded half-up to the currency's minor unit. The caller passes the currency's decimals.
- `transfers.ts`:
  - `type TransferIssue = { field: "from" | "to" | "amount"; code: "same_budget" | "not_a_source" | "not_a_destination" | "insufficient_funds" }`
  - `validateTransfer(input): TransferIssue[]`. Its input is:
    - `from: { id: string | null; kind: BudgetKind | null; active: boolean }`
    - `to: { id: string | null; kind: BudgetKind | null; active: boolean }`
    - `amount: Decimal`
    - `available: Decimal`

    `kind: null` means Sin asignar.
  - `transferLegs(input)` returns `[out, in]`, a `transfer_out` and a `transfer_in` row. Its input is `{ groupId, outId, inId, from, to, amount, currency, occurredOn, note }`.

- [x] **Step 1: Write the failing tests:**
  - `carriedLeftover is never negative`
  - `leftoverTag is capped by the current balance`. Cases: carried 250.000 with available 100.000 gives 100.000; with available −5 it gives 0.
  - `planClose creates items only for positive carried balances`
  - `planClose supersedes every older pending item`
  - `isReviewVisible hides snoozed, empty and archived items`
  - `snoozeUntil adds the setting's days`: `2026-12-20` + 14 = `2027-01-03`.
  - `unrecordedAverage rounds to the minor unit`: COP 100.001 / 2 = 50.001.
  - `validateTransfer rejects a pot as source, the same budget, and more than available`
  - `transfer legs net to zero`: a fast-check property over amounts from 1 to `MAX_AMOUNT`.
- [x] **Step 2: Run** `pnpm vitest run src/domain/finance`. Expected: FAIL, because the modules don't exist yet.
- [x] **Step 3: Implement** both modules as pure functions, with no I/O and no `Date.now()`.
- [x] **Step 4: Run** the same tests. Expected: PASS.
- [x] **Step 5: Checkpoint.** `feat(domain): add leftover review and transfer rules`

### Task 2: Schema for review items and month closes

**Files:**
- Modify: `src/infra/db/schema/finance.ts`, and `src/infra/db/schema/finance-constraints.int.test.ts`.
- Create: migration `0004_*.sql` with `pnpm db:generate`. Read the generated SQL before keeping it.

**Tables:**
- `review_item`. Columns:
  - `id` uuid PK
  - `user_id` (owner)
  - `budget_id` uuid null
  - `period` text, matching `^[0-9]{4}-(0[1-9]|1[0-2])$`
  - `amount` NUMERIC(20,4), with the CHECK `amount > 0`
  - `status` text, CHECK `IN REVIEW_ITEM_STATUSES`
  - `next_remind_on` date null
  - `resolved_at` timestamptz null
  - `created_at`

  Constraints and indexes:
  - Composite FK `(user_id, budget_id)` → `budget (user_id, id)`.
  - `UNIQUE NULLS NOT DISTINCT (user_id, budget_id, period)`, using Drizzle's `.nullsNotDistinct()`. Postgres 15+ is required, and production runs 17.
  - Index `(user_id, status)`.
- `month_close`. Columns: `user_id`, `period` (same format check), `created_at`, with PK `(user_id, period)`.

- [x] **Step 1: Write the failing integration tests:**
  - `review_item is unique per period for Unassigned too`: a second `budget_id NULL` row for the same user and period violates the unique constraint.
  - `review_item rejects another user's budget`: the composite FK.
  - `review_item rejects a zero amount and an unknown status`
  - `month_close has one row per user and period`
- [x] **Step 2: Run** `pnpm test:integration -- finance-constraints`. Expected: FAIL.
- [x] **Step 3: Implement** the schema, then generate migration 0004. The generated unique constraint must say `NULLS NOT DISTINCT`.
- [x] **Step 4: Run** `pnpm test:integration`. Expected: PASS, and the Phase 1 tests stay green.
- [x] **Step 5: Checkpoint.** `feat(db): add review item and month close tables`

### Task 3: Repositories and fakes

**Files:**
- Create: `src/ports/repositories/review-item-repository.ts` and `src/ports/repositories/month-close-repository.ts`.
- Modify:
  - `src/ports/repositories/ledger-repository.ts`
  - `src/ports/finance-unit-of-work.ts`: `FinanceRepositories` gains `reviewItems` and `monthCloses`.
  - `src/infra/db/repositories/drizzle-finance-repositories.ts`
  - `tests/fakes/in-memory-finance.ts`
  - the finance repositories' integration test

**Interfaces (produces):**
- `ReviewItemRepository`:
  - `insertMany(userId, items: ReviewItem[]): Promise<number>`. It uses `ON CONFLICT DO NOTHING` and returns how many rows were inserted.
  - `find(userId, id): Promise<ReviewItem | null>`
  - `listPending(userId): Promise<ReviewItem[]>`
  - `resolve(userId, id, status: "moved" | "kept" | "written_off", at: Date): Promise<boolean>`. It changes only `pending` rows and returns false otherwise.
  - `snooze(userId, id, until: IsoDate): Promise<boolean>`
  - `supersede(userId, ids: string[]): Promise<void>`
- `MonthCloseRepository`:
  - `insert(userId, period): Promise<boolean>`. False when the row already exists.
  - `listRecent(userId, limit: number): Promise<Period[]>`. Newest first.
- `LedgerRepository` changes:
  - `balances(userId, upTo?: IsoDate)`. With `upTo`, it sums only rows where `occurred_on ≤ upTo`.
  - New `usersWithEntries(): Promise<string[]>`. These are the user ids with at least one ledger row, and the close job iterates over them.

- [x] **Step 1: Write the failing integration tests:**
  - `balances up to a date ignores later entries`
  - `resolve changes a pending item once`: the second call returns false.
  - `insertMany skips existing items`
  - `listRecent returns the newest closes first`

  Then mirror each one on the in-memory fake, in the same file pattern Phase 1 used.
- [x] **Step 2: Run** `pnpm test:integration -- finance-repositories`. Expected: FAIL.
- [x] **Step 3: Implement** the ports, the Drizzle adapters and the fakes.
- [x] **Step 4: Run** `pnpm test:integration`, `pnpm deps:check` and `pnpm typecheck`. Expected: all green.
- [x] **Step 5: Checkpoint.** `feat(finance): add review item and month close repositories`

### Task 4: Transfers

**Files:**
- Create: `src/application/finance/transfer-use-cases.ts` (+ `.test.ts`).
- Modify: `src/composition/finance.ts`, which wires `transfers`.

**Interfaces:**
- Consumes: `validateTransfer` and `transferLegs` (Task 1); `completeReachedGoals` (Phase 1, `goal-completion.ts`); `userCalendar`.
- Produces:
  - `type TransferInput = { fromBudgetId: string | null; toBudgetId: string | null; amount: Decimal; occurredOn: IsoDate; note: string }`
  - `transferInTx(repos, userId, input, cal, newId, now): Promise<string>`. It returns the group id. Task 5's "move" reuses it.
  - `createTransferUseCases(deps: FinanceDeps)` returns:
    - `transfer(userId, input): Promise<string>`
    - `void(userId, groupId, reason: string | null): Promise<void>`. It refuses with `InvalidInputError([{ field: "form", code: "pot_negative" }])` when the destination pot would go below 0, and with `ArchivedBudgetError` when an archived budget is touched.
    - `listMonth(userId, period)` returns `{ id: groupId; from; to; amount; occurredOn; note; voidedAt }[]`. Only groups made of `transfer_out` and `transfer_in` are listed; pot withdrawals keep their own list.

- [x] **Step 1: Write the failing tests** (fakes and a fixed clock):
  - `moves money from a spending budget to Sin asignar`
  - `refuses more than the source has`
  - `refuses a pot as source`
  - `rejects a future date`
  - `a transfer into a pot completes its goal`
  - `void removes both legs`
  - `refuses to void a transfer that would leave a pot negative`
  - `refuses to void a transfer touching an archived budget`
- [x] **Step 2: Run** `pnpm vitest run src/application/finance/transfer-use-cases.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement** it. Validation reads `available(source)` inside the same `write`, under the per-user lock.
- [x] **Step 4: Run** `pnpm test:unit` and `pnpm typecheck`. Expected: PASS.
- [x] **Step 5: Checkpoint.** `feat(finance): transfer money between budgets`

### Task 5: Month close and leftover review

**Files:**
- Create: `src/application/finance/leftover-use-cases.ts` (+ `.test.ts`).
- Modify: `src/composition/finance.ts`.

**Interfaces:**
- Consumes: `planClose`, `isReviewVisible`, `snoozeUntil` and `unrecordedAverage` (Task 1); the repositories (Task 3); `transferInTx` (Task 4).
- Produces: `createLeftoverUseCases(deps: FinanceDeps & { onUserError })`, which returns:
  - `closeDueMonth(userId): Promise<{ closed: boolean; items: number }>`
    - `P = previousPeriod(periodOf(cal.today))`.
    - In one `write`, it inserts `month_close(P)`. If that row already existed, it returns `{ closed: false, items: 0 }`.
    - Otherwise it reads `balances(userId, periodRange(P).to)` and the active spending budgets, runs `planClose`, and inserts the items with `nextRemindOn: null`, which means visible now. It then supersedes the older pending items.
  - `closeDueMonths(): Promise<{ closed: number; items: number }>`. This is for the job: it calls `closeDueMonth` for each `usersWithEntries()`, inside a try/catch per user that calls `onUserError`.
  - `move(userId, itemId, { toBudgetId, amount, note })`. It calls `transferInTx` from the item's budget, dated today, and then `resolve(..., "moved")`.
  - `keep(userId, itemId)`. It calls `resolve(..., "kept")`.
  - `writeOff(userId, itemId, { amount, note })`.
    - It appends an `unrecorded_adjustment` of `-amount` on the item's budget, dated `periodRange(item.period).to`, and then calls `resolve(..., "written_off")`.
    - It requires `0 < amount ≤ available`.
  - `snooze(userId, itemId)`. It sets `nextRemindOn = snoozeUntil(today, settings.reviewEveryDays)`.
  - `voidAdjustment(userId, entryId, reason)`. The entry must be an `unrecorded_adjustment`; otherwise it throws `NotFoundError`.
  - `listAdjustments(userId, period)`
  - `unrecordedMonthlyAverage(userId): Promise<Decimal | null>`, using decision 11.
- Any action on an item that is not `pending` throws `InvalidInputError([{ field: "form", code: "already_resolved" }])`.

- [x] **Step 1: Write the failing tests:**
  - `closes the previous month once per user`
  - `closing twice creates items once`
  - `creates no items for pots or negative balances`
  - `creates an item for Sin asignar`
  - `does not close before the local month ends`:
    - Setup: `2026-11` is already closed.
    - With the clock at 2027-01-01T03:00Z, which is 2026-12-31 in Bogotá, the result is `closed: false`, and there is no `month_close` row for `2026-12`.
    - At 05:00Z it closes `2026-12`.
  - `supersedes older pending items at close`
  - `move is capped by the current balance`
  - `move to a pot completes its goal`
  - `write off is dated on the last day of the reviewed month`
  - `hides a pending item whose budget is empty`. This test runs through `overview.get` in Task 6, so it is listed again there.
  - `snooze hides the item for the setting's days`
  - `refuses a second action on a resolved item`
  - `averages unrecorded adjustments over closed months`
- [x] **Step 2: Run** `pnpm vitest run src/application/finance/leftover-use-cases.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement** it.
- [x] **Step 4: Run** `pnpm test:unit` and `pnpm typecheck`. Expected: PASS.
- [x] **Step 5: Checkpoint.** `feat(finance): close months and review leftovers`

### Task 6: The `month.close` job and the dashboard read model

**Files:**
- Create: `src/jobs/month-close-job.ts`.
- Modify: `src/jobs/worker.ts`, `src/jobs/main.ts`, `src/composition/job-container.ts`, `src/jobs/worker.int.test.ts`, and `src/application/finance/overview-use-cases.ts` with its test.

**Interfaces:**
- `MONTH_CLOSE_QUEUE = "month.close"` and `MONTH_CLOSE_CRON = "35 * * * *"`, in UTC. It runs at minute 35 of every hour, offset from `income.fixed`, so the two jobs don't fire together.
- `monthCloseJob(useCases: Pick<LeftoverUseCases, "closeDueMonths">, logger)`. It logs `month close job done` with counts only.
- `WorkerOptions.handlers` gains `monthClose`. The `worker started` log lists both queues.
- `JobContainer` gains `leftovers`. Its `onUserError` message names the job that failed.
- Changes to `Overview`:
  - Each budget in `budgets[]`, and `unassigned`, gains `leftover: Decimal`. This comes from `leftoverTag`. Pots get none.
  - New `leftoverPeriod: Period`, which is the previous month and feeds the tag's label.
  - `PendingCard` gains `{ kind: "leftover"; itemId; budgetId: string | null; budgetName: string | null; period; amount; available }`, only for items `isReviewVisible` accepts. These cards go **after** the fixed-income card and the goal cards.
  - New `moveTargets: { id: string | null; name: string | null }[]`: active budgets and Sin asignar.
  - New `defaultMoveTargetId: string | null`: the investment-role budget, or else the first target that is not the source. The UI excludes the source.
  - New `unrecordedMonthlyAverage: Decimal | null`

- [x] **Step 1: Write the failing tests:**
  - `worker schedules both queues`. This extends the existing integration test.
  - `overview shows a leftover card and tag`
  - `hides a pending item whose budget is empty`
  - `orders leftover cards after the fixed income and goals`
- [x] **Step 2: Run** `pnpm vitest run src/application/finance/overview` and `pnpm test:integration -- worker`. Expected: FAIL.
- [x] **Step 3: Implement** it.
- [x] **Step 4: Run** `pnpm test`, `pnpm typecheck` and `pnpm deps:check`. Expected: all green.
- [x] **Step 5: Checkpoint.** `feat(jobs): close months hourly and surface leftovers on the dashboard`

### Task 7: Dashboard leftover cards and tags

**Files:**
- Create:
  - `app/routes/leftovers.tsx` (`/sobrantes`, action only)
  - `app/lib/forms/leftover-form.ts` (+ test)
  - `app/components/finance/leftover-card.tsx`
  - `app/components/finance/unrecorded-line.tsx`
- Modify: `app/routes.ts`, `app/routes/home.tsx`, `app/components/finance/budget-card.tsx`, and `app/i18n/es.ts`. `es.finance.errors` gains these Spanish messages:
  - `already_resolved`
  - `pot_negative`
  - `same_budget`
  - `not_a_source`
  - `not_a_destination`
  - `insufficient_funds`

**Behavior:**
- The card reads: "Te sobraron {amount} en {budget|Sin asignar}. ¿Qué hacemos?"
  - **Mover**: a `<details>` with the destination select (default from `defaultMoveTargetId`), the amount (default `min(amount, available)`) and a note. It posts `intent=move`.
  - **Dejarlo ahí**: posts `intent=keep`.
  - **Me lo gasté sin registrar**: a `<details>` with the amount and a note. It posts `intent=write-off`.
  - **Después**: posts `intent=snooze`.
- `/sobrantes`:
  - It parses `itemId`, `intent` and the fields with a Zod discriminated union.
  - On success it redirects to `/`.
  - On errors it redirects to `/?error=<code>`. The dashboard shows `es.finance.errors[code]` in an alert above the cards, because the card has no form state of its own.
  - A GET redirects to `/`.
- Tag on budget and Sin asignar cards, shown when `leftover > 0`: "Incluye {amount} sobrantes de {mes}". `{mes}` is the lowercase Spanish name of `leftoverPeriod`.
- Under the sentence, when the average is not null: "En promedio se te escapan {amount} al mes sin registrar."
- Without JavaScript every action still works. `<details>` needs none.

- [x] **Step 1: Write the failing unit tests** for `parseLeftoverForm`:
  - `move` without a destination → error.
  - `"250.000"` → `Decimal(250000)`.
  - `snooze` needs only `itemId`.
- [x] **Step 2: Run** `pnpm vitest run app/lib/forms`. Expected: FAIL.
- [x] **Step 3: Implement** it.
- [x] **Step 4: Run** `pnpm test:unit`, `pnpm typecheck` and `pnpm lint`. Then check by hand at 375 px and on desktop, in light and dark.
- [x] **Step 5: Checkpoint.** `feat(ui): review leftovers from the dashboard`

### Task 8: Transfers page section and unrecorded adjustments

**Files:**
- Create: `app/lib/forms/transfer-form.ts` (+ test), and `app/components/finance/transfer-form.tsx`.
- Modify: `app/routes/budgets.tsx`, `app/routes/expenses.tsx`, and `app/i18n/es.ts`.

**Behavior:**
- `/presupuestos`, section "Mover dinero":
  - **The form:**
    - Source: active spending budgets and Sin asignar, each shown with its available.
    - Destination: active budgets, pots included, and Sin asignar.
    - Amount, date (default today, `max` today) and note.
    - It posts `intent=transfer`, then redirects and re-keys the form with `useResetKey`.
  - **The list:** this month's transfers. Each row reads "{from} → {to}" and has an Anular button that posts `intent=void-transfer` and is confirmed with `window.confirm`. Voided rows are struck through.
- `/gastos?mes=`:
  - A section "Sin registrar" lists the month's `unrecorded_adjustment` rows, each with Anular (`intent=void-adjustment`).
  - The month totals don't change: an adjustment is not an expense.
  - The unrecorded line appears at the top when the average is not null.

- [x] **Step 1: Write the failing unit tests** for `parseTransferForm`:
  - Same source and destination → error `same_budget`.
  - Empty amount → error.
  - `"sin-asignar"` maps to `null`.
- [x] **Step 2: Run** `pnpm vitest run app/lib/forms`. Expected: FAIL.
- [x] **Step 3: Implement** it.
- [x] **Step 4: Run** `pnpm test:unit`, `pnpm typecheck` and `pnpm lint`. Then check by hand.
- [x] **Step 5: Checkpoint.** `feat(ui): move money between budgets and list unrecorded spending`

### Task 9: End-to-end tests and release

**Files:**
- Create: `tests/e2e/leftovers.spec.ts` and `tests/e2e/support/close-month.ts`.
- Modify: `docs/ops/runbook.md` (§10: the worker now runs two queues, and the expected log lines), and this plan's checkboxes.

**The helper:**
- `closeMonthFor(email: string): Promise<void>`.
  - It builds `buildJobContainer()`. Playwright's process already loaded `.env.e2e`.
  - It looks up the user id by email in the `user` table, then calls `leftovers.closeDueMonth(userId)`, then `close()`.
- It closes **one user**. Tests run in parallel, and closing every user could write another test's `month_close` before that test has registered its income.

**The flow each test shares:**
1. Sign up a fresh user.
2. Create Mercado at 50% and Inversión at 30% with the investment role.
3. Register 1.000.000 in mode Todos, dated the 15th of the **previous month**. Compute that date in `America/Bogota`.
4. Run `closeMonthFor`.

- [x] **Step 1: Write the E2E tests:**
  - `reviews a leftover by moving it`:
    - The dashboard shows "Te sobraron $ 500.000 en Mercado".
    - The Mercado card shows "Incluye $ 500.000 sobrantes de {mes}".
    - Move 200.000 to Inversión. The card goes away, Mercado shows `$ 300.000` and Inversión `$ 500.000`.
  - `writes off an unrecorded leftover`:
    - "Me lo gasté sin registrar" with 100.000.
    - The dashboard shows "En promedio se te escapan $ 100.000 al mes sin registrar".
    - `/gastos?mes={previous}` lists the adjustment under "Sin registrar".
  - `snoozes a leftover`: Después hides the card, and the tag stays.
  - `moves money between budgets`:
    - From `/presupuestos`, move 50.000 from Sin asignar to Mercado. The dashboard reflects it.
    - Voiding the transfer restores both balances.
- [x] **Step 2: Run** `pnpm test:e2e`. Expected: PASS on chromium and mobile-chrome, and the Phase 1 specs stay green.
- [x] **Step 3: Full gate.** Run `pnpm typecheck && pnpm lint:ci && pnpm deps:check && pnpm test && pnpm build`. Expected: all green. Then build the Docker image.
- [x] **Step 4: Release.**
  - Merge `phase-2-leftovers` into `main`, then push. Migration 0004 runs as the pre-deploy step.
  - Production check:
    - `/healthz` is OK.
    - The worker logs `worker started` with both queues. After minute 35, it logs `month close job done`.
  - Mark this plan's steps.
- [ ] **Step 5 (Owner): production smoke test.**
  - On `/presupuestos`, move money between two budgets, then void the move.
  - On 2027-01-01, check that the leftover cards appear.

## Phase 2 is done when

- On the 1st, every spending budget and Sin asignar with a carried positive balance shows one review card. Move, keep, write off and snooze each work, and a later close supersedes stale cards.
- Budget cards show the leftover tag, and the unrecorded average appears once something was written off.
- Money moves between budgets from `/presupuestos`, and every transfer can be voided. Balances always reconcile, because transfers net to zero.
- CI is green, and the worker runs both queues on Railway.
