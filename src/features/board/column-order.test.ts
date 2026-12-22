import { describe, expect, it } from "vitest";

import { indexAmongLatest } from "./column-order";

const items = (ids: string) => [...ids].map((id) => ({ id }));

describe("indexAmongLatest", () => {
	it("is the same index when nothing changed during the drag", () => {
		for (const toIndex of [0, 1, 2, 3]) {
			expect(indexAmongLatest(items("ABCD"), items("ABCD"), "B", toIndex)).toBe(
				toIndex,
			);
		}
	});

	it("stays above the same item when others came or went during the drag", () => {
		// D dropped between A and B, while New arrived at the top.
		expect(indexAmongLatest(items("ABCD"), items("NABCD"), "D", 1)).toBe(2);
		// And while A was deleted.
		expect(indexAmongLatest(items("ABCD"), items("BCD"), "D", 1)).toBe(0);
		// And while B, the one below it, was deleted.
		expect(indexAmongLatest(items("ABCD"), items("ACD"), "D", 1)).toBe(1);
	});

	it("is the end when it was dropped last", () => {
		expect(indexAmongLatest(items("ABC"), items("ABCN"), "A", 2)).toBe(3);
	});
});
