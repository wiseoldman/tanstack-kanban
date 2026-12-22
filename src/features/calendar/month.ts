import {
	addMonths,
	eachDayOfInterval,
	endOfMonth,
	format,
	getISODay,
	parseISO,
} from "date-fns";

import { fromDay, toDay } from "#/features/cards/due-date";

// A month is handled as "YYYY-MM", as a Due date is "YYYY-MM-DD": no time and
// no time zone, so the server and every browser lay it out the same.

/** The month in `?month=`, or undefined when it isn't one. */
export function parseMonth(raw: unknown): string | undefined {
	return typeof raw === "string" && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(raw)
		? raw
		: undefined;
}

/** The month a day is in. */
export function monthOf(day: string): string {
	return day.slice(0, "YYYY-MM".length);
}

/** The month `count` months later, or earlier when it is negative. */
export function shiftMonth(month: string, count: number): string {
	return format(addMonths(parseISO(month), count), "yyyy-MM");
}

/** Like "December 2026". */
export function formatMonth(month: string): string {
	return format(parseISO(month), "MMMM yyyy");
}

/** Like "Tuesday 22 December". */
export function formatDay(day: string): string {
	return format(fromDay(day), "EEEE d MMMM");
}

export interface MonthDay<T> {
	/** "YYYY-MM-DD". */
	day: string;
	/** The Cards due that day, in the order given. */
	cards: ReadonlyArray<T>;
}

/** Every day of the month, in order, each with the Cards due on it. */
export function daysOfMonth<T extends { dueOn?: string | null }>(
	month: string,
	cards: ReadonlyArray<T>,
): MonthDay<T>[] {
	const start = parseISO(month);
	return eachDayOfInterval({ start, end: endOfMonth(start) }).map((date) => {
		const day = toDay(date);
		return { day, cards: cards.filter((card) => card.dueOn === day) };
	});
}

/** How many days of a week starting on Monday come before the month's first. */
export function daysBefore(month: string): number {
	return getISODay(parseISO(month)) - 1;
}
