import { useDndContext, useDndMonitor } from "@dnd-kit/core";
import {
	SortableContext,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "cn";
import { type RefObject, useEffect, useRef } from "react";

import { LabelChips, type LabelView } from "#/features/labels/LabelChip";

import { DueDate } from "./DueDate";
import { type SpringState, settle, springStep, tiltFor } from "./lift";
import type { Card } from "./schema";

export type CardView = Pick<Card, "id" | "columnId" | "title"> & {
	/** The ids of the Labels it carries, shown as chips. */
	labelIds?: ReadonlyArray<string>;
	/** Its Card identifier, like `MAL-12`; none on a Template. */
	identifier?: string | null;
	/** Its due date; none on a Template. */
	dueOn?: string | null;
};

/** A Card's title on its face. */
function CardTitle({ card }: { card: CardView }) {
	return <span data-slot="card-title">{card.title}</span>;
}

/**
 * A Card's identifier on its face: quiet, on its own line above the title.
 * Drawn there by `order-first` only: it comes last in the markup, so the
 * title still opens the Card's accessible name. Nothing without one.
 */
function CardIdentifier({ card }: { card: CardView }) {
	if (!card.identifier) return null;
	return (
		<span className="order-first mb-1 block font-mono text-muted-foreground text-xs tabular-nums">
			{card.identifier}
		</span>
	);
}

/** What a Card shows, in its Column and under the pointer alike. */
function CardBody({
	card,
	labels,
}: {
	card: CardView;
	labels: ReadonlyArray<LabelView>;
}) {
	return (
		<span className="flex flex-col">
			<CardTitle card={card} />
			<LabelChips
				labels={labels}
				ids={card.labelIds ?? []}
				className="mt-1.5"
			/>
			{card.dueOn && <DueDate dueOn={card.dueOn} className="mt-1.5" />}
			<CardIdentifier card={card} />
		</span>
	);
}

/** What a Card's drag carries, so the board can tell it from a Column. */
const CARD_DATA = { type: "card" } as const;

/**
 * How the Cards around a dragged one make room: quick, then easing out
 * (ease-out-quint), so they glide aside rather than snap.
 */
const MAKE_ROOM = {
	duration: 240,
	easing: "cubic-bezier(0.22, 1, 0.36, 1)",
};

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
			{/* A Card gliding to a new place is moved there by a transform,
			    which the Column's scroller would count as more to scroll, and
			    show a scrollbar for. Clipping up and down here keeps it out of
			    that; py-0.5 leaves room for a Card's focus ring. */}
			<ol
				aria-label={`Cards in ${columnName}`}
				className="flex min-h-2 flex-col gap-2 overflow-y-clip px-2 py-0.5"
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
		transition: MAKE_ROOM,
	});

	return (
		<li
			ref={setNodeRef}
			style={{ transform: CSS.Translate.toString(transform), transition }}
			className="list-none"
		>
			<button
				type="button"
				// How the Board finds it, to give focus back when its dialog closes.
				data-card-id={card.id}
				onClick={onOpen}
				className={cn(
					"w-full cursor-pointer touch-manipulation rounded-md border bg-card px-3 py-2 text-left text-sm shadow-xs hover:bg-card-hover focus-visible:outline-2 focus-visible:outline-ring",
					"break-words",
					// Where the Card will land: an empty slot of its size, sunk
					// into the Column, while the Card itself rides the hand.
					isDragging &&
						"border-primary/40 border-dashed bg-primary/5 text-transparent shadow-none hover:bg-primary/5 [&>*]:invisible",
				)}
				{...attributes}
				{...listeners}
			>
				<CardBody card={card} labels={labels} />
			</button>
		</li>
	);
}

/**
 * How a dragged Card looks under the pointer: lifted off the board
 * (`.card-lifted` in styles.css), leaning the way the hand moves it and
 * swinging back upright when it stops. A Card moved with the keyboard
 * jumps from place to place, so it lifts but doesn't lean.
 */
export function CardPreview({
	card,
	labels = [],
}: {
	card: CardView;
	labels?: ReadonlyArray<LabelView>;
}) {
	const ref = useRef<HTMLDivElement>(null);
	useLean(ref);
	return (
		<div
			ref={ref}
			className="card-lifted w-full cursor-grabbing rounded-md border bg-card px-3 py-2 text-left text-sm"
		>
			<CardBody card={card} labels={labels} />
		</div>
	);
}

/**
 * Leans `ref`'s element with the sideways speed of the drag, on a spring,
 * writing its `rotate` each frame without re-rendering. Off for keyboard
 * drags and when the person asks for reduced motion.
 */
function useLean(ref: RefObject<HTMLElement | null>) {
	const { activatorEvent } = useDndContext();
	const keyboard =
		typeof KeyboardEvent !== "undefined" &&
		activatorEvent instanceof KeyboardEvent;
	const motion = useRef({
		lastX: 0,
		lastAt: 0,
		speed: 0,
		spring: { value: 0, velocity: 0 } as SpringState,
		frame: 0,
		frameAt: 0,
	});

	useDndMonitor({
		onDragMove({ delta }) {
			const m = motion.current;
			const now = performance.now();
			const dt = now - m.lastAt;
			if (m.lastAt && dt > 0) {
				// Smoothed, so one jittery event doesn't jerk the Card.
				m.speed += ((delta.x - m.lastX) / dt - m.speed) * 0.35;
			}
			m.lastX = delta.x;
			m.lastAt = now;
		},
	});

	useEffect(() => {
		const element = ref.current;
		if (!element || keyboard) return;
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const m = motion.current;
		m.frameAt = performance.now();
		const tick = (now: number) => {
			// Set down: settleDrop brings it upright from here.
			if (element.classList.contains("card-dropping")) return;
			// The hand stopped: no more move events, so let the lean go.
			if (now - m.lastAt > 60) m.speed = 0;
			const target = tiltFor(m.speed);
			m.spring = springStep(m.spring, target, now - m.frameAt);
			m.frameAt = now;
			element.style.rotate = settle(m.spring, 0)
				? ""
				: `${m.spring.value.toFixed(2)}deg`;
			m.frame = requestAnimationFrame(tick);
		};
		m.frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(m.frame);
	}, [ref, keyboard]);
}

/** A Card as it sits in its Column, to draw it inside a dragged Column. */
export function CardFace({
	card,
	labels = [],
}: {
	card: CardView;
	labels?: ReadonlyArray<LabelView>;
}) {
	return (
		<div className="break-words rounded-md border bg-card px-3 py-2 text-left text-sm shadow-xs">
			<CardBody card={card} labels={labels} />
		</div>
	);
}
