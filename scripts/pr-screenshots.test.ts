import { describe, expect, test } from "vitest";

import { parseArgs, parseShot, shotFileName } from "./pr-screenshots.ts";

describe("parseShot", () => {
	test("a bare path is named after the path", () => {
		expect(parseShot("/boards")).toEqual({
			name: "boards",
			path: "/boards",
			clicks: [],
		});
	});

	test("the root path is named index, like /verify's screenshots", () => {
		expect(parseShot("/").name).toBe("index");
	});

	test("nested paths join their segments with hyphens", () => {
		expect(parseShot("/templates/builtin/basic").name).toBe(
			"templates-builtin-basic",
		);
	});

	test("name=path gives the shot its own name", () => {
		expect(parseShot("settings=/settings")).toMatchObject({
			name: "settings",
			path: "/settings",
		});
	});

	test("clicks follow the path, each a role and the start of an accessible name", () => {
		expect(
			parseShot("board-menu=/ > link:Mobile app launch > button:Board actions"),
		).toEqual({
			name: "board-menu",
			path: "/",
			clicks: [
				{ role: "link", name: "Mobile app launch" },
				{ role: "button", name: "Board actions" },
			],
		});
	});

	test("a colon inside the accessible name stays in the name", () => {
		expect(parseShot("x=/ > button:Edit: key").clicks).toEqual([
			{ role: "button", name: "Edit: key" },
		]);
	});

	test.each([
		["", "is empty"],
		["boards", "must start with /"],
		["bad name=/", "letters, digits and hyphens"],
		["x=/ > Board actions", "role:name"],
		["x=/ > button:", "role:name"],
		["x=/ > spaceship:Go", "not a clickable role"],
	])("%j is refused (%s)", (input, message) => {
		expect(() => parseShot(input)).toThrow(message);
	});
});

describe("parseArgs", () => {
	test("label, issue and shots", () => {
		expect(
			parseArgs(["--label", "before", "--issue", "242", "/", "/settings"]),
		).toEqual({
			label: "before",
			issue: 242,
			shots: [
				{ name: "index", path: "/", clicks: [] },
				{ name: "settings", path: "/settings", clicks: [] },
			],
			url: undefined,
			newUser: false,
			fullPage: false,
		});
	});

	test("--url, --new-user and --full-page", () => {
		expect(
			parseArgs([
				"--label",
				"after",
				"--issue",
				"7",
				"--url",
				"http://localhost:4173/",
				"--new-user",
				"--full-page",
				"/",
			]),
		).toMatchObject({
			url: "http://localhost:4173",
			newUser: true,
			fullPage: true,
		});
	});

	test.each([
		[["--issue", "1", "/"], "--label"],
		[["--label", "Before", "--issue", "1", "/"], "--label"],
		[["--label", "before", "/"], "--issue"],
		[["--label", "before", "--issue", "x", "/"], "--issue"],
		[["--label", "before", "--issue", "1"], "at least one page"],
		[["--label", "before", "--issue", "1", "--nope", "/"], "--nope"],
		[["--label", "before", "--issue", "1", "--url", "ftp://x", "/"], "--url"],
		[["--label", "before", "--issue", "1", "/a", "a=/b"], "Two pages"],
	])("%j is refused (mentions %s)", (args, message) => {
		expect(() => parseArgs(args)).toThrow(message);
	});
});

describe("shotFileName", () => {
	test("label, viewport and name, as the PR tables expect", () => {
		expect(shotFileName("before", "phone", "board-menu")).toBe(
			"before-phone-board-menu.png",
		);
	});
});
