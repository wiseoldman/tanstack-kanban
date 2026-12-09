# templates

Templates (GLOSSARY.md), and creating a Board from one. Only the built-in Templates exist so far; a User's own come later.

The built-in Templates are defined in code (`builtin.ts`), not stored in the database, so they are the same for everyone and can't be edited. Each has a stable id that appears in URLs and in what the New dialog sends: `basic` (Columns To do, In progress and Done, no Labels) and `software-development` (Columns Backlog, To Do, In Progress, Code Review and Done, Labels Bug, Feature and Chore).

- `/templates` lists them (`TemplateList`), each linking to its read-only preview at `/templates/builtin/<id>`, which is the board view without any editing (`BoardPreview` in `features/board`) plus Use template (`UseTemplateDialog`). Use template asks for a Board name, creates the Board and opens it. An unknown id shows "Template not found".
- On `/`, the New dialog's "Use template" switch picks one of them (`templateChoices`).

## Copying contents

`copyContents` in `queries.ts` is the one way a new Board gets a Template's contents: it takes `TemplateContents` (Labels, and Columns with their Cards, each Card naming its Labels) and writes a new Board owned by the User with a copy of all of it, each Label under a new id. The Board doesn't remember where it came from, so later changes to a Template never reach it. `createBoardFromTemplate` calls it with a built-in Template; own Templates will read theirs into the same shape.

The copy is all or nothing. Neon over HTTP has no transactions, so instead every id is made up front and the whole copy is one SQL statement: the Board is the main insert and its Columns, Labels, Cards and Card–Label links go in data-modifying CTEs. Postgres checks the foreign keys at the end of the statement, and a failure anywhere writes nothing.
