import { expect, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { waitForHydration } from "./helpers/hydration";

// Archiving a Board (#209), at both viewports: it leaves the Active tab of
// `/` for the Archived one, which is kept in the URL, and stays editable.
// Each test signs in as its own new User, who starts with no Boards.

const boardLinks = (page: Page) => page.getByRole("main").getByRole("link");
const tab = (page: Page, name: "Active" | "Archived") =>
	page.getByRole("tab", { name });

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
	await page.getByRole("menuitem", { name: "Archive board" }).click();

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
	await expect(
		page.getByRole("menuitem", { name: "Archive board" }),
	).toHaveCount(0);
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
