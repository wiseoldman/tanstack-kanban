import { expect, type Page, test } from "@playwright/test";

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

/**
 * Where a Column's drag handle is once the pointer is over its Column: on a
 * desktop the grip has no width until then, as a person sees it appear
 * before grabbing it.
 */
async function gripOf(page: Page, columnName: string) {
	await columnList(page)
		.getByRole("listitem", { name: columnName, exact: true })
		.hover();
	const handle = page.getByRole("button", {
		name: `Move column ${columnName}`,
	});
	await expect.poll(async () => (await handle.boundingBox())?.width).toBe(28);
	const box = await handle.boundingBox();
	if (!box) throw new Error(`handle of ${columnName} not on screen`);
	return box;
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

	const to = await gripOf(page, "To do");
	const from = await gripOf(page, "Done");
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
		steps: 20,
	});
	// A lifted copy rides the pointer, outside the sideways-scrolling list,
	// so neither the list nor the header or sidebar clips it.
	const lifted = page.locator(".column-lifted");
	await expect(lifted).toContainText("Done");
	await expect(
		page.getByRole("list", { name: "Columns" }).locator(".column-lifted"),
	).toHaveCount(0);
	await page.mouse.up();
	await expect(lifted).toHaveCount(0);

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
			const to = await gripOf(page, "To do");
			const from = await gripOf(page, "Done");
			await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
			await page.mouse.down();
			await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
				steps: 20,
			});
			await page.mouse.up();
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

test("renaming a Column, its name box's focus ring isn't clipped by the Columns list", async ({
	page,
}) => {
	await openNewBoard(page, "Garden");
	await addColumns(page, ["To do"]);

	await page.getByRole("button", { name: "To do", exact: true }).click();
	const nameBox = page.getByRole("textbox", { name: "Column name" });
	await expect(nameBox).toBeFocused();

	// The ring is a box-shadow's spread (its 4th length) around the box. All
	// of it must lie inside the list's visible area, which its sideways
	// scrolling clips to.
	const ring = await nameBox.evaluate((el) =>
		Math.max(
			0,
			...getComputedStyle(el)
				.boxShadow.split(/,(?![^(]*\))/)
				.map((shadow) =>
					Number.parseFloat(shadow.match(/-?[\d.]+px/g)?.[3] ?? "0"),
				),
		),
	);
	expect(ring).toBeGreaterThan(0);
	const visible = await columnList(page).evaluate((el) => {
		const top = el.getBoundingClientRect().top + el.clientTop;
		return { top, bottom: top + el.clientHeight };
	});
	const box = await nameBox.boundingBox();
	if (!box) throw new Error("Column name box not laid out");
	expect(box.y - ring).toBeGreaterThanOrEqual(visible.top);
	expect(box.y + box.height + ring).toBeLessThanOrEqual(visible.bottom);
});

test("where the device can hover, a Column's drag handle shows only on hover or keyboard focus", async ({
	page,
	isMobile,
}) => {
	test.skip(isMobile, "desktop layout only");
	await openNewBoard(page, "Garden");
	await addColumns(page, ["To do", "Doing"]);

	const column = columnList(page).getByRole("listitem", { name: "To do" });
	const handle = page.getByRole("button", { name: "Move column To do" });
	const doingHandle = page.getByRole("button", { name: "Move column Doing" });
	const name = columnNames(page).first();

	// At rest, with the pointer away from the Columns, no grip shows and it
	// takes no room: the name starts at the Column's left padding.
	await page.mouse.move(0, 0);
	await expect.poll(() => opacityOf(handle)).toBe(0);
	await expect.poll(async () => (await handle.boundingBox())?.width).toBe(0);
	const columnBox = await column.boundingBox();
	const nameAtRest = await name.boundingBox();
	if (!columnBox || !nameAtRest) throw new Error("Column not laid out");
	// 1px border + p-2.
	expect(nameAtRest.x - columnBox.x).toBeCloseTo(9, 0);

	// Hovering anywhere on the Column grows its grip in, and the name
	// slides right to make room.
	await column.getByRole("heading", { level: 2 }).hover();
	await expect.poll(() => opacityOf(handle)).toBe(1);
	await expect.poll(async () => (await handle.boundingBox())?.width).toBe(28);
	// The grip (28px) plus the row's gap (4px).
	await expect
		.poll(async () => ((await name.boundingBox())?.x ?? 0) - nameAtRest.x)
		.toBeCloseTo(32, 0);
	await expect.poll(() => opacityOf(doingHandle)).toBe(0);

	// Tab from the end of one Column reaches the next Column's handle, which
	// shows, at full size, while it has focus.
	await page.mouse.move(0, 0);
	await expect.poll(() => opacityOf(handle)).toBe(0);
	await column.getByRole("button", { name: "Add card" }).focus();
	await page.keyboard.press("Tab");
	await expect(doingHandle).toBeFocused();
	await expect.poll(() => opacityOf(doingHandle)).toBe(1);
	await expect
		.poll(async () => (await doingHandle.boundingBox())?.width)
		.toBe(28);
});

test("on a phone, a Column's drag handle always shows", async ({
	page,
	isMobile,
}) => {
	test.skip(!isMobile, "phone layout only");
	await openNewBoard(page, "Garden");
	await addColumns(page, ["To do"]);

	const handle = page.getByRole("button", { name: "Move column To do" });
	await expect(handle).toBeVisible();
	await expect.poll(() => opacityOf(handle)).toBe(1);
	expect((await handle.boundingBox())?.width).toBe(28);
});
