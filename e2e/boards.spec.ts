import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { waitForHydration } from "./helpers/hydration";

// Boards belong to their User (#110), at both viewports. Each test signs in
// as its own new User, who starts with no Boards.

const boardLinks = (page: Page) => page.getByRole("main").getByRole("link");

async function createBoard(page: Page, name: string) {
	const dialog = page.getByRole("dialog", { name: "New board" });
	await waitForHydration(page);
	// New in the header, or New board in the empty state: never both.
	await page.getByRole("button", { name: /^New( board)?$/ }).click();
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

	// A new Board has no Cards yet (#173).
	await expect(boardLinks(page)).toHaveText([
		"Garden 0 cards",
		"Home renovation 0 cards",
		"Garden 0 cards",
	]);
	await expect(page.getByText("No boards yet.")).toHaveCount(0);

	await boardLinks(page).filter({ hasText: "Home renovation" }).click();
	await expect(page).toHaveURL(/\/boards\/[0-9a-f-]{36}$/);
	await expect(
		page.getByRole("heading", { level: 1, name: "Home renovation" }),
	).toBeVisible();
	await expect(page).toHaveTitle("Home renovation · TanStack Kanban");
});

test("a User with no Boards creates the first from the empty state's New board", async ({
	page,
}) => {
	await signIn(page);
	await expect(
		page.getByRole("heading", { level: 1, name: "Boards" }),
	).toBeVisible();
	await expect(page.getByText("No boards yet.")).toBeVisible();
	// The empty state carries the only New board button.
	await expect(
		page.getByRole("button", { name: "New", exact: true }),
	).toHaveCount(0);

	const dialog = page.getByRole("dialog", { name: "New board" });
	await waitForHydration(page);
	await page.getByRole("button", { name: "New board" }).click();
	await dialog.getByLabel("Name").fill("Garden");
	await dialog.getByRole("button", { name: "Create" }).click();
	await expect(dialog).toBeHidden();

	await expect(boardLinks(page)).toHaveText(["Garden 0 cards"]);
	await expect(page.getByText("No boards yet.")).toHaveCount(0);
	await expect(
		page.getByRole("button", { name: "New", exact: true }),
	).toBeVisible();
});

/** The horizontal centre of `locator`'s box, in CSS pixels. */
async function centreX(locator: Locator): Promise<number> {
	const box = await locator.boundingBox();
	if (!box) throw new Error("not on screen");
	return box.x + box.width / 2;
}

test("the list pages sit in one centred column, with no sideways overflow", async ({
	page,
	isMobile,
}) => {
	if (!isMobile) await page.setViewportSize({ width: 1440, height: 900 });
	await signIn(page);
	await createBoard(page, "Garden");

	const main = page.getByRole("main");
	const lefts: number[] = [];
	for (const path of ["/", "/templates", "/settings"]) {
		await page.goto(path);
		const heading = page.getByRole("heading", { level: 1 });
		await expect(heading).toBeVisible();
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - window.innerWidth,
		);
		expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
		// The column (its header spans it) is centred in the page.
		const header = main.locator("header", { has: heading });
		expect(
			Math.abs((await centreX(header)) - (await centreX(main))),
			`${path} column is centred`,
		).toBeLessThanOrEqual(2);
		lefts.push((await heading.boundingBox())?.x ?? Number.NaN);
	}
	// Every list page's title starts at the same x.
	expect(Math.max(...lefts) - Math.min(...lefts)).toBeLessThanOrEqual(1);

	if (!isMobile) {
		// Rows keep a readable width on a wide screen.
		await page.goto("/");
		const row = await boardLinks(page).first().boundingBox();
		expect(row?.width).toBeLessThanOrEqual(768);
	}
});

test("each Board shows how many Cards are on it", async ({ page }) => {
	await signIn(page);
	await createBoard(page, "Empty");
	await createBoard(page, "Garden");

	await boardLinks(page).filter({ hasText: "Garden" }).click();
	const addColumn = page.getByRole("dialog", { name: "Add column" });
	await waitForHydration(page);
	await page.getByRole("button", { name: "Add column" }).click();
	await addColumn.getByLabel("Name").fill("To do");
	await addColumn.getByRole("button", { name: "Add", exact: true }).click();
	await expect(addColumn).toBeHidden();

	const newCard = page.getByRole("dialog", { name: "New card" });
	for (const title of ["Buy seeds", "Dig beds"]) {
		await page.getByRole("button", { name: "Add card" }).click();
		const titleBox = newCard.getByRole("textbox", { name: "Title" });
		await titleBox.fill(title);
		await titleBox.press("Enter");
		await expect(newCard).toBeHidden();
	}

	// Straight from the server on a fresh load, not just after navigating.
	await page.goto("/");
	await expect(boardLinks(page)).toHaveText([
		"Garden 2 cards",
		"Empty 0 cards",
	]);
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
		// Missing and someone else's answer alike: a 404 with the page.
		const response = await page.goto(path);
		expect(response?.status()).toBe(404);
		await expect(
			page.getByRole("heading", { level: 1, name: "Board not found" }),
		).toBeVisible();
		await expect(page.getByText("Private")).toHaveCount(0);
	}
});

test("the seed User sees the two demo Boards, with their Cards", async ({
	page,
	isMobile,
}) => {
	// One run only: two sign-ins to the same address at once each spend the
	// other's link. Nothing here depends on the viewport.
	test.skip(isMobile, "runs once, in desktop");
	await signIn(page, { email: "seed@example.test" });

	await expect(boardLinks(page)).toHaveText([
		/^Mobile app launch\s*8 cards$/,
		/^Kitchen renovation\s*5 cards$/,
	]);
});
