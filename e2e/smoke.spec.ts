import { expect, test } from "@playwright/test";

import { signIn } from "./helpers/auth";

const FAVICON_PATH = "/favicon.svg";

// Every page is behind sign-in now.
test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test("home page loads", { tag: "@desktop-only" }, async ({ page }) => {
	await page.goto("/");

	await expect(page).toHaveTitle("TanStack Kanban");
	await expect(
		page.getByRole("heading", { level: 1, name: "Boards" }),
	).toBeVisible();
});

test("home page logs no console errors or failed requests", {
	tag: "@desktop-only",
}, async ({ page }) => {
	const failures: string[] = [];
	page.on("response", (response) => {
		if (response.status() >= 400) {
			failures.push(`${response.status()} @ ${response.url()}`);
		}
	});
	page.on("console", (message) => {
		if (message.type() === "error") {
			failures.push(`${message.text()} @ ${message.location().url}`);
		}
	});
	page.on("pageerror", (error) => failures.push(error.message));

	await page.goto("/");
	await page.waitForLoadState("networkidle");

	expect(failures).toEqual([]);
});

// Headless Chromium never requests /favicon.ico on its own, so the test above
// cannot see a missing icon. This one checks the icon is linked and served.
test("favicon is linked and served", { tag: "@desktop-only" }, async ({
	page,
	request,
}) => {
	await page.goto("/");

	await expect(page.locator('link[rel="icon"]')).toHaveAttribute(
		"href",
		FAVICON_PATH,
	);
	const response = await request.get(FAVICON_PATH);
	expect(response.status()).toBe(200);
	expect(response.headers()["content-type"]).toContain("image/svg+xml");
});
