# board

Boards and their columns: loading a board, adding, renaming and reordering columns.

Every Board belongs to one User (`owner_id`). Every query in `queries.ts` takes the signed-in User's id and only touches that User's Boards, so another User's Board behaves exactly like a missing one. The server functions in `boards.functions.ts` take that id from `requireUser`, never from the caller.

- `/` lists the User's Boards newest first (`BoardList`), with New (`NewBoardDialog`) to create a blank one.
- `/boards/<id>` shows the Board's name (`BoardPage`), or "Board not found" (`BoardNotFound`). The board view ticket builds the real page.
