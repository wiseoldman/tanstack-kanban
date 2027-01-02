# Architecture

One page on how the app is put together. Decisions and their reasons live in `docs/adr/`; domain words in `GLOSSARY.md`.

## Folders

```text
src/
├── routes/                 # TanStack Router file routes. Thin: pick data, render a feature.
│   ├── __root.tsx          # HTML document, <head>, sign-in guard, app shell, devtools
│   ├── index.tsx           # "/": the User's Boards
│   ├── boards.$boardId.tsx # "/boards/<id>": one Board
│   ├── sign-in.tsx         # "/sign-in": request a magic link
│   ├── settings.tsx        # "/settings": display name, linked sign-ins, Delete account
│   ├── templates.tsx       # "/templates": built-in and own Templates
│   └── api/                # server-only handlers: Better Auth's endpoints, dev outbox
├── features/               # each has a README.md on what it owns
│   ├── activity/           # what happened to a Card: recording it, and the list on an open Card
│   ├── comments/           # comments on a Card: the box, the unposted ones, posting
│   ├── auth/               # magic-link sign-in, sessions, the route guard, requireUser
│   ├── board/              # Boards and their Columns
│   ├── calendar/           # a Board's calendar view: Cards on their due dates, by month
│   ├── cards/              # Cards: create, edit, move between Columns (not built yet)
│   ├── shell/              # the layout every signed-in page lives in: sidebar, its Workspace and user menu slots
│   └── workspaces/         # the named spaces Boards and Templates are in
├── components/ui/          # shared shadcn components
├── lib/                    # small shared helpers (useIsMobile)
├── db.ts                   # getDb(), migrateDb(), openMemoryDb()
├── router.tsx              # creates the router from routeTree.gen.ts, with its own query client
├── query-client.ts         # React Query defaults: how long data is fresh, offline, retries
└── routeTree.gen.ts        # generated, committed, never edited by hand
e2e/                        # Playwright specs, run against the production build
scripts/                    # dev tooling: per-worktree ports, migrate and seed, claim, branch names, Neon branches
```

A feature folder owns its components, server functions, database queries and tests. Features may import from each other's public files; routes import from features, never the other way round.

## Data flow

React Query owns the User's server data, and the router keeps the signed-in User, the Theme, the sidebar state and the tab picked last on a Card (ADR 0005). Loaders only start the fetching, so pages are server-rendered.

```mermaid
sequenceDiagram
    participant Browser
    participant Route as Route (src/routes)
    participant Cache as Query client
    participant Feature as Feature component
    participant ServerFn as Server function
    Browser->>Route: navigate
    Route->>Cache: loader: ensureQueryData
    Cache->>ServerFn: only if not cached
    ServerFn-->>Cache: typed data
    Route->>Feature: render, reading the same query
    Feature->>ServerFn: mutation (e.g. rename the User)
    Feature->>Cache: invalidate, query fetches again
```

`getRouter()` makes a query client per router (`src/query-client.ts`), so each server request has its own, and passes it to loaders as `context.queryClient`. `/settings` shows the pattern: `settingsQuery` (`src/features/settings/settings.query.ts`) says what to fetch, the loader puts it in the cache and the page reads it from there. What the server fetched is sent with the HTML, so the browser doesn't fetch it again on load. Data is fresh for 30 seconds; after that, opening the page or coming back to the tab refreshes it in the background, and a failed refresh leaves the page as it was. Offline, reads and changes fail at once rather than wait. A rename also runs `router.invalidate()`, because the User menu's name comes from the router. Signing out and Delete account clear the cache (`leaveSignedOut`), and so does the root route when it finds a different User signed in than the one the cache holds (`keepCacheFor`), as after signing in from another tab.

### Workspaces

Every Board and own Template is in a Workspace (`src/features/workspaces`), owned by one User. Sign-up makes a User's "Personal" one, and `defaultWorkspace` makes it on need for a User without. The root route's loader puts the current one in the query cache (`currentWorkspaceQuery`) for the sidebar. A Board or Template with no `workspace_id`, written by code from before Workspaces, counts as in its owner's oldest. Each User has only one so far, so the lists are still by owner.

### The Boards and Templates lists

`boardsQuery` (`src/features/board/board-queries.ts`) caches Active and Archived apart, and `templatesQuery` (`src/features/templates/template-queries.ts`) the User's own Templates, for `/templates` and the New board dialog. New on either page is a mutation that refreshes its list.

Changes made on other pages show in these lists too: a Board's name and Card count, a Template's name and counts. So every change on the Board and Template pages, except moves and Label ticks, calls `refreshBoardLists` or `refreshTemplateList`, which marks the list out of date. The next visit then waits for the new list instead of opening on the old one: the loaders use `loadBoards` and `loadTemplates`, which fetch a list that is missing or marked, with `staleReloadMode: "blocking"` (as the Board and Template pages do), because the router otherwise shows a page it has loaded before while its loader runs. `/templates` is the parent of a Template's page, so going back to it doesn't run its loader: `refreshTemplateList` fetches a cached list again at once instead. A list that is only older than 30 seconds opens at once and refreshes in the background.

### The Board and Template pages

A Board, or an own Template, is one cache entry with its Columns, Cards and Labels: `boardQuery` and `templateQuery`, keyed by its own id (`viewKey`). `/boards/<id>` loads it through `getBoard` (`findBoard`) and answers 404 ("Board not found") when the Board is missing or belongs to another User, so a 404 never reveals that someone else's Board exists. An open Board that is deleted elsewhere turns into the same page at the next refresh.

A Board has two views of that one entry, picked by `?view=`: its Columns (`ColumnList`), and a calendar of its Cards' due dates (`src/features/calendar`, with its month in `?month=`). `BoardPage` draws the header, the Label filter and the Card dialog around either, so switching view fetches nothing new and a change made in one shows in the other. What day it is comes from the browser, never the server. A Template has only its Columns.

An open Card's comments and activity are cache entries of their own, `activityQuery` (`src/features/activity`), one for each of the tabs All, Activity and Comments (a Card opens on the one picked last, which a cookie keeps), loaded a page of 50 lines at a time and only while the Card is open, so the Board's load doesn't grow with it. No loader waits for it: the Card shows first. Their keys start with the Board's `viewKey`, and React Query matches keys by their start, so `refreshView` after any change, moves and Label ticks included, refreshes the one on screen as well, without making the change wait for it. Posting a comment refreshes only these (`activityKey`). A change to the Board's entry itself (`setQueryData`) matches the whole key and leaves them alone. A comment that isn't posted yet is in the same cache (`src/features/comments/comment-draft.ts`), though it never came from the server, so that it outlives the open Card and goes when signing out clears the cache.

Most changes are plain mutations (`BoardView`): save, refresh the entry and the list, then show. Card moves, Column moves and Label ticks are instant (`src/features/board/instant-changes.ts`):

```mermaid
sequenceDiagram
    participant Page as Board page (useView)
    participant Pending as Unsaved changes (mutations)
    participant Cache as Query client
    participant ServerFn as Server function
    participant DB as Postgres (Drizzle)
    Page->>Pending: move a Card
    Pending-->>Page: show the cache with the unsaved changes on top
    Pending->>ServerFn: save, one at a time in order
    ServerFn->>DB: write
    ServerFn-->>Pending: saved
    Pending->>Cache: write the change, then refresh
    Cache-->>Page: show
```

The Board's cache entry holds only what the server has saved, so a refresh can land at any time: the page makes the unsaved changes again on top of it. A failed move is dropped with the later moves of its kind, which were made on top of it; a failed tick is dropped alone. While something is being dragged, `ColumnList` shows the board as it was at pick-up.

Server code gets the database from `getDb()` in `src/db.ts`, which reads `process.env` on each call, never at build time (ADR 0003). With `DATABASE_URL` set it talks to Neon over HTTP; otherwise it opens PGlite in this worktree's `PGLITE_DIR` (default `.pglite/`), as ADR 0001 sets out. Feature queries take the database as an argument, so unit tests pass a migrated in-memory PGlite from `openMemoryDb()` instead. A test file starts one, and each call empties it. Tables are declared in each feature's `schema.ts`; `pnpm db:generate` writes SQL migrations into `drizzle/`, which are committed, and `pnpm db:migrate` applies them to whichever database the environment points at. Locally `pnpm dev` and `pnpm test:e2e` start with `pnpm db:seed`, which migrates and then adds the known fake data from `scripts/seed.ts` if it is missing: the seed User (`seed@example.test`) and the Boards they own. Hosted environments never migrate on boot: each deploy workflow runs `pnpm db:migrate` against its own Neon branch just before deploying, and a failed migration means no deploy. Test is seeded when it is reset (a manual run of `deploy-test.yml`), and previews inherit its data. Each preview deploy also runs `pnpm db:seed --preview-tester` after migrating, which makes the preview tester (the User that "Sign in as preview tester" signs in as, from `PREVIEW_TESTER_EMAIL` on the GitHub `preview` environment) if they aren't there yet and gives them the demo Boards. A tester who is already there gets nothing, so a redeploy never undoes their edits. Without the variable it logs that it skipped seeding and the deploy carries on. Production is never seeded: a hosted seed without one of those two opt-ins is refused. On Vercel a missing `DATABASE_URL` is an error rather than a fallback to PGlite.

## Auth flow

Decided in ADR 0004: Better Auth, without passwords, with its accounts and sessions stored in the same Postgres database. Magic link is built; Google and GitHub come later. Better Auth's endpoints are served at `/api/auth/*` (`src/routes/api/auth/$.ts`). How the link is sent (Resend, or a local outbox for dev and e2e) is in `src/features/auth/README.md`.

Users are checked in three places, and each does a different job:

1. **The root route's `beforeLoad`** runs `guard()` (`src/features/auth/guard.ts`) with the User from `getCurrentUser`. Signed out, every page but `/sign-in` redirects to `/sign-in?redirect=<page>`; signed in, `/sign-in` sends the User on to that page (`safeRedirect()` keeps it on this site). The User goes on the router context, where the root document reads it to show the app shell and user menu. The guard only steers navigation.
2. **`requireUser`** (`src/features/auth/auth.functions.ts`) is middleware on every server function that reads or writes a User's data. A server function can be called directly, without the guard, so it checks the session itself: signed out it rejects with "Unauthorized", and otherwise it puts `user` on the function's context.
3. **Board queries are scoped to the owner.** Every query in `src/features/board/queries.ts` takes the owner's id and filters on `board.owner_id`; the server functions pass it from `requireUser`, never from the caller. That is where the 404 above comes from.

## Security headers

`vite.config.ts` sets them once, as a Nitro route rule for `/**`: `nosniff`, a referrer policy, and a `Content-Security-Policy` that stops other sites from framing the app. The server adds them to pages, server functions and `/api/*`; for static files the build writes them into Vercel's routing config, so `pnpm preview` serves those files without them.

`Content-Security-Policy-Report-Only` holds a stricter script policy that blocks nothing: browsers only log what it would block. Every page logs the inline scripts TanStack Start writes into its HTML. They differ per request, so enforcing the policy needs a nonce on them first.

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
- **Shared UI** in `src/components/ui/` (shadcn components) changes in its own PR.
