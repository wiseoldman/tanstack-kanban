# settings

The signed-in User's Settings page at `/settings` (`src/routes/settings.tsx`): display name, email, linked sign-ins and Delete account.

- `queries.ts`: `readSettings`, `renameUser`, `unlinkProvider` and `deleteAccount`, each scoped to one User. `deleteAccount` deletes the `user` row; sessions, linked accounts, Boards and Templates (and their Columns, Cards and Labels) all cascade from it.
- `settings.functions.ts`: the server functions, each behind `requireUser`. `deleteAccountFn` signs the browser out first, so Better Auth clears the session cookie, then deletes.
- `display-name.ts`: the display name's rules (trimmed, not blank, at most 50 characters), safe for the browser.
- `SettingsPage.tsx`: the page. It takes its actions as props, so its tests need no server.

Linking: Link runs Better Auth's own `linkSocial` in the browser, which leaves for Google or GitHub and comes back to `/settings` (with `?error=` when it didn't link, for example a different email). Unlink uses `unlinkProvider` instead of Better Auth's endpoint, which refuses to unlink a User's last account: here that is always allowed, because a magic link still signs the User in. `link.test.ts` runs the link flow through `auth.handler` with a stubbed `fetch` in place of the providers.

After a rename the route invalidates the router, so the root's guard reloads the User and the sidebar's User menu shows the new name.
