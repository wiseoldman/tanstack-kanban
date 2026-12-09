# board

Boards and their Columns: listing and creating Boards, and the board view where a Board is renamed or deleted and its Columns added, renamed, deleted and reordered. The Cards in those Columns are in `features/cards`, and the Board's Labels in `features/labels`.

Every Board belongs to one User (`owner_id`), and every Column to one Board (`board_column.board_id`, deleted with it, and its Cards with it). Every query in `queries.ts` takes the signed-in User's id and only touches that User's Boards and their Columns, so another User's behaves exactly like a missing one. The server functions in `boards.functions.ts` take that id from `requireUser`, never from the caller, and reject a write to anything missing with "Not found".

- `/` lists the User's Boards newest first (`BoardList`), with New (`NewBoardDialog`) to create one: blank, or with its "Use template" switch on, from a Template (`features/templates`).
- `/boards/<id>` is the board view (`BoardPage`), or "Board not found" (`BoardNotFound`). Its header holds the Board's name, then Add column and Delete board; on a phone the name truncates so the buttons stay on-screen. A second row holds the Labels panel and the Label filter (`?labels=`), both from `features/labels`. Add column opens a dialog that asks for the Column's name and adds it at the end of the Board (`AddColumnDialog`). Click a name to rename it (`InlineName`); deletes ask first (`ConfirmDelete`). Columns sit side by side and scroll sideways on a phone (`ColumnList`). `?card=<id>` opens that Card's dialog over the board.
- `BoardPreview` is the board view read-only, for a built-in Template's preview: the same layout with nothing to rename, drag, add, delete or open, and a slot for header actions such as Use template.

## Column order

A Column's `position` is a fractional key (`position.ts`): the Board's Columns sort by it byte by byte (`COLLATE "C"`), and a move gives the moved Column a key between its new neighbours', so it writes that one row. `moveColumn` takes the Column's new index; the server works out the neighbours.

Columns drag by their handle with dnd-kit: the mouse, touch (press and hold) and the keyboard (Space, arrows, Space). Columns and Cards drag in one `DndContext` in `ColumnList`, since a Card can be dropped into another Column: each drag's data says which it is, and the collision detection keeps a Column among Columns and a Card among the Cards of the Column under it. `useColumnOrder` shows a move at once, and rolls it back with a toast if the save fails; it and the Cards' `useCardOrder` are built on `useOptimisticMoves`.
