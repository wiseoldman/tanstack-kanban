import { describe, expect, it } from "vitest";

import { formatDueDate, fromDay, isOverdue, toDay } from "./due-date";

// Local times throughout, so these pass in any time zone.

describe("isOverdue", () => {
	it("is false up to the end of the due day, and true from the next", () => {
		expect(isOverdue("2026-12-24", new Date(2026, 11, 23, 12))).toBe(false);
		expect(isOverdue("2026-12-24", new Date(2026, 11, 24, 23, 59, 59))).toBe(
			false,
		);
		expect(isOverdue("2026-12-24", new Date(2026, 11, 25, 0, 0))).toBe(true);
	});
});

describe("toDay and fromDay", () => {
	it("keep the local calendar day, late and early", () => {
		expect(toDay(new Date(2026, 11, 24, 23, 59))).toBe("2026-12-24");
		expect(toDay(new Date(2027, 0, 1, 0, 0))).toBe("2027-01-01");
		expect(fromDay("2026-12-24")).toEqual(new Date(2026, 11, 24));
	});
});

describe("formatDueDate", () => {
	const now = new Date(2026, 11, 1);

	it("shows the day", () => {
		expect(formatDueDate("2026-12-04", now)).toBe("4 Dec");
	});

	it("adds the year when it isn't this one", () => {
		expect(formatDueDate("2027-01-02", now)).toBe("2 Jan 2027");
	});
});
