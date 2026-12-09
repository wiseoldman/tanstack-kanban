---
name: verify
description: "Prove a change works in the real app: pnpm check, then a browser check of the production build. Use before saying work is done or opening a PR."
---

`/verify` is the gate between "I changed it" and "it's done". It complements `pnpm test:e2e` (the committed regression specs); it does not replace it. Any failed step means the work is **not done**: report it and fix the cause, never soften it to a pass.

Keep a result per step (pass, fail, or skipped because an earlier step failed) for the report.

## 1. Static checks

Run `pnpm check`. On failure, stop here: steps 2–3 are skipped, go to step 4's report.

## 2. Serve the production build

```bash
node .claude/skills/verify/server.ts start
```

It prepares its own database (`.pglite-verify/`, apart from `pnpm dev`'s; only a `PGLITE_DIR` set in the shell overrides it) with `pnpm db:seed`, as `pnpm test:e2e` does for its own folder, so it holds the same seed data: the seed User `seed@example.test` owns the fake Boards, and any new address starts with none. Then it builds, serves on this worktree's e2e port (from `scripts/worktree-env.ts`) and prints the URL. Use exactly that URL from here on. A non-zero exit fails this step: report its message (a port clash names the port; "Refusing to seed a hosted database" means `DATABASE_URL` is set in the shell, so unset it) and go to step 4.

## 3. Browser check

Drive the URL with the `playwright` MCP tools (`mcp__playwright__*`). If they are missing, the server is not approved in this session: fail this step and tell the human to approve `playwright` in `/mcp`. If the browser won't launch, fail this step: it drives the installed Chrome, so tell the human to install Chrome or set `PLAYWRIGHT_CHROMIUM_PATH` and restart the session.

**Pages**: `/`, plus every page the diff touches. Find them from `git diff --name-only origin/main...HEAD` (after `git fetch origin main`) plus `git status --short`: each changed `src/routes/` file is its page; for a changed `src/features/` file, find the routes that render it. Where the change is a UI flow (a form, a button, a drag), follow that flow the way a user would, and check its result is on the page.

**Sign in first.** Every page but `/sign-in` redirects there when signed out. Sign in through the outbox, as a person would with their inbox:

1. `browser_navigate` to `<URL>/sign-in`, type a new address such as `verify-<random>@example.test` into **Email**, and click **Email me a sign-in link**. The page must say "Check your email"; if not, fail this step.
2. `browser_navigate` to `<URL>/api/dev/outbox?email=<that address>`. It answers `{"url": "…"}`; a 404 means no link was sent, which fails this step.
3. `browser_navigate` to that `url`. It must land on `/` signed in, with the User menu in the sidebar.

Then `/sign-in` itself is checked signed out only if the diff touches it: sign out from the User menu first, and check it last.

For **each page**, in order:

1. `browser_navigate` to it.
2. `browser_snapshot`: the page **renders** when the snapshot shows the content you expect, not an empty root, an error boundary or a 404.
3. `browser_console_messages` with `level: "error"`: any entry fails the page.
4. `browser_network_requests` with `static: false` (failed static requests are still listed): any response with status ≥ 400, or a failed request, fails the page.

A **not-found page** is the one exception to 2–4: a URL for a record that is missing or isn't the User's (such as `/boards/<another User's id>`), checked on purpose. It passes when the snapshot shows the app's own not-found content inside the shell, the page's document answers 404, and the only error entries are that 404 itself: one console "Failed to load resource … 404" for the page URL and one 404 network entry for it. Any other error entry or status ≥ 400 still fails it. Report it as `pass  404 not-found, as designed`.
5. `browser_take_screenshot` with `scale: "css"`, `fullPage: true` and `filename: ".verify/<page>.png"`: `<page>` is `index` for `/`, else the path without its leading `/` and with each other `/` → `-` (`/boards/42` → `boards-42`). Report the path the tool says it saved to.

Every listed page gets all five checks, even after one fails. Then `browser_close`.

## 4. Stop and report

Always run this step, whatever failed:

```bash
node .claude/skills/verify/server.ts stop
```

Then report one line per step, ending with the verdict:

```text
/verify: FAIL
1. pnpm check        pass
2. serve             pass  http://localhost:4391
3. browser check     fail
   /                 pass  .verify/index.png
   /boards           fail  console error: TypeError: cannot read 'id' of undefined
4. stop              pass
```

`PASS` only when every step passed.
