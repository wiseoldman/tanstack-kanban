# cards

Cards on a board: adding them to a Column, dragging them into order and between Columns, and the Card dialog where one is edited, moved or deleted.

Every Card is in one Column (`card.column_id`, deleted with it, and so with its Board). Every query in `queries.ts` takes the signed-in User's id and only touches Cards in the Columns of that User's Boards, so another User's Card behaves exactly like a missing one. The server functions in `cards.functions.ts` take that id from `requireUser` and reject a write to anything missing with "Not found". The board view reads the Cards with its Board, through `getBoard` (board/boards.functions.ts).

- A Card has a title (trimmed, 1 to 200 characters) and a plain-text description (kept as typed, up to 10,000), both in `card-text.ts` for the browser.
- Add card, at the bottom of each Column (`AddCard`), adds one per Enter.
- Each Column lists its Cards (`CardList`) in the board's one dnd-kit context, which lives in board/ColumnList.tsx because Columns drag in it too.
- Clicking a Card opens `CardDialog` over the board, and `?card=<id>` in the URL says which: reloading or sharing the link opens the same Card, and an id that isn't on the Board opens nothing. The title saves on Enter or when leaving the box; the description when leaving its box. Move to lists the Board's Columns and moves the Card to the bottom of the one picked; Delete asks first. Labels opens the label picker, and the Card's Labels show as chips in the dialog and on the board (`features/labels`).

## Card order

A Card's `position` is a fractional key from board/position.ts, unique within its Column, so a move writes only the moved Card. `moveCard` takes the Column, which may be another on the same Board, and the Card's new index in it; the server works out the neighbours. `listCards` returns the Board's Cards Column by Column.

Cards drag by themselves: a mouse after a few pixels, touch after press and hold (so a swipe still scrolls), and the keyboard (Space, arrows, Space or Enter; Enter alone opens the Card). On a phone a Card drags only within its Column, and Move to takes it to another. `useCardOrder` shows a move at once, and rolls it back with a toast if the save fails; it and `useColumnOrder` share `useOptimisticMoves` (board/).
