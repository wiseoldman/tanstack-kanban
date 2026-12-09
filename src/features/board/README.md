# board

Boards and their Columns: listing and creating Boards, and the board view where a Board is renamed or deleted and its Columns added, renamed, deleted and reordered.

Every Board belongs to one User (`owner_id`), and every Column to one Board (`board_column.board_id`, deleted with it). Every query in `queries.ts` takes the signed-in User's id and only touches that User's Boards and their Columns, so another User's behaves exactly like a missing one. The server functions in `boards.functions.ts` take that id from `requireUser`, never from the caller, and reject a write to anything missing with "Not found".

- `/` lists the User's Boards newest first (`BoardList`), with New (`NewBoardDialog`) to create a blank one.
- `/boards/<id>` is the board view (`BoardPage`), or "Board not found" (`BoardNotFound`). Click a name to rename it (`InlineName`); deletes ask first (`ConfirmDelete`). Columns sit side by side and scroll sideways on a phone (`ColumnList`), with Add column at the end (`AddColumn`).

## Column order

A Column's `position` is a fractional key (`position.ts`): the Board's Columns sort by it byte by byte (`COLLATE "C"`), and a move gives the moved Column a key between its new neighbours', so it writes that one row. `moveColumn` takes the Column's new index; the server works out the neighbours.

Columns drag by their handle with dnd-kit: mouse and touch through pointer events, and the keyboard (Space, arrows, Space). `useColumnOrder` shows a move at once, and rolls it back with a toast if the save fails.
