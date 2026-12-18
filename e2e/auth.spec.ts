import { expect, type Page, test } from "@playwright/test";

import { linkFor, newEmail, requestLink, signIn } from "./helpers/auth";
import { waitForHydration } from "./helpers/hydration";

// Sign-in, redirect-back and sign-out, at both viewports. Each test signs in
// as its own new User.

/** Opens the sidebar's User menu; on phones the sidebar is a sheet first. */
async function openUserMenu(page: Page, isMobile: boolean, name: string) {
	await waitForHydration(page);
	if (isMobile) {
		await page.getByRole("button", { name: "Open menu" }).click();
	}
	await page.getByRole("button", { name: `User menu for ${name}` }).click();
}

test("a signed-out visitor is sent to sign in, and comes back to the page they asked for", async ({
	page,
}) => {
	await page.goto("/settings");

	await expect(page).toHaveURL("/sign-in?redirect=%2Fsettings");
	await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
	await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);

	const email = newEmail("redirect");
	await requestLink(page, email);
	await page.goto(await linkFor(page.request, email));

	await expect(page).toHaveURL("/settings");
	await expect(
		page.getByRole("heading", { level: 1, name: "Settings" }),
	).toBeVisible();
});

test("the first sign-in creates the User, named after the email, and a later one reuses it", async ({
	page,
	isMobile,
}) => {
	const email = newEmail("ada");
	const name = email.split("@")[0] as string;

	await signIn(page, { email });
	await openUserMenu(page, isMobile, name);
	await expect(page.getByRole("menu")).toContainText(email);
	await page.getByRole("menuitem", { name: "Sign out" }).click();
	await expect(page).toHaveURL("/sign-in");

	await signIn(page, { email });
	await openUserMenu(page, isMobile, name);
	await expect(page.getByRole("menu")).toContainText(email);
});

test("a used link says so and offers a new one", async ({ page }) => {
	const email = await signIn(page, { path: "/templates" });
	const used = await linkFor(page.request, email);
	await page.context().clearCookies();

	await page.goto(used);

	await expect(page).toHaveURL(/\/sign-in\?.*error=INVALID_TOKEN/);
	await expect(page.getByRole("alert")).toContainText(
		"expired or was already used",
	);
	await requestLink(page, email);
	await page.goto(await linkFor(page.request, email));
	await expect(page).toHaveURL("/templates");
});

test("signing out returns to sign in, and pages are guarded again", async ({
	page,
	isMobile,
}) => {
	const email = await signIn(page);

	await openUserMenu(page, isMobile, email.split("@")[0] as string);
	await page.getByRole("menuitem", { name: "Sign out" }).click();

	await expect(page).toHaveURL("/sign-in");
	await page.goto("/templates");
	await expect(page).toHaveURL("/sign-in?redirect=%2Ftemplates");
});

test("the outbox only knows links it sent", async ({ request }) => {
	const response = await request.get(
		`/api/dev/outbox?email=${encodeURIComponent(newEmail("nobody"))}`,
	);
	expect(response.status()).toBe(404);
});

// e2e has no VERCEL_ENV, like every deploy but a preview (#158).
test("outside a preview there is no preview tester sign-in", async ({
	page,
}) => {
	await page.goto("/sign-in");
	await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Sign in as preview tester" }),
	).toHaveCount(0);

	const response = await page.request.post("/api/preview/tester-sign-in", {
		form: { redirect: "/" },
		maxRedirects: 0,
	});
	expect(response.status()).toBe(404);
});

test("the app mark shows on sign-in, on Check your email and in the sidebar", async ({
	page,
	isMobile,
}) => {
	const mark = page.locator('[data-slot="app-mark"]');

	await page.goto("/sign-in");
	await expect(mark).toBeVisible();
	const email = newEmail("mark");
	await requestLink(page, email);
	await expect(mark).toBeVisible();

	await page.goto(await linkFor(page.request, email));
	await waitForHydration(page);
	if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
	const home = page.getByRole("link", { name: "TanStack Kanban", exact: true });
	await expect(home.locator('[data-slot="app-mark"]')).toBeVisible();
	// The name fits beside the mark and the collapse button, uncut.
	const name = home.getByText("TanStack Kanban", { exact: true });
	expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
		true,
	);
});

test("focus follows the switch to Check your email and back, the address kept, and the mark stays put", async ({
	page,
}) => {
	const mark = page.locator('[data-slot="app-mark"]');
	await page.goto("/sign-in");
	const markTop = (await mark.boundingBox())?.y;
	const email = newEmail("focus");

	await requestLink(page, email);
	await expect(
		page.getByRole("heading", { name: "Check your email" }),
	).toBeFocused();
	expect((await mark.boundingBox())?.y).toBe(markTop);

	await page.getByRole("button", { name: "Send another link" }).click();
	await expect(page.getByLabel("Email")).toBeFocused();
	await expect(page.getByLabel("Email")).toHaveValue(email);
});
