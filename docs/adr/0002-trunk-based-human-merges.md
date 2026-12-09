# Trunk-based development, only a human merges

All work lands on `main` through short-lived branches and squash-merged PRs; there is no `dev` or `qa` branch. Environments come from deploys, not branches: a labelled PR gets a preview, each `main` commit deploys to test, and a versioned release with required approval goes to production (see ADR 0003). Agents may open and review PRs, but a ruleset on `main` requires an approving review, and only the repo owner merges (with admin bypass, since agent PRs are authored with the owner's token). `.github/CODEOWNERS` names the owner and the ruleset requires review from code owners, so an approval from `claude[bot]` (which has `pull-requests: write`) can't be the review that lets a PR in.

Branch names say what kind of work a branch holds: `<prefix>/<kebab-case-description>`, where the prefix is `feature/` (new features), `fix/` (bug fixes), `hotfix/` (urgent fixes that ship in a release right after they merge) or `chore/` (dependencies, docs, tooling, CI). There is no `release/` prefix, because releases are `vX.Y.Z` tags on `main` (`docs/release.md`), so a release branch would have nothing to do. `dependabot/` and `claude/` branches are exempt, since Dependabot and the Claude bot pick those names. The rule lives in `scripts/branch-name.ts`; the required `check` job runs it on every PR's head branch, and `/claim` renames a fresh worktree branch to fit it. The owner chose `feature/` over `feat/` on 2026-12-09.

## Considered Options

- **Git flow with `dev`/`qa` branches**: rejected, because long-lived branches multiply merge conflicts when several agents work in parallel.
