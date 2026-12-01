---
name: danance-context
description: Reloads the danance working context (the workflow skills plus the project's source-of-truth documents and git state) and reports where the work stands. Use at the start of every danance session, right after a context compaction or summary, when resuming after a break, or whenever the user says things like "recarga las skills", "carga el contexto", "¿dónde quedamos?", "retomemos" or "sigue con el plan", even if they don't name this skill.
---

# danance context

Skills loaded in an earlier session, or before a compaction, are no longer in context. The plan's progress lives in files, not in memory. This skill rebuilds both in a fixed order, so work resumes the same way every time.

## 1. Read the sources of truth

Do these in parallel:

- **Spec:** `docs/superpowers/specs/2026-11-29-danance-design.md`. Read the status line, §14 (phases) and §15 (decisions). Read other sections only when the next task needs their domain rules.
- **Plan:** the newest file in `docs/superpowers/plans/`. Find the first task with unchecked `- [ ]` steps.
- **Runbook:** `docs/ops/runbook.md`, if it exists and the next task touches deploy or infrastructure.
- **Git state:** `git branch --show-current`, `git status --short` and `git log --oneline -5`.

`CLAUDE.md` (project rules, including the git permissions) and the memory index load automatically, so don't read them again.

## 2. Load the skills the next step needs

Always load `superpowers:using-superpowers`. Then load only what the next step needs: loading everything wastes context.

| Situation | Skills |
|---|---|
| Designing something new or changing behavior | `superpowers:brainstorming` |
| Writing an implementation plan | `superpowers:writing-plans` |
| Executing a plan with subagents (the owner's choice for Phase 0) | `superpowers:subagent-driven-development` |
| Executing a plan inline | `superpowers:executing-plans` |
| Writing any production code | `superpowers:test-driven-development`, `learning-comments` |
| A bug or a failing test | `superpowers:systematic-debugging` |
| About to say something is done | `superpowers:verification-before-completion` |
| Adding or updating dependencies, pnpm config | `pnpm`, plus `supply-chain-risk-auditor` for new packages |
| Unit and integration tests | `vitest` |
| End-to-end tests | `playwright-best-practices` |
| UI pages and components | `frontend-design`, `web-design-guidelines`, `vercel-react-best-practices` |
| Claude API and AI narratives (Phase 5) | `claude-api` |
| Auth, secrets, headers or other security-sensitive code | `security-review` |
| Wrapping up a branch | `superpowers:finishing-a-development-branch` |

Subagents don't inherit the skills you loaded. When you dispatch one, name in its prompt the skills it should use, for example `superpowers:test-driven-development`, `learning-comments`, `pnpm` and `vitest`.

## 3. Report, then continue

Write a short status in Spanish, six lines at most:

- the phase, plus the current task's number and title, and how many steps are still pending;
- the branch and any uncommitted changes;
- the skills you loaded;
- the next action.

Then carry on with that action, unless the user only asked for the status.
