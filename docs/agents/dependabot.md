# Dependabot

`.github/dependabot.yml` keeps npm packages (read through `pnpm-lock.yaml`) and GitHub Actions up to date. Each week (Europe/Copenhagen time) it opens:

- one PR per ecosystem with every minor and patch update grouped together;
- one PR per major update, so a breaking change is reviewed alone.

At most 5 version-update PRs per ecosystem are open at once. Security updates are separate from this file and stay on.

## How Dependabot PRs are reviewed and merged

- **CI runs as usual.** The `check` job runs on every Dependabot PR, the same as any other PR.
- **No Claude review.** GitHub doesn't give secrets to workflows that Dependabot triggers, so the Claude review can't run. That's expected, not a failure to fix.
- **The owner reviews and merges.** As with every PR, only a human merges. Read the changelog for major updates before merging.
- **Agents leave Dependabot PRs alone** unless an issue asks for something. If a major update needs code changes, open an issue for it and do the work on a normal branch; don't push to Dependabot's branch.
- **Don't edit `.github/dependabot.yml` to silence an update.** Close the PR, or comment `@dependabot ignore this major version`, and say why.

## Known gap: pnpm 12 lockfile

pnpm 12 writes `pnpm-lock.yaml` as two YAML documents when the project pins a pnpm version, as `packageManager` does here. Dependabot's dependency graph doesn't detect dependencies in that format yet ([GitHub changelog](https://github.blog/changelog/2025-01-09-dependabot-now-supports-npm-12-pnpm-11-and-12-and-bun-1-4/)). As a result:

- version updates (this config) still run;
- Dependabot alerts and security updates are **not** created for npm packages, and existing alerts may close.

Until GitHub fixes this, run `pnpm audit` when you need to check npm packages for advisories. GitHub Actions are not affected. If the Dependabot tab under Insights → Dependency graph shows an error for `npm`, record it here.
