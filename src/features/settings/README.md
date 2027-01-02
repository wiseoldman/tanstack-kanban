# settings

The signed-in User's Settings page at `/settings` (`src/routes/settings.tsx`): two tabs kept in the URL. Account (the default) has the display name, email, linked sign-ins and Delete account; Workspace (`?tab=workspace`) renames the current Workspace.

- `queries.ts`: `readSettings`, `renameUser`, `unlinkProvider` and `deleteUser`, each scoped to one User. `deleteUser` deletes the `user` row; sessions, linked accounts, Workspaces, Boards and Templates (and their Columns, Cards and Labels) all cascade from it. It also deletes the User's unused magic links from `verification`, which has no `user_id`: Better Auth keys them by a hash of their token, with the email as it was typed inside the JSON value, so capitals are ignored when finding them.
- `settings.functions.ts`: the server functions, each behind `requireUser`. `deleteUserFn` (Delete account) deletes first, then signs the browser out, so a failed delete leaves the User signed in to try again; Better Auth's sign-out clears the cookie even once the session is gone.
- `settings.query.ts`: `settingsQuery`, what the route's loader caches and the page reads (ADR 0005).
- `display-name.ts`: the display name's rules (trimmed, not blank, at most 50 characters), safe for the browser.
- `SettingsPage.tsx`: the page. It takes its actions as props, so its tests need no server. The Workspace rename itself is in `../workspaces/rename.ts`.

Linking: Link runs Better Auth's own `linkSocial` in the browser, which leaves for Google or GitHub and comes back to `/settings` (with `?error=` when it didn't link, for example a different email). Unlink uses `unlinkProvider` instead of Better Auth's endpoint, which refuses to unlink a User's last account: here that is always allowed, because a magic link still signs the User in. Link shows only for providers this deploy configures; Unlink shows for any linked provider, so a provider that was switched off can still be unlinked. `link.test.ts` runs the link flow through `auth.handler` with a stubbed `fetch` in place of the providers.

After a rename the route refreshes `settingsQuery` and invalidates the router, so the root's guard reloads the User and the sidebar's User menu shows the new name. A name changed in another tab replaces the one in the field, unless something unsaved is typed there.
