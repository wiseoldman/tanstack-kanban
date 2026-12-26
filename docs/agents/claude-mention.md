# @claude in issues and PRs

Mention `@claude` in a comment on an issue or PR, a PR review or a review comment, and Claude replies in that thread. It runs on the owner's Claude subscription through [`anthropics/claude-code-action`](https://github.com/anthropics/claude-code-action), set up in `.github/workflows/claude-mention.yml`.

## What to ask

- **On an issue**: questions about the code, or a plan. It answers and commits nothing, unless the comment explicitly asks for a code change and the issue may be worked on (see below).
- **On a PR**: questions about the diff, or a change ("@claude rename this and fix the test"). It pushes a commit to the PR's own branch, and CI runs on that commit.
- **In a review comment**: the same, about the lines the comment is on.

It answers only on issues and PRs that we opened (see "Who can trigger it").

Only comments, reviews and review comments trigger it. Opening an issue never does, even when its title or body mentions `@claude`. Edited comments don't trigger it either, so post a new comment. Mentions on the same issue or PR are answered one at a time, in order.

## Commits on an issue

On an issue, Claude follows the same rule as any agent: it works on a ticket only if `/claim` would let it. Before Claude starts, the workflow decides whether it may commit:

- `node scripts/claim.ts <n> --check --unattended` must pass. That check refuses for the same reasons `/claim` does (see `.claude/skills/claim/SKILL.md`), such as an issue already `in-progress` or assigned, or a Scope that overlaps work in progress. `--unattended` also refuses anything not labelled `ready-for-agent`: a plain claim accepts `ready-for-human`, but those need a person, and nobody watches the bot. The workflow makes no GitHub call of its own for this; claim is the only check.
- **If it refuses**, or the check errors, Claude is told it may not commit, and its file-edit, commit and push tools are denied (the gate step's `deny` list in the workflow). It answers in a comment and says why it can't make a change that was asked for. Whether Claude may commit is decided by the workflow, not the model. The denial itself is a guard like the other deny rules, not a boundary (see "What it won't do"): it matches command text, and Bash can still write files, so a determined workaround in the shell could get past it.
- **If it passes**, Claude answers by default and commits only when the comment explicitly asks for a code change. It then commits to a new `claude/issue-<n>-…` branch and replies with a link for opening the PR. It doesn't open the PR itself.
- When Claude has pushed a branch for an issue, a second job labels the issue `in-progress`, so `/claim` refuses it to other agents. It doesn't assign anyone. That job has the only token that can write issues, and it runs apart from Claude.

Once an issue is `in-progress`, later mentions on it can't commit, since the claim check refuses it. Open the PR from Claude's branch and ask for further changes there.

## Who can trigger it

Only people with write access to the repo, and only on threads we opened. The repo is public, so a stranger's `@claude` must do nothing: it would spend the owner's quota and is an opening for prompt injection. A stranger's issue or PR is the same opening even when the owner writes the mention, because its title, body and diff all reach Claude. Two gates enforce this:

1. The job's `if:` checks two authors. If either fails, the job is skipped, so no runner starts and no secret is read.
   - **The mention's author** (comment or review) is `OWNER` or `COLLABORATOR`.
   - **The author of the issue or PR** is `OWNER`, `COLLABORATOR`, or one of this repo's own bots: `claude[bot]`, `github-actions[bot]` or `dependabot[bot]`.
2. The action then checks that the actor has write access, which also turns away read-only collaborators. Bots are not allowed (`allowed_bots` is empty).

To use Claude on a stranger's issue, read it first, then open an issue of your own in your own words and mention `@claude` there.

To check gate 1, use an account with no access to the repo. Each of these leaves a run under Actions with the `claude` job skipped:

- That account mentions `@claude` on one of our issues.
- That account opens an issue, and the owner mentions `@claude` on it.
- That account opens a PR from a fork, and the owner mentions `@claude` in a review comment on it.

To check gate 2, add an account as a read-only collaborator and have it mention `@claude` on one of our issues: the job starts, and the action stops it with a permission error before Claude runs.

## What it reads on a thread

The action gives Claude the issue or PR, the mention, and the thread's earlier comments and reviews. Strangers can comment on our threads too, so `include_comments_by_actor` in the workflow limits those comments and reviews to:

- the repo owner
- whoever opened the thread, and whoever wrote the mention, both checked by gate 1
- the three bots above

Everyone else's comments, reviews and review comments are left out of the prompt. The list takes usernames, not roles, so when a collaborator joins, add their name to it, or Claude sees their earlier comments only on threads they opened or mention it on.

To check it, have an account with no access comment on one of our issues, then mention `@claude` there. In the run's log, the text under `===== FINAL PROMPT =====` is what Claude was given, and that comment should be missing from it.

Two things the list doesn't cover:

- **Claude can still look things up.** The list decides what the prompt holds. A command such as `gh issue view --comments` could still fetch a stranger's comment, so don't ask Claude to act on one.
- **Dependabot quotes others.** Its PR bodies include release notes written by the packages' authors.

## What it won't do

It never merges, approves, pushes to `main` or force-pushes. Otherwise it follows `CLAUDE.md` like any other agent.

- **The `main` ruleset is the hard boundary for `main`.** Changes reach `main` only through a PR with an approving review, and force pushes are refused. Only admins bypass, and only through a PR. The Claude App is not an admin.
- **Deny rules in the workflow are a guard, not a boundary.** They block `gh pr merge`, `gh pr review`, `gh api` and forced, deleting or `main` pushes, and Claude is told the same. They are what stops it from approving an owner's PR and then merging it, and from force-pushing a PR branch. A determined workaround in the shell could still get past them, so keep that in mind before asking `@claude` to act on untrusted text.

## Limits

Both Claude workflows, this one and the PR auto-review (`.github/workflows/claude-review.yml`), have a turn limit and a time limit. They keep a run that loops or wanders off from using up the owner's subscription quota or Actions minutes.

| Workflow | Turn limit | Time limit | One run at a time |
| --- | --- | --- | --- |
| `@claude` responder | 30 turns | 30 minutes (job) | Per issue or PR; later mentions wait their turn |
| PR auto-review | 15 turns | 13 minutes for Claude, 15 for the job | Per PR; a newer push cancels the running review |

A turn is one round of Claude's reply and the tool calls in it, the `num_turns` in the run's log.

**When a run hits a limit:**

- **Turn limit:** Claude stops and the run fails. The responder's reply comment is updated to show the error, with a link to the run. The auto-review posts a comment on the PR saying it stopped early and why.
- **Time limit:** the responder's job is cancelled and its reply comment stays as it was when time ran out. The auto-review's Claude step fails, and the review posts the same "stopped early" comment.
- **What stays:** a push is all-or-nothing, so nothing is half-pushed. Commits the responder pushed before the limit stay on the branch, and commits it hadn't pushed are lost. Inline comments the review had already posted stay.

**Tuning:**

- **Turns:** set the repo variable `CLAUDE_MENTION_MAX_TURNS` or `CLAUDE_REVIEW_MAX_TURNS` (Settings → Secrets and variables → Actions → Variables, or `gh variable set CLAUDE_REVIEW_MAX_TURNS --body 20`). It takes effect on the next run, with no PR. Delete the variable to go back to the default, which is in each workflow's `claude_args`. A variable is needed because the action skips itself on a PR that changes its workflow file, so a limit changed in the file can't be tried out before merge.
- **Time:** change `timeout-minutes` in the workflow file through a PR. Keep the review's Claude step about two minutes under its job. The steps before it take seconds, so that leaves time for the "stopped early" comment; if the job's time runs out first, the run is cancelled and no comment is posted.
- **To see a limit work:** set a turn variable to `1`, trigger a run (a `@claude` mention on a throwaway issue, or a throwaway PR), check that it stops and leaves its note, then delete the variable.

**What a run costs:** runs count against the owner's Claude subscription usage limits, the same as interactive Claude Code sessions, not per token. The log's `total_cost_usd` is what the run would have cost on the API, a useful measure of size. The first `@claude` replies took 4 to 10 turns, under a minute and $0.08 to $0.10 each. A responder run that writes code and uses all 30 turns costs several times that. The auto-review's 15 turns is a starting guess, since each inline comment takes a turn: if reviews of large PRs often stop at the limit, raise `CLAUDE_REVIEW_MAX_TURNS`.

## Setup

- The repo secret `CLAUDE_CODE_OAUTH_TOKEN` holds the owner's token, made with `claude setup-token`. It's the only secret the job sees.
- The job's own `GITHUB_TOKEN` reads issues and PRs for the claim check. Only the separate `mark in-progress` job can write issues with it.
- The [Claude GitHub App](https://github.com/apps/claude) must be installed on the repo. The action signs in as the App, so its replies come from `claude[bot]`. Its pushes also trigger CI, which pushes made with the built-in `GITHUB_TOKEN` would not. The job's own `GITHUB_TOKEN` is read-only and is kept out of `.git/config`.
- Comment events run the workflow file on `main`, so changes to the workflow take effect only once they are merged.
