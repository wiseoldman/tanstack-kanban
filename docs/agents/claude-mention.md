# @claude in issues and PRs

Mention `@claude` in a comment on an issue or PR, a PR review or a review comment, and Claude replies in that thread. It runs on the owner's Claude subscription through [`anthropics/claude-code-action`](https://github.com/anthropics/claude-code-action), set up in `.github/workflows/claude-mention.yml`.

## What to ask

- **On an issue**: questions about the code, or a plan. It answers and commits nothing, unless the comment explicitly asks for a code change and the issue may be worked on (see below).
- **On a PR**: questions about the diff, or a change ("@claude rename this and fix the test"). It pushes a commit to the PR's own branch, and CI runs on that commit.
- **In a review comment**: the same, about the lines the comment is on.

Only comments, reviews and review comments trigger it. Opening an issue never does, even when its title or body mentions `@claude`. Edited comments don't trigger it either, so post a new comment. Mentions on the same issue or PR are answered one at a time, in order.

## Commits on an issue

On an issue, Claude follows the same rule as any agent: it works on a ticket only if `/claim` would let it. Before Claude starts, the workflow decides whether it may commit:

- The issue must be labelled `ready-for-agent`, and `node scripts/claim.ts <n> --check` must pass. That check refuses for the same reasons `/claim` does (see `.claude/skills/claim/SKILL.md`), such as an issue already `in-progress` or assigned, or a Scope that overlaps work in progress.
- **If either fails**, or the check errors, Claude is told it may not commit, and its file-edit, commit and push tools are denied (the gate step's `deny` list in the workflow). It answers in a comment and says why it can't make a change that was asked for. This is decided by the workflow, not the model.
- **If both pass**, Claude answers by default and commits only when the comment explicitly asks for a code change. It then commits to a new `claude/issue-<n>-…` branch and replies with a link for opening the PR. It doesn't open the PR itself.
- When Claude has pushed a branch for an issue, a second job labels the issue `in-progress`, so `/claim` refuses it to other agents. It doesn't assign anyone. That job has the only token that can write issues, and it runs apart from Claude.

Once an issue is `in-progress`, later mentions on it can't commit, since the claim check refuses it. Open the PR from Claude's branch and ask for further changes there.

## Who can trigger it

Only people with write access to the repo. The repo is public, so a stranger's `@claude` must do nothing: it would spend the owner's quota and is an opening for prompt injection. Two gates enforce this:

1. The job's `if:` runs only when the comment or review author is `OWNER` or `COLLABORATOR`. Anyone else's mention skips the job, so no runner starts and no secret is read.
2. The action then checks that the actor has write access, which also turns away read-only collaborators. Bots are not allowed (`allowed_bots` is empty).

To check gate 1, mention `@claude` from an account with no access to the repo. The workflow's run under Actions shows the `claude` job as skipped. To check gate 2, add an account as a read-only collaborator and do the same: the job starts, and the action stops it with a permission error before Claude runs.

## What it won't do

It never merges, approves, pushes to `main` or force-pushes. Otherwise it follows `CLAUDE.md` like any other agent.

- **The `main` ruleset is the hard boundary for `main`.** Changes reach `main` only through a PR with an approving review, and force pushes are refused. Only admins bypass, and only through a PR. The Claude App is not an admin.
- **Deny rules in the workflow are a guard, not a boundary.** They block `gh pr merge`, `gh pr review`, `gh api` and forced, deleting or `main` pushes, and Claude is told the same. They are what stops it from approving an owner's PR and then merging it, and from force-pushing a PR branch. A determined workaround in the shell could still get past them, so keep that in mind before asking `@claude` to act on untrusted text.

## Setup

- The repo secret `CLAUDE_CODE_OAUTH_TOKEN` holds the owner's token, made with `claude setup-token`. It's the only secret the job sees.
- The job's own `GITHUB_TOKEN` reads issues and PRs for the claim check. Only the separate `mark in-progress` job can write issues with it.
- The [Claude GitHub App](https://github.com/apps/claude) must be installed on the repo. The action signs in as the App, so its replies come from `claude[bot]`. Its pushes also trigger CI, which pushes made with the built-in `GITHUB_TOKEN` would not. The job's own `GITHUB_TOKEN` is read-only and is kept out of `.git/config`.
- Comment events run the workflow file on `main`, so changes to the workflow take effect only once they are merged.
