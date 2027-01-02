import { describe, expect, it } from "vitest";

import { pageLeftBySwitching } from "./switching-pages";

describe("pageLeftBySwitching", () => {
	it.each([
		["/boards/1", "/"],
		["/boards/1/cards/GAR-1", "/"],
		["/templates/1", "/templates"],
		["/", undefined],
		["/templates", undefined],
		["/templates/builtin/basic", undefined],
		["/settings", undefined],
	])("from %s goes to %s", (from, to) => {
		expect(pageLeftBySwitching(from)).toBe(to);
	});
});
