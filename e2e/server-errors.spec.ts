import { expect, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";

// What a server function answers when a call goes wrong. The app never sends
// such calls itself, so each test repeats one it did send, changed.

const NAME = "Ada Lovelace";

/**
 * Signs in, saves a display name in Settings, and returns a function that
 * sends that call again as the same User, with another `name`,
 * `body` or `headers`.
 */
async function renameCall(page: Page) {
	await signIn(page, { path: "/settings" });
	await page.getByLabel("Display name").fill(NAME);
	const [request] = await Promise.all([
		page.waitForRequest(
			(sent) => sent.url().includes("/_serverFn/") && sent.method() === "POST",
		),
		page.getByRole("button", { name: "Save" }).click(),
	]);
	await expect(page.getByRole("status")).toHaveText("Saved.");
	const sent = request.postData() ?? "";
	expect(sent).toContain(JSON.stringify(NAME));

	return async ({
		name = NAME,
		body = sent.replace(JSON.stringify(NAME), JSON.stringify(name)),
		headers = {},
	}: {
		name?: string;
		body?: string;
		headers?: Record<string, string>;
	}) => {
		const response = await page.request.post(request.url(), {
			data: body,
			headers: {
				"content-type": "application/json",
				"sec-fetch-site": "same-origin",
				"x-tsr-serverfn": "true",
				...headers,
			},
		});
		return { status: response.status(), text: await response.text() };
	};
}

test("an error the app didn't plan for reaches the browser as a generic message", {
	tag: "@desktop-only",
}, async ({ page }) => {
	const call = await renameCall(page);

	// With no JSON in the call, the function fails reading the name.
	const { text } = await call({
		body: "",
		headers: { "content-type": "text/plain" },
	});

	expect(text).toContain("Something went wrong. Try again.");
	expect(text).not.toContain("Cannot read");
});

test("the messages the app planned reach the browser unchanged", {
	tag: "@desktop-only",
}, async ({ page }) => {
	const call = await renameCall(page);

	expect((await call({ name: "  " })).text).toContain(
		"Display name is required",
	);
	expect((await call({ name: "Ada\0Lovelace" })).text).toContain(
		"Display name can't contain a null character",
	);

	await page.context().clearCookies();
	expect((await call({})).text).toContain("Unauthorized");
});

test("a call from another site is refused", { tag: "@desktop-only" }, async ({
	page,
}) => {
	const call = await renameCall(page);

	expect((await call({})).status).toBe(200);
	for (const site of ["cross-site", "same-site"]) {
		const refused = await call({ headers: { "sec-fetch-site": site } });
		expect(refused.status).toBe(403);
	}
});
