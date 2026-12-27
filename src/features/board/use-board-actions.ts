import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
	addCardFn,
	deleteCardFn,
	updateCardFn,
} from "#/features/cards/cards.functions";
import {
	createLabelFn,
	deleteLabelFn,
	updateLabelFn,
} from "#/features/labels/labels.functions";
import { refreshTemplateList } from "#/features/templates/template-queries";

import type { BoardActions, BoardKind } from "./BoardPage";
import { expireView, refreshBoardLists, refreshView } from "./board-queries";
import {
	addColumnFn,
	deleteColumnFn,
	renameColumnFn,
} from "./boards.functions";
import type { Holder } from "./holder";
import { useInstantChanges } from "./instant-changes";

/** The changes to what is on a Board or Template, not to itself. */
export type SharedActions = Omit<BoardActions, "renameBoard" | "deleteBoard">;

interface Departure {
	save: () => Promise<unknown>;
	leave: () => Promise<void>;
}

/**
 * Every change to the Columns, Cards and Labels of one Board or Template,
 * wired to the server and the cache, for each page that shows any of them:
 * the board view and a Card's page. `saved` and `answerOf` (which hands on the
 * server's answer) do the same for a change of the page's own.
 */
export function useBoardActions(kind: BoardKind, holder: Holder) {
	const queryClient = useQueryClient();
	const instant = useInstantChanges(holder);

	/** The list this Board or Template is on shows its name and counts. */
	const refreshList = () =>
		kind === "board"
			? refreshBoardLists(queryClient)
			: refreshTemplateList(queryClient);
	const refreshAll = () =>
		Promise.all([refreshView(queryClient, holder), refreshList()]);

	/** A change to what is on the page, shown once it is saved. */
	const saving = useMutation({
		mutationFn: (save: () => Promise<unknown>) => save(),
		onSuccess: refreshAll,
		// Not waited for: the failure shows at once. In case the server changed
		// anyway, or the Board is gone.
		onError: () => void refreshAll(),
	});
	const answerOf = <T>(save: () => Promise<T>) =>
		saving.mutateAsync(save) as Promise<T>;
	const saved = async (save: () => Promise<unknown>) => {
		await answerOf(save);
	};

	const departure = useMutation({
		mutationFn: ({ save }: Departure) => save(),
		onSuccess: async (_, { leave }) => {
			await Promise.all([expireView(queryClient, holder), refreshList()]);
			await leave();
		},
	});
	/**
	 * A change that takes the User off the page: `leave` goes once it is
	 * saved, and the page doesn't show the change on its way out.
	 */
	const leaveAfter = async (
		save: Departure["save"],
		leave: Departure["leave"],
	) => {
		await departure.mutateAsync({ save, leave });
	};

	const actions: SharedActions = {
		...instant,
		addColumn: (columnName) =>
			saved(() => addColumnFn({ data: { ...holder, name: columnName } })),
		renameColumn: (columnId, columnName) =>
			saved(() => renameColumnFn({ data: { columnId, name: columnName } })),
		deleteColumn: (columnId) =>
			saved(() => deleteColumnFn({ data: { columnId } })),
		addCard: (card) => saved(() => addCardFn({ data: card })),
		updateCard: (cardId, changes) =>
			saved(() => updateCardFn({ data: { cardId, ...changes } })),
		deleteCard: (cardId) => saved(() => deleteCardFn({ data: { cardId } })),
		createLabel: async (labelName, color, cardId) => {
			const created = await answerOf(() =>
				createLabelFn({ data: { ...holder, name: labelName, color, cardId } }),
			);
			return created.id;
		},
		updateLabel: (labelId, changes) =>
			saved(() => updateLabelFn({ data: { labelId, ...changes } })),
		deleteLabel: (labelId) => saved(() => deleteLabelFn({ data: { labelId } })),
	};

	return { actions, answerOf, saved, leaveAfter, refreshAll };
}
