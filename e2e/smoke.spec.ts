import { expect, test } from "@playwright/test";

test("home page loads", async ({ page }) => {
	await page.goto("/");

	await expect(page).toHaveTitle("Deliberately wrong title");
	await expect(
		page.getByRole("heading", { level: 1, name: "TanStack Kanban" }),
	).toBeVisible();
});
