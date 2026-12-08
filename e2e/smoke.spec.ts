import { expect, test } from "@playwright/test";

test("home page loads", async ({ page }) => {
	await page.goto("/");

	await expect(page).toHaveTitle("TanStack Kanban");
	await expect(
		page.getByRole("heading", { level: 1, name: "TanStack Kanban" }),
	).toBeVisible();
});

// Headless Chromium never requests /favicon.ico on its own, so a missing icon
// does not show up here: the favicon test below covers that.
test("home page logs no console errors or failed requests", async ({
	page,
}) => {
	const errors: string[] = [];
	page.on("response", (response) => {
		if (response.status() >= 400) {
			errors.push(`${response.status()} @ ${response.url()}`);
		}
	});
	page.on("console", (message) => {
		if (message.type() === "error") {
			errors.push(`${message.text()} @ ${message.location().url}`);
		}
	});
	page.on("pageerror", (error) => errors.push(error.message));

	await page.goto("/");
	await page.waitForLoadState("networkidle");

	expect(errors).toEqual([]);
});

test("favicon is linked and served", async ({ page, request }) => {
	await page.goto("/");

	await expect(page.locator('link[rel="icon"]')).toHaveAttribute(
		"href",
		"/favicon.svg",
	);
	const response = await request.get("/favicon.svg");
	expect(response.status()).toBe(200);
	expect(response.headers()["content-type"]).toContain("image/svg+xml");
});
