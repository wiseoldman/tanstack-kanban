import type { CardChanges } from "#/features/cards/schema";
import type { LabelColor } from "#/features/labels/label-text";

import type { BoardActions } from "./BoardPage";

/**
 * The page's `actions` narrowed to one open Card among `cards`, which are all
 * the Board's: what the Card dialog and the Card's page need of them.
 */
export function openCardActions(
	actions: Pick<
		BoardActions,
		| "updateCard"
		| "moveCard"
		| "tickLabel"
		| "createLabel"
		| "updateLabel"
		| "deleteLabel"
	>,
	cards: ReadonlyArray<{ id: string; columnId: string }>,
	cardId: string,
) {
	return {
		actions: {
			update: (changes: CardChanges) => actions.updateCard(cardId, changes),
			/** Below the last Card in the Column. */
			moveTo: (columnId: string) => {
				const below = cards.filter(
					(card) => card.columnId === columnId && card.id !== cardId,
				);
				actions.moveCard(cardId, columnId, below.length);
			},
		},
		labelActions: {
			add: (labelId: string) => actions.tickLabel(cardId, labelId, true),
			remove: (labelId: string) => actions.tickLabel(cardId, labelId, false),
			create: async (name: string, color: LabelColor) => {
				await actions.createLabel(name, color, cardId);
			},
			update: actions.updateLabel,
			delete: actions.deleteLabel,
		},
	};
}
