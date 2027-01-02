# workspaces

The named spaces a User's Boards and Templates are in (GLOSSARY.md). Each is private to its owner.

- `schema.ts`: the `workspace` table. `board` and `template` point at it, and deleting a Workspace deletes both.
- `queries.ts`: `defaultWorkspace` (the User's oldest, made as "Personal" if they have none) and `findWorkspace`. Both are scoped to the owner.
- `workspaces.functions.ts`, `workspace-queries.ts`: what the sidebar reads.
- `CurrentWorkspace.tsx`: the Workspace shown above the sidebar's navigation.
- `migrations-testing.ts`: for migration tests.

A User gets "Personal" when they sign up (`../auth/auth.ts`), and everyone from before got it from the migration. Every Board and Template is in one: `board.workspace_id` and `template.workspace_id` are required. Lists don't filter by Workspace yet.
