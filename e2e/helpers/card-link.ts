import type { Page } from "@playwright/test";

/**
 * A link that opens the dialog of the Card on screen over its Board. While a
 * Card is open the address is its page's, and that is what a refresh shows.
 */
export function dialogLink(page: Page): string {
	return page.url().replace("/cards/", "?card=");
}
