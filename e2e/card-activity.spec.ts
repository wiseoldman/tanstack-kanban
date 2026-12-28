import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { addColumn } from "./helpers/columns";
import { complaints } from "./helpers/complaints";
import { arrow, nextFrame, pickUpWithKeyboard } from "./helpers/drag";
import { waitForHydration } from "./helpers/hydration";

// A Card's activity (#320), in its dialog and on its page: every change that
// is recorded, Show older, and what happens when it can't load. Runs at both
// viewports; each test signs in as its own new User.

/** Signs in and makes a Board (key GAR) with the Card "Dig beds" in To do. */
async function makeBoard(page: Page): Promise<string> {
	await signIn(page);
	const newBoard = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), newBoard);
	await newBoard.getByLabel("Name").fill("Garden");
	await newBoard.getByRole("button", { name: "Create" }).click();
	await page
		.getByRole("main")
		.getByRole("link", { name: "Garden" })
		.first()
		.click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Garden");
	await addColumn(page, "To do");
	await addColumn(page, "Done");
	const newCard = page.getByRole("dialog", { name: "New card" });
	await clickUntil(
		page
			.getByRole("listitem", { name: "To do", exact: true })
			.getByRole("button", { name: "Add card" }),
		newCard,
	);
	await newCard.getByRole("textbox", { name: "Title" }).fill("Dig beds");
	await newCard.getByRole("button", { name: "Create card" }).click();
	await expect(newCard).toBeHidden();
	return page.url();
}

const face = (page: Page) =>
	page.getByRole("button", { name: /^(GAR-1 )?Dig/ }).first();
const activity = (page: Page) =>
	page.getByRole("region", { name: "Comments and activity" });
const lines = (page: Page) => activity(page).getByRole("listitem");
const titleBox = (page: Page) => page.getByRole("textbox", { name: "Title" });

/** The newest line says this, once the change is saved. */
async function expectNewest(page: Page, text: string, count: number) {
	await expect(lines(page).first()).toContainText(` ${text} just now`);
	await expect(lines(page)).toHaveCount(count);
}

/** Changes everything there is on the open Card, checking each line. */
async function changeEverything(page: Page) {
	await expectNewest(page, "created the card", 1);

	await titleBox(page).fill("Dig the beds");
	await titleBox(page).press("Enter");
	await expectNewest(page, "renamed the card from Dig beds to Dig the beds", 2);

	const description = page.getByRole("textbox", { name: "Description" });
	await description.click();
	await page.keyboard.type("Front");
	await titleBox(page).focus();
	await expectNewest(page, "changed the description", 3);
	// Again: still one line.
	const saved = page.waitForResponse(
		(response) => response.request().method() === "POST" && response.ok(),
	);
	await description.click();
	await page.keyboard.type(" and back");
	await titleBox(page).focus();
	await saved;
	await expectNewest(page, "changed the description", 3);

	await page.getByRole("button", { name: "Column: To do" }).click();
	await page.getByRole("menuitemradio", { name: "Done" }).click();
	await expectNewest(page, "moved the card from To do to Done", 4);

	await page.getByRole("button", { name: "Add labels" }).click();
	const labels = page.getByRole("dialog", { name: "Labels" });
	const newLabel = labels.getByRole("textbox", { name: "New label" });
	await newLabel.fill("Weeds");
	await newLabel.press("Enter");
	const weeds = labels.getByRole("checkbox", { name: "Weeds" });
	await expect(weeds).toBeChecked();
	await weeds.click();
	await expect(weeds).not.toBeChecked();
	await page.keyboard.press("Escape");
	await expect(labels).toBeHidden();
	await expectNewest(page, "removed the label Weeds", 6);
	await expect(lines(page).nth(1)).toContainText("added the label Weeds");

	const dueDate = page.getByRole("group", { name: "Due date" });
	const pick = async (day: number) => {
		await dueDate.getByRole("button").click();
		await page
			.getByRole("gridcell", { name: `${day}` })
			.first()
			.click();
	};
	await pick(15);
	await expect(lines(page).first()).toContainText(/ set the due date to 15 /);
	await pick(16);
	await expect(lines(page).first()).toContainText(
		/ changed the due date to 16 /,
	);
	await dueDate.getByRole("button").click();
	await page.getByRole("button", { name: "Clear due date" }).click();
	await expectNewest(page, "removed the due date", 9);
}

test("records every change in the Card dialog, without closing it", async ({
	page,
}) => {
	await makeBoard(page);
	await face(page).click();

	// On the Card itself, not on its activity or in its title.
	await expect(page.getByRole("dialog")).toBeFocused();
	await changeEverything(page);
});

test("records every change on the Card's page, and keeps it after a reload", async ({
	page,
}) => {
	const board = await makeBoard(page);
	const seen = complaints(page);
	await page.goto(`${board}/cards/GAR-1`);
	await waitForHydration(page);

	await changeEverything(page);

	await page.reload();
	await waitForHydration(page);
	await expect(lines(page)).toHaveCount(9);
	const time = lines(page).first().locator("time");
	await expect(time).toHaveAttribute("title", /^\d+ \w+ \d{4}, \d\d:\d\d$/);
	expect(seen).toEqual([]);
});

test("records a drag to another Column", async ({ page, isMobile }) => {
	test.skip(isMobile, "a phone's Cards drag only within their Column");
	await makeBoard(page);
	await face(page).focus();
	await pickUpWithKeyboard(
		page,
		/^Card Dig beds is over position 1 of 1 in column To do\.$/,
	);
	await arrow(page, "ArrowRight");
	await expect(
		page.getByText(/^Card Dig beds is over .*column Done\.$/),
	).toBeAttached();
	await nextFrame(page);
	await page.keyboard.press("Space");
	await expect(
		page.getByRole("list", { name: "Cards in Done" }).getByRole("button"),
	).toHaveText(/Dig beds/);

	await face(page).click();
	await expectNewest(page, "moved the card from To do to Done", 2);
});

test("sits under the description on desktop, and last on a phone", async ({
	page,
	isMobile,
}) => {
	const board = await makeBoard(page);
	const check = async () => {
		await expect(lines(page)).toHaveCount(1);
		const box = async (name: string) => {
			const found = await page.getByRole("group", { name }).boundingBox();
			if (!found) throw new Error(`no ${name}`);
			return found;
		};
		const list = await activity(page).boundingBox();
		const text = await page
			.getByRole("textbox", { name: "Description" })
			.boundingBox();
		const due = await box("Due date");
		if (!list || !text) throw new Error("nothing to compare");
		expect(list.y).toBeGreaterThanOrEqual(text.y + text.height);
		if (isMobile) expect(list.y).toBeGreaterThanOrEqual(due.y + due.height);
		else expect(list.x + list.width).toBeLessThanOrEqual(due.x);
	};

	await face(page).click();
	await check();
	await page.goto(`${board}/cards/GAR-1`);
	await waitForHydration(page);
	await check();
});

/** How far this, or anything in it that scrolls, scrolls sideways, in pixels. */
const sideways = (place: Locator) =>
	place.evaluate((root) =>
		Math.max(
			...[root, ...root.querySelectorAll("*")]
				.filter(
					(el) =>
						el === root || /auto|scroll/.test(getComputedStyle(el).overflowY),
				)
				.map((el) => el.scrollWidth - el.clientWidth),
		),
	);

test("wraps long names, with no sideways scrolling at 320 px", async ({
	page,
}) => {
	const board = await makeBoard(page);
	await page.goto(`${board}/cards/GAR-1`);
	await waitForHydration(page);
	await titleBox(page).fill("Dig".repeat(66));
	await titleBox(page).press("Enter");
	await expect(lines(page)).toHaveCount(2);

	await page.setViewportSize({ width: 320, height: 700 });
	expect(await sideways(page.locator("html"))).toBe(0);

	await page.goto(board);
	await waitForHydration(page);
	await face(page).click();
	await expect(lines(page)).toHaveCount(2);
	expect(await sideways(page.getByRole("dialog"))).toBe(0);
});

test("shows 50 lines, then the older ones, reached by keyboard", async ({
	page,
}) => {
	test.slow();
	const board = await makeBoard(page);
	await page.goto(`${board}/cards/GAR-1`);
	await waitForHydration(page);
	await expect(lines(page)).toHaveCount(1);
	for (let n = 1; n <= 54; n++) {
		const saved = page.waitForResponse(
			(response) => response.request().method() === "POST" && response.ok(),
		);
		await titleBox(page).fill(`Dig ${n}`);
		await titleBox(page).press("Enter");
		await saved;
	}
	await expect(lines(page).first()).toContainText("from Dig 53 to Dig 54");
	await expect(lines(page)).toHaveCount(50);

	await activity(page).getByRole("button", { name: "Show older" }).focus();
	await page.keyboard.press("Enter");

	await expect(lines(page)).toHaveCount(55);
	await expect(lines(page).last()).toContainText("created the card");
	await expect(lines(page).nth(50)).toBeFocused();
	await expect(
		activity(page).getByRole("button", { name: "Show older" }),
	).toBeHidden();
});

test("a Card opens and saves while its activity can't load, which tries again", async ({
	page,
}) => {
	await makeBoard(page);
	// Of the reads, only the activity's names a Card.
	let failing = true;
	await page.route("**/_serverFn/**", async (route) => {
		const request = route.request();
		const reads =
			request.method() === "GET" &&
			decodeURIComponent(request.url()).includes("cardId");
		if (failing && reads) await route.abort();
		else await route.continue();
	});
	await face(page).click();
	await expect(activity(page).getByRole("alert")).toHaveText(
		"Couldn't load the comments and activity.",
	);

	await titleBox(page).fill("Dig the beds");
	await titleBox(page).press("Enter");
	await expect(
		page.getByRole("dialog", { name: "Dig the beds" }),
	).toBeVisible();

	failing = false;
	await activity(page).getByRole("button", { name: "Try again" }).click();
	await expect(lines(page)).toHaveCount(2);
});

test("a Template's Cards have no activity", async ({ page }) => {
	await makeBoard(page);
	await page.getByRole("button", { name: "Board actions" }).click();
	await page.getByRole("menuitem", { name: "Make template" }).click();
	const dialog = page.getByRole("dialog", { name: "New template from Garden" });
	await dialog.getByLabel("Name").fill("Season");
	await dialog.getByRole("button", { name: "Create template" }).click();
	await expect(page).toHaveURL(/\/templates\//);

	await face(page).click();
	await expect(titleBox(page)).toBeVisible();
	await expect(activity(page)).toBeHidden();
});
