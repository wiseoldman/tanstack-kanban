import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { addColumn } from "./helpers/columns";
import { waitForHydration } from "./helpers/hydration";

// The Theme choice in the User menu (#156), the theme's grey borders and
// round avatar (#159), the Modern Minimal palette (#166) and its blue-tinted
// dark background (#169), the darker dark sidebar and readable destructive
// Buttons (#186), readable primary Buttons and a quiet dark sidebar
// highlight (#196), and code that stands out from the Card dialogs (#315), at
// both viewports. Each test signs in as its own new User in a fresh browser,
// so starts on System.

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
/**
 * `--primary` and `--ring` in both schemes, as Chromium rounds it: a darker
 * blue than Modern Minimal's #3b82f6, so white text on it meets WCAG AA (#196).
 */
const BLUE = "oklch(0.5461 0.2152 262.881)";

const borderTop = (element: Locator) =>
	element.evaluate((el) => getComputedStyle(el).borderTopColor);

for (const scheme of ["light", "dark"] as const) {
	test(`bare borders are the theme's grey in ${scheme}`, {
		tag: "@desktop-only",
	}, async ({ page }) => {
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

test("an explicitly coloured border keeps its colour", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await page.emulateMedia({ colorScheme: "dark" });
	await page.goto("/sign-in");
	// The focused Email field sets `focus-visible:border-ring`, the blue ring
	// colour, which must win over the base layer's grey.
	const email = page.getByLabel("Email");
	await email.focus();
	await expect.poll(() => borderTop(email)).toBe(BLUE);
});

for (const scheme of ["light", "dark"] as const) {
	test(`primary buttons are the theme's blue in ${scheme}`, {
		tag: "@desktop-only",
	}, async ({ page }) => {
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

/** `--sidebar` in each scheme, as Chromium computes it. */
const SIDEBAR = {
	light: "oklch(0.9846 0.0017 247.839)",
	dark: "oklch(0.17 0.008 265)",
} as const;

/** The sidebar's own surface: the inner panel on desktop, the sheet on phones. */
const sidebarSurface = (page: Page) =>
	page.locator('[data-slot="sidebar-inner"], [data-mobile="true"]').first();

for (const scheme of ["light", "dark"] as const) {
	test(`the sidebar is its own colour in ${scheme}, the page unchanged`, async ({
		page,
	}) => {
		await page.emulateMedia({ colorScheme: scheme });
		await signIn(page);
		await showSidebar(page);
		await expect
			.poll(() =>
				sidebarSurface(page).evaluate(
					(el) => getComputedStyle(el).backgroundColor,
				),
			)
			.toBe(SIDEBAR[scheme]);
		expect(await background(page)).toBe(scheme === "dark" ? DARK : LIGHT);
	});
}

/** `--destructive`, the red, in both schemes. */
const RED = "oklch(0.6368 0.2078 25.3313)";
/**
 * A destructive Button's text in dark: white at 70%, as the red on its red
 * background fails WCAG AA. Other destructive text stays red. `text-white/70`
 * mixes in oklab, so Chromium reports white in oklab, rounding and all.
 */
const DARK_DESTRUCTIVE_TEXT = "oklab(0.999994 0.0000455677 0.0000200868 / 0.7)";

/**
 * The WCAG contrast ratio of an element's text against what is behind it:
 * its own background, composited over its ancestors' down to the first
 * opaque one. Colours go through a canvas to come out as sRGB.
 */
const textContrast = (element: Locator) =>
	element.evaluate((el) => {
		const context = document
			.createElement("canvas")
			.getContext("2d", { willReadFrequently: true });
		if (!context) throw new Error("no canvas");
		const rgba = (color: string) => {
			context.clearRect(0, 0, 1, 1);
			context.fillStyle = color;
			context.fillRect(0, 0, 1, 1);
			const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
			return [r, g, b, a / 255];
		};
		const over = (top: number[], bottom: number[]) =>
			[0, 1, 2].map((i) => top[i] * top[3] + bottom[i] * (1 - top[3]));

		const layers: number[][] = [];
		for (let node: Element | null = el; node; node = node.parentElement) {
			const layer = rgba(getComputedStyle(node).backgroundColor);
			if (layer[3] > 0) layers.push(layer);
			if (layer[3] === 1) break;
		}
		let behind = [255, 255, 255];
		for (const layer of layers.reverse()) behind = over(layer, behind);
		const text = over(rgba(getComputedStyle(el).color), behind);

		const luminance = (rgb: number[]) => {
			const [r, g, b] = rgb.map((v) => {
				const c = v / 255;
				return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
			});
			return 0.2126 * r + 0.7152 * g + 0.0722 * b;
		};
		const [light, dark] = [luminance(text), luminance(behind)].sort(
			(a, b) => b - a,
		);
		return (light + 0.05) / (dark + 0.05);
	});

const color = (element: Locator) =>
	element.evaluate((el) => getComputedStyle(el).color);

/** Creates a Board called Garden and opens it. */
async function openNewBoard(page: Page) {
	const newBoard = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), newBoard);
	await newBoard.getByLabel("Name").fill("Garden");
	await newBoard.getByRole("button", { name: "Create" }).click();
	await page
		.getByRole("main")
		.getByRole("link", { name: /^Garden/ })
		.click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Garden");
}

/** Opens the Board's Delete confirmation, whose Delete is a destructive Button. */
async function openDeleteConfirm(page: Page) {
	await clickUntil(
		page.getByRole("button", { name: "Board actions" }),
		page.getByRole("menu"),
	);
	await page.getByRole("menuitem", { name: "Delete board" }).click();
	return page
		.getByRole("alertdialog")
		.getByRole("button", { name: "Delete", exact: true });
}

test("a destructive Button's text is white at 70% in dark, and readable", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await page.emulateMedia({ colorScheme: "dark" });
	await signIn(page);
	await openNewBoard(page);

	const deleteButton = await openDeleteConfirm(page);
	await expect.poll(() => color(deleteButton)).toBe(DARK_DESTRUCTIVE_TEXT);
	expect(await textContrast(deleteButton)).toBeGreaterThanOrEqual(4.5);
	await deleteButton.hover();
	await expect.poll(() => color(deleteButton)).toBe(DARK_DESTRUCTIVE_TEXT);
	expect(await textContrast(deleteButton)).toBeGreaterThanOrEqual(4.5);
});

test("other destructive text keeps its red in dark", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await page.emulateMedia({ colorScheme: "dark" });
	await signIn(page);
	await openNewBoard(page);

	// An error under a form: the Labels dialog refuses a name it already has.
	const actions = page.getByRole("button", { name: "Board actions" });
	await clickUntil(actions, page.getByRole("menu"));
	await page.getByRole("menuitem", { name: "Labels" }).click();
	const labels = page.getByRole("dialog", { name: "Labels" });
	const newLabel = labels.getByRole("textbox", { name: "New label" });
	const add = labels.getByRole("button", { name: "Add", exact: true });
	await newLabel.fill("Weeds");
	await add.click();
	await expect(labels.getByText("Weeds", { exact: true })).toBeVisible();
	await newLabel.fill("Weeds");
	await add.click();
	await expect.poll(() => color(labels.getByRole("alert"))).toBe(RED);
	await page.keyboard.press("Escape");
	await expect(labels).toBeHidden();

	// The Delete menu item has no red background, so stays red.
	await clickUntil(actions, page.getByRole("menu"));
	await expect
		.poll(() => color(page.getByRole("menuitem", { name: "Delete board" })))
		.toBe(RED);
});

test("a destructive Button keeps its red text in light", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light" });
	await signIn(page);
	await openNewBoard(page);
	await expect.poll(async () => color(await openDeleteConfirm(page))).toBe(RED);
});

for (const scheme of ["light", "dark"] as const) {
	test(`a primary Button's white text is readable in ${scheme}`, {
		tag: "@desktop-only",
	}, async ({ page }) => {
		await page.emulateMedia({ colorScheme: scheme });
		await signIn(page);
		const button = page.getByRole("button", { name: "New" });
		await expect.poll(() => textContrast(button)).toBeGreaterThanOrEqual(4.5);
	});
}

/**
 * `--sidebar-accent`, the current page's highlight in the sidebar: a pale
 * blue in light, a quiet blue-grey tint of the dark surfaces in dark (#196).
 */
const SIDEBAR_ACCENT = {
	light: "oklch(0.9514 0.025 236.824)",
	dark: "oklch(0.27 0.035 265)",
} as const;

for (const scheme of ["light", "dark"] as const) {
	test(`the sidebar's current page is a readable tint in ${scheme}`, async ({
		page,
	}) => {
		await page.emulateMedia({ colorScheme: scheme });
		await signIn(page);
		await showSidebar(page);
		const current = page
			.getByRole("navigation", { name: "Main" })
			.getByRole("link", { name: "Boards" });
		await expect(current).toHaveAttribute("aria-current", "page");
		await expect
			.poll(() =>
				current.evaluate((el) => getComputedStyle(el).backgroundColor),
			)
			.toBe(SIDEBAR_ACCENT[scheme]);
		expect(await textContrast(current)).toBeGreaterThanOrEqual(4.5);
	});
}

/**
 * The background of code in a Card's description: in dark, `--card-hover`, as
 * `--secondary` is the dialogs' own colour there (#315). It is also lighter
 * than dark's `--background` (0.18) and `--muted` (0.22).
 */
const CODE = {
	light: "oklch(0.967 0.0029 264.542)",
	dark: "oklch(0.3 0.015 265)",
} as const;

const surface = (element: Locator) =>
	element.evaluate((el) => getComputedStyle(el).backgroundColor);

/** Checks the code typed below, in the description of an open dialog. */
async function expectCodeStandsOut(dialog: Locator, scheme: "light" | "dark") {
	const box = dialog.getByRole("textbox", { name: "Description" });
	const block = box.locator("pre");
	const inline = box.locator("p code").filter({ hasText: "now" });
	const quoted = box.locator("blockquote code");
	for (const element of [block, inline, quoted]) {
		await expect.poll(() => surface(element)).toBe(CODE[scheme]);
	}
	expect(await surface(dialog)).not.toBe(CODE[scheme]);
	// Light's muted text in a quote is 4.4:1 on its code background, so only
	// dark checks that one.
	const readable = [block.locator("code"), inline];
	if (scheme === "dark") readable.push(quoted);
	for (const text of readable) {
		expect(await textContrast(text)).toBeGreaterThanOrEqual(4.5);
	}
}

for (const scheme of ["light", "dark"] as const) {
	test(`code in a description stands out from the Card dialogs in ${scheme}`, {
		tag: "@desktop-only",
	}, async ({ page }) => {
		await page.emulateMedia({ colorScheme: scheme });
		await signIn(page);
		await openNewBoard(page);
		await addColumn(page, "To do");

		const newCard = page.getByRole("dialog", { name: "New card" });
		await clickUntil(page.getByRole("button", { name: "Add card" }), newCard);
		await newCard.getByRole("textbox", { name: "Title" }).fill("Dig beds");
		await newCard.getByRole("textbox", { name: "Description" }).click();
		await page.keyboard.type("Dig `now` please");
		await page.keyboard.press("Enter");
		await page.keyboard.type("> Mind the `roots` below");
		// Twice to end the quote, whose empty line Enter leaves.
		await page.keyboard.press("Enter");
		await page.keyboard.press("Enter");
		await page.keyboard.type("```");
		await page.keyboard.press("Enter");
		await page.keyboard.type("dig()");
		await expectCodeStandsOut(newCard, scheme);
		await newCard.getByRole("button", { name: "Create card" }).click();
		await expect(newCard).toBeHidden();

		const card = page.getByRole("dialog", { name: "Dig beds" });
		await clickUntil(page.getByRole("button", { name: "Dig beds" }), card);
		await expectCodeStandsOut(card, scheme);
	});
}
