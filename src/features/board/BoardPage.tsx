import { cn } from "cn";
import {
	ArchiveIcon,
	ArchiveRestoreIcon,
	BookmarkPlusIcon,
	CopyPlusIcon,
	EllipsisIcon,
	KeyRoundIcon,
	TagsIcon,
	Trash2Icon,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "#/components/ui/badge";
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
import { usePickedLabels } from "#/features/labels/use-picked-labels";
import {
	MakeTemplateDialog,
	UseTemplateMenuDialog,
} from "#/features/templates/UseTemplateDialog";

import { AddColumnDialog } from "./AddColumnDialog";
import { BOARD_NAME_MAX_LENGTH } from "./board-name";
import { ColumnList } from "./ColumnList";
import { ConfirmDelete } from "./ConfirmDelete";
import { FILLS_SCREEN } from "./column-classes";
import { EditKeyDialog, type KeyOutcome } from "./EditKeyDialog";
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
	/** Its Card identifier, like `MAL-12`; none on a Template. */
	identifier?: string | null;
};

/** What the board view shows: a Board, or a User's own Template. */
export type BoardKind = "board" | "template";

const WORDING = {
	board: {
		name: "Board name",
		menu: "Board actions",
		delete: "Delete board",
		confirm: "Delete this board?",
		deleted: (name: string) =>
			`“${name}” and all its columns and cards are deleted for good. This can't be undone.`,
		failed: "Couldn't delete the board. Try again.",
	},
	template: {
		name: "Template name",
		menu: "Template actions",
		delete: "Delete template",
		confirm: "Delete this template?",
		deleted: (name: string) =>
			`“${name}” and all its columns, cards and labels are deleted for good. Boards made from it stay as they are. This can't be undone.`,
		failed: "Couldn't delete the template. Try again.",
	},
} satisfies Record<BoardKind, unknown>;

/** Which of the header's controlled dialogs is open, if any. */
type MenuDialog =
	"labels" | "edit-key" | "make-template" | "use-template" | "delete";

/**
 * `/boards/<id>` and `/templates/<id>`. The header is the name, which
 * renames on click, then Add column and an actions menu ("⋯") with the
 * Labels panel, Edit key on a Board (given `onEditKey`), Make template on a Board (given `onMakeTemplate`) or Use
 * template on a Template (given `onUseTemplate`), Archive board (given
 * `onArchive`) or Unarchive board (given `onUnarchive`), both with no
 * confirmation since they can be undone, and Delete. An `archived` Board has
 * an Archived badge beside its name. A Board's
 * header also has the Label filter; a Template has none. From tablet width
 * up it is one row; on a phone the name has a row of its own, where it wraps
 * instead of being cut short, and the buttons sit under it. Under the header the
 * Columns side by side to rename, delete and drag into order, each with its
 * Cards to add and drag. The page fills the screen and doesn't scroll: the
 * header stays put, and a Column too long for the rest scrolls its Cards.
 * Clicking a Card asks `onOpenCard` to open it; the open Card
 * (`openCardId`) shows in the Card dialog, and an id that isn't
 * one of the Board's Cards is ignored. On a Board, `labelFilter` holds the
 * chosen Labels' ids: only Cards carrying any of them show, and ids that
 * aren't the Board's Labels are ignored. A Template ignores it.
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
	onMakeTemplate,
	onUseTemplate,
	onArchive,
	archived = false,
	onUnarchive,
	onEditKey,
}: {
	kind?: BoardKind;
	/** The Board, or the Template; a Board's key starts the Edit key dialog. */
	board: Pick<Board, "name"> & { key?: string | null };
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
	/** Gets a function from the chosen Label ids to the new ones. */
	onLabelFilterChange?: (update: (labelIds: string[]) => string[]) => void;
	/** Makes a Template from the Board, with this name; offered when given. */
	onMakeTemplate?: (name: string) => Promise<void>;
	/** Makes a Board from the Template, with this name; offered when given. */
	onUseTemplate?: (name: string) => Promise<void>;
	/** Archives the Board, then leaves the page; offered when given. */
	onArchive?: () => Promise<void>;
	/** The Board is archived, so it shows the Archived badge. */
	archived?: boolean;
	/** Brings the Board back to the Active list; offered when given. */
	onUnarchive?: () => Promise<void>;
	/** Gives the Board a new key; offered when given. */
	onEditKey?: (key: string) => Promise<KeyOutcome>;
}) {
	const words = WORDING[kind];
	const [menuDialog, setMenuDialog] = useState<MenuDialog | null>(null);
	/** The actions menu button. */
	const returnFocusTo = useRef<HTMLButtonElement>(null);

	/**
	 * Opens and closes one of the header's dialogs. A menu item that opened
	 * one is gone by the time it closes, so focus goes back to the menu
	 * button.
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
	const picked = usePickedLabels(cards, (cardId, labelId, on) =>
		on
			? actions.addCardLabel(cardId, labelId)
			: actions.removeCardLabel(cardId, labelId),
	);
	const labelIdsByCard = new Map(picked.cards.map((c) => [c.id, c.labelIds]));
	/** The Cards as shown: where they were moved, with the Labels ticked. */
	const boardCards = cardOrder.cards.map((card) => ({
		...card,
		labelIds: labelIdsByCard.get(card.id) ?? card.labelIds,
	}));
	const openCard = boardCards.find((card) => card.id === openCardId);
	/** The Column whose Add card opened the New card dialog, while it is open. */
	const [addingTo, setAddingTo] = useState<string | null>(null);
	const filter = kind === "board" ? activeFilter(labelFilter, labels) : [];
	const shownCards = filterCards(boardCards, filter);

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

	function archive() {
		onArchive?.().catch(() =>
			toast.error("Couldn't archive the board. Try again."),
		);
	}

	function unarchive() {
		onUnarchive?.().catch(() =>
			toast.error("Couldn't unarchive the board. Try again."),
		);
	}

	function deleteColumn(columnId: string) {
		actions
			.deleteColumn(columnId)
			.catch(() => toast.error("Couldn't delete the column. Try again."));
	}

	const heading = (
		<h1
			className={cn(
				"min-w-0 font-bold text-2xl tracking-tight md:text-3xl",
				!archived && "md:flex-1",
			)}
		>
			<InlineName
				name={board.name}
				label={words.name}
				maxLength={BOARD_NAME_MAX_LENGTH}
				onRename={actions.renameBoard}
				// On a phone the name has its own row, so it wraps, in lines of
				// even length, rather than ending in "…".
				className="max-md:wrap-break-word max-md:text-balance max-md:whitespace-normal"
			/>
		</h1>
	);
	// The badge sits beside the name, level with its first line, and takes
	// only its own width: a long name still ends in "…" from tablet width up
	// and wraps on a phone.
	const name = archived ? (
		<div className="flex min-w-0 items-start gap-2 md:flex-1 md:items-center">
			{heading}
			<Badge variant="secondary" className="max-md:mt-1.5">
				Archived
			</Badge>
		</div>
	) : (
		heading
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
		<div {...FILLS_SCREEN} className="flex min-h-0 w-full flex-1 flex-col">
			<header className="flex flex-col gap-3 px-4 py-6 md:flex-row md:items-center md:gap-4 md:px-8 md:py-8">
				{name}
				<div className="flex items-center gap-2 md:shrink-0">
					{kind === "board" && (
						<LabelFilter
							labels={labels}
							chosen={filter}
							onChange={onLabelFilterChange}
							inline
						/>
					)}
					<AddColumnDialog onAdd={actions.addColumn} />
					<DropdownMenu>
						<DropdownMenuTrigger asChild>
							<Button
								ref={returnFocusTo}
								variant="ghost"
								size="icon"
								aria-label={words.menu}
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
							{onEditKey && (
								<DropdownMenuItem onSelect={() => setMenuDialog("edit-key")}>
									<KeyRoundIcon aria-hidden="true" />
									Edit key
								</DropdownMenuItem>
							)}
							{onMakeTemplate && (
								<DropdownMenuItem
									onSelect={() => setMenuDialog("make-template")}
								>
									<BookmarkPlusIcon aria-hidden="true" />
									Make template
								</DropdownMenuItem>
							)}
							{onUseTemplate && (
								<DropdownMenuItem
									onSelect={() => setMenuDialog("use-template")}
								>
									<CopyPlusIcon aria-hidden="true" />
									Use template
								</DropdownMenuItem>
							)}
							{onArchive && (
								<DropdownMenuItem onSelect={archive}>
									<ArchiveIcon aria-hidden="true" />
									Archive board
								</DropdownMenuItem>
							)}
							{onUnarchive && (
								<DropdownMenuItem onSelect={unarchive}>
									<ArchiveRestoreIcon aria-hidden="true" />
									Unarchive board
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
				{onEditKey && (
					<EditKeyDialog
						{...menuDialogProps("edit-key")}
						currentKey={board.key ?? null}
						onSave={onEditKey}
					/>
				)}
				{onMakeTemplate && (
					<MakeTemplateDialog
						{...menuDialogProps("make-template")}
						boardName={board.name}
						onMake={onMakeTemplate}
					/>
				)}
				{onUseTemplate && (
					<UseTemplateMenuDialog
						{...menuDialogProps("use-template")}
						templateName={board.name}
						onUse={onUseTemplate}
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
			{order.columns.length === 0 && (
				<p className="px-4 pb-4 text-muted-foreground md:px-8">
					No columns yet.
				</p>
			)}
			<ColumnList
				columns={order.columns}
				cards={shownCards}
				allCards={boardCards}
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
						add: (labelId) => picked.pick(openCard.id, labelId, true),
						remove: (labelId) => picked.pick(openCard.id, labelId, false),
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
