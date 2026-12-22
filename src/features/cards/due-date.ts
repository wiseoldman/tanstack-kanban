import { format, isSameYear, parseISO } from "date-fns";

// A Card's Due date (GLOSSARY.md) is a day, kept as "YYYY-MM-DD", with no
// time and no time zone. Only "today" depends on where the User is, so the
// browser decides what is overdue (`DueDate`), never the server.

/** The calendar day a `Date` falls on, in local time. */
export function toDay(date: Date): string {
	return format(date, "yyyy-MM-dd");
}

/** Local midnight at the start of the day. */
export function fromDay(day: string): Date {
	return parseISO(day);
}

/** Whether the due date's day has passed: a Card due today isn't overdue. */
export function isOverdue(dueOn: string, now: Date): boolean {
	return dueOn < toDay(now);
}

/** Like "24 Dec", with the year when it isn't `now`'s. */
export function formatDueDate(dueOn: string, now: Date): string {
	const day = fromDay(dueOn);
	return format(day, isSameYear(day, now) ? "d MMM" : "d MMM yyyy");
}
