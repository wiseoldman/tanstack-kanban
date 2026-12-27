import { cn } from "cn";
import { ClockIcon } from "lucide-react";
import { useSyncExternalStore } from "react";

import { formatDueDate, isOverdue } from "./due-date";

/** How often a page left open looks at the clock. */
const CHECK_EVERY_MS = 30_000;

function onClockCheck(check: () => void) {
	const timer = setInterval(check, CHECK_EVERY_MS);
	return () => clearInterval(timer);
}

/**
 * Whether the due date has passed, kept up to date while the page is open.
 * Null on the server and while hydrating: only the browser knows what day it
 * is there, so until then there is nothing right to show.
 */
function useOverdue(dueOn: string): boolean | null {
	return useSyncExternalStore(
		onClockCheck,
		() => isOverdue(dueOn, new Date()),
		() => null,
	);
}

/**
 * A due date with a clock icon: red once its day has passed, and said in words
 * for screen readers. The server renders only the icon, on a line as tall, so
 * nothing moves when the date appears. Spans only, so it can sit inside a
 * Card's button.
 */
export function DueDate({
	dueOn,
	className,
}: {
	dueOn: string;
	className?: string;
}) {
	const overdue = useOverdue(dueOn);
	return (
		<span
			data-overdue={overdue || undefined}
			className={cn(
				"flex items-center gap-1 text-muted-foreground text-xs tabular-nums",
				// Not text-destructive, which is under 4.5:1 on a Card in light.
				"data-overdue:text-red-700 dark:data-overdue:text-red-400",
				className,
			)}
		>
			<ClockIcon aria-hidden="true" className="size-3.5 shrink-0" />
			{overdue === null ? (
				<span aria-hidden="true">&nbsp;</span>
			) : (
				// relative: the sr-only text is placed absolutely, and in a Column
				// scrolled out of sight it would otherwise widen the page.
				<span className="relative">
					<span className="sr-only">{overdue ? "Overdue: " : "Due: "}</span>
					<time dateTime={dueOn}>{formatDueDate(dueOn, new Date())}</time>
				</span>
			)}
		</span>
	);
}
