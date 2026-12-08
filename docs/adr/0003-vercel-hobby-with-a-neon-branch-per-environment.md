# Vercel Hobby, with a Neon branch per environment

The app is hosted on Vercel Hobby ($0, non-commercial use) and its data lives in Neon in `aws-eu-central-1`, with one Neon branch per environment: preview, test and production. Vercel is the only free host checked whose limits leave room for SSR and for our local PGlite setup, and Neon branching (ADR 0001) gives each environment its own database without paying for more than one project. The pieces below are listed because each one is hard to undo once secrets, branches and release habits depend on it.

- **Two Vercel projects.** `kanban-staging` holds PR previews, and its production target is **test**. `kanban` holds production only, so it is the one place production secrets live. Both run functions in `fra1` (next to the Neon region) and use their default `*.vercel.app` domains.
- **GitHub Actions deploys, not Vercel.** Vercel's Git auto-deploy is off, and every deploy goes through the Vercel CLI in Actions. Each `main` commit is built once, and that same build goes to test and later to production, so what was tested is what ships.
- **Versioned releases.** Publishing a `vX.Y.Z` GitHub Release releases that commit to production after approval in the `production` GitHub Environment. Only the owner may create `v*` tags. A commit without a green smoke run on test is refused.
- **Neon branches.** `production` is the root. `test` was branched from it once while production was still empty, then seeded, and is never reset from its parent. Each preview gets `preview/pr-<n>`, branched from `test`. Production data never leaves production.
- **Previews are opt-in.** A PR gets a preview only while it carries the `preview` label. Its Neon branch is deleted when the label is removed or the PR closes, and expires after 7 days anyway, because the Neon Free plan caps a project at 10 branches.
- **Migrations run in CI.** They run before each deploy, never at app start, and follow expand/contract so the previous build keeps working against the new schema. Rollback is `vercel rollback`, or re-releasing the previous tag.
- **Config at request time.** All environment config is read from `process.env` when a request is handled. Nothing environment-specific is baked into the build, which is what lets one build serve test and then production.

## Considered Options

- **Netlify Free**: rejected. Its 300-credit monthly cap charges 15 credits per production deploy, and the site is paused when the cap is reached, so a busy release week could take the app offline.
- **Cloudflare Free (Workers/Pages)**: rejected. The 10 ms CPU limit per request likely leaves no headroom for SSR, and its `workerd` dev server would likely break running PGlite per worktree (ADR 0001).
- **Vercel Git auto-deploy**: rejected, because it builds each environment separately, so production would run a different build from the one tested.
