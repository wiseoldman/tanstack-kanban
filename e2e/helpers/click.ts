import { expect, type Locator } from "@playwright/test";

/**
 * Clicks `button` until `opened` shows: a click on the server-rendered page
 * before React hydrates is lost, so it is tried again.
 */
export async function clickUntil(
	button: Locator,
	opened: Locator,
): Promise<void> {
	await expect(async () => {
		await button.click();
		await expect(opened).toBeVisible({ timeout: 1_000 });
	}).toPass();
}
