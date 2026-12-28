import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { addColumn, openAddColumn } from "./helpers/columns";
import { arrow, pickUpWithKeyboard } from "./helpers/drag";

// The board view (#112): rename and delete the Board, and add, rename,
// delete and reorder its Columns. Each test signs in as its own new User.

const columnList = (page: Page) => page.getByRole("list", { name: "Columns" });

const columnNames = (page: Page) =>
	columnList(page).getByRole("heading", { level: 2 });

/** Whether `element` is wider inside than it shows, so it scrolls sideways. */
const scrollsSideways = (element: ReturnType<Page["getByRole"]>) =>
	element.evaluate((el) => el.scrollWidth > el.clientWidth);

/** The computed opacity of `element`, as a number. */
const opacityOf = (element: ReturnType<Page["getByRole"]>) =>
	element.evaluate((el) => Number(getComputedStyle(el).opacity));

/** Whether the whole page scrolls sideways. */
const pageScrollsSideways = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

/**
 * Picks `item` from the board header's actions menu ("⋯") and waits for
 * `opened`. Clicks the menu button until the menu shows: a click before
 * hydration is lost.
 */
async function pickFromMenu(
	page: Page,
	item: string,
	opened: ReturnType<Page["getByRole"]>,
) {
	const menu = page.getByRole("menu");
	await clickUntil(page.getByRole("button", { name: "Board actions" }), menu);
	await menu.getByRole("menuitem", { name: item, exact: true }).click();
	await expect(opened).toBeVisible();
}

/** Signs in as a new User, creates a Board and opens it. */
async function openNewBoard(page: Page, name: string) {
	await signIn(page);
	const dialog = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), dialog);
	await dialog.getByLabel("Name").fill(name);
	await dialog.getByRole("button", { name: "Create" }).click();
	await page.getByRole("main").getByRole("link", { name }).click();
	await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

/** Adds each Column through the Add column dialog, waiting for it to show. */
async function addColumns(page: Page, names: string[]) {
	for (const name of names) {
		await addColumn(page, name);
	}
}

/**
 * Holds every save half a second, so what the page shows while one is under
 * way can be watched. `saved` resolves when the next save has answered.
 */
async function slowSaves(page: Page) {
	await page.route("**/_serverFn/**", async (route) => {
		if (route.request().method() === "POST") {
			await new Promise((resolve) => setTimeout(resolve, 500));
		}
		await route.continue();
	});
	return {
		saved: page.waitForResponse(
			(response) =>
				response.url().includes("/_serverFn/") &&
				response.request().method() === "POST",
		),
	};
}

const columnNamed = (page: Page, name: string) =>
	columnList(page).getByRole("listitem", { name, exact: true });

async function boxOf(locator: Locator) {
	const box = await locator.boundingBox();
	if (!box) throw new Error("not laid out");
	return box;
}

type Point = { x: number; y: number };

/** The middle of `locator` on screen. */
async function middleOf(locator: Locator) {
	const box = await boxOf(locator);
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** The middle of the Column's name, which it can be dragged by. */
const nameSpot = (page: Page, name: string) =>
	middleOf(columnNamed(page, name).getByRole("button", { name, exact: true }));

/** Presses the mouse at `from`, moves it to `to` in steps and lets go. */
async function dragMouse(page: Page, from: Point, to: Point) {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(to.x, to.y, { steps: 20 });
	await page.mouse.up();
}

/** The lifted copy of the Column being dragged. */
const lifted = (page: Page) => page.locator(".column-lifted");

/** Creates an own Template and opens it. */
async function openNewTemplate(page: Page, name: string) {
	await signIn(page, { path: "/templates" });
	const dialog = page.getByRole("dialog", { name: "New template" });
	await clickUntil(
		page.getByRole("button", { name: "New", exact: true }),
		dialog,
	);
	await dialog.getByRole("textbox").fill(name);
	await dialog.getByRole("button", { name: "Create", exact: true }).click();
	await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

/**
 * A finger on the screen. Playwright can only tap, so the touches go through
 * Chrome's DevTools protocol, as a phone's touchscreen would.
 */
async function finger(page: Page) {
	const cdp = await page.context().newCDPSession(page);
	const send = (
		type: "touchStart" | "touchMove" | "touchEnd",
		touchPoints: Array<Point>,
	) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
	return {
		down: (at: Point) => send("touchStart", [at]),
		/** Slides from one place to another over ten frames. */
		slide: async (from: Point, to: Point) => {
			for (let step = 1; step <= 10; step++) {
				await send("touchMove", [
					{
						x: from.x + ((to.x - from.x) * step) / 10,
						y: from.y + ((to.y - from.y) * step) / 10,
					},
				]);
				await page.waitForTimeout(16);
			}
		},
		up: () => send("touchEnd", []),
		/** Ends the DevTools connection, once the finger is up. */
		done: () => cdp.detach(),
	};
}

test("renames the Board by clicking its name, and deletes it after confirming", async ({
	page,
}) => {
	await openNewBoard(page, "Garden");

	await page.getByRole("button", { name: "Garden", exact: true }).click();
	const nameBox = page.getByRole("textbox", { name: "Board name" });
	await nameBox.fill("Allotment");
	await nameBox.press("Enter");
	await expect(
		page.getByRole("heading", { level: 1, name: "Allotment" }),
	).toBeVisible();
	await expect(page).toHaveTitle("Allotment · TanStack Kanban");

	await page.reload();
	await expect(
		page.getByRole("heading", { level: 1, name: "Allotment" }),
	).toBeVisible();
	const boardUrl = page.url();

	const confirm = page.getByRole("alertdialog", { name: "Delete this board?" });
	await pickFromMenu(page, "Delete board", confirm);
	await confirm.getByRole("button", { name: "Cancel" }).click();
	await expect(page).toHaveURL(boardUrl);

	await pickFromMenu(page, "Delete board", confirm);
	await confirm.getByRole("button", { name: "Delete" }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByText("No boards yet.")).toBeVisible();

	const response = await page.goto(boardUrl);
	expect(response?.status()).toBe(404);
});

/** How `element`'s text is set, and where the element is. */
async function lookOf(element: Locator) {
	const font = await element.evaluate((el) => {
		const style = getComputedStyle(el);
		return { size: style.fontSize, weight: style.fontWeight };
	});
	return { ...font, box: await boxOf(element) };
}

/** What would make a text box look like one: a border, fill or ring. */
const boxStyles = (element: Locator) =>
	element.evaluate((el) => {
		const style = getComputedStyle(el);
		return {
			border: style.borderTopWidth,
			fill: style.backgroundColor,
			outline: style.outlineStyle,
			ring: style.boxShadow,
		};
	});

test("a name keeps its look while it is renamed", async ({
	page,
	isMobile,
}) => {
	await openNewBoard(page, "Garden");
	await addColumns(page, ["To do"]);

	for (const { button, label, container } of [
		{
			button: "Garden",
			label: "Board name",
			container: page.getByRole("heading", { level: 1 }),
		},
		{
			button: "To do",
			label: "Column name",
			container: columnNamed(page, "To do").getByRole("heading"),
		},
	]) {
		const name = page.getByRole("button", { name: button, exact: true });
		const before = await lookOf(name);
		const height = (await boxOf(container)).height;

		await name.click();
		const input = page.getByRole("textbox", { name: label });
		await expect(input).toBeFocused();
		const during = await lookOf(input);

		expect(await boxStyles(input)).toEqual({
			border: "0px",
			fill: "rgba(0, 0, 0, 0)",
			outline: "none",
			ring: "none",
		});
		expect(during.weight).toBe(before.weight);
		expect(during.box.x).toBeCloseTo(before.box.x, 0);
		// iOS zooms the page on a focused box with text under 16px.
		if (isMobile && Number.parseFloat(before.size) < 16) {
			expect(during.size).toBe("16px");
		} else {
			expect(during.size).toBe(before.size);
			expect(during.box.y).toBeCloseTo(before.box.y, 0);
			expect((await boxOf(container)).height).toBeCloseTo(height, 0);
		}
		await input.press("Escape");
		await expect(name).toBeVisible();
	}
});

test("a name too long to show whole still shows its start while renamed", async ({
	page,
}) => {
	await openNewBoard(page, "Garden");
	const name = "Waiting for someone else to answer me ok";
	await addColumns(page, [name]);

	await page.getByRole("button", { name, exact: true }).click();
	const input = page.getByRole("textbox", { name: "Column name" });
	await expect(input).toBeFocused();
	expect(await input.evaluate((el) => el.scrollLeft)).toBe(0);
});

test("adds, renames and deletes Columns, and they stay after a reload", async ({
	page,
}) => {
	await openNewBoard(page, "Garden");
	await expect(page.getByText("No columns yet.")).toBeVisible();

	await addColumns(page, ["To do", "Doing", "Done"]);
	await expect(columnNames(page)).toHaveText(["To do", "Doing", "Done"]);

	await page.getByRole("button", { name: "Doing", exact: true }).click();
	const nameBox = page.getByRole("textbox", { name: "Column name" });
	await nameBox.fill("In progress");
	await nameBox.press("Enter");
	await expect(columnNames(page)).toHaveText(["To do", "In progress", "Done"]);

	await page.getByRole("button", { name: "Delete column To do" }).click();
	const confirm = page.getByRole("alertdialog", {
		name: "Delete the column “To do”?",
	});
	await confirm.getByRole("button", { name: "Delete" }).click();
	await expect(columnNames(page)).toHaveText(["In progress", "Done"]);

	await page.reload();
	await expect(columnNames(page)).toHaveText(["In progress", "Done"]);
});

test("an empty Board's Add column button works by mouse, touch and keyboard, and shows only while there are no Columns", async ({
	page,
	isMobile,
}) => {
	await openNewBoard(page, "Garden");
	const add = page.getByRole("button", { name: "Add column" });
	const menuButton = page.getByRole("button", { name: "Board actions" });
	const dialog = page.getByRole("dialog", { name: "Add column" });
	const press = (button: ReturnType<Page["getByRole"]>) =>
		isMobile ? button.tap() : button.click();
	await expect(page.getByText("No columns yet.")).toBeVisible();

	// Closed without adding, focus goes back to the button that opened it.
	await press(add);
	await expect(dialog.getByLabel("Name")).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(add).toBeFocused();

	// The first Column takes the button away, so focus goes to the menu's.
	await page.keyboard.press("Enter");
	await dialog.getByLabel("Name").fill("To do");
	await page.keyboard.press("Enter");
	await expect(dialog).toBeHidden();
	await expect(columnNames(page)).toHaveText(["To do"]);
	await expect(add).toHaveCount(0);
	await expect(menuButton).toBeFocused();

	// The menu's first item adds at the end, by keyboard and by pointer.
	await page.keyboard.press("Enter");
	const item = page.getByRole("menuitem", { name: "Add column" });
	await expect(item).toBeFocused();
	await page.keyboard.press("Enter");
	await dialog.getByLabel("Name").fill("Doing");
	await page.keyboard.press("Enter");
	await expect(columnNames(page)).toHaveText(["To do", "Doing"]);
	await expect(menuButton).toBeFocused();
	await press(menuButton);
	await press(item);
	await dialog.getByLabel("Name").fill("Done");
	await press(dialog.getByRole("button", { name: "Add", exact: true }));
	await expect(columnNames(page)).toHaveText(["To do", "Doing", "Done"]);

	// Deleting the last Column brings the button back.
	for (const name of ["To do", "Doing", "Done"]) {
		await expect(add).toHaveCount(0);
		await page.getByRole("button", { name: `Delete column ${name}` }).click();
		await page
			.getByRole("alertdialog")
			.getByRole("button", { name: "Delete" })
			.click();
		await expect(page.getByRole("heading", { level: 2, name })).toHaveCount(0);
	}
	await expect(add).toBeVisible();
});

test("the Add column dialog can be closed without adding, and stays open when a save fails", async ({
	page,
}) => {
	await openNewBoard(page, "Garden");
	const menuButton = page.getByRole("button", { name: "Board actions" });

	// Cancel, Escape and a click outside each close it and add nothing.
	const closers = [
		(dialog: ReturnType<Page["getByRole"]>) =>
			dialog.getByRole("button", { name: "Cancel" }).click(),
		() => page.keyboard.press("Escape"),
		async (dialog: ReturnType<Page["getByRole"]>) => {
			// Radix misses a click outside until just after the dialog opens (#301).
			await dialog.evaluate((element) =>
				Promise.all(element.getAnimations().map((a) => a.finished)),
			);
			await page.mouse.click(5, 5);
		},
	];
	for (const close of closers) {
		const dialog = await openAddColumn(page);
		await dialog.getByLabel("Name").fill("Never");
		await close(dialog);
		await expect(dialog).toBeHidden();
		await expect(menuButton).toBeFocused();
	}
	await expect(page.getByText("No columns yet.")).toBeVisible();

	// A blank name can't be added.
	const dialog = await openAddColumn(page);
	const add = dialog.getByRole("button", { name: "Add", exact: true });
	await expect(add).toBeDisabled();
	await dialog.getByLabel("Name").fill("   ");
	await expect(add).toBeDisabled();

	// A failed save keeps the dialog open, says so and keeps the name.
	await page.route("**/_serverFn/**", (route) =>
		route.request().method() === "POST" ? route.abort() : route.continue(),
	);
	await dialog.getByLabel("Name").fill("To do");
	await add.click();
	await expect(dialog.getByRole("alert")).toHaveText(
		"Couldn't add the column. Try again.",
	);
	await expect(dialog.getByLabel("Name")).toHaveValue("To do");

	// Trying again once the save works adds it at the end and closes.
	await page.unrouteAll();
	await add.click();
	await expect(dialog).toBeHidden();
	await expect(columnNames(page)).toHaveText(["To do"]);
	await addColumns(page, ["Done"]);
	await page.reload();
	await expect(columnNames(page)).toHaveText(["To do", "Done"]);
});

test("on a phone, a long Board name keeps the header buttons on-screen", async ({
	page,
	isMobile,
}) => {
	test.skip(!isMobile, "phone layout only");
	const name = "W".repeat(40);
	await openNewBoard(page, name);

	const width = page.viewportSize()?.width ?? 0;
	for (const label of ["Filter by label", "Board actions"]) {
		const box = await page.getByRole("button", { name: label }).boundingBox();
		if (!box) throw new Error(`${label} not on screen`);
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(width);
	}
	expect(await pageScrollsSideways(page)).toBe(false);
});

test("on a desktop the header is one row, and its actions menu works by mouse and keyboard", async ({
	page,
	isMobile,
}) => {
	await openNewBoard(page, "W".repeat(40));
	const width = page.viewportSize()?.width ?? 0;

	// Name, Filter and the menu share one row, all on-screen. A
	// phone gives the name a row of its own (e2e/board-phone.spec.ts).
	if (!isMobile) {
		const heading = await page.getByRole("heading", { level: 1 }).boundingBox();
		if (!heading) throw new Error("name not on screen");
		let right = heading.x + heading.width;
		for (const label of ["Filter by label", "Board actions"]) {
			const box = await page.getByRole("button", { name: label }).boundingBox();
			if (!box) throw new Error(`${label} not on screen`);
			expect(box.x).toBeGreaterThanOrEqual(right);
			expect(box.x + box.width).toBeLessThanOrEqual(width);
			expect(
				Math.abs(box.y + box.height / 2 - (heading.y + heading.height / 2)),
			).toBeLessThan(8);
			right = box.x + box.width;
		}
	}
	expect(await pageScrollsSideways(page)).toBe(false);

	// The menu holds Add column, Labels, Edit key (#226), Make template, Archive board
	// (#209) and Delete board.
	const button = page.getByRole("button", { name: "Board actions" });
	const menu = page.getByRole("menu", { name: "Board actions" });
	await clickUntil(button, menu);
	await expect(menu.getByRole("menuitem")).toHaveText([
		"Add column",
		"Labels",
		"Edit key",
		"Make template",
		"Archive board",
		"Delete board",
	]);
	await page.keyboard.press("Escape");
	await expect(menu).toBeHidden();
	await expect(button).toBeFocused();

	// By keyboard: Enter opens it on Add column, and Labels, one down, opens a
	// centred dialog.
	await page.keyboard.press("Enter");
	await expect(
		menu.getByRole("menuitem", { name: "Add column" }),
	).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(menu.getByRole("menuitem", { name: "Labels" })).toBeFocused();
	await page.keyboard.press("Enter");
	const labels = page.getByRole("dialog", { name: "Labels" });
	await expect(labels).toBeVisible();
	await expect(labels.getByText("No labels yet.")).toBeVisible();
	const box = await labels.boundingBox();
	const viewport = page.viewportSize();
	if (!box || !viewport) throw new Error("Labels dialog not on screen");
	expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThan(2);
	expect(Math.abs(box.y + box.height / 2 - viewport.height / 2)).toBeLessThan(
		2,
	);

	// Closing it puts focus back on the menu button.
	await page.keyboard.press("Escape");
	await expect(labels).toBeHidden();
	await expect(button).toBeFocused();

	// Make template opens its dialog from the menu, by keyboard too.
	await page.keyboard.press("Enter");
	await page.keyboard.press("ArrowDown");
	await expect(menu.getByRole("menuitem", { name: "Labels" })).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(menu.getByRole("menuitem", { name: "Edit key" })).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(
		menu.getByRole("menuitem", { name: "Make template" }),
	).toBeFocused();
	await page.keyboard.press("Enter");
	const make = page.getByRole("dialog", {
		name: `New template from ${"W".repeat(40)}`,
	});
	await expect(make).toBeVisible();
	await expect(make.getByLabel("Template name")).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(make).toBeHidden();
	await expect(button).toBeFocused();
});

test("reorders Columns by dragging with the mouse, and the order stays after a reload", async ({
	page,
	isMobile,
}) => {
	// Phones get their own layout in a later ticket; here they only scroll.
	test.skip(isMobile, "dragging is for tablets and up");
	await openNewBoard(page, "Garden");
	await addColumns(page, ["To do", "Doing", "Done"]);

	const to = await nameSpot(page, "To do");
	const from = await nameSpot(page, "Done");
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(to.x, to.y, { steps: 20 });
	// A lifted copy rides the pointer, outside the sideways-scrolling list,
	// so neither the list nor the header or sidebar clips it.
	await expect(lifted(page)).toContainText("Done");
	// The copy's name starts at its left edge, level with the Column's own.
	const copy = await boxOf(lifted(page));
	const copyName = await boxOf(lifted(page).getByText("Done", { exact: true }));
	expect(copyName.x - copy.x).toBeLessThan(12);
	await expect(
		page.getByRole("list", { name: "Columns" }).locator(".column-lifted"),
	).toHaveCount(0);
	await page.mouse.up();
	await expect(lifted(page)).toHaveCount(0);
	// Letting go of the name ends the drag; it doesn't open for renaming.
	await expect(page.getByRole("textbox", { name: "Column name" })).toHaveCount(
		0,
	);

	await expect(columnNames(page)).toHaveText(["Done", "To do", "Doing"]);
	await page.reload();
	await expect(columnNames(page)).toHaveText(["Done", "To do", "Doing"]);
});

test("reorders Columns with the keyboard, and the order stays after a reload", async ({
	page,
	isMobile,
}) => {
	test.skip(isMobile, "dragging is for tablets and up");
	await openNewBoard(page, "Garden");
	await addColumns(page, ["To do", "Doing", "Done"]);

	// Space picks the Column up, arrows move it, Space drops it. Each step
	// waits for what a screen reader hears, as a person waits to see it move.
	const announced = (text: string) =>
		expect(page.getByText(text, { exact: true })).toBeAttached();
	await page.getByRole("button", { name: "Move column To do" }).focus();
	// Picking up is at once "over" its own place, which replaces the
	// pick-up announcement.
	await pickUpWithKeyboard(page, "Column To do is over position 1 of 3.");
	await arrow(page, "ArrowRight");
	await announced("Column To do is over position 2 of 3.");
	await arrow(page, "ArrowRight");
	await announced("Column To do is over position 3 of 3.");
	await page.keyboard.press("Space");

	await expect(columnNames(page)).toHaveText(["Doing", "Done", "To do"]);
	await page.reload();
	await expect(columnNames(page)).toHaveText(["Doing", "Done", "To do"]);
});

test("a dropped Column stays where it was dropped while the move saves", async ({
	page,
	isMobile,
}) => {
	test.skip(isMobile, "dragging is for tablets and up");
	await openNewBoard(page, "Garden");
	await addColumns(page, ["To do", "Doing", "Done"]);

	// Record every order the page commits to the DOM, however briefly.
	await page.evaluate(() => {
		const list = document.querySelector('[aria-label="Columns"]');
		const orders: string[] = [];
		const record = () => {
			const order = [...(list?.querySelectorAll("h2") ?? [])]
				.map((h) => h.textContent)
				.join(",");
			if (orders.at(-1) !== order) orders.push(order);
		};
		record();
		new MutationObserver(record).observe(list as Node, {
			subtree: true,
			childList: true,
			characterData: true,
		});
		(window as unknown as { orders: string[] }).orders = orders;
	});
	// A slow save, so anything shown while it is under way is seen.
	const { saved } = await slowSaves(page);

	await page.getByRole("button", { name: "Move column To do" }).focus();
	await pickUpWithKeyboard(page, "Column To do is over position 1 of 3.");
	await arrow(page, "ArrowRight");
	await expect(
		page.getByText("Column To do is over position 2 of 3.", { exact: true }),
	).toBeAttached();
	await page.keyboard.press("Space");
	await saved;
	await page.waitForLoadState("networkidle");

	const orders = await page.evaluate(
		() => (window as unknown as { orders: string[] }).orders,
	);
	expect(orders).toEqual(["To do,Doing,Done", "Doing,To do,Done"]);
});

for (const by of ["mouse", "keyboard"] as const) {
	test(`a Column dragged by ${by} stays visible from pick-up until its move is saved`, async ({
		page,
		isMobile,
	}) => {
		test.skip(isMobile, "dragging is for tablets and up");
		await openNewBoard(page, "Garden");
		await addColumns(page, ["To do", "Doing", "Done"]);

		// On every frame, note how see-through the moving Column is, or that it
		// is gone from the page. While it is lifted (or flying into place on
		// the drop) its copy above the page is what shows, and its own place
		// may be an empty slot.
		await page.evaluate(() => {
			const seen: string[] = [];
			const watch = () => {
				const lifted = document.querySelector<HTMLElement>(".column-lifted");
				const column =
					lifted?.textContent?.includes("Done") === true
						? lifted
						: document.querySelector<HTMLElement>(
								'[aria-label="Columns"] > li[aria-label="Done"]',
							);
				seen.push(column ? getComputedStyle(column).opacity : "removed");
				requestAnimationFrame(watch);
			};
			watch();
			(window as unknown as { seen: string[] }).seen = seen;
		});
		// A slow save, so the frames after the drop are all watched.
		const { saved } = await slowSaves(page);

		const handle = page.getByRole("button", { name: "Move column Done" });
		if (by === "mouse") {
			await dragMouse(
				page,
				await nameSpot(page, "Done"),
				await nameSpot(page, "To do"),
			);
		} else {
			const announced = (text: string) =>
				expect(page.getByText(text, { exact: true })).toBeAttached();
			await handle.focus();
			await pickUpWithKeyboard(page, "Column Done is over position 3 of 3.");
			await arrow(page, "ArrowLeft");
			await announced("Column Done is over position 2 of 3.");
			await arrow(page, "ArrowLeft");
			await announced("Column Done is over position 1 of 3.");
			await page.keyboard.press("Space");
		}
		await saved;
		await expect(columnNames(page)).toHaveText(["Done", "To do", "Doing"]);

		const seen = await page.evaluate(
			() => (window as unknown as { seen: string[] }).seen,
		);
		expect(seen.length).toBeGreaterThan(10);
		const hidden = seen.filter(
			(opacity) => opacity === "removed" || Number(opacity) === 0,
		);
		expect(hidden).toEqual([]);
	});
}

test("on a phone, Columns scroll sideways", async ({ page, isMobile }) => {
	test.skip(!isMobile, "phone layout only");
	await openNewBoard(page, "Garden");
	await addColumns(page, ["To do", "Doing", "Done", "Shipped"]);

	const list = columnList(page);
	expect(await scrollsSideways(list)).toBe(true);
	// The page itself doesn't scroll sideways: only the Columns do.
	expect(await pageScrollsSideways(page)).toBe(false);
});

test("on a desktop, only the Columns scroll sideways, right of the sidebar", async ({
	page,
	isMobile,
}) => {
	test.skip(isMobile, "desktop layout only");
	const width = 1024;
	await page.setViewportSize({ width, height: 720 });
	await openNewBoard(page, "Garden");
	await addColumns(page, ["To do", "Doing", "Review", "Done", "Shipped"]);

	const list = columnList(page);
	expect(await scrollsSideways(list)).toBe(true);
	expect(await pageScrollsSideways(page)).toBe(false);

	// The list sits wholly beside the sidebar and ends inside the window.
	const nav = await page
		.getByRole("navigation", { name: "Main" })
		.boundingBox();
	const listBox = await list.boundingBox();
	if (!nav || !listBox) throw new Error("sidebar or list not laid out");
	expect(listBox.x).toBeGreaterThanOrEqual(nav.x + nav.width);
	expect(listBox.x + listBox.width).toBeLessThanOrEqual(width);
});

test("a Column shows no drag handle at rest, on hover or on touch, only on keyboard focus", async ({
	page,
}) => {
	await openNewBoard(page, "Garden");
	await addColumns(page, ["To do", "Doing"]);

	const column = columnNamed(page, "To do");
	const handle = page.getByRole("button", { name: "Move column To do" });
	const doingHandle = page.getByRole("button", { name: "Move column Doing" });
	const name = columnNames(page).first();

	// The name starts at the Column's left padding: 1px border + p-2.
	await page.mouse.move(0, 0);
	await expect.poll(() => opacityOf(handle)).toBe(0);
	const atRest = await boxOf(name);
	expect(atRest.x - (await boxOf(column)).x).toBeCloseTo(9, 0);

	// Hovering changes nothing, also after any slide would have ended.
	await name.hover();
	await page.waitForTimeout(300);
	expect(await opacityOf(handle)).toBe(0);
	expect(await boxOf(name)).toEqual(atRest);

	// Tab from the end of one Column reaches the next Column's handle, which
	// shows, at full size, while it has focus.
	await column.getByRole("button", { name: "Add card" }).focus();
	await page.keyboard.press("Tab");
	await expect(doingHandle).toBeFocused();
	await expect.poll(() => opacityOf(doingHandle)).toBe(1);
	await expect
		.poll(async () => (await doingHandle.boundingBox())?.width)
		.toBe(28);
	expect(
		await doingHandle.evaluate((el) => getComputedStyle(el).outlineWidth),
	).toBe("2px");
});

for (const kind of ["Board", "Template"] as const) {
	test(`on a ${kind}, a Column drags by its empty space, Add card and Delete column, whose clicks still work`, async ({
		page,
		isMobile,
	}) => {
		test.skip(isMobile, "the mouse; touch has its own test below");
		if (kind === "Board") await openNewBoard(page, "Garden");
		else await openNewTemplate(page, "Garden");
		await addColumns(page, ["To do", "Doing", "Done"]);
		const doneColumn = columnNamed(page, "Done");

		// The empty space right of the name.
		const space = await boxOf(doneColumn);
		await dragMouse(
			page,
			{ x: space.x + space.width / 2, y: space.y + 22 },
			await nameSpot(page, "To do"),
		);
		await expect(columnNames(page)).toHaveText(["Done", "To do", "Doing"]);
		await expect(lifted(page)).toHaveCount(0);

		// Two Columns to the right by Add card, and back by Delete column.
		const addCard = doneColumn.getByRole("button", { name: "Add card" });
		const from = await middleOf(addCard);
		const doing = await middleOf(columnNamed(page, "Doing"));
		await dragMouse(page, from, { x: doing.x, y: from.y });
		await expect(columnNames(page)).toHaveText(["To do", "Doing", "Done"]);
		await expect(lifted(page)).toHaveCount(0);
		await expect(page.getByRole("dialog")).toHaveCount(0);

		const remove = page.getByRole("button", { name: "Delete column Done" });
		const toDo = await boxOf(columnNamed(page, "To do"));
		const bin = await middleOf(remove);
		await dragMouse(page, bin, { x: toDo.x + toDo.width - 20, y: bin.y });
		await expect(columnNames(page)).toHaveText(["Done", "To do", "Doing"]);
		await expect(lifted(page)).toHaveCount(0);
		await expect(page.getByRole("alertdialog")).toHaveCount(0);

		// Just clicked, each still does its own thing.
		await addCard.click();
		await expect(page.getByRole("dialog", { name: "New card" })).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(page.getByRole("dialog")).toHaveCount(0);
		await doneColumn.getByRole("button", { name: "Done", exact: true }).click();
		await expect(
			page.getByRole("textbox", { name: "Column name" }),
		).toBeFocused();
		await page.keyboard.press("Escape");
		await remove.click();
		await expect(page.getByRole("alertdialog")).toBeVisible();
	});

	test(`on a phone's ${kind}, press and hold drags a Column, while a swipe scrolls and a tap renames`, async ({
		page,
		isMobile,
	}) => {
		test.skip(!isMobile, "touch only");
		if (kind === "Board") await openNewBoard(page, "Garden");
		else await openNewTemplate(page, "Garden");
		await addColumns(page, ["To do", "Doing", "Done"]);
		const list = columnList(page);
		await page
			.getByRole("tablist", { name: "Jump to column" })
			.getByRole("tab", { name: "To do" })
			.click();
		await expect.poll(() => list.evaluate((el) => el.scrollLeft)).toBe(0);
		const touch = await finger(page);

		for (const [by, order] of [
			["name", ["Doing", "To do", "Done"]],
			["empty space", ["To do", "Doing", "Done"]],
			["Add card", ["Doing", "To do", "Done"]],
			["name", ["To do", "Doing", "Done"]],
		] as const) {
			// The first Column, by its name, the space right of that, or the
			// left end of Add card.
			const first = columnNamed(page, order[1]);
			const box = await boxOf(first);
			const from = {
				name: await nameSpot(page, order[1]),
				"empty space": { x: box.x + 110, y: box.y + 22 },
				"Add card": { x: box.x + 40, y: box.y + box.height - 24 },
			}[by];
			await touch.down(from);
			await expect(lifted(page), by).toContainText(order[1]);
			expect(await page.evaluate(() => String(getSelection()))).toBe("");
			// Past half of the second Column, short of the screen's right fifth,
			// where dragging scrolls the Columns.
			await touch.slide(from, { x: from.x + box.width * 0.6, y: from.y });
			await touch.up();
			await expect(columnNames(page), by).toHaveText([...order]);
			await expect(lifted(page)).toHaveCount(0);
			await page
				.getByRole("tablist", { name: "Jump to column" })
				.getByRole("tab", { name: order[0] })
				.click();
			await expect.poll(() => list.evaluate((el) => el.scrollLeft)).toBe(0);
		}

		await expect(page.getByRole("dialog")).toHaveCount(0);

		// A swipe across the header scrolls the Columns and moves none.
		const name = await nameSpot(page, "To do");
		const start = { x: name.x + 250, y: name.y };
		await touch.down(start);
		await touch.slide(start, { x: start.x - 240, y: start.y });
		await expect(lifted(page)).toHaveCount(0);
		await touch.up();
		await touch.done();
		await expect
			.poll(() => list.evaluate((el) => el.scrollLeft))
			.toBeGreaterThan(100);
		await expect(columnNames(page)).toHaveText(["To do", "Doing", "Done"]);

		// A tap on a name still opens it for renaming.
		await columnNamed(page, "Doing")
			.getByRole("button", { name: "Doing", exact: true })
			.tap();
		await expect(
			page.getByRole("textbox", { name: "Column name" }),
		).toBeFocused();
	});
}

/**
 * Notes, on every frame from now on, what is still visible inside the slot a
 * picked-up Column leaves (the Column whose outline is dashed). Stops at the
 * slot's end and gives the number of frames it showed and what was seen. The
 * frames are read in the page: a retrying `toBeHidden` would wait out
 * anything that lingers for a moment.
 */
async function watchSlot(page: Page) {
	await page.evaluate(() => {
		const watched = { frames: 0, leftovers: [] as string[] };
		const watch = () => {
			const slot = [
				...document.querySelectorAll('[aria-label="Columns"] > li'),
			].find((li) => getComputedStyle(li).borderTopStyle === "dashed");
			if (slot) {
				watched.frames++;
				for (const el of slot.querySelectorAll("*")) {
					if (getComputedStyle(el).visibility === "hidden") continue;
					const name =
						el.getAttribute("aria-label") || el.textContent || el.tagName;
					watched.leftovers.push(`frame ${watched.frames}: ${name}`);
				}
			} else if (watched.frames > 0) return;
			requestAnimationFrame(watch);
		};
		watch();
		(window as unknown as { slot: typeof watched }).slot = watched;
	});
	return () =>
		page.evaluate(
			() =>
				(window as unknown as { slot: { frames: number; leftovers: string[] } })
					.slot,
		);
}

for (const kind of ["Board", "Template"] as const) {
	test(`on a ${kind}, a picked-up Column leaves an empty slot from the first frame, and its buttons work after`, async ({
		page,
		isMobile,
	}) => {
		if (kind === "Board") await openNewBoard(page, "Garden");
		else await openNewTemplate(page, "Garden");
		await addColumns(page, ["To do", "Doing"]);
		const column = columnNamed(page, "To do");
		const addCard = column.getByRole("button", { name: "Add card" });
		const remove = column.getByRole("button", { name: "Delete column To do" });
		const newCard = page.getByRole("dialog", { name: "New card" });
		await clickUntil(addCard, newCard);
		await newCard.getByRole("textbox", { name: "Title" }).fill("Buy seeds");
		await newCard.getByRole("textbox", { name: "Title" }).press("Enter");
		await expect(column.getByText("Buy seeds")).toBeVisible();
		await expect(newCard).toHaveCount(0);
		if (isMobile) {
			await page
				.getByRole("tablist", { name: "Jump to column" })
				.getByRole("tab", { name: "To do" })
				.click();
			await expect
				.poll(() => columnList(page).evaluate((el) => el.scrollLeft))
				.toBe(0);
		}
		const { width, height } = await boxOf(column);
		const easing = (button: Locator) =>
			button.evaluate((el) => getComputedStyle(el).transition);
		const easingBefore = await easing(remove);

		for (const by of isMobile
			? (["touch"] as const)
			: (["mouse", "keyboard"] as const)) {
			const slotSeen = await watchSlot(page);
			const from = await nameSpot(page, "To do");
			const touch = by === "touch" ? await finger(page) : null;
			if (touch) {
				await touch.down(from);
			} else if (by === "mouse") {
				await page.mouse.move(from.x, from.y);
				await page.mouse.down();
				await page.mouse.move(from.x + 10, from.y, { steps: 5 });
			} else {
				await page.getByRole("button", { name: "Move column To do" }).focus();
				await pickUpWithKeyboard(page, "Column To do is over position 1 of 2.");
			}

			// The copy still shows both buttons; the slot keeps its size.
			await expect(lifted(page)).toBeVisible();
			await expect(lifted(page).getByText("Add card")).toBeVisible();
			await expect(lifted(page).locator(".lucide-trash-2")).toBeVisible();
			const slot = await boxOf(column);
			expect(slot.width, by).toBeCloseTo(width, 0);
			expect(slot.height, by).toBeCloseTo(height, 0);
			// Long enough for anything that lingers to be seen going.
			await page.waitForTimeout(300);

			// A finger lets go where it was; the others cancel the drag.
			if (touch) {
				await touch.up();
				await touch.done();
			} else {
				await page.keyboard.press("Escape");
				if (by === "mouse") await page.mouse.up();
			}
			await expect(lifted(page)).toHaveCount(0);
			const { frames, leftovers } = await slotSeen();
			expect(frames, by).toBeGreaterThan(0);
			expect(leftovers, by).toEqual([]);

			// Back in place, both buttons show, work and ease as before.
			for (const button of [addCard, remove]) {
				await expect(button).toBeVisible();
				expect(await easing(button), by).toBe(easingBefore);
			}
			await addCard.click();
			await expect(newCard).toBeVisible();
			await page.keyboard.press("Escape");
			await expect(newCard).toHaveCount(0);
			await remove.click();
			const confirm = page.getByRole("alertdialog");
			await confirm.getByRole("button", { name: "Cancel" }).click();
			await expect(confirm).toHaveCount(0);
		}
	});
}

test("dragging in the rename box selects text, and in the Delete column dialog moves nothing", async ({
	page,
	isMobile,
}) => {
	test.skip(isMobile, "mouse only");
	await openNewBoard(page, "Garden");
	await addColumns(page, ["To do", "Doing"]);

	await page.getByRole("button", { name: "To do", exact: true }).click();
	const nameBox = page.getByRole("textbox", { name: "Column name" });
	await expect(nameBox).toBeFocused();
	const box = await boxOf(nameBox);
	const y = box.y + box.height / 2;
	await page.mouse.move(box.x + 2, y);
	await page.mouse.down();
	await page.mouse.move(box.x + 100, y, { steps: 10 });
	await expect(lifted(page)).toHaveCount(0);
	await page.mouse.up();
	expect(
		await nameBox.evaluate((el: HTMLInputElement) =>
			el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0),
		),
	).toBe("To do");
	await page.keyboard.press("Escape");

	await page.getByRole("button", { name: "Delete column To do" }).click();
	const dialog = page.getByRole("alertdialog");
	const title = await middleOf(dialog.getByRole("heading"));
	await page.mouse.move(title.x, title.y);
	await page.mouse.down();
	await page.mouse.move(title.x + 200, title.y, { steps: 10 });
	await expect(lifted(page)).toHaveCount(0);
	await page.mouse.up();
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await expect(columnNames(page)).toHaveText(["To do", "Doing"]);
});
