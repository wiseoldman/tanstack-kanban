# workspaces

The named spaces a User's Boards and Templates are in (GLOSSARY.md). Each is private to its owner.

- `schema.ts`: the `workspace` table. `board` and `template` point at it, and deleting a Workspace deletes both.
- `queries.ts`: `defaultWorkspace` (the User's oldest, made as "Personal" if they have none) and `findWorkspace`. Both are scoped to the owner.
- `workspaces.functions.ts`, `workspace-queries.ts`: what the sidebar reads.
- `rename.ts`, `rename.functions.ts`: renaming, from Settings. Names follow the Board name rules.
- `CurrentWorkspace.tsx`: the Workspace shown above the sidebar's navigation.
- `migrations-testing.ts`: for migration tests.

A User gets "Personal" when they sign up (`../auth/auth.ts`), and everyone from before got it from the migration. `board.workspace_id` and `template.workspace_id` may still be null, for rows written by older code during a deploy: such a row counts as in its owner's oldest Workspace. Lists don't filter by Workspace yet, because each User has one; when they do, they must treat null that way.
