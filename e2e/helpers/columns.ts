import { expect, type Locator, type Page } from "@playwright/test";

import { clickUntil } from "./click";

/**
 * Opens the Add column dialog of the Board or own Template on screen, with
 * Columns or without, and returns it.
 */
export async function openAddColumn(page: Page): Promise<Locator> {
	const dialog = page.getByRole("dialog", { name: "Add column" });
	await clickUntil(page.getByRole("button", { name: "Add column" }), dialog);
	return dialog;
}

/** Adds a Column to the Board or own Template, and waits for it to show. */
export async function addColumn(page: Page, name: string): Promise<void> {
	const dialog = await openAddColumn(page);
	await dialog.getByLabel("Name").fill(name);
	await dialog.getByRole("button", { name: "Add", exact: true }).click();
	await expect(dialog).toBeHidden();
	await expect(
		page
			.getByRole("list", { name: "Columns" })
			.getByRole("heading", { level: 2 })
			.last(),
	).toHaveText(name);
}
