import { expect, test } from "@playwright/test";

// Google and GitHub buttons show only where their client id and secret are
// set (ADR 0004). e2e serves the app without them, so this checks the
// magic-link-only page; unit tests cover the configured providers without
// calling Google or GitHub (src/features/auth/providers.test.ts and
// SignInPage.test.tsx).

test("with no providers configured, sign-in offers only the email link and nothing errors", {
	tag: "@desktop-only",
}, async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});

	const response = await page.goto("/sign-in");

	expect(response?.status()).toBe(200);
	await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Email me a sign-in link" }),
	).toBeVisible();
	await expect(page.getByRole("button", { name: /Continue with/ })).toHaveCount(
		0,
	);
	await expect(
		page.getByText("We'll email you a link to sign in. No password needed."),
	).toBeVisible();
	expect(errors).toEqual([]);
});

test("a provider sign-in that came back with an error says which provider", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await page.goto(
		"/sign-in?redirect=%2Fsettings&provider=github&error=access_denied",
	);

	await expect(page.getByRole("alert")).toHaveText(
		"Signing in with GitHub didn't work. Try again, or get a link by email.",
	);
	await expect(
		page.getByRole("button", { name: "Email me a sign-in link" }),
	).toBeVisible();
});
