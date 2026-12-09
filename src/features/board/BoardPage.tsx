import { Trash2Icon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "#/components/ui/button";
import { CardDialog } from "#/features/cards/CardDialog";
import type { Card, CardChanges } from "#/features/cards/schema";
import { useCardOrder } from "#/features/cards/use-card-order";

import { AddColumnDialog } from "./AddColumnDialog";
import { BOARD_NAME_MAX_LENGTH } from "./board-name";
import { ColumnList } from "./ColumnList";
import { ConfirmDelete } from "./ConfirmDelete";
import { InlineName } from "./InlineName";
import type { Board, Column } from "./schema";
import { useColumnOrder } from "./use-column-order";

/**
 * What the board view can change. Each resolves once the change is saved and
 * the page's data reloaded; a rejection means it wasn't saved.
 */
export interface BoardActions {
	renameBoard: (name: string) => Promise<void>;
	/** Deletes the Board for good; the caller then leaves the page. */
	deleteBoard: () => Promise<void>;
	addColumn: (name: string) => Promise<void>;
	renameColumn: (columnId: string, name: string) => Promise<void>;
	deleteColumn: (columnId: string) => Promise<void>;
	moveColumn: (columnId: string, toIndex: number) => Promise<void>;
	/** Adds a Card at the bottom of the Column. */
	addCard: (columnId: string, title: string) => Promise<void>;
	updateCard: (cardId: string, changes: CardChanges) => Promise<void>;
	/** Moves a Card to `toIndex` among the Cards of `columnId`. */
	moveCard: (
		cardId: string,
		columnId: string,
		toIndex: number,
	) => Promise<void>;
	deleteCard: (cardId: string) => Promise<void>;
}

/** A Card as the board view needs it: shown in its Column, or open. */
type CardOnBoard = Pick<Card, "id" | "columnId" | "title" | "description">;

/**
 * `/boards/<id>`: a header with the Board's name, which renames on click, Add
 * column and Delete board, and below it the Columns side by side to rename,
 * delete and drag into order, each with its Cards to add and drag. Clicking a Card asks `onOpenCard` to open
 * it; the open Card (`openCardId`) shows in the Card dialog, and an id that
 * isn't one of the Board's Cards is ignored.
 */
export function BoardPage({
	board,
	columns,
	cards,
	actions,
	openCardId,
	onOpenCard,
}: {
	board: Pick<Board, "name">;
	columns: ReadonlyArray<Pick<Column, "id" | "name">>;
	/** The Board's Cards, Column by Column, in order. */
	cards: ReadonlyArray<CardOnBoard>;
	actions: BoardActions;
	openCardId?: string;
	/** Opens a Card, or with null closes the one open. */
	onOpenCard: (cardId: string | null) => void;
}) {
	const order = useColumnOrder(columns, actions.moveColumn, () =>
		toast.error("Couldn't move the column, so it's back where it was."),
	);
	const cardOrder = useCardOrder(cards, actions.moveCard, () =>
		toast.error("Couldn't move the card, so it's back where it was."),
	);
	const openCard = cardOrder.cards.find((card) => card.id === openCardId);

	function moveCard(cardId: string, columnId: string, toIndex: number) {
		void cardOrder.move(cardId, columnId, toIndex);
	}

	/** Moves a Card below the last one in `columnId`. */
	function moveCardToBottom(cardId: string, columnId: string) {
		const below = cardOrder.cards.filter(
			(card) => card.columnId === columnId && card.id !== cardId,
		);
		moveCard(cardId, columnId, below.length);
	}

	async function deleteCard(cardId: string) {
		await actions.deleteCard(cardId);
		onOpenCard(null);
	}

	function deleteBoard() {
		actions
			.deleteBoard()
			.catch(() => toast.error("Couldn't delete the board. Try again."));
	}

	function deleteColumn(columnId: string) {
		actions
			.deleteColumn(columnId)
			.catch(() => toast.error("Couldn't delete the column. Try again."));
	}

	return (
		<div className="flex min-h-0 w-full flex-1 flex-col">
			<header className="flex items-center gap-4 px-4 py-6 md:px-8 md:py-8">
				<h1 className="min-w-0 flex-1 font-bold text-2xl tracking-tight md:text-3xl">
					<InlineName
						name={board.name}
						label="Board name"
						maxLength={BOARD_NAME_MAX_LENGTH}
						onRename={actions.renameBoard}
					/>
				</h1>
				<div className="flex shrink-0 items-center gap-2">
					<AddColumnDialog onAdd={actions.addColumn} />
					<ConfirmDelete
						title="Delete this board?"
						description={`“${board.name}” and all its columns and cards are deleted for good. This can't be undone.`}
						onConfirm={deleteBoard}
						trigger={
							<Button variant="outline">
								<Trash2Icon aria-hidden="true" />
								Delete board
							</Button>
						}
					/>
				</div>
			</header>
			{order.columns.length === 0 && (
				<p className="px-4 pb-4 text-muted-foreground md:px-8">
					No columns yet.
				</p>
			)}
			<ColumnList
				columns={order.columns}
				cards={cardOrder.cards}
				onMove={(columnId, toIndex) => void order.move(columnId, toIndex)}
				onMoveCard={moveCard}
				onOpenCard={onOpenCard}
				onAddCard={actions.addCard}
				onRename={actions.renameColumn}
				onDelete={deleteColumn}
			/>
			{openCard && (
				<CardDialog
					key={openCard.id}
					card={openCard}
					columns={order.columns}
					actions={{
						update: (changes) => actions.updateCard(openCard.id, changes),
						moveTo: (columnId) => moveCardToBottom(openCard.id, columnId),
						delete: () => deleteCard(openCard.id),
						close: () => onOpenCard(null),
					}}
				/>
			)}
		</div>
	);
}

/** A missing Board, or another User's: the two look the same. */
export function BoardNotFound() {
	return (
		<div className="mx-auto w-full max-w-3xl px-4 py-8 md:py-16">
			<h1 className="font-bold text-3xl tracking-tight md:text-4xl">
				Board not found
			</h1>
			<p className="mt-4 text-muted-foreground">
				It doesn't exist, or it isn't yours.
			</p>
		</div>
	);
}
