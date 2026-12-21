import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";

// Card identifiers (#224): each Card on a Board shows its Board key and
// number, like `MAL-1`, on its face and in the Card dialog. Numbers count up
// as Cards are added and are never reused. Runs at both viewports; each test
// signs in as its own new User.

/** Clicks `button` until `opened` shows: a click before hydration is lost. */
async function clickUntil(button: Locator, opened: Locator) {
	await expect(async () => {
		await button.click();
		await expect(opened).toBeVisible({ timeout: 1_000 });
	}).toPass();
}

const column = (page: Page, name: string) =>
	page.getByRole("listitem", { name, exact: true });

/** The Card buttons in a Column, top to bottom. */
const cards = (page: Page, columnName: string) =>
	page
		.getByRole("list", { name: `Cards in ${columnName}`, exact: true })
		.getByRole("button");

const card = (page: Page, columnName: string, title: string) =>
	cards(page, columnName).filter({ hasText: title });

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
	await expect(card(page, columnName, title)).toBeVisible();
}

test("a new Board's Cards show its key and their numbers, on the face and in the dialog", async ({
	page,
}) => {
	await signIn(page);
	const newBoard = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), newBoard);
	await newBoard.getByLabel("Name").fill("Mobile app launch");
	await newBoard.getByRole("button", { name: "Create" }).click();
	await page
		.getByRole("main")
		.getByRole("link", { name: "Mobile app launch" })
		.click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"Mobile app launch",
	);
	const addColumn = page.getByRole("dialog", { name: "Add column" });
	await clickUntil(page.getByRole("button", { name: "Add column" }), addColumn);
	await addColumn.getByLabel("Name").fill("To do");
	await addColumn.getByRole("button", { name: "Add", exact: true }).click();
	await expect(addColumn).toBeHidden();

	await addCard(page, "To do", "Offline mode");
	await addCard(page, "To do", "Store listing");

	// Quiet, under the title: the title still leads the Card's name.
	await expect(cards(page, "To do")).toHaveText([
		"Offline modeMAL-1",
		"Store listingMAL-2",
	]);
	await expect(card(page, "To do", "Offline mode")).toHaveAccessibleName(
		/^Offline mode/,
	);

	await card(page, "To do", "Offline mode").click();
	const dialog = page.getByRole("dialog", { name: "Offline mode" });
	await expect(dialog.getByText("MAL-1", { exact: true })).toBeVisible();
	await expect(dialog).toContainText("In To do");

	// Deleting a Card never frees its number.
	await dialog.getByRole("button", { name: "Close" }).click();
	await expect(dialog).toBeHidden();
	await card(page, "To do", "Store listing").click();
	await page
		.getByRole("dialog", { name: "Store listing" })
		.getByRole("button", { name: "Delete card" })
		.click();
	await page
		.getByRole("alertdialog", { name: "Delete this card?" })
		.getByRole("button", { name: "Delete" })
		.click();
	await expect(card(page, "To do", "Store listing")).toHaveCount(0);

	await addCard(page, "To do", "Push notifications");

	await expect(cards(page, "To do")).toHaveText([
		"Offline modeMAL-1",
		"Push notificationsMAL-3",
	]);

	// And it survives a reload: the identifier is stored, not drawn.
	await page.reload();
	await expect(card(page, "To do", "Push notifications")).toContainText(
		"MAL-3",
	);
});
