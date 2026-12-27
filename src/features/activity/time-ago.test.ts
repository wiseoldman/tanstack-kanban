import { describe, expect, it } from "vitest";

import { exactTime, timeAgo } from "./time-ago";

describe("timeAgo", () => {
	const now = new Date(2026, 11, 27, 12, 0, 0);

	it.each([
		["just now", new Date(2026, 11, 27, 11, 59, 1)],
		["just now", new Date(2026, 11, 27, 12, 0, 20)],
		["1 minute ago", new Date(2026, 11, 27, 11, 59, 0)],
		["23 hours ago", new Date(2026, 11, 26, 12, 1, 0)],
		["18 days ago", new Date(2026, 11, 9, 11, 0, 0)],
		["1 month ago", new Date(2026, 10, 10, 12, 0, 0)],
		["2 years ago", new Date(2024, 11, 1, 12, 0, 0)],
	])("says %s", (text, at) => {
		expect(timeAgo(at, now)).toBe(text);
	});
});

it("exactTime gives the day and the time", () => {
	expect(exactTime(new Date(2026, 11, 9, 14, 3))).toBe("9 Dec 2026, 14:03");
});
