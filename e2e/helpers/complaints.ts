import type { Page } from "@playwright/test";

/** Everything the page complained about, hydration mismatches included. */
export function complaints(page: Page): string[] {
	const seen: string[] = [];
	page.on("pageerror", (error) => seen.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") seen.push(message.text());
	});
	return seen;
}
