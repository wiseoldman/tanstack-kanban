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
 * Null on the server and while hydrating: only the browser knows its time
 * zone, so until then there is nothing right to show.
 */
function useOverdue(dueAt: Date): boolean | null {
	return useSyncExternalStore(
		onClockCheck,
		() => isOverdue(dueAt, new Date()),
		() => null,
	);
}

/**
 * A due date with a clock icon, in the browser's time zone: red once it has
 * passed, and said in words for screen readers. The server renders only the
 * icon, on a line as tall, so nothing moves when the date appears. Spans
 * only, so it can sit inside a Card's button.
 */
export function DueDate({
	dueAt,
	className,
}: {
	dueAt: Date;
	className?: string;
}) {
	const overdue = useOverdue(dueAt);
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
				<span>
					<span className="sr-only">{overdue ? "Overdue: " : "Due: "}</span>
					<time dateTime={dueAt.toISOString()}>
						{formatDueDate(dueAt, new Date())}
					</time>
				</span>
			)}
		</span>
	);
}
