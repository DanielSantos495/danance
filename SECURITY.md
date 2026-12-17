# Security policy

danance handles people's personal finances, so security reports are very welcome.

## Reporting a vulnerability

Please **do not open a public issue**. Use GitHub's private reporting instead:
**Security → Report a vulnerability** on this repository. Only the maintainer sees the report.

Include what you can:

- what an attacker could do, and to whose data;
- the steps or a request that reproduces it;
- the commit or URL where you saw it.

You'll get a reply within 7 days. Please give a fix time to ship before you publish anything.

## Scope

- The code in this repository, on the `main` branch (the only supported version).
- The production app at `https://danance.curyapps.com`. Test only with an account you created yourself. Don't access other people's data, run denial-of-service or volume tests, or use automated scanners against it.

Out of scope: other sites under `curyapps.com`, and the third-party services the app uses (Railway, Cloudflare, Resend, Google). Report those to their owners.

## How the project protects itself

- No secrets live in the repository. Production refuses to start with any test value that is published here (`src/infra/config/env.ts`).
- Every push and pull request runs a secret scan (gitleaks) and static analysis (CodeQL), besides the test suite.
- Dependencies are updated through reviewed pull requests, with a waiting period before a new release is accepted.
- The design's security section explains the rest: `docs/superpowers/specs/2026-11-29-danance-design.md` §10.
