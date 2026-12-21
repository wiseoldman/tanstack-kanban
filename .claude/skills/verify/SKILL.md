---
name: verify
description: "Prove a change works in the real app: pnpm check, then a browser check of the production build. Use before saying work is done or opening a PR."
---

`/verify` is the gate between "I changed it" and "it's done". It complements `pnpm test:e2e` (the committed regression specs); it does not replace it. Any failed step means the work is **not done**: report it and fix the cause, never soften it to a pass.

## 1. List the pages

`/` is always checked. Add every page the diff touches. Find them from `git diff --name-only origin/main...HEAD` (after `git fetch origin main`) plus `git status --short`: each changed `src/routes/` file is its page; for a changed `src/features/` file, find **every** route that renders it (a Board component may also render on a Template page, so list both).

`/sign-in` is checked signed out, in its own browser, when you list it; list it only if the diff touches it.

A page with a record in its URL (`/boards/<id>`) needs a record the signed-in User owns. Either sign in as the seed User with `--email seed@example.test` (it owns the seeded Boards), or check it in step 3 after creating the record there.

A **not-found page** checked on purpose (a URL for a record that is missing or isn't the User's, such as `/boards/<another User's id>`) goes after `--not-found`. It passes when it answers 404 with the app's own content inside the shell, and its only errors are that 404 itself.

## 2. Run the script

```bash
node .claude/skills/verify/verify.ts [page ...] [--not-found <page>]... [--email <address>] [--keep-serving]
```

For example `node .claude/skills/verify/verify.ts /templates "/?tab=archived" --not-found /boards/00000000-0000-0000-0000-000000000000`. Quote a page with `?` or `&` in it.

It runs every fixed step in order and prints the report:

1. `pnpm check`. On failure the later steps are skipped.
2. Serves the production build with `server.ts start`, on this worktree's e2e port, from its own seeded database (`.pglite-verify/`; only a `PGLITE_DIR` set in the shell overrides it). "Refusing to seed a hosted database" means `DATABASE_URL` is set in the shell: unset it. A port clash names the port.
3. Signs in through the dev outbox (a new `verify-<uuid>@example.test` User unless `--email` is given) and checks the User menu shows, then visits `/` and each page in a fresh tab. A page fails on a console error, an uncaught exception, a failed request, any response of 400 or more, or when it doesn't render (the app never hydrated, the page has no text, or it shows the router's "Something went wrong" error boundary). Every page is checked, even after one fails. Each gets a full-page screenshot in `.verify/` (`index.png` for `/`, `/boards/42` → `boards-42.png`), and the report shows its first `h1`.
4. Stops the server, unless `--keep-serving`.

Exit 0 means `/verify: PASS`, 1 means `FAIL`, 2 means bad arguments (the usage is printed). The browser is Playwright's Chromium; where a preinstalled one must be used, set `PLAYWRIGHT_CHROMIUM_PATH`, as for `pnpm test:e2e`.

Check that each page's `h1` in the report is what that page should show, and look at the screenshot of each page the diff changes: a page can pass every check and still show the wrong thing.

## 3. Drive the changed flow

When the change is a UI flow (a form, a button, a drag), follow it the way a user would and check its result is on the page. Run step 2 with `--keep-serving`, then drive the URL it printed with the `playwright` MCP tools (`mcp__playwright__*`), signing in as the script does: on `/sign-in` type an address into **Email**, click **Email me a sign-in link**, open the `url` that `/api/dev/outbox?email=<address>` answers. Where those tools are missing, approve `playwright` in `/mcp`, or drive the flow with a throwaway Playwright script against the same URL instead. Check the console (`level: "error"`) and the network requests at the end, as step 2 does for each page: any console error, failed request or response of 400 or more fails the flow.

Then always stop the server, whatever happened:

```bash
node .claude/skills/verify/server.ts stop
```

Skip this step when the change has no UI flow.

## 4. Report

Give the script's report unchanged, then one line for the flow, if there was one:

```text
/verify: FAIL
1. pnpm check        pass
2. serve             pass  http://localhost:4391
3. browser check     fail  signed in as verify-…@example.test
   /                 pass  .verify/index.png  h1 "Boards"
   /boards/42        fail  .verify/boards-42.png
                     - console error: TypeError: cannot read 'id' of undefined
4. stop              pass  kept serving http://localhost:4391 (--keep-serving): …
flow: archive a Board from its menu   pass  it moved to the Archived tab
```

`PASS` only when the script says `PASS` and the flow passed.
