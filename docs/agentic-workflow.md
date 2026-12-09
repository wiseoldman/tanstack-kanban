# The agentic workflow, end to end

One task, from ticket to production, in order. Each step names what happens and links to the file that owns the rule; read that file for the details. When a rule changes, change it there, not here.

## 1. Pick a ticket and claim it

Pick an open `ready-for-agent` issue with no assignee and no open blockers. The labels are defined in [`docs/agents/triage-labels.md`](agents/triage-labels.md), blockers in [`docs/agents/issue-tracker.md`](agents/issue-tracker.md) (**Blocking**), and the query that lists such tickets in [`.claude/skills/claim/SKILL.md`](../.claude/skills/claim/SKILL.md) (**After a refusal**).

Run `/claim <issue>`. Its verdict is final: what it checks, what it refuses and when `--force` is allowed are in the same skill.

## 2. Work in a worktree, inside the Scope

Start a worktree and name its branch as `/claim` says. The branch-name rule is [ADR 0002](adr/0002-trunk-based-human-merges.md); worktrees, ports and the read-the-issue-first rule are in [`CLAUDE.md`](../CLAUDE.md) (**Working rules**, **Worktrees**).

Read the issue, then this branch's handoff in `.claude/handoffs/` if there is one. Stay inside the issue's Scope. Files that almost every task touches have their own rules in [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) (**Shared files**). To stop mid-task, write a handoff with [`/handoff`](../.claude/skills/handoff/SKILL.md).

## 3. Meet the definition of done

The list is in [`CLAUDE.md`](../CLAUDE.md) (**Definition of done**): `pnpm check`, a test for new behaviour ([`/tdd`](../.claude/skills/tdd/SKILL.md)), a Playwright spec for UI flows, and [`/verify`](../.claude/skills/verify/SKILL.md). [`/implement`](../.claude/skills/implement/SKILL.md) runs steps 3 and 4 for a ticket in one go.

## 4. Open a PR

Push the branch and open a PR into `main` with its body written by [`/pr`](../.claude/skills/pr/SKILL.md). Then:

- **CI**: the `check` job in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) is the required status check.
- **Claude review**: every non-draft PR gets an advisory review from [`.github/workflows/claude-review.yml`](../.github/workflows/claude-review.yml). It comments and never approves. Its limits, and how `@claude` mentions work, are in [`docs/agents/claude-mention.md`](agents/claude-mention.md).
- **Dependabot** opens its own PRs; how they are reviewed and why agents leave them alone is in [`docs/agents/dependabot.md`](agents/dependabot.md).

## 5. Review and merge

Agents open and comment on PRs; only the owner merges. Why, and how the `main` ruleset enforces it, is [ADR 0002](adr/0002-trunk-based-human-merges.md). [`.github/CODEOWNERS`](../.github/CODEOWNERS) makes the owner the review the ruleset needs. The deny rules in [`.claude/settings.json`](../.claude/settings.json) keep local agents from merging or pushing to `main`, and [`docs/agents/claude-mention.md`](agents/claude-mention.md) (**What it won't do**) covers the GitHub-side Claude.

## 6. Ship through the environments

The three environments and what triggers each are in [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) (**Environments**), and the decisions behind them in [ADR 0003](adr/0003-vercel-hobby-with-a-neon-branch-per-environment.md):

- **Preview**: add the `preview` label to a PR ([`.github/workflows/preview.yml`](../.github/workflows/preview.yml)).
- **Test**: each merge to `main` deploys and smoke-tests ([`.github/workflows/deploy-test.yml`](../.github/workflows/deploy-test.yml)).
- **Production**: the owner publishes a `vX.Y.Z` release and approves it. Releasing and rolling back step by step: [`docs/release.md`](release.md).

## 7. Improve the setup

After a session, run [`/retro`](../.claude/skills/retro/SKILL.md) to find what slowed the agent down or let a mistake through. Turn a rule that agents keep breaking into something that enforces it: a hook in [`.claude/settings.json`](../.claude/settings.json) (scripts in `.claude/hooks/`), or a check in `pnpm check` or CI, the way CI runs `scripts/branch-name.ts` to enforce branch names. Each change goes through steps 1 to 5 like any other task.
