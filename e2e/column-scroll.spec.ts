import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { addColumn } from "./helpers/columns";
import { arrow, nextFrame, pickUpWithKeyboard } from "./helpers/drag";

// Scrolling on the board view (#244): the page itself doesn't scroll up and
// down; a Column whose Cards don't fit scrolls them inside itself, under its
// pinned header and above its pinned Add card, while the Board's header
// stays put. Other pages still scroll the page. Runs at both viewports, a
// little shorter than usual so a few Cards fill a Column; each test signs in
// as its own new User.

const HEIGHT = 560;

test.beforeEach(async ({ page }) => {
	const width = page.viewportSize()?.width ?? 1280;
	await page.setViewportSize({ width, height: HEIGHT });
});

const BOARD_URL = /\/boards\/[0-9a-f-]{36}$/;
const TEMPLATE_URL = /\/templates\/[0-9a-f-]{36}$/;

const columnList = (page: Page) => page.getByRole("list", { name: "Columns" });

const column = (page: Page, name: string) =>
	columnList(page).getByRole("listitem", { name, exact: true });

/** The part of a Column that scrolls: its Cards. */
const cardScroller = (page: Page, name: string) =>
	column(page, name).locator('[data-slot="column-cards"]');

/** The Card buttons in a Column, top to bottom. */
const cardsIn = (page: Page, name: string) =>
	page
		.getByRole("list", { name: `Cards in ${name}`, exact: true })
		.getByRole("button");

/** A long title, so each Card takes two lines and a few fill a Column. */
const longTitle = (n: number) =>
	`Card ${n}: a title long enough to wrap onto a second line`;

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
	await expect(cardsIn(page, columnName).last()).toContainText(title);
}

/** Adds `count` Cards with long titles to the Column, numbered from 1. */
async function fillColumn(page: Page, columnName: string, count: number) {
	for (let n = 1; n <= count; n++) {
		await addCard(page, columnName, longTitle(n));
	}
}

/** Signs in as a new User, creates a Board with these Columns and opens it. */
async function openNewBoard(page: Page, columns: string[]) {
	await signIn(page);
	const dialog = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), dialog);
	await dialog.getByLabel("Name").fill("Garden");
	await dialog.getByRole("button", { name: "Create" }).click();
	await page.getByRole("main").getByRole("link", { name: "Garden" }).click();
	await expect(page).toHaveURL(BOARD_URL);
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Garden");
	for (const name of columns) await addColumn(page, name);
}

/** Whether the document itself can scroll up and down. */
const pageScrolls = (page: Page) =>
	page.evaluate(() => {
		const root = document.scrollingElement ?? document.documentElement;
		return root.scrollHeight > root.clientHeight;
	});

const scrollTopOf = (locator: Locator) =>
	locator.evaluate((element) => element.scrollTop);

/** How far the element can still scroll down. */
const distanceToBottom = (locator: Locator) =>
	locator.evaluate(
		(element) =>
			element.scrollHeight - element.clientHeight - element.scrollTop,
	);

async function boxOf(locator: Locator) {
	const box = await locator.boundingBox();
	if (!box) throw new Error("not laid out");
	return box;
}

/** A mouse that drags up and down at `x`. */
function mousePointer(page: Page, x: number) {
	return {
		down: async (y: number) => {
			await page.mouse.move(x, y);
			await page.mouse.down();
		},
		move: (y: number) => page.mouse.move(x, y),
		up: async (_y: number) => {
			await page.mouse.up();
		},
	};
}

/**
 * A finger that presses, holds past the board's press-and-hold delay (or for
 * `hold` ms: 0 swipes), then drags up and down at `x`. Playwright can only tap, so the touches go
 * through Chrome's DevTools protocol, as a phone's touchscreen would.
 */
async function touchPointer(page: Page, x: number, { hold = 500 } = {}) {
	const cdp = await page.context().newCDPSession(page);
	const touch = (type: "touchStart" | "touchMove" | "touchEnd", y: number) =>
		cdp.send("Input.dispatchTouchEvent", {
			type,
			touchPoints: type === "touchEnd" ? [] : [{ x, y }],
		});
	return {
		down: async (y: number) => {
			await touch("touchStart", y);
			await page.waitForTimeout(hold);
		},
		move: (y: number) => touch("touchMove", y),
		up: async (y: number) => {
			await touch("touchEnd", y);
			await cdp.detach();
		},
	};
}

test("a long Column scrolls its Cards by itself, under a fixed header", async ({
	page,
	isMobile,
}) => {
	await openNewBoard(page, ["To do", "Done"]);
	// The short Column first: on a phone, adding to it scrolls it into view.
	await addCard(page, "Done", "Short");
	await fillColumn(page, "To do", 9);
	// The newest Card shows, though the Column is longer than the screen.
	await expect(cardsIn(page, "To do").last()).toBeInViewport({ ratio: 1 });
	await expect(cardsIn(page, "To do").first()).not.toBeInViewport();
	expect(await pageScrolls(page)).toBe(false);
	const scroller = cardScroller(page, "To do");
	expect(await scrollTopOf(scroller)).toBeGreaterThan(0);

	// A short Column keeps its own height.
	expect((await boxOf(column(page, "Done"))).height).toBeLessThan(
		(await boxOf(column(page, "To do"))).height / 2,
	);

	const heading = page.getByRole("heading", { level: 1 });
	const columnName = column(page, "To do").getByRole("heading", { level: 2 });
	const area = await boxOf(scroller);
	await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
	const before = {
		heading: await boxOf(heading),
		columnName: await boxOf(columnName),
		done: await boxOf(column(page, "Done")),
	};

	// Wheel up over the Cards: the Column scrolls, nothing else moves.
	await page.mouse.wheel(0, -2000);
	await expect.poll(() => scrollTopOf(scroller)).toBe(0);
	await expect(cardsIn(page, "To do").first()).toBeInViewport({ ratio: 1 });
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
	expect(await boxOf(heading)).toEqual(before.heading);
	expect(await boxOf(columnName)).toEqual(before.columnName);
	expect(await boxOf(column(page, "Done"))).toEqual(before.done);

	// The Board's header, the Column's header and its Add card stay in view.
	await expect(heading).toBeInViewport({ ratio: 1 });
	await expect(
		page.getByRole("button", { name: "Board actions" }),
	).toBeInViewport({ ratio: 1 });
	await expect(columnName).toBeInViewport({ ratio: 1 });
	await expect(
		column(page, "To do").getByRole("button", { name: "Add card" }),
	).toBeInViewport({ ratio: 1 });
	if (isMobile) {
		await expect(
			page.getByRole("button", { name: "Open menu" }),
		).toBeInViewport({ ratio: 1 });
		await expect(
			page.getByRole("tablist", { name: "Jump to column" }),
		).toBeInViewport({ ratio: 1 });
	}
});

test("the keyboard moves a Card to the bottom of a long Column, scrolling it", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await openNewBoard(page, ["To do"]);
	await fillColumn(page, "To do", 9);
	const scroller = cardScroller(page, "To do");
	const first = cardsIn(page, "To do").first();
	await first.scrollIntoViewIfNeeded();
	await expect.poll(() => scrollTopOf(scroller)).toBe(0);

	await first.focus();
	await pickUpWithKeyboard(page, /^(Picked up card|Card) Card 1:/);
	// Each step waits for the move: the Column scrolls smoothly under it.
	for (let at = 2; at <= 9; at++) {
		await arrow(page, "ArrowDown");
		await expect(
			page.getByText(new RegExp(`over position ${at} of 9`)),
		).toBeAttached();
	}
	expect(await scrollTopOf(scroller)).toBeGreaterThan(0);
	await nextFrame(page);
	await page.keyboard.press("Space");

	await expect(cardsIn(page, "To do").last()).toContainText(longTitle(1));
	await expect(cardsIn(page, "To do").last()).toBeInViewport();
	expect(await pageScrolls(page)).toBe(false);

	// And back up to the top, scrolling the other way.
	await pickUpWithKeyboard(page, /^(Picked up card|Card) Card 1:/);
	for (let at = 8; at >= 1; at--) {
		await arrow(page, "ArrowUp");
		await expect(
			page.getByText(new RegExp(`over position ${at} of 9`)),
		).toBeAttached();
	}
	await nextFrame(page);
	await page.keyboard.press("Space");
	await expect(cardsIn(page, "To do").first()).toContainText(longTitle(1));
	await expect(cardsIn(page, "To do").first()).toBeInViewport();
	await expect.poll(() => scrollTopOf(scroller)).toBeLessThan(8);
});

test("a Card dragged to the bottom edge of a long Column scrolls it and drops last", async ({
	page,
	isMobile,
}) => {
	await openNewBoard(page, ["To do"]);
	await fillColumn(page, "To do", 9);
	const scroller = cardScroller(page, "To do");
	const first = cardsIn(page, "To do").first();
	await first.scrollIntoViewIfNeeded();
	await expect.poll(() => scrollTopOf(scroller)).toBe(0);

	const from = await boxOf(first);
	const area = await boxOf(scroller);
	const x = from.x + from.width / 2;
	const fromY = from.y + from.height / 2;
	// Inside the bottom edge, where dragging scrolls the Column.
	const edgeY = area.y + area.height - 8;
	const pointer = isMobile
		? await touchPointer(page, x)
		: mousePointer(page, x);

	await pointer.down(fromY);
	for (let step = 1; step <= 10; step++) {
		await pointer.move(fromY + ((edgeY - fromY) * step) / 10);
		await page.waitForTimeout(16);
	}
	// Held at the edge, the Column scrolls to its end.
	await expect.poll(() => distanceToBottom(scroller)).toBeLessThan(2);
	await pointer.move(edgeY - 4);
	await page.waitForTimeout(100);
	await pointer.up(edgeY - 4);

	await expect(cardsIn(page, "To do").last()).toContainText(longTitle(1));
	await expect(cardsIn(page, "To do").last()).toBeInViewport();
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("dragging a Card on past another Column shows no scrollbar there", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await openNewBoard(page, ["To do", "Doing", "Done"]);
	await addCard(page, "To do", "Moving");
	await addCard(page, "Doing", "Resident");
	const resident = await boxOf(cardsIn(page, "Doing").first());
	const moving = await boxOf(cardsIn(page, "To do").first());

	// Every frame: a scrollbar shows for as long as a Column's Cards overflow.
	await page.evaluate(() => {
		const overflowed = new Set<string>();
		Object.assign(window, { overflowed });
		const look = () => {
			for (const el of document.querySelectorAll(
				'[data-slot="column-cards"]',
			)) {
				if (el.scrollHeight > el.clientHeight) {
					overflowed.add(el.closest("li")?.getAttribute("aria-label") ?? "?");
				}
			}
			requestAnimationFrame(look);
		};
		look();
	});

	await page.mouse.move(moving.x + 20, moving.y + 10);
	await page.mouse.down();
	// Onto the top half of the other Card, so that one moves down.
	await page.mouse.move(resident.x + 20, resident.y + 8, { steps: 10 });
	await expect(cardsIn(page, "Doing")).toHaveCount(2);
	// Let it get all the way down before leaving.
	await page.waitForTimeout(400);
	const done = await boxOf(column(page, "Done"));
	await page.mouse.move(done.x + done.width / 2, done.y + 60, { steps: 10 });
	await expect(cardsIn(page, "Doing")).toHaveCount(1);
	// And back up it glides.
	await page.waitForTimeout(400);
	await page.mouse.up();

	expect(
		await page.evaluate(() => [
			...(window as unknown as { overflowed: Set<string> }).overflowed,
		]),
	).toEqual([]);
});

test("on a phone, a swipe over the Cards scrolls a long Column, moving nothing", async ({
	page,
	isMobile,
}) => {
	test.skip(!isMobile, "touch only");
	await openNewBoard(page, ["To do"]);
	await fillColumn(page, "To do", 9);
	const scroller = cardScroller(page, "To do");
	await cardsIn(page, "To do").first().scrollIntoViewIfNeeded();
	await expect.poll(() => scrollTopOf(scroller)).toBe(0);

	const area = await boxOf(scroller);
	const fromY = area.y + area.height - 40;
	const pointer = await touchPointer(page, area.x + area.width / 2, {
		hold: 0,
	});
	await pointer.down(fromY);
	for (let step = 1; step <= 10; step++) {
		await pointer.move(fromY - 15 * step);
		await page.waitForTimeout(16);
	}
	await pointer.up(fromY - 150);

	await expect.poll(() => scrollTopOf(scroller)).toBeGreaterThan(100);
	await expect(page.locator(".column-lifted, .card-lifted")).toHaveCount(0);
	await expect(cardsIn(page, "To do").first()).toContainText(longTitle(1));
});

test("an own Template scrolls a long Column the same way", async ({ page }) => {
	await signIn(page, { path: "/templates" });
	const dialog = page.getByRole("dialog", { name: "New template" });
	await clickUntil(
		page.getByRole("button", { name: "New", exact: true }),
		dialog,
	);
	await dialog.getByRole("textbox").fill("Weekly");
	await dialog.getByRole("button", { name: "Create", exact: true }).click();
	await expect(page).toHaveURL(TEMPLATE_URL);
	await addColumn(page, "To do");
	await fillColumn(page, "To do", 9);

	expect(await pageScrolls(page)).toBe(false);
	const scroller = cardScroller(page, "To do");
	expect(
		await scroller.evaluate((el) => el.scrollHeight > el.clientHeight),
	).toBe(true);
	await expect(cardsIn(page, "To do").last()).toBeInViewport({ ratio: 1 });
	await expect(
		column(page, "To do").getByRole("button", { name: "Add card" }),
	).toBeInViewport({ ratio: 1 });
});

test("a built-in Template's preview has the same layout", async ({ page }) => {
	await signIn(page, { path: "/templates/builtin/software-development" });
	await expect(column(page, "Backlog")).toBeVisible();

	expect(await pageScrolls(page)).toBe(false);
	const scroller = cardScroller(page, "Backlog");
	expect(await scroller.evaluate((el) => getComputedStyle(el).overflowY)).toBe(
		"auto",
	);
	// The Columns end inside the screen.
	const list = await boxOf(columnList(page));
	expect(list.y + list.height).toBeLessThanOrEqual(HEIGHT);
});

for (const path of ["/", "/settings"]) {
	test(`${path} still scrolls the page`, async ({ page }) => {
		const width = page.viewportSize()?.width ?? 1280;
		await page.setViewportSize({ width, height: 240 });
		await signIn(page, { path });
		await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

		expect(await pageScrolls(page)).toBe(true);
		await page.mouse.move(width / 2, 200);
		await page.mouse.wheel(0, 400);
		await expect
			.poll(() => page.evaluate(() => window.scrollY))
			.toBeGreaterThan(0);
	});
}
