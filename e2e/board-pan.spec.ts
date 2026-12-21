import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";

// Drag-to-pan on the board view (#234): on a desktop, when the Columns
// don't fit, the mouse drags the Board sideways from empty space, while
// Cards, handles and buttons do what they always did. Each test signs in as
// its own new User.

/** Clicks `button` until `opened` shows: a click before hydration is lost. */
async function clickUntil(button: Locator, opened: Locator) {
	await expect(async () => {
		await button.click();
		await expect(opened).toBeVisible({ timeout: 1_000 });
	}).toPass();
}

const columnList = (page: Page) => page.getByRole("list", { name: "Columns" });

const column = (page: Page, name: string) =>
	columnList(page).getByRole("listitem", { name, exact: true });

/** Signs in as a new User, creates a Board with these Columns and opens it. */
async function openNewBoard(page: Page, columns: string[]) {
	await signIn(page);
	const dialog = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), dialog);
	await dialog.getByLabel("Name").fill("Garden");
	await dialog.getByRole("button", { name: "Create" }).click();
	await page.getByRole("main").getByRole("link", { name: "Garden" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Garden");

	const addColumn = page.getByRole("dialog", { name: "Add column" });
	for (const name of columns) {
		await clickUntil(
			page.getByRole("button", { name: "Add column" }),
			addColumn,
		);
		await addColumn.getByLabel("Name").fill(name);
		await addColumn.getByRole("button", { name: "Add", exact: true }).click();
		await expect(addColumn).toBeHidden();
		await expect(column(page, name)).toBeVisible();
	}
}

/** Adds a Card to the Column from its Add card. */
async function addCard(page: Page, columnName: string, title: string) {
	const dialog = page.getByRole("dialog", { name: "New card" });
	await clickUntil(
		column(page, columnName).getByRole("button", { name: "Add card" }),
		dialog,
	);
	const titleBox = dialog.getByRole("textbox", { name: "Title" });
	await titleBox.fill(title);
	await titleBox.press("Enter");
	await expect(dialog).toBeHidden();
}

/** The card button showing `title`. */
const card = (page: Page, title: string) =>
	columnList(page).getByRole("button").filter({ hasText: title });

const scrollLeftOf = (list: Locator) =>
	list.evaluate((element) => element.scrollLeft);

const cursorOf = (locator: Locator) =>
	locator.evaluate((element) => getComputedStyle(element).cursor);

async function boxOf(locator: Locator) {
	const box = await locator.boundingBox();
	if (!box) throw new Error("not laid out");
	return box;
}

/** Presses the mouse at (x, y), moves it by `dx` in steps and lets go. */
async function drag(page: Page, x: number, y: number, dx: number) {
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + dx / 2, y, { steps: 5 });
	await page.mouse.move(x + dx, y, { steps: 5 });
	await page.mouse.up();
}

/** A desktop Board too wide for the window, with one Card in "To do". */
async function openWideBoard(page: Page) {
	await page.setViewportSize({ width: 1024, height: 720 });
	await openNewBoard(page, ["To do", "Doing", "Review", "Done", "Shipped"]);
	await addCard(page, "To do", "Buy seeds");
	const list = columnList(page);
	await expect(list).toHaveAttribute("data-pan", "ready");
	return list;
}

test.describe("on a desktop", () => {
	test.skip(({ isMobile }) => isMobile, "desktop layout only");

	test("dragging empty space between Columns pans the Board, without selecting text", async ({
		page,
	}) => {
		const list = await openWideBoard(page);
		expect(await cursorOf(list)).toBe("grab");
		// Controls keep their own cursor under the Board's grab hand.
		expect(await cursorOf(card(page, "Buy seeds"))).toBe("pointer");
		expect(
			await cursorOf(page.getByRole("button", { name: "Delete column To do" })),
		).toBe("auto");

		// The gap right of "To do", level with its Card.
		const toDo = await boxOf(column(page, "To do"));
		await drag(page, toDo.x + toDo.width + 8, toDo.y + 60, -200);

		await expect.poll(() => scrollLeftOf(list)).toBe(200);
		expect(await page.evaluate(() => String(window.getSelection()))).toBe("");
		await expect(list).toHaveAttribute("data-pan", "ready");
	});

	test("dragging a Column's own empty space pans too, and back", async ({
		page,
	}) => {
		const list = await openWideBoard(page);

		// Inside "Doing": its header between the name and Delete column.
		const doing = await boxOf(column(page, "Doing"));
		await drag(page, doing.x + doing.width / 2 + 30, doing.y + 22, -150);
		await expect.poll(() => scrollLeftOf(list)).toBe(150);

		// The empty body of "Doing", which has no Cards, to the right: back
		// to the start.
		const moved = await boxOf(column(page, "Doing"));
		await drag(page, moved.x + moved.width / 2, moved.y + 64, 150);
		await expect.poll(() => scrollLeftOf(list)).toBe(0);
	});

	test("letting go over a Card after a pan doesn't open it", async ({
		page,
	}) => {
		const list = await openWideBoard(page);
		await addCard(page, "Doing", "Water beds");
		const beds = await boxOf(card(page, "Water beds"));
		const toDo = await boxOf(column(page, "To do"));

		// From the gap left of "Doing" to over its Card: the Board is
		// already as far left as it goes, so it stays put under the pointer.
		const startX = toDo.x + toDo.width + 8;
		await drag(page, startX, beds.y + 10, beds.x + 40 - startX);

		expect(await scrollLeftOf(list)).toBe(0);
		await expect(page.getByRole("dialog")).toHaveCount(0);
	});

	test("dragging a Card moves the Card, not the Board", async ({ page }) => {
		const list = await openWideBoard(page);
		await addCard(page, "Doing", "Water beds");

		const seeds = await boxOf(card(page, "Buy seeds"));
		const doing = await boxOf(column(page, "Doing"));
		await drag(
			page,
			seeds.x + seeds.width / 2,
			seeds.y + seeds.height / 2,
			doing.x + doing.width / 2 - (seeds.x + seeds.width / 2),
		);

		await expect(
			page
				.getByRole("list", { name: "Cards in Doing", exact: true })
				.getByRole("button")
				.filter({ hasText: "Buy seeds" }),
		).toBeVisible();
		expect(await scrollLeftOf(list)).toBe(0);
	});

	test("a Board that fits has no grab hand and doesn't pan", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 720 });
		await openNewBoard(page, ["To do", "Done"]);
		const list = columnList(page);
		await list.hover();

		await expect(list).not.toHaveAttribute("data-pan");
		expect(await cursorOf(list)).not.toBe("grab");
		const toDo = await boxOf(column(page, "To do"));
		await drag(page, toDo.x + toDo.width + 8, toDo.y + 40, -200);
		expect(await scrollLeftOf(list)).toBe(0);
	});
});

test("on a phone, Columns that overflow keep swiping, with no grab hand", async ({
	page,
	isMobile,
}) => {
	test.skip(!isMobile, "phone layout only");
	await openNewBoard(page, ["To do", "Doing", "Done"]);
	const list = columnList(page);
	expect(
		await list.evaluate((element) => element.scrollWidth > element.clientWidth),
	).toBe(true);

	await expect(list).not.toHaveAttribute("data-pan");
	expect(await cursorOf(list)).not.toBe("grab");
});
