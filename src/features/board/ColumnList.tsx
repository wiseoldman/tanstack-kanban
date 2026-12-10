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
import { GripVerticalIcon, Trash2Icon } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import { Button } from "#/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "#/components/ui/tabs";
import { AddCard } from "#/features/cards/AddCard";
import {
	CardList,
	CardPreview,
	type CardView,
} from "#/features/cards/CardList";
import { withCardMoved } from "#/features/cards/use-card-order";
import type { LabelView } from "#/features/labels/LabelChip";
import { useIsMobile } from "#/lib/hooks/use-mobile";
import { cn } from "#/lib/utils";

import { COLUMN_NAME_MAX_LENGTH } from "./board-name";
import { ConfirmDelete } from "./ConfirmDelete";
import { COLUMN_CLASSES, COLUMNS_CLASSES } from "./column-classes";
import { columnInView } from "./column-in-view";
import { InlineName } from "./InlineName";
import type { Column } from "./schema";

type ColumnView = Pick<Column, "id" | "name">;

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
 * Columns drag by their handle and Cards by themselves, with a mouse, touch
 * (press and hold) or the keyboard (Space to pick up, arrows to move, Space
 * or Enter to drop). A dropped Column calls `onMove` with its new index; a
 * dropped Card calls `onMoveCard` with its Column and its index there. A
 * Card moves into another Column only on wider screens: on a phone it stays
 * in its own, and the Card dialog's Move to takes it elsewhere.
 */
export function ColumnList({
	columns,
	cards,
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
	 * The Cards as they are while one is dragged: a Card dragged over
	 * another Column moves into it here, so that Column makes room for it.
	 */
	const [dragged, setDragged] = useState<ReadonlyArray<CardView> | null>(null);
	const shownCards = dragged ?? cards;
	const [activeCard, setActiveCard] = useState<CardView | null>(null);
	/**
	 * Whether the last drag was a Card's. Only a Card has a drag overlay: with
	 * one on the page, dnd-kit hides the dropped item while the overlay
	 * animates into place, and a Column has no preview to show meanwhile.
	 * It stays set after the drop, so a Card's drop animation can finish.
	 */
	const [lastDragWasCard, setLastDragWasCard] = useState(false);

	const listRef = useRef<HTMLOListElement>(null);
	const tabsRef = useRef<HTMLDivElement>(null);
	/** The Column in view on a phone, which its tab shows; the first at first. */
	const [inView, setInViewState] = useState<string>();
	/** `inView` as last set, before React renders it. */
	const inViewNow = useRef<string>(undefined);
	function setInView(columnId: string) {
		inViewNow.current = columnId;
		setInViewState(columnId);
	}
	const shownInView = columns.some((column) => column.id === inView)
		? inView
		: columns[0]?.id;
	const panelId = (columnId: string) => `${id}-column-${columnId}`;

	/** A Column's tab was picked: swipe the list to that Column. */
	function jumpTo(columnId: string) {
		// A tap picks a tab twice, on press and on focus, before it renders.
		if (inViewNow.current === columnId) return;
		setInView(columnId);
		const index = columns.findIndex((column) => column.id === columnId);
		listRef.current?.children[index]?.scrollIntoView({
			behavior: "smooth",
			block: "nearest",
			inline: "start",
		});
	}

	/** The list scrolled: select the tab of the Column now in view. */
	function followScroll() {
		const list = listRef.current;
		if (!list) return;
		const listLeft = list.getBoundingClientRect().left;
		const padding =
			Number.parseFloat(getComputedStyle(list).scrollPaddingLeft) || 0;
		const index = columnInView({
			starts: [...list.children].map(
				(column) =>
					column.getBoundingClientRect().left -
					listLeft +
					list.scrollLeft -
					padding,
			),
			scrollLeft: list.scrollLeft,
			maxScrollLeft: list.scrollWidth - list.clientWidth,
		});
		const column = columns[index];
		if (column) setInView(column.id);
	}

	// Keep the selected tab in sight when the tabs scroll sideways. Only the
	// tabs scroll: scrollIntoView would scroll the page too.
	useEffect(() => {
		const tabs = tabsRef.current;
		const tab = tabs?.querySelector<HTMLElement>('[data-state="active"]');
		if (!tabs || !tab || shownInView === undefined) return;
		if (tab.offsetLeft < tabs.scrollLeft) {
			tabs.scrollLeft = tab.offsetLeft;
		} else if (
			tab.offsetLeft + tab.offsetWidth >
			tabs.scrollLeft + tabs.clientWidth
		) {
			tabs.scrollLeft = tab.offsetLeft + tab.offsetWidth - tabs.clientWidth;
		}
	}, [shownInView]);

	const nameOf = (columnId: string | number) =>
		columns.find((column) => column.id === columnId)?.name ?? "column";
	const positionOf = (columnId: string | number) =>
		columns.findIndex((column) => column.id === columnId) + 1;
	const cardOf = (cardId: string | number) =>
		shownCards.find((card) => card.id === cardId);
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

	function onDragStart({ active }: DragStartEvent) {
		setLastDragWasCard(isCard(active));
		if (!isCard(active)) return;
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
			onMoveCard(String(active.id), columnId, overIndex < 0 ? from : overIndex);
			return;
		}
		if (!over || active.id === over.id) return;
		const toIndex = columns.findIndex((column) => column.id === over.id);
		if (toIndex >= 0) onMove(String(active.id), toIndex);
	}

	function onDragCancel() {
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
			// page up and down but never the Columns sideways.
			autoScroll={
				isMobile && lastDragWasCard ? CARD_AUTO_SCROLL_ON_PHONE : true
			}
			accessibility={{ announcements }}
		>
			<SortableContext
				items={columns.map((column) => column.id)}
				strategy={horizontalListSortingStrategy}
			>
				{columns.length > 0 && (
					<Tabs
						value={shownInView}
						onValueChange={jumpTo}
						className="px-4 pb-3 md:hidden"
					>
						<TabsList
							ref={tabsRef}
							aria-label="Jump to column"
							// relative: the tabs' offsetLeft counts from here.
							className="relative w-full justify-start overflow-x-auto"
						>
							{columns.map((column) => (
								<TabsTrigger
									key={column.id}
									value={column.id}
									aria-controls={panelId(column.id)}
									className="flex-none"
								>
									{column.name}
								</TabsTrigger>
							))}
						</TabsList>
					</Tabs>
				)}
				{/* Scrolling sideways clips whatever sticks out above or below,
				    so pt-1 and pb-4 leave room for focus rings at the edges. */}
				<ol
					ref={listRef}
					aria-label="Columns"
					className={COLUMNS_CLASSES}
					onScroll={followScroll}
				>
					{columns.map((column) => (
						<ColumnPanel
							key={column.id}
							id={panelId(column.id)}
							column={column}
							onRename={(name) => onRename(column.id, name)}
							onDelete={() => onDelete(column.id)}
						>
							<CardList
								columnName={column.name}
								cards={cardsIn(column.id)}
								labels={labels}
								onOpen={onOpenCard}
							/>
							<div className="p-2">
								<AddCard onClick={() => onAddCard(column.id)} />
							</div>
						</ColumnPanel>
					))}
				</ol>
			</SortableContext>
			{lastDragWasCard && (
				<DragOverlay>
					{activeCard ? (
						<CardPreview card={activeCard} labels={labels} />
					) : null}
				</DragOverlay>
			)}
		</DndContext>
	);
}

function ColumnPanel({
	id,
	column,
	onRename,
	onDelete,
	children,
}: {
	/** The panel's element id, which its Column tab points to. */
	id: string;
	column: ColumnView;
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

	return (
		<li
			ref={setNodeRef}
			id={id}
			aria-label={column.name}
			style={{ transform: CSS.Translate.toString(transform), transition }}
			className={cn(COLUMN_CLASSES, isDragging && "z-10 opacity-80 shadow-lg")}
		>
			<div className="flex items-center gap-1 p-2">
				<button
					ref={setActivatorNodeRef}
					type="button"
					aria-label={`Move column ${column.name}`}
					className="flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring active:cursor-grabbing"
					{...attributes}
					{...listeners}
				>
					<GripVerticalIcon aria-hidden="true" className="size-4" />
				</button>
				<h2 className="min-w-0 flex-1 font-semibold text-sm">
					<InlineName
						name={column.name}
						label="Column name"
						maxLength={COLUMN_NAME_MAX_LENGTH}
						onRename={onRename}
						className="w-full"
					/>
				</h2>
				<ConfirmDelete
					title={`Delete the column “${column.name}”?`}
					description="The column and its cards are deleted for good."
					onConfirm={onDelete}
					trigger={
						<Button
							variant="ghost"
							size="icon-sm"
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
