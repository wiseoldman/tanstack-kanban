# Dependabot

`.github/dependabot.yml` opens weekly version-update PRs for npm packages and GitHub Actions: one grouped PR per ecosystem for minor and patch updates, and one PR per major update. Read the config for the details.

## How Dependabot PRs are reviewed and merged

- **CI runs as usual.** The `check` job runs on every Dependabot PR, the same as any other PR.
- **No Claude review.** The Claude review needs repository secrets, and GitHub doesn't give secrets to runs that Dependabot triggers. That's expected, not a failure to fix.
- **The owner reviews and merges.** Read the changelog for major updates before merging.
- **Agents leave Dependabot PRs alone** unless an issue asks for something. If a major update needs code changes, open an issue for it and do the work on a normal branch.
- **To skip an update**, close the PR or comment `@dependabot ignore this major version` and say why, rather than editing `.github/dependabot.yml`.

## Pinned actions

Every action in `.github/workflows/` is pinned to the full commit SHA of a release, with that release in a comment on the same line, so an action changes only through a reviewed PR:

```yaml
- uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
```

- **Updating:** Dependabot's weekly PRs change the SHA and the comment together. Keep the comment on the `uses:` line and naming an exact release, or Dependabot updates the SHA but not the comment.
- **Adding or changing one by hand:** take the SHA from the action's own repository, not a fork: `git ls-remote --tags https://github.com/<owner>/<repo> 'v1.2.3*'`. If a `v1.2.3^{}` line is printed, use its SHA: that is the commit, and the other line is only the tag object.
- **No security alerts:** GitHub [doesn't create Dependabot alerts for actions pinned to a SHA](https://docs.github.com/en/actions/reference/security/secure-use), so the weekly PRs are how security fixes in actions arrive. Don't let them pile up.
- **The Vercel CLI is not covered.** Dependabot doesn't read `VERCEL_CLI` in `deploy-test.yml`, `release.yml` and `preview.yml`. Update it by hand, to the same exact version in all three and in the rollback command in `docs/release.md`.

## Security updates

Security updates and Dependabot alerts are repository settings (Settings → Code security), not part of `dependabot.yml`. Check there whether they are on.

## Known gap: pnpm 12 lockfile

pnpm 12 writes `pnpm-lock.yaml` as two YAML documents when the project pins a pnpm version, as `packageManager` does here. GitHub's [changelog entry on pnpm 12 support](https://github.blog/changelog/2025-01-09-dependabot-now-supports-npm-12-pnpm-11-and-12-and-bun-1-4/) lists a known limitation: the dependency graph doesn't detect dependencies in that format yet. As a result:

- version updates (this config) still run;
- Dependabot alerts and security updates are **not** created for npm packages, even with the settings on.

Until GitHub fixes this, run `pnpm audit` when you need to check npm packages for advisories. This gap is about npm only; for actions, see [Pinned actions](#pinned-actions). If the Dependabot tab under Insights → Dependency graph shows an error for `npm`, record it here.
