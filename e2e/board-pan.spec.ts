import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { addColumn } from "./helpers/columns";

// Drag-to-pan on the board view (#234): on a desktop, when the Columns
// don't fit, the mouse drags the Board sideways from the space around the
// Columns, while a drag inside a Column moves the Column or a Card (#323).
// Each test signs in as its own new User.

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

	for (const name of columns) await addColumn(page, name);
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
		// Controls keep their own cursor under the grab hand.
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

	test("dragging the space below a Column pans too, and back", async ({
		page,
	}) => {
		const list = await openWideBoard(page);

		const doing = await boxOf(column(page, "Doing"));
		const y = doing.y + doing.height + 40;
		await drag(page, doing.x + doing.width / 2, y, -150);
		await expect.poll(() => scrollLeftOf(list)).toBe(150);
		await drag(page, doing.x, y, 150);
		await expect.poll(() => scrollLeftOf(list)).toBe(0);
	});

	test("dragging inside a Column moves the Column, not the Board", async ({
		page,
	}) => {
		const list = await openWideBoard(page);
		const doing = column(page, "Doing");
		expect(await cursorOf(doing)).toBe("grab");

		// Its header between the name and Delete column, then its empty body:
		// one place left, and back.
		const names = columnList(page).getByRole("heading", { level: 2 });
		const header = await boxOf(doing);
		await drag(page, header.x + header.width / 2 + 30, header.y + 22, -250);
		await expect(names.first()).toHaveText("Doing");
		await expect(page.locator(".column-lifted")).toHaveCount(0);
		expect(await scrollLeftOf(list)).toBe(0);

		const body = await boxOf(doing);
		await drag(page, body.x + body.width / 2, body.y + 64, 250);
		await expect(names.first()).toHaveText("To do");
		expect(await scrollLeftOf(list)).toBe(0);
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
		// Its Columns can still be moved, so they show a grab hand.
		expect(await cursorOf(column(page, "To do"))).toBe("grab");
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
