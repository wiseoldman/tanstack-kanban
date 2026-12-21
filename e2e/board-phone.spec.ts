import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";

// The board view on a phone (#114): each Column takes most of the screen and
// snaps into place, with the next one peeking in; Column tabs jump to a
// Column and show which is in view; press and hold drags a Card within its
// Column. The tab row scrolls sideways only (#170). Tablets and desktops
// keep their layout. Below tablet width the header puts the Board's or
// Template's name on its own row, above its buttons (#195). Each test signs
// in as its own new User.

/** Clicks `button` until `opened` shows: a click before hydration is lost. */
async function clickUntil(button: Locator, opened: Locator) {
	await expect(async () => {
		await button.click();
		await expect(opened).toBeVisible({ timeout: 1_000 });
	}).toPass();
}

/**
 * Signs in as a new User, creates a Board (or, with `template`, a Template)
 * with these Columns and opens it.
 */
async function openNewBoard(
	page: Page,
	columns: string[],
	{ name = "Garden", template = false } = {},
) {
	await signIn(page, { path: template ? "/templates" : "/" });
	const dialog = page.getByRole("dialog", {
		name: template ? "New template" : "New board",
	});
	await clickUntil(page.getByRole("button", { name: "New" }), dialog);
	await dialog.getByLabel("Name").fill(name);
	await dialog.getByRole("button", { name: "Create" }).click();
	// A new Template opens; a new Board shows in the list.
	if (!template) {
		await page.getByRole("main").getByRole("link", { name }).click();
	}
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);

	const addColumn = page.getByRole("dialog", { name: "Add column" });
	for (const name of columns) {
		await clickUntil(
			page.getByRole("button", { name: "Add column" }),
			addColumn,
		);
		await addColumn.getByLabel("Name").fill(name);
		await addColumn.getByRole("button", { name: "Add", exact: true }).click();
		await expect(addColumn).toBeHidden();
		await expect(column(page, name)).toBeAttached();
	}
}

/** The board view's header, with the name and its buttons. */
const header = (page: Page) => page.getByRole("main").locator("header");

const columnList = (page: Page) => page.getByRole("list", { name: "Columns" });

const column = (page: Page, name: string) =>
	page.getByRole("listitem", { name, exact: true });

const tabList = (page: Page) =>
	page.getByRole("tablist", { name: "Jump to column" });

const tab = (page: Page, name: string) =>
	tabList(page).getByRole("tab", { name, exact: true });

/** Whether the tab shows from edge to edge in the tab row. */
async function wholeInTabs(page: Page, name: string) {
	const { x, width } = await box(tab(page, name));
	const row = await box(tabList(page));
	// Half a pixel of rounding either way.
	return x >= row.x - 0.5 && x + width <= row.x + row.width + 0.5;
}

/** The Card buttons in a Column, top to bottom. */
const cards = (page: Page, columnName: string) =>
	page
		.getByRole("list", { name: `Cards in ${columnName}`, exact: true })
		.getByRole("button");

/** Their titles, without the Card identifier under each (#224). */
const cardTitles = (page: Page, columnName: string) =>
	cards(page, columnName).locator('[data-slot="card-title"]');

/** Adds each Card from the Column's Add card, through the New card dialog. */
async function addCards(page: Page, columnName: string, titles: string[]) {
	const dialog = page.getByRole("dialog", { name: "New card" });
	for (const title of titles) {
		await clickUntil(
			column(page, columnName).getByRole("button", { name: "Add card" }),
			dialog,
		);
		const titleBox = dialog.getByRole("textbox", { name: "Title" });
		await titleBox.fill(title);
		await titleBox.press("Enter");
		await expect(dialog).toBeHidden();
		await expect(cardTitles(page, columnName).last()).toHaveText(title);
	}
}

async function box(locator: Locator) {
	const found = await locator.boundingBox();
	if (!found) throw new Error("not laid out");
	return found;
}

/** Where the Column's left edge is, from the Columns list's left edge. */
async function leftInList(page: Page, name: string) {
	return (await box(column(page, name))).x - (await box(columnList(page))).x;
}

/** Whether the Column shows from edge to edge in the window. */
async function wholeOnScreen(page: Page, name: string) {
	const width = page.viewportSize()?.width ?? 0;
	const { x, width: columnWidth } = await box(column(page, name));
	return x >= 0 && x + columnWidth <= width;
}

test.describe("on a phone", () => {
	test.skip(({ isMobile }) => !isMobile, "phone layout");

	test("a Column takes most of the screen, the next one peeks in, and a swipe snaps to it", async ({
		page,
	}) => {
		await openNewBoard(page, ["To do", "Doing", "Done"]);
		const width = page.viewportSize()?.width ?? 0;

		const first = await box(column(page, "To do"));
		expect(first.x).toBeGreaterThanOrEqual(0);
		expect(first.width).toBeGreaterThan(width * 0.7);
		expect(first.x + first.width).toBeLessThan(width);
		// The next Column starts on-screen and runs off it.
		const next = await box(column(page, "Doing"));
		expect(next.x).toBeLessThan(width - 16);
		expect(next.x + next.width).toBeGreaterThan(width);

		// Let go a third of the way to the next Column: it snaps into place,
		// left where the first one was.
		const firstLeft = await leftInList(page, "To do");
		await columnList(page).evaluate((list) =>
			list.scrollBy({ left: list.clientWidth / 3 }),
		);
		await expect
			.poll(() => leftInList(page, "Doing"))
			.toBeCloseTo(firstLeft, 0);
		await expect(tab(page, "Doing")).toHaveAttribute("aria-selected", "true");
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBeLessThanOrEqual(width);
	});

	test("Column tabs jump to a Column and show which one is in view", async ({
		page,
	}) => {
		await openNewBoard(page, ["To do", "Doing", "Done"]);
		await expect(tab(page, "To do")).toHaveAttribute("aria-selected", "true");
		const firstLeft = await leftInList(page, "To do");
		expect(await wholeOnScreen(page, "Done")).toBe(false);

		// Note every tab selected on the way, however briefly.
		await page.evaluate(() => {
			const selected: string[] = [];
			const record = () => {
				// The tab's text ends in its Card count, so name the Column the
				// tab points to.
				const panel = document
					.querySelector('[role="tab"][aria-selected="true"]')
					?.getAttribute("aria-controls");
				const name = panel
					? document.getElementById(panel)?.getAttribute("aria-label")
					: undefined;
				if (name && selected.at(-1) !== name) selected.push(name);
			};
			record();
			new MutationObserver(record).observe(
				document.querySelector('[role="tablist"]') as Node,
				{ subtree: true, attributes: true },
			);
			(window as unknown as { selected: string[] }).selected = selected;
		});
		await tab(page, "Done").tap();
		await expect.poll(() => wholeOnScreen(page, "Done")).toBe(true);
		await expect(tab(page, "Done")).toHaveAttribute("aria-selected", "true");
		// The jump passes Doing without selecting it.
		expect(
			await page.evaluate(
				() => (window as unknown as { selected: string[] }).selected,
			),
		).toEqual(["To do", "Done"]);

		await tab(page, "Doing").tap();
		await expect
			.poll(() => leftInList(page, "Doing"))
			.toBeCloseTo(firstLeft, 0);
		await expect(tab(page, "Doing")).toHaveAttribute("aria-selected", "true");

		// Swiping back moves the selected tab with it.
		await columnList(page).evaluate((list) => list.scrollTo({ left: 0 }));
		await expect(tab(page, "To do")).toHaveAttribute("aria-selected", "true");
	});

	test("the Column tabs scroll sideways only, without clipping a tab", async ({
		page,
	}) => {
		await openNewBoard(page, [
			"To do",
			"Waiting on other people",
			"Doing right now",
			"Ready for review",
			"Done",
		]);
		const tabs = tabList(page);
		const scroll = () =>
			tabs.evaluate((list) => ({
				scrollHeight: list.scrollHeight,
				clientHeight: list.clientHeight,
				scrollWidth: list.scrollWidth,
				clientWidth: list.clientWidth,
				scrollTop: list.scrollTop,
			}));
		// Enough tabs to scroll sideways, and nothing to scroll vertically.
		const sizes = await scroll();
		expect(sizes.scrollWidth).toBeGreaterThan(sizes.clientWidth);
		expect(sizes.scrollHeight).toBeLessThanOrEqual(sizes.clientHeight);

		// Every tab sits inside the row top to bottom, with room around it
		// for the 3px focus ring (focus-visible:ring-[3px] in tabs.tsx).
		const ring = 3;
		const row = await box(tabs);
		for (const name of ["To do", "Done"]) {
			const { y, height } = await box(tab(page, name));
			expect(y - ring).toBeGreaterThanOrEqual(row.y);
			expect(y + height + ring).toBeLessThanOrEqual(row.y + row.height);
		}

		// Selecting the last Column without touching its tab (by swiping the
		// Columns to the end) scrolls its tab into view, sideways only.
		expect(await wholeInTabs(page, "Done")).toBe(false);
		await columnList(page).evaluate((list) =>
			list.scrollTo({ left: list.scrollWidth }),
		);
		await expect(tab(page, "Done")).toHaveAttribute("aria-selected", "true");
		await expect.poll(() => wholeInTabs(page, "Done")).toBe(true);
		expect((await scroll()).scrollTop).toBe(0);
	});

	for (const kind of ["Board", "Template"] as const) {
		test(`a ${kind}'s name gets its own row, whole, with the buttons below it, and still renames`, async ({
			page,
		}) => {
			// Pixel 7 is 412px wide; 390px is a common smaller phone.
			await page.setViewportSize({ width: 390, height: 800 });
			const name = "Mobile app launch checklist";
			await openNewBoard(page, ["To do"], {
				name,
				template: kind === "Template",
			});
			const width = page.viewportSize()?.width ?? 0;

			// The whole name shows: it wraps instead of ending in "…".
			const nameButton = header(page).getByRole("button", { name });
			const clipped = await nameButton.evaluate(
				(button) => button.scrollWidth > button.clientWidth,
			);
			expect(clipped).toBe(false);
			const nameBox = await box(nameButton);
			expect(nameBox.x + nameBox.width).toBeLessThanOrEqual(width);

			// Every button sits below the name, on one row, inside the screen.
			const buttons = [
				...(kind === "Board" ? ["Filter by label"] : []),
				"Add column",
				`${kind} actions`,
			];
			const tops = new Set<number>();
			for (const button of buttons) {
				const {
					x,
					y,
					width: w,
				} = await box(
					header(page).getByRole("button", { name: button, exact: true }),
				);
				expect(y).toBeGreaterThanOrEqual(nameBox.y + nameBox.height);
				expect(x + w).toBeLessThanOrEqual(width);
				tops.add(Math.round(y));
			}
			expect(tops.size).toBe(1);
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth),
			).toBeLessThanOrEqual(width);

			// Clicking the name still renames it.
			await nameButton.click();
			const nameBoxInput = header(page).getByRole("textbox", {
				name: `${kind} name`,
			});
			await nameBoxInput.fill("Launch");
			await nameBoxInput.press("Enter");
			await expect(page.getByRole("heading", { level: 1 })).toHaveText(
				"Launch",
			);
		});
	}

	test("press and hold drags a Card within its Column, and the order stays after a reload", async ({
		page,
	}) => {
		await openNewBoard(page, ["To do", "Done"]);
		await addCards(page, "To do", ["A", "B", "C"]);

		const moved = saved(page);
		await pressHoldAndDrag(
			page,
			cards(page, "To do").filter({ hasText: /^C/ }),
			cards(page, "To do").filter({ hasText: /^A/ }),
		);
		await expect(cardTitles(page, "To do")).toHaveText(["C", "A", "B"]);
		await moved;

		await page.reload();
		await expect(cardTitles(page, "To do")).toHaveText(["C", "A", "B"]);
	});
});

test.describe("on a desktop", () => {
	test.skip(({ isMobile }) => isMobile, "desktop layout");

	for (const width of [1280, 800]) {
		test(`at ${width}px wide, the header is one row: the name, then its buttons beside it`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: 720 });
			const name = "Mobile app launch checklist";
			await openNewBoard(page, [], { name });

			const nameBox = await box(header(page).getByRole("button", { name }));
			const middle = nameBox.y + nameBox.height / 2;
			for (const button of ["Filter by label", "Add column", "Board actions"]) {
				const { x, y, height } = await box(
					header(page).getByRole("button", { name: button, exact: true }),
				);
				expect(x).toBeGreaterThan(nameBox.x + nameBox.width);
				expect(y).toBeLessThan(middle);
				expect(y + height).toBeGreaterThan(middle);
			}

			// A rename still works by clicking the name.
			await header(page).getByRole("button", { name }).click();
			const input = header(page).getByRole("textbox", { name: "Board name" });
			await input.fill("Launch");
			await input.press("Enter");
			await expect(page.getByRole("heading", { level: 1 })).toHaveText(
				"Launch",
			);
		});
	}

	for (const width of [1280, 800]) {
		test(`at ${width}px wide, the Columns keep their size and don't snap, and there are no tabs`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: 720 });
			await openNewBoard(page, ["To do", "Doing", "Done"]);

			for (const name of ["To do", "Doing", "Done"]) {
				expect((await box(column(page, name))).width).toBe(288);
			}
			const gap =
				(await box(column(page, "Doing"))).x -
				(await box(column(page, "To do"))).x -
				288;
			expect(gap).toBe(16);
			expect(
				await columnList(page).evaluate(
					(list) => getComputedStyle(list).scrollSnapType,
				),
			).toBe("none");
			await expect(
				page.getByRole("tablist", { name: "Jump to column" }),
			).toBeHidden();
		});
	}
});

/**
 * Presses on `from` with a finger, holds it there past the board's
 * press-and-hold delay, then slides it to just above `to`'s middle and lets
 * go. Playwright can only tap, so this sends the touches through Chrome's
 * DevTools protocol, as a phone's touchscreen would.
 */
async function pressHoldAndDrag(page: Page, from: Locator, to: Locator) {
	const start = await box(from);
	const end = await box(to);
	const x = start.x + start.width / 2;
	const fromY = start.y + start.height / 2;
	const toY = end.y + end.height / 4;
	const cdp = await page.context().newCDPSession(page);
	const touch = (type: "touchStart" | "touchMove" | "touchEnd", y: number) =>
		cdp.send("Input.dispatchTouchEvent", {
			type,
			touchPoints: type === "touchEnd" ? [] : [{ x, y }],
		});
	await touch("touchStart", fromY);
	await page.waitForTimeout(500);
	const steps = 15;
	for (let step = 1; step <= steps; step++) {
		await touch("touchMove", fromY + ((toY - fromY) * step) / steps);
		await page.waitForTimeout(16);
	}
	await page.waitForTimeout(100);
	await touch("touchEnd", toY);
	await cdp.detach();
}

/**
 * Resolves when the next save answers: an optimistic move shows before its
 * save is done, so leaving the page at once could cut it off.
 */
function saved(page: Page) {
	return page.waitForResponse(
		(response) =>
			response.url().includes("/_serverFn/") &&
			response.request().method() === "POST",
	);
}
