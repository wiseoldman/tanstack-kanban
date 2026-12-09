# Trunk-based development, only a human merges

All work lands on `main` through short-lived branches and squash-merged PRs; there is no `dev` or `qa` branch. Environments come from deploys, not branches: a labelled PR gets a preview, each `main` commit deploys to test, and a versioned release with required approval goes to production (see ADR 0003). Agents may open and review PRs, but a ruleset on `main` requires an approving review, and only the repo owner merges (with admin bypass, since agent PRs are authored with the owner's token). `.github/CODEOWNERS` names the owner and the ruleset requires review from code owners, so an approval from `claude[bot]` (which has `pull-requests: write`) can't be the review that lets a PR in.

## Considered Options

- **Git flow with `dev`/`qa` branches**: rejected, because long-lived branches multiply merge conflicts when several agents work in parallel.
