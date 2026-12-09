# labels

Labels on a Board and the Cards that carry them: the Labels panel, the Card dialog's label picker, the chips on Cards, and the board view's Label filter.

A Label belongs to one Board (`label.board_id`, deleted with it) and has a name and one of eight fixed colours (`LABEL_COLORS` in `label-text.ts`: teal, green, blue, purple, yellow, orange, red, pink), stored by name and checked by the database. Names are trimmed, 1 to 40 characters, and unique on their Board whatever their case. `card_label` records which Cards carry which Labels; deleting the Card or the Label deletes its rows, so deleting a Label takes it off every Card. The queries make sure a Card only carries Labels of its own Board.

Every query in `queries.ts` takes the signed-in User's id and only touches Labels and Cards on that User's Boards, so another User's behaves exactly like a missing one. The server functions in `labels.functions.ts` take that id from `requireUser` and reject a write to anything missing, or a Label from another Board than the Card's, with "Not found". The board view reads the Labels, and each Card's `labelIds`, with its Board through `getBoard` (board/boards.functions.ts).

- **Labels panel** (`LabelsPanel`), from the board header: lists the Board's Labels by name. Click a name to rename it, the swatch to recolour it, the bin to delete it after confirming. New label adds one, in the first colour the Board doesn't use yet (`nextLabelColor`).
- **Label picker** (`LabelPicker`), in the Card dialog: a Popover with a Command list of the Board's Labels, ticked when the Card carries them; picking one adds or removes it. Typing a name the Board has no Label for offers Create, which adds the Label and puts it on the Card.
- **Chips** (`LabelChips`): a Card shows its Labels in their colours, on the board and in its dialog. The colour classes are in `label-colors.ts`.
- **Filter** (`LabelFilter`, `filter.ts`), in the board header: shows only the Cards carrying any of the chosen Labels. The choice lives in `?labels=<id>,<id>`, so it survives a reload and can be shared; ids that aren't the Board's Labels are ignored, and Clear filter removes it. Dragging a Card while some are hidden places it next to the shown Card it was dropped by (`unfilteredIndex`), and hidden Cards keep their places.
