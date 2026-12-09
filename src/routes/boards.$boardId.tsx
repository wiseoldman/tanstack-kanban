import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";

import {
	type BoardActions,
	BoardNotFound,
	BoardPage,
} from "#/features/board/BoardPage";
import {
	addColumnFn,
	deleteBoardFn,
	deleteColumnFn,
	getBoard,
	moveColumnFn,
	renameBoardFn,
	renameColumnFn,
} from "#/features/board/boards.functions";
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

/**
 * `?card=<id>` opens that Card over the board; `?labels=<id>,<id>` shows only
 * the Cards carrying any of those Labels. Unknown ids are ignored.
 */
interface BoardSearch {
	card?: string;
	labels?: string;
}

export const Route = createFileRoute("/boards/$boardId")({
	validateSearch: (search: Record<string, unknown>): BoardSearch => {
		const labels = serializeLabelFilter(parseLabelFilter(search.labels));
		return {
			...(typeof search.card === "string" && search.card
				? { card: search.card }
				: {}),
			...(labels ? { labels } : {}),
		};
	},
	loader: async ({ params }) => {
		const view = await getBoard({ data: { boardId: params.boardId } });
		// Another User's Board comes back null too, so it is a 404 just like a
		// missing one, never a 403 that would give away that it exists.
		if (!view) throw notFound();
		return view;
	},
	head: ({ loaderData }) => ({
		meta: [
			{
				title: loaderData
					? `${loaderData.board.name} · TanStack Kanban`
					: "Board not found · TanStack Kanban",
			},
		],
	}),
	component: BoardRoute,
	notFoundComponent: BoardNotFound,
});

function BoardRoute() {
	const { board, columns, cards, labels } = Route.useLoaderData();
	const { card: openCardId, labels: labelFilter } = Route.useSearch();
	const navigate = Route.useNavigate();
	const router = useRouter();
	const boardId = board.id;

	/**
	 * Saves, then reloads the page's data before resolving. A failed save
	 * rejects at once, so a moved Column rolls back without waiting, and
	 * reloads in the background in case the server changed anyway.
	 */
	async function saved(save: Promise<unknown>) {
		try {
			await save;
		} catch (error) {
			void router.invalidate();
			throw error;
		}
		await router.invalidate();
	}

	const actions: BoardActions = {
		renameBoard: (name) => saved(renameBoardFn({ data: { boardId, name } })),
		deleteBoard: async () => {
			await deleteBoardFn({ data: { boardId } });
			await router.navigate({ to: "/" });
		},
		addColumn: (name) => saved(addColumnFn({ data: { boardId, name } })),
		renameColumn: (columnId, name) =>
			saved(renameColumnFn({ data: { columnId, name } })),
		deleteColumn: (columnId) => saved(deleteColumnFn({ data: { columnId } })),
		moveColumn: (columnId, toIndex) =>
			saved(moveColumnFn({ data: { columnId, toIndex } })),
		addCard: (columnId, title) =>
			saved(addCardFn({ data: { columnId, title } })),
		updateCard: (cardId, changes) =>
			saved(updateCardFn({ data: { cardId, ...changes } })),
		moveCard: (cardId, columnId, toIndex) =>
			saved(moveCardFn({ data: { cardId, columnId, toIndex } })),
		deleteCard: (cardId) => saved(deleteCardFn({ data: { cardId } })),
		createLabel: (name, color, cardId) =>
			saved(
				(async () => {
					const label = await createLabelFn({ data: { boardId, name, color } });
					if (cardId) {
						await addCardLabelFn({ data: { cardId, labelId: label.id } });
					}
				})(),
			),
		updateLabel: (labelId, changes) =>
			saved(updateLabelFn({ data: { labelId, ...changes } })),
		deleteLabel: (labelId) => saved(deleteLabelFn({ data: { labelId } })),
		addCardLabel: (cardId, labelId) =>
			saved(addCardLabelFn({ data: { cardId, labelId } })),
		removeCardLabel: (cardId, labelId) =>
			saved(removeCardLabelFn({ data: { cardId, labelId } })),
	};

	/**
	 * Opening a Card adds a history entry, so Back closes it; closing replaces
	 * its entry, so Back never opens the Card again.
	 */
	function openCard(cardId: string | null) {
		void navigate({
			search: (previous) => ({ ...previous, card: cardId ?? undefined }),
			replace: cardId === null,
			resetScroll: false,
		});
	}

	/** A new filter replaces the old one in history: Back doesn't undo it. */
	function filterByLabels(labelIds: string[]) {
		void navigate({
			search: (previous) => ({
				...previous,
				labels: serializeLabelFilter(labelIds),
			}),
			replace: true,
			resetScroll: false,
		});
	}

	return (
		<BoardPage
			board={board}
			columns={columns}
			cards={cards}
			labels={labels}
			actions={actions}
			openCardId={openCardId}
			onOpenCard={openCard}
			labelFilter={parseLabelFilter(labelFilter)}
			onLabelFilterChange={filterByLabels}
		/>
	);
}
