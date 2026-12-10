import { randomUUID } from "node:crypto";

import { type APIRequestContext, expect, type Page } from "@playwright/test";

import { waitForHydration } from "./hydration";

// Signs in the way a person does, reading the magic link from the dev and
// test-only outbox (GET /api/dev/outbox) instead of an inbox. Works against
// a local build only: deployed apps send real email and answer 404 there.

/** A fresh address, so each test gets its own User. */
export function newEmail(name = "e2e"): string {
	return `${name}-${randomUUID()}@example.test`;
}

/** Fills in the sign-in form on the current page and waits for "check your email". */
export async function requestLink(page: Page, email: string): Promise<void> {
	await waitForHydration(page);
	await page.getByLabel("Email").fill(email);
	await page.getByRole("button", { name: "Email me a sign-in link" }).click();
	await expect(
		page.getByRole("heading", { name: "Check your email" }),
	).toBeVisible();
}

/** The newest magic link the app sent to `email`. */
export async function linkFor(
	request: APIRequestContext,
	email: string,
): Promise<string> {
	const response = await request.get(
		`/api/dev/outbox?email=${encodeURIComponent(email)}`,
	);
	expect(response.status(), await response.text()).toBe(200);
	const { url } = (await response.json()) as { url: string };
	return url;
}

/**
 * Signs `page` in as `email` (a new User by default) and leaves it on `path`,
 * hydrated and ready to click. Returns the email.
 */
export async function signIn(
	page: Page,
	{ email = newEmail(), path = "/" }: { email?: string; path?: string } = {},
): Promise<string> {
	await page.goto(`/sign-in?redirect=${encodeURIComponent(path)}`);
	await requestLink(page, email);
	await page.goto(await linkFor(page.request, email));
	await expect(page).toHaveURL(path);
	await waitForHydration(page);
	return email;
}
