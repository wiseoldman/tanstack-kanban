import { describe, expect, it } from "vitest";

import { formatDueDate, isOverdue, withDay, withTime } from "./due-date";

// Local times throughout, as the User picks them, so these pass in any time zone.

describe("isOverdue", () => {
	const due = new Date(2026, 11, 24, 17, 0);

	it("is false until the due date, and true once it has passed", () => {
		expect(isOverdue(due, new Date(2026, 11, 24, 16, 59, 59))).toBe(false);
		expect(isOverdue(due, due)).toBe(false);
		expect(isOverdue(due, new Date(2026, 11, 24, 17, 0, 1))).toBe(true);
	});
});

describe("withDay", () => {
	it("sets the time to 17:00 when there is no due date yet", () => {
		expect(withDay(null, new Date(2026, 11, 24))).toEqual(
			new Date(2026, 11, 24, 17, 0),
		);
	});

	it("keeps the time when the day changes", () => {
		expect(
			withDay(new Date(2026, 11, 24, 9, 45), new Date(2027, 6, 1)),
		).toEqual(new Date(2027, 6, 1, 9, 45));
	});
});

describe("withTime", () => {
	const due = new Date(2026, 11, 24, 17, 0);

	it("keeps the day when the time changes", () => {
		expect(withTime(due, "08:05")).toEqual(new Date(2026, 11, 24, 8, 5));
	});

	it("keeps the due date when the time is left empty", () => {
		expect(withTime(due, "")).toEqual(due);
	});
});

describe("formatDueDate", () => {
	const now = new Date(2026, 11, 1);

	it("shows the day and the time", () => {
		expect(formatDueDate(new Date(2026, 11, 4, 9, 5), now)).toBe(
			"4 Dec, 09:05",
		);
	});

	it("adds the year when it isn't this one", () => {
		expect(formatDueDate(new Date(2027, 0, 2, 17, 0), now)).toBe(
			"2 Jan 2027, 17:00",
		);
	});
});
