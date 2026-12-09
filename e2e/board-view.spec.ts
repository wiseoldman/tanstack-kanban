import { expect, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";

// The board view (#112): rename and delete the Board, and add, rename,
// delete and reorder its Columns. Each test signs in as its own new User.

const columnNames = (page: Page) =>
	page
		.getByRole("list", { name: "Columns" })
		.getByRole("heading", { level: 2 });

/**
 * Clicks `button` until `opened` shows: a click on the server-rendered page
 * before React hydrates is lost.
 */
async function clickUntil(
	button: ReturnType<Page["getByRole"]>,
	opened: ReturnType<Page["getByRole"]>,
) {
	await expect(async () => {
		await button.click();
		await expect(opened).toBeVisible({ timeout: 1_000 });
	}).toPass();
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

const addColumnDialog = (page: Page) =>
	page.getByRole("dialog", { name: "Add column" });

/** Opens the header's Add column dialog. */
async function openAddColumn(page: Page) {
	await clickUntil(
		page.getByRole("button", { name: "Add column" }),
		addColumnDialog(page),
	);
	return addColumnDialog(page);
}

/** Adds each Column through the Add column dialog, waiting for it to show. */
async function addColumns(page: Page, names: string[]) {
	for (const name of names) {
		const dialog = await openAddColumn(page);
		await dialog.getByLabel("Name").fill(name);
		await dialog.getByRole("button", { name: "Add", exact: true }).click();
		await expect(dialog).toBeHidden();
		await expect(columnNames(page).last()).toHaveText(name);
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
 * Presses an arrow key during a keyboard drag, once the page has painted.
 * dnd-kit measures the Columns in the frames after a pick-up or a move, and
 * ignores an arrow that comes before: a person is never that quick.
 */
async function arrow(page: Page, key: "ArrowLeft" | "ArrowRight") {
	await page.evaluate(
		() =>
			new Promise((painted) =>
				requestAnimationFrame(() => requestAnimationFrame(painted)),
			),
	);
	await page.keyboard.press(key);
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
	await clickUntil(page.getByRole("button", { name: "Delete board" }), confirm);
	await confirm.getByRole("button", { name: "Cancel" }).click();
	await expect(page).toHaveURL(boardUrl);

	await page.getByRole("button", { name: "Delete board" }).click();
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

test("Add column sits in the header and adds through a dialog that can be closed without adding", async ({
	page,
}) => {
	await openNewBoard(page, "Garden");
	// Add column sits immediately left of Delete board, level with the name.
	const addBox = await page
		.getByRole("button", { name: "Add column" })
		.boundingBox();
	const deleteBox = await page
		.getByRole("button", { name: "Delete board" })
		.boundingBox();
	if (!addBox || !deleteBox) throw new Error("header buttons not on screen");
	expect(addBox.x + addBox.width).toBeLessThanOrEqual(deleteBox.x);
	expect(deleteBox.x - (addBox.x + addBox.width)).toBeLessThan(16);
	expect(Math.abs(addBox.y - deleteBox.y)).toBeLessThan(2);
	await expect(page.getByRole("button", { name: "Add column" })).toHaveCount(1);

	// Cancel, Escape and a click outside each close it and add nothing.
	const closers = [
		(dialog: ReturnType<Page["getByRole"]>) =>
			dialog.getByRole("button", { name: "Cancel" }).click(),
		() => page.keyboard.press("Escape"),
		() => page.mouse.click(5, 5),
	];
	for (const close of closers) {
		const dialog = await openAddColumn(page);
		await dialog.getByLabel("Name").fill("Never");
		await close(dialog);
		await expect(dialog).toBeHidden();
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

test("on a phone, a long Board name truncates and the header buttons stay on-screen", async ({
	page,
	isMobile,
}) => {
	test.skip(!isMobile, "phone layout only");
	const name = "W".repeat(40);
	await openNewBoard(page, name);

	const width = page.viewportSize()?.width ?? 0;
	for (const label of ["Add column", "Delete board"]) {
		const box = await page.getByRole("button", { name: label }).boundingBox();
		if (!box) throw new Error(`${label} not on screen`);
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(width);
	}
	const pageOverflows = await page.evaluate(
		() => document.documentElement.scrollWidth > window.innerWidth,
	);
	expect(pageOverflows).toBe(false);
});

test("reorders Columns by dragging with the mouse, and the order stays after a reload", async ({
	page,
	isMobile,
}) => {
	// Phones get their own layout in a later ticket; here they only scroll.
	test.skip(isMobile, "dragging is for tablets and up");
	await openNewBoard(page, "Garden");
	await addColumns(page, ["To do", "Doing", "Done"]);

	const handle = page.getByRole("button", { name: "Move column Done" });
	const target = page.getByRole("button", { name: "Move column To do" });
	const from = await handle.boundingBox();
	const to = await target.boundingBox();
	if (!from || !to) throw new Error("handles not on screen");
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
		steps: 20,
	});
	await page.mouse.up();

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
	await page.keyboard.press("Space");
	// Picking up is at once "over" its own place, which replaces the
	// pick-up announcement.
	await announced("Column To do is over position 1 of 3.");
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
	await page.keyboard.press("Space");
	await expect(
		page.getByText("Column To do is over position 1 of 3.", { exact: true }),
	).toBeAttached();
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
		// is gone from the page.
		await page.evaluate(() => {
			const seen: string[] = [];
			const watch = () => {
				const column = document.querySelector<HTMLElement>(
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
			const target = page.getByRole("button", { name: "Move column To do" });
			const from = await handle.boundingBox();
			const to = await target.boundingBox();
			if (!from || !to) throw new Error("handles not on screen");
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
			await page.keyboard.press("Space");
			await announced("Column Done is over position 3 of 3.");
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

	const list = page.getByRole("list", { name: "Columns" });
	const { scrollWidth, clientWidth } = await list.evaluate((el) => ({
		scrollWidth: el.scrollWidth,
		clientWidth: el.clientWidth,
	}));
	expect(scrollWidth).toBeGreaterThan(clientWidth);
	// The page itself doesn't scroll sideways: only the Columns do.
	const pageOverflows = await page.evaluate(
		() => document.documentElement.scrollWidth > window.innerWidth,
	);
	expect(pageOverflows).toBe(false);
});

test("on a desktop, only the Columns scroll sideways, right of the sidebar", async ({
	page,
	isMobile,
}) => {
	test.skip(isMobile, "desktop layout only");
	await page.setViewportSize({ width: 1024, height: 720 });
	await openNewBoard(page, "Garden");
	await addColumns(page, ["To do", "Doing", "Review", "Done", "Shipped"]);

	const list = page.getByRole("list", { name: "Columns" });
	const { scrollWidth, clientWidth } = await list.evaluate((el) => ({
		scrollWidth: el.scrollWidth,
		clientWidth: el.clientWidth,
	}));
	expect(scrollWidth).toBeGreaterThan(clientWidth);
	const pageOverflows = await page.evaluate(
		() => document.documentElement.scrollWidth > window.innerWidth,
	);
	expect(pageOverflows).toBe(false);

	// The list sits wholly beside the sidebar and ends inside the window.
	const sidebar = await page
		.locator("[data-slot=sidebar-container]")
		.boundingBox();
	const listBox = await list.boundingBox();
	if (!sidebar || !listBox) throw new Error("sidebar or list not laid out");
	expect(listBox.x).toBeGreaterThanOrEqual(sidebar.x + sidebar.width);
	expect(listBox.x + listBox.width).toBeLessThanOrEqual(1024);
});

test("renaming a Column, its name box's focus ring isn't clipped by the Columns list", async ({
	page,
}) => {
	await openNewBoard(page, "Garden");
	await addColumns(page, ["To do"]);

	await page.getByRole("button", { name: "To do", exact: true }).click();
	const nameBox = page.getByRole("textbox", { name: "Column name" });
	await expect(nameBox).toBeFocused();

	// The ring is a box-shadow around the box; all of it must lie inside the
	// list's visible area, which its sideways scrolling clips to.
	const { box, visible, ring } = await nameBox.evaluate((el) => {
		const list = el.closest("ol");
		if (!list) throw new Error("no Columns list");
		const spread = getComputedStyle(el)
			.boxShadow.match(/(\d+(?:\.\d+)?)px/g)
			?.map((px) => Number.parseFloat(px));
		const r = el.getBoundingClientRect();
		const l = list.getBoundingClientRect();
		return {
			box: { top: r.top, bottom: r.bottom },
			visible: {
				top: l.top + list.clientTop,
				bottom: l.top + list.clientTop + list.clientHeight,
			},
			ring: Math.max(0, ...(spread ?? [])),
		};
	});
	expect(ring).toBeGreaterThan(0);
	expect(box.top - ring).toBeGreaterThanOrEqual(visible.top);
	expect(box.bottom + ring).toBeLessThanOrEqual(visible.bottom);
});
