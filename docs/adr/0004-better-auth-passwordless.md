# Better Auth, sign-in without passwords

Users sign in with Better Auth, and its sessions and accounts are stored in the app's own Postgres (Neon when hosted, PGlite locally), so auth data lives with Boards and follows the same migrations. There are three sign-in methods: magic link, Google and GitHub. There are no passwords, so the app never stores them and needs no reset flow. If a magic link and an OAuth provider use the same verified email, they lead to the same User. Hosted environments send magic-link emails through Resend. Locally and in e2e, the sender logs each link and keeps it in an in-process outbox that Playwright and `/verify` read, so neither development nor CI needs email secrets. Google and GitHub run only on staging's fixed domain and in production, because their callback URLs have to be registered in advance and Vercel preview URLs change on every deploy. Each provider's button shows only when that provider is configured.

## Considered Options

- **Email and password**: rejected because it brings password storage, resets and strength rules, and the three methods above cover everyone.
- **A hosted auth service (Clerk, Auth0)**: rejected because it adds a second store of user data outside our Postgres and Neon branches, and a vendor lock-in that would be harder to undo than a library.
