import { expect, test } from "@playwright/test";

// The smoke test the deploy workflows run against a deployed app (selected
// with `--grep @smoke`). It runs locally with the other specs too. Keep it
// fast and read-only: it runs against the shared test database.

test("home page serves Boards from the database @smoke", async ({ page }) => {
	const response = await page.goto("/");

	expect(response?.status()).toBe(200);
	await expect(page).toHaveTitle("TanStack Kanban");
	await expect(
		page.getByRole("heading", { level: 1, name: "TanStack Kanban" }),
	).toBeVisible();
	// The `/` loader reads Boards from the database, so either outcome proves
	// the database answered: the "no Boards" page, or a list once test is
	// seeded (#17).
	await expect(
		page.getByText("No boards yet.").or(page.getByRole("list")).first(),
	).toBeVisible();
});
