import { expect, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { waitForHydration } from "./helpers/hydration";

// The Theme choice in the User menu (#156), at both viewports. Each test
// signs in as its own new User in a fresh browser, so starts on System.

/** The page background, from the `--background` token in styles.css. */
const LIGHT = "oklch(1 0 0)";
const DARK = "oklch(0.145 0 0)";

const background = (page: Page) =>
	page.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** Opens the sidebar's User menu; on phones the sidebar is a sheet first. */
async function openUserMenu(page: Page) {
	await waitForHydration(page);
	const openMenu = page.getByRole("button", { name: "Open menu" });
	if (await openMenu.isVisible()) {
		await openMenu.click();
	}
	await page.getByRole("button", { name: /^User menu for / }).click();
}

async function pickTheme(page: Page, name: "System" | "Light" | "Dark") {
	await openUserMenu(page);
	await page.getByRole("menuitemradio", { name }).click();
}

test("Dark applies at once, is rendered by the server after a reload, and outlives a sign-out", async ({
	page,
}) => {
	await page.emulateMedia({ colorScheme: "light" });
	const email = await signIn(page);

	await pickTheme(page, "Dark");
	await expect.poll(() => background(page)).toBe(DARK);

	// The server's HTML already carries it: no flash of light on load.
	const html = await (await page.request.get("/")).text();
	expect(html).toContain('<html lang="en" class="dark">');

	await page.reload();
	await expect(page.locator("html")).toHaveClass("dark");
	expect(await background(page)).toBe(DARK);
	await openUserMenu(page);
	await expect(
		page.getByRole("menuitemradio", { name: "Dark" }),
	).toHaveAttribute("aria-checked", "true");

	await page.getByRole("menuitem", { name: "Sign out" }).click();
	await expect(page).toHaveURL("/sign-in");
	expect(await background(page)).toBe(DARK);

	await signIn(page, { email });
	expect(await background(page)).toBe(DARK);
});

test("System follows the OS setting, even as it changes", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "dark" });
	await signIn(page);
	expect(await background(page)).toBe(DARK);

	await page.emulateMedia({ colorScheme: "light" });
	await expect.poll(() => background(page)).toBe(LIGHT);

	// Light overrides a dark OS, and System hands back to it.
	await pickTheme(page, "Light");
	await page.emulateMedia({ colorScheme: "dark" });
	await expect.poll(() => background(page)).toBe(LIGHT);
	await pickTheme(page, "System");
	await expect.poll(() => background(page)).toBe(DARK);
});

test.describe("collapsed sidebar", () => {
	test.skip(({ isMobile }) => isMobile, "desktop layout only");

	test("the User menu still offers the Theme", async ({ page }) => {
		await page.emulateMedia({ colorScheme: "light" });
		await signIn(page);
		await page.getByRole("button", { name: "Collapse sidebar" }).click();

		await pickTheme(page, "Dark");
		await expect.poll(() => background(page)).toBe(DARK);
	});
});
