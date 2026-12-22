import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { parseMonth } from "#/features/calendar/month";
import { cardRef, findCard } from "#/features/cards/card-identifier";
import {
	addCardFn,
	deleteCardFn,
	updateCardFn,
} from "#/features/cards/cards.functions";
import {
	parseLabelFilter,
	serializeLabelFilter,
} from "#/features/labels/filter";
import {
	createLabelFn,
	deleteLabelFn,
	updateLabelFn,
} from "#/features/labels/labels.functions";
import { refreshTemplateList } from "#/features/templates/template-queries";

import {
	type BoardActions,
	type BoardKind,
	BoardPage,
	type BoardViewMode,
} from "./BoardPage";
import { expireView, refreshBoardLists, refreshView } from "./board-queries";
import {
	addColumnFn,
	deleteColumnFn,
	renameColumnFn,
} from "./boards.functions";
import type { KeyOutcome } from "./EditKeyDialog";
import type { Holder } from "./holder";
import { useInstantChanges } from "./instant-changes";
import type { BoardKeyChange } from "./queries";

/**
 * The board view's search params: `?card=MAL-12` opens the Card with that
 * Card identifier (any case) over the board, and so does `?card=<id>`, for
 * older links and Template Cards; `?labels=<id>,<id>` shows only the Cards
 * carrying any of those Labels; `?view=calendar` shows the calendar instead
 * of the Columns, and `?month=2026-12` that month in it instead of the current
 * one. Unknown identifiers, ids, views and months are ignored.
 */
export interface BoardSearch {
	card?: string;
	labels?: string;
	view?: "calendar";
	month?: string;
}

/** `validateSearch` for a route that shows the board view. */
export function validateBoardSearch(
	search: Record<string, unknown>,
): BoardSearch {
	const labels = serializeLabelFilter(parseLabelFilter(search.labels));
	const month = parseMonth(search.month);
	return {
		...(typeof search.card === "string" && search.card
			? { card: search.card }
			: {}),
		...(labels ? { labels } : {}),
		...(search.view === "calendar" ? { view: "calendar" } : {}),
		...(month ? { month } : {}),
	};
}

type PageProps = ComponentProps<typeof BoardPage>;

/**
 * The board view of a Board or an own Template, wired to the server.
 * `columns`, `cards` and `labels` come from `useView`, so moves and Label
 * ticks show in them at once; every other change shows once it is saved and
 * the cache refreshed. Each of those also refreshes the Boards or
 * Templates list, even one that doesn't show there: it only costs a fetch.
 *
 * `rename` and `remove` save the Board's or Template's own name and deletion;
 * `leave` goes to the list it was on, after a delete or an archive. The open
 * Card, the Label filter, the view and its month live in the URL: `onSearch` writes them there.
 * `makeTemplate`, on a Board, puts Make template in the header's actions
 * menu; `makeBoard`, on a Template, puts Use template there. `archive`, on an
 * active Board, puts Archive board there. An `archived` Board shows the
 * Archived badge, and `unarchive` puts Unarchive board in the menu.
 * `changeKey`, on a Board, puts Edit key there, starting from `boardKey`.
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
	leave,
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
	leave: () => Promise<void>;
	makeTemplate?: (name: string) => Promise<void>;
	makeBoard?: (name: string) => Promise<void>;
	archive?: () => Promise<unknown>;
	archived?: boolean;
	unarchive?: () => Promise<unknown>;
	boardKey?: string | null;
	/** Saves a new key: the Board, or why it wasn't saved. */
	changeKey?: (key: string) => Promise<BoardKeyChange>;
}) {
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
	const answerOf = <T,>(save: () => Promise<T>) =>
		saving.mutateAsync(save) as Promise<T>;
	const saved = async (save: () => Promise<unknown>) => {
		await answerOf(save);
	};

	/** A change that takes the User back to the list. */
	const departure = useMutation({
		mutationFn: (save: () => Promise<unknown>) => save(),
		onSuccess: async () => {
			await Promise.all([expireView(queryClient, holder), refreshList()]);
			await leave();
		},
	});

	const actions: BoardActions = {
		...instant,
		renameBoard: (next) => saved(() => rename(next)),
		deleteBoard: async () => {
			await departure.mutateAsync(remove);
		},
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

	/** A key that can't be used isn't a failed save: it comes back as why. */
	async function editKey(
		save: NonNullable<typeof changeKey>,
		key: string,
	): Promise<KeyOutcome> {
		const outcome = await answerOf(() => save(key));
		return "error" in outcome ? outcome.error : "saved";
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

	/**
	 * Each view and month is a history entry, so Back goes to the one before.
	 * The month goes with the calendar, which next opens on the current one.
	 */
	function showView(view: BoardViewMode) {
		onSearch(
			(previous) => ({
				...previous,
				view: view === "calendar" ? view : undefined,
				month: undefined,
			}),
			false,
		);
	}

	/** From the latest URL, as with the filter, so quick clicks all count. */
	function showMonth(
		update: (month: string | undefined) => string | undefined,
	) {
		onSearch(
			(previous) => ({
				...previous,
				month: update(parseMonth(previous.month)),
			}),
			false,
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
			// The router keeps params that validateBoardSearch left out, so what
			// isn't a view or a month still gets here.
			view={search.view === "calendar" ? "calendar" : "board"}
			onViewChange={showView}
			month={parseMonth(search.month)}
			onMonthChange={showMonth}
			onMakeTemplate={makeTemplate}
			onUseTemplate={makeBoard}
			onArchive={
				archive &&
				(async () => {
					await departure.mutateAsync(archive);
				})
			}
			archived={archived}
			onUnarchive={unarchive && (() => saved(unarchive))}
			onEditKey={changeKey && ((key) => editKey(changeKey, key))}
		/>
	);
}
