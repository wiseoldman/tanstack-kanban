import { expect, test } from "@playwright/test";

// The smoke test the deploy workflows run against a deployed app (selected
// with `--grep @smoke`). It runs locally with the other specs too. Keep it
// fast and read-only: it runs against the shared test database, so it never
// signs in (a sign-in writes a User and a session).

const SECURITY_HEADERS = {
	"x-content-type-options": "nosniff",
	"referrer-policy": "strict-origin-when-cross-origin",
	"content-security-policy": "frame-ancestors 'none'",
};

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

test("a page carries the security headers @smoke", async ({ request }) => {
	const response = await request.get("/sign-in");

	expect(response.status()).toBe(200);
	expect(response.headers()).toMatchObject(SECURITY_HEADERS);
});

// Vercel's CDN serves static files without running the app, so their headers
// come from the routing config in the build, which only a deployed app uses.
test("a static file carries the security headers @smoke", async ({
	request,
}) => {
	test.skip(
		!process.env.PLAYWRIGHT_BASE_URL,
		"`vite preview` serves static files without Vercel's headers",
	);
	const response = await request.get("/favicon.svg");

	expect(response.status()).toBe(200);
	expect(response.headers()).toMatchObject(SECURITY_HEADERS);
});
