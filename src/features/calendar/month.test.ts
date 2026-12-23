import { describe, expect, it } from "vitest";

import {
	daysBefore,
	daysOfMonth,
	formatDay,
	formatMonth,
	monthOf,
	parseMonth,
	shiftMonth,
} from "./month";

describe("parseMonth", () => {
	it("takes a month", () => {
		expect(parseMonth("2026-12")).toBe("2026-12");
	});

	it.each([
		"2026-13",
		"2026-00",
		"2026-1",
		"2026-12-01",
		"december",
		"",
		2026,
		null,
	])("ignores %j", (raw) => {
		expect(parseMonth(raw)).toBeUndefined();
	});
});

describe("shiftMonth", () => {
	it("crosses the year both ways", () => {
		expect(shiftMonth("2026-12", 1)).toBe("2027-01");
		expect(shiftMonth("2027-01", -1)).toBe("2026-12");
	});
});

describe("names", () => {
	it("says the month and the day in words", () => {
		expect(monthOf("2026-12-22")).toBe("2026-12");
		expect(formatMonth("2026-12")).toBe("December 2026");
		expect(formatDay("2026-12-22")).toBe("Tuesday 22 December");
	});
});

describe("daysOfMonth", () => {
	const card = (id: string, dueOn?: string | null) => ({ id, dueOn });

	it("puts each Card on its day, the first and last included, and leaves out the rest", () => {
		const days = daysOfMonth("2026-12", [
			card("last of November", "2026-11-30"),
			card("last", "2026-12-31"),
			card("first", "2026-12-01"),
			card("none", null),
			card("missing"),
			card("first of January", "2027-01-01"),
			card("also first", "2026-12-01"),
		]);

		expect(days).toHaveLength(31);
		expect(
			days
				.filter((d) => d.cards.length > 0)
				.map((d) => [d.day, d.cards.map((c) => c.id)]),
		).toEqual([
			["2026-12-01", ["first", "also first"]],
			["2026-12-31", ["last"]],
		]);
	});

	it("knows how long February is", () => {
		expect(daysOfMonth("2027-02", [])).toHaveLength(28);
		expect(daysOfMonth("2028-02", []).at(-1)?.day).toBe("2028-02-29");
	});
});

describe("daysBefore", () => {
	it("counts from Monday", () => {
		expect(daysBefore("2027-02")).toBe(0); // a Monday
		expect(daysBefore("2026-12")).toBe(1); // a Tuesday
		expect(daysBefore("2026-11")).toBe(6); // a Sunday
	});
});
