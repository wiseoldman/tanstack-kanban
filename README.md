# TanStack Kanban

A kanban board with login, built with [TanStack Start](https://tanstack.com/start) (React, TanStack Router, Vite) on Postgres.

How the pieces fit is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Agent instructions are in [`CLAUDE.md`](CLAUDE.md), and agent skills and their setup in [`docs/agents/`](docs/agents/).

## Prerequisites

- Node 22.18+ (the dev scripts run `.ts` files directly) and pnpm (the version is pinned in `package.json`).
- The [`gh` CLI](https://cli.github.com/), logged in (`gh auth login`).
- On Windows, Git Bash, to run the setup wizard.

For hosted setup you also need:

- A GitHub account that owns your copy of this repo.
- A [Neon](https://neon.tech) account (Free plan) and a [Vercel](https://vercel.com) account (Hobby plan).
- A Claude subscription, for the `@claude` and review workflows.

## Local setup

```sh
pnpm install
pnpm exec playwright install chromium   # once, for e2e tests
pnpm dev
```

`pnpm dev` migrates and seeds a local [PGlite](https://pglite.dev) database and starts the dev server, so local work needs no Neon account. It prints the URL: the main checkout uses port 3000, and each worktree gets its own ports and database folder.

`.env.local` is optional. Copy [`.env.example`](.env.example) to it only to override a port or the database folder.

| Command                       | What it does                                                               |
| ----------------------------- | -------------------------------------------------------------------------- |
| `pnpm check`                  | Lint + format check, typecheck and unit tests. Run it before every commit. |
| `pnpm lint` / `pnpm lint:fix` | Biome lint and format check / apply fixes.                                 |
| `pnpm typecheck`              | `tsc --noEmit` in strict mode.                                             |
| `pnpm test`                   | Vitest unit tests (`src/**/*.test.ts(x)`, `scripts/**/*.test.ts`).         |
| `pnpm test:e2e`               | Builds the app and runs the Playwright tests in `e2e/` against it.         |
| `pnpm build`                  | Production build into `dist/`.                                             |

## Hosted setup

1. Push your copy of the repo to GitHub, and make `.github/CODEOWNERS` name your GitHub user.
2. From the repo root, run the setup wizard (in Git Bash on Windows) and follow it:

   ```sh
   bash scripts/provision-hosting.sh
   ```

   It opens each dashboard, tells you what to click and checks what you paste back. Stop it at any time: a re-run resumes.
3. Run the **Deploy to test** workflow by hand once (`gh workflow run deploy-test.yml`). That seeds test's database.

The wizard creates:

- **Neon:** a `tanstack-kanban` project in Frankfurt with a `production` root branch and a `test` branch, plus an API key for GitHub Actions.
- **Vercel:** a `kanban-staging` project (PR previews, and test as its production target) behind deployment protection, a `kanban` project for production, and a CLI token.
- **GitHub:** `preview`, `test` and `production` environments with their secrets (`production` waits for your approval), rulesets for `main` and `v*` tags, the triage, claim and `preview` labels, the Claude GitHub App and the `CLAUDE_CODE_OAUTH_TOKEN` secret, and (if you choose) Dependabot alerts and security updates.

After that:

- Every push to `main` deploys to test and smoke-tests it.
- A PR labelled `preview` gets its own preview deployment and Neon branch.
- Releases to production follow [`docs/release.md`](docs/release.md).

The Claude token lasts one year. The wizard prints the date to rotate it by; re-run the wizard then to replace it.

Why it is set up this way: [ADR 0003](docs/adr/0003-vercel-hobby-with-a-neon-branch-per-environment.md).

## How work happens here

- Trunk-based: short-lived task branches, one PR each, merged into `main`.
- Agents open and review pull requests. Only a human merges.
- Tasks are GitHub issues. Claim one with `/claim <issue>` (it adds `in-progress`) before starting, and stay within its Scope.
- Ask `@claude` on an issue or PR to answer a question, or to implement a `ready-for-agent` issue; the rules are in [`docs/agents/claude-mention.md`](docs/agents/claude-mention.md).
