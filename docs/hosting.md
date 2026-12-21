# Hosted setup

How to put your own copy of this app on Neon and Vercel, with GitHub Actions deploying it. Local work needs none of this: see the [README](../README.md#quick-start).

Why it is set up this way: [ADR 0003](adr/0003-vercel-hobby-with-a-neon-branch-per-environment.md).

## What you need

Everything local setup needs (Node 22.18+, pnpm, the [`gh` CLI](https://cli.github.com/) logged in with `gh auth login`), plus:

- Bash, to run the setup wizard.
- A GitHub account that owns your copy of this repo, pushed to GitHub, with `.github/CODEOWNERS` naming your GitHub user.
- A [Neon](https://neon.tech) account (Free plan) and a [Vercel](https://vercel.com) account (Hobby plan).
- A Claude subscription, for the `@claude` and review workflows.

## Run the wizard

1. From the repo root, run the setup wizard and follow it:

   ```sh
   bash scripts/provision-hosting.sh
   ```

   It opens each dashboard, tells you what to click and checks what you paste back. Stop it at any time: a re-run resumes.
2. Run the **Deploy to test** workflow by hand once (`gh workflow run deploy-test.yml`). That seeds test's database.

## What it creates

- **Neon:** a `tanstack-kanban` project in Frankfurt with a `production` root branch and a `test` branch, plus an API key for GitHub Actions.
- **Vercel:** a `kanban-staging` project (PR previews, and test as its production target) behind deployment protection, a `kanban` project for production, and a CLI token.
- **GitHub:** `preview`, `test` and `production` environments with their secrets (`production` waits for your approval), rulesets for `main` and `v*` tags, the triage, claim and `preview` labels, the Claude GitHub App and the `CLAUDE_CODE_OAUTH_TOKEN` secret, and (if you choose) Dependabot alerts and security updates.

## After that

- Every push to `main` deploys to test and smoke-tests it.
- A PR labelled `preview` gets its own preview deployment and Neon branch.
- Releases to production follow [`release.md`](release.md).

The Claude token lasts one year. The wizard prints the date to rotate it by; re-run the wizard then to replace it.
