# workspaces

The named spaces a User's Boards and Templates are in (GLOSSARY.md). Each is private to its owner.

- `schema.ts`: the `workspace` table. `board` and `template` point at it, and deleting a Workspace deletes both.
- `queries.ts`: `listWorkspaces`, `createWorkspace`, `findWorkspace`, `defaultWorkspace` (the User's oldest, made as "Personal" if they have none), and for Board and Template queries `targetWorkspace` (where a new one goes) and `inWorkspace` (which a list shows). All are scoped to the owner. There is no limit on how many a User has; limits and Board keys are per User, across them all.
- `workspaces.functions.ts`, `workspace-queries.ts`: the list, and which one this tab shows.
- `WorkspaceSwitcher.tsx`: the switcher above the sidebar's navigation, and `RememberWorkspace`.
- `rename.ts`, `rename.functions.ts`: renaming, from Settings. Names follow the Board name rules.
- `migrations-testing.ts`: for migration tests.

A User gets "Personal" when they sign up (`../auth/auth.ts`), and everyone from before got it from the migration. `board.workspace_id` and `template.workspace_id` may still be null, for rows written by older code during a deploy: such a row counts as in its owner's oldest Workspace.

## Which Workspace a page shows

The tab holds the id in the query cache (`currentWorkspaceIdQuery`). It is set, never fetched, so switching in one tab doesn't change another, and whatever a page creates goes in the Workspace it shows. A cookie (`remembered.ts`) keeps the one switched to last, which the server reads, so a page renders in it at once. The Boards and Templates lists are cached per Workspace. The loader of a Board, Card or own Template calls `showWorkspace`, so a link into another Workspace switches to it; switching away from such a page goes to its list.
