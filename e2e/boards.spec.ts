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

/** Goes to a page from the sidebar, without loading a new page. */
async function goTo(page: Page, name: "Boards" | "Templates") {
	const openMenu = page.getByRole("button", { name: "Open menu" });
	const link = page.getByRole("link", { name, exact: true });
	// Neither can be reached until a dialog that is closing has gone.
	await expect(openMenu.or(link)).toBeVisible();
	const inMenu = await openMenu.isVisible();
	if (inMenu) await openMenu.click();
	await link.click();
	// The menu slides away; the next goTo must not find its link still there.
	if (inMenu) await expect(link).toBeHidden();
	await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

/** Every server function the page calls from now on, by URL. */
function serverFnCalls(page: Page): string[] {
	const calls: string[] = [];
	page.on("request", (request) => {
		if (request.url().includes("/_serverFn/")) calls.push(request.url());
	});
	return calls;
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

test("the Boards are in the server's HTML, and aren't fetched again on load", async ({
	page,
}) => {
	await signIn(page);
	await createBoard(page, "Garden");
	const html = await (await page.request.get("/")).text();
	expect(html).toMatch(/<span[^>]*>Garden<\/span>/);

	const calls = serverFnCalls(page);
	await page.goto("/");
	await waitForHydration(page);
	await page.waitForLoadState("networkidle");

	await expect(boardLinks(page)).toHaveText(["Garden 0 cards"]);
	expect(calls).toEqual([]);
});

test("a rename and a delete show on going straight back to the list", async ({
	page,
}) => {
	await signIn(page);
	await createBoard(page, "Garden");
	await createBoard(page, "Home");

	await boardLinks(page).filter({ hasText: "Garden" }).click();
	await page.getByRole("button", { name: "Garden", exact: true }).click();
	const nameBox = page.getByRole("textbox", { name: "Board name" });
	await nameBox.fill("Allotment");
	await nameBox.press("Enter");
	await expect(
		page.getByRole("heading", { level: 1, name: "Allotment" }),
	).toBeVisible();
	await goTo(page, "Boards");
	// Read once, not waited for: the old name never shows.
	expect(await boardLinks(page).allTextContents()).toEqual([
		"Home 0 cards",
		"Allotment 0 cards",
	]);

	await boardLinks(page).filter({ hasText: "Allotment" }).click();
	await page.getByRole("button", { name: "Board actions" }).click();
	await page.getByRole("menuitem", { name: "Delete board" }).click();
	await page
		.getByRole("alertdialog", { name: "Delete this board?" })
		.getByRole("button", { name: "Delete", exact: true })
		.click();
	await expect(
		page.getByRole("heading", { level: 1, name: "Boards" }),
	).toBeVisible();
	expect(await boardLinks(page).allTextContents()).toEqual(["Home 0 cards"]);
});

test("a Board made in another tab shows on coming back, once 30 seconds have passed", async ({
	page,
	context,
}) => {
	await page.clock.install();
	await signIn(page);
	await createBoard(page, "Garden");
	const other = await context.newPage();
	await other.goto("/");
	await createBoard(other, "Home");
	const returnToTab = () =>
		page.evaluate(() =>
			document.dispatchEvent(new Event("visibilitychange", { bubbles: true })),
		);

	// Still fresh: coming back fetches nothing.
	const calls = serverFnCalls(page);
	await returnToTab();
	await page.waitForLoadState("networkidle");
	expect(calls).toEqual([]);

	await page.clock.fastForward("00:31");
	await returnToTab();
	await expect(boardLinks(page)).toHaveText(["Home 0 cards", "Garden 0 cards"]);
});

test("offline, creating a Board fails at once, keeps the dialog open and isn't sent later", async ({
	page,
	context,
}) => {
	await signIn(page);
	await waitForHydration(page);
	await page.getByRole("button", { name: "New board" }).click();
	const dialog = page.getByRole("dialog", { name: "New board" });
	await dialog.getByLabel("Name").fill("Garden");

	await context.setOffline(true);
	await dialog.getByRole("button", { name: "Create" }).click();
	await expect(dialog.getByRole("alert")).toHaveText(
		"Couldn't create the board. Try again.",
	);
	await expect(dialog.getByLabel("Name")).toHaveValue("Garden");

	await context.setOffline(false);
	await page.waitForLoadState("networkidle");
	await dialog.getByRole("button", { name: "Create" }).click();
	await expect(dialog).toBeHidden();
	// Only the second try was saved.
	await expect(boardLinks(page)).toHaveText(["Garden 0 cards"]);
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
