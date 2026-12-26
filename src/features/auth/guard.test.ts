// @vitest-environment node
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { guard, safeRedirect } from "./guard";

const ada = { id: "u1", email: "ada@example.com", name: "ada" };
const at = (pathname: string, href = pathname, search = {}) => ({
	pathname,
	href,
	search,
});

async function redirectOf(promise: Promise<unknown>) {
	try {
		await promise;
	} catch (thrown) {
		if (isRedirect(thrown)) return thrown.options;
		throw thrown;
	}
	throw new Error("expected a redirect");
}

describe("guard", () => {
	it("sends a signed-out visitor to sign in, remembering the page", async () => {
		expect(
			await redirectOf(
				guard(at("/templates", "/templates?tab=mine"), async () => null),
			),
		).toMatchObject({
			to: "/sign-in",
			search: { redirect: "/templates?tab=mine" },
		});
	});

	it("lets a signed-in User through and puts them on the context", async () => {
		expect(await guard(at("/settings"), async () => ada)).toEqual({
			user: ada,
		});
	});

	it("shows the sign-in page signed out", async () => {
		expect(await guard(at("/sign-in"), async () => null)).toEqual({
			user: null,
		});
	});

	it("sends a signed-in User on from the sign-in page", async () => {
		expect(
			await redirectOf(
				guard(
					at("/sign-in", "/sign-in?redirect=%2Fsettings", {
						redirect: "/settings",
					}),
					async () => ada,
				),
			),
		).toMatchObject({ href: "/settings" });
	});
});

describe("safeRedirect", () => {
	it("keeps paths on this site", () => {
		expect(safeRedirect("/settings?tab=a#b")).toBe("/settings?tab=a#b");
	});

	it("falls back to / for paths a browser would read as another site", () => {
		for (const target of [
			"/\t/evil.example",
			"/\n/evil.example",
			"/\r/evil.example",
			"/\t\\evil.example",
			"/settings/..//evil.example",
			"/.//evil.example",
		]) {
			expect(safeRedirect(target), JSON.stringify(target)).toBe("/");
		}
	});

	it("falls back to / for tabs, line breaks and backslashes anywhere in it", () => {
		for (const target of ["/set\ttings", "/settings\r\nX: y", "/a\\b"]) {
			expect(safeRedirect(target), JSON.stringify(target)).toBe("/");
		}
	});

	it("falls back to / for malformed addresses", () => {
		for (const target of ["//", "///", "//[", "/\t/["]) {
			expect(safeRedirect(target), JSON.stringify(target)).toBe("/");
		}
	});

	it("encodes a path the way a browser does, so it fits in a header", () => {
		expect(safeRedirect("/日本?q=é#ü")).toBe(
			"/%E6%97%A5%E6%9C%AC?q=%C3%A9#%C3%BC",
		);
	});

	it("falls back to / for anything that could leave the site", () => {
		for (const target of [
			undefined,
			"",
			"https://evil.example",
			"//evil.example",
			"/\\evil.example",
			"javascript:alert(1)",
			"settings",
			42,
		]) {
			expect(safeRedirect(target)).toBe("/");
		}
	});
});
