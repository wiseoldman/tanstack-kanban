import { expect, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";

// Boards belong to their User (#110), at both viewports. Each test signs in
// as its own new User, who starts with no Boards.

const boardLinks = (page: Page) => page.getByRole("main").getByRole("link");

async function createBoard(page: Page, name: string) {
	const dialog = page.getByRole("dialog", { name: "New board" });
	// A click on the server-rendered button before React hydrates is lost,
	// so click again until the dialog opens.
	await expect(async () => {
		await page.getByRole("button", { name: "New" }).click();
		await expect(dialog).toBeVisible({ timeout: 1_000 });
	}).toPass();
	await dialog.getByLabel("Name").fill(name);
	await dialog.getByRole("button", { name: "Create" }).click();
	await expect(dialog).toBeHidden();
}

test("a new User sees no Boards, creates some from New, newest first, and opens one", async ({
	page,
}) => {
	await signIn(page);
	await expect(page.getByText("No boards yet.")).toBeVisible();

	await createBoard(page, "Garden");
	await createBoard(page, "Home renovation");
	await createBoard(page, "Garden");

	await expect(boardLinks(page)).toHaveText([
		"Garden",
		"Home renovation",
		"Garden",
	]);
	await expect(page.getByText("No boards yet.")).toHaveCount(0);

	await boardLinks(page).filter({ hasText: "Home renovation" }).click();
	await expect(page).toHaveURL(/\/boards\/[0-9a-f-]{36}$/);
	await expect(
		page.getByRole("heading", { level: 1, name: "Home renovation" }),
	).toBeVisible();
	await expect(page).toHaveTitle("Home renovation · TanStack Kanban");
});

test("another User's Board, and a missing one, show not found", async ({
	browser,
	page,
}) => {
	const other = await browser.newPage();
	await signIn(other);
	await createBoard(other, "Private");
	await boardLinks(other).first().click();
	await expect(other).toHaveURL(/\/boards\//);
	const theirs = new URL(other.url()).pathname;
	await other.close();

	await signIn(page);
	await expect(page.getByText("No boards yet.")).toBeVisible();

	for (const path of [
		theirs,
		"/boards/00000000-0000-4000-8000-00000000abcd",
		"/boards/not-a-board",
	]) {
		// A page that loaded fine: "not found" is its content, not an error.
		const response = await page.goto(path);
		expect(response?.status()).toBe(200);
		await expect(
			page.getByRole("heading", { level: 1, name: "Board not found" }),
		).toBeVisible();
		await expect(page.getByText("Private")).toHaveCount(0);
	}
});

test("the seed User sees the seeded Boards", async ({ page, isMobile }) => {
	// One run only: two sign-ins to the same address at once each spend the
	// other's link. Nothing here depends on the viewport.
	test.skip(isMobile, "runs once, in desktop");
	await signIn(page, { email: "seed@example.test" });

	await expect(boardLinks(page)).toContainText([
		"Product launch",
		"Home renovation",
		"Getting started",
	]);
});
