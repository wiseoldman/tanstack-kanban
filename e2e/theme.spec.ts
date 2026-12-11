import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { waitForHydration } from "./helpers/hydration";

// The Theme choice in the User menu (#156), the theme's grey borders and
// round avatar (#159), the Modern Minimal palette (#166) and its blue-tinted
// dark background (#169), at both viewports. Each test signs in as its own
// new User in a fresh browser, so starts on System.

/** The page background, from the `--background` token in styles.css. */
const LIGHT = "oklch(1 0 0)";
const DARK = "oklch(0.18 0.012 265)";

const background = (page: Page) =>
	page.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** Shows the sidebar: on phones it is a sheet, opened from the header. */
async function showSidebar(page: Page) {
	await waitForHydration(page);
	const openMenu = page.getByRole("button", { name: "Open menu" });
	if (await openMenu.isVisible()) {
		await openMenu.click();
	}
}

/** Opens the sidebar's User menu. */
async function openUserMenu(page: Page) {
	await showSidebar(page);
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

// Grey borders (#159): a bare `border` or `divide-y` draws in the theme's
// `--border` token, not in the text colour (black in Light, white in Dark).
// Values are the tokens in styles.css, as Chromium computes them.
const BORDER = {
	light: "oklch(0.9276 0.0058 264.531)",
	dark: "oklch(0.36 0.015 265)",
} as const;
/** `--primary` and `--ring`: Modern Minimal's blue in both schemes, as Chromium rounds it. */
const BLUE = "oklch(0.6231 0.188 259.815)";

const borderTop = (element: Locator) =>
	element.evaluate((el) => getComputedStyle(el).borderTopColor);

for (const scheme of ["light", "dark"] as const) {
	test(`bare borders are the theme's grey in ${scheme}`, async ({ page }) => {
		await page.emulateMedia({ colorScheme: scheme });
		await signIn(page, { path: "/settings" });

		// The Settings list: `border` on the list, `divide-y` between its rows.
		const list = page.getByRole("list", { name: "Linked sign-ins" });
		await expect.poll(() => borderTop(list)).toBe(BORDER[scheme]);
		expect(await borderTop(list.getByRole("listitem").nth(1))).toBe(
			BORDER[scheme],
		);
	});
}

test("an explicitly coloured border keeps its colour", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "dark" });
	await page.goto("/sign-in");
	// The focused Email field sets `focus-visible:border-ring`, the blue ring
	// colour, which must win over the base layer's grey.
	const email = page.getByLabel("Email");
	await email.focus();
	await expect.poll(() => borderTop(email)).toBe(BLUE);
});

for (const scheme of ["light", "dark"] as const) {
	test(`primary buttons are the theme's blue in ${scheme}`, async ({
		page,
	}) => {
		await page.emulateMedia({ colorScheme: scheme });
		await signIn(page);
		// The Board list's New button is the default (primary) Button.
		const button = page.getByRole("button", { name: "New" });
		await expect
			.poll(() => button.evaluate((el) => getComputedStyle(el).backgroundColor))
			.toBe(BLUE);
	});
}

/**
 * Whether the User menu avatar, its initials and its outline ring are all
 * circles: each one's border radius is at least half its size.
 */
const avatarIsRound = (page: Page) =>
	page
		.getByRole("button", { name: /^User menu for / })
		.locator('[data-slot="avatar"]')
		.evaluate((avatar) => {
			const fallback = avatar.querySelector('[data-slot="avatar-fallback"]');
			if (!fallback) return false;
			const round = (el: Element, pseudo?: string) => {
				const style = getComputedStyle(el, pseudo);
				const half =
					Math.min(parseFloat(style.width), parseFloat(style.height)) / 2;
				return parseFloat(style.borderTopLeftRadius) >= half;
			};
			return round(avatar) && round(fallback) && round(avatar, "::after");
		});

test("the User menu avatar is round", async ({ page }) => {
	await signIn(page);
	await showSidebar(page);
	expect(await avatarIsRound(page)).toBe(true);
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

	test("the User menu avatar is still round", async ({ page }) => {
		await signIn(page);
		await waitForHydration(page);
		await page.getByRole("button", { name: "Collapse sidebar" }).click();
		expect(await avatarIsRound(page)).toBe(true);
	});
});
