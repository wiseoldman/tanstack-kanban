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

Today only the first step exists: `/` renders `NoBoards` with no data. Server functions and the database arrive with the first schema ticket. Per ADR 0001, Postgres runs on Neon in hosted environments and as PGlite locally and in tests, with one PGlite folder per worktree (`PGLITE_DIR`, default `.pglite/`).

## Auth flow (not built yet)

Proposed, not decided yet (no ADR): Better Auth, with sessions stored in the same Postgres database. A route guard in `src/features/auth/` runs in the root route's `beforeLoad`, sends signed-out users to the sign-in page, and puts the user on the router context so loaders and server functions can scope Boards to their owner. Nothing in the app checks for a user today.

## Local environments and worktrees

Each checkout runs its own dev server (`PORT`), e2e server (`E2E_PORT`) and PGlite folder. `scripts/worktree-env.ts` resolves them: shell variables first, then `.env.local`, then defaults (3000 and 4173 in the main checkout, a stable offset derived from the path in a linked worktree). `vite.config.ts` and `playwright.config.ts` both read it, so two worktrees can run `pnpm dev` and `pnpm test:e2e` side by side.
