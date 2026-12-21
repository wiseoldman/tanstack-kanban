<div align="center">

<img src="public/favicon.svg" alt="" width="72" height="72">

# TanStack Kanban

A kanban board with passwordless sign-in, built with TanStack Start and Postgres.

[![CI](https://github.com/wiseoldman/tanstack-kanban/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/wiseoldman/tanstack-kanban/actions/workflows/ci.yml?query=branch%3Amain)
[![TanStack Start](https://img.shields.io/badge/built%20with-TanStack%20Start-ff4154)](https://tanstack.com/start)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/board-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/board-light.png">
  <img alt="The Mobile app launch demo Board: Backlog, To Do, In Progress, Code Review and Done Columns with labelled Cards" src="docs/images/board-light.png">
</picture>

## Features

- Boards, from a blank start or a built-in or your own Template
- Columns and Cards (title and description), with coloured Labels and a filter
- Drag and drop for Cards and Columns, on desktop and phone
- Archiving, light and dark theme, passwordless sign-in with an email link

## Tech stack

- [TanStack Start](https://tanstack.com/start) (React, Vite) and Tailwind
- Drizzle on Postgres: [Neon](https://neon.tech) hosted, [PGlite](https://pglite.dev) locally
- Better Auth for sign-in, Vercel for hosting
- Biome, Vitest and Playwright for checks

## Quick start

You need Node 22.18+ (the dev scripts run `.ts` files directly), pnpm (the version is pinned in `package.json`) and the [`gh` CLI](https://cli.github.com/), logged in with `gh auth login`.

```sh
pnpm install
pnpm exec playwright install chromium   # once, for e2e tests
pnpm dev
```

`pnpm dev` migrates and seeds a local PGlite database (no Neon account needed), including two demo Boards for `seed@example.test`, one of them shown above. It serves on port 3000 in the main checkout (each worktree gets its own ports and database folder). `.env.local` is optional: copy [`.env.example`](.env.example) only to override a port or the database folder.

| Command            | What it does                                                               |
| ------------------ | -------------------------------------------------------------------------- |
| `pnpm dev`         | Seeds the local database and starts the dev server.                        |
| `pnpm check`       | Lint + format check, typecheck and unit tests. Run it before every commit. |
| `pnpm lint:fix`    | Apply Biome fixes and formatting (`pnpm lint` only checks).                |
| `pnpm test:e2e`    | Builds the app and runs the Playwright tests in `e2e/` against it.         |
| `pnpm typecheck`   | `tsc --noEmit` in strict mode.                                             |
| `pnpm test`        | Vitest unit tests (`src/**/*.test.ts(x)`, `scripts/**/*.test.ts`).         |
| `pnpm build`       | Production build into `dist/`.                                             |
| `pnpm screenshots` | Refreshes the screenshots above, from a throwaway database.                |

To host your own copy on Neon and Vercel, run the setup wizard in [`docs/hosting.md`](docs/hosting.md).

## How work happens here

Trunk-based: each task is a GitHub issue, claimed with `/claim` (stay within its Scope), done on a short-lived branch and merged into `main` as one PR. Agents open and review pull requests; only a human merges. Ask `@claude` on an issue or PR to answer a question or implement a `ready-for-agent` issue ([rules](docs/agents/claude-mention.md)). The whole flow, from ticket to production: [`docs/agentic-workflow.md`](docs/agentic-workflow.md).

## Docs

- [Architecture](docs/ARCHITECTURE.md): how the pieces fit.
- [Hosting](docs/hosting.md): Neon, Vercel and GitHub setup.
- [Releases](docs/release.md): shipping to production.
- [Agents](docs/agents/): skills, issue tracker and labels; agent instructions in [`CLAUDE.md`](CLAUDE.md).

## License

[MIT](LICENSE)
