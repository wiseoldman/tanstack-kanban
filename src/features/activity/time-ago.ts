import { format, formatDistanceStrict } from "date-fns";

/** Like "18 days ago", rounded down; "just now" in the first minute. */
export function timeAgo(at: Date, now: Date): string {
	// Also when the server's clock is a little ahead of the browser's.
	if (now.getTime() - at.getTime() < 60_000) return "just now";
	return formatDistanceStrict(at, now, {
		addSuffix: true,
		roundingMethod: "floor",
	});
}

/** Like "17 Jun 2027": with the year, since a line can be read years later. */
export function exactDay(day: Date): string {
	return format(day, "d MMM yyyy");
}

/** The day and time where the User is, like "9 Dec 2026, 14:03". */
export function exactTime(at: Date): string {
	return `${exactDay(at)}, ${format(at, "HH:mm")}`;
}
