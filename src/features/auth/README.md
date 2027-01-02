# auth

Sign-in with magic links, Google and GitHub, sessions and the route guard (ADR 0004).

- `schema.ts`: Better Auth's `user`, `session`, `account` and `verification` tables.
- `auth.ts`: `createAuth()` (Better Auth on our Postgres, magic-link plugin, Google and GitHub where configured, accounts linked by verified email) and `getSessionUser()`. Its `user` hooks apply the display name rules (`../settings/display-name.ts`) and accept only `https://` profile images: a new User's name is cut to fit and a bad image dropped, while an update that breaks a rule gets a 400. A new User also gets their "Personal" Workspace there (`features/workspaces`); if that fails, sign-up still succeeds and they get it when first needed. Unit tests run it on in-memory PGlite; `providers.test.ts` fakes Google's and GitHub's endpoints with a stubbed `fetch`.
- `settings.ts`: auth config from `process.env` at request time. Locally links go to the outbox; a Vercel deploy needs `BETTER_AUTH_SECRET`, `RESEND_API_KEY` and `RESEND_FROM`. Google and GitHub are on when `GOOGLE_CLIENT_ID`/`_SECRET` or `GITHUB_CLIENT_ID`/`_SECRET` are set, never on previews. `scripts/wizards/oauth-providers.sh` registers them for test and production.
- `providers.ts`: the provider ids (`google`, `github`), safe for the browser.
- `sender.ts`, `outbox.ts`, `outbox-endpoint.ts`: the Resend and outbox senders, and `GET /api/dev/outbox?email=…`, which answers 404 on every Vercel deploy.
- `preview-tester.ts`: `POST /api/preview/tester-sign-in`, behind the sign-in page's **Sign in as preview tester** button. Only on a preview deploy with `PREVIEW_TESTER_EMAIL` set (`settings.ts` decides; elsewhere the button is hidden and the endpoint answers 404). It asks Better Auth for a magic link for that email, keeps the link instead of emailing it, and redirects to it, so it is an ordinary verified magic-link sign-in. Every other link, the tester's from the email form included, still goes through the sender.
- `server.ts`: `getAuth()`, the app's instance. Server-only.
- `auth.functions.ts`: `getCurrentUser` for the guard, `getSignInProviders` for the sign-in page's buttons, and the `requireUser` middleware that every server function reading a User's data must use.
- `guard.ts`: the root route's `beforeLoad`, and `safeRedirect()`.
- `SignInPage.tsx`, `UserMenu.tsx`, `auth-client.ts`: the UI and Better Auth's browser client.

Routes: `src/routes/sign-in.tsx`, `src/routes/api/auth/$.ts` (Better Auth's endpoints), `src/routes/api/dev/outbox.ts`, `src/routes/api/preview/tester-sign-in.ts`.

## How magic links and provider tokens are stored

- **Magic links**: only a SHA-256 hash of the link's token, in `verification`. The token itself is only in the link that was sent.
- **Google and GitHub tokens**: access and refresh tokens in `account`, encrypted with `BETTER_AUTH_SECRET`. Google's id token isn't stored, since Better Auth would keep it plain and nothing reads it. Rows from before #285 may hold plain tokens until that User next signs in with the provider, which replaces them. Sign-in never reads the stored tokens, so changing the secret doesn't lock anyone out.
