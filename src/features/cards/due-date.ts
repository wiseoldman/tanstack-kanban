import { format, isSameYear, set } from "date-fns";

// A Card's Due date (GLOSSARY.md) is one moment in time. Everything here
// reads and writes it in the browser's own time zone, so none of it may
// decide what the server renders: `DueDate` waits for the browser.

/** The time a due date gets when the User has only picked a day. */
const DEFAULT_TIME = { hours: 17, minutes: 0 };

/** Whether the due date has passed. */
export function isOverdue(dueAt: Date, now: Date): boolean {
	return now.getTime() > dueAt.getTime();
}

/** The due date on another day at the same time, or at 17:00 if it is new. */
export function withDay(dueAt: Date | null, day: Date): Date {
	const time = dueAt
		? { hours: dueAt.getHours(), minutes: dueAt.getMinutes() }
		: DEFAULT_TIME;
	return set(day, { ...time, seconds: 0, milliseconds: 0 });
}

/**
 * The due date on the same day at another time, given as a time input's
 * value ("17:00"), or unchanged when that is empty.
 */
export function withTime(dueAt: Date, time: string): Date {
	const [hours, minutes] = time.split(":").map(Number);
	if (!time || hours === undefined || minutes === undefined) return dueAt;
	return set(dueAt, { hours, minutes, seconds: 0, milliseconds: 0 });
}

/** The due date's time as a time input's value. */
export function timeOf(dueAt: Date): string {
	return format(dueAt, "HH:mm");
}

/** Like "24 Dec, 17:00", with the year when it isn't `now`'s. */
export function formatDueDate(dueAt: Date, now: Date): string {
	return format(
		dueAt,
		isSameYear(dueAt, now) ? "d MMM, HH:mm" : "d MMM yyyy, HH:mm",
	);
}
