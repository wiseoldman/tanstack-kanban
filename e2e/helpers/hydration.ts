import type { Page } from "@playwright/test";

/**
 * Waits until React has hydrated the page, which the root route marks with
 * `data-hydrated` on <html> (src/routes/__root.tsx). A click, fill or submit
 * before that lands on server-rendered markup nothing listens to, and is
 * lost. Call it after a full page load (`page.goto`, a redirect) and before
 * acting; client-side navigation keeps the marker.
 */
export async function waitForHydration(page: Page): Promise<void> {
	await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
}
