import { expect, test } from "@playwright/test";

// The smoke test the deploy workflows run against a deployed app (selected
// with `--grep @smoke`). It runs locally with the other specs too. Keep it
// fast and read-only: it runs against the shared test database, so it never
// signs in (a sign-in writes a User and a session).

test("a signed-out visitor is sent to the sign-in page @smoke", async ({
	page,
}) => {
	const response = await page.goto("/");

	expect(response?.status()).toBe(200);
	await expect(page).toHaveURL(/\/sign-in\?redirect=%2F$/);
	await expect(page).toHaveTitle("Sign in · TanStack Kanban");
	await expect(
		page.getByRole("heading", { level: 1, name: "Sign in" }),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Email me a sign-in link" }),
	).toBeEnabled();
});

// Better Auth answers only when this environment's auth config is complete
// (on Vercel: BETTER_AUTH_SECRET, RESEND_API_KEY and RESEND_FROM), so this
// fails a deploy that is missing one.
test("the auth API answers @smoke", async ({ request }) => {
	const response = await request.get("/api/auth/get-session");

	expect(response.status()).toBe(200);
	expect(await response.json()).toBeNull();
});
