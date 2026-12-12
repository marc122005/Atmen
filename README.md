# Atmen | أطمن

AI-powered healthcare platform connecting patients, doctors, clinics and administrators in one secure system.

## Before writing code
1. Review `docs/decisions.md` and mark every row DECIDED (task 0.1).
2. Make sure Node.js (LTS), pnpm, Git and Docker Desktop are installed.
3. Copy `.env.example` to `.env`, then run `pnpm install`, `pnpm db:start`, `pnpm db:setup`, `pnpm db:migrate` and `pnpm db:seed`.
4. Open this folder in a terminal and run `claude`.

## How we build
- The task plan is `docs/implementation-plan.md`. Work one task at a time, in order, one Claude Code session per task.
- Paste the task's prompt, ask for a plan first, approve, then let it build.
- After each task: `pnpm typecheck && pnpm lint && pnpm test`, plus `pnpm test:integration` (needs `pnpm db:start`) and `pnpm test:e2e`, check the screen in Arabic and English, commit, tick the checklist.
- `CLAUDE.md` holds the rules every session reads. Full rules: `docs/engineering-rules.md`.

## Docs
| File | What it is |
|---|---|
| `CLAUDE.md` | Context + non-negotiable rules for AI coding agents |
| `docs/engineering-rules.md` | Full engineering rules (rule codes like AUTH-03) |
| `docs/database-design.md` | 62 tables, columns, enums and raw SQL |
| `docs/ui-ux.md` | Design tokens, brand, screen list, canvas link |
| `docs/implementation-plan.md` | 78 tasks in 10 phases with prompts and checklists |
| `docs/decisions.md` | Open decisions to close before coding |
