# Releasing and rolling back production

Production is the `kanban` Vercel project. It only ever runs a build that was already deployed to test and passed the smoke test there: `.github/workflows/release.yml` ships the stored build of a `main` commit and rebuilds nothing (ADR 0003).

## Release a version

1. Pick a commit on `main` whose **Deploy to test** run is green, `test-smoke` job included. Usually that is the latest `main` commit.
2. Publish a release on it (only the owner creates `v*` tags):

   ```bash
   gh release create v1.2.3 --target <sha> --generate-notes
   ```

   Leave out `--target` to release the tip of `main`.
3. The **Release** workflow starts. Its `verify` job has no secrets and fails at once, before anyone is asked to approve, if:
   - the tag is not `vX.Y.Z`, or points at a commit that is not on `main`;
   - the commit's latest `test-smoke` check run is missing or not green;
   - the build that smoke run tested (`build-<sha>`, stored by the same run) has expired or was never made.
4. The `deploy` job waits for approval in the `production` GitHub Environment. Approve it from the run page, or with `gh run view <run-id> --web`. Releases reach this point one at a time, in order, and none is dropped: when several wait, reject the stale ones.
5. After approval it migrates production's database with the released commit's migrations (`pnpm db:migrate`). If that fails, nothing is deployed. Then it deploys `build-<sha>` to `kanban` as production. Last, it fetches the production domain and fails unless the page names that same commit.

Only the `deploy` job runs in the `production` environment, so only it sees production secrets. A release run's ref is its tag and a hand-started run's ref is `main`, so if the `production` environment ever gets deployment branch rules, they must allow both `v*` tags and `main`.

## Check which build is live

Every page carries the commit its build came from:

```bash
curl -s https://<kanban-domain>/ | grep -o '<meta name="build-sha" content="[^"]*"'
```

Run the same against test's domain: when test and production print the same SHA, they run the same build. Local builds say `dev`. PR previews show the PR's merge commit, which is on neither the branch nor `main`.

## Roll back

Migrations follow expand/contract (ADR 0003), so the previous build keeps working against the current schema. Rolling back the app never needs a database rollback.

**Fastest: `vercel rollback`.** This points production at the previous production deployment within seconds, without running any workflow:

```bash
pnpm dlx vercel@68.9.0 rollback --token "$VERCEL_TOKEN" --scope <team>   # run in a folder linked to kanban
```

You can also use **Instant Rollback** on the `kanban` project's Deployments page. After a rollback, Vercel stops assigning the production domain to new production deployments. A later release then deploys but does not go live, and its final check fails saying so. Undo the rollback once the fix is released: run `vercel promote <deployment-url>` with that release's deployment URL (in its run summary), or use **Undo Rollback** in the dashboard.

**Through the workflow: re-release the previous tag.** This goes through the same checks and approval as any release:

- Within 30 days of its run, open the Release run for the previous tag and use **Re-run all jobs**.
- Later than that, start the workflow by hand for the previous tag:

  ```bash
  gh workflow run release.yml -f tag=v1.2.2
  ```

## The 90-day limit

`deploy-test.yml` keeps each commit's build for **90 days** (`retention-days: 90`). A tag whose commit is older than that can no longer be released or re-released: `verify` fails with "The build for … has expired" (or "No stored build", once GitHub has deleted the record).

To get that code back into production, fix forward. Revert or re-apply the change on `main`. Deploy to test then builds and smoke-tests the new commit, and you release that commit under a new tag.
