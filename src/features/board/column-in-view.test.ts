import { describe, expect, it } from "vitest";

import { columnInView } from "./column-in-view";

// Three Columns 300px wide with 16px gaps: they snap into place at 0, 316
// and 632. The list scrolls at most 500px, so the last never reaches its
// snap point.
const snapPoints = [0, 316, 632];
const maxScrollLeft = 500;

describe("columnInView", () => {
	it("is the first Column before any scrolling", () => {
		expect(columnInView({ snapPoints, scrollLeft: 0, maxScrollLeft })).toBe(0);
	});

	it("is the Column whose snap point is nearest, mid-swipe", () => {
		expect(columnInView({ snapPoints, scrollLeft: 150, maxScrollLeft })).toBe(
			0,
		);
		expect(columnInView({ snapPoints, scrollLeft: 170, maxScrollLeft })).toBe(
			1,
		);
		expect(columnInView({ snapPoints, scrollLeft: 316, maxScrollLeft })).toBe(
			1,
		);
	});

	it("is the last Column once the list is scrolled to the end, though it can't snap", () => {
		expect(columnInView({ snapPoints, scrollLeft: 500, maxScrollLeft })).toBe(
			2,
		);
		// Browsers can stop a fraction of a pixel short of the end.
		expect(columnInView({ snapPoints, scrollLeft: 499.5, maxScrollLeft })).toBe(
			2,
		);
	});

	it("is none when there are no Columns", () => {
		expect(
			columnInView({ snapPoints: [], scrollLeft: 0, maxScrollLeft: 0 }),
		).toBe(-1);
	});

	it("is the only Column when the list doesn't scroll", () => {
		expect(
			columnInView({ snapPoints: [0], scrollLeft: 0, maxScrollLeft: 0 }),
		).toBe(0);
	});
});
