import { useDndContext } from "@dnd-kit/core";
import {
	SortableContext,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import { LabelChips, type LabelView } from "#/features/labels/LabelChip";
import { cn } from "#/lib/utils";

import type { Card } from "./schema";

export type CardView = Pick<Card, "id" | "columnId" | "title"> & {
	/** The ids of the Labels it carries, shown as chips. */
	labelIds?: ReadonlyArray<string>;
};

/** What a Card's drag carries, so the board can tell it from a Column. */
const CARD_DATA = { type: "card" } as const;

/**
 * One Column's Cards, top to bottom, each a button that opens the Card and
 * drags it. Must sit inside the board's DndContext (board/ColumnList.tsx),
 * which does the moving.
 */
export function CardList({
	columnName,
	cards,
	labels = [],
	onOpen,
}: {
	columnName: string;
	cards: ReadonlyArray<CardView>;
	/** The Board's Labels, for the Cards' chips. */
	labels?: ReadonlyArray<LabelView>;
	onOpen: (cardId: string) => void;
}) {
	return (
		<SortableContext
			items={cards.map((card) => card.id)}
			strategy={verticalListSortingStrategy}
		>
			<ol
				aria-label={`Cards in ${columnName}`}
				className="flex min-h-2 flex-col gap-2 px-2"
			>
				{cards.map((card) => (
					<CardItem
						key={card.id}
						card={card}
						labels={labels}
						onOpen={() => onOpen(card.id)}
					/>
				))}
			</ol>
		</SortableContext>
	);
}

function CardItem({
	card,
	labels,
	onOpen,
}: {
	card: CardView;
	labels: ReadonlyArray<LabelView>;
	onOpen: () => void;
}) {
	// While a Column is dragged, Cards are not places to drop it.
	const columnDragged = useDndContext().active?.data.current?.type === "column";
	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({
		id: card.id,
		data: CARD_DATA,
		disabled: { droppable: columnDragged },
	});

	return (
		<li
			ref={setNodeRef}
			style={{ transform: CSS.Translate.toString(transform), transition }}
			className="list-none"
		>
			<button
				type="button"
				onClick={onOpen}
				className={cn(
					"w-full cursor-pointer touch-manipulation rounded-md border bg-card px-3 py-2 text-left text-sm shadow-xs hover:bg-card-hover focus-visible:outline-2 focus-visible:outline-ring",
					"break-words",
					isDragging && "opacity-40",
				)}
				{...attributes}
				{...listeners}
			>
				{card.title}
				<LabelChips
					labels={labels}
					ids={card.labelIds ?? []}
					className="mt-1.5"
				/>
			</button>
		</li>
	);
}

/** How a dragged Card looks under the pointer. */
export function CardPreview({
	card,
	labels = [],
}: {
	card: CardView;
	labels?: ReadonlyArray<LabelView>;
}) {
	return (
		<div className="w-60 cursor-grabbing rounded-md border bg-card px-3 py-2 text-sm shadow-lg md:w-68">
			{card.title}
			<LabelChips
				labels={labels}
				ids={card.labelIds ?? []}
				className="mt-1.5"
			/>
		</div>
	);
}
