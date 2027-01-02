import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { addColumn } from "./helpers/columns";
import { waitForHydration } from "./helpers/hydration";

// The app shell's navigation, at both viewports (playwright.config.ts runs
// every spec in a desktop and a phone project). Each test signs in as its
// own new User, so the ones that create or archive a Board (#238) touch no
// one else's.

const pages = [
	{ link: "Templates", path: "/templates", heading: "Templates" },
	{ link: "Settings", path: "/settings", heading: "Settings" },
	{ link: "Boards", path: "/", heading: "Boards" },
] as const;

// Every page is behind sign-in now.
test.beforeEach(async ({ page }) => {
	await signIn(page);
});

const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });
const menuButton = (page: Page) =>
	page.getByRole("button", { name: "Open menu" });

/**
 * The vertical gaps, in CSS pixels, between each pair of neighbouring menu
 * items' highlight boxes (the links carry the hover and current highlight).
 */
async function menuItemGaps(page: Page): Promise<number[]> {
	const boxes = await nav(page)
		.getByRole("link")
		.evaluateAll((links) => links.map((l) => l.getBoundingClientRect()));
	return boxes.slice(1).map((box, i) => box.top - boxes[i].bottom);
}

/**
 * Every gap is the same and small: AppSidebar sets `gap-1` (4px), and the
 * 2-8px range lets that drift a little without letting the items touch.
 */
async function expectEvenMenuGaps(page: Page) {
	await expect(async () => {
		const gaps = await menuItemGaps(page);
		expect(gaps).toHaveLength(pages.length - 1);
		for (const gap of gaps) {
			expect(gap).toBeGreaterThanOrEqual(2);
			expect(gap).toBeLessThanOrEqual(8);
			expect(gap).toBeCloseTo(gaps[0], 1);
		}
	}).toPass({ timeout: 5_000 });
}

/**
 * `name` is the one current item in the sidebar: it alone carries
 * `aria-current` and the highlight (`data-active`), so no other item can.
 */
async function expectOnlyCurrent(page: Page, name: string) {
	const link = nav(page).getByRole("link", { name });
	await expect(link).toHaveAttribute("aria-current", "page");
	await expect(link).toHaveAttribute("data-active", "true");
	await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(1);
	await expect(nav(page).locator('[data-active="true"]')).toHaveCount(1);
}

/** Creates a Board from `/` and opens it. */
async function createAndOpenBoard(page: Page, name: string) {
	await page.goto("/");
	await waitForHydration(page);
	const dialog = page.getByRole("dialog", { name: "New board" });
	// New in the header, or New board in the empty state: never both.
	await page.getByRole("button", { name: /^New( board)?$/ }).click();
	await dialog.getByLabel("Name").fill(name);
	await dialog.getByRole("button", { name: "Create" }).click();
	await expect(dialog).toBeHidden();
	await page.getByRole("main").getByRole("link", { name }).click();
	await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
	await waitForHydration(page);
}

/** Archives the open Board, which leads back to `/`. */
async function archiveOpenBoard(page: Page) {
	await page.getByRole("button", { name: "Board actions" }).click();
	await page
		.getByRole("menuitem", { name: "Archive board", exact: true })
		.click();
	await expect(page).toHaveURL(/\/$/);
	await waitForHydration(page);
}

/**
 * On phones the sidebar is a sheet: open it, run `check`, and close it.
 * On desktop the sidebar is always there, so `check` just runs.
 */
async function inSidebar(
	page: Page,
	isMobile: boolean,
	check: () => Promise<void>,
) {
	if (!isMobile) return check();
	await menuButton(page).click();
	await expect(page.getByRole("dialog")).toBeVisible();
	await check();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toBeHidden();
}

/**
 * Presses Ctrl+B and Cmd+B. Runs `check` after each one, since two toggles
 * would cancel out, and expects the app to leave the keys to the browser.
 */
async function pressCtrlAndCmdB(page: Page, check: () => Promise<void>) {
	for (const modifier of ["Control", "Meta"] as const) {
		const pressed = await page.evaluateHandle(() => {
			const seen: { event?: KeyboardEvent } = {};
			window.addEventListener("keydown", (event) => {
				if (event.key === "b") seen.event = event;
			});
			return seen;
		});
		await page.keyboard.press(`${modifier}+b`);
		await check();
		expect(await pressed.evaluate(({ event }) => event?.defaultPrevented)).toBe(
			false,
		);
	}
}

test("Boards is the one current item on a Board, archived or not, and on both Boards tabs (#238)", async ({
	page,
	isMobile,
}) => {
	const name = "Garden";
	await createAndOpenBoard(page, name);
	await inSidebar(page, isMobile, () => expectOnlyCurrent(page, "Boards"));

	await archiveOpenBoard(page);
	await inSidebar(page, isMobile, () => expectOnlyCurrent(page, "Boards"));

	await page.getByRole("tab", { name: "Archived" }).click();
	await expect(page).toHaveURL(/\/\?tab=archived$/);
	await inSidebar(page, isMobile, () => expectOnlyCurrent(page, "Boards"));

	await page.getByRole("main").getByRole("link", { name }).click();
	await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
	await inSidebar(page, isMobile, () => expectOnlyCurrent(page, "Boards"));
});

test("Templates and Settings are each the one current item on their pages (#238)", async ({
	page,
	isMobile,
}) => {
	for (const { link, path, heading } of pages.filter(
		(p) => p.link !== "Boards",
	)) {
		await page.goto(path);
		await expect(
			page.getByRole("heading", { level: 1, name: heading }),
		).toBeVisible();
		await waitForHydration(page);
		await inSidebar(page, isMobile, () => expectOnlyCurrent(page, link));
	}
});

/** The sidebar's Workspace, above Boards and Templates. */
const currentWorkspace = (page: Page) =>
	page.locator('[data-slot="current-workspace"]');

test("the sidebar names the Workspace above the navigation, and the server renders it (#360)", async ({
	page,
	isMobile,
}) => {
	await inSidebar(page, isMobile, async () => {
		const workspace = currentWorkspace(page);
		await expect(workspace.getByText("Personal")).toBeVisible();
		await expect(workspace.getByText("P", { exact: true })).toBeVisible();
		const below = (await nav(page).boundingBox())?.y ?? 0;
		expect((await workspace.boundingBox())?.y).toBeLessThan(below);
	});
	// A phone's sheet isn't in the server's HTML.
	if (!isMobile) {
		const html = await (await page.request.get("/")).text();
		expect(html).toContain('data-slot="current-workspace"');
	}
});

test.describe("desktop", () => {
	test.skip(({ isMobile }) => isMobile, "desktop layout only");

	test("the sidebar is always visible and marks the current page", async ({
		page,
	}) => {
		await page.goto("/");
		await expect(menuButton(page)).toBeHidden();
		await expect(
			nav(page).getByRole("link", { name: "Boards" }),
		).toHaveAttribute("aria-current", "page");

		for (const { link, path, heading } of pages) {
			await nav(page).getByRole("link", { name: link }).click();

			await expect(page).toHaveURL(path);
			await expect(
				page.getByRole("heading", { level: 1, name: heading }),
			).toBeVisible();
			await expect(nav(page)).toBeVisible();
			await expect(nav(page).getByRole("link", { name: link })).toHaveAttribute(
				"aria-current",
				"page",
			);
			await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(1);
		}
	});

	test("the menu items have a small, even gap between them (#208)", async ({
		page,
	}) => {
		await page.goto("/");
		await expectEvenMenuGaps(page);
	});
});

test.describe("desktop sidebar collapse", () => {
	test.skip(({ isMobile }) => isMobile, "desktop layout only");

	const sidebar = (page: Page) => page.locator('[data-slot="sidebar"]');
	const collapseButton = (page: Page) =>
		page.getByRole("button", { name: "Collapse sidebar" });
	const expandButton = (page: Page) =>
		page.getByRole("button", { name: "Expand sidebar" });
	const frame = (page: Page) => page.locator('[data-slot="sidebar-inset"]');

	/** Collapses with the button: a click before React hydrates is lost. */
	async function collapse(page: Page) {
		await expect(async () => {
			await collapseButton(page).click();
			await expect(expandButton(page)).toBeVisible({ timeout: 1_000 });
		}).toPass();
	}

	test("the button collapses the sidebar to icons and expands it again", async ({
		page,
	}) => {
		await page.goto("/");
		await expect(sidebar(page)).toHaveAttribute("data-state", "expanded");
		const framedAt = (await frame(page).boundingBox())?.x ?? 0;

		await collapse(page);
		await expect(sidebar(page)).toHaveAttribute("data-state", "collapsed");
		await expect(collapseButton(page)).toBeHidden();
		// The framed page grows into the space the sidebar gave up.
		await expect
			.poll(async () => (await frame(page).boundingBox())?.x)
			.toBeLessThan(framedAt);
		// Nav links still work and still mark the current page.
		await nav(page).getByRole("link", { name: "Templates" }).click();
		await expect(page).toHaveURL("/templates");
		await expect(
			nav(page).getByRole("link", { name: "Templates" }),
		).toHaveAttribute("aria-current", "page");

		await expandButton(page).click();
		await expect(sidebar(page)).toHaveAttribute("data-state", "expanded");
		await expect(collapseButton(page)).toBeVisible();
	});

	test("the icon rail shows the Workspace's initial (#360)", async ({
		page,
	}) => {
		await page.goto("/");
		await collapse(page);

		const workspace = currentWorkspace(page);
		await expect(workspace.getByText("P", { exact: true })).toBeVisible();
		// The name is kept for screen readers only.
		const name = await workspace.getByText("Personal").boundingBox();
		expect(name?.width).toBeLessThanOrEqual(1);
	});

	test("in the icon rail, Boards is the one current item on a Board (#238)", async ({
		page,
	}) => {
		await createAndOpenBoard(page, "Garden");
		await collapse(page);
		await expectOnlyCurrent(page, "Boards");
	});

	test("the icon rail's menu items have a small, even gap between them (#208)", async ({
		page,
	}) => {
		await page.goto("/");
		await collapse(page);
		await expectEvenMenuGaps(page);
	});

	test("the sidebar snaps open and shut, with no slide (#186)", async ({
		page,
	}) => {
		await page.goto("/");
		const gap = page.locator('[data-slot="sidebar-gap"]');
		const container = page.locator('[data-slot="sidebar-container"]');
		/** Durations of transitions on width or position, and any running. */
		const motion = (element: Locator) =>
			element.evaluate((el) => {
				const style = getComputedStyle(el);
				const properties = style.transitionProperty.split(", ");
				const durations = style.transitionDuration.split(", ");
				const moving = properties.some(
					(property, i) =>
						["all", "width", "left", "right"].includes(property) &&
						parseFloat(durations[i % durations.length]) > 0,
				);
				return { moving, running: el.getAnimations().length };
			});
		const still = { moving: false, running: 0 };

		expect(await motion(gap)).toEqual(still);
		expect(await motion(container)).toEqual(still);
		await collapse(page);
		expect(await motion(gap)).toEqual(still);
		expect(await motion(container)).toEqual(still);
	});

	test("the collapse and expand buttons work with the keyboard", async ({
		page,
	}) => {
		await page.goto("/");
		await waitForHydration(page);

		await collapseButton(page).press("Enter");
		await expect(sidebar(page)).toHaveAttribute("data-state", "collapsed");
		await expandButton(page).press("Enter");
		await expect(sidebar(page)).toHaveAttribute("data-state", "expanded");
	});

	test("Ctrl+B and Cmd+B leave the sidebar as it is, expanded or collapsed (#330)", async ({
		page,
	}) => {
		await page.goto("/");
		await waitForHydration(page);
		await pressCtrlAndCmdB(page, () =>
			expect(sidebar(page)).toHaveAttribute("data-state", "expanded"),
		);

		await collapse(page);
		await pressCtrlAndCmdB(page, () =>
			expect(sidebar(page)).toHaveAttribute("data-state", "collapsed"),
		);
	});

	test("the collapsed state survives a reload and a new tab, and the server renders it", async ({
		page,
		context,
	}) => {
		await page.goto("/");
		await collapse(page);

		await page.reload();
		await expect(sidebar(page)).toHaveAttribute("data-state", "collapsed");
		await expect(expandButton(page)).toBeVisible();

		const tab = await context.newPage();
		await tab.goto("/settings");
		await expect(sidebar(tab)).toHaveAttribute("data-state", "collapsed");

		// No flash: the HTML the server sends is already collapsed.
		const html = await (await page.request.get("/")).text();
		expect(html).toMatch(
			/<div[^>]*data-state="collapsed"[^>]*data-slot="sidebar"/,
		);
		expect(html).toContain('aria-label="Expand sidebar"');
		expect(html).not.toContain('aria-label="Collapse sidebar"');
	});

	test("a wide Board scrolls its Columns, not the page, expanded and collapsed", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1024, height: 720 });
		const name = "Garden";
		const newBoard = page.getByRole("dialog", { name: "New board" });
		await expect(async () => {
			await page.getByRole("button", { name: "New" }).click();
			await expect(newBoard).toBeVisible({ timeout: 1_000 });
		}).toPass();
		await newBoard.getByLabel("Name").fill(name);
		await newBoard.getByRole("button", { name: "Create" }).click();
		await page.getByRole("main").getByRole("link", { name }).click();
		await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

		const columns = page.getByRole("list", { name: "Columns" });
		for (const column of ["To do", "Doing", "Review", "Done", "Shipped"]) {
			await addColumn(page, column);
		}

		const columnsScroll = () =>
			columns.evaluate((el) => el.scrollWidth > el.clientWidth);
		const pageScrolls = () =>
			page.evaluate(
				() => document.documentElement.scrollWidth > window.innerWidth,
			);

		expect(await columnsScroll()).toBe(true);
		expect(await pageScrolls()).toBe(false);

		await collapse(page);
		await expect(sidebar(page)).toHaveAttribute("data-state", "collapsed");
		expect(await columnsScroll()).toBe(true);
		expect(await pageScrolls()).toBe(false);
	});
});

test.describe("phone", () => {
	test.skip(({ isMobile }) => !isMobile, "phone layout only");

	test("the sheet still slides in (#186)", async ({ page }) => {
		await page.goto("/");
		await menuButton(page).click();
		const sheet = page.getByRole("dialog");
		await expect(sheet).toBeVisible();
		const animation = await sheet.evaluate((el) => {
			const style = getComputedStyle(el);
			return {
				name: style.animationName,
				duration: parseFloat(style.animationDuration),
			};
		});
		expect(animation.name).not.toBe("none");
		expect(animation.duration).toBeGreaterThan(0);
	});

	test("Ctrl+B and Cmd+B don't open the menu (#330)", async ({ page }) => {
		await page.goto("/");
		await waitForHydration(page);
		await pressCtrlAndCmdB(page, () =>
			expect(page.getByRole("dialog")).toHaveCount(0),
		);
	});

	test("the sheet's menu items have a small, even gap between them (#208)", async ({
		page,
	}) => {
		await page.goto("/");
		await menuButton(page).click();
		await expect(page.getByRole("dialog")).toBeVisible();
		await expectEvenMenuGaps(page);
	});

	test("the menu bar names the app beside a thumb-sized menu button", async ({
		page,
	}) => {
		await page.goto("/");
		const bar = page.locator("header").filter({ has: menuButton(page) });
		await expect(
			bar.getByText("TanStack Kanban", { exact: true }),
		).toBeVisible();
		await expect(bar.locator('[data-slot="app-mark"]')).toBeVisible();
		const box = await menuButton(page).boundingBox();
		expect(box?.width).toBeGreaterThanOrEqual(44);
		expect(box?.height).toBeGreaterThanOrEqual(44);
	});

	test("a list page's controls are thumb-sized and its title sits at the same height with or without an action", async ({
		page,
	}) => {
		const titleTop = async (heading: string) =>
			(
				await page
					.getByRole("heading", { level: 1, name: heading })
					.boundingBox()
			)?.y;
		const expectThumbSized = async (control: Locator) => {
			expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
		};

		// A new User has no Boards, so Boards' header has no New.
		await page.goto("/");
		// The tabs fill their 44px row but for its 3px inset, as a segmented
		// control does, so the row is what is thumb-sized.
		await expectThumbSized(
			page.getByRole("tablist", { name: "Boards to show" }),
		);
		await expectThumbSized(page.getByRole("button", { name: "New board" }));
		const boardsTop = await titleTop("Boards");

		await page.goto("/templates");
		await expectThumbSized(
			page.getByRole("button", { name: "New", exact: true }),
		);
		expect(await titleTop("Templates")).toBeCloseTo(boardsTop ?? -1, 0);
	});

	test("the sidebar opens as a sheet from the menu button and closes on navigation", async ({
		page,
	}) => {
		await page.goto("/");
		await expect(nav(page)).toBeHidden();

		// Opened on the first page, the sheet marks Boards.
		await menuButton(page).click();
		await expect(
			nav(page).getByRole("link", { name: "Boards" }),
		).toHaveAttribute("aria-current", "page");
		// Phones have no collapse button, in the sheet or out of it.
		await expect(
			page.getByRole("button", { name: /(Collapse|Expand) sidebar/ }),
		).toHaveCount(0);
		await page.keyboard.press("Escape");
		await expect(page.getByRole("dialog")).toBeHidden();

		for (const { link, path, heading } of pages) {
			await menuButton(page).click();
			const sheet = page.getByRole("dialog");
			await expect(sheet).toBeVisible();
			await sheet.getByRole("link", { name: link }).click();

			await expect(page).toHaveURL(path);
			await expect(
				page.getByRole("heading", { level: 1, name: heading }),
			).toBeVisible();
			await expect(sheet).toBeHidden();

			// Reopened, the sheet marks the page we are on.
			await menuButton(page).click();
			await expect(nav(page).getByRole("link", { name: link })).toHaveAttribute(
				"aria-current",
				"page",
			);
			await page.keyboard.press("Escape");
			await expect(sheet).toBeHidden();
		}
	});
});
