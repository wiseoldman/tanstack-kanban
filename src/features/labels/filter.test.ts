import { describe, expect, it } from "vitest";

import {
	activeFilter,
	filterCards,
	parseLabelFilter,
	serializeLabelFilter,
	unfilteredIndex,
} from "./filter";

describe("the Label filter in `?labels=`", () => {
	it("reads comma-separated ids, and nothing from anything else", () => {
		expect(parseLabelFilter("a,b")).toEqual(["a", "b"]);
		expect(parseLabelFilter(" a,,b,a ")).toEqual(["a", "b"]);
		expect(parseLabelFilter("")).toEqual([]);
		expect(parseLabelFilter(undefined)).toEqual([]);
		expect(parseLabelFilter(42)).toEqual([]);
	});

	it("writes ids back, or nothing when there are none", () => {
		expect(serializeLabelFilter(["a", "b"])).toBe("a,b");
		expect(serializeLabelFilter([])).toBeUndefined();
	});

	it("ignores ids that aren't the Board's Labels", () => {
		const labels = [{ id: "weeds" }, { id: "urgent" }];
		expect(activeFilter(["gone", "urgent"], labels)).toEqual(["urgent"]);
		expect(activeFilter(["gone"], labels)).toEqual([]);
	});
});

describe("filterCards", () => {
	const cards = [
		{ id: "dig", labelIds: ["weeds"] },
		{ id: "sow", labelIds: [] },
		{ id: "buy", labelIds: ["urgent", "weeds"] },
		{ id: "pay", labelIds: ["urgent"] },
	];
	const ids = (shown: ReadonlyArray<{ id: string }>) => shown.map((c) => c.id);

	it("shows every Card when no Label is chosen", () => {
		expect(ids(filterCards(cards, []))).toEqual(["dig", "sow", "buy", "pay"]);
	});

	it("shows the Cards that carry any of the chosen Labels", () => {
		expect(ids(filterCards(cards, ["weeds"]))).toEqual(["dig", "buy"]);
		expect(ids(filterCards(cards, ["weeds", "urgent"]))).toEqual([
			"dig",
			"buy",
			"pay",
		]);
	});
});

describe("unfilteredIndex", () => {
	// One Column, a to e, with b and d hidden by the filter.
	const all = ["a", "b", "c", "d", "e"].map((id) => ({ id, columnId: "todo" }));
	const shown = all.filter((c) => c.id !== "b" && c.id !== "d");

	it("puts a Card dropped among the shown ones right after the shown one above it", () => {
		// e dropped between a and c (shown index 1) lands after a.
		expect(unfilteredIndex(all, shown, "e", "todo", 1)).toBe(1);
		// a dropped below c (shown index 1) lands after c.
		expect(unfilteredIndex(all, shown, "a", "todo", 1)).toBe(2);
	});

	it("puts a Card dropped at the top before the first shown one", () => {
		// e dropped at the top lands before a, not just above the hidden b.
		expect(unfilteredIndex(all, shown, "e", "todo", 0)).toBe(0);
		expect(unfilteredIndex(all, shown, "c", "todo", 0)).toBe(0);
	});

	it("puts a Card dropped into an empty-looking Column at its bottom", () => {
		const other = [...all, { id: "f", columnId: "done" }];
		expect(unfilteredIndex(other, shown, "a", "done", 0)).toBe(1);
	});
});
