import { describe, expect, it } from "vitest";

import { activityTabCookie, activityTabFromCookies } from "./activity-tab";

describe("activityTabFromCookies", () => {
	it("is All with no cookie", () => {
		expect(activityTabFromCookies("")).toBe("all");
		expect(activityTabFromCookies("theme=dark")).toBe("all");
	});

	it("reads the saved tab among other cookies", () => {
		expect(activityTabFromCookies("theme=dark; activity_tab=comments")).toBe(
			"comments",
		);
		expect(activityTabFromCookies("activity_tab=activity; theme=dark")).toBe(
			"activity",
		);
		expect(activityTabFromCookies("activity_tab=all")).toBe("all");
	});

	it("treats an unknown value as All", () => {
		expect(activityTabFromCookies("activity_tab=history")).toBe("all");
		expect(activityTabFromCookies("activity_tab=")).toBe("all");
	});
});

describe("activityTabCookie", () => {
	it("saves the tab site-wide for a year", () => {
		expect(activityTabCookie("comments")).toBe(
			"activity_tab=comments; path=/; max-age=31536000; samesite=lax",
		);
	});
});
