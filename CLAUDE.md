# danance — project instructions

Personal finance + USD investment portfolio web app.

- Design (approved): `docs/superpowers/specs/2026-11-29-danance-design.md`
- Current implementation plan: the newest file in `docs/superpowers/plans/`
- Production runbook (once it exists): `docs/ops/runbook.md`

## Git (overrides the global git rule for this repository — owner, 2026-12-01)

- Claude may run `git init`, `add`, `commit`, `branch`, `switch`, `merge`, `tag` and `push` here without asking each time.
- Never `push --force` (or `--force-with-lease`) and never rewrite published history.
- Stage explicit paths. Never `git add -A` or `git add .`.
- Never stage `evals/` (owned by the prompt-engineering workstream) or any `.env*` file except `.env.example` and `.env.e2e`.
- Commit messages follow Conventional Commits and are created with `git commit -s` (the developer's `Signed-off-by`). No AI attribution: no `Co-Authored-By` for Claude, no "Generated with" lines.
- Work happens on a feature branch per phase. Merge into `main` when the phase's checks pass. `main` deploys to production (Railway waits for CI).

## Skills

- At the start of a session, after a context compaction, or when asked to reload skills: run the `danance-context` skill.
- Every new piece of code gets teaching comments as described in the `learning-comments` skill.
