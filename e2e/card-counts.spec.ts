import { expect, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";

// Each Column's number of Cards next to its name (#172): in the Column's
// header on wider screens, in its tab on a phone. The counts follow adding,
// moving and deleting at once, count every Card while a Label filter hides
// some, and show on Templates too. Runs at both viewports; each test signs
// in as its own new User.

const column = (page: Page, name: string) =>
	page.getByRole("listitem", { name, exact: true });

const tab = (page: Page, name: string) =>
	page
		.getByRole("tablist", { name: "Jump to column" })
		.getByRole("tab", { name, exact: true });

/** The Card buttons in a Column, top to bottom. */
const cards = (page: Page, columnName: string) =>
	page
		.getByRole("list", { name: `Cards in ${columnName}`, exact: true })
		.getByRole("button");

/** Their titles, without the Card identifier under each (#224). */
const cardTitles = (page: Page, columnName: string) =>
	cards(page, columnName).locator('[data-slot="card-title"]');

/**
 * Expects each Column to show its number of Cards: in its tab on a phone,
 * read out as the tab's description, and in its header otherwise.
 */
async function expectCounts(
	page: Page,
	isMobile: boolean,
	counts: Record<string, number>,
) {
	for (const [name, count] of Object.entries(counts)) {
		const read = `${count} ${count === 1 ? "card" : "cards"}`;
		if (isMobile) {
			await expect(tab(page, name)).toHaveAccessibleDescription(read);
			await expect(
				tab(page, name).getByText(String(count), { exact: true }),
			).toBeVisible();
		} else {
			await expect(column(page, name).getByText(read)).toBeAttached();
			await expect(
				column(page, name).getByText(String(count), { exact: true }),
			).toBeVisible();
		}
	}
}

async function addColumn(page: Page, name: string) {
	const dialog = page.getByRole("dialog", { name: "Add column" });
	await clickUntil(page.getByRole("button", { name: "Add column" }), dialog);
	await dialog.getByLabel("Name").fill(name);
	await dialog.getByRole("button", { name: "Add", exact: true }).click();
	await expect(dialog).toBeHidden();
	await expect(column(page, name)).toBeAttached();
}

async function addCard(page: Page, columnName: string, title: string) {
	const dialog = page.getByRole("dialog", { name: "New card" });
	await clickUntil(
		column(page, columnName).getByRole("button", { name: "Add card" }),
		dialog,
	);
	const titleBox = dialog.getByRole("textbox", { name: "Title" });
	await titleBox.fill(title);
	await titleBox.press("Enter");
	await expect(dialog).toBeHidden();
	await expect(cardTitles(page, columnName).last()).toHaveText(title);
}

/** Signs in as a new User, creates a Board with these Columns and opens it. */
async function openNewBoard(page: Page, columns: string[]) {
	await signIn(page);
	const dialog = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), dialog);
	await dialog.getByLabel("Name").fill("Garden");
	await dialog.getByRole("button", { name: "Create" }).click();
	await page.getByRole("main").getByRole("link", { name: "Garden" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Garden");
	for (const name of columns) await addColumn(page, name);
}

test("counts follow adding, moving and deleting Cards, and ignore the Label filter", async ({
	page,
	isMobile,
}) => {
	await openNewBoard(page, ["To do", "Doing", "Done"]);
	await expectCounts(page, isMobile, { "To do": 0, Doing: 0, Done: 0 });

	await addCard(page, "To do", "Dig beds");
	await addCard(page, "To do", "Sow peas");
	await addCard(page, "Done", "Buy seeds");
	await expectCounts(page, isMobile, { "To do": 2, Doing: 0, Done: 1 });

	// Move Dig beds to Doing from the Card dialog.
	await cards(page, "To do").filter({ hasText: "Dig beds" }).click();
	const dialog = page.getByRole("dialog", { name: "Dig beds" });
	await dialog.getByRole("button", { name: "Move to" }).click();
	await page.getByRole("menuitemradio", { name: "Doing" }).click();
	await expect(dialog).toContainText("In Doing");
	// The open dialog hides the board from assistive technology: close it.
	await dialog.getByRole("button", { name: "Close" }).click();
	await expect(dialog).toBeHidden();
	await expectCounts(page, isMobile, { "To do": 1, Doing: 1, Done: 1 });

	// Delete it.
	await cards(page, "Doing").filter({ hasText: "Dig beds" }).click();
	await dialog.getByRole("button", { name: "Delete card" }).click();
	await page
		.getByRole("alertdialog", { name: "Delete this card?" })
		.getByRole("button", { name: "Delete" })
		.click();
	await expect(dialog).toBeHidden();
	await expectCounts(page, isMobile, { "To do": 1, Doing: 0, Done: 1 });

	// Label Buy seeds Urgent, then filter by Urgent: To do shows no Card but
	// still counts its one.
	await cards(page, "Done").filter({ hasText: "Buy seeds" }).click();
	const buy = page.getByRole("dialog", { name: "Buy seeds" });
	await buy.getByRole("button", { name: "Labels" }).click();
	const picker = page.getByRole("dialog", { name: "Labels" });
	await picker.getByRole("textbox", { name: "New label" }).fill("Urgent");
	await picker.getByRole("button", { name: "Add", exact: true }).click();
	await expect(picker.getByRole("checkbox", { name: "Urgent" })).toBeChecked();
	await page.keyboard.press("Escape");
	await expect(picker).toBeHidden();
	await page.keyboard.press("Escape");
	await expect(buy).toBeHidden();

	await page.getByRole("button", { name: "Filter by label" }).click();
	await page.getByRole("option", { name: "Urgent" }).click();
	await page.keyboard.press("Escape");
	await expect(cards(page, "To do")).toHaveCount(0);
	await expectCounts(page, isMobile, { "To do": 1, Doing: 0, Done: 1 });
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

test("the Boards page counts Cards added and deleted, and those of a deleted Column, on going straight back", async ({
	page,
}) => {
	const row = page.getByRole("main").getByRole("link", { name: /^Garden/ });
	await openNewBoard(page, ["To do", "Done"]);
	await addCard(page, "To do", "Dig beds");
	await addCard(page, "To do", "Sow peas");
	await addCard(page, "Done", "Buy seeds");
	await goToBoards(page);
	// Read once, not waited for: the old count never shows.
	expect(await row.textContent()).toBe("Garden 3 cards");

	await row.click();
	await cards(page, "Done").filter({ hasText: "Buy seeds" }).click();
	const dialog = page.getByRole("dialog", { name: "Buy seeds" });
	await dialog.getByRole("button", { name: "Delete card" }).click();
	await page
		.getByRole("alertdialog", { name: "Delete this card?" })
		.getByRole("button", { name: "Delete" })
		.click();
	await expect(dialog).toBeHidden();
	await goToBoards(page);
	expect(await row.textContent()).toBe("Garden 2 cards");

	await row.click();
	await page.getByRole("button", { name: "Delete column To do" }).click();
	await page
		.getByRole("alertdialog")
		.getByRole("button", { name: "Delete" })
		.click();
	await expect(column(page, "To do")).toHaveCount(0);
	await goToBoards(page);
	expect(await row.textContent()).toBe("Garden 0 cards");
});

test("a Template's Columns show their counts", async ({ page, isMobile }) => {
	await signIn(page, { path: "/templates" });
	const dialog = page.getByRole("dialog", { name: "New template" });
	await clickUntil(
		page.getByRole("button", { name: "New", exact: true }),
		dialog,
	);
	await dialog.getByRole("textbox").fill("Sprint");
	await dialog.getByRole("button", { name: "Create", exact: true }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sprint");

	await addColumn(page, "Backlog");
	await addColumn(page, "Doing");
	await addCard(page, "Backlog", "Plan");
	await expectCounts(page, isMobile, { Backlog: 1, Doing: 0 });
});
