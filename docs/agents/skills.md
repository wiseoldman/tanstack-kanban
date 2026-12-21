# Agent skills

The skills in `.claude/skills/` are committed, editable copies of the stable `engineering` and `productivity` skills from [mattpocock/skills](https://github.com/mattpocock/skills), installed with:

```bash
npx skills@latest add mattpocock/skills -a claude-code --copy
```

`skills-lock.json` records the upstream commit and hash of each skill.

## Where to start

- `/ask-matt`: not sure which skill fits? It routes you.
- `/grill-me` or `/grill-with-docs`: get interviewed about a plan until it's sharp (the second also updates `GLOSSARY.md` and ADRs).
- `/to-spec`, then `/to-tickets`: turn a plan into a spec issue, then into tracer-bullet issues with blocking links.
- `/triage`: move issues through the triage labels.
- `/claim`: take a ticket before starting it. Refuses on Scope overlap with `in-progress` issues or open PRs (local skill, see below).
- `/implement` or `/tdd`: build a ticket test-first.
- `/verify`: prove a change works before calling it done or opening a PR (local skill, see below).
- `/code-review`: review a diff against the standards and the originating issue.
- `/pr`: shape a PR description.
- `/research`: investigate a question and save a cited write-up to `docs/research/`.
- `/handoff`: save the session's state for the next agent.
- `/teach`: learn a concept step by step. It writes lessons into the folder you run it from, so run it from a separate learning folder outside this repo (for example `~/projects/tanstack-learning`), not from the repo root.

Per-repo configuration lives in `docs/agents/` (`issue-tracker.md`, `triage-labels.md`, `domain.md`, `dependabot.md`, `claude-mention.md`), not in the skills. Edit those files rather than the skills when the setup changes.

## Local skills

Not from upstream, so `npx skills update` leaves them alone:

- `claim`: wraps `scripts/claim.ts`, which checks labels, blockers, `touches-schema` and Scope overlap before assigning the issue and adding `in-progress`. `--force` (overlaps only) is for the human owner.
- `verify`: one command, `verify.ts [pages] [--not-found <page>] [--email <address>] [--keep-serving]`, runs the fixed part: `pnpm check`, serves the production build on the worktree's e2e port (`server.ts start|stop`), signs in through the dev outbox, checks `/` plus the given pages in Playwright's Chromium (`browser-check.ts`), saves screenshots to `.verify/` (gitignored) and prints the per-step report with PASS or FAIL. The failure rules are in its `SKILL.md`. The Playwright MCP server in `.mcp.json` (`playwright-mcp.ts` pins `@playwright/mcp`) is needed only to drive the changed UI flow, with `--keep-serving`. The script's tests run with `pnpm test:tooling` (`node --test`, in a real Chromium), which CI's `check` job runs after installing Chromium; `pnpm check` stays browser-free. It complements `pnpm test:e2e` rather than replacing it.

## Impeccable (design)

[Impeccable](https://impeccable.style) is a design skill from a separate source, installed for Claude Code at project scope with:

```bash
pnpm dlx impeccable install --providers=claude --scope=project --yes
pnpm dlx impeccable hooks on
```

- `.claude/skills/impeccable/`: the `/impeccable` skill (`/impeccable critique`, `polish`, `adapt`, `audit` and more; `SKILL.md` lists them). `scripts/impeccable` is a launcher that fetches a native engine, checked against `engine-checksums.txt`, into `~/.impeccable/` on first use.
- `.claude/agents/impeccable-*.md`: helper agents the skill hands work to.
- `.impeccable/config.json`: project settings (design checks on, finding limits). Biome ignores `.impeccable/` because Impeccable rewrites the file itself.
- `PRODUCT.md` (repo root, created by `/impeccable init`): the product facts Impeccable reads before any design work.

The design checks (hooks that review UI edits and do a deeper pass when Claude stops) go into `.claude/settings.local.json`, which is gitignored, and consent goes into `.impeccable/config.local.json`. So each machine runs the two commands above once to get them; the committed files alone give only the skill. `npx skills update` doesn't touch Impeccable: re-run the install command with `--force` to update it.

## Local changes to upstream skills

- `handoff`: saves to `.claude/handoffs/<branch>.md` (gitignored) instead of the OS temp folder, and points durable state at the GitHub issue.
- `implement`: ends by pushing the branch and opening a PR whose body is written with `/pr`.
- `pr`: an Evidence section on screenshots: take before and after shots with `scripts/pr-screenshots.ts`, commit them to `.pr-<n>/`, remove them in the next commit and link them by that commit's SHA.
- `wizard`: `open_url` in `template.sh` ignores `explorer.exe`'s exit status, which is 1 even when the URL opened, so Windows no longer warns about a failed browser open. Wizards built from the template (such as `scripts/provision-hosting.sh`) carry the same library.

## Updating

```bash
npx skills@latest update -p
```

An update overwrites local changes. After updating, run `git diff .claude/skills` and re-apply the changes listed above before committing.
