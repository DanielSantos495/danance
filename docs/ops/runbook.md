# danance — production runbook

Every dashboard setting for production, so it can be checked or rebuilt without guessing.
Railway's config-as-code files are deprecated, so this file is the source of truth for the dashboards.

**This file never contains a secret value.** It records only where each secret lives.

Status: started 2026-12-07. Sections marked _pending_ get filled in while doing Tasks 13–15 of `docs/superpowers/plans/2026-12-01-phase-0-foundations.md`.

## Before the first real user (MVP launch checklist)

Deferred by the owner on 2026-12-14. All must be done before real users sign up:

- [x] **Backups to R2** (section 9, plan Task 15). Live and drilled on 2026-12-16.
- [ ] **Rotate the backup keys** (section 9, "Key rotation"): the R2 token and the age key pair were exposed in a working file on 2026-12-16.
- [ ] **Confirm the first scheduled backup** (08:00 UTC) appears in R2; the 2026-12-16 objects came from manual runs.
- [ ] **HSTS at the edge** (section 8, plan Task 14 Step 1b).
- [ ] **Google sign-in** (section 4, plan Task 13 Step 1).
- [ ] **Worker service** (section 10, Phase 1 plan Task 14 Step 4): needed for automatic fixed incomes.

## 1. Names

| Thing | Value |
|---|---|
| App URL | `https://danance.curyapps.com` |
| Cloudflare zone | `curyapps.com` |
| Sending address | `no-reply@danance.curyapps.com`, through Resend. The Resend domain is `danance.curyapps.com`, so each app keeps its own sender reputation. |
| Support address | `soporte@curyapps.com`, forwarded by Cloudflare Email Routing |
| Railway project | `danance`, production environment |
| R2 bucket | `danance-backups` |

## 2. The zone is shared

`curyapps.com` already serves a live site on the apex, and later becomes a hub for several apps. Each app lives on its own subdomain, because the browser isolates origins (scheme + host + port), not paths (spec §7.6).

**Rule:** a Cloudflare setting that applies to the whole zone changes the apex site and every future app. Prefer a rule scoped to `danance.curyapps.com`.

What the zone had before danance (public DNS, checked 2026-12-07):

| Item | State |
|---|---|
| Nameservers | Cloudflare |
| Apex `A`/`AAAA` | Proxied through Cloudflare |
| `MX` | `route1/2/3.mx.cloudflare.net` (Email Routing on) |
| Apex `TXT` | `v=spf1 include:_spf.mx.cloudflare.net ~all` |
| `_dmarc` | none |
| `http://` on the apex | answers 200, with no redirect to https |
| HSTS | none |

Settings that danance changes and that apply to the whole zone:

| Setting | Effect on other sites | When |
|---|---|---|
| Always Use HTTPS | The apex redirects `http://` to `https://` | Task 14, Step 1 |
| Minimum TLS 1.2 | Very old clients can't connect | Task 14, Step 1 |
| HSTS, 6 months, include subdomains | The apex and **every** future subdomain must serve HTTPS for 6 months | Deferred until the first stable MVP |
| DMARC `p=none` | Reports only; nothing is blocked | Task 14, Step 3 |

Everything else (the SSL mode, cache rules, the danance DNS record) is scoped to `danance.curyapps.com`.

## 3. Secrets inventory

| Secret | Where it lives | Who reads it |
|---|---|---|
| `BETTER_AUTH_SECRET` | Password manager + Railway variable | Web service |
| `DATA_ENCRYPTION_KEY` | Password manager + Railway variable. **If lost, the stored third-party tokens can't be decrypted.** | Web service |
| `GOOGLE_CLIENT_SECRET` | Google Cloud + Railway variable | Web service |
| `RESEND_API_KEY` (sending only, danance.curyapps.com) | Resend + Railway variable | Web service |
| `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile + Railway variable | Web service |
| Backup `age` private key | Password manager only. Never in R2 or Railway. | The owner, to restore |
| `R2_SECRET_ACCESS_KEY` (bucket-scoped) | Cloudflare + Railway variable on `backup` | Backup cron |

Public values (no secret): `GOOGLE_CLIENT_ID`, `TURNSTILE_SITE_KEY`, `BACKUP_AGE_RECIPIENT`.

## 4. Google Cloud — _deferred_ (Task 13, Step 1)

Deferred by the owner on 2026-12-14. Until then `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` stay empty in Railway, which hides the Google button. The Task 13 Step 5 Google sign-in check waits for this.

- Production OAuth client: origin `https://danance.curyapps.com`, redirect `https://danance.curyapps.com/api/auth/callback/google`.
- Development client: origin `http://localhost:5173`, redirect `http://localhost:5173/api/auth/callback/google`.

## 5. Resend — verified 2026-12-14 (Task 13, Step 2)

- Domain: `danance.curyapps.com`. Every record Resend shows lives under it, so none collides with Email Routing on the apex.
- Records go to Cloudflare as **DNS only** (gray cloud), never proxied.
- `MAIL_FROM="danance <no-reply@danance.curyapps.com>"`.

## 6. Turnstile — widget created 2026-12-08 (Task 13, Step 3)

- Widget hostname: `danance.curyapps.com`, Managed mode.
- Site key (public): `0x4AAAAAAGmc74UuZjLix1Gs`. It goes in the Railway variable `TURNSTILE_SITE_KEY`.
- Secret key: copy it from the Cloudflare dashboard (Turnstile → the widget → Settings) straight into the Railway variable `TURNSTILE_SECRET_KEY`, and into the password manager. Never into `.env`, chat or a file in the repo.
- Local development and E2E keep Cloudflare's always-pass test keys from `.env.example` / `.env.e2e`. The real widget only accepts `danance.curyapps.com`, so it doesn't load on `localhost`. Production refuses to start with the test secret.
- In production the server accepts a token only when Cloudflare reports it was solved on `danance.curyapps.com` (`src/infra/auth/captcha-options.ts`).
- Check after the first deploy:
  - Sign up on `https://danance.curyapps.com/registro`: the widget loads and the account is created.
  - Replay the same token (copy the `x-captcha-response` header from the browser's network tab into a second `curl` POST): the second request gets `403`, because tokens are single-use.

## 7. Railway — live since 2026-12-14 (Task 13, Step 4)

### Web service variables

🔒 = secret: it lives only in Railway and the password manager, never in chat, `.env` or the repo.

| Variable | Value | Notes |
|---|---|---|
| `APP_ENV` | `production` | Turns on the production checks in `src/infra/config/env.ts` |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` | Railway reference, written literally; Railway fills in the real URL |
| `BETTER_AUTH_URL` | `https://danance.curyapps.com` | Must be https and the exact origin, or the same-origin check answers 403 |
| `BETTER_AUTH_SECRET` | 🔒 `openssl rand -base64 32` | Signs session cookies |
| `DATA_ENCRYPTION_KEY` | 🔒 `openssl rand -base64 32` (a different value) | Encrypts users' third-party tokens. Losing it makes them unrecoverable |
| `MAIL_TRANSPORT` | `resend` | |
| `MAIL_FROM` | `danance <no-reply@danance.curyapps.com>` | |
| `RESEND_API_KEY` | 🔒 from Resend | Sending access, this domain only |
| `TURNSTILE_SITE_KEY` | `0x4AAAAAAGmc74UuZjLix1Gs` | Public |
| `TURNSTILE_SECRET_KEY` | 🔒 from Cloudflare Turnstile | |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | 🔒 secret part from Google Cloud | Optional: empty hides the Google button |
| `LOG_LEVEL` | `info` | |

Do not set `PORT` (Railway assigns it), `OUTBOX_DIR` (development only) or `NODE_ENV` (set by the image).

Save `BETTER_AUTH_SECRET` and `DATA_ENCRYPTION_KEY` in the password manager **before** the first deploy.

### Production check (Task 13, Step 5) — passed 2026-12-14

- `/healthz` answers `{"status":"ok","checks":{"database":true}}`.
- Sign-up with a real address: the verification email reached the inbox, with `SPF: PASS` and `DKIM: PASS` in Gmail.
- Sign-out works, and a Profit token saved on `/ajustes` shows its last 4 characters.
- Google sign-in: waits for section 4.

### Postgres

- Version 17.12.
- Railway's native Backups and point-in-time recovery: not available on the Hobby plan the project uses (Pro only, checked 2026-12-14). Cron jobs, which the `backup` service needs, are included in Hobby. The R2 backups in section 9 are the only backups.

### Deploy settings (web service only)

- Public domains: only `danance.curyapps.com` (Cloudflare proxied, target port 8080). There is no `*.up.railway.app` domain (checked 2026-12-14): do not press "Generate Domain", it would open a door that skips Cloudflare.

- Pre-deploy command: `node scripts/migrate.ts`. It goes on the **web** service, never on Postgres: the Postgres image has no Node, so the command fails there with `failed to exec pid1`. Without it the tables never exist and every auth request answers 500 (`relation "user" does not exist`), while `/healthz` still says `database: true`.
- Proxy: Railway terminates TLS and forwards plain http to the container. `server.ts` trusts exactly one proxy hop (`src/infra/http/proxy-trust.ts`), so Express reads `X-Forwarded-Proto` and React Router sees `https://`. Without it, every form action (`/ajustes`, sign-out) answers 400 "Bad Request" from React Router's CSRF origin check. Revisit the hop count if another proxy is ever placed between Railway and the app.

## 8. Cloudflare — done; HSTS deferred to the MVP (Task 14)

### SSL/TLS

- Edge certificate: Cloudflare Universal SSL covers `curyapps.com` and `*.curyapps.com`, so `danance.curyapps.com` needs no extra certificate. A deeper name such as `api.danance.curyapps.com` would.
- Zone SSL mode: **Full** (checked 2026-12-10). Leave it alone: it is shared with the apex site.
- Configuration Rule `danance – SSL Full`, created 2026-12-10:
  - Expression: `(http.host eq "danance.curyapps.com")`
  - Setting: SSL → **Full**
  - Why: it pins danance to Full even if the zone mode later changes. "Full (strict)" breaks Railway behind the proxy (526), and "Flexible" loops redirects.
- Always Use HTTPS: **on** (zone-wide), 2026-12-14. `http://curyapps.com/` and `http://danance.curyapps.com/` answer 301 to `https://`.
- Minimum TLS version: **1.2** (zone-wide), 2026-12-14. TLS 1.0 and 1.1 are refused; 1.2 and 1.3 work.
- HSTS at the edge: **deferred** by the owner on 2026-12-14 until the first stable MVP. Turn it on then (plan Task 14, Step 1b): 6 months, include subdomains, Preload and No-Sniff off. The app already sends `max-age=31536000; includeSubDomains` for `danance.curyapps.com` only; the apex has none yet.

### Cache rules — created 2026-12-14

Order matters: the assets rule comes first.

| Rule | Expression | Setting |
|---|---|---|
| `danance – assets` | `(http.host eq "danance.curyapps.com" and starts_with(http.request.uri.path, "/assets/"))` | Eligible for cache; Edge TTL and Browser TTL follow the origin (`public, max-age=31536000, immutable`) |
| `danance – bypass` | `(http.host eq "danance.curyapps.com" and not starts_with(http.request.uri.path, "/assets/"))` | Bypass cache |

Asset file names carry a content hash, so a deploy publishes new names and the long cache never serves stale code.

### Email (DMARC, `soporte@`) — 2026-12-14

- `_dmarc` TXT: `v=DMARC1; p=none; rua=mailto:soporte@curyapps.com`. It also covers `danance.curyapps.com`. **Around 2026-12-28**, after two weeks of passing reports, change it to `p=quarantine`.
- Email Routing rule: `soporte@curyapps.com` → the owner's inbox. The apex MX (`route1/2/3.mx.cloudflare.net`) and SPF were left untouched.

### Edge check (Task 14, Step 5) — passed 2026-12-14

- `/ingresar`: `server: cloudflare`, `cache-control: private, no-store`, `cf-cache-status: DYNAMIC`, `strict-transport-security`, and a `content-security-policy` with `nonce-` (on GET; React Router answers HEAD without rendering the page, so the CSP only shows on GET).
- `/assets/*.js`: `cf-cache-status: HIT` with `cache-control: public, max-age=31536000, immutable`.
- `http://` answers 301 to `https://`.
- Six sign-in POSTs in a row with a fake account: five `400` and the sixth `429`, so `CF-Connecting-IP` reaches the rate limiter.

## 9. Backups and restore — live since 2026-12-16 (Task 15)

These R2 backups are the only backups: Railway's native backups need Pro.

Code: `ops/backup/` (image, `backup.sh`, `restore-drill.sh`, `test-local.sh`, shared `common.sh`).

### How it works

- Every day `backup.sh` opens one read-only transaction, counts the rows of every `public` table, and runs `pg_dump` through the same snapshot, so the counts and the dump describe the same moment.
- Both files are encrypted with `age` to the **public** key `BACKUP_AGE_RECIPIENT`. Railway can write backups but never read them.
- Uploads to `r2:danance-backups/danance/YYYY/MM/`:
  - `danance-<ts>.dump.age`
  - `danance-<ts>.manifest.json.age` (uploaded last: a manifest means its dump is complete)
- A lifecycle rule deletes objects after 30 days.

### R2 — done 2026-12-16 (Step 3)

- Bucket `danance-backups`, lifecycle rule: delete objects after 30 days.
- API token: Object Read & Write, scoped to `danance-backups` only.

### Encryption key — done 2026-12-16 (Step 4)

- `docker compose --profile ops run --rm --no-deps backup age-keygen -pq` prints a post-quantum key pair (age ≥ 1.3; the image ships 1.4).
- **Private key** (`AGE-SECRET-KEY-PQ-…`): password manager only, next to `DATA_ENCRYPTION_KEY`. Never in R2, Railway, chat or the repo. Without it no backup can be restored.
- **Public key** (`age1pq1…`, about 2 KB): Railway variable `BACKUP_AGE_RECIPIENT`.
- Never write either key, or the R2 secret, into a tracked file such as `.env.example`: it holds placeholders only.

### Railway cron service `backup` — done 2026-12-16 (Step 5)

| Setting | Value |
|---|---|
| Source | Same GitHub repo |
| Root Directory | `/ops/backup` (the repo's root `.dockerignore` hides `ops/`, so the build context must be this folder) |
| Builder | Dockerfile (`Dockerfile` inside the root directory) |
| Cron schedule | `0 8 * * *` (08:00 UTC = 03:00 Bogotá) |
| Restart policy | Never |
| Watch paths | `/ops/backup/**` |
| Public networking | None. It only makes outbound connections. |

Variables:

| Variable | Value |
|---|---|
| `DATABASE_URL` | `${{Postgres-17.DATABASE_URL}}` (the reference uses the service's name in Railway: here `postgres-17`; check it in the variable picker) |
| `BACKUP_AGE_RECIPIENT` | the `age1…` public key |
| `R2_BUCKET` | `danance-backups` |
| `R2_ACCOUNT_ID` | Cloudflare account id |
| `R2_ACCESS_KEY_ID` | from the R2 token |
| `R2_SECRET_ACCESS_KEY` | 🔒 from the R2 token |

### Restore drill (run locally, never on Railway)

1. Save the private key to a temporary file, for example `.tmp/age-key.txt` (`.tmp/` is git-ignored). Delete it afterwards.
2. List the objects and take the newest path, without extension, for example `danance/2026/12/danance-20261215T080001Z`:
   ```bash
   docker compose --profile ops run --rm --no-deps \
     -e R2_BUCKET -e R2_ACCOUNT_ID -e R2_ACCESS_KEY_ID -e R2_SECRET_ACCESS_KEY \
     backup bash -c '. /ops/common.sh && configure_remote && rclone lsl "$BACKUP_REMOTE/danance"'
   ```
3. Run, filling the R2 values in your shell (never in a file in the repo):
   ```bash
   docker compose --profile ops run --rm \
     -v "$PWD/.tmp/age-key.txt:/key.txt:ro" -e AGE_IDENTITY_FILE=/key.txt \
     -e R2_BUCKET -e R2_ACCOUNT_ID -e R2_ACCESS_KEY_ID -e R2_SECRET_ACCESS_KEY \
     backup /ops/restore-drill.sh danance/2026/12/danance-<ts>
   ```
4. Expected: `restore drill OK: <n> tables match`.
5. Clean up: delete the key file, `unset` the R2 variables, and empty `danance_restore` (it now holds production data):
   `docker compose exec postgres psql -U danance -d danance_restore -c 'DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public;'`

Drill log:

| Date | Backup | Result |
|---|---|---|
| 2026-12-16 | `danance/2026/12/danance-20261216T155507Z` (17 KB) | OK, 6 tables match. `danance_restore` emptied afterwards. |

### Key rotation

1. R2: roll the API token in Cloudflare, then update `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` on the Railway `backup` service.
2. age: generate a new pair (above), store the private key in the password manager, set the new public key as `BACKUP_AGE_RECIPIENT`.
3. Backups made before the rotation open only with the old private key. Keep it until they expire (30 days), or delete them.
4. Trigger a run and repeat the restore drill with the new key.

`restore-drill.sh` refuses any target database whose name does not contain `restore`, because it wipes the target first. A real disaster restore into a new Railway database follows the same script with a database named, for example, `danance_restore`, then points `DATABASE_URL` at it.

### Local test

`docker compose --profile ops run --rm backup /ops/test-local.sh` makes a throwaway key, backs up the dev database to `.tmp/backups`, restores it into `danance_restore` and compares the counts. Passed on 2026-12-14 (7 tables).

## 10. Railway worker service — live since 2026-12-17 (Phase 1; `month.close` added in Phase 2)

The worker runs the pg-boss jobs, both hourly (UTC):

- `income.fixed`, at minute 5, registers due automatic fixed incomes (Phase 1).
- `month.close`, at minute 35, closes each user's previous month once their local month has changed, and creates the leftover review cards (Phase 2). Its idempotency key is the `month_close (user_id, period)` table.

 It is the same image as the web service with another start command.

| Setting | Value |
|---|---|
| Service name | `worker` |
| Source | The same GitHub repo and branch as `web` (`main`) |
| Start command | `node build/worker/worker.js` |
| Pre-deploy command | none (the web service runs the migrations) |
| Public networking | none: no domain, no TCP proxy. The worker listens on nothing |
| Restart policy | On failure |
| Healthcheck | none (it serves no HTTP) |

Variables: the worker validates the same environment as the web service (`src/infra/config/env.ts`), so add each web variable as a **reference** to the web service, for example `DATABASE_URL = ${{web.DATABASE_URL}}`. References keep one source of truth: rotating a secret on `web` updates the worker on its next deploy.

Expected log after a deploy: `worker started` with `"queues":["income.fixed","month.close"]`. Every hour: `fixed income job done` with `registered`, and `month close job done` with `closed` and `items`. These are counts only, never amounts or user ids. A failure for one user logs `finance job failed for a user`, and the job carries on with the others. A SIGTERM during a deploy logs `worker shutting down` then `worker stopped`.

A worker created before its code reaches `main` crash-loops: `build/worker/worker.js` only exists in images built from a commit that has `src/jobs/worker.ts`. `build/` is never committed; the Dockerfile builds it.

pg-boss keeps its tables in its own `pgboss` schema inside the same database. It creates and migrates them itself on start; Drizzle's migrations never touch them.

Cost: one small always-on container, roughly US$0.5–1 per month on Hobby.

Check that it works: set a fixed income with "registrar automáticamente" for today, at least one hour before the next minute 5 past the hour, and after 06:00 local time. After that minute passes, `/ingresos` shows the income with source "automático", and the log shows `registered: 1`.
