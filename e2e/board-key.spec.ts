import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";

// Changing a Board's key (#226): Board actions › Edit key opens a dialog
// with the current key. A key that isn't 2 to 5 of A-Z and 0-9, or that
// another of the User's Boards has, shows an error and saves nothing; a good
// one renumbers every Card on the Board at once. Runs at both viewports;
// each test signs in as its own new User.

/** Clicks `button` until `opened` shows: a click before hydration is lost. */
async function clickUntil(button: Locator, opened: Locator) {
	await expect(async () => {
		await button.click();
		await expect(opened).toBeVisible({ timeout: 1_000 });
	}).toPass();
}

async function newBoard(page: Page, name: string) {
	const dialog = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), dialog);
	await dialog.getByLabel("Name").fill(name);
	await dialog.getByRole("button", { name: "Create" }).click();
	await expect(dialog).toBeHidden();
}

/** The Card buttons in a Column, top to bottom. */
const cards = (page: Page, columnName: string) =>
	page
		.getByRole("list", { name: `Cards in ${columnName}`, exact: true })
		.getByRole("button");

async function addCard(page: Page, columnName: string, title: string) {
	const dialog = page.getByRole("dialog", { name: "New card" });
	await clickUntil(
		page
			.getByRole("listitem", { name: columnName, exact: true })
			.getByRole("button", { name: "Add card" }),
		dialog,
	);
	const titleBox = dialog.getByRole("textbox", { name: "Title" });
	await titleBox.fill(title);
	await titleBox.press("Enter");
	await expect(dialog).toBeHidden();
}

test("a Board's key can be changed from Board actions, and its Cards take the new key", async ({
	page,
}) => {
	await signIn(page);
	await newBoard(page, "Mail");
	await newBoard(page, "Garden");
	await page.getByRole("main").getByRole("link", { name: "Garden" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Garden");
	const addColumn = page.getByRole("dialog", { name: "Add column" });
	await clickUntil(page.getByRole("button", { name: "Add column" }), addColumn);
	await addColumn.getByLabel("Name").fill("To do");
	await addColumn.getByRole("button", { name: "Add", exact: true }).click();
	await expect(addColumn).toBeHidden();
	await addCard(page, "To do", "Dig beds");
	await addCard(page, "To do", "Plant peas");
	await expect(cards(page, "To do")).toHaveText([
		"Dig bedsGAR-1",
		"Plant peasGAR-2",
	]);

	const editKey = page.getByRole("dialog", { name: "Edit key" });
	await page.getByRole("button", { name: "Board actions" }).click();
	await page.getByRole("menuitem", { name: "Edit key" }).click();
	await expect(editKey).toBeVisible();
	const key = editKey.getByRole("textbox", { name: "Key" });
	await expect(key).toHaveValue("GAR");

	// Another of the User's Boards has MAI: nothing is saved.
	await key.fill("");
	await key.pressSequentially("mai");
	await expect(key).toHaveValue("MAI");
	await key.press("Enter");
	await expect(editKey).toContainText(
		"Another of your boards already uses MAI.",
	);
	await expect(key).toHaveAttribute("aria-invalid", "true");

	// Too short: caught before anything is sent.
	await key.fill("Y");
	await key.press("Enter");
	await expect(editKey).toContainText("Use 2 to 5 letters A–Z or digits.");

	await key.fill("yard");
	await key.press("Enter");
	await expect(editKey).toBeHidden();
	await expect(cards(page, "To do")).toHaveText([
		"Dig bedsYARD-1",
		"Plant peasYARD-2",
	]);

	// The new key is saved, not just shown.
	await page.reload();
	await expect(cards(page, "To do")).toHaveText([
		"Dig bedsYARD-1",
		"Plant peasYARD-2",
	]);
});
