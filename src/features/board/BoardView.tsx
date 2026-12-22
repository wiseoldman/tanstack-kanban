import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import type { ComponentProps } from "react";

import { cardRef, findCard } from "#/features/cards/card-identifier";
import {
	addCardFn,
	deleteCardFn,
	moveCardFn,
	updateCardFn,
} from "#/features/cards/cards.functions";
import {
	parseLabelFilter,
	serializeLabelFilter,
} from "#/features/labels/filter";
import {
	addCardLabelFn,
	createLabelFn,
	deleteLabelFn,
	removeCardLabelFn,
	updateLabelFn,
} from "#/features/labels/labels.functions";
import { refreshTemplateList } from "#/features/templates/template-queries";

import { type BoardActions, type BoardKind, BoardPage } from "./BoardPage";
import { refreshBoardLists } from "./board-queries";
import {
	addColumnFn,
	deleteColumnFn,
	moveColumnFn,
	renameColumnFn,
} from "./boards.functions";
import type { KeyOutcome } from "./EditKeyDialog";
import type { Holder } from "./holder";
import type { BoardKeyChange } from "./queries";

/**
 * The board view's search params: `?card=MAL-12` opens the Card with that
 * Card identifier (any case) over the board, and so does `?card=<id>`, for
 * older links and Template Cards; `?labels=<id>,<id>` shows only the Cards
 * carrying any of those Labels. Unknown identifiers and ids are ignored.
 */
export interface BoardSearch {
	card?: string;
	labels?: string;
}

/** `validateSearch` for a route that shows the board view. */
export function validateBoardSearch(
	search: Record<string, unknown>,
): BoardSearch {
	const labels = serializeLabelFilter(parseLabelFilter(search.labels));
	return {
		...(typeof search.card === "string" && search.card
			? { card: search.card }
			: {}),
		...(labels ? { labels } : {}),
	};
}

type PageProps = ComponentProps<typeof BoardPage>;

/**
 * The board view of a Board or an own Template, wired to the server: every
 * change saves, then reloads the route's data and marks the Boards or
 * Templates list out of date. `rename` and `remove` save
 * the Board's or Template's own name and deletion; after a delete,
 * `afterDelete` leaves the page. The open Card and the Label filter live in
 * the URL: `onSearch` writes them there. `makeTemplate`, on a Board, puts
 * Make template in the header's actions menu; `makeBoard`, on a
 * Template, puts Use template there. `archive`, on an active Board, puts
 * Archive board there; the caller leaves the page once it resolves. An
 * `archived` Board shows the Archived badge, and `unarchive` puts Unarchive
 * board in the menu; the page reloads once it resolves. `changeKey`, on a
 * Board, puts Edit key there, starting from `boardKey`; once a new key is
 * saved the page reloads, so every Card shows it.
 */
export function BoardView({
	kind,
	holder,
	name,
	columns,
	cards,
	labels,
	search,
	onSearch,
	rename,
	remove,
	afterDelete,
	makeTemplate,
	makeBoard,
	archive,
	archived,
	unarchive,
	boardKey,
	changeKey,
}: {
	kind: BoardKind;
	holder: Holder;
	name: string;
	columns: PageProps["columns"];
	cards: PageProps["cards"];
	labels: PageProps["labels"];
	search: BoardSearch;
	/** Writes the search params; `replace` keeps Back from undoing it. */
	onSearch: (
		update: (previous: BoardSearch) => BoardSearch,
		replace: boolean,
	) => void;
	rename: (name: string) => Promise<unknown>;
	remove: () => Promise<unknown>;
	afterDelete: () => Promise<void>;
	makeTemplate?: (name: string) => Promise<void>;
	makeBoard?: (name: string) => Promise<void>;
	archive?: () => Promise<void>;
	archived?: boolean;
	unarchive?: () => Promise<void>;
	boardKey?: string | null;
	/** Saves a new key: the Board, or why it wasn't saved. */
	changeKey?: (key: string) => Promise<BoardKeyChange>;
}) {
	const router = useRouter();
	const queryClient = useQueryClient();

	/**
	 * The list this Board or Template is on shows its name and counts. Every
	 * change refreshes it, even one that doesn't show there: it only costs a
	 * fetch on the next visit.
	 */
	const refreshList = () =>
		kind === "board"
			? refreshBoardLists(queryClient)
			: refreshTemplateList(queryClient);

	/**
	 * Saves, then reloads the page's data before resolving. A failed save
	 * rejects at once, so a moved Column rolls back without waiting, and
	 * reloads in the background in case the server changed anyway.
	 */
	async function saved(save: Promise<unknown>) {
		try {
			await save;
		} catch (error) {
			void reload();
			throw error;
		}
		await reload();
	}

	/** The list first: on a Template, reloading the page reloads it too. */
	async function reload() {
		await refreshList();
		await router.invalidate();
	}

	const actions: BoardActions = {
		renameBoard: (next) => saved(rename(next)),
		deleteBoard: async () => {
			await remove();
			await refreshList();
			await afterDelete();
		},
		addColumn: (columnName) =>
			saved(addColumnFn({ data: { ...holder, name: columnName } })),
		renameColumn: (columnId, columnName) =>
			saved(renameColumnFn({ data: { columnId, name: columnName } })),
		deleteColumn: (columnId) => saved(deleteColumnFn({ data: { columnId } })),
		moveColumn: (columnId, toIndex) =>
			saved(moveColumnFn({ data: { columnId, toIndex } })),
		addCard: (card) => saved(addCardFn({ data: card })),
		updateCard: (cardId, changes) =>
			saved(updateCardFn({ data: { cardId, ...changes } })),
		moveCard: (cardId, columnId, toIndex) =>
			saved(moveCardFn({ data: { cardId, columnId, toIndex } })),
		deleteCard: (cardId) => saved(deleteCardFn({ data: { cardId } })),
		createLabel: async (labelName, color, cardId) => {
			const created = createLabelFn({
				data: { ...holder, name: labelName, color, cardId },
			});
			await saved(created);
			return (await created).id;
		},
		updateLabel: (labelId, changes) =>
			saved(updateLabelFn({ data: { labelId, ...changes } })),
		deleteLabel: (labelId) => saved(deleteLabelFn({ data: { labelId } })),
		addCardLabel: (cardId, labelId) =>
			saved(addCardLabelFn({ data: { cardId, labelId } })),
		removeCardLabel: (cardId, labelId) =>
			saved(removeCardLabelFn({ data: { cardId, labelId } })),
	};

	/**
	 * Saves the key with `change`, and reloads the page once it is saved, so
	 * every Card shows it.
	 */
	async function editKey(
		change: NonNullable<typeof changeKey>,
		key: string,
	): Promise<KeyOutcome> {
		const result = await change(key);
		if ("error" in result) return result.error;
		await reload();
		return "saved";
	}

	/**
	 * Opening a Card writes its identifier (its id on a Template) and adds a
	 * history entry, so Back closes it; closing replaces its entry, so Back
	 * never opens the Card again.
	 */
	function openCard(cardId: string | null) {
		onSearch(
			(previous) => ({
				...previous,
				card: cardId === null ? undefined : cardRef(cards, cardId),
			}),
			cardId === null,
		);
	}

	/**
	 * A new filter replaces the old one in history: Back doesn't undo it.
	 * The change applies to the latest URL, not the one on screen, so quick
	 * choices in a row all count.
	 */
	function filterByLabels(update: (labelIds: string[]) => string[]) {
		onSearch(
			(previous) => ({
				...previous,
				labels: serializeLabelFilter(update(parseLabelFilter(previous.labels))),
			}),
			true,
		);
	}

	return (
		<BoardPage
			kind={kind}
			board={{ name, key: boardKey }}
			columns={columns}
			cards={cards}
			labels={labels}
			actions={actions}
			openCardId={findCard(cards, search.card)?.id}
			onOpenCard={openCard}
			labelFilter={parseLabelFilter(search.labels)}
			onLabelFilterChange={filterByLabels}
			onMakeTemplate={makeTemplate}
			onUseTemplate={makeBoard}
			onArchive={archive}
			archived={archived}
			onUnarchive={unarchive && (() => saved(unarchive()))}
			onEditKey={changeKey && ((key) => editKey(changeKey, key))}
		/>
	);
}
