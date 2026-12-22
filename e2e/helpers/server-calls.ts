import type { Page } from "@playwright/test";

/** Every server function the page calls from now on, by URL. */
export function serverFnCalls(page: Page): string[] {
	const calls: string[] = [];
	page.on("request", (request) => {
		if (request.url().includes("/_serverFn/")) calls.push(request.url());
	});
	return calls;
}
