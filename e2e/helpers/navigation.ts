import { expect, type Page } from "@playwright/test";

/** Goes to a page from the sidebar, without loading a new page. */
export async function goTo(
	page: Page,
	name: "Boards" | "Templates",
): Promise<void> {
	const openMenu = page.getByRole("button", { name: "Open menu" });
	const link = page.getByRole("link", { name, exact: true });
	// Neither can be reached until a dialog that is closing has gone.
	await expect(openMenu.or(link)).toBeVisible();
	const inMenu = await openMenu.isVisible();
	if (inMenu) await openMenu.click();
	await link.click();
	// The menu slides away; the next call must not find its link still there.
	if (inMenu) await expect(link).toBeHidden();
	await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

/** What the browser does when the User comes back to the tab. */
export async function returnToTab(page: Page): Promise<void> {
	await page.evaluate(() =>
		document.dispatchEvent(new Event("visibilitychange", { bubbles: true })),
	);
}
