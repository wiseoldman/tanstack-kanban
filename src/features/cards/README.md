# cards

Cards on a board: adding them to a Column, dragging them into order and between Columns, and the Card dialog where one is edited, moved or deleted.

Every Card is in one Column (`card.column_id`, deleted with it, and so with its Board or Template). Every query in `queries.ts` takes the signed-in User's id and only touches Cards in the Columns of that User's Boards and own Templates (`features/templates`), which work the same way, so another User's Card behaves exactly like a missing one. The server functions in `cards.functions.ts` take that id from `requireUser` and reject a write to anything missing with "Not found". The board view reads the Cards with its Board or Template, through `readView` (board/view.ts).

- A Card has a title (trimmed, 1 to 200 characters) and a description in Markdown (up to 10,000), both limits in `card-text.ts` for the browser.
- Add card, at the bottom of each Column (`AddCard`), opens the New card dialog (`NewCardDialog`), where the User fills in a Card before it exists: its title (required, focused), description, Labels from the label picker, due date and Column (a select of the Board's Columns, starting on the one whose Add card was clicked). Create card, or Enter in the title box, adds it at the bottom of that Column and closes the dialog; Cancel or Escape creates nothing. Picking Labels only changes the dialog's selection, but a Label created, recoloured or deleted from the picker changes the Board at once, and a new one stays there even if the Card is cancelled. A failed save keeps the dialog open with everything as typed, and shows a toast. `addCard` writes the Card, its due date and its Labels in one statement, so either all of it is saved or none of it; a Label that isn't on the Column's Board rejects the whole Card.
- Each Column lists its Cards (`CardList`) in the board's one dnd-kit context, which lives in board/ColumnList.tsx because Columns drag in it too.
- Clicking a Card opens `CardDialog` over the board, and `?card=<id>` in the URL says which: reloading or sharing the link opens the same Card, and an id that isn't on the Board opens nothing. The dialog opens with focus on itself, not in the title, so a keypress can't replace the title. The title reads as the Card's heading (large, semibold, a border only on hover and focus) and is edited in place: it saves on Enter or when leaving the box; the description when leaving its box. Fresh data from the server replaces what is in a box only if the User hasn't changed it: unsaved text stays, and wins when saved. A Card deleted elsewhere closes its dialog. Move to lists the Board's Columns and moves the Card to the bottom of the one picked; Delete card, in destructive red, asks first. On a phone the footer stacks Move to above Delete card; on a desktop Move to sits left and Delete card right. Labels opens the label picker, the Board's Labels dialog over the Card dialog with a tick box per Label (Escape closes only that), and the Card's Labels show as chips in the dialog and on the board (`features/labels`).
- When a dialog closes, focus goes back to where the User was. `BoardPage` decides, through each dialog's `onCloseAutoFocus`, since neither dialog has a button of its own for Radix to go back to. The Card dialog goes to the Card's button, wherever the Card is by then, also when its change is saved only after closing. In the calendar that is the day's "+3 more" button when its list opened the Card or it hides the Card. A Card that isn't shown any more (deleted, filtered out, due in another month) sends focus to the selected view's tab, or to the actions menu on a Template. The New card dialog goes to the Add card button that opened it.

## Descriptions

Saved as Markdown and edited formatted, in both dialogs (why, and what the User may find in the saved text: ADR 0006).

- `DescriptionBox` is what the dialogs use. It loads `DescriptionEditor` (Tiptap, a large chunk) when a dialog first shows it. Until then the Markdown is there to read, in a box of the same height. If the editor can't be loaded, a plain text box takes its place.
- `description-markdown.ts` holds the formats and turns Markdown into the editor's document and back. What isn't one of the formats stays text, as typed. So does a numbered list that doesn't count up, since the editor numbers lists itself. `description-keys.ts` has what keys do in lists and code blocks.
- The User formats by typing Markdown (`# `, `- `, `1. `, `> `, three backticks, `**bold**`, `[text](address)`) or with Tiptap's shortcuts (Ctrl or Cmd with B, I or E). Enter starts a new paragraph and Shift+Enter a new line.
- Or from the `/` menu (`description-menu.ts`, shown by `DescriptionMenu`): `/` typed at the start of a line lists the formats, and typing on filters them. Up, Down and Enter, a click or a tap pick one; the `/` text goes away and that line, not the rest of its paragraph, gets the format. In a list, that item leaves the list unless the format is that list's own. A `/` elsewhere, in a code block, pasted or there already opens nothing. Escape closes the menu, not the dialog. When nothing matches, the menu says so, and Enter is a new line again. A path like `/etc/hosts` closes it.
- The `/` menu is inside the dialog, not in a portal: the dialogs are modal. Focus stays in the text, so picking doesn't save, and a screen reader follows `aria-activedescendant` and a status line.
- Tab leaves the editor, as in any text box. In a list, Ctrl or Cmd with `]` indents an item and with `[` moves it back out.
- A description that the User opened but didn't change, or changed back, saves nothing, even where the editor would write its Markdown differently.
- Text over the limit is never cut off. The box says how much too long it is. The Card dialog doesn't save it and stays open, and the New card dialog can't create the Card, until it is shorter.
- Clicking a link opens it in a new tab.
- Tests use `description-testing.ts`, because jsdom lacks parts of the browser the editor needs.

## Due dates

A Card on a Board can have a due date (`card.due_on`): a day, with no time or time zone, handled as "YYYY-MM-DD" (`due-date.ts`). `DueDatePicker`, in the Card dialog and the New card dialog, is a button that opens a calendar; picking a day closes it. With a date, Clear due date sits under the calendar, which scrolls above it on a short screen. In the Card dialog a pick saves at once: the button shows the new date meanwhile, but the Card's face waits for the save like any other edit. Quick changes save one after another, and a failed save brings the old date back with a toast.

`DueDate` shows it with a clock icon, under the Labels on the Card's face and on the picker's button. It turns red once the day has passed, in every Column, because the app can't tell when a Card is finished; an open page checks every 30 seconds. Which day is today depends on where the User is, which the server doesn't know, so the server renders only the icon and the browser fills in the date.

Cards on a Template have none: `BoardPage` offers the picker only on a Board, `addCard` and `updateCard` refuse one, and copying to or from a Template leaves it out (`readContents`, templates/queries.ts).

## Card order

A Card's `position` is a fractional key from board/position.ts, unique within its Column, so a move writes only the moved Card. `moveCard` takes the Column, which may be another on the same Board, and the Card's new index in it; the server works out the neighbours. `listCards` returns the Board's Cards Column by Column.

Cards drag by themselves: a mouse after a few pixels, touch after press and hold (so a swipe still scrolls), and the keyboard (Space, arrows, Space or Enter; Enter alone opens the Card). On a phone a Card drags only within its Column, and Move to takes it to another. A move shows at once, and goes back with a toast if the save fails (`useInstantChanges`, board/).
