import { expect, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { waitForHydration } from "./helpers/hydration";

// Archiving a Board (#209), at both viewports: it leaves the Active tab of
// `/` for the Archived one, which is kept in the URL, and stays editable.
// Unarchiving it (#210) brings it back to the Active tab.
// Each test signs in as its own new User, who starts with no Boards.

const boardLinks = (page: Page) => page.getByRole("main").getByRole("link");
const tab = (page: Page, name: "Active" | "Archived") =>
	page.getByRole("tab", { name });
// Exact, since "Unarchive board" contains "archive board".
const menuItem = (page: Page, name: string) =>
	page.getByRole("menuitem", { name, exact: true });
const archivedBadge = (page: Page) =>
	page.getByRole("main").getByText("Archived", { exact: true });

async function createBoard(page: Page, name: string) {
	const dialog = page.getByRole("dialog", { name: "New board" });
	await waitForHydration(page);
	// New in the header, or New board in the empty state: never both.
	await page.getByRole("button", { name: /^New( board)?$/ }).click();
	await dialog.getByLabel("Name").fill(name);
	await dialog.getByRole("button", { name: "Create" }).click();
	await expect(dialog).toBeHidden();
}

test("archiving a Board moves it to the Archived tab, which stays in the URL, and it stays editable", async ({
	page,
}) => {
	await signIn(page);
	await createBoard(page, "Garden");
	await createBoard(page, "Home");

	await boardLinks(page).filter({ hasText: "Garden" }).click();
	await expect(
		page.getByRole("heading", { level: 1, name: "Garden" }),
	).toBeVisible();
	await waitForHydration(page);
	await page.getByRole("button", { name: "Board actions" }).click();
	await menuItem(page, "Archive board").click();

	// Straight back to the Boards page, on Active, with no confirmation.
	await expect(page).toHaveURL(/\/$/);
	await expect(tab(page, "Active")).toHaveAttribute("aria-selected", "true");
	await expect(boardLinks(page)).toHaveText(["Home 0 cards"]);

	await waitForHydration(page);
	await tab(page, "Archived").click();
	await expect(page).toHaveURL(/\/\?tab=archived$/);
	await expect(boardLinks(page)).toHaveText(["Garden 0 cards"]);
	await expect(page.getByRole("button", { name: /^New/ })).toHaveCount(0);

	// Reload keeps the tab.
	await page.reload();
	await expect(tab(page, "Archived")).toHaveAttribute("aria-selected", "true");
	await expect(boardLinks(page)).toHaveText(["Garden 0 cards"]);

	// The archived Board opens and can still be changed.
	await waitForHydration(page);
	await boardLinks(page).filter({ hasText: "Garden" }).click();
	await expect(
		page.getByRole("heading", { level: 1, name: "Garden" }),
	).toBeVisible();
	await waitForHydration(page);
	await page.getByRole("button", { name: "Add column" }).click();
	const dialog = page.getByRole("dialog", { name: "Add column" });
	await dialog.getByLabel("Name").fill("To do");
	await dialog.getByRole("button", { name: "Add" }).click();
	await expect(
		page.getByRole("heading", { level: 2, name: "To do" }),
	).toBeVisible();
	// Already archived, so not offered again.
	await page.getByRole("button", { name: "Board actions" }).click();
	await expect(page.getByRole("menuitem", { name: "Labels" })).toBeVisible();
	await expect(menuItem(page, "Archive board")).toHaveCount(0);
	await page.keyboard.press("Escape");

	// Back lands on the Archived tab again.
	await page.goBack();
	await expect(page).toHaveURL(/\/\?tab=archived$/);
	await expect(boardLinks(page)).toHaveText(["Garden 0 cards"]);

	await waitForHydration(page);
	await tab(page, "Active").click();
	await expect(page).toHaveURL(/\/$/);
	await expect(boardLinks(page)).toHaveText(["Home 0 cards"]);
});

/** Goes to the Boards page from the sidebar, without loading a new page. */
async function goToBoards(page: Page) {
	const openMenu = page.getByRole("button", { name: "Open menu" });
	const link = page.getByRole("link", { name: "Boards", exact: true });
	// Neither can be reached until a dialog that is closing has gone.
	await expect(openMenu.or(link)).toBeVisible();
	const inMenu = await openMenu.isVisible();
	if (inMenu) await openMenu.click();
	await link.click();
	// The menu slides away; the next call must not find its link still there.
	if (inMenu) await expect(link).toBeHidden();
	await expect(
		page.getByRole("heading", { level: 1, name: "Boards" }),
	).toBeVisible();
}

test("archiving and unarchiving show in both tabs at once, though both were already open", async ({
	page,
}) => {
	await signIn(page);
	await createBoard(page, "Garden");
	await createBoard(page, "Home");
	await tab(page, "Archived").click();
	await expect(page.getByText("No archived boards.")).toBeVisible();
	await tab(page, "Active").click();

	await boardLinks(page).filter({ hasText: "Garden" }).click();
	await page.getByRole("button", { name: "Board actions" }).click();
	await menuItem(page, "Archive board").click();
	await expect(
		page.getByRole("heading", { level: 1, name: "Boards" }),
	).toBeVisible();
	// Read once, not waited for: the old lists never show.
	expect(await boardLinks(page).allTextContents()).toEqual(["Home 0 cards"]);
	await tab(page, "Archived").click();
	await expect(tab(page, "Archived")).toHaveAttribute("aria-selected", "true");
	expect(await boardLinks(page).allTextContents()).toEqual(["Garden 0 cards"]);

	await boardLinks(page).filter({ hasText: "Garden" }).click();
	await page.getByRole("button", { name: "Board actions" }).click();
	await menuItem(page, "Unarchive board").click();
	await expect(archivedBadge(page)).toHaveCount(0);
	await goToBoards(page);
	expect(await boardLinks(page).allTextContents()).toEqual([
		"Home 0 cards",
		"Garden 0 cards",
	]);
	await tab(page, "Archived").click();
	await expect(page.getByText("No archived boards.")).toBeVisible();
});

test("the Archived tab with nothing in it says so, and offers no New board", async ({
	page,
}) => {
	await signIn(page, { path: "/?tab=archived" });

	await expect(tab(page, "Archived")).toHaveAttribute("aria-selected", "true");
	await expect(page.getByText("No archived boards.")).toBeVisible();
	await expect(page.getByText("No boards yet.")).toHaveCount(0);
	await expect(page.getByRole("button", { name: /^New/ })).toHaveCount(0);

	await tab(page, "Active").click();
	await expect(page.getByText("No boards yet.")).toBeVisible();
	await expect(page.getByRole("button", { name: "New board" })).toBeVisible();
});

test("an archived Board shows an Archived badge, and unarchiving it brings it back to the Active tab", async ({
	page,
}) => {
	await signIn(page);
	await createBoard(page, "Garden");
	await createBoard(page, "Home");
	const badge = archivedBadge(page);

	// An active Board has no badge and offers Archive, not Unarchive.
	await boardLinks(page).filter({ hasText: "Garden" }).click();
	const heading = page.getByRole("heading", { level: 1, name: "Garden" });
	await expect(heading).toBeVisible();
	await expect(badge).toHaveCount(0);
	await waitForHydration(page);
	await page.getByRole("button", { name: "Board actions" }).click();
	await expect(menuItem(page, "Unarchive board")).toHaveCount(0);
	await menuItem(page, "Archive board").click();
	await expect(page).toHaveURL(/\/$/);

	// Open it again from the Archived tab: badge beside the name.
	await waitForHydration(page);
	await tab(page, "Archived").click();
	await boardLinks(page).filter({ hasText: "Garden" }).click();
	await expect(heading).toBeVisible();
	await expect(badge).toBeVisible();
	const boardURL = page.url();

	// Unarchive: no confirmation, the badge goes, and the Board stays open.
	await waitForHydration(page);
	await page.getByRole("button", { name: "Board actions" }).click();
	await expect(menuItem(page, "Archive board")).toHaveCount(0);
	await menuItem(page, "Unarchive board").click();
	await expect(badge).toHaveCount(0);
	await expect(page.getByRole("alertdialog")).toHaveCount(0);
	expect(page.url()).toBe(boardURL);
	await expect(heading).toBeVisible();
	await page.getByRole("button", { name: "Board actions" }).click();
	await expect(menuItem(page, "Archive board")).toBeVisible();
	await page.keyboard.press("Escape");

	// Back on the Active tab, and gone from Archived, after a reload too.
	await page.goto("/");
	await expect(boardLinks(page)).toHaveText(["Home 0 cards", "Garden 0 cards"]);
	await page.goto("/?tab=archived");
	await expect(page.getByText("No archived boards.")).toBeVisible();
});

test("a long archived Board name still wraps on a phone and ends in … wider, with the badge beside it", async ({
	page,
}) => {
	// 39 wide letters: too wide for one row anywhere, within the 40 allowed.
	const long = "WWWWWWW WWWWWWW WWWWWWW WWWWWWW WWWWWWW";
	await signIn(page);
	await createBoard(page, long);
	await boardLinks(page).first().click();
	await waitForHydration(page);
	await page.getByRole("button", { name: "Board actions" }).click();
	await menuItem(page, "Archive board").click();
	await expect(page).toHaveURL(/\/$/);
	await page.goto("/?tab=archived");
	await boardLinks(page).first().click();

	const heading = page.getByRole("heading", { level: 1, name: long });
	const badge = archivedBadge(page);
	await expect(heading).toBeVisible();
	await expect(badge).toBeVisible();
	const name = heading.getByRole("button");
	const [nameBox, badgeBox, viewport] = await Promise.all([
		heading.boundingBox(),
		badge.boundingBox(),
		page.viewportSize(),
	]);
	if (!nameBox || !badgeBox || !viewport) throw new Error("Not laid out");
	// Both fit on screen, side by side, without overlapping.
	expect(badgeBox.x).toBeGreaterThanOrEqual(nameBox.x + nameBox.width);
	expect(badgeBox.x + badgeBox.width).toBeLessThanOrEqual(viewport.width);
	// Level with the name's first line.
	expect(badgeBox.y).toBeLessThan(nameBox.y + 40);
	const { clipped, lines } = await name.evaluate((element) => ({
		clipped: element.scrollWidth > element.clientWidth,
		lines: Math.round(
			element.getBoundingClientRect().height /
				Number.parseFloat(getComputedStyle(element).lineHeight),
		),
	}));
	if (viewport.width < 768) {
		// A phone wraps the name rather than cutting it short.
		expect(clipped).toBe(false);
		expect(lines).toBeGreaterThan(1);
	} else {
		expect(clipped).toBe(true);
	}
});
