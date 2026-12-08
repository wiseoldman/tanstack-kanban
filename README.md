# TanStack Kanban

A kanban board with login, built with [TanStack Start](https://tanstack.com/start) as a learning project for professional agentic development.

## How work happens here

- Trunk-based: short-lived task branches, one PR each, merged into `main`.
- Agents open and review pull requests. Only a human merges.
- Tasks are GitHub issues. Claim one (`in-progress`) before starting, and stay within its Scope.

Agent instructions live in `CLAUDE.md`; agent skills and their setup are described in `docs/agents/skills.md`.
