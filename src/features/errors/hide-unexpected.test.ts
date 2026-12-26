// @vitest-environment node

import { notFound, redirect } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { openMemoryDb } from "#/db";
import { user } from "#/features/auth/schema";
import { displayNameError } from "#/features/settings/display-name";

import { hideUnexpected } from "./hide-unexpected";
import { PlannedError } from "./planned-error";

/** What the browser is sent when a server function throws `error`. */
async function sent(error: unknown): Promise<unknown> {
	return hideUnexpected("saveThing", () => Promise.reject(error)).catch(
		(thrown) => thrown,
	);
}

describe("What the browser is told when a server function fails", () => {
	const log = vi.spyOn(console, "error");

	beforeEach(() => {
		log.mockReset();
	});
	afterEach(() => {
		log.mockReset();
	});

	it("passes a result through, and logs nothing", async () => {
		expect(await hideUnexpected("saveThing", async () => "saved")).toBe(
			"saved",
		);
		expect(log).not.toHaveBeenCalled();
	});

	it("hides a database failure and logs all of it", async () => {
		const db = await openMemoryDb();
		const failure = await db
			.insert(user)
			.values({ id: "ada", name: "se\0cret", email: "ada@example.test" })
			.then(
				() => undefined,
				(error: unknown) => error,
			);
		// Proves the driver's error is worth hiding.
		expect(String(failure)).toMatch(/insert into "user".*ada@example\.test/s);

		const error = await sent(failure);

		expect(error).toBeInstanceOf(Error);
		expect(error).toMatchObject({
			message: "Something went wrong. Try again.",
		});
		// Nothing of it hangs off the new error either.
		expect(error).not.toHaveProperty("cause");
		expect(log).toHaveBeenCalledWith(
			"Server function saveThing failed:",
			failure,
		);
	});

	it("hides any other error the app didn't plan for", async () => {
		for (const error of [
			new Error("DATABASE_URL is not set in this Vercel environment"),
			new TypeError("Cannot read properties of undefined (reading 'name')"),
			"a thrown string",
			undefined,
		]) {
			expect(await sent(error)).toMatchObject({
				message: "Something went wrong. Try again.",
			});
			expect(log).toHaveBeenLastCalledWith(
				"Server function saveThing failed:",
				error,
			);
		}
	});

	it("sends a planned error as it is, and doesn't log it", async () => {
		const planned = new PlannedError("A Board needs a name");
		expect(await sent(planned)).toBe(planned);
		expect(log).not.toHaveBeenCalled();
	});

	it.each([
		"Not found",
		"Unauthorized",
		"Unknown provider",
		displayNameError(" "),
		displayNameError("x".repeat(51)),
		displayNameError("a\0b"),
	])("sends “%s” as it is", async (message) => {
		expect(message).not.toBeNull();
		const error = new Error(message as string);
		expect(await sent(error)).toBe(error);
		expect(log).not.toHaveBeenCalled();
	});

	it("leaves redirects and not-found pages to the router", async () => {
		const toSignIn = redirect({ to: "/sign-in" });
		const missing = notFound();
		expect(await sent(toSignIn)).toBe(toSignIn);
		expect(await sent(missing)).toBe(missing);
		expect(log).not.toHaveBeenCalled();
	});
});
