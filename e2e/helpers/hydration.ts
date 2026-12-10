import type { Page } from "@playwright/test";

/**
 * Waits until React has hydrated the page, which the root route marks with
 * `data-hydrated` on <html> (src/routes/__root.tsx). A click, fill or submit
 * before that lands on server-rendered markup nothing listens to, and is
 * lost. Call it once the new page is the one on screen (after `page.goto`,
 * or after asserting the URL a redirect leads to) and before acting: called
 * straight after a click that loads a new page, it can match the old page's
 * marker. Client-side navigation keeps the marker.
 */
export async function waitForHydration(page: Page): Promise<void> {
	await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
}
