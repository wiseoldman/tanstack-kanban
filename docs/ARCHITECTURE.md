# Architecture

One page on how the app is put together. Decisions and their reasons live in `docs/adr/`; domain words in `GLOSSARY.md`.

## Folders

```text
src/
├── routes/            # TanStack Router file routes. Thin: pick data, render a feature.
│   ├── __root.tsx     # HTML shell, <head>, devtools
│   └── index.tsx      # "/"
├── features/
│   ├── auth/          # sign-up, sign-in, sessions, route guards (not built yet)
│   ├── board/         # Boards and their Columns
│   └── cards/         # Cards: create, edit, move between Columns
├── router.tsx         # creates the router from routeTree.gen.ts
└── routeTree.gen.ts   # generated, committed, never edited by hand
e2e/                   # Playwright specs, run against the production build
scripts/               # dev tooling: per-worktree ports and database folder
```

A feature folder owns its components, server functions, database queries and tests. Features may import from each other's public files; routes import from features, never the other way round.

## Data flow

```mermaid
sequenceDiagram
    participant Browser
    participant Route as Route (src/routes)
    participant Feature as Feature component
    participant ServerFn as Server function
    participant DB as Postgres (Drizzle)
    Browser->>Route: navigate
    Route->>ServerFn: loader calls server function
    ServerFn->>DB: query
    DB-->>ServerFn: rows
    ServerFn-->>Route: typed data
    Route->>Feature: render with data
    Feature->>ServerFn: mutation (e.g. move Card)
    ServerFn->>DB: write
    Feature->>Route: invalidate, loader re-runs
```

`/` follows the first half of this today: its loader calls `getBoards` (`src/features/board/boards.functions.ts`), which reads the `board` table through `listBoards` and returns the Boards; with none, the page shows "No boards yet." Mutations come with later tickets.

Server code gets the database from `getDb()` in `src/db.ts`, which reads `process.env` on each call, never at build time (ADR 0003). With `DATABASE_URL` set it talks to Neon over HTTP; otherwise it opens PGlite in this worktree's `PGLITE_DIR` (default `.pglite/`), as ADR 0001 sets out. Feature queries take the database as an argument, so unit tests pass a migrated in-memory PGlite from `openMemoryDb()` instead. Tables are declared in each feature's `schema.ts`; `pnpm db:generate` writes SQL migrations into `drizzle/`, which are committed, and `pnpm db:migrate` applies them to whichever database the environment points at. Locally `pnpm dev` and `pnpm test:e2e` migrate first and then run `pnpm db:seed`, which adds the known fake Boards from `scripts/seed.ts` if they are missing. Hosted environments never migrate on boot: each deploy workflow runs `pnpm db:migrate` against its own Neon branch just before deploying, and a failed migration means no deploy. Only test is seeded, when it is reset (a manual run of `deploy-test.yml`); previews inherit its data, and production is never seeded. On Vercel a missing `DATABASE_URL` is an error rather than a fallback to PGlite.

## Auth flow (not built yet)

Decided in ADR 0004: Better Auth, without passwords (magic link, Google, GitHub), and sessions stored in the same Postgres database. A route guard in `src/features/auth/` runs in the root route's `beforeLoad`, sends signed-out users to the sign-in page, and puts the user on the router context so loaders and server functions can scope Boards to their owner. Nothing in the app checks for a user today.

## Environments

Hosted environments come from deploys, not branches (ADR 0002). All three run on Vercel Hobby in `fra1` with Neon in `aws-eu-central-1` (ADR 0003). GitHub Actions does every deploy through the Vercel CLI; Vercel's Git auto-deploy is off.

| Environment | Vercel project                       | Neon branch      | Trigger                                                                                                   |
| ----------- | ------------------------------------ | ---------------- | --------------------------------------------------------------------------------------------------------- |
| preview     | `kanban-staging` (preview target)    | `preview/pr-<n>` | A PR carries the `preview` label. Branch deleted on unlabel or close, and expires after 7 days.           |
| test        | `kanban-staging` (production target) | `test`           | Each commit on `main`. Built once; the same build later goes to production.                               |
| production  | `kanban`                             | `production`     | Publishing a `vX.Y.Z` GitHub Release, after approval in the `production` GitHub Environment and a green smoke run on test. |

Neon branches form a chain: `production` (root) → `test` (branched once while production was empty, seeded, never reset from its parent) → `preview/pr-<n>`. Production data never leaves production. Both projects use their default `*.vercel.app` domains. Migrations, rollback and request-time config: see ADR 0003. Releasing and rolling back step by step: `docs/release.md`.

## Local environments and worktrees

Each checkout runs its own dev server (`PORT`), e2e server (`E2E_PORT`) and PGlite folder. `scripts/worktree-env.ts` resolves them: shell variables first, then `.env.local`, then defaults (3000 and 4173 in the main checkout, a stable offset derived from the path in a linked worktree). `vite.config.ts` and `playwright.config.ts` both read it, so two worktrees can run `pnpm dev` and `pnpm test:e2e` side by side.

## Shared files

A few files are touched by almost every feature, so parallel tasks keep apart from them by rule, not only by Scope:

- **`src/routeTree.gen.ts`** is generated by `pnpm dev`/`pnpm build` and never edited by hand.
- **Dependencies** (`package.json`, `pnpm-lock.yaml`) change in their own small PR, never inside a feature PR.
- **Schema and migrations**: one `touches-schema` issue in progress at a time. Details: [`docs/agents/triage-labels.md`](agents/triage-labels.md#workflow-labels-in-this-repo).
- **Shared UI** in `src/components/ui/` changes in its own PR. The folder doesn't exist yet; the rule applies once it does.
