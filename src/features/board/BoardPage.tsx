import { cn } from "cn";
import {
	ArchiveIcon,
	ArchiveRestoreIcon,
	BookmarkPlusIcon,
	CalendarDaysIcon,
	CopyPlusIcon,
	EllipsisIcon,
	KeyRoundIcon,
	type LucideIcon,
	SquareKanbanIcon,
	TagsIcon,
	Trash2Icon,
} from "lucide-react";
import {
	type ComponentProps,
	type RefObject,
	useEffect,
	useRef,
	useState,
} from "react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "#/components/ui/tabs";
import {
	BoardCalendar,
	type CalendarHandle,
} from "#/features/calendar/BoardCalendar";
import { CardDialog } from "#/features/cards/CardDialog";
import { NewCardDialog } from "#/features/cards/NewCardDialog";
import type { Card, CardChanges, NewCard } from "#/features/cards/schema";
import {
	activeFilter,
	filterCards,
	unfilteredIndex,
} from "#/features/labels/filter";
import type { LabelView } from "#/features/labels/LabelChip";
import { LabelFilter } from "#/features/labels/LabelFilter";
import { LabelsPanel } from "#/features/labels/LabelsPanel";
import type { LabelColor } from "#/features/labels/label-text";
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

/**
 * What the board view can change. Each promise resolves once the change is
 * saved and shows on the page; a rejection means it wasn't saved. Moves show
 * at once and say so themselves if they fail (`useInstantChanges`).
 */
export interface BoardActions {
	/** Renames the Board, or the Template. */
	renameBoard: (name: string) => Promise<void>;
	/** Deletes the Board, or the Template, for good; the caller then leaves the page. */
	deleteBoard: () => Promise<void>;
	addColumn: (name: string) => Promise<void>;
	renameColumn: (columnId: string, name: string) => Promise<void>;
	deleteColumn: (columnId: string) => Promise<void>;
	moveColumn: (columnId: string, toIndex: number) => void;
	/**
	 * Adds a Card at the bottom of its Column, with its description, Labels
	 * and due date: all of it is saved, or none of it.
	 */
	addCard: (card: NewCard) => Promise<void>;
	updateCard: (cardId: string, changes: CardChanges) => Promise<void>;
	/** Moves a Card to `toIndex` among the Cards of `columnId`. */
	moveCard: (cardId: string, columnId: string, toIndex: number) => void;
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
	/** Puts a Label on a Card, or takes it off: shows at once. */
	tickLabel: (cardId: string, labelId: string, on: boolean) => Promise<void>;
}

/** A Card as the board view needs it: shown in its Column, or open. */
type CardOnBoard = Pick<Card, "id" | "columnId" | "title" | "description"> & {
	/** The ids of the Labels it carries. */
	labelIds: ReadonlyArray<string>;
	/** Its Card identifier, like `MAL-12`; none on a Template. */
	identifier?: string | null;
	/** Its due date; none on a Template. */
	dueOn?: string | null;
};

/** What the board view shows: a Board, or a User's own Template. */
export type BoardKind = "board" | "template";

/** The two views of a Board: its Columns, or a month of its due dates. */
export type BoardViewMode = "board" | "calendar";

/** A view's panel: the height left under the header, at the page's text size. */
const PANEL_CLASSES = "flex min-h-0 flex-col text-base";

/**
 * From tablet width up the name takes the header row's free space. When the
 * buttons would leave it less than this (a tablet with the sidebar open),
 * they go on a row under it, as on a phone.
 */
const NAME_SPACE_CLASSES = "md:min-w-24 md:flex-1";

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
 * up it is one row, if the name keeps enough of it; on a phone the name has
 * a row of its own, where it wraps instead of being cut short, and the
 * buttons sit under it. Under the header the
 * Columns side by side to rename, delete and drag into order, each with its
 * Cards to add and drag. The page fills the screen and doesn't scroll: the
 * header stays put, and a Column too long for the rest scrolls its Cards.
 * Clicking a Card asks `onOpenCard` to open it; the open Card
 * (`openCardId`) shows in the Card dialog, and an id that isn't
 * one of the Board's Cards is ignored. On a Board, `labelFilter` holds the
 * chosen Labels' ids: only Cards carrying any of them show, and ids that
 * aren't the Board's Labels are ignored. A Template ignores it.
 *
 * On a Board, tabs in the header switch `view` between the Columns and the
 * calendar (`BoardCalendar`, on `month`), which has no Add column. A Template
 * has no due dates, so it has no tabs and ignores both.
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
	view = "board",
	onViewChange = () => {},
	month,
	onMonthChange = () => {},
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
	view?: BoardViewMode;
	onViewChange?: (view: BoardViewMode) => void;
	/** The calendar's month, "YYYY-MM"; without it, the current one. */
	month?: string;
	/** Gets a function from the month in the URL to the new one. */
	onMonthChange?: ComponentProps<typeof BoardCalendar>["onMonthChange"];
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
	const menuButtonRef = useRef<HTMLButtonElement>(null);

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
				menuButtonRef.current?.focus();
			},
		};
	}
	const openCard = cards.find((card) => card.id === openCardId);
	/** The Column whose Add card opened the New card dialog, while it is open. */
	const [addingTo, setAddingTo] = useState<string | null>(null);
	const filter = kind === "board" ? activeFilter(labelFilter, labels) : [];
	const shownCards = filterCards(cards, filter);

	const pageRef = useRef<HTMLDivElement>(null);
	const viewTabsRef = useRef<HTMLDivElement>(null);
	const calendarRef = useRef<CalendarHandle>(null);
	const returnFocus = useReturnFocus({
		/** The Card's button, or in the calendar the "+3 more" hiding it. */
		card: (cardId) => {
			if (calendarRef.current) return calendarRef.current.placesOf(cardId);
			const columnId = shownCards.find((c) => c.id === cardId)?.columnId;
			const index = shownCards
				.filter((card) => card.columnId === columnId)
				.findIndex((card) => card.id === cardId);
			return [columnButtons(pageRef, columns, columnId).cards[index]];
		},
		addCard: (columnId) => [columnButtons(pageRef, columns, columnId).addCard],
		/** The selected view's tab, or on a Template the actions menu. */
		fallback: () => [
			viewTabsRef.current?.querySelector<HTMLElement>(
				'[role="tab"][aria-selected="true"]',
			),
			menuButtonRef.current,
		],
	});

	/** A drop among the shown Cards, placed among all of them. */
	function dropCard(cardId: string, columnId: string, toIndex: number) {
		actions.moveCard(
			cardId,
			columnId,
			unfilteredIndex(cards, shownCards, cardId, columnId, toIndex),
		);
	}

	/** Moves a Card below the last one in `columnId`. */
	function moveCardToBottom(cardId: string, columnId: string) {
		const below = cards.filter(
			(card) => card.columnId === columnId && card.id !== cardId,
		);
		actions.moveCard(cardId, columnId, below.length);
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
				!archived && NAME_SPACE_CLASSES,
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
		<div
			className={cn(
				"flex min-w-0 items-start gap-2 md:items-center",
				NAME_SPACE_CLASSES,
			)}
		>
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

	const columnsView = (
		<>
			{columns.length === 0 && (
				<p className="px-4 pb-4 text-muted-foreground md:px-8">
					No columns yet.
				</p>
			)}
			<ColumnList
				columns={columns}
				cards={shownCards}
				allCards={cards}
				labels={labels}
				onMove={actions.moveColumn}
				onMoveCard={dropCard}
				onOpenCard={onOpenCard}
				onAddCard={setAddingTo}
				onRename={actions.renameColumn}
				onDelete={deleteColumn}
			/>
		</>
	);

	const page = (
		<>
			<header className="flex flex-col gap-3 px-4 py-6 md:flex-row md:flex-wrap md:items-center md:gap-x-4 md:px-8 md:py-8">
				{name}
				<div className="flex items-center gap-2 max-md:flex-wrap max-md:gap-x-1 md:shrink-0">
					{kind === "board" && (
						<>
							<TabsList ref={viewTabsRef} aria-label="View">
								<ViewTab value="board" icon={SquareKanbanIcon} name="Board" />
								<ViewTab
									value="calendar"
									icon={CalendarDaysIcon}
									name="Calendar"
								/>
							</TabsList>
							<LabelFilter
								labels={labels}
								chosen={filter}
								onChange={onLabelFilterChange}
								inline
							/>
						</>
					)}
					{(kind === "template" || view === "board") && (
						<AddColumnDialog onAdd={actions.addColumn} />
					)}
					<DropdownMenu>
						<DropdownMenuTrigger asChild>
							<Button
								ref={menuButtonRef}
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
			{kind === "board" ? (
				<>
					{/* No tab stop of their own: both are full of buttons. */}
					<TabsContent
						value="board"
						tabIndex={undefined}
						className={PANEL_CLASSES}
					>
						{columnsView}
					</TabsContent>
					<TabsContent
						value="calendar"
						tabIndex={undefined}
						className={PANEL_CLASSES}
					>
						<BoardCalendar
							ref={calendarRef}
							cards={shownCards}
							month={month}
							onMonthChange={onMonthChange}
							onOpenCard={onOpenCard}
							filtered={filter.length > 0}
						/>
					</TabsContent>
				</>
			) : (
				columnsView
			)}
			{addingTo !== null && (
				<NewCardDialog
					columnId={addingTo}
					columns={columns}
					labels={labels}
					dueDates={kind === "board"}
					onCloseAutoFocus={(event) => returnFocus.toAddCard(event, addingTo)}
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
					columns={columns}
					labels={labels}
					dueDates={kind === "board"}
					onCloseAutoFocus={(event) => returnFocus.toCard(event, openCard.id)}
					labelActions={{
						add: (labelId) => actions.tickLabel(openCard.id, labelId, true),
						remove: (labelId) => actions.tickLabel(openCard.id, labelId, false),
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
		</>
	);

	const layout = "flex min-h-0 w-full flex-1 flex-col gap-0";
	return kind === "board" ? (
		<Tabs
			ref={pageRef}
			{...FILLS_SCREEN}
			className={layout}
			value={view}
			onValueChange={(next) => onViewChange(next as BoardViewMode)}
		>
			{page}
		</Tabs>
	) : (
		<div ref={pageRef} {...FILLS_SCREEN} className={layout}>
			{page}
		</div>
	);
}

/**
 * A Column's Card buttons, top to bottom, and its Add card, as they are on the
 * page (cards/CardList.tsx and AddCard.tsx, inside ColumnList.tsx).
 */
function columnButtons(
	pageRef: RefObject<HTMLElement | null>,
	columns: ReadonlyArray<{ id: string }>,
	columnId: string | undefined,
) {
	const scroller = pageRef.current?.querySelectorAll(
		'[data-slot="column-cards"]',
	)[columns.findIndex((column) => column.id === columnId)];
	return {
		cards: [...(scroller?.querySelectorAll("button") ?? [])],
		addCard: scroller?.nextElementSibling?.querySelector("button"),
	};
}

/** Elements that may take focus, best first; missing ones are skipped. */
type FocusPlaces = ReadonlyArray<HTMLElement | null | undefined>;

/**
 * Sends focus back where it came from when a dialog without a button of its
 * own closes; Radix would leave it on `<body>`. The functions returned handle
 * the dialog's `onCloseAutoFocus`: focus goes to the first of the places for
 * that Card, or for that Column's Add card, that is on screen, or else to
 * `fallback`.
 *
 * The places are looked up after the page has rendered without the dialog, so
 * a Card that was moved or deleted is found where it is now. One whose change
 * is still being saved moves later: focus then follows it, until the User
 * presses a key or the pointer.
 */
function useReturnFocus(places: {
	card: (cardId: string) => FocusPlaces;
	addCard: (columnId: string) => FocusPlaces;
	fallback: () => FocusPlaces;
}) {
	// The closing dialog holds on to the functions from its last render, which
	// would look for the Card where it was then.
	const latest = useRef(places);
	/** The Card focus follows, and the place that has focus for it. */
	const following = useRef<{ cardId: string; at: HTMLElement } | null>(null);

	function focusCard(cardId: string) {
		const { card, fallback } = latest.current;
		const at = focusFirst([...card(cardId), ...fallback()]);
		following.current = at && { cardId, at };
	}

	useEffect(() => {
		latest.current = places;
		if (!following.current) return;
		const { cardId, at } = following.current;
		if (!places.card(cardId).includes(at)) focusCard(cardId);
	});

	useEffect(() => {
		const stopFollowing = () => {
			following.current = null;
		};
		const options = { capture: true };
		document.addEventListener("keydown", stopFollowing, options);
		document.addEventListener("pointerdown", stopFollowing, options);
		return () => {
			document.removeEventListener("keydown", stopFollowing, options);
			document.removeEventListener("pointerdown", stopFollowing, options);
		};
	}, []);

	return {
		toCard(event: Event, cardId: string) {
			event.preventDefault();
			focusCard(cardId);
		},
		toAddCard(event: Event, columnId: string) {
			event.preventDefault();
			const { addCard, fallback } = latest.current;
			focusFirst([...addCard(columnId), ...fallback()]);
		},
	};
}

/** Focuses the first place that takes focus: a hidden one doesn't. */
function focusFirst(places: FocusPlaces): HTMLElement | null {
	for (const place of places) {
		place?.focus();
		if (place && document.activeElement === place) return place;
	}
	return null;
}

/**
 * One of the header's view tabs. Below laptop width it shows only its icon,
 * to leave room for the Board's name and the other buttons.
 */
function ViewTab({
	value,
	icon: Icon,
	name,
}: {
	value: BoardViewMode;
	icon: LucideIcon;
	name: string;
}) {
	return (
		<TabsTrigger value={value} className="px-2" title={name}>
			<Icon aria-hidden="true" />
			<span className="sr-only lg:not-sr-only">{name}</span>
		</TabsTrigger>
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
