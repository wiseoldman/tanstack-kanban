import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { addColumn } from "./helpers/columns";
import { complaints } from "./helpers/complaints";
import { waitForHydration } from "./helpers/hydration";

// The Board's calendar view (#265): Cards on their due dates, in a month grid
// from tablet width up and a list of days on a phone. The browser is in a time
// zone the server is never in, so a "today" the server worked out itself would
// be wrong. Runs at both viewports; each test signs in as its own new User.

test.use({ timezoneId: "Pacific/Auckland" });

const viewTab = (page: Page, name: "Board" | "Calendar") =>
	page
		.getByRole("tablist", { name: "View" })
		.getByRole("tab", { name, exact: true });
const calendar = (page: Page) => page.getByRole("region", { name: "Calendar" });
const monthHeading = (page: Page) =>
	calendar(page).getByRole("heading", { level: 2 });

/** A day of the grid, or of the phone's list: whichever is showing. */
const day = (page: Page, iso: string) =>
	calendar(page)
		.getByRole("listitem")
		.filter({ has: page.locator(`time[datetime="${iso}"]`) });

/** The `date`th of the month `months` from now, as the browser sees it. */
function dateIn(page: Page, months: number, date: number) {
	return page.evaluate(
		([months, date]) => {
			const now = new Date();
			const day = new Date(now.getFullYear(), now.getMonth() + months, date);
			const two = (n: number) => String(n).padStart(2, "0");
			const month = `${day.getFullYear()}-${two(day.getMonth() + 1)}`;
			return {
				iso: `${month}-${two(day.getDate())}`,
				month,
				name: day.toLocaleString("en-US", { month: "long", year: "numeric" }),
			};
		},
		[months, date] as const,
	);
}

async function newBoard(page: Page) {
	await signIn(page);
	const dialog = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), dialog);
	await dialog.getByLabel("Name").fill("Garden");
	await dialog.getByRole("button", { name: "Create" }).click();
	await page.getByRole("main").getByRole("link", { name: "Garden" }).click();
	await addColumn(page, "To do");
}

/** Picks a day in the open due date picker: today, or one of next month's. */
async function pickDueDate(page: Page, due: "today" | { nextMonth: string }) {
	const picker = page.getByRole("dialog", { name: "Due date" });
	if (due === "today") {
		await picker.getByRole("button", { name: /^Today/ }).click();
	} else {
		await picker.getByRole("button", { name: "Go to the Next Month" }).click();
		await picker
			.getByRole("button", { name: new RegExp(` ${due.nextMonth}, `) })
			.click();
	}
	await expect(picker).toBeHidden();
}

async function addCard(
	page: Page,
	title: string,
	due?: Parameters<typeof pickDueDate>[1],
) {
	const dialog = page.getByRole("dialog", { name: "New card" });
	await clickUntil(page.getByRole("button", { name: "Add card" }), dialog);
	await dialog.getByRole("textbox", { name: "Title" }).fill(title);
	if (due) {
		await dialog.getByRole("button", { name: "Add due date" }).click();
		await pickDueDate(page, due);
	}
	await dialog.getByRole("button", { name: "Create card" }).click();
	await expect(dialog).toBeHidden();
}

/** Whether `inner` lies inside the window, and the page scrolls neither way. */
async function expectFits(page: Page, inner: Locator) {
	await expect(inner).toBeInViewport({ ratio: 1 });
	expect(
		await page.evaluate(() => {
			const { scrollWidth, clientWidth, scrollHeight, clientHeight } =
				document.documentElement;
			return [scrollWidth - clientWidth, scrollHeight - clientHeight];
		}),
	).toEqual([0, 0]);
}

test("switches views, changes month, and keeps both through a reload and Back", async ({
	page,
}) => {
	const errors = complaints(page);
	await newBoard(page);
	const now = await dateIn(page, 0, 1);
	const next = await dateIn(page, 1, 15);
	const today = await page.evaluate(() => new Date().getDate());
	const todayIso = (await dateIn(page, 0, today)).iso;
	await addCard(page, "Water beds", "today");
	await addCard(page, "Sow peas", { nextMonth: "15th" });
	await addCard(page, "Someday");
	await expect(viewTab(page, "Board")).toHaveAttribute("aria-selected", "true");

	await viewTab(page, "Calendar").click();
	await expect(monthHeading(page)).toHaveText(now.name);
	await expect(page).toHaveURL(/\?view=calendar$/);
	const boardMenu = page.getByRole("menu", { name: "Board actions" });
	await page.getByRole("button", { name: "Board actions" }).click();
	await expect(boardMenu.getByRole("menuitem").first()).toHaveText("Labels");
	await expect(
		boardMenu.getByRole("menuitem", { name: "Add column" }),
	).toHaveCount(0);
	await page.keyboard.press("Escape");
	await expect(boardMenu).toBeHidden();
	await expect(
		calendar(page).getByRole("button", { name: /beds|peas|Some/ }),
	).toHaveText(["Water beds"]);
	await expect(day(page, todayIso)).toContainText("Water beds");
	await expect(day(page, todayIso)).toContainText(/today/i);

	// Two quick clicks both count, and so does the one back.
	const nextButton = page.getByRole("button", { name: "Next month" });
	await nextButton.dblclick();
	await expect(monthHeading(page)).toHaveText((await dateIn(page, 2, 1)).name);
	await expect(calendar(page)).toContainText("No cards are due in");
	await page.getByRole("button", { name: "Previous month" }).click();
	await expect(monthHeading(page)).toHaveText(next.name);
	await expect(page).toHaveURL(new RegExp(`month=${next.month}`));
	await expect(day(page, next.iso)).toContainText("Sow peas");

	await page.reload();
	await waitForHydration(page);
	await expect(monthHeading(page)).toHaveText(next.name);
	await expect(day(page, next.iso)).toContainText("Sow peas");
	await expectFits(page, viewTab(page, "Calendar"));

	// Back goes through the months, then to the Board view, and Forward again.
	await page.goBack();
	await expect(monthHeading(page)).toHaveText((await dateIn(page, 2, 1)).name);
	await page.goBack();
	await page.goBack();
	await expect(monthHeading(page)).toHaveText(now.name);
	await page.goBack();
	await expect(calendar(page)).toBeHidden();
	await expect(viewTab(page, "Board")).toHaveAttribute("aria-selected", "true");
	for (let i = 0; i < 4; i++) await page.goForward();
	await expect(monthHeading(page)).toHaveText(next.name);

	// Away from the Board, and Back.
	await page.goto("/settings");
	await page.goBack();
	await expect(monthHeading(page)).toHaveText(next.name);
	await waitForHydration(page);

	await page.getByRole("button", { name: "Today" }).click();
	await expect(monthHeading(page)).toHaveText(now.name);
	await page.reload();
	await waitForHydration(page);
	await expect(monthHeading(page)).toHaveText(now.name);

	await viewTab(page, "Board").click();
	await expect(calendar(page)).toBeHidden();
	await expect(
		page.getByRole("list", { name: "Cards in To do" }).getByRole("button"),
	).toHaveCount(3);
	await page.getByRole("button", { name: "Board actions" }).click();
	await expect(boardMenu.getByRole("menuitem").first()).toHaveText(
		"Add column",
	);

	expect(errors).toEqual([]);
});

test("a view or month in the URL that isn't one is ignored", async ({
	page,
}) => {
	await newBoard(page);
	const board = page.url();
	await page.goto(`${board}?view=week&month=2026-12`);
	await expect(viewTab(page, "Board")).toHaveAttribute("aria-selected", "true");
	await page.goto(`${board}?view=calendar&month=2026-13`);
	await expect(monthHeading(page)).toHaveText((await dateIn(page, 0, 1)).name);
});

test("opens a Card over the calendar, and a new due date moves it", async ({
	page,
}) => {
	await newBoard(page);
	await addCard(page, "Sow peas", "today");
	const next = await dateIn(page, 1, 16);
	await viewTab(page, "Calendar").click();
	const face = calendar(page).getByRole("button", { name: "Sow peas" });
	await face.click();

	const dialog = page.getByRole("dialog", { name: "Sow peas" });
	await expect(dialog).toBeVisible();
	await expect(page).toHaveURL(/\/cards\/[A-Z0-9]+-1$/);
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(page).toHaveURL(/\?view=calendar$/);

	await face.press("Enter");
	await dialog.getByRole("button", { name: /^Due: / }).click();
	await pickDueDate(page, { nextMonth: "16th" });
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(face).toBeHidden();
	await expect(calendar(page)).toContainText("No cards are due in");

	await page.getByRole("button", { name: "Next month" }).click();
	await expect(day(page, next.iso)).toContainText("Sow peas");
});

test("Back from a Card returns to the calendar's month and Label filter, also after a refresh", async ({
	page,
}) => {
	const errors = complaints(page);
	await newBoard(page);
	await addCard(page, "Sow peas", { nextMonth: "15th" });
	await addCard(page, "Dig beds", { nextMonth: "15th" });
	const board = page.url();
	const next = await dateIn(page, 1, 15);
	const dialog = page.getByRole("dialog", { name: "Sow peas" });
	await page
		.getByRole("list", { name: "Cards in To do" })
		.getByRole("button", { name: /^Sow peas/ })
		.click();
	await dialog.getByRole("button", { name: "Add labels" }).click();
	const labels = page.getByRole("dialog", { name: "Labels" });
	await labels.getByRole("textbox", { name: "New label" }).fill("Seeds");
	await labels.getByRole("button", { name: "Add", exact: true }).click();
	await expect(labels.getByRole("checkbox", { name: "Seeds" })).toBeChecked();
	await page.keyboard.press("Escape");
	await expect(labels).toBeHidden();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();

	await viewTab(page, "Calendar").click();
	await page.getByRole("button", { name: "Next month" }).click();
	await expect(monthHeading(page)).toHaveText(next.name);
	await page.getByRole("button", { name: "Filter by label" }).click();
	await page.getByRole("option", { name: "Seeds" }).click();
	await page.keyboard.press("Escape");
	const cards = calendar(page).getByRole("button", { name: /beds|peas/ });
	await expect(cards).toHaveText(["Sow peas"]);
	await expect(page).toHaveURL(/labels=/);
	const address = page.url();
	const asItWas = async () => {
		await expect(page).toHaveURL(address);
		await expect(dialog).toBeHidden();
		await expect(monthHeading(page)).toHaveText(next.name);
		await expect(cards).toHaveText(["Sow peas"]);
	};

	await cards.click();
	await expect(dialog).toBeVisible();
	expect(page.url()).toMatch(new RegExp(`^${board}/cards/[A-Z0-9]+-1$`));
	await page.goBack();
	await asItWas();
	await expect(cards).toBeFocused();
	await page.goForward();
	await expect(dialog).toBeVisible();
	await expect(monthHeading(page)).toHaveText(next.name);

	await page.reload();
	await waitForHydration(page);
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sow peas");
	await expect(dialog).toBeHidden();
	await page.goBack();
	await asItWas();
	expect(errors).toEqual([]);
});

test("the Label filter works in both views, and stays when switching", async ({
	page,
}) => {
	await newBoard(page);
	await addCard(page, "Sow peas", "today");
	await addCard(page, "Dig beds", "today");
	await page
		.getByRole("list", { name: "Cards in To do" })
		.getByRole("button", { name: /^Dig beds/ })
		.click();
	const dialog = page.getByRole("dialog", { name: "Dig beds" });
	await dialog.getByRole("button", { name: "Labels" }).click();
	const labels = page.getByRole("dialog", { name: "Labels" });
	await labels.getByRole("textbox", { name: "New label" }).fill("Heavy");
	await labels.getByRole("button", { name: "Add", exact: true }).click();
	await expect(labels.getByRole("checkbox", { name: "Heavy" })).toBeChecked();
	await page.keyboard.press("Escape");
	await expect(labels).toBeHidden();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();

	await viewTab(page, "Calendar").click();
	const cards = calendar(page).getByRole("button", { name: /beds|peas/ });
	await expect(cards).toHaveCount(2);
	await page.getByRole("button", { name: "Filter by label" }).click();
	await page.getByRole("option", { name: "Heavy" }).click();
	await expect(cards).toHaveText(["Dig beds"]);
	await page.keyboard.press("Escape");

	await viewTab(page, "Board").click();
	await expect(
		page.getByRole("list", { name: "Cards in To do" }).getByRole("button"),
	).toHaveCount(1);
	// The fullest the header gets, on a small tablet and a small phone.
	const size = page.viewportSize();
	for (const width of [768, 360]) {
		await page.setViewportSize({ width, height: 720 });
		await expectFits(page, page.getByRole("button", { name: "Board actions" }));
	}
	if (size) await page.setViewportSize(size);
	await viewTab(page, "Calendar").click();
	await expect(cards).toHaveText(["Dig beds"]);
	await page.getByRole("button", { name: "Clear filter" }).click();
	await expect(cards).toHaveCount(2);
});

test("a day with more Cards than fit lists them all", async ({
	page,
	isMobile,
}) => {
	test.skip(isMobile, "A phone's list shows every Card.");
	await newBoard(page);
	const titles = ["One", "Two", "Three", "Four", "Five", "Six"];
	for (const title of titles) await addCard(page, title, "today");
	await viewTab(page, "Calendar").click();

	// All of what a day shows lies inside it.
	await page.setViewportSize({ width: 1280, height: 640 });
	const more = calendar(page).getByRole("button", { name: /^\+\d more/ });
	const inside = () =>
		more.evaluate((button) => {
			const cell = button.closest("ol > li") as Element;
			return (
				button.getBoundingClientRect().bottom <=
				cell.getBoundingClientRect().bottom
			);
		});
	await expect(more).toBeVisible();
	// The day refits just after the window's new size. Until then the page is too
	// tall for the window, so wait for it to fit, then read the day's Cards and
	// its "+N more" in one go: read apart, a refit between them could make a
	// wrong number look right.
	await expect(async () => {
		await expectFits(page, viewTab(page, "Calendar"));
		expect(await inside()).toBe(true);
		const buttons = await calendar(page).getByRole("button").allTextContents();
		const hidden = titles.filter((title) => !buttons.includes(title));
		expect(buttons).toContainEqual(
			expect.stringContaining(`+${hidden.length} more`),
		);
	}).toPass({ timeout: 5_000 });

	await more.press("Enter");
	const all = page.getByRole("dialog", { name: /^Cards due / });
	await expect(all.getByRole("button")).toHaveText(titles);
	await all.getByRole("button", { name: "Six" }).click();
	const dialog = page.getByRole("dialog", { name: "Six" });
	await expect(all).toBeHidden();
	await expect(dialog).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();

	// A taller window has room for them all.
	await page.setViewportSize({ width: 1280, height: 1600 });
	await expect(more).toBeHidden();
	await expect(
		calendar(page).getByRole("button", { name: "Six" }),
	).toBeVisible();
});

test("the views switch with the keyboard", { tag: "@desktop-only" }, async ({
	page,
}) => {
	await newBoard(page);
	await viewTab(page, "Board").focus();
	await page.keyboard.press("ArrowRight");
	await expect(viewTab(page, "Calendar")).toBeFocused();
	await expect(calendar(page)).toBeVisible();
	await page.keyboard.press("ArrowLeft");
	await expect(viewTab(page, "Board")).toBeFocused();
	await expect(calendar(page)).toBeHidden();
});
