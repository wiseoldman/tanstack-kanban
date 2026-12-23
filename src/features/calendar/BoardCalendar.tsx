import { cn } from "cn";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { type Ref, useImperativeHandle, useRef, useState } from "react";

import { Button } from "#/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "#/components/ui/popover";
import { fromDay, isOverdue } from "#/features/cards/due-date";

import {
	daysBefore,
	daysOfMonth,
	formatDay,
	formatMonth,
	type MonthDay,
	monthOf,
	shiftMonth,
} from "./month";
import { useLinesThatFit, WEEK_MIN_HEIGHT } from "./use-lines-that-fit";
import { useToday } from "./use-today";

/** A Card as the calendar needs it. */
export interface CalendarCard {
	id: string;
	title: string;
	/** "YYYY-MM-DD"; a Card without one isn't in the calendar. */
	dueOn?: string | null;
}

/** What `BoardPage` asks the calendar for when a Card's dialog closes. */
export interface CalendarHandle {
	/**
	 * The buttons that can take focus back for a Card, best first: the Card
	 * itself, then its day's "+3 more" button, which may be hiding it. The other
	 * way round when that button's list opened the Card. Some may be hidden, as
	 * the grid and the phone's list are both rendered. None when the Card isn't
	 * in the month shown.
	 */
	placesOf: (cardId: string) => HTMLElement[];
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * A Board's Cards on their due dates, a month at a time: a grid of weeks from
 * tablet width up, and on a phone a list of the days that have Cards. Both are
 * rendered and CSS shows one, so the server needn't know the screen's width.
 *
 * `month` is "YYYY-MM"; without it, the current month. Only the browser knows
 * which month that is, so the server then leaves the month blank. The buttons
 * hand `onMonthChange` a function from the month asked for (undefined for the
 * current one) to the next, so quick clicks in a row all count.
 */
export function BoardCalendar({
	ref,
	cards,
	month,
	onMonthChange,
	onOpenCard,
	filtered = false,
}: {
	ref?: Ref<CalendarHandle>;
	cards: ReadonlyArray<CalendarCard>;
	month?: string;
	onMonthChange: (
		update: (month: string | undefined) => string | undefined,
	) => void;
	onOpenCard: (cardId: string) => void;
	/** A Label filter hides some Cards, so an empty month says so. */
	filtered?: boolean;
}) {
	const today = useToday();
	const currentMonth = today && monthOf(today);
	const shown = month ?? currentMonth;
	const days = shown ? daysOfMonth(shown, cards) : [];
	const empty = days.every((day) => day.cards.length === 0);
	const sectionRef = useRef<HTMLElement>(null);
	/** The Card last opened from a day's "+3 more" list, and that day. */
	const openedFromList = useRef<{ cardId: string; day: string } | null>(null);

	useImperativeHandle(ref, () => ({
		placesOf(cardId) {
			const day = cards.find((card) => card.id === cardId)?.dueOn;
			if (!day) return [];
			const buttons = [
				...(sectionRef.current?.querySelectorAll("button") ?? []),
			];
			const own = buttons.filter((button) => button.dataset.cardId === cardId);
			const more = buttons.filter((button) => button.dataset.moreOn === day);
			const opened = openedFromList.current;
			return opened?.cardId === cardId && opened.day === day
				? [...more, ...own]
				: [...own, ...more];
		},
	}));

	function openCard(cardId: string, fromListOf?: string) {
		openedFromList.current = fromListOf ? { cardId, day: fromListOf } : null;
		onOpenCard(cardId);
	}

	function step(count: number) {
		if (!currentMonth) return;
		onMonthChange((asked) => shiftMonth(asked ?? currentMonth, count));
	}

	return (
		<section
			ref={sectionRef}
			aria-label="Calendar"
			className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 md:px-8"
		>
			<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
				<h2 aria-live="polite" className="font-semibold text-lg">
					{shown ? formatMonth(shown) : "\u00a0"}
				</h2>
				{shown && empty && (
					<p className="text-muted-foreground text-sm max-md:order-last max-md:basis-full">
						{filtered
							? `No cards with these labels are due in ${formatMonth(shown)}.`
							: `No cards are due in ${formatMonth(shown)}.`}
					</p>
				)}
				<div className="ml-auto flex items-center gap-1">
					<Button
						variant="ghost"
						size="icon"
						className="max-md:size-11"
						aria-label="Previous month"
						onClick={() => step(-1)}
					>
						<ChevronLeftIcon aria-hidden="true" />
					</Button>
					<Button
						variant="outline"
						className="max-md:h-11"
						onClick={() => onMonthChange(() => undefined)}
					>
						Today
					</Button>
					<Button
						variant="ghost"
						size="icon"
						className="max-md:size-11"
						aria-label="Next month"
						onClick={() => step(1)}
					>
						<ChevronRightIcon aria-hidden="true" />
					</Button>
				</div>
			</div>
			{shown && (
				<>
					<MonthGrid
						blanks={daysBefore(shown)}
						days={days}
						today={today}
						onOpenCard={openCard}
					/>
					<DayList days={days} today={today} onOpenCard={openCard} />
				</>
			)}
		</section>
	);
}

interface DaysProps {
	days: ReadonlyArray<MonthDay<CalendarCard>>;
	today: string | null;
	/** `fromListOf` is the day whose "+3 more" list the Card was opened from. */
	onOpenCard: (cardId: string, fromListOf?: string) => void;
}

/**
 * The month from tablet width up: weeks from Monday, sharing the height left
 * on the screen, and scrolling when that is too little. The days around the
 * month are blank, as their Cards belong to other months.
 */
function MonthGrid({
	blanks,
	days,
	today,
	onOpenCard,
}: DaysProps & {
	/** How many days of the first week come before the month. */
	blanks: number;
}) {
	const gridRef = useRef<HTMLOListElement>(null);
	const weeks = Math.ceil((blanks + days.length) / 7);
	const lines = useLinesThatFit(gridRef, weeks);

	return (
		<div className="hidden min-h-0 flex-1 flex-col overflow-y-auto rounded-lg border bg-muted/50 md:flex">
			{/* Every day says its weekday itself, so these are only for the eye. */}
			<div
				aria-hidden="true"
				className="sticky top-0 z-10 grid shrink-0 grid-cols-7 border-b bg-muted"
			>
				{WEEKDAYS.map((weekday) => (
					<span
						key={weekday}
						className="px-2 py-1 font-medium text-muted-foreground text-xs"
					>
						{weekday}
					</span>
				))}
			</div>
			<ol
				ref={gridRef}
				aria-label="Days"
				className="grid flex-1 shrink-0 grid-cols-7"
				style={{
					gridTemplateRows: `repeat(${weeks}, minmax(${WEEK_MIN_HEIGHT}, 1fr))`,
				}}
			>
				{days.map((day, index) => (
					<li
						key={day.day}
						className="min-w-0 bg-background px-1 shadow-[0_0_0_0.5px_var(--border)]"
						style={index === 0 ? { gridColumnStart: blanks + 1 } : undefined}
					>
						<GridDay
							{...day}
							today={today}
							lines={lines}
							onOpenCard={onOpenCard}
						/>
					</li>
				))}
			</ol>
		</div>
	);
}

/**
 * A day of the grid: its number, then its Cards, one to a line. With more
 * Cards than `lines`, the last line says how many more there are and opens a
 * list of them all.
 */
function GridDay({
	day,
	cards,
	today,
	lines,
	onOpenCard,
}: MonthDay<CalendarCard> & Omit<DaysProps, "days"> & { lines: number }) {
	const [open, setOpen] = useState(false);
	const fitting = cards.length > lines ? cards.slice(0, lines - 1) : cards;
	const more = cards.length - fitting.length;
	const isToday = day === today;

	return (
		<>
			<time dateTime={day} className="flex h-6 items-center text-xs">
				<span
					aria-hidden="true"
					className={cn(
						"flex h-5 min-w-5 items-center justify-center rounded-full px-1 tabular-nums",
						isToday && "bg-primary font-semibold text-primary-foreground",
					)}
				>
					{Number(day.slice(-2))}
				</span>
				<span className="sr-only">
					{formatDay(day)}
					{isToday && ", today"}
				</span>
			</time>
			{cards.length > 0 && (
				<ul className="flex flex-col gap-0.5">
					{fitting.map((card) => (
						<li key={card.id}>
							<CardButton
								card={card}
								today={today}
								onOpen={onOpenCard}
								oneLine
							/>
						</li>
					))}
					{more > 0 && (
						<li>
							<Popover open={open} onOpenChange={setOpen}>
								<PopoverTrigger asChild>
									<button
										type="button"
										data-more-on={day}
										className="block h-6 w-full cursor-pointer truncate rounded-sm px-1.5 text-left font-medium text-muted-foreground text-xs hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
									>
										+{more} more
										<span className="sr-only"> on {formatDay(day)}</span>
									</button>
								</PopoverTrigger>
								<PopoverContent
									aria-label={`Cards due ${formatDay(day)}`}
									className="max-h-(--radix-popover-content-available-height)"
								>
									<PopoverTitle>{formatDay(day)}</PopoverTitle>
									<ul className="-m-0.5 flex min-h-0 flex-col gap-1 overflow-y-auto p-0.5">
										{cards.map((card) => (
											<li key={card.id}>
												<CardButton
													card={card}
													today={today}
													onOpen={(cardId) => {
														setOpen(false);
														onOpenCard(cardId, day);
													}}
												/>
											</li>
										))}
									</ul>
								</PopoverContent>
							</Popover>
						</li>
					)}
				</ul>
			)}
		</>
	);
}

/** The month on a phone: only its days that have Cards, top to bottom. */
function DayList({ days, today, onOpenCard }: DaysProps) {
	return (
		<ol
			aria-label="Days with cards"
			className="-mx-0.5 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-0.5 md:hidden"
		>
			{days
				.filter((day) => day.cards.length > 0)
				.map(({ day, cards }) => (
					<li key={day} className="flex flex-col gap-1.5">
						<h3 className="font-medium text-sm">
							<time dateTime={day}>{formatDay(day)}</time>
							{day === today && (
								<span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-primary-foreground text-xs">
									Today
								</span>
							)}
						</h3>
						<ul className="flex flex-col gap-2">
							{cards.map((card) => (
								<li key={card.id}>
									<CardButton
										card={card}
										today={today}
										onOpen={onOpenCard}
										className="min-h-11 px-3 py-2"
									/>
								</li>
							))}
						</ul>
					</li>
				))}
		</ol>
	);
}

/**
 * A Card's title, which opens it: red once overdue, and said in words for
 * screen readers. `oneLine` cuts a long title short, for a day in the grid.
 */
function CardButton({
	card,
	today,
	onOpen,
	oneLine = false,
	className,
}: {
	card: CalendarCard;
	today: string | null;
	onOpen: (cardId: string) => void;
	oneLine?: boolean;
	className?: string;
}) {
	const overdue =
		!!card.dueOn && today !== null && isOverdue(card.dueOn, fromDay(today));
	return (
		<button
			type="button"
			onClick={() => onOpen(card.id)}
			title={oneLine ? card.title : undefined}
			data-card-id={card.id}
			data-overdue={overdue || undefined}
			className={cn(
				"block w-full cursor-pointer touch-manipulation rounded-sm border bg-card px-2 py-1.5 text-left text-sm hover:bg-card-hover focus-visible:outline-2 focus-visible:outline-ring",
				oneLine ? "h-6 truncate px-1.5 py-0 text-xs" : "break-words",
				// The same red as on the Board (DueDate).
				"data-overdue:text-red-700 dark:data-overdue:text-red-400",
				className,
			)}
		>
			{card.title}
			{overdue && <span className="sr-only">, overdue</span>}
		</button>
	);
}
