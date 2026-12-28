import {
	type Announcements,
	type CollisionDetection,
	closestCenter,
	DndContext,
	type DragEndEvent,
	type DragOverEvent,
	DragOverlay,
	type DragStartEvent,
	KeyboardSensor,
	MouseSensor,
	pointerWithin,
	rectIntersection,
	TouchSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	horizontalListSortingStrategy,
	SortableContext,
	sortableKeyboardCoordinates,
	useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "cn";
import { GripVerticalIcon, PlusIcon, Trash2Icon } from "lucide-react";
import {
	type MouseEvent as ReactMouseEvent,
	type ReactNode,
	type TouchEvent as ReactTouchEvent,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";

import { Button } from "#/components/ui/button";
import { AddCard } from "#/features/cards/AddCard";
import {
	CardFace,
	CardList,
	CardPreview,
	type CardView,
} from "#/features/cards/CardList";
import { withCardMoved } from "#/features/cards/card-order";
import { settleDrop } from "#/features/cards/drop-animation";
import type { LabelView } from "#/features/labels/LabelChip";
import { useIsMobile } from "#/lib/hooks/use-mobile";

import { COLUMN_NAME_MAX_LENGTH } from "./board-name";
import { CardCount, ColumnTabs } from "./ColumnTabs";
import { ConfirmDelete } from "./ConfirmDelete";
import {
	COLUMN_CARDS_CLASSES,
	COLUMN_CLASSES,
	COLUMNS_CLASSES,
} from "./column-classes";
import { indexAmongLatest } from "./column-order";
import { InlineName } from "./InlineName";
import type { Column } from "./schema";
import { useColumnInView } from "./use-column-in-view";
import { useDragToPan } from "./use-drag-to-pan";

type ColumnView = Pick<Column, "id" | "name">;

/** Where a Card is: all the counts and the added-Card scrolling need. */
type CardPlace = Pick<CardView, "id" | "columnId">;

/** What a Column's drag carries, so the board can tell it from a Card. */
const COLUMN_DATA = { type: "column" } as const;

/** A draggable or drop target, as dnd-kit hands it back, with its data. */
type DragItem = { data: { current?: Record<string, unknown> | null } } | null;

/** dnd-kit's auto-scrolling, up and down only: 20% is its default edge. */
const CARD_AUTO_SCROLL_ON_PHONE = { threshold: { x: 0, y: 0.2 } };

const isCard = (item: DragItem) => item?.data.current?.type === "card";
const isColumn = (item: DragItem) => item?.data.current?.type === "column";

/**
 * The Board's Columns side by side, in the order given, scrolling sideways
 * when they don't fit, each with its Cards and Add card at the bottom.
 * Below tablet width each Column takes most of the width and snaps into
 * place, the next one peeking in, under a row of Column tabs: picking one
 * scrolls to its Column, and the tab of the Column in view is selected.
 *
 * Columns and Cards drag by themselves, with a mouse or touch (press and
 * hold): a Column from anywhere in it but its Cards, rename box and scrollbar
 * (`startsColumnDrag`). With the keyboard (Space to pick up, arrows to move,
 * Space or Enter to drop) a Column moves by its "Move column" button, which
 * shows only while it has keyboard focus. A dropped Column calls `onMove`
 * with its new index; a dropped Card calls `onMoveCard` with its Column and
 * its index there. A Card moves into another Column only on wider screens:
 * on a phone it stays in its own, and the Card dialog's Move to takes it
 * elsewhere.
 *
 * On a desktop, when the Columns don't fit, the mouse drags the Board
 * sideways from the space around the Columns (`useDragToPan`).
 *
 * The list takes the height it is given, and each Column is as tall as its
 * Cards up to that height: a longer Column scrolls its Cards between its
 * header and Add card, which stay put. A Card dragged near a Column's top or
 * bottom edge scrolls it, and a Card added to a Column scrolls into view
 * (`useRevealAddedCards`).
 *
 * Each Column shows its number of Cards after its name, in its header and
 * its tab, counting `allCards`, while `cards` may be only those a Label
 * filter leaves.
 */
export function ColumnList({
	columns: latestColumns,
	cards: latestCards,
	allCards: latestAllCards,
	labels = [],
	onMove,
	onMoveCard,
	onOpenCard,
	onAddCard,
	onRename,
	onDelete,
}: {
	columns: ReadonlyArray<ColumnView>;
	/** The Board's Cards, Column by Column, in order. */
	cards: ReadonlyArray<CardView>;
	/** All of the Board's Cards, unfiltered, which the counts count. */
	allCards: ReadonlyArray<CardPlace>;
	/** The Board's Labels, for the Cards' chips. */
	labels?: ReadonlyArray<LabelView>;
	onMove: (columnId: string, toIndex: number) => void;
	onMoveCard: (cardId: string, columnId: string, toIndex: number) => void;
	onOpenCard: (cardId: string) => void;
	/** Opens the New card dialog on this Column. */
	onAddCard: (columnId: string) => void;
	onRename: (columnId: string, name: string) => Promise<void>;
	onDelete: (columnId: string) => void;
}) {
	// A stable id, so the server and the browser render the same aria ids.
	const id = useId();
	const isMobile = useIsMobile();
	const sensors = useSensors(
		// A few pixels of movement before a mouse drag starts, so a click
		// stays a click; a touch drag starts on press and hold, so a swipe
		// still scrolls.
		useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
		useSensor(TouchSensor, {
			activationConstraint: { delay: 250, tolerance: 8 },
		}),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
			// Enter on a Card opens it, so only Space picks one up.
			keyboardCodes: {
				start: ["Space"],
				cancel: ["Escape"],
				end: ["Space", "Enter"],
			},
		}),
	);
	/**
	 * The board as it was when a drag started, which shows until the drop: a
	 * refresh that lands meanwhile doesn't move anything under the pointer.
	 */
	const [held, setHeld] = useState<{
		columns: ReadonlyArray<ColumnView>;
		cards: ReadonlyArray<CardView>;
		allCards: ReadonlyArray<CardPlace>;
	} | null>(null);
	const { columns, cards, allCards } = held ?? {
		columns: latestColumns,
		cards: latestCards,
		allCards: latestAllCards,
	};
	/**
	 * The Cards as they are while one is dragged: a Card dragged over
	 * another Column moves into it here, so that Column makes room for it.
	 */
	const [dragged, setDragged] = useState<ReadonlyArray<CardView> | null>(null);
	const shownCards = dragged ?? cards;
	const [activeCard, setActiveCard] = useState<CardView | null>(null);
	/** The dragged Column, which floats above the page like a Card. */
	const [activeColumn, setActiveColumn] = useState<ColumnView | null>(null);
	/**
	 * Whether the last drag was a Card's, for the phone's auto-scrolling.
	 */
	const [lastDragWasCard, setLastDragWasCard] = useState(false);
	/** Read when a drag starts: with reduced motion a drop doesn't animate. */
	const [reduceMotion, setReduceMotion] = useState(false);

	const inView = useColumnInView(columns);
	// On a phone a swipe scrolls the Columns, and they snap into place.
	const pan = useDragToPan(inView.listProps.ref, { enabled: !isMobile });
	const cardCounts = countByColumn(allCards);
	const cardScrollers = useRevealAddedCards(columns, allCards, cards);
	const panelId = (columnId: string) => `${id}-column-${columnId}`;

	const nameOf = (columnId: string | number) =>
		columns.find((column) => column.id === columnId)?.name ?? "column";
	const positionOf = (columnId: string | number) =>
		columns.findIndex((column) => column.id === columnId) + 1;
	const cardOf = (cardId: string | number) =>
		shownCards.find((card) => card.id === cardId);
	/** The Column a dragged Card would land in now, if one is dragged. */
	const landingColumn = activeCard
		? cardOf(activeCard.id)?.columnId
		: undefined;
	const cardsIn = (columnId: string | undefined) =>
		shownCards.filter((card) => card.columnId === columnId);

	function cardPlace(cardId: string | number) {
		const columnId = cardOf(cardId)?.columnId;
		const inColumn = cardsIn(columnId);
		const at = inColumn.findIndex((card) => card.id === cardId) + 1;
		return `position ${at} of ${inColumn.length} in column ${nameOf(columnId ?? "")}`;
	}

	const announcements: Announcements = {
		onDragStart: ({ active }) =>
			isCard(active)
				? `Picked up card ${cardOf(active.id)?.title}, ${cardPlace(active.id)}.`
				: `Picked up column ${nameOf(active.id)}, position ${positionOf(active.id)} of ${columns.length}.`,
		onDragOver: ({ active, over }) => {
			if (!over) return undefined;
			if (isCard(active)) {
				return `Card ${cardOf(active.id)?.title} is over ${isCard(over) ? cardPlace(over.id) : `column ${nameOf(over.id)}`}.`;
			}
			return `Column ${nameOf(active.id)} is over position ${positionOf(over.id)} of ${columns.length}.`;
		},
		onDragEnd: ({ active, over }) => {
			if (isCard(active)) {
				return over
					? `Dropped card ${cardOf(active.id)?.title}, ${cardPlace(active.id)}.`
					: `Dropped card ${cardOf(active.id)?.title}.`;
			}
			return over
				? `Dropped column ${nameOf(active.id)} at position ${positionOf(over.id)} of ${columns.length}.`
				: `Dropped column ${nameOf(active.id)}.`;
		},
		onDragCancel: ({ active }) =>
			isCard(active)
				? `Moving card ${cardOf(active.id)?.title} was cancelled.`
				: `Moving column ${nameOf(active.id)} was cancelled.`,
	};

	/**
	 * A Column lands among Columns only. A Card lands in the Column under it
	 * (its own only, on a phone): on the nearest Card there, or on the Column
	 * itself when it has none.
	 */
	const collisionDetection: CollisionDetection = (args) => {
		const targets = args.droppableContainers;
		if (!isCard(args.active)) {
			return closestCenter({
				...args,
				droppableContainers: targets.filter((t) => isColumn(t)),
			});
		}
		const ownColumn = cardOf(args.active.id)?.columnId;
		const columnTargets = targets.filter(
			(t) => isColumn(t) && (!isMobile || t.id === ownColumn),
		);
		const under = args.pointerCoordinates
			? pointerWithin({ ...args, droppableContainers: columnTargets })
			: rectIntersection({ ...args, droppableContainers: columnTargets });
		const columnId =
			under[0]?.id ??
			closestCenter({ ...args, droppableContainers: columnTargets })[0]?.id;
		if (columnId === undefined) return [];
		const cardTargets = targets.filter(
			(t) => isCard(t) && cardOf(t.id)?.columnId === columnId,
		);
		if (cardTargets.length === 0) return [{ id: columnId }];
		return closestCenter({ ...args, droppableContainers: cardTargets });
	};

	function onDragStart({ active, activatorEvent }: DragStartEvent) {
		setLastDragWasCard(isCard(active));
		setHeld({ columns, cards, allCards });
		setReduceMotion(
			window.matchMedia("(prefers-reduced-motion: reduce)").matches,
		);
		// A touch drag starts after press and hold, with nothing under the
		// finger to show it: a short tick says it came loose, where
		// the phone can (Android; Safari has no vibrate).
		if (
			typeof TouchEvent !== "undefined" &&
			activatorEvent instanceof TouchEvent
		) {
			navigator.vibrate?.(8);
		}
		if (!isCard(active)) {
			setActiveColumn(columns.find((c) => c.id === active.id) ?? null);
			return;
		}
		setDragged(cards);
		setActiveCard(cardOf(active.id) ?? null);
	}

	function onDragOver({ active, over }: DragOverEvent) {
		if (!isCard(active) || !over) return;
		const cardId = String(active.id);
		setDragged((current) => {
			if (!current) return current;
			const from = current.find((card) => card.id === cardId)?.columnId;
			const to = isCard(over)
				? current.find((card) => card.id === over.id)?.columnId
				: String(over.id);
			if (!to || to === from) return current;
			const target = current.filter((card) => card.columnId === to);
			const at = isCard(over)
				? target.findIndex((card) => card.id === over.id)
				: target.length;
			return withCardMoved(current, cardId, to, at) ?? current;
		});
	}

	function onDragEnd({ active, over }: DragEndEvent) {
		setHeld(null);
		setActiveColumn(null);
		if (isCard(active)) {
			const placed = dragged ?? cards;
			setDragged(null);
			setActiveCard(null);
			if (!over) return;
			const columnId = placed.find((card) => card.id === active.id)?.columnId;
			const inColumn = placed.filter((card) => card.columnId === columnId);
			const from = inColumn.findIndex((card) => card.id === active.id);
			const overIndex = inColumn.findIndex((card) => card.id === over.id);
			if (columnId === undefined || from < 0) return;
			const at = overIndex < 0 ? from : overIndex;
			// Put back where it was picked up: not a move, even if a refresh
			// has changed what is around it since.
			const place = (card: CardPlace) =>
				cards
					.filter((c) => c.columnId === card.columnId)
					.findIndex((c) => c.id === card.id);
			const pickedUp = cards.find((card) => card.id === active.id);
			if (pickedUp?.columnId === columnId && place(pickedUp) === at) return;
			const toIndex = indexAmongLatest(
				inColumn,
				latestCards.filter((card) => card.columnId === columnId),
				String(active.id),
				at,
			);
			onMoveCard(String(active.id), columnId, toIndex);
			return;
		}
		if (!over || active.id === over.id) return;
		const toIndex = columns.findIndex((column) => column.id === over.id);
		if (toIndex < 0) return;
		const columnId = String(active.id);
		onMove(
			columnId,
			indexAmongLatest(columns, latestColumns, columnId, toIndex),
		);
	}

	function onDragCancel() {
		setHeld(null);
		setActiveColumn(null);
		setDragged(null);
		setActiveCard(null);
	}

	return (
		<DndContext
			id={id}
			sensors={sensors}
			collisionDetection={collisionDetection}
			onDragStart={onDragStart}
			onDragOver={onDragOver}
			onDragEnd={onDragEnd}
			onDragCancel={onDragCancel}
			// On a phone a Card stays in its Column, so its drag scrolls the
			// Column's Cards up and down but never the Columns sideways.
			autoScroll={
				isMobile && lastDragWasCard ? CARD_AUTO_SCROLL_ON_PHONE : true
			}
			accessibility={{ announcements }}
		>
			<SortableContext
				items={columns.map((column) => column.id)}
				strategy={horizontalListSortingStrategy}
			>
				<ColumnTabs
					columns={columns}
					cardCounts={cardCounts}
					selected={inView.selected}
					onSelect={inView.jumpTo}
					panelId={panelId}
				/>
				{/* Scrolling sideways clips whatever sticks out above or below,
				    so pt-1 and pb-4 leave room for focus rings at the edges.
				    While the Columns overflow, the mouse drags the Board sideways
				    from the space around them, under a grab hand. */}
				<ol
					{...inView.listProps}
					{...pan}
					aria-label="Columns"
					className={cn(
						COLUMNS_CLASSES,
						"data-[pan=ready]:cursor-grab data-[pan=panning]:cursor-grabbing data-[pan=panning]:select-none",
					)}
				>
					{columns.map((column) => (
						<ColumnPanel
							key={column.id}
							id={panelId(column.id)}
							column={column}
							cardCount={cardCounts.get(column.id) ?? 0}
							landing={column.id === landingColumn}
							onRename={(name) => onRename(column.id, name)}
							onDelete={() => onDelete(column.id)}
						>
							<div
								ref={cardScrollers.ref(column.id)}
								data-slot="column-cards"
								className={COLUMN_CARDS_CLASSES}
							>
								<CardList
									columnName={column.name}
									cards={cardsIn(column.id)}
									labels={labels}
									onOpen={onOpenCard}
								/>
							</div>
							{/* mt-auto: at the bottom of a Column shorter than the
							    panel's minimum height (COLUMN_CLASSES, a flex column),
							    right below the Cards otherwise. */}
							<div className="mt-auto p-2">
								<AddCard
									columnId={column.id}
									onClick={() => onAddCard(column.id)}
								/>
							</div>
						</ColumnPanel>
					))}
				</ol>
			</SortableContext>
			{/* Both float above the page, over the header and sidebar, while
			    their place waits as an outlined slot. */}
			<DragOverlay dropAnimation={reduceMotion ? null : settleDrop}>
				{activeCard ? (
					<CardPreview card={activeCard} labels={labels} />
				) : activeColumn ? (
					<ColumnPreview
						column={activeColumn}
						cardCount={cardCounts.get(activeColumn.id) ?? 0}
						cards={cardsIn(activeColumn.id)}
						labels={labels}
					/>
				) : null}
			</DragOverlay>
		</DndContext>
	);
}

/**
 * Scrolls a Column's Cards to the end when a Card is added to it, since a
 * new Card goes at the bottom: the User sees what they just added, also in
 * a Column too long for the screen. Give each Column's scrolling element
 * `ref(columnId)`.
 *
 * Added means a Card that wasn't among `allCards` before, in a Column that
 * was: a Card moved from another Column, or a whole other Board coming in,
 * scrolls nothing. Only a Card that `shown` holds, so not one a Label filter
 * hides.
 */
function useRevealAddedCards(
	columns: ReadonlyArray<Pick<ColumnView, "id">>,
	allCards: ReadonlyArray<CardPlace>,
	shown: ReadonlyArray<CardPlace>,
) {
	const scrollers = useRef(new Map<string, HTMLElement>());
	/** The Card and Column ids as last rendered; none before the first. */
	const known = useRef<{
		cardIds: ReadonlySet<string>;
		columnIds: ReadonlySet<string>;
	}>(null);

	useEffect(() => {
		const before = known.current;
		known.current = {
			cardIds: new Set(allCards.map((card) => card.id)),
			columnIds: new Set(columns.map((column) => column.id)),
		};
		if (!before) return;
		const shownIds = new Set(shown.map((card) => card.id));
		const grown = new Set(
			allCards
				.filter(
					(card) =>
						!before.cardIds.has(card.id) &&
						before.columnIds.has(card.columnId) &&
						shownIds.has(card.id),
				)
				.map((card) => card.columnId),
		);
		const reduceMotion = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		).matches;
		for (const columnId of grown) {
			const scroller = scrollers.current.get(columnId);
			scroller?.scrollTo({
				top: scroller.scrollHeight,
				behavior: reduceMotion ? "auto" : "smooth",
			});
		}
	}, [columns, allCards, shown]);

	return {
		ref: (columnId: string) => (element: HTMLElement | null) => {
			if (element) scrollers.current.set(columnId, element);
			else scrollers.current.delete(columnId);
		},
	};
}

/** How many of `cards` each Column holds, by the Column's id. */
function countByColumn(
	cards: ReadonlyArray<Pick<CardView, "columnId">>,
): ReadonlyMap<string, number> {
	const counts = new Map<string, number>();
	for (const card of cards) {
		counts.set(card.columnId, (counts.get(card.columnId) ?? 0) + 1);
	}
	return counts;
}

/**
 * Whether a press on `target` can start dragging `column`: anywhere inside
 * it but the rename box, where a drag selects text, and a scrollbar. A Card
 * in it has taken the press by the time the Column sees it. A press in a
 * dialog opened from the Column (Delete column's) isn't in the Column,
 * though React passes its events up through it.
 */
function startsColumnDrag(
	target: EventTarget,
	column: Element,
	clientX?: number,
): boolean {
	if (!(target instanceof Element) || !column.contains(target)) return false;
	if (target.closest("input")) return false;
	return clientX === undefined || !onScrollbar(target, clientX);
}

/** Whether a press at `clientX` on `element` is on its up-down scrollbar. */
function onScrollbar(element: Element, clientX: number): boolean {
	if (!(element instanceof HTMLElement)) return false;
	if (!/auto|scroll/.test(getComputedStyle(element).overflowY)) return false;
	const inside = clientX - element.getBoundingClientRect().left;
	return inside >= element.clientLeft + element.clientWidth;
}

function ColumnPanel({
	id,
	column,
	cardCount,
	landing,
	onRename,
	onDelete,
	children,
}: {
	/** The panel's element id, which its Column tab points to. */
	id: string;
	column: ColumnView;
	cardCount: number;
	/** Whether the dragged Card would land here: the Column lights up. */
	landing: boolean;
	onRename: (name: string) => Promise<void>;
	onDelete: () => void;
	/** The Column's Cards and Add card. */
	children: ReactNode;
}) {
	const {
		attributes,
		listeners,
		setNodeRef,
		setActivatorNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({ id: column.id, data: COLUMN_DATA });

	// The pointer drags the whole Column; the keyboard its Move column button.
	function onMouseDown(event: ReactMouseEvent<HTMLLIElement>) {
		if (event.button !== 0) return;
		if (startsColumnDrag(event.target, event.currentTarget, event.clientX)) {
			listeners?.onMouseDown?.(event);
		}
	}
	function onTouchStart(event: ReactTouchEvent<HTMLLIElement>) {
		if (startsColumnDrag(event.target, event.currentTarget)) {
			listeners?.onTouchStart?.(event);
		}
	}

	return (
		<li
			ref={setNodeRef}
			id={id}
			aria-label={column.name}
			data-landing={landing || undefined}
			onMouseDown={onMouseDown}
			onTouchStart={onTouchStart}
			style={{ transform: CSS.Translate.toString(transform), transition }}
			className={cn(
				COLUMN_CLASSES,
				// The Column drags from its own space. Controls inside keep their
				// own cursor (`:where` adds no weight, so a Card's pointer or the
				// name's text cursor wins).
				"cursor-grab [:where(&)_:where(button,input)]:cursor-auto",
				// Press and hold drags, so it mustn't select the name or open the
				// phone's text menu. The rename box still selects.
				"select-none [-webkit-touch-callout:none] [&_input]:select-text",
				"motion-safe:transition-[background-color,border-color] motion-safe:duration-200 motion-safe:ease-out",
				landing && "border-primary/45 bg-primary/[0.06] dark:bg-primary/[0.1]",
				// Where the Column will land: an empty outlined slot of its size,
				// while its copy rides the hand (ColumnPreview). A Button's
				// transition covers `visibility` too, and would keep it showing for
				// a moment, so nothing in the slot transitions.
				isDragging &&
					"border-primary/40 border-dashed bg-primary/5 [&>*]:invisible [&_*]:transition-none",
			)}
		>
			<div className="flex items-center gap-1 p-2">
				{/* For the keyboard and screen readers: it shows only while it
				    has keyboard focus. At rest it is a 1px sliver, so a screen
				    reader still finds it, and -mr-[5px] takes that and the
				    row's gap back, so the name sits at the Column's left edge. */}
				<button
					ref={setActivatorNodeRef}
					type="button"
					aria-label={`Move column ${column.name}`}
					className={cn(
						"flex size-7 shrink-0 cursor-grab items-center justify-center rounded-md text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring active:cursor-grabbing",
						"overflow-hidden not-focus-visible:-mr-[5px] not-focus-visible:w-px not-focus-visible:opacity-0 motion-safe:transition-[width,margin,opacity] motion-safe:duration-200 motion-safe:ease-out",
					)}
					{...attributes}
					onKeyDown={(event) => listeners?.onKeyDown?.(event)}
				>
					<GripVerticalIcon aria-hidden="true" className="size-4" />
				</button>
				{/* The name and its count share a baseline, so the smaller
				    number doesn't look raised. They grow only while the name
				    holds the rename box, so the count sits right after it. */}
				<div className="flex min-w-0 items-baseline has-[input]:flex-1">
					<h2 className="min-w-0 font-semibold text-sm has-[input]:flex-1">
						<InlineName
							name={column.name}
							label="Column name"
							maxLength={COLUMN_NAME_MAX_LENGTH}
							onRename={onRename}
							className="w-full"
						/>
					</h2>
					<CardCount count={cardCount} />
				</div>
				<ConfirmDelete
					title={`Delete the column “${column.name}”?`}
					description="The column and its cards are deleted for good."
					onConfirm={onDelete}
					trigger={
						<Button
							variant="ghost"
							size="icon-sm"
							className="ml-auto"
							aria-label={`Delete column ${column.name}`}
						>
							<Trash2Icon aria-hidden="true" />
						</Button>
					}
				/>
			</div>
			{children}
		</li>
	);
}

/**
 * How a dragged Column looks under the pointer: a copy of its panel, its
 * name, count and Cards, lifted off the board (`.column-lifted` in
 * styles.css). A picture only: the drag's announcements speak for it.
 */
function ColumnPreview({
	column,
	cardCount,
	cards,
	labels,
}: {
	column: ColumnView;
	cardCount: number;
	cards: ReadonlyArray<CardView>;
	labels: ReadonlyArray<LabelView>;
}) {
	return (
		<div
			aria-hidden="true"
			className="column-lifted flex w-full cursor-grabbing flex-col rounded-lg border bg-muted"
		>
			<div className="flex items-center gap-1 p-2">
				<div className="flex min-w-0 items-baseline">
					{/* px-1, as InlineName's button gives the panel's name. */}
					<span className="min-w-0 truncate px-1 font-semibold text-sm">
						{column.name}
					</span>
					<CardCount count={cardCount} />
				</div>
				<span className="ml-auto flex size-8 items-center justify-center text-muted-foreground">
					<Trash2Icon className="size-4" />
				</span>
			</div>
			<div className="flex flex-col gap-2 overflow-hidden px-2">
				{cards.map((card) => (
					<CardFace key={card.id} card={card} labels={labels} />
				))}
			</div>
			<div className="mt-auto p-2">
				<span className="flex h-8 items-center gap-1.5 border border-transparent px-2.5 font-medium text-muted-foreground text-sm">
					<PlusIcon className="size-4" />
					Add card
				</span>
			</div>
		</div>
	);
}
