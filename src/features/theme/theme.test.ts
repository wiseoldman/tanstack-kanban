import { describe, expect, it } from "vitest";

import { themeClass, themeCookie, themeFromCookies } from "./theme";

describe("themeFromCookies", () => {
	it("is System with no cookie", () => {
		expect(themeFromCookies("")).toBe("system");
		expect(themeFromCookies("sidebar_state=false")).toBe("system");
	});

	it("reads a saved Light or Dark among other cookies", () => {
		expect(themeFromCookies("sidebar_state=true; theme=dark")).toBe("dark");
		expect(themeFromCookies("theme=light; sidebar_state=true")).toBe("light");
	});

	it("treats an unknown value as System", () => {
		expect(themeFromCookies("theme=purple")).toBe("system");
	});
});

describe("themeCookie", () => {
	it("writes the choice site-wide for a year", () => {
		expect(themeCookie("dark")).toBe(
			"theme=dark; path=/; max-age=31536000; samesite=lax",
		);
	});
});

describe("themeClass", () => {
	it("names the class <html> carries, none for System", () => {
		expect(themeClass("dark")).toBe("dark");
		expect(themeClass("light")).toBe("light");
		expect(themeClass("system")).toBeUndefined();
	});
});
