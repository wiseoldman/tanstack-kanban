# TanStack Kanban

A kanban board with login, built with TanStack Start. The app is not scaffolded yet; this file grows with it.

## Working rules

- One task = one GitHub issue = one short-lived branch (ideally in its own worktree) = one PR into `main`.
- Claim before you start: assign yourself and add `in-progress`, and stay inside the issue's Scope. Don't start on an issue that is already `in-progress`.
- Agents open and review PRs. Only a human merges.
- Write every PR body with the `/pr` skill (Summary, Evidence, Merge Danger).
- Research write-ups (from `/research`) go in `docs/research/<topic>.md`.
- Handing off mid-task: run `/handoff`. It writes `.claude/handoffs/<branch>.md` (gitignored). Read that file first when picking a branch back up.

## Agent skills

Skills live in `.claude/skills/` as committed copies of [mattpocock/skills](https://github.com/mattpocock/skills). See `docs/agents/skills.md` for what's installed, local changes and how to update.

### Issue tracker

GitHub Issues on `wiseoldman/tanstack-kanban`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels, plus `in-progress` and `touches-schema`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
