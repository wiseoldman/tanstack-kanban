import {
	BookmarkPlusIcon,
	EllipsisIcon,
	TagsIcon,
	Trash2Icon,
} from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "#/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";
import { CardDialog } from "#/features/cards/CardDialog";
import { NewCardDialog } from "#/features/cards/NewCardDialog";
import type { Card, CardChanges, NewCard } from "#/features/cards/schema";
import { useCardOrder } from "#/features/cards/use-card-order";
import {
	activeFilter,
	filterCards,
	unfilteredIndex,
} from "#/features/labels/filter";
import type { LabelView } from "#/features/labels/LabelChip";
import { LabelFilter } from "#/features/labels/LabelFilter";
import { LabelsPanel } from "#/features/labels/LabelsPanel";
import type { LabelColor } from "#/features/labels/label-text";
import { MakeTemplateDialog } from "#/features/templates/UseTemplateDialog";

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
	/** Renames the Board, or the Template. */
	renameBoard: (name: string) => Promise<void>;
	/** Deletes the Board, or the Template, for good; the caller then leaves the page. */
	deleteBoard: () => Promise<void>;
	addColumn: (name: string) => Promise<void>;
	renameColumn: (columnId: string, name: string) => Promise<void>;
	deleteColumn: (columnId: string) => Promise<void>;
	moveColumn: (columnId: string, toIndex: number) => Promise<void>;
	/**
	 * Adds a Card at the bottom of its Column, with its description and
	 * Labels: all of it is saved, or none of it.
	 */
	addCard: (card: NewCard) => Promise<void>;
	updateCard: (cardId: string, changes: CardChanges) => Promise<void>;
	/** Moves a Card to `toIndex` among the Cards of `columnId`. */
	moveCard: (
		cardId: string,
		columnId: string,
		toIndex: number,
	) => Promise<void>;
	deleteCard: (cardId: string) => Promise<void>;
	/**
	 * Adds a Label to the Board or Template, and puts it on the Card when one
	 * is given.
	 * Resolves with the new Label's id.
	 */
	createLabel: (
		name: string,
		color: LabelColor,
		cardId?: string,
	) => Promise<string>;
	updateLabel: (
		labelId: string,
		changes: { name?: string; color?: LabelColor },
	) => Promise<void>;
	/** Deletes the Label for good, taking it off every Card. */
	deleteLabel: (labelId: string) => Promise<void>;
	addCardLabel: (cardId: string, labelId: string) => Promise<void>;
	removeCardLabel: (cardId: string, labelId: string) => Promise<void>;
}

/** A Card as the board view needs it: shown in its Column, or open. */
type CardOnBoard = Pick<Card, "id" | "columnId" | "title" | "description"> & {
	/** The ids of the Labels it carries. */
	labelIds: ReadonlyArray<string>;
};

/** What the board view shows: a Board, or a User's own Template. */
export type BoardKind = "board" | "template";

const WORDING = {
	board: {
		name: "Board name",
		delete: "Delete board",
		confirm: "Delete this board?",
		deleted: (name: string) =>
			`“${name}” and all its columns and cards are deleted for good. This can't be undone.`,
		failed: "Couldn't delete the board. Try again.",
	},
	template: {
		name: "Template name",
		delete: "Delete template",
		confirm: "Delete this template?",
		deleted: (name: string) =>
			`“${name}” and all its columns, cards and labels are deleted for good. Boards made from it stay as they are. This can't be undone.`,
		failed: "Couldn't delete the template. Try again.",
	},
} satisfies Record<BoardKind, unknown>;

/** Which of the header's controlled dialogs is open, if any. */
type MenuDialog = "labels" | "make-template" | "delete";

/**
 * `/boards/<id>` and `/templates/<id>`. A Board's header is one row: its
 * name, which renames on click, the Label filter, Add column and an actions
 * menu ("⋯") with the Labels panel, Make template (given `onMakeTemplate`)
 * and Delete board. A Template's header has its name, `headerActions`
 * (Use template), Add column and Delete template, with Labels and the
 * filter on a second row. Below it the Columns side by side to rename,
 * delete and drag into order, each
 * with its Cards to add and drag. Clicking a Card asks `onOpenCard` to open
 * it; the open Card (`openCardId`) shows in the Card dialog, and an id that
 * isn't one of the Board's Cards is ignored. `labelFilter` holds the chosen
 * Labels' ids: only Cards carrying any of them show, and ids that aren't the
 * Board's Labels are ignored.
 */
export function BoardPage({
	kind = "board",
	board,
	columns,
	cards,
	labels = [],
	actions,
	openCardId,
	onOpenCard,
	labelFilter = [],
	onLabelFilterChange = () => {},
	headerActions,
	onMakeTemplate,
}: {
	kind?: BoardKind;
	/** The Board, or the Template. */
	board: Pick<Board, "name">;
	columns: ReadonlyArray<Pick<Column, "id" | "name">>;
	/** The Board's Cards, Column by Column, in order. */
	cards: ReadonlyArray<CardOnBoard>;
	/** The Board's Labels, by name. */
	labels?: ReadonlyArray<LabelView>;
	actions: BoardActions;
	openCardId?: string;
	/** Opens a Card, or with null closes the one open. */
	onOpenCard: (cardId: string | null) => void;
	labelFilter?: ReadonlyArray<string>;
	onLabelFilterChange?: (labelIds: string[]) => void;
	headerActions?: ReactNode;
	/** Makes a Template from the Board, with this name; offered when given. */
	onMakeTemplate?: (name: string) => Promise<void>;
}) {
	const words = WORDING[kind];
	const [menuDialog, setMenuDialog] = useState<MenuDialog | null>(null);
	/** The menu button on a Board, the Labels button on a Template. */
	const returnFocusTo = useRef<HTMLButtonElement>(null);

	/**
	 * Opens and closes one of the header's dialogs. A menu item that opened
	 * one is gone by the time it closes, so focus goes back to the menu
	 * button (on a Template, to the Labels button).
	 */
	function menuDialogProps(which: MenuDialog) {
		return {
			open: menuDialog === which,
			onOpenChange: (open: boolean) => setMenuDialog(open ? which : null),
			onCloseAutoFocus: (event: Event) => {
				event.preventDefault();
				returnFocusTo.current?.focus();
			},
		};
	}
	const order = useColumnOrder(columns, actions.moveColumn, () =>
		toast.error("Couldn't move the column, so it's back where it was."),
	);
	const cardOrder = useCardOrder(cards, actions.moveCard, () =>
		toast.error("Couldn't move the card, so it's back where it was."),
	);
	const openCard = cardOrder.cards.find((card) => card.id === openCardId);
	/** The Column whose Add card opened the New card dialog, while it is open. */
	const [addingTo, setAddingTo] = useState<string | null>(null);
	const filter = activeFilter(labelFilter, labels);
	const shownCards = filterCards(cardOrder.cards, filter);

	function moveCard(cardId: string, columnId: string, toIndex: number) {
		void cardOrder.move(cardId, columnId, toIndex);
	}

	/** A drop among the shown Cards, placed among all of them. */
	function dropCard(cardId: string, columnId: string, toIndex: number) {
		moveCard(
			cardId,
			columnId,
			unfilteredIndex(cardOrder.cards, shownCards, cardId, columnId, toIndex),
		);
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
		actions.deleteBoard().catch(() => toast.error(words.failed));
	}

	function deleteColumn(columnId: string) {
		actions
			.deleteColumn(columnId)
			.catch(() => toast.error("Couldn't delete the column. Try again."));
	}

	const name = (
		<h1 className="min-w-0 flex-1 font-bold text-2xl tracking-tight md:text-3xl">
			<InlineName
				name={board.name}
				label={words.name}
				maxLength={BOARD_NAME_MAX_LENGTH}
				onRename={actions.renameBoard}
			/>
		</h1>
	);
	const filterButton = (
		<LabelFilter
			labels={labels}
			chosen={filter}
			onChange={onLabelFilterChange}
			inline={kind === "board"}
		/>
	);
	const labelsPanel = (
		<LabelsPanel
			{...menuDialogProps("labels")}
			labels={labels}
			actions={{
				create: async (labelName, color) => {
					await actions.createLabel(labelName, color);
				},
				update: actions.updateLabel,
				delete: actions.deleteLabel,
			}}
		/>
	);

	return (
		<div className="flex min-h-0 w-full flex-1 flex-col">
			{kind === "board" ? (
				<header className="flex items-center gap-2 px-4 py-6 md:gap-4 md:px-8 md:py-8">
					{name}
					<div className="flex shrink-0 items-center gap-2">
						{filterButton}
						<AddColumnDialog onAdd={actions.addColumn} />
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button
									ref={returnFocusTo}
									variant="ghost"
									size="icon"
									aria-label="Board actions"
								>
									<EllipsisIcon aria-hidden="true" />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent
								align="end"
								className="w-auto min-w-44"
								onCloseAutoFocus={(event) => {
									// A dialog it opened takes focus instead.
									if (menuDialog) event.preventDefault();
								}}
							>
								<DropdownMenuItem onSelect={() => setMenuDialog("labels")}>
									<TagsIcon aria-hidden="true" />
									Labels
								</DropdownMenuItem>
								{onMakeTemplate && (
									<DropdownMenuItem
										onSelect={() => setMenuDialog("make-template")}
									>
										<BookmarkPlusIcon aria-hidden="true" />
										Make template
									</DropdownMenuItem>
								)}
								<DropdownMenuSeparator />
								<DropdownMenuItem
									variant="destructive"
									onSelect={() => setMenuDialog("delete")}
								>
									<Trash2Icon aria-hidden="true" />
									{words.delete}
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
					</div>
					{onMakeTemplate && (
						<MakeTemplateDialog
							{...menuDialogProps("make-template")}
							boardName={board.name}
							onMake={onMakeTemplate}
						/>
					)}
					<ConfirmDelete
						{...menuDialogProps("delete")}
						title={words.confirm}
						description={words.deleted(board.name)}
						onConfirm={deleteBoard}
					/>
					{labelsPanel}
				</header>
			) : (
				<header className="flex flex-col gap-3 px-4 py-6 md:px-8 md:py-8">
					<div className="flex items-center gap-4">
						{name}
						<div className="flex shrink-0 items-center gap-2">
							{headerActions}
							<AddColumnDialog onAdd={actions.addColumn} />
							<ConfirmDelete
								title={words.confirm}
								description={words.deleted(board.name)}
								onConfirm={deleteBoard}
								trigger={
									<Button variant="outline">
										<Trash2Icon aria-hidden="true" />
										{words.delete}
									</Button>
								}
							/>
						</div>
					</div>
					<div className="flex flex-wrap items-center gap-2">
						<Button
							ref={returnFocusTo}
							variant="outline"
							size="sm"
							onClick={() => setMenuDialog("labels")}
						>
							<TagsIcon aria-hidden="true" />
							Labels
						</Button>
						{filterButton}
					</div>
					{labelsPanel}
				</header>
			)}
			{order.columns.length === 0 && (
				<p className="px-4 pb-4 text-muted-foreground md:px-8">
					No columns yet.
				</p>
			)}
			<ColumnList
				columns={order.columns}
				cards={shownCards}
				allCards={cardOrder.cards}
				labels={labels}
				onMove={(columnId, toIndex) => void order.move(columnId, toIndex)}
				onMoveCard={dropCard}
				onOpenCard={onOpenCard}
				onAddCard={setAddingTo}
				onRename={actions.renameColumn}
				onDelete={deleteColumn}
			/>
			{addingTo !== null && (
				<NewCardDialog
					columnId={addingTo}
					columns={order.columns}
					labels={labels}
					actions={{
						create: actions.addCard,
						createLabel: (name, color) => actions.createLabel(name, color),
						updateLabel: actions.updateLabel,
						deleteLabel: actions.deleteLabel,
						close: () => setAddingTo(null),
					}}
				/>
			)}
			{openCard && (
				<CardDialog
					key={openCard.id}
					card={openCard}
					columns={order.columns}
					labels={labels}
					labelActions={{
						add: (labelId) => actions.addCardLabel(openCard.id, labelId),
						remove: (labelId) => actions.removeCardLabel(openCard.id, labelId),
						create: async (name, color) => {
							await actions.createLabel(name, color, openCard.id);
						},
						update: actions.updateLabel,
						delete: actions.deleteLabel,
					}}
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
