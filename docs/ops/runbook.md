# danance — production runbook

Every dashboard setting for production, so it can be checked or rebuilt without guessing.
Railway's config-as-code files are deprecated, so this file is the source of truth for the dashboards.

**This file never contains a secret value.** It records only where each secret lives.

Status: started 2026-12-07. Sections marked _pending_ get filled in while doing Tasks 13–15 of `docs/superpowers/plans/2026-12-01-phase-0-foundations.md`.

## 1. Names

| Thing | Value |
|---|---|
| App URL | `https://danance.curyapps.com` |
| Cloudflare zone | `curyapps.com` |
| Sending address | `no-reply@curyapps.com`, through Resend from the `send` subdomain |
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
| HSTS, 6 months, include subdomains | The apex and **every** future subdomain must serve HTTPS for 6 months | Task 14, Step 1b, last |
| DMARC `p=none` | Reports only; nothing is blocked | Task 14, Step 3 |

Everything else (the SSL mode, cache rules, the danance DNS record) is scoped to `danance.curyapps.com`.

## 3. Secrets inventory

| Secret | Where it lives | Who reads it |
|---|---|---|
| `BETTER_AUTH_SECRET` | Password manager + Railway variable | Web service |
| `DATA_ENCRYPTION_KEY` | Password manager + Railway variable. **If lost, the stored third-party tokens can't be decrypted.** | Web service |
| `GOOGLE_CLIENT_SECRET` | Google Cloud + Railway variable | Web service |
| `RESEND_API_KEY` (sending only, curyapps.com) | Resend + Railway variable | Web service |
| `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile + Railway variable | Web service |
| Backup `age` private key | Password manager only. Never in R2 or Railway. | The owner, to restore |
| `R2_SECRET_ACCESS_KEY` (bucket-scoped) | Cloudflare + Railway variable on `backup` | Backup cron |

Public values (no secret): `GOOGLE_CLIENT_ID`, `TURNSTILE_SITE_KEY`, `BACKUP_AGE_RECIPIENT`.

## 4. Google Cloud — _pending_ (Task 13, Step 1)

- Production OAuth client: origin `https://danance.curyapps.com`, redirect `https://danance.curyapps.com/api/auth/callback/google`.
- Development client: origin `http://localhost:5173`, redirect `http://localhost:5173/api/auth/callback/google`.

## 5. Resend — _pending_ (Task 13, Step 2)

## 6. Turnstile — widget created 2026-12-08 (Task 13, Step 3)

- Widget hostname: `danance.curyapps.com`, Managed mode.
- Site key (public): `0x4AAAAAAGmc74UuZjLix1Gs`. It goes in the Railway variable `TURNSTILE_SITE_KEY`.
- Secret key: copy it from the Cloudflare dashboard (Turnstile → the widget → Settings) straight into the Railway variable `TURNSTILE_SECRET_KEY`, and into the password manager. Never into `.env`, chat or a file in the repo.
- Local development and E2E keep Cloudflare's always-pass test keys from `.env.example` / `.env.e2e`. The real widget only accepts `danance.curyapps.com`, so it doesn't load on `localhost`. Production refuses to start with the test secret.
- In production the server accepts a token only when Cloudflare reports it was solved on `danance.curyapps.com` (`src/infra/auth/captcha-options.ts`).
- Check after the first deploy:
  - Sign up on `https://danance.curyapps.com/registro`: the widget loads and the account is created.
  - Replay the same token (copy the `x-captcha-response` header from the browser's network tab into a second `curl` POST): the second request gets `403`, because tokens are single-use.

## 7. Railway — _pending_ (Task 13, Step 4)

## 8. Cloudflare — _pending_ (Task 14)

## 9. Backups and restore — _pending_ (Task 15)
