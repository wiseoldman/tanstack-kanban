# templates

Templates (GLOSSARY.md): the built-in ones, a User's own, and creating a Board from either.

## Built-in Templates

The built-in Templates are defined in code (`builtin.ts`), not stored in the database, so they are the same for everyone and can't be edited. Each has a stable id that appears in URLs and in what the New dialog sends: `basic` (Columns To do, In progress and Done, no Labels) and `software-development` (Columns Backlog, To Do, In Progress, Code Review and Done, Labels Bug, Feature and Chore). Each links from `/templates` to its read-only preview at `/templates/builtin/<id>`, which is the board view without any editing (`BoardPreview` in `features/board`) plus Use template. An unknown id shows "Template not found".

## Own Templates

A User's own Template is a row in `template` (`schema.ts`): a name, an owner and a Workspace (`features/workspaces`), deleted with either. Make template puts it in the Board's Workspace. Its Columns and Labels point at it with `template_id` the way a Board's point at the Board with `board_id`; the database checks that each Column and Label has exactly one of the two. Its Cards hang off its Columns as usual. So the Column, Card and Label queries and server functions serve Templates too: those that take a parent take a `Holder` (`{ boardId }` or `{ templateId }`, `board/holder.ts`), and those that take an id check that it is on one of the User's Boards or Templates. `queries.ts` here has the Template's own: list (newest first, with how many Columns and Labels each holds), find, create (empty), rename and delete. Names follow a Board's rules and may repeat.

- `/templates` (`TemplateList`) lists the built-in Templates, then the User's own in the current Workspace (`features/workspaces`), each linking to its page. New (`NewTemplateDialog`) creates an empty one, named by the User, and opens it. The User's own load through React Query (`template-queries.ts`), which the New board dialog shares; any change that shows in either must call `refreshTemplateList`, and one that creates a Board `refreshBoardLists` (`features/board`).
- `/templates/<id>` is an own Template in the same board view as a Board (`BoardView` and `BoardPage` with `kind="template"`): Columns, Cards, the Card dialog, the Labels panel and picker, and drag and drop. Its header is one row like a Board's: the name (click to rename) and a ⋯ "Template actions" menu with Add column, Labels, Use template, Copy to workspace and Delete template. A Template has no Label filter and ignores `?labels=`, and its menu has no Make template. With no Columns yet, it has an Add column button on the page too. It is one cache entry (`templateQuery`), loaded and saved like a Board (board/README.md). Deleting asks first, then goes back to `/templates`; Boards made from it stay as they are. Another User's Template, or an id that isn't one, shows "Template not found".
- Copy to workspace, in an own Template's actions menu (`CopyTemplateDialog`), makes a copy with the same name and contents in another of the User's Workspaces (`copyTemplate`), leaving the User where they are. It isn't offered with only one Workspace, nor on built-in Templates, which show in every one.
- Make template, in a Board's header actions menu (`MakeTemplateDialog`), copies the Board's Columns, Cards, Labels and Card–Label links into a new Template the User names, and opens it (`makeTemplate`).
- Use template, on any Template's page (a button on a built-in one, `UseTemplateDialog`; a menu item on an own one, `UseTemplateMenuDialog`), asks for a Board name, creates the Board and opens it. On `/`, the New dialog's "Use template" switch picks a built-in Template or, after them, an own one (`allTemplateChoices`).

The name dialogs share `NameDialog`.

## Copying contents

Every copy goes through `TemplateContents` (`builtin.ts`): Labels, and Columns with their Cards, each Card naming its Labels. `readContents` reads a User's Board or Template into that shape; `copyContents` writes it into a new Board, and `makeTemplate` and `copyTemplate` into a new Template, each Label under a new id. Neither remembers where it came from, so later changes to one never reach the other. `createBoardFromTemplate` takes a built-in Template's id or an own Template's.

A copy is all or nothing. Neon over HTTP has no transactions, so instead every id is made up front and the whole copy is one SQL statement (`writeCopy`): the new Board or Template is the main insert and its Columns, Labels, Cards and Card–Label links go in data-modifying CTEs. Postgres checks the foreign keys at the end of the statement, and a failure anywhere writes nothing.
